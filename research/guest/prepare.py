"""Download only the pinned standalone interpreter. Never run downloaded scripts."""

from hashlib import sha256
import urllib.request
from . import CACHE, DIGEST, WASM

URL = (
    "https://github.com/vmware-archive/webassembly-language-runtimes/releases/"
    "download/python/3.12.0%2B20231211-040d5a6/python-3.12.0.wasm"
)


def prepare():
    if WASM.exists():
        buf = WASM.read_bytes()
    else:
        with urllib.request.urlopen(URL, timeout=60) as f:
            buf = f.read(32 << 20)
    if sha256(buf).hexdigest() != DIGEST:
        raise RuntimeError("Unexpected CPython module digest")
    if not WASM.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        with WASM.open("xb") as f:
            f.write(buf)
    print("Verified", WASM.name, DIGEST)


if __name__ == "__main__":
    prepare()
