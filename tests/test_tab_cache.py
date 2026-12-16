"""Switching the console's session tabs shows the cached feed at once (stale-while-revalidate). Run: python tests/test_tab_cache.py
(ext_harness.py: real Chromium, the real extension and console, a throw-away server).

Two sessions A and B with transcripts, each shown once; then every /api/console
request is HELD in the extension's worker (the network is as slow as it can get) and the tabs are switched: the feed of the other
session must be there at once, no post of the other one in it; the revalidation asks only for what is new; a post appended meanwhile
arrives once.
"""
import json
import time
import unittest

import test_console_shared as tcs
from ext_harness import A, B, ExtTest, wait_for

# every console request of the page goes through the worker's fetch: note it, and wait while `hold` is on
TAP = """() => { const real = self.fetch; self.seen = []; self.hold = null;
  self.fetch = async (url, o) => { if (String(url).includes('/api/console')) { self.seen.push(String(url)); if (self.hold) await self.hold.p; } return real(url, o); }; }"""
HOLD = "() => { self.seen = []; self.hold = {}; self.hold.p = new Promise((r) => { self.hold.go = r; }); }"
RELEASE = "() => { self.hold.go(); self.hold = null; }"


def line(kind, text, n):
    return json.dumps({"type": kind, "timestamp": f"2026-12-11T00:00:{n:02d}.000Z", "message": {"role": kind, "content": [{"type": "text", "text": text}]}}) + "\n"


class TabCache(ExtTest):
    CONSOLE = True
    console, open_tab, win = tcs.SharedConsole.console, tcs.SharedConsole.open_tab, staticmethod(tcs.SharedConsole.win)

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.tr = cls.work / "home" / ".claude" / "projects" / "D--x"
        for sid, tag in ((A, "alpha"), (B, "bravo")):
            (cls.tr / f"{sid}.jsonl").write_text(line("user", f"question-{tag}", 1) + line("assistant", f"answer-{tag}-one", 2), encoding="utf-8")
        cls.sessions()

    def test_switch_shows_cached_feed(self):
        self.worker(TAP)
        page = self.open_tab(self.site_url("/p/cache"))

        def text():
            return page.evaluate("() => document.querySelector('#elitra-root').innerText")

        def tab(name):
            page.locator(".ec-stabs > .ec-stab", has_text=name).first.click()

        def shows(yes, no, seconds):
            self.assertTrue(wait_for(lambda: yes in text() and no not in text(), seconds), text()[:400])
        tab("proj-b")
        shows("answer-bravo-one", "answer-alpha-one", 15)
        tab("proj-a")
        shows("answer-alpha-one", "answer-bravo-one", 15)
        time.sleep(1)
        self.worker(HOLD)
        tab("proj-b")
        shows("answer-bravo-one", "answer-alpha-one", 2)
        self.assertTrue(wait_for(lambda: self.worker("() => self.seen.length"), 5), "no revalidation")
        tab("proj-a")
        shows("answer-alpha-one", "answer-bravo-one", 2)
        # a post that came meanwhile, then the network lets go: it arrives once, the old ones are not doubled
        with open(self.tr / f"{B}.jsonl", "a", encoding="utf-8") as f:
            f.write(line("assistant", "answer-bravo-two", 3))
        self.worker(RELEASE)
        tab("proj-b")
        shows("answer-bravo-two", "answer-alpha-one", 10)
        self.assertEqual((text().count("answer-bravo-one"), text().count("answer-bravo-two")), (1, 1))
        seen = self.worker("() => self.seen")
        self.assertFalse([u for u in seen if "after=-1" in u], "a cached session was asked for from the start")


if __name__ == "__main__":
    unittest.main(verbosity=2)
