"""Switching the console's session tabs shows the cached feed at once (stale-while-revalidate). Run: python -I tests/test_tab_cache.py
(Python Playwright, headless Chromium; the test server / bridge / page script of test_console_shared.py).

Two sessions A and B with transcripts. The page loads, B (the default session, project=elitra) is warmed in the background; then every /api/console request is HELD
(the network is as slow as it can get) and the tabs are switched: the feed of the other session must be there at once, no
post of the other one in it; the revalidation asks only for what is new (after >= 0); a post appended meanwhile arrives once.
"""
import json
import sys
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tests"))
import test_console_shared as tcs  # noqa: E402

A, B, WORK = tcs.A, tcs.B, tcs.WORK


def wait_for(cond, seconds):
    """Like tcs.wait_for, but the waiting goes through Playwright (its request / route events are only delivered while it runs)."""
    end = time.time() + seconds
    while time.time() < end:
        if cond():
            return True
        PAGE[0].wait_for_timeout(50)
    return cond()


PAGE = [None]


def line(kind, text, n):
    return json.dumps({"type": kind, "timestamp": f"2026-12-11T00:00:{n:02d}.000Z", "message": {"role": kind, "content": [{"type": "text", "text": text}]}}) + "\n"


class TabCache(tcs.SharedConsole):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.tr = WORK / "home" / ".claude" / "projects" / "D--x"
        for sid, tag in ((A, "alpha"), (B, "bravo")):
            (cls.tr / f"{sid}.jsonl").write_text(line("user", f"question-{tag}", 1) + line("assistant", f"answer-{tag}-one", 2), encoding="utf-8")

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()

    def text(self, page):
        return page.evaluate("() => document.querySelector('#elitra-root').innerText")

    def test_switch_shows_cached_feed(self):
        reqs, held = [], []
        self.ctx.on("request", lambda r: reqs.append(r.url) if "/api/console" in r.url else None)
        page = self.open_tab("tabcache", f"http://127.0.0.1:{self.sport}/p/cache")
        self.ensure_open(page)
        PAGE[0] = page
        tab = lambda name: page.locator(".ec-stabs > .ec-stab", has_text=name).first
        tab("proj-a").click()
        self.assertTrue(wait_for(lambda: "answer-alpha-one" in self.text(page), 15), self.text(page)[:300])
        self.assertNotIn("answer-bravo-one", self.text(page))
        # B (the default session, project=elitra) is warmed in the background: a console request for it without the user clicking anything
        self.assertTrue(wait_for(lambda: any("project=elitra" in u and "after=-1" in u for u in reqs), 15), ([u for u in reqs if "after=-1" in u or "project=" in u][:5], [(o["id"][:4], o["live"], o["default"]) for o in self.api("GET", "/api/origins")["origins"]]))
        page.wait_for_timeout(1000)
        page.route("**/elitra/api/console*", lambda route: held.append(route))
        t0 = time.time()
        tab("proj-b").click()
        self.assertTrue(wait_for(lambda: "answer-bravo-one" in self.text(page), 2), "no cached feed: " + self.text(page)[:300])
        self.assertLess(time.time() - t0, 2)
        self.assertNotIn("answer-alpha-one", self.text(page))  # nothing of the other session
        self.assertTrue(wait_for(lambda: len(held) >= 1, 3))  # and the revalidation is on its way (held)
        tab("proj-a").click()
        self.assertTrue(wait_for(lambda: "answer-alpha-one" in self.text(page) and "answer-bravo-one" not in self.text(page), 2), self.text(page)[:300])
        # a post that came meanwhile, then the network lets go: it arrives once, the old ones are not doubled
        with open(self.tr / f"{B}.jsonl", "a", encoding="utf-8") as f:
            f.write(line("assistant", "answer-bravo-two", 3))
        page.unroute("**/elitra/api/console*")
        for r in held:
            try:
                r.continue_()
            except Exception:  # noqa: BLE001 - a request of a poll loop that was replaced
                pass
        tab("proj-b").click()
        self.assertTrue(wait_for(lambda: "answer-bravo-two" in self.text(page), 10), self.text(page)[:400])
        txt = self.text(page)
        self.assertEqual(txt.count("answer-bravo-one"), 1)
        self.assertEqual(txt.count("answer-bravo-two"), 1)
        self.assertNotIn("answer-alpha-one", txt)
        # the poll for a cached session is incremental
        mine = [u for u in reqs if "project=elitra" in u and "after=1&" in u]
        self.assertTrue(mine, reqs[-6:])
        page.unroute_all(behavior="ignoreErrors")
        page.close()


for _n in dir(tcs.SharedConsole):  # the inherited tests are test_console_shared.py's own
    if _n.startswith("test_"):
        setattr(TabCache, _n, None)


if __name__ == "__main__":
    unittest.main(verbosity=2)
