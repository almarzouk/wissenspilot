"""wpctl: migrate | seed | reset | purge | index-pending."""

import argparse
import sys

from alembic import command
from alembic.config import Config


def main() -> None:
    ap = argparse.ArgumentParser(prog="wpctl")
    ap.add_argument("cmd", choices=["migrate", "seed", "purge", "index-pending"])
    ap.add_argument("--yes", action="store_true", help="confirm destructive seed (wipes all data)")
    args = ap.parse_args()
    if args.cmd == "migrate":
        command.upgrade(Config("alembic.ini"), "head")
        return
    from app.core.db import _factory

    db = _factory()()
    try:
        if args.cmd == "seed":
            if not args.yes:
                print("seed löscht alle Daten. Mit --yes bestätigen.")
                sys.exit(2)
            from app.seed.seeder import seed

            seed(db, verbose=True)
        elif args.cmd == "purge":
            from app.worker import purge_expired

            purge_expired(db)
        elif args.cmd == "index-pending":
            from app.worker import process_one

            n = 0
            while process_one(db):
                n += 1
            print(f"{n} Aufträge verarbeitet")
    finally:
        db.close()


if __name__ == "__main__":
    main()
