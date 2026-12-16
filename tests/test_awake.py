"""A tab bound to a session is not slowed down when Yarik is not in it (extension/bg/awake.js).

  python tests/test_awake.py [-v]
Chromium runs without Playwright here: Playwright keeps every page awake itself, by the same means."""
import json
import os
import signal
import subprocess
import sys
import time
import unittest

from ext_harness import A, ExtTest, chromium_exe, wait_for

PAGE = """<!doctype html><title>clock</title><pre id=n></pre><script>
let ticks = 0, frames = 0, events = [];
document.addEventListener('visibilitychange', () => events.push(document.visibilityState));
setInterval(() => { ticks++; document.querySelector('#n').textContent = JSON.stringify({ ticks, frames, events, at: performance.now(), vis: document.visibilityState, focus: document.hasFocus(),
  away: document.documentElement.getAttribute('data-cb-away') }); }, 10);
(function f() { frames++; requestAnimationFrame(f); })();</script>"""


class Awake(ExtTest):
    PAGES = {"/clock": PAGE}

    @classmethod
    def launch(cls):
        cls.chrome = subprocess.Popen(
            [chromium_exe(), "--headless=new", f"--user-data-dir={cls.work / 'profile'}", f"--disable-extensions-except={cls.ext}", f"--load-extension={cls.ext}",
             "--no-first-run", "--no-default-browser-check", "--window-size=1200,800", "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        cls.addClassCleanup(cls.quit)
        cls.sessions()

    @classmethod
    def quit(cls):
        if sys.platform == "win32":
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(cls.chrome.pid)], capture_output=True)  # this very process and its children
        else:
            os.kill(cls.chrome.pid, signal.SIGTERM)
        cls.chrome.wait(10)

    def spawn(self, agent=A, path="/clock", **kw):
        r = self.cmd(agent=agent, op="open", url=self.site_url(path), timeout=40, **kw)
        self.assertTrue(r["ok"] and r["data"]["loaded"], r)
        return r["tab"]

    def clock(self, tab):
        r = self.cmd(op="text", selector="#n", tab=tab, timeout=20)
        self.assertTrue(r["ok"], r)
        return json.loads(r["data"]["text"])

    def rates(self, tab, t=3):
        """(timer ticks, frames) per second of the page's own clock, and what the page knows about itself."""
        a = self.clock(tab)
        time.sleep(t)
        b = self.clock(tab)
        s = max((b["at"] - a["at"]) / 1000, 0.001)
        return (b["ticks"] - a["ticks"]) / s, (b["frames"] - a["frames"]) / s, b

    def awake(self, tab, **want):
        wait_for(lambda: self.clock(tab)["vis"] == "visible", 20)  # the first one: after a look whether a bar is on the screen
        time.sleep(0.5)
        ticks, frames, b = self.rates(tab)
        self.assertGreater(ticks, 15, b)
        self.assertGreater(frames, 15, b)  # the page draws: without the screencast it would be 1
        self.assertEqual((b["vis"], b["focus"], b["away"]), ("visible", True, want.get("away", "hidden")), b)
        return round(ticks), round(frames)

    def test_awake(self):
        free = self.spawn(agent=None)  # shared, bound to nobody
        mine = self.spawn()
        with self.subTest("a hidden tab that is not bound: Chrome slows it"):
            time.sleep(1)
            ticks, frames, b = self.rates(free, 4)
            self.assertTrue(ticks < 4 and frames < 1 and b["vis"] == "hidden" and b["away"] is None, (ticks, frames, b))
        with self.subTest("a bound one is at full speed; our own code knows that nobody looks"):
            print("timers / frames per second in a hidden bound tab:", self.awake(mine), "| not bound:", (round(ticks), round(frames)))
        with self.subTest("a screenshot uses the same debugger session and leaves it alone"):
            r = self.cmd(agent=A, op="screenshot", tab=mine, timeout=30)
            self.assertTrue(r["ok"] and r["data"]["method"] == "debugger", r)
            self.awake(mine)
            self.assertTrue(self.cmd(op="screenshot", tab=free, timeout=30)["ok"])
            self.assertEqual(self.clock(free)["vis"], "hidden")
        with self.subTest("another site in the same tab"):
            self.assertTrue(self.cmd(agent=A, op="navigate", url=self.site_url("/clock").replace("127.0.0.1", "localhost"), tab=mine, timeout=30)["ok"])
            self.awake(mine)
        with self.subTest("the tab in front is not away, the one behind it is"):
            front = self.spawn(active=True)
            self.assertTrue(wait_for(lambda: self.clock(front)["away"] != "hidden", 5))
            self.assertEqual(self.clock(mine)["away"], "hidden")
            self.spawn(active=True)
            self.assertTrue(wait_for(lambda: self.clock(front)["away"] == "hidden", 5))
            self.awake(front)


if __name__ == "__main__":
    unittest.main()
