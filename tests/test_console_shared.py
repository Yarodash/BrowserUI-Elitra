"""One Elitra console for all tabs, a binding per tab. Run: python tests/test_console_shared.py  (ext_harness.py: real Chromium,
the real extension, a throw-away server; the console page script is built from this checkout).

Two tabs on two origins (127.0.0.1 and localhost of a small test site). Checks:
  - the console's window (open / closed, place and size) and the viewed session are per browser tab: another tab neither opens,
    moves nor closes the window and does not switch the session; a tab opened with Ctrl+T starts from the last choice, one opened
    from a tab by a click takes that tab's settings; they survive a reload; nothing of it in the sites' localStorage;
  - the console shows the chat in a tab that is bound to no session, and its right-click menu (writing) works there too;
  - 🔗 binds one tab to a session (that session gets «чекни вкладку tX», the other tab stays unbound), binding it to another
    session releases the first one («отпусти вкладку tX»), «Отвязать» releases it and takes the tab back; the button and the
    console's top line wear the bound session's colour;
  - the binding works both ways in the bridge: the bound session's ops without `tab` reach that tab, the other session's are
    refused (409, naming the owner), after a re-bind the other way round; ops without a session id work on any tab;
  - 🔔 switches this tab's events off / on on the server (/api/user_events?tab=), the other tab's stay on.
"""
import json
import os
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

from ext_harness import A, B, ExtTest, wait_for


class SharedConsole(ExtTest):
    CONSOLE = True

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.sessions()

    def prefs(self):
        """The last choice of every console key (chrome.storage.local `console`)."""
        return self.worker("async () => (await chrome.storage.local.get({ console: {} })).console")

    def op(self, sid=None, **body):
        """A bridge command as session `sid` would send it through the MCP server (`agent`), None = the CLI. -> (http code, json)"""
        body = {"op": "text", "selector": "h1", "timeout": 15, **body, **({"agent": {"id": sid, "name": "t"}} if sid else {})}
        req = urllib.request.Request(f"http://127.0.0.1:{self.bport}/cmd", method="POST", data=json.dumps(body).encode(),
                                     headers={"X-Claude-Bridge": "1", "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read() or b"{}")

    def owner(self, tab):
        return (self.op(op="tabs")[1]["tabs"].get(tab) or {}).get("bound", {}).get("session")

    # ------------------------------------------------------------------------------------------ helpers
    def open_tab(self, url):
        """A tab with the console opened there (right Ctrl)."""
        return self.console(self.open(url))

    def console(self, page):
        page.bring_to_front()
        page.keyboard.press("ControlRight")
        page.wait_for_function("() => document.querySelector('#elitra-root .elitra-win') && document.querySelector('.ec-tabbind')", timeout=30000)
        self.assertTrue(wait_for(lambda: self.win(page)["open"], 5), "the console is open after right Ctrl")
        return page

    @staticmethod
    def ensure_open(page):
        """Open the console window unless it already is (a new tab inherits the last open / closed choice)."""
        page.wait_for_selector(".ec-open", state="attached", timeout=10000)
        if page.evaluate("() => getComputedStyle(document.querySelector('#elitra-root .elitra-win')).display === 'none'"):
            page.evaluate("() => document.querySelector('.ec-open').click()")

    @staticmethod
    def win(page):
        return page.evaluate("""() => { const w = document.querySelector('#elitra-root .elitra-win'); const r = w.getBoundingClientRect();
            return { open: getComputedStyle(w).display !== 'none', right: Math.round(innerWidth - r.right), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) }; }""")

    @staticmethod
    def bound(page):
        v = page.evaluate("() => document.documentElement.getAttribute('data-cb-bind')")
        return json.loads(v) if v else None

    @staticmethod
    def viewed(page):
        return page.evaluate("() => { const t = document.querySelector('.ec-stab.on .ec-stab-t'); return t ? t.textContent : ''; }")

    @staticmethod
    def shot(page, name):  # ELITRA_SHOTS=<dir>: screenshots of the console at the main steps (for a look by eye)
        if os.environ.get("ELITRA_SHOTS"):
            page.bring_to_front()
            box = page.locator("#elitra-root .elitra-win").bounding_box()
            page.screenshot(path=str(Path(os.environ["ELITRA_SHOTS"]) / f"{name}.png"),
                            clip={"x": box["x"] - 10, "y": box["y"] - 10, "width": box["width"] + 20, "height": min(box["height"], 420) + 20})

    def pick_session(self, page, label):
        page.click(".ec-bindbtn .ec-bl")  # 🔗 sits in the bottom-right cluster (✳ 🔗 ⋮)
        page.wait_for_selector(".ec-bindpop")
        page.click(f".ec-bindpop .ec-bindrow:has-text('{label}')")

    def child(self, page):
        """The tab a click on the page's target=_blank link opens, with the console opened there."""
        with self.ctx.expect_page() as p:
            page.click("#blank")
        return self.console(self.ready(p.value))

    # ------------------------------------------------------------------------------------------ the scenario
    def test_one_console_per_tab_binding(self):
        p1 = self.open_tab(f"http://127.0.0.1:{self.sport}/plain/one")
        p2 = self.open_tab(f"http://localhost:{self.sport}/plain/two")  # another origin: no shared localStorage
        t1, t2 = self.attr(p1, "tab"), self.attr(p2, "tab")
        self.assertTrue(t1 and t2 and t1 != t2, (t1, t2))

        # unbound, unshared: the console still opens with the chat (the session tabs show the sessions)
        self.assertEqual(self.attr(p1, "shared"), "0")
        self.assertIsNone(self.bound(p1))
        # each tab has a window of its own: closing it in tab two leaves tab one's open
        p2.evaluate("() => document.querySelector('.elitra-win .ec-x').click()")
        self.assertTrue(wait_for(lambda: not self.win(p2)["open"], 5))
        p1.bring_to_front()
        time.sleep(1)
        self.assertTrue(self.win(p1)["open"], self.win(p1))
        self.assertTrue(wait_for(lambda: p1.locator(".ec-stab").count() >= 2, 15), "session tabs did not show")
        self.assertTrue(p1.locator(".ec-composer textarea, .ec textarea").count() >= 1, "no composer in an unbound tab")

        # move and resize in tab one (drag the header, then the left edge)
        g = p1.locator(".elitra-win .ec-grip").bounding_box()
        p1.mouse.move(g["x"] + 60, g["y"] + 10)
        p1.mouse.down()
        p1.mouse.move(g["x"] - 140, g["y"] + 70, steps=8)
        p1.mouse.up()
        w1 = self.win(p1)
        lb = p1.locator(".elitra-win .elitra-h[data-mode=l]").bounding_box()
        p1.mouse.move(lb["x"] + 3, lb["y"] + 40)
        p1.mouse.down()
        p1.mouse.move(lb["x"] - 77, lb["y"] + 40, steps=6)
        p1.mouse.up()
        w1 = self.win(p1)
        self.assertGreater(w1["width"], 450, w1)
        geo = self.prefs()["geo"]
        self.assertEqual((geo["right"], geo["top"], geo["width"]), (w1["right"], w1["top"], w1["width"]), (geo, w1))
        for p in (p1, p2):  # nothing per site any more
            self.assertEqual(p.evaluate("() => Object.keys(localStorage).filter((k) => /^elitra-(win|open):/.test(k))"), [])
        self.assertFalse(self.win(p2)["open"], self.win(p2))

        # a tab opened later (Ctrl+T) starts from the last choice: open, same place; then it is on its own
        p5 = self.open_tab(f"http://127.0.0.1:{self.sport}/plain/five")
        self.assertTrue(wait_for(lambda: self.win(p5) == w1, 5), (self.win(p5), w1))
        p5.close()
        p1.bring_to_front()

        # the viewed session is per tab: pick session B in tab one; tab two (opened below) is not switched
        p1.click(".ec-stab:has-text('proj-b')")
        self.assertTrue(wait_for(lambda: self.viewed(p1) == "proj-b", 5), self.viewed(p1))
        p2.bring_to_front()
        p2.evaluate("() => document.querySelector('.ec-open').click()")  # tab two opens its own window, where the last choice put it
        self.assertTrue(wait_for(lambda: self.win(p2)["open"], 5), self.win(p2))
        self.assertTrue(wait_for(lambda: p2.locator(".ec-stab").count() >= 2, 15))
        self.assertTrue(wait_for(lambda: self.win(p1) == w1, 5), (self.win(p1), w1))  # tab one's window did not move
        self.assertNotEqual(self.viewed(p2), "proj-b", self.viewed(p2))
        p2.click(".ec-stab:has-text('proj-b')")  # ... and what it picks does not switch tab one
        self.assertTrue(wait_for(lambda: self.viewed(p2) == "proj-b", 5))
        p1.click(".ec-stab:has-text('proj-a')")
        self.assertTrue(wait_for(lambda: self.viewed(p1) == "proj-a", 5))
        time.sleep(1)
        self.assertEqual(self.viewed(p2), "proj-b")
        # a tab opened from an UNSHARED tab takes its console settings only: not shared, not bound
        p6 = self.child(p2)
        self.assertTrue(wait_for(lambda: self.viewed(p6) == "proj-b", 10), self.viewed(p6))
        self.assertEqual((self.attr(p6, "shared"), self.bound(p6)), ("0", None))
        p6.close()
        p1.bring_to_front()
        p1.click(".ec-stab:has-text('proj-b')")
        self.assertTrue(wait_for(lambda: self.viewed(p1) == "proj-b", 5))

        # writing works from an unbound tab too: the right-click Elitra menu opens there (the binding is only about events)
        p2.bring_to_front()
        p2.click("h1", button="right")
        self.assertTrue(wait_for(lambda: p2.locator(".ecm").count() == 1, 5), "no right-click menu in an unbound tab")
        p2.keyboard.press("Escape")
        p1.bring_to_front()

        # bind tab one to A: A is told, the tab is shared, tab two stays unbound
        self.inbox(A), self.inbox(B)
        self.pick_session(p1, "proj-a")
        self.assertTrue(wait_for(lambda: (self.bound(p1) or {}).get("id") == A, 10), self.bound(p1))
        self.assertEqual(self.attr(p1, "shared"), "1")
        self.assertTrue(wait_for(lambda: any(f"чекни вкладку {t1}" in x for x in self.inbox(A)), 10))
        self.assertIsNone(self.bound(p2))
        self.assertEqual(self.attr(p2, "shared"), "0")
        # both ways: only A works with the tab now (its ops without `tab` land there), B is refused, the CLI is not
        self.assertEqual(self.owner(t1), A)
        code, res = self.op(A)
        self.assertEqual((code, res.get("ok"), res.get("tab")), (200, True, t1), res)
        code, res = self.op(B, tab=t1)
        self.assertEqual(code, 409, res)
        self.assertIn("proj-a", res["error"])
        self.assertEqual(self.op(B)[0], 409)  # B has no tab of its own and the only shared tab is A's
        self.assertEqual(self.op(tab=t1)[1].get("ok"), True)
        hue_a = next(o["hue"] for o in self.api("GET", "/api/origins")["origins"] if o["id"] == A)
        bh = p1.evaluate("() => [document.querySelector('.ec-tabbind .ec-tb').style.getPropertyValue('--bh'), document.querySelector('.ec.ec-bound').style.getPropertyValue('--bh')]")
        self.assertEqual(bh, [str(hue_a), str(hue_a)])
        self.assertEqual(p2.locator(".ec.ec-bound").count(), 0)
        self.assertEqual(p2.locator(".ec-tabbind .ec-tb.bound").count(), 0)
        self.assertEqual(self.viewed(p1), "proj-b")  # binding does not change what the console shows
        self.shot(p1, "1-bound-to-a")
        self.shot(p2, "2-other-tab-unbound")
        p1.click(".ec-tabbind .ec-tb >> nth=0")
        p1.wait_for_selector(".ec-bindpop")
        self.shot(p1, "3-bind-picker")
        p1.keyboard.press("Escape")

        # rebind tab one to B: B is told, A is released
        self.pick_session(p1, "proj-b")
        self.assertTrue(wait_for(lambda: (self.bound(p1) or {}).get("id") == B, 10), self.bound(p1))
        self.assertTrue(wait_for(lambda: any(f"чекни вкладку {t1}" in x for x in self.inbox(B)), 10))
        self.assertTrue(wait_for(lambda: any(f"отпусти вкладку {t1}" in x for x in self.inbox(A)), 10))
        self.assertEqual(self.owner(t1), B)  # at once (the `bind` event), not after the next poll
        self.assertEqual(self.op(A, tab=t1)[0], 409)
        self.assertEqual(self.op(B)[1].get("tab"), t1)
        # a tab B opens from its tab with the `open` op shares itself bound to B: B's ops without `tab` go there now
        self.assertTrue(self.op(B, op="open", url="/plain/three")[1].get("ok"))
        p3 = wait_for(lambda: next((p for p in self.ctx.pages if p.url.endswith("/plain/three")), None), 10)
        p3.wait_for_function("() => document.documentElement.getAttribute('data-cb-bind')", timeout=30000)
        t3 = self.attr(p3, "tab")
        self.assertEqual((self.bound(p3)["id"], self.attr(p3, "shared")), (B, "1"))
        self.assertTrue(wait_for(lambda: self.owner(t3) == B, 10), self.owner(t3))
        evs = lambda: self.http("GET", f"http://127.0.0.1:{self.bport}/events?since=0&all=1")["events"]
        self.assertTrue(wait_for(lambda: any(e["type"] == "bind" and e["tab"] == t3 and e.get("session") == B for e in evs()), 10))  # B's follower watches it
        self.assertEqual(self.op(B)[1].get("tab"), t3)
        self.assertEqual(self.op(A, tab=t3)[0], 409)
        p3.close()
        p1.bring_to_front()
        # a tab opened FROM the bound tab (a target=_blank click) is shared and takes the binding too
        p4 = self.child(p1)
        p4.wait_for_function("() => document.documentElement.getAttribute('data-cb-bind')", timeout=30000)
        t4 = self.attr(p4, "tab")
        self.assertEqual((self.bound(p4)["id"], self.attr(p4, "shared")), (B, "1"))
        self.assertTrue(wait_for(lambda: self.owner(t4) == B, 10), self.owner(t4))
        self.assertTrue(wait_for(lambda: any(e["type"] == "bind" and e["tab"] == t4 and e.get("session") == B for e in evs()), 10))
        self.assertEqual(self.op(A, tab=t4)[0], 409)
        self.assertTrue(wait_for(lambda: self.viewed(p4) == "proj-b", 10), self.viewed(p4))  # it takes the opener's console settings too
        self.assertTrue(self.win(p4)["open"])
        p4.close()
        p1.bring_to_front()

        # 🔔: this tab's events off on the server, the other tab's untouched; on again
        ev = p1.locator(".ec-tabbind .ec-tb >> nth=1")
        self.assertTrue(wait_for(lambda: ev.get_attribute("aria-pressed") == "true", 10))
        ev.click()
        self.assertTrue(wait_for(lambda: self.api("GET", f"/api/user_events?tab={t1}")["tab_on"] is False, 10))
        self.assertTrue(wait_for(lambda: ev.get_attribute("aria-pressed") == "false", 5))
        self.assertIs(self.api("GET", f"/api/user_events?tab={t2}")["tab_on"], True)
        self.assertIs(self.api("GET", "/api/user_events")["on"], True)
        ev.click()
        self.assertTrue(wait_for(lambda: self.api("GET", f"/api/user_events?tab={t1}")["tab_on"] is True, 10))

        # a reload keeps everything: the binding (per tab), the window and the view (shared)
        p1.reload()
        p1.wait_for_function("() => document.querySelector('.ec-tabbind')", timeout=30000)
        self.assertTrue(wait_for(lambda: (self.bound(p1) or {}).get("id") == B, 10), self.bound(p1))
        self.assertTrue(wait_for(lambda: self.win(p1) == w1, 10), (self.win(p1), w1))
        self.assertTrue(wait_for(lambda: self.viewed(p1) == "proj-b", 10), self.viewed(p1))
        self.assertTrue(wait_for(lambda: self.owner(t1) == B, 10))

        # «Отвязать»: B is released, the tab is taken back, the console stays open with the chat
        p1.click(".ec-tabbind .ec-tb >> nth=0")
        p1.click(".ec-bindpop .ec-unbind")
        self.assertTrue(wait_for(lambda: self.bound(p1) is None and self.attr(p1, "shared") == "0", 10), (self.bound(p1), self.attr(p1, "shared")))
        self.assertTrue(wait_for(lambda: any(f"отпусти вкладку {t1}" in x for x in self.inbox(B)), 10))
        self.assertTrue(self.win(p1)["open"])
        self.assertEqual(p1.locator(".ec.ec-bound").count(), 0)
        self.assertNotIn(t1, self.op(op="tabs")[1]["tabs"])  # taken back: no session works with it

        # closing in one tab does not close it in the other (only the last choice changes)
        p2.evaluate("() => document.querySelector('.elitra-win .ec-x').click()")
        self.assertTrue(wait_for(lambda: not self.win(p2)["open"], 5), self.win(p2))
        time.sleep(1)
        self.assertTrue(self.win(p1)["open"], self.win(p1))
        self.assertIs(self.prefs()["open"], False)

    def test_zz_tab_order(self):
        """Session tabs are reordered by dragging (and Alt+Shift+arrows); the order (prefs `order`) is shared by every browser tab and survives a reload."""
        p = self.open_tab(f"http://127.0.0.1:{self.sport}/plain/order")
        q = self.open_tab(f"http://localhost:{self.sport}/plain/order2")  # another origin: only the extension's storage links them
        for pg in (p, q):
            pg.bring_to_front()
            if not self.win(pg)["open"]:
                pg.evaluate("() => document.querySelector('.ec-open').click()")
            self.assertTrue(wait_for(lambda: self.win(pg)["open"], 5))
            self.assertTrue(wait_for(lambda: pg.locator(".ec-stabs > .ec-stab").count() >= 2, 15))
        names = lambda pg: pg.evaluate("() => [...document.querySelectorAll('.ec-stabs > .ec-stab .ec-stab-t')].map((e) => e.textContent)")
        n0 = names(p)
        self.assertGreaterEqual(len(n0), 2, n0)
        want = [n0[1], n0[0]] + n0[2:]
        p.bring_to_front()
        viewed0 = self.viewed(p)
        b1, b2 = p.locator(".ec-stabs > .ec-stab").nth(0).bounding_box(), p.locator(".ec-stabs > .ec-stab").nth(1).bounding_box()
        y = b1["y"] + 6  # the name row: not a control of the second row
        p.mouse.move(b1["x"] + b1["width"] / 2, y)
        p.mouse.down()
        p.mouse.move(b1["x"] + b1["width"] / 2 + 8, y, steps=3)  # past the 5 px threshold
        p.mouse.move(b2["x"] + b2["width"] - 4, y, steps=10)
        self.assertGreaterEqual(p.locator(".ec-stab.ec-dragging").count(), 1)
        self.assertGreaterEqual(p.locator(".ec-stab.ec-drop-r, .ec-stab.ec-drop-l").count(), 1)  # the landing marker
        p.mouse.up()
        self.assertTrue(wait_for(lambda: names(p) == want, 5), (names(p), want))
        self.assertEqual(self.viewed(p), viewed0)  # the drag was not a click
        self.assertEqual(p.locator(".ec-stab-in").count(), 0)  # nor a rename
        self.assertTrue(wait_for(lambda: names(q) == want, 20), (names(q), want, self.attr(q, 'console'), self.attr(p, 'console')))  # the other browser tab shows the same order
        p.reload()
        p.wait_for_selector(".ec-stabs > .ec-stab", timeout=30000)
        self.assertTrue(wait_for(lambda: names(p) == want, 8), (names(p), want))  # kept after a reload
        # keyboard: Alt+Shift+Right on the first tab moves it one step back
        p.focus(".ec-stabs > .ec-stab >> nth=0")
        p.keyboard.press("Alt+Shift+ArrowRight")
        self.assertTrue(wait_for(lambda: names(p) == n0, 5), (names(p), n0))
        self.assertTrue(wait_for(lambda: names(q) == n0, 20), (names(q), n0))
        p.close(); q.close()

    def test_zz_font_size(self):
        """⋮ → «Шрифт»: 150 % scales the feed text and the message box (prefs `font`), not the header; it survives a reload."""
        url = f"http://127.0.0.1:{self.sport}/plain/font"
        p = self.open_tab(url)
        p.bring_to_front()
        self.ensure_open(p)
        self.assertTrue(wait_for(lambda: self.win(p)["open"], 5))
        ta = p.locator(".elitra-win textarea").first
        ta.click()
        ta.fill("шрифт-проба")
        p.keyboard.press("Enter")
        p.wait_for_selector(".elitra-win .ec-post .ec-pb", timeout=10000)
        fs = lambda sel: p.evaluate("(s) => { const e = document.querySelector(s); const r = e.getBoundingClientRect(); return { fs: parseFloat(getComputedStyle(e).fontSize), z: parseFloat(getComputedStyle(e).zoom || '1'), h: r.height }; }", sel)
        post0, inp0 = fs(".elitra-win .ec-post .ec-pb"), fs(".elitra-win .ec-input")
        head0 = fs(".elitra-win .ec-stab")
        p.evaluate("() => document.querySelector('.ec-dots').click()")
        p.wait_for_selector(".ec-dotsmenu:not([hidden]) .ec-fsz[data-font='1.5']", timeout=5000)
        self.assertEqual(p.get_attribute(".ec-fsz[data-font='1']", "aria-pressed"), "true")
        self.assertIn("150 %", p.get_attribute(".ec-fsz[data-font='1.5']", "title"))
        p.evaluate("() => document.querySelector(\".ec-fsz[data-font='1.5']\").click()")
        self.assertTrue(wait_for(lambda: self.prefs().get("font") == 1.5, 5), self.prefs())
        self.assertTrue(wait_for(lambda: p.get_attribute(".ec-fsz[data-font='1.5']", "aria-pressed") == "true", 5))
        post1, inp1 = fs(".elitra-win .ec-post .ec-pb"), fs(".elitra-win .ec-input")
        self.assertAlmostEqual(post1["h"] / post0["h"], 1.5, delta=0.08, msg=(post0, post1))  # zoom on the wrapper: the text rect grows 1.5x
        self.assertAlmostEqual(inp1["fs"], inp0["fs"] * 1.5, delta=0.6, msg=(inp0, inp1))
        self.assertEqual(fs(".elitra-win .ec-stab")["fs"], head0["fs"], "the header must not scale")
        # still at the bottom, the feed box itself keeps its size
        self.assertTrue(p.evaluate("() => { const b = document.querySelector('.elitra-win .ec-body'); return b.scrollHeight - b.scrollTop - b.clientHeight < 3; }"))
        # a reload (a new page of the same tab) keeps the choice
        p.reload()
        p.wait_for_selector(".elitra-win .ec-body", timeout=30000)
        self.assertEqual(self.prefs().get("font"), 1.5)
        p.evaluate("() => { const w = document.querySelector('#elitra-root .elitra-win'); if (getComputedStyle(w).display === 'none') document.querySelector('.ec-open').click(); }")
        self.assertTrue(wait_for(lambda: fs(".elitra-win .ec-input")["fs"] > inp0["fs"] * 1.4, 10), fs(".elitra-win .ec-input"))
        # back to 100 %: the key is removed
        p.evaluate("() => document.querySelector('.ec-dots').click()")
        p.wait_for_selector(".ec-dotsmenu:not([hidden]) .ec-fsz[data-font='1']", timeout=5000)
        p.evaluate("() => document.querySelector(\".ec-fsz[data-font='1']\").click()")
        self.assertTrue(wait_for(lambda: self.prefs().get("font") is None, 5), self.prefs())
        p.close()

    def test_zz_minimize_to_button(self):
        """«Свернуть» turns the console into an 80x80 draggable button (prefs `min` / `mini`); a click brings the window back."""
        p = self.open_tab(f"http://127.0.0.1:{self.sport}/plain/min")
        p.bring_to_front()
        btn = lambda: p.evaluate("""() => { const b = document.querySelector('#elitra-root .elitra-btn'); const r = b.getBoundingClientRect();
            return { shown: getComputedStyle(b).display !== 'none', w: Math.round(r.width), h: Math.round(r.height), right: Math.round(innerWidth - r.right), top: Math.round(r.top) }; }""")
        self.ensure_open(p)
        self.assertTrue(wait_for(lambda: self.win(p)["open"], 5))
        p.click(".elitra-win .ec-min")
        self.assertTrue(wait_for(lambda: not self.win(p)["open"] and btn()["shown"], 5), (self.win(p), btn()))
        b = btn()
        self.assertEqual((b["w"], b["h"]), (80, 80))
        self.assertIs(self.prefs().get("min"), True)
        # drag by 100px left and 60px down: the place is saved, the click that ends the drag does not open the console
        box = p.locator("#elitra-root .elitra-btn").bounding_box()
        p.mouse.move(box["x"] + 40, box["y"] + 40)
        p.mouse.down()
        p.mouse.move(box["x"] - 60, box["y"] + 100, steps=8)
        p.mouse.up()
        b2 = btn()
        self.assertEqual((b2["right"], b2["top"]), (b["right"] + 100, b["top"] + 60), (b, b2))
        self.assertTrue(wait_for(lambda: self.prefs().get("mini") == {"right": b2["right"], "top": b2["top"]}, 5), self.prefs())
        self.assertTrue(btn()["shown"] and not self.win(p)["open"])
        # clamped to the window, also after a resize
        p.set_viewport_size({"width": 500, "height": 400})
        self.assertTrue(wait_for(lambda: btn()["right"] <= 420 and btn()["top"] <= 320, 5), btn())
        p.set_viewport_size({"width": 1280, "height": 800})
        # a click opens the window back and clears `min`
        p.click("#elitra-root .elitra-btn")
        self.assertTrue(wait_for(lambda: self.win(p)["open"] and not btn()["shown"], 5), (self.win(p), btn()))
        self.assertTrue(wait_for(lambda: self.prefs().get("min") is None, 5), self.prefs())
        p.close()

    def prefs_off(self, p):
        p.evaluate("() => window.dispatchEvent(new CustomEvent('cb-console-set', { detail: JSON.stringify({ autohide: null, min: null }) }))")

    def test_zz_autohide_and_hotkey(self):
        """📌 toggle: a primary click outside hides the console into the button; ` (Backquote) shows / hides it, but never while typing."""
        p = self.open_tab(f"http://127.0.0.1:{self.sport}/plain/autohide")
        p.bring_to_front()
        try:
            btn_shown = lambda: p.evaluate("() => getComputedStyle(document.querySelector('#elitra-root .elitra-btn')).display !== 'none'")
            self.ensure_open(p)
            self.assertTrue(wait_for(lambda: self.win(p)["open"], 5))
            pin = ".elitra-win .ec-autohide"
            p.wait_for_selector(pin, timeout=5000)
            self.assertEqual(p.get_attribute(pin, "aria-pressed"), "false")
            self.assertIn("выкл", p.get_attribute(pin, "title"))
            # OFF: a click outside keeps it open
            p.mouse.click(30, 400)
            time.sleep(0.5)
            self.assertTrue(self.win(p)["open"])
            # ON: a click on the page hides it into the 80x80 button
            p.click(pin)
            self.assertTrue(wait_for(lambda: self.prefs().get("autohide") is True, 5), self.prefs())
            self.assertEqual(p.get_attribute(pin, "aria-pressed"), "true")
            self.assertTrue(self.win(p)["open"])  # a click inside does not hide it
            p.mouse.click(30, 400, button="right")
            time.sleep(0.5)
            self.assertTrue(self.win(p)["open"], "right click must not hide")
            dbg = p.evaluate("() => { const e = document.elementFromPoint(700, 300); const path = []; for (let n = e; n; n = n.parentElement) path.push(n.tagName + '.' + n.className); return { path, attr: document.documentElement.getAttribute('console') }; }")
            p.mouse.click(700, 300)
            self.assertTrue(wait_for(lambda: not self.win(p)["open"] and btn_shown(), 5), (self.win(p), btn_shown(), dbg))
            p.click("#elitra-root .elitra-btn")
            self.assertTrue(wait_for(lambda: self.win(p)["open"] and not btn_shown(), 5))
            # OFF again: stays
            p.click(pin)
            self.assertTrue(wait_for(lambda: self.prefs().get("autohide") is None, 5), self.prefs())
            p.mouse.click(30, 400)
            time.sleep(0.5)
            self.assertTrue(self.win(p)["open"])
            # hotkey: the page body focused
            p.evaluate("() => { if (document.activeElement) document.activeElement.blur(); document.body.focus(); }")
            p.keyboard.press("Backquote")
            self.assertTrue(wait_for(lambda: not self.win(p)["open"] and btn_shown(), 5), (self.win(p), btn_shown()))
            p.keyboard.press("Backquote")
            self.assertTrue(wait_for(lambda: self.win(p)["open"] and not btn_shown(), 5), (self.win(p), btn_shown()))
            # typing in the message box: the character is typed, the console stays
            ta = p.locator(".elitra-win textarea").first
            ta.click()
            p.keyboard.press("Backquote")
            time.sleep(0.5)
            self.assertTrue(self.win(p)["open"])
            self.assertEqual(ta.input_value(), "`")
        finally:
            self.prefs_off(p)
            p.evaluate("() => { const x = document.querySelector('.elitra-win .ec-x'); if (x && getComputedStyle(document.querySelector('.elitra-win')).display !== 'none') x.click(); }")
            wait_for(lambda: not self.win(p)["open"], 5)
            p.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
