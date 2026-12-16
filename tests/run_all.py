"""Every test suite, one after another: python tests/run_all.py [part of a name …]   (npm test)

The suites run throw-away servers on free ports; ports 8766 / 8790 / 8791 and data/ are not touched. The browser suites need a
python with Playwright and its Chromium (else they are skipped), the .mjs ones need node."""
import os
import pathlib
import re
import subprocess
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent
suites = sorted([*ROOT.glob("bridge/tests/test_*.py"), *ROOT.glob("tests/test_*.py"), *ROOT.glob("tests/test_*.mjs")])
want = sys.argv[1:]
bad = []
for f in suites:
    if want and not any(w in f.name for w in want):
        continue
    t = time.time()
    r = subprocess.run(["node" if f.suffix == ".mjs" else sys.executable, str(f)], cwd=ROOT, capture_output=True, text=True, encoding="utf-8",
                       errors="replace", env={**os.environ, "PYTHONIOENCODING": "utf-8"})
    out = r.stdout + r.stderr
    skipped = re.search(r"skipped=(\d+)", out)
    print(f"{'ok  ' if r.returncode == 0 else 'FAIL'} {f.name:34} {time.time() - t:4.0f} s" + (f"  ({skipped[1]} skipped)" if skipped else ""), flush=True)
    if r.returncode:
        bad.append(f.name)
        print(out[-3000:])
print("FAILED: " + ", ".join(bad) if bad else "all ok")
sys.exit(bool(bad))
