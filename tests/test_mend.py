"""Standard library checks for the downloadable editor and the published counts."""

import ast
import base64
import json
import math
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "mend.py"
MEND = runpy.run_path(str(SCRIPT))
REPORT = runpy.run_path(str(ROOT / "research" / "report.py"))
DEMO = 'height, minimum = map(int, input().split())\nif height <= minimum:\n    print("No")\nelse:\n    print("Yes")\n'


class EditorTest(unittest.TestCase):
    def test_weights_and_rules(self):
        data = MEND["_packet"]()
        layers = data["network"]
        self.assertEqual(sum(math.prod(s) for s, _ in layers.values()), 123027)
        self.assertEqual(sum(len(base64.b64decode(b)) for _, b in layers.values()), 127635)
        self.assertEqual(len(data["rules"]), 211)
        self.assertEqual(len(data["prior"]), 211)
        self.assertEqual(layers["score.weight"][0], [211, 64])
        self.assertEqual(layers["score.bias"][0], [211])
        for before, after in data["rules"]:
            for token in before + after:
                try:
                    value = ast.literal_eval(token)
                except (SyntaxError, ValueError):
                    continue
                self.fail(f"Unexpected fixed value in operation {value!r}")

    def test_proposals(self):
        result = MEND["suggest"](DEMO)
        codes = [row["code"] for row in result["proposals"]]
        self.assertEqual(len(codes), 8)
        self.assertEqual(len(set(codes)), len(codes))
        self.assertNotIn(result["original"], codes)
        self.assertEqual(codes[0], result["original"].replace("<=", "<"))
        self.assertEqual(MEND["suggest"](DEMO, 3)["proposals"], result["proposals"][:3])
        for code in codes:
            ast.parse(code)

    def test_rejected_inputs(self):
        for text in ("", "# hello", "n =", "print('é')", "1" * 1025, "x=1\n" * 70):
            with self.subTest(text=text), self.assertRaises(ValueError):
                MEND["suggest"](text)
        for n in (0, 9, 1.5, True):
            with self.subTest(n=n), self.assertRaises(ValueError):
                MEND["suggest"](DEMO, n)

    def test_cli_stdin(self):
        data = subprocess.check_output(
            [sys.executable, "-IS", str(SCRIPT), "--json", "-n", "2", "-"],
            input=DEMO,
            text=True,
        )
        self.assertEqual(json.loads(data), dict(MEND["suggest"](DEMO, 2), verified=False))

    def test_no_execution_or_writes(self):
        with tempfile.TemporaryDirectory() as folder:
            script = Path(folder) / "example.py"
            source = "open('marker', 'w').write('ran')\n"
            script.write_text(source, encoding="ascii")
            subprocess.check_output([sys.executable, "-IS", str(SCRIPT), script.name], cwd=folder)
            self.assertEqual(list(Path(folder).iterdir()), [script])
            self.assertEqual(script.read_text(encoding="ascii"), source)


class ScorecardTest(unittest.TestCase):
    def test_budget(self):
        choose = REPORT["choose"]
        for a, b, expected in (
            ((4, "wrong"), (1, "pass"), "wrong"),
            ((5, "pass"), (4, "wrong"), "wrong"),
            ((0, "none"), (2, "pass"), "pass"),
            ((1, "unresolved"), (1, "pass"), "unresolved"),
            ((5, "pass"), (5, "pass"), "none"),
        ):
            self.assertEqual(choose({"mend": a, "qwen": b}, "mend"), expected)

    def test_totals(self):
        rows = list(REPORT["records"]())
        self.assertEqual(len(rows), 1158)
        self.assertEqual(len({group for group, *_ in rows}), 163)
        scores = REPORT["totals"](rows)
        for name, expected in (
            ("mend", (299, 56, 0, 803, 208)),
            ("lookup", (265, 73, 0, 820, 153)),
            ("qwen", (314, 90, 2, 752, 195)),
            ("lookup_hybrid", (388, 96, 2, 672, 153)),
            ("hybrid", (405, 79, 2, 672, 208)),
        ):
            keys = ("pass", "wrong", "unresolved", "none", "first")
            self.assertEqual(tuple(scores[name][k] for k in keys), expected)
        self.assertEqual(
            REPORT["compare"](rows, "hybrid", "qwen"),
            dict(gained=127, lost=36, points=8.1938),
        )


if __name__ == "__main__":
    unittest.main()
