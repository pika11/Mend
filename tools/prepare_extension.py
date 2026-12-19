"""Prepare a standalone VSIX source directory from this checkout. No network access."""

from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]


def main():
    for name in ("LICENSE", "mend.py"):
        target = ROOT / "extension" / name
        if target.is_symlink():
            raise SystemExit(f"Refusing symlink {target}")
        shutil.copyfile(ROOT / name, target)
    (ROOT / "dist").mkdir(exist_ok=True)


if __name__ == "__main__":
    main()
