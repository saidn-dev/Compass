"""Commands for the machine Compass runs on when it is online (docs/online.md).

    python -m app.admin set-passcode compass-lan.json
    python -m app.admin backup compass.db backups
"""
import argparse
import os
import sqlite3
import sys
from contextlib import closing
from datetime import date
from getpass import getpass
from pathlib import Path

from app.lan import MIN_ONLINE, save_passcode

KEEP = 14  # nightly copies


def backup(db: Path, folder: Path, today: str) -> Path:
    """Copy the database while Compass runs, check the copy, and keep the newest KEEP."""
    if not db.exists():
        raise ValueError(f"There is no database at {db}.")
    folder.mkdir(parents=True, exist_ok=True)
    folder.chmod(0o700)
    target = folder / f"compass-{today}.db"
    temp = target.with_suffix(".part")
    temp.unlink(missing_ok=True)
    os.close(os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600))
    with closing(sqlite3.connect(db)) as source, closing(sqlite3.connect(temp)) as copy:
        source.backup(copy)
        if copy.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise ValueError("The copy is damaged. The older backups were kept.")
    os.replace(temp, target)
    for old in sorted(folder.glob("compass-????-??-??.db"))[:-KEEP]:
        old.unlink()
    return target


def set_passcode(path: Path) -> None:
    first = getpass(f"New Compass passcode ({MIN_ONLINE}+ characters): ")
    if getpass("Type it again: ") != first:
        raise ValueError("The two didn't match. Nothing was changed.")
    save_passcode(path, first, MIN_ONLINE)


def main() -> None:
    parser = argparse.ArgumentParser(prog="app.admin")
    commands = parser.add_subparsers(dest="command", required=True)
    one = commands.add_parser("set-passcode")
    one.add_argument("file", type=Path)
    two = commands.add_parser("backup")
    two.add_argument("db", type=Path)
    two.add_argument("folder", type=Path)
    args = parser.parse_args()
    try:
        if args.command == "backup":
            print(f"Saved {backup(args.db, args.folder, date.today().isoformat())}")
        else:
            set_passcode(args.file)
            print("Passcode saved. Restart Compass: every device will need the new one.")
    except ValueError as problem:
        sys.exit(str(problem))


if __name__ == "__main__":
    main()
