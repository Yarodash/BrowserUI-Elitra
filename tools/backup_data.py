"""Daily backup of data/ (not in git: cron.json, infra_requests.jsonl, infra/prompt_history, infra/transcript.jsonl,
launchers.json, page-scripts, logs, ...) to D:\\BrowserUI-Elitra-backup\\<YYYY-MM-DD>\\data, keeping the newest KEEP days.

  .venv/Scripts/python.exe -I tools/backup_data.py [--dest DIR] [--keep N]

Run by the cron job «Бэкап data/» at 03:00. A file that cannot be read (locked log) is skipped and reported, the rest is
copied; exit code 1 only when nothing could be copied. A second run on the same day refreshes that day's copy.
"""
import argparse
import datetime as dt
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data"
DEST = Path("D:/BrowserUI-Elitra-backup")
KEEP = 14
DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def copy_tree(src, dst):
    ok, failed = 0, []
    for p in src.rglob("*"):
        rel = p.relative_to(src)
        target = dst / rel
        try:
            if p.is_dir():
                target.mkdir(parents=True, exist_ok=True)
            elif p.is_file():
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(p, target)
                ok += 1
        except OSError as e:
            failed.append(f"{rel}: {e}")
    return ok, failed


def prune(dest, keep):
    days = sorted((d for d in dest.iterdir() if d.is_dir() and DAY.match(d.name)), key=lambda d: d.name)
    old = days[:-keep] if keep > 0 else []
    for d in old:
        shutil.rmtree(d, ignore_errors=True)
    return [d.name for d in old]


def main(argv=None):
    ap = argparse.ArgumentParser(description="backup data/ to a dated folder, keep the newest N")
    ap.add_argument("--dest", default=str(DEST))
    ap.add_argument("--keep", type=int, default=KEEP)
    ap.add_argument("--src", default=str(SRC))
    a = ap.parse_args(argv)
    src, dest = Path(a.src), Path(a.dest)
    if not src.is_dir():
        print("нет папки", src)
        return 1
    day = dest / dt.date.today().isoformat()
    ok, failed = copy_tree(src, day / "data")
    removed = prune(dest, a.keep)
    print(f"бэкап {src} -> {day / 'data'}: файлов {ok}, пропущено {len(failed)}, удалено старых: {', '.join(removed) or 'нет'}")
    for f in failed[:20]:
        print("  пропущен", f)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
