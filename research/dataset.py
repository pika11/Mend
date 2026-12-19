"""Read the pinned data dump as text. Never open the database or execute SQL."""

from __future__ import annotations

import ast
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
import re
import warnings

HERE = Path(__file__).resolve().parent
SEED = 510715
BUDGET = 10
RESERVE = 24
URL = "https://github.com/giganticode/run_bug_run/releases/download/v2/runbugrun.sql.lrz"
ARCHIVE = "c46225277296add83a862e47c0bc0fb18c5d26ef8b6980bd41e5ef737f93896c"
RAW = "7ba8d1c607e302215604194a8b98ae67591cf18b2380f98c6f242044ed620bc7"
START = {t: ("INSERT INTO " + t + " VALUES(").encode() for t in ("tests", "problems", "bugs")}
TERM = re.compile(rb"'([^']*(?:''[^']*)*)'|(-?[0-9]+)|(NULL)|replace\(|char\((10|13|0)\)")
TRACE = re.compile(rb"^p[0-9]{5}$")


def scalar(s, i):
    t = TERM.match(s, i)
    if not t:
        raise ValueError("Unexpected data encoding at offset " + str(i))
    if t[1] is not None:
        return t[1].replace(b"''", b"'"), t.end()
    if t[2] is not None:
        return int(t[2]), t.end()
    if t[3]:
        return None, t.end()
    if t[4]:
        return bytes([int(t[4])]), t.end()
    a, j = scalar(s, t.end())
    b, k = scalar(s, j + 1)
    c, h = scalar(s, k + 1)
    if not (
        s[j : j + 1] == s[k : k + 1] == b","
        and s[h : h + 1] == b")"
        and all(type(x) == bytes for x in (a, b, c))
        and 1 <= len(b) <= 16
        and len(c) == 1
    ):
        raise ValueError("Invalid replacement")
    return a.replace(b, c), h + 1


def parse(s, i):
    result = []
    while True:
        v, i = scalar(s, i)
        result.append(v)
        if s[i:] == b");\n":
            return result
        if s[i : i + 1] != b",":
            raise ValueError("Wrong export format")
        i += 1


def canon(s):
    return "\n".join(line.rstrip() for line in s.rstrip().splitlines())


def tests(uid, values):
    distinct = defaultdict(set)
    for _, x, y, _ in values:
        x = x.replace("\r\n", "\n")
        y = canon(y)
        if (
            0 < len(x) <= 360
            and x.strip()
            and 0 < len(y) <= 180
            and x.isascii()
            and y.isascii()
            and "\x00" not in x + y
        ):
            distinct[x.rstrip("\n")].add((x, y))
    unique = []
    for options in distinct.values():
        if len({y for x, y in options}) != 1:
            continue
        x, y = min(options)
        unique.append([x, y])
    if len(unique) < 12:
        return [], []
    ordered = sorted(unique, key=lambda row: digest([SEED, uid, row[0]]))
    boundary = min(BUDGET, len(ordered) - 6)
    return ordered[:boundary], ordered[boundary : boundary + RESERVE]


def digest(x):
    return sha256(
        json.dumps(x, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode()
    ).hexdigest()


def read_dump(path):
    """Select only the active Python test partition. No user or author fields retained."""
    if path.stat().st_size != 2099563917:
        raise ValueError("Expected the uncompressed RunBugRun v2 text export")
    with path.open("rb") as data:
        if hash_stream(data) != RAW:
            raise ValueError("Incorrect dump checksum")
        data.seek(0)
        bugs = []
        inputs = defaultdict(list)
        for line in data:
            if line.startswith(START["bugs"]):
                r = parse(line, len(START["bugs"]))
                if len(r) != 21:
                    raise ValueError("Unexpected bug format")
                if r[7] == 5 and r[17] == 1 and r[11] == 2:
                    if not TRACE.fullmatch(r[3]):
                        raise ValueError("Unexpected exercise format")
                    bugs.append(
                        (digest(["mend-v1", str(r[0])]), r[3].decode("ascii"), r[1].decode())
                    )
            elif line.startswith(START["tests"]):
                r = parse(line, len(START["tests"]))
                if len(r) != 9:
                    raise ValueError("Unexpected test format")
                _, p, tid, x, y, _, _, origin, active = r
                if active == 1 and x is not None and y is not None:
                    inputs[p.decode("ascii")].append((tid, x.decode(), y.decode(), origin))
    return sorted(bugs), inputs


def hash_stream(data):
    h = sha256()
    while chunk := data.read(1 << 20):
        h.update(chunk)
    return h.hexdigest()


def panel(path):
    bugs, inputs = read_dump(path)
    mask = (HERE / "selection.txt").read_text(encoding="ascii").split()
    if len(bugs) != len(mask) or len(bugs) != 7836:
        raise ValueError("Expected 7,836 submissions")
    active = [(name, raw, slot) for (_, name, raw), slot in zip(bugs, mask) if slot != "--"]
    tasks = {k: tests(k, inputs[k]) for k in sorted({name for name, _, _ in active})}
    labels = {k: i + 1 for i, k in enumerate(tasks)}
    result = []
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        for name, text, slots in active:
            given, held = tasks[name]
            if len(slots) != 2 or slots[0] == slots[1] or not held:
                raise ValueError("Invalid selection")
            pair = [given[int(s)] for s in slots]
            source = ast.unparse(ast.parse(text))
            result.append((labels[name], source, pair, given, held))
    if len(result) != 1158 or len(tasks) != 163 or sum(len(r[-1]) for r in result) != 27184:
        raise ValueError("Benchmark population differs")
    if (
        digest([r[1] for r in result])
        != "fc591bd8f80986540138d48e98203ddf33ffc1f40d18f2d18b63476178cd193f"
    ):
        raise ValueError("Source normalization differs. Use CPython 3.12.13.")
    return result
