"""Recreate the scorecard from numeric outcomes. No model, dataset, or network required."""

from __future__ import annotations
import argparse
import csv
from collections import Counter, defaultdict
from pathlib import Path
from statistics import fmean

DATA = Path(__file__).with_name("paired.csv")
SOLO = ("mend", "qwen", "lookup")
NAMES = {
    "mend": "Mend",
    "qwen": "Qwen",
    "lookup": "Lookup",
    "lookup_hybrid": "Lookup + Qwen",
    "hybrid": "Mend + Qwen",
}
OUTCOMES = ("pass", "wrong", "unresolved", "none")
PAIRS = [
    ("hybrid", "qwen"),
    ("hybrid", "mend"),
    ("hybrid", "lookup_hybrid"),
    ("mend", "qwen"),
    ("mend", "lookup"),
]


def choose(picks, first):
    """Try four suggestions from first. Only on abstention try Qwen's first four."""
    for label in (first, "qwen"):
        rank, status = picks[label]
        if 1 <= rank <= 4:
            return status
    return "none"


def records():
    with DATA.open(newline="", encoding="ascii") as f:
        for r in csv.DictReader(f):
            group = int(r["group"])
            picks = {k: (int(r[k + "_rank"]), r[k + "_outcome"]) for k in SOLO}
            direct = {k: int(r[k + "_first"]) for k in SOLO}
            for k, (rank, answer) in picks.items():
                if (
                    answer not in OUTCOMES
                    or rank not in range(9)
                    or (rank == 0) != (answer == "none")
                    or direct[k] not in (0, 1)
                ):
                    raise ValueError("Invalid result in " + k)
            result = {k: v[1] for k, v in picks.items()}
            for hybrid, first in (("lookup_hybrid", "lookup"), ("hybrid", "mend")):
                result[hybrid] = choose(picks, first)
                direct[hybrid] = direct[first]
            yield group, result, direct


def totals(rows):
    out = {}
    for k in NAMES:
        counter = Counter(r[k] for g, r, d in rows)
        out[k] = {name: counter[name] for name in OUTCOMES}
        out[k]["first"] = sum(d[k] for g, r, d in rows)
    return out


def compare(rows, a, b, bootstrap=False):
    by_group = defaultdict(list)
    for group, r, _ in rows:
        by_group[group].append(int(r[a] == "pass") - int(r[b] == "pass"))
    means = [fmean(by_group[k]) for k in sorted(by_group)]
    out = dict(
        gained=sum(row.count(1) for row in by_group.values()),
        lost=sum(row.count(-1) for row in by_group.values()),
        points=round(100 * fmean(means), 4),
    )
    if bootstrap:
        import numpy as np

        v = np.array(means, dtype=np.float64)
        rng = np.random.default_rng(450826)
        scores = np.concatenate(
            [v[rng.integers(len(v), size=(500, len(v)))].mean(axis=1) for _ in range(40)]
        )
        out["interval"] = np.round(100 * np.quantile(scores, [0.025, 0.975]), 4).tolist()
    return out


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--bootstrap",
        action="store_true",
        help="Generate 95 percent paired exercise intervals using NumPy",
    )
    args = p.parse_args()
    rows = list(records())
    print(len(rows), "programs on", len({t[0] for t in rows}), "exercises")
    print(f"{'System':<17} {'First':>6} {'Pass':>6} {'Wrong':>6} {'Unresolved':>11} {'None':>6}")
    for k, v in totals(rows).items():
        print(
            f"{NAMES[k]:<17} {v['first']:6} {v['pass']:6} {v['wrong']:6} {v['unresolved']:11} {v['none']:6}"
        )
    print(
        "\nPaired changes in confirmed repairs, with percentage points weighted equally by exercise"
    )
    for a, b in PAIRS:
        delta = compare(rows, a, b, args.bootstrap)
        print(NAMES[a], "vs", NAMES[b], delta)


if __name__ == "__main__":
    main()
