"""Translate editor operations to small, reviewable changes in a VS Code buffer."""

from __future__ import annotations

import ast
import difflib
import io
import json
import math
import sys
import tokenize
from pathlib import Path

# Isolated Python (-I -S). Load only the adjacent packaged editor.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from mend import (  # noqa: E402
    BUCKETS,
    PLAIN,
    SPECIAL,
    TYPES,
    _get_editor,
    _packet,
    around,
    expand,
    kind,
    normalize,
    number,
    source_for,
    text_form,
    tokens,
    units,
)


def span(a, b):
    i = 0
    while i < min(len(a), len(b)) and a[i] == b[i]:
        i += 1
    j = len(a)
    k = len(b)
    while j > i and k > i and a[j - 1] == b[k - 1]:
        j -= 1
        k -= 1
    return i, j, k


def lesson(left, right):
    """Derive the operation from one observed change without a hand-authored action list."""
    i, j, k = span(left, right)
    old = left[i:j]
    new = right[i:k]
    if not (old or new) or i >= len(left) or max(len(old), len(new)) > 10:
        return None
    rewrite = []
    refs = {}
    for s in new:
        if s in PLAIN or s in TYPES:
            rewrite.append(s)
            continue
        if len(old) == 1 and len(new) == 1:
            key = next(
                (op for op in ("@inc", "@dec", "@ten", "@tenth") if number(old[0], op) == s), None
            )
            if key is None:
                key = next(
                    (
                        op
                        for op in ("@upper", "@lower", "@title", "@strip")
                        if text_form(old[0], op) == s
                    ),
                    None,
                )
            if key is not None:
                rewrite.append(key)
                continue
        label = kind(s)
        if label not in BUCKETS:
            return None
        if label not in refs:
            refs[label] = around(left, i, label)
        if s not in refs[label]:
            return None
        rewrite.append(label + str(refs[label].index(s)))
    return i, (tuple(map(kind, old)), tuple(rewrite))


def compare(one, two):
    # Compare from the insertion point outwards. A mismatch permits weaker distant evidence.
    same = 0
    for rev, m, n in zip((True, False), one, two):
        a1 = list(reversed(m)) if rev else m
        b1 = list(reversed(n)) if rev else n
        contiguous = True
        for i, (c, d) in enumerate(zip(a1, b1)):
            if c == d:
                same += (1.0 if contiguous else 0.15) / (1 + i * 0.45)
            else:
                contiguous = False
        if len(a1) == len(b1) < 6 and contiguous:
            same += 0.5
    return same


def _row_offsets(text):
    return [0] + [i + 1 for i, s in enumerate(text) if s == "\n"]


def _index(lines, point, text):
    row, column = point
    return min(len(text), lines[row - 1] + column) if 1 <= row <= len(lines) else len(text)


def _sig(t):
    if t.type in (tokenize.NUMBER, tokenize.STRING):
        try:
            return (t.type, ast.dump(ast.parse(t.string, mode="eval")))
        except (SyntaxError, ValueError, OverflowError, RecursionError):
            pass
    return t.type, SPECIAL.get(t.type, t.string)


def _locations(raw, canonical):
    before = list(map(_sig, tokens(raw)))
    desired = list(map(_sig, tokens(canonical)))
    if before == desired:
        return list(range(len(desired)))
    mapping = [None] * len(desired)
    for i, j, n in difflib.SequenceMatcher(
        None, desired, before, autojunk=False
    ).get_matching_blocks():
        mapping[i : i + n] = range(j, j + n)
    return mapping


def _horizontal(text, start, end):
    if "\n" in text[start:end] or "\r" in text[start:end]:
        return False
    return True


def _squeeze(old, new, start, end):
    """Shrink repeated boundary characters, preserving a whole visible operator when possible."""
    txt = old[start:end]
    if len(txt) > 1 and new and not any(x.isspace() for x in txt + new):
        return start, end, new
    i, j, k = span(txt, new)
    return start + i, start + j, new[i:k]


def local_edit(raw, canonical, wanted):
    """Return a checked range and replacement or abstain. Never replace a whole formatted file."""
    if wanted == canonical:
        return None
    old = tokens(canonical)
    target = tokens(wanted)
    original = tokens(raw)
    i, j, k = span(list(map(_sig, old)), list(map(_sig, target)))
    if (j == i and k == i) or any(t.type in SPECIAL for t in old[i:j] + target[i:k]):
        return None
    mapping = _locations(raw, canonical)
    lines = _row_offsets(raw)
    pos = _row_offsets(wanted)
    if i < j:
        matched = mapping[i:j]
        if None in matched or matched != list(range(matched[0], matched[0] + len(matched))):
            return None
        low = _index(lines, original[matched[0]].start, raw)
        high = _index(lines, original[matched[-1]].end, raw)
    else:
        if i < len(mapping) and mapping[i] is not None:
            low = _index(lines, original[mapping[i]].start, raw)
        elif i and mapping[i - 1] is not None:
            low = _index(lines, original[mapping[i - 1]].end, raw)
        else:
            return None
        high = low
    if not _horizontal(raw, low, high) or any(
        t.type == tokenize.COMMENT
        and _index(lines, t.start, raw) < high
        and _index(lines, t.end, raw) > low
        for t in tokenize.generate_tokens(io.StringIO(raw).readline)
    ):
        return None
    if i == k:
        insertion = ""
        if raw[low - 1 : low] == " " and (
            raw[high : high + 1] in (" ", ")", "]", ",", ":", "")
            or raw[high : high + 1] in ("\r", "\n")
        ):
            low -= 1
        elif raw[high : high + 1] == " " and (
            not low or raw[low - 1 : low] in ("(", "[", " ", "\n")
        ):
            high += 1
    else:
        start = _index(pos, target[i].start, wanted)
        end = _index(pos, target[k - 1].end, wanted)
        insertion = wanted[start:end]
        if not _horizontal(wanted, start, end):
            return None
        if start > 0 and wanted[start - 1] == " " and low and not raw[low - 1].isspace():
            insertion = " " + insertion
        if wanted[end : end + 1] == " " and high < len(raw) and not raw[high].isspace():
            insertion += " "
    start, end, new = _squeeze(raw, insertion, low, high)
    if start == end and not new:
        return None
    if max(end - start, len(new)) > 144:
        return None
    result = raw[:start] + new + raw[end:]
    try:
        if normalize(result) != wanted:
            return None
    except ValueError:
        return None
    left = raw.rfind("\n", 0, start) + 1
    right = raw.find("\n", end)
    right = right if right >= 0 else len(raw)
    line = raw.count("\n", 0, start)
    return dict(
        start=start,
        stop=end,
        replacement=new,
        removed=raw[start:end],
        line=line,
        column=start - left,
        before=raw[left:right].removesuffix("\r"),
        after=(raw[left:start] + new + raw[end:right]).removesuffix("\r"),
    )


def block_edit(raw, canonical, wanted):
    """Translate up to three changed logical lines. Refuse to rewrite a commented block."""
    old = canonical.split("\n")
    new = wanted.split("\n")
    i, j, k = span(old, new)
    if max(j - i, k - i) > 3 or i == j == k or (i == 0 and j == len(old)):
        return None
    a = tokens(canonical)
    b = tokens(raw)
    loc = _locations(raw, canonical)
    # Find the original row of each canonical line from its surviving lexical anchors.
    rows = {}
    for item, m in zip(a, loc):
        if item.type not in SPECIAL and m is not None:
            rows.setdefault(item.start[0] - 1, set()).add(b[m].start[0] - 1)
    lines = _row_offsets(raw)
    eol = "\r\n" if "\r\n" in raw else "\n"
    if eol == "\r\n" and "\n" in raw.replace(eol, ""):
        return None
    start_line = None
    body = eol.join(new[i:k])
    if j > i:
        indexes = []
        for row in range(i, j):
            if len(rows.get(row, ())) != 1:
                return None
            indexes.append(next(iter(rows[row])))
        if indexes != list(range(indexes[0], indexes[0] + len(indexes))):
            return None
        start_line = indexes[0]
        low = lines[start_line]
        next_line = indexes[-1] + 1
        high = lines[next_line] if next_line < len(lines) else len(raw)
        if not _horizontal(raw, low, high) and any(
            not row.strip() for row in raw[low:high].splitlines()
        ):
            return None
        if body and raw[low:high].endswith(eol):
            body += eol
        if not body and high == len(raw) and not raw.endswith(eol) and low >= len(eol):
            low -= len(eol)
    elif i == len(old):
        low = high = len(raw)
        body = body + eol if raw.endswith(eol) else eol + body
    elif len(rows.get(i, ())) == 1:
        start_line = next(iter(rows[i]))
        low = high = lines[start_line]
        body += eol
    else:
        return None
    if max(len(body), high - low) > 256 or raw[low:high] == body:
        return None

    def comments(text):
        return [
            t.string
            for t in tokenize.generate_tokens(io.StringIO(text).readline)
            if t.type == tokenize.COMMENT
        ]

    if any(
        t.type == tokenize.COMMENT and low <= _index(lines, t.start, raw) < high
        for t in tokenize.generate_tokens(io.StringIO(raw).readline)
    ):
        return None
    result = raw[:low] + body + raw[high:]
    try:
        if (
            normalize(result) != wanted
            or comments(raw) != comments(result)
            or raw.endswith(eol) != result.endswith(eol)
        ):
            return None
    except (ValueError, tokenize.TokenError, IndentationError):
        return None
    return dict(
        start=low,
        stop=high,
        replacement=body,
        removed=raw[low:high],
        before=raw[low:high],
        after=body,
        line=raw.count("\n", 0, low),
        column=len(raw[:low].rsplit("\n", 1)[-1]),
        block=True,
    )


MEMORY_LIMIT = 24
RADIUS = 6
MAX_PAYLOAD = 98304
_EVENTS = ("@inc", "@dec", "@ten", "@tenth", "@upper", "@lower", "@title", "@strip")
_REFS = {f"{t}{k}" for t in BUCKETS for k in range(8)}
_ALLOWED_BEFORE = PLAIN | set(TYPES) | set(BUCKETS)
_ALLOWED_AFTER = PLAIN | set(TYPES) | _REFS | set(_EVENTS)


def _validate(value):
    if not isinstance(value, dict) or sorted(value) != ["rule", "sides"]:
        raise ValueError("Invalid lesson.")
    r = value["rule"]
    ctx = value["sides"]
    if (
        not isinstance(r, (tuple, list))
        or len(r) != 2
        or not isinstance(ctx, (tuple, list))
        or len(ctx) != 2
    ):
        raise ValueError("Invalid lesson.")
    for k, seq in enumerate([*r, *ctx]):
        allowed = _ALLOWED_AFTER if k == 1 else _ALLOWED_BEFORE
        if (
            not isinstance(seq, (list, tuple))
            or len(seq) > (RADIUS if k >= 2 else 10)
            or not all(isinstance(t, str) and t in allowed for t in seq)
        ):
            raise ValueError("Invalid lesson.")
    if not (r[0] or r[1]):
        raise ValueError("Empty edit.")
    return (tuple(r[0]), tuple(r[1])), (tuple(ctx[0]), tuple(ctx[1]))


def _explain(seq):
    if not seq:
        return "∅"
    parts = []
    for w in seq:
        if w.startswith("@var"):
            w = "name" + w[4:]
        if w.startswith("@text"):
            w = "text" + w[5:]
        if w.startswith("@num"):
            w = "number" + w[4:]
        parts.append({"@up": "indent", "@down": "dedent", "@line": "↵"}.get(w, w))
    return " ".join(parts)


def _shadow(text):
    """Mask non-ASCII comment characters for ranking, never in the user's document."""
    if not isinstance(text, str) or len(text) > 1024:
        raise ValueError("Use a Python script up to 1,024 characters.")
    if text.isascii():
        return text
    lines = text.split("\n")
    try:
        for t in tokenize.generate_tokens(io.StringIO(text).readline):
            if t.type == tokenize.COMMENT and not t.string.isascii():
                row, col = t.start
                lines[row - 1] = (
                    lines[row - 1][:col]
                    + t.string.encode("ascii", "replace").decode("ascii")
                    + lines[row - 1][t.end[1] :]
                )
    except (tokenize.TokenError, IndentationError, ValueError) as err:
        raise ValueError("Check Python syntax.") from err
    src = "\n".join(lines)
    if len(src) != len(text) or not src.isascii():
        raise ValueError("Use ASCII in the code. Comments can contain other characters.")
    return src


def learn(before, after):
    x, y = units(normalize(_shadow(before))), units(normalize(_shadow(after)))
    if x == y:
        raise ValueError(
            "Change the program first. Comments and spacing alone will not teach a repair."
        )
    result = lesson(x, y)
    if not result or expand(x, *result) != y:
        raise ValueError(
            "Try one change of up to ten symbols per side. New names or literals may not fit."
        )
    i, r = result
    symbols = tuple(map(kind, x))
    edge = i + len(r[0])
    example = dict(rule=r, sides=[symbols[max(0, i - RADIUS) : i], symbols[edge : edge + RADIUS]])
    _validate(example)
    known = any((tuple(a), tuple(b)) == r for a, b in _packet()["rules"])
    return dict(example=example, title=_explain(r[0]) + " → " + _explain(r[1]), outside=not known)


def retrieve(editor, canonical, examples):
    ts = units(canonical)
    kinds = tuple(map(kind, ts))
    scores = {}
    peak = [-math.inf if editor is not None else 0.0] * len(ts)
    trained = {}
    seen = set()
    if editor is not None:
        trained = {(tuple(a), tuple(b)): j for j, (a, b) in enumerate(editor.rules)}
        for neg, i, s in editor.scores(ts):
            scores[i, s] = -neg
            peak[i] = max(peak[i], -neg)
    best = max(peak)
    index = {}
    for n, example in enumerate(examples):
        rule, sides = _validate(example)
        index.setdefault(rule, []).append((sides, n))
    events = []
    for rule, views in index.items():
        old = rule[0]
        k = trained.get(rule)
        for j in range(len(ts)):
            end = j + len(old)
            if kinds[j:end] != old:
                continue
            window = kinds[max(0, j - RADIUS) : j], kinds[end : end + RADIUS]
            agreement, memory = max((compare(window, ctx), n) for ctx, n in views)
            if editor is None and agreement < 1.5:
                continue
            saliency = max(-6.0, peak[j] - best)
            conditional = 0 if k is None else max(-6.0, scores.get((j, k), -math.inf) - peak[j])
            merit = (
                agreement
                + math.log(len(views))
                + 0.6 * math.log(1 + len(old))
                + 0.22 * saliency
                + 0.1 * conditional
            )
            events.append((-merit, j, rule, memory))
    for _, j, rule, memory in sorted(events)[:128]:
        edited = expand(ts, j, rule)
        if not edited or edited == ts:
            continue
        code = source_for(edited)
        if not code or code in seen or code == canonical:
            continue
        seen.add(code)
        yield dict(
            code=code, memory=memory, outside=None if editor is None else rule not in trained
        )
        if len(seen) == 4:
            return


def suggest_edits(raw, examples, mode="both"):
    if mode not in ("both", "lessons", "model"):
        raise ValueError("Choose a ranking mode.")
    if type(examples) != list or len(examples) > MEMORY_LIMIT:
        raise ValueError("Use up to 24 lessons.")
    if type(raw) != str or "\r" in raw.replace("\r\n", "") or "\x00" in raw:
        raise ValueError("Use Python text with Unix or Windows line endings.")
    unmasked = raw
    raw = _shadow(raw)
    original = normalize(raw)
    editor = None if mode == "lessons" else _get_editor()
    choices = list(retrieve(editor, original, examples)) if examples and mode != "model" else []
    if editor is not None:
        choices += editor.propose(raw)["proposals"]
    seen = set()
    result = []
    for item in choices:
        wanted = item["code"]
        if wanted in seen:
            continue
        seen.add(wanted)
        local = local_edit(raw, original, wanted) or block_edit(raw, original, wanted)
        if local:
            if raw != unmasked and not local.get("block"):
                start, stop = local["start"], local["stop"]
                prev = unmasked.split("\n")[local["line"]].removesuffix("\r")
                left = local["column"]
                suffix = prev[left + stop - start :]
                local.update(before=prev, after=prev[:left] + local["replacement"] + suffix)
            result.append(
                dict(
                    **local,
                    memory=item.get("memory"),
                    outside=item.get("outside", False),
                    rank=len(seen),
                )
            )
        if len(seen) == 8:
            break
    return dict(count=len(seen), patches=result, model=editor is not None)


def protocol(payload):
    if not isinstance(payload, dict):
        raise ValueError("Invalid request.")
    kind = payload.get("op")
    if kind == "learn":
        return learn(payload.get("before"), payload.get("source"))
    if kind == "suggest":
        text = payload.get("source")
        result = suggest_edits(text, payload.get("examples", []), payload.get("mode", "both"))
        for patch in result["patches"]:
            for k in ("start", "stop"):
                patch[k] = len(text[: patch[k]].encode("utf-16-le")) // 2
            patch["column"] = (
                len(text.split("\n")[patch["line"]][: patch["column"]].encode("utf-16-le")) // 2
            )
        return result
    raise ValueError("Expected a suggestion or a lesson.")


def rpc():
    try:
        blob = sys.stdin.buffer.read(MAX_PAYLOAD + 1)
        if len(blob) > MAX_PAYLOAD:
            raise ValueError("Request is too large.")
        answer = dict(ok=True, result=protocol(json.loads(blob.decode("utf-8"))))
    except (ValueError, RecursionError, TypeError, KeyError, IndexError, OverflowError) as error:
        answer = dict(
            ok=False,
            error=str(error) if type(error) == ValueError else "Unsupported code or request.",
        )
    sys.stdout.write(
        json.dumps(answer, separators=(",", ":"), allow_nan=False, ensure_ascii=True) + "\n"
    )


if __name__ == "__main__":
    rpc()
