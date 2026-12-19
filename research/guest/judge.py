"""Assemble a guest program for a fresh metered CPython instance."""

import json

from . import CellError, execute as sandbox

PROGRAM = r"""
import contextlib,io,sys,json
_orig=sys.stdin
def _read_fd(file,mode="r",*args,**kw):
    if file==0 and mode in ("r","rb","rt"):
        return sys.stdin.buffer if "b" in mode else sys.stdin
    raise OSError("No files in this guest")
def trial(text):
    buf=io.StringIO()
    env={'__name__':'__main__','exit':sys.exit,'quit':sys.exit,'open':_read_fd}
    sys.stdin=io.TextIOWrapper(io.BytesIO(text.encode()),encoding="utf-8")
    try:
        with contextlib.redirect_stdout(buf),contextlib.redirect_stderr(io.StringIO()):
            try:
                exec(_unit,env)
            except SystemExit as e:
                if e.code not in (0,None):return None
        val=buf.getvalue()
        if not val.strip() or len(val)>2200:
            return None
        return "\n".join(line.rstrip() for line in val.rstrip().splitlines())
    except BaseException:
        return None
    finally:
        sys.stdin=_orig
_unit=compile(_code,"<candidate>","exec")
print("BENCH",json.dumps([trial(s) for s in _inputs],ensure_ascii=True))
"""


def run(code, xs):
    try:
        raw = sandbox(f"_code={code!r}\n_inputs={xs!r}\n" + PROGRAM, timeout=1.8)
        if not raw.startswith("BENCH ") or len(raw) > 180000:
            raise ValueError("Guest output limit")
        results = json.loads(raw[6:])
        if (
            type(results) != list
            or len(xs) != len(results)
            or not all(y is None or type(y) == str and 1 <= len(y) <= 2200 for y in results)
        ):
            raise ValueError("Invalid guest response")
        return results
    except (CellError, ValueError, TypeError, RecursionError, OverflowError, TimeoutError):
        return [None] * len(xs)
