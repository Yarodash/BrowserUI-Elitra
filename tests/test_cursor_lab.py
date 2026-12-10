"""The cursor lab's quick subset (8 scenarios, gaps scaled to 0.3): the agent cursor of bridge/browser-elitra.user.js in
headless Chromium — smooth, always visibly working, frames on the right elements, typing, colours, no console errors.
Run: python -I tests/test_cursor_lab.py   (needs Python Playwright + a Chromium in Playwright's cache; skipped without)
Full lab (52 scenarios, report): python tests/cursor_lab/run.py, see tests/cursor_lab/README.md.
"""
import subprocess
import sys
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class CursorLabQuick(unittest.TestCase):
    def test_quick_subset(self):
        try:
            import playwright  # noqa: F401
        except ImportError:
            self.skipTest("Python Playwright is not installed")
        t = time.time()
        r = subprocess.run([sys.executable, "-I", str(ROOT / "tests" / "cursor_lab" / "run.py"), "--quick", "--no-frames", "--no-bench", "-j", "4"],
                           cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=300)
        print(r.stdout[-4000:], r.stderr[-2000:])
        if "no Chromium" in r.stdout + r.stderr:
            self.skipTest("no Chromium in Playwright's cache")
        self.assertEqual(r.returncode, 0, "a quick lab scenario failed (see above)")
        print(f"quick lab: {time.time() - t:.0f} s")


if __name__ == "__main__":
    unittest.main(verbosity=2)
