"""Run a bounded Python snippet inside a fresh WebAssembly instance."""

from __future__ import annotations

import errno
from hashlib import sha256
import importlib.metadata
import math
from pathlib import Path
import sys
import threading
import time

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".work" / "codecell"
WASM = CACHE / "python-3.12.0.wasm"
DIGEST = "e5dc5a398b07b54ea8fdb503bf68fb583d533f10ec3f930963e02b9505f7a763"
VERSION = "51.0.0"
SOURCE_LIMIT = 1 << 20
STDOUT_LIMIT = 1 << 20
STDERR_LIMIT = 32 << 10
MEMORY_LIMIT = 96 << 20
_TICK = 0.005
_INITIALIZE = threading.Lock()
_runtime = None


class CellError(RuntimeError):
    """Guest failure. stderr may contain arbitrary text supplied by the guest."""

    def __init__(self, message, stderr=b""):
        super().__init__(message)
        self.stderr = stderr.decode("utf-8", errors="replace")


class _Capture:
    def __init__(self, limit):
        self.limit = limit
        self.buffer = bytearray()
        self.exceeded = False

    def __call__(self, data):
        if self.exceeded or len(data) > self.limit - len(self.buffer):
            self.exceeded = True
            return -errno.EFBIG
        self.buffer.extend(data)
        return len(data)


def _library():
    vendor = str(CACHE / "vendor")
    sys.path.insert(0, vendor)
    try:
        if importlib.metadata.version("wasmtime") != VERSION:
            raise RuntimeError(f"Requires wasmtime=={VERSION}. See research/README.md")
        import wasmtime

        if Path(wasmtime.__file__).resolve().parent != (CACHE / "vendor" / "wasmtime").resolve():
            raise RuntimeError("A different Wasmtime is loaded. See research/README.md")
        return wasmtime
    finally:
        sys.path.remove(vendor)


class _Runtime:
    """Share compiled code only. Each call gets its own store and deadlines."""

    def __init__(self):
        w = self.w = _library()
        blob = WASM.read_bytes()
        if sha256(blob).hexdigest() != DIGEST:
            raise RuntimeError("Unexpected CPython module digest")
        cfg = w.Config()
        cfg.consume_fuel = True
        cfg.epoch_interruption = True
        self.engine = w.Engine(cfg)
        self.module = w.Module(self.engine, blob)
        self.linker = w.Linker(self.engine)
        self.linker.define_wasi()
        # Epoch checks and fuel run inside Wasm, not while a host poll is
        # blocked. Return WASI ENOTSUP for poll_oneoff, including sleep().
        self.linker.allow_shadowing = True
        self.linker.define_func(
            "wasi_snapshot_preview1",
            "poll_oneoff",
            w.FuncType([w.ValType.i32()] * 4, [w.ValType.i32()]),
            lambda *_: 58,
        )
        self.linker.allow_shadowing = False
        self.condition = threading.Condition()
        self.active = 0
        self.ticker = None

    def _advance(self):
        while True:
            with self.condition:
                if not self.condition.wait_for(lambda: self.active > 0, timeout=0.5):
                    self.ticker = None
                    return
            time.sleep(_TICK)
            self.engine.increment_epoch()

    def run(self, source, timeout):
        w = self.w
        out = _Capture(STDOUT_LIMIT)
        err = _Capture(STDERR_LIMIT)
        with w.Store(self.engine) as store:
            store.set_limits(memory_size=MEMORY_LIMIT, memories=1, instances=1, tables=1)
            store.set_fuel(math.ceil(10_000_000_000 * timeout))
            cfg = w.WasiConfig()
            cfg.argv = ["python", "-PSB", "-X", "utf8", "-c", source]
            cfg.env = [("PYTHONHASHSEED", "0")]
            cfg.stdout_custom = out
            cfg.stderr_custom = err
            store.set_wasi(cfg)
            with self.condition:
                if self.ticker is None:
                    self.ticker = threading.Thread(target=self._advance, daemon=True)
                    self.ticker.start()
                self.active += 1
                self.condition.notify()
            try:
                end = time.monotonic() + timeout
                store.set_epoch_deadline(math.ceil(timeout / _TICK) + 1)
                instance = self.linker.instantiate(store, self.module)
                instance.exports(store)["_start"](store)
            except w.Trap as exc:
                if exc.trap_code in (w.TrapCode.INTERRUPT, w.TrapCode.OUT_OF_FUEL):
                    raise TimeoutError("Guest deadline or instruction budget exhausted") from None
                raise CellError("Guest trapped", err.buffer) from None
            except w.WasmtimeError as exc:
                if out.exceeded or err.exceeded:
                    raise CellError("Guest output limit exceeded") from None
                # The runtime normally returns. Reject even an explicit
                # exit(0), which could silently skip the caller's checks.
                if isinstance(exc, w.ExitTrap):
                    raise CellError(f"Guest exited with status {exc.code}", err.buffer) from None
                raise CellError("Guest execution failed", err.buffer) from None
            finally:
                with self.condition:
                    self.active -= 1
            if time.monotonic() > end:
                raise TimeoutError("Guest deadline exceeded")
        if out.exceeded or err.exceeded:
            raise CellError("Guest output limit exceeded")
        try:
            return out.buffer.decode("utf-8")
        except UnicodeDecodeError:
            raise CellError("Guest output is not UTF-8") from None


def execute(source: str, *, timeout: float = 2.0) -> str:
    """Return guest stdout. Validate the text in the caller, outside the guest.

    A missing dependency or unrecognized module fails closed. No host Python
    fallback, ambient environment, preopened directories or inherited stdio.
    Compilation is a one-time setup cost outside the guest time budget.
    """
    if not isinstance(source, str):
        raise TypeError("source must be a string")
    if len(source) > SOURCE_LIMIT or len(source.encode("utf-8")) > SOURCE_LIMIT or "\0" in source:
        raise ValueError("Invalid source size or embedded NUL")
    if not 0 < timeout <= 30 or isinstance(timeout, bool):
        raise ValueError("timeout must be positive and at most 30 seconds")
    global _runtime
    with _INITIALIZE:
        if _runtime is None:
            _runtime = _Runtime()
    return _runtime.run(source, timeout)
