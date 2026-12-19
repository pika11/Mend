"""Reproduce Mend rankings on a local RunBugRun v2 dump. Verification is optional."""

from __future__ import annotations
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import runpy
import sys
from time import monotonic

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import dataset  # noqa: E402
import report  # noqa: E402

MENU = "100a93691d0baad085eedf43b54a5842cedac2a43a1d8efca9899fdb873bfa70"


def grade(job, drafts, run):
    _, source, pair, given, held = job
    shown = [x for x, y in pair]
    wanted = [y for x, y in pair]
    candidate = None
    rank = 0
    for i, draft in enumerate(drafts, 1):
        if run(draft, shown) == wanted:
            candidate, rank = draft, i
            break

    # Only the two shown examples are available for selection. Verify later, in fresh stores.
    pool = pair + [p for p in given if p not in pair] + held
    xs = [x for x, y in pool]
    ys = [y for x, y in pool]
    if len(set(xs)) != len(xs):
        raise ValueError("Overlapping checks")
    initial = dict(zip((x for x, y in given), run(source, [x for x, y in given]), strict=True))
    current = run(source, xs)
    witness = any(
        initial[x] != want and initial[x] == got
        for (x, want), got in zip(pair, current[:2], strict=True)
    )
    first = run(drafts[0], xs)
    direct = int(witness and first == ys)
    if not rank:
        return rank, "none", direct
    actual = first if rank == 1 else run(candidate, xs)
    status = "wrong" if actual != ys else "pass" if witness else "unresolved"
    return rank, status, direct


def verify(panel, proposals, workers, limit):
    from guest.judge import run

    if run("print(int(input())+1)", ["1", "8"]) != ["2", "9"]:
        raise RuntimeError("Guest startup check failed")
    n = limit or len(panel)
    begin = monotonic()
    results = []
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = [
            pool.submit(grade, job, drafts, run)
            for job, drafts in zip(panel[:n], proposals[:n], strict=True)
        ]
        for i, future in enumerate(futures, 1):
            results.append(future.result())
            if i % 100 == 0:
                print(f"Checked {i}/{n} in {monotonic() - begin:.1f}s", flush=True)
    print(n, "cases", dict(Counter(v[1] for v in results)), "first", sum(v[2] for v in results))
    # Open the numeric reference outcomes only after predictions and verification are complete.
    reference = list(report.records())[:n]
    import csv

    with report.DATA.open(newline="", encoding="ascii") as f:
        ranks = [int(row["mend_rank"]) for row in csv.DictReader(f)][:n]
    mismatches = []
    for i, ((g, expected, direct), rank, actual) in enumerate(
        zip(reference, ranks, results, strict=True)
    ):
        if panel[i][0] != g or actual != (rank, expected["mend"], direct["mend"]):
            mismatches.append(i + 1)
    if mismatches:
        raise SystemExit(
            f"{len(mismatches)} different results. First row numbers {mismatches[:10]}"
        )
    print("Matched all requested ranks, outcomes and first suggestions.")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("dump", type=Path, help="Path to the uncompressed runbugrun.sql")
    p.add_argument(
        "--verify", action="store_true", help="Run the metered WASI checks after ranking"
    )
    p.add_argument("--workers", type=int, default=3, choices=range(1, 9))
    p.add_argument(
        "--limit", type=int, help="Only verify the first N rows after checking all rankings"
    )
    args = p.parse_args()
    if args.limit is not None and (not args.verify or not 1 <= args.limit <= 1158):
        p.error("--limit needs --verify and a number from 1 to 1158")
    print("Reading and checking the dataset locally", flush=True)
    jobs = dataset.panel(args.dump)
    suggest = runpy.run_path(str(HERE.parent / "mend.py"))["suggest"]
    proposals = []
    for i, (_, source, *_) in enumerate(jobs, 1):
        proposals.append([v["code"] for v in suggest(source)["proposals"]])
        if i % 200 == 0:
            print("Ranked", i, flush=True)
    if dataset.digest(proposals) != MENU:
        raise SystemExit("Proposal order or text differs. Check the Python version and model.")
    print(
        "Matched", sum(map(len, proposals)), "suggestions across", len(jobs), "programs", flush=True
    )
    if args.verify:
        verify(jobs, proposals, args.workers, args.limit)


if __name__ == "__main__":
    main()
