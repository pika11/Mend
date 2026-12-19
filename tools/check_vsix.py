"""Check package bytes and optionally run scratch-tab tests in a disposable VS Code profile."""

from __future__ import annotations

import argparse
import json
import subprocess
import tempfile
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
EXT = ROOT / "extension"
FILES = (
    "extension.js",
    "engine.py",
    "LICENSE",
    "mend.py",
    "package.json",
    "panel.css",
    "panel.html",
    "panel.js",
    "README.md",
    "runner.js",
    "view.js",
)
BUILD = json.loads((EXT / "package.json").read_bytes())
ID = f"{BUILD['publisher']}.{BUILD['name']}"
VERSION = BUILD["version"]
DIST = ROOT / "dist" / f"{BUILD['name']}-{VERSION}.vsix"


def archived(name):
    return "LICENSE.txt" if name == "LICENSE" else name.lower()


def inspect(package):
    with ZipFile(package) as z:
        paths = {"extension/" + archived(k): EXT / k for k in FILES}
        expected = {*paths, "[Content_Types].xml", "extension.vsixmanifest"}
        if len(z.namelist()) != len(expected) or set(z.namelist()) != expected:
            raise ValueError("Unexpected package content")
        for member in z.namelist():
            body = z.read(member)
            if member in paths and paths[member].read_bytes() != body:
                raise ValueError("Source mismatch in " + member)
            if str(Path.home()).encode() in body and len(str(Path.home())) > 3:
                raise ValueError("Personal path in " + member)
    print(
        package.name,
        package.stat().st_size,
        "bytes",
        sha256(package.read_bytes()).hexdigest(),
        flush=True,
    )


def smoke(executable, package):
    base = ROOT / ".work/vsix"
    base.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="isolated-", dir=base) as tmp:
        folder = Path(tmp)
        user = folder / "profile"
        ext = folder / "extensions"
        settings = user / "User" / "settings.json"
        settings.parent.mkdir(parents=True)
        settings.write_text(
            json.dumps(
                {
                    "telemetry.telemetryLevel": "off",
                    "update.mode": "none",
                    "extensions.autoCheckUpdates": False,
                    "extensions.autoUpdate": False,
                    "workbench.startupEditor": "none",
                    "files.hotExit": "off",
                    "workbench.tips.enabled": False,
                    "extensions.ignoreRecommendations": True,
                    "chat.disableAIFeatures": True,
                }
            )
        )

        def command(*args, extensions=ext):
            extensions.mkdir(exist_ok=True)
            result = subprocess.run(
                [
                    executable,
                    "--disable-telemetry",
                    "--user-data-dir=" + str(user),
                    "--extensions-dir=" + str(extensions),
                    *args,
                ],
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                timeout=100,
                cwd=folder,
            )
            print(result.stdout.strip(), flush=True)
            result.check_returncode()
            return result.stdout

        command("--install-extension", str(package))
        inventory = command("--list-extensions", "--show-versions")
        if f"{ID}@{VERSION}" not in inventory.splitlines():
            raise ValueError("VSIX was not installed in the isolated directory")
        installed = next(ext.glob(f"{ID}-{VERSION}*"))
        for f in FILES:
            # VS Code may add metadata to the installed manifest.
            if (
                f != "package.json"
                and (installed / archived(f)).read_bytes() != (EXT / f).read_bytes()
            ):
                raise ValueError("Different installed bytes for " + f)
        command(
            "--wait",
            "--new-window",
            "--disable-updates",
            "--skip-welcome",
            "--skip-release-notes",
            "--disable-extensions",
            "--extensionDevelopmentPath=" + str(installed),
            "--extensionTestsPath=" + str(ROOT / "tests/mend_extension.cjs"),
            extensions=folder / "empty",
        )
        markers = []
        for log in user.glob("logs/*/window*/renderer.log"):
            for line in log.read_text(errors="replace").splitlines():
                if "MEND PASS" in line:
                    markers.append(line[line.index("MEND PASS") :])
                elif "AssertionError" in line:
                    print(line)
        print("\n".join(markers))
        if len(markers) < 4:
            for log in user.glob("logs/*/window*/renderer.log"):
                print(log.read_text(errors="replace")[-2200:])
            raise RuntimeError("No complete extension-host result")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--code", help="Path to a trusted desktop VS Code CLI to run the live test")
    parser.add_argument("--package", type=Path, default=DIST)
    args = parser.parse_args()
    inspect(args.package)
    if args.code:
        smoke(args.code, args.package.resolve())
