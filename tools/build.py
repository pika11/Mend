"""Assemble the two standalone HTML demos from their sources and the CLI's model."""

from __future__ import annotations
import argparse
import json
from pathlib import Path
import runpy

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"


def model():
    return runpy.run_path(str(ROOT / "mend.py"))["_packet"]()


def page(name, packet):
    shared = ["mend/model.js", "mend/editor.js"]
    if name == "mend":
        names = ("workshop", "memory", "examples", "art", "app")
        css, code = "/*STYLE*/", "/*SCRIPT*/"
    elif name == "swing":
        names = ("exchange", "tasks", "decks", "audio", "app")
        css, code = "/*CSS*/", "/*JS*/"
    else:
        raise ValueError(name)
    folder = WEB / name
    sources = shared + [f"{name}/{n}.js" for n in names]
    script = "\n;\n".join(
        [
            '"use strict"',
            (WEB / "python.js").read_text(),
            "const packet = " + packet.replace("<", "\\u003c"),
            *((WEB / path).read_text() for path in sources),
        ]
    )
    template = (folder / "index.html").read_text()
    if "</script" in script.lower() or template.count(css) != 1 or template.count(code) != 1:
        raise ValueError("Unexpected script or template marker")
    return template.replace(css, (folder / "style.css").read_text()).replace(code, script).encode()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    opts = parser.add_mutually_exclusive_group()
    opts.add_argument(
        "--packet", action="store_true", help="Write the quantized model to stdout as JSON"
    )
    opts.add_argument(
        "--check", action="store_true", help="Verify the existing HTML files byte for byte"
    )
    args = parser.parse_args()
    packet = json.dumps(model(), sort_keys=True, separators=(",", ":"), allow_nan=False)
    if args.packet:
        print(packet)
        return
    for name in ("mend", "swing"):
        content = page(name, packet)
        dest = ROOT / "demo" / name / "index.html"
        if args.check:
            if not dest.is_file() or dest.read_bytes() != content:
                raise SystemExit("Rebuild the HTML files using python3 tools/build.py")
        else:
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(content)
        print(dest.relative_to(ROOT), len(content), "bytes")


if __name__ == "__main__":
    main()
