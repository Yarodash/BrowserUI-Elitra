"""The extension end to end (ext_harness.py: real Chromium, real extension, throw-away server).

  python tests/test_extension.py [-v]"""
import threading
import time
import unittest

from ext_harness import A, B, ExtTest, free_port, wait_for


def new_tab(test, act):
    with test.ctx.expect_page() as p:
        act()
    page = p.value
    test.addCleanup(lambda: page.is_closed() or page.close())
    return test.ready(page)


class Sharing(ExtTest):
    PAGES = {"/evil": """<!doctype html><title>evil</title><script>window.addEventListener('cb-connect-result', (e) => { document.title = e.detail; });
        setTimeout(() => window.dispatchEvent(new CustomEvent('cb-connect', { detail: '{"id":"main"}' })), 1000);</script>"""}

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.sessions()

    def child(self, page, act, shared=True):
        """Opens a tab by `act`; checks that it has (or has not) the sharing and the session of `page`."""
        kid = new_tab(self, act)
        tab = self.tab_id(kid)
        if shared:
            self.assertTrue(wait_for(lambda: tab in self.tabs()), "the new tab is not shared")
            want = self.tabs()[self.tab_id(page)].get("bound")
            self.assertEqual(wait_for(lambda: self.tabs()[tab].get("bound"), 3), want)
            self.assertEqual(self.attr(kid, "bind"), self.attr(page, "bind"))
            ev = wait_for(lambda: next((e for e in self.events() if e["tab"] == tab and e["type"] == "share"), None))
            self.assertEqual((ev["reason"], ev["from"]), ("child", self.tab_id(page)))
        else:
            time.sleep(1)
            self.assertEqual(self.attr(kid, "shared"), "0")
            self.assertIsNone(self.attr(kid, "bind"))
            self.assertNotIn(tab, self.tabs())
        return kid

    def test_new_tabs_take_the_session(self):
        page = self.open(self.site_url("/p/main"))
        self.share(page)
        tab = self.bind(page, A, "proj-a")
        self.assertIn(f"чекни вкладку {tab}", " ".join(self.inbox(A)))
        frame = next(f for f in page.frames if "/frame" in f.url)
        ways = {"target=_blank noopener": lambda: page.click("#blank"),
                "Ctrl+click": lambda: page.click("#plain", modifiers=["Control"]),
                "middle click": lambda: page.click("#plain", button="middle"),
                "window.open": lambda: page.evaluate("() => { window.open('/p/opened', '', 'noopener'); }"),
                "a link inside an iframe": lambda: frame.click("#fblank")}
        kid = None
        for name, act in ways.items():
            with self.subTest(name):
                kid = self.child(page, act)
        with self.subTest("a grandchild"):
            self.child(kid, lambda: kid.click("#blank"))
        with self.subTest("the other session is refused there"):
            r = self.cmd(agent=B, op="text", selector="h1", tab=self.tab_id(kid))
            self.assertFalse(r["ok"])
            self.assertEqual(r["bound"]["session"], A)
        with self.subTest("the same tab goes on to another page"):
            kid.goto(self.site_url("/p/next"))
            self.ready(kid)
            self.assertIn(A, self.attr(kid, "bind"))

    def test_ctrl_t_and_unshared_give_nothing(self):
        page = self.open(self.site_url("/p/main"))
        self.child(page, lambda: page.click("#blank"), shared=False)  # not shared: nothing to take
        self.share(page)
        self.bind(page, A, "proj-a")
        other = self.open(self.site_url("/p/typed"))  # a tab of its own, like Ctrl+T and an address
        time.sleep(0.5)
        self.assertEqual(self.attr(other, "shared"), "0")
        self.assertIsNone(self.attr(other, "bind"))

    def test_take_back(self):
        page = self.open(self.site_url("/p/main"))
        tab = self.share(page)
        self.bind(page, B, "proj-b")
        self.badge(page, "Забрать")
        self.assertTrue(wait_for(lambda: tab not in self.tabs()))
        self.assertTrue(wait_for(lambda: self.attr(page, "bind") is None, 2))
        self.assertTrue(wait_for(lambda: f"отпусти вкладку {tab}" in " ".join(self.inbox(B))))
        page.reload()
        self.ready(page)
        self.assertEqual(self.attr(page, "shared"), "0")

    def test_page_cannot_bind_itself(self):
        page = self.open(self.site_url("/evil"))
        self.assertTrue(wait_for(lambda: page.title() != "evil"))
        self.assertIn("needs a click", page.title())
        self.assertEqual(self.attr(page, "shared"), "0")

    def test_closed_tab_is_gone(self):
        page = self.open(self.site_url("/p/main"))
        tab = self.share(page)
        page.close()
        self.assertTrue(wait_for(lambda: tab not in self.tabs(), 4))


class Browser(ExtTest):
    """Claude's own tabs: op open / close / group (extension/bg/browser.js). Nothing is shared by hand here unless a test says so."""
    PAGES = {"/asks": "<!doctype html><title>asks</title><button id=b>b</button><script>onbeforeunload = (e) => { e.preventDefault(); return 'x'; };</script>"}

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.sessions()

    def tearDown(self):
        self.worker("async () => { for (const t of await chrome.tabs.query({})) if (/^(http|chrome-error)/.test(t.url || t.pendingUrl)) await chrome.tabs.remove(t.id); }")
        self.assertTrue(wait_for(lambda: not self.tabs(), 5), self.tabs())

    def spawn(self, sid=A, path="/p/spawned", **kw):
        r = self.cmd(agent=sid, op="open", url=self.site_url(path), **kw)
        self.assertTrue(r["ok"], r)
        return r

    def page_of(self, tab):
        def find():
            self.admin.wait_for_timeout(50)  # Playwright hears of a new page only while it runs
            for p in self.ctx.pages:
                try:
                    if p.url.startswith("http") and self.attr(p, "tab") == tab:
                        return p
                except Exception:  # noqa: BLE001 - it is loading or closing
                    pass
        return wait_for(find, 5)

    def chrome(self):
        """What Chrome shows: [{title, color, n: how many tabs}] of its groups, and the number of the active http tab."""
        return self.worker("""async () => { const out = [];
            for (const g of await chrome.tabGroups.query({})) out.push({ title: g.title, color: g.color, n: (await chrome.tabs.query({ groupId: g.id })).length });
            return out.sort((a, b) => (a.title < b.title ? -1 : 1)); }""")

    def titles(self):
        return [(g["title"], g["n"]) for g in self.chrome()]

    def test_open_with_nothing_shared(self):
        self.assertEqual(self.tabs(), {})
        r = self.spawn()
        self.assertEqual((r["data"]["title"], r["data"]["loaded"], r["data"]["group"]), ("spawned", True, "proj-a"))
        self.assertEqual(self.tabs()[r["tab"]]["bound"]["session"], A)
        self.assertEqual(self.cmd(agent=A, op="text", selector="h1")["data"]["text"], "spawned")  # the next command goes there
        self.assertFalse(self.worker("async (u) => (await chrome.tabs.query({ url: u + '*' }))[0].active", self.site_url("/p/spawned")), "it took the place of Yarik's tab")
        self.assertFalse(self.cmd(agent=B, op="text", selector="h1", tab=r["tab"])["ok"])
        self.spawn(path="/p/second")
        self.spawn(B)
        self.assertEqual(self.titles(), [("proj-a", 2), ("proj-b", 1)])
        colors = {g["color"] for g in self.chrome()}
        self.assertTrue(len(colors) == 2 and "grey" not in colors, colors)

    def test_open_forms(self):
        r = self.spawn(active=True, group="разбор")
        self.assertTrue(self.worker("async (u) => (await chrome.tabs.query({ url: u + '*' }))[0].active", self.site_url("/p/spawned")))
        self.assertEqual(self.titles(), [("proj-a: разбор", 1)])
        self.assertEqual(self.cmd(agent=A, op="open", url="/p/relative")["data"]["title"], "relative")
        for url in ("chrome://settings", "javascript:alert(1)", "example.com", ""):
            self.assertIn("full", self.cmd(agent=A, op="open", url=url)["error"])
        cli = self.cmd(op="open", url=self.site_url("/p/cli"))  # no session: shared, bound to nobody, in no group
        self.assertNotIn("bound", self.tabs()[cli["tab"]])
        self.assertEqual(self.titles(), [("proj-a", 1), ("proj-a: разбор", 1)])
        self.assertTrue(r["tab"] in self.tabs())

    def test_many_at_once_make_one_group(self):
        out = []
        ths = [threading.Thread(target=lambda i=i: out.append(self.cmd(agent=A, op="open", url=self.site_url(f"/p/n{i}")))) for i in range(6)]
        [t.start() for t in ths], [t.join() for t in ths]
        self.assertTrue(all(r["ok"] and r["data"]["loaded"] for r in out), out)
        self.assertEqual(sorted(r["data"]["title"] for r in out), [f"n{i}" for i in range(6)])
        self.assertEqual(self.titles(), [("proj-a", 6)])

    def test_close(self):
        mine, other = self.spawn()["tab"], self.spawn(B)["tab"]
        free = self.share(self.open(self.site_url("/p/yarik")))
        for tab in (other, free, "tnone"):
            r = self.cmd(agent=A, op="close", tabs=[mine, tab])
            self.assertFalse(r["ok"], r)
            self.assertIn("nothing was done", r["error"])
        self.assertFalse(self.cmd(agent=A, op="close", tab=mine)["ok"])
        self.assertEqual(set(self.tabs()), {mine, other, free})
        r = self.cmd(agent=A, op="close", tabs=[mine])
        self.assertEqual(r["data"], {"closed": [mine]})
        self.assertEqual(set(self.tabs()), {other, free})
        self.assertEqual(self.titles(), [("proj-b", 1)])

    def test_close_a_page_that_never_loaded(self):
        dead = f"http://127.0.0.1:{free_port()}/"
        r = self.cmd(agent=A, op="open", url=dead, timeout=8)
        self.assertEqual((r["ok"], r["data"]["loaded"]), (True, False), r)
        self.assertEqual(self.cmd(agent=A, op="close", tabs=r["tab"])["data"]["closed"], [r["tab"]])

    def test_close_a_page_that_asks(self):
        tab = self.spawn(path="/asks", active=True)["tab"]
        page = self.page_of(tab)
        asked, out = [], {}
        page.on("dialog", lambda d: (asked.append(d.type), d.dismiss() if len(asked) == 1 else d.accept()))  # «Остаться», then «Покинуть»
        page.click("#b")  # Chrome asks only on a page that was used
        th = threading.Thread(target=lambda: out.update(self.cmd(agent=A, op="close", tabs=[tab])))
        th.start()
        while th.is_alive():
            self.admin.wait_for_timeout(50)
        self.assertEqual((asked, out["data"]["closed"], out["data"]["left"]), (["beforeunload"], [], [tab]))
        self.assertIn(tab, self.tabs())

    def test_group(self):
        page, loose = self.open(self.site_url("/p/one")), self.open(self.site_url("/p/two"))
        tab, free = self.share(page), self.share(loose)
        self.assertFalse(self.cmd(agent=A, op="group")["ok"])  # none of these is its tab
        self.bind(page, A, "proj-a")
        self.assertTrue(wait_for(lambda: "bound" in self.tabs()[tab]))
        self.assertEqual(self.titles(), [])  # a tab Yarik bound moves nowhere by itself
        r = self.cmd(agent=A, op="group")
        self.assertEqual((r["data"]["group"], r["data"]["tabs"]), ("proj-a", [tab]), r)
        self.assertFalse(self.cmd(agent=A, op="group", tabs=[free])["ok"])
        self.assertFalse(self.cmd(op="group", tabs=[tab])["ok"])  # no session, no name
        r = self.cmd(agent=A, op="group", tabs=[tab], group="тесты")
        self.assertEqual(r["data"]["group"], "proj-a: тесты")
        self.assertEqual(self.titles(), [("proj-a: тесты", 1)])

    def test_yariks_name_of_a_group_stays(self):
        self.spawn()
        self.worker("async () => { const [g] = await chrome.tabGroups.query({}); await chrome.tabGroups.update(g.id, { title: 'моё' }); }")
        self.assertEqual(self.spawn()["data"]["group"], "моё")
        self.assertEqual(self.titles(), [("моё", 2)])
        self.worker("async () => { const t = await chrome.tabs.query({}); await chrome.tabs.ungroup(t.filter((x) => x.groupId !== -1).map((x) => x.id)); }")
        self.spawn()
        self.assertEqual(self.titles(), [("proj-a", 1)])

    def test_a_renamed_session_renames_its_group(self):
        self.spawn()
        self.api("POST", "/api/tabs/rename", {"kind": "origin", "id": A, "label": "Главная"})
        self.addCleanup(lambda: self.api("POST", "/api/tabs/rename", {"kind": "origin", "id": A, "label": ""}))
        self.spawn()
        self.assertEqual(self.titles(), [("Главная", 2)])

    def test_a_link_from_its_tab_stays_in_the_group(self):
        r = self.spawn(active=True)
        page = self.page_of(r["tab"])
        kid = new_tab(self, lambda: page.click("#blank"))
        self.assertTrue(wait_for(lambda: (self.tabs().get(self.tab_id(kid)) or {}).get("bound", {}).get("session") == A))
        self.assertEqual(self.titles(), [("proj-a", 2)])
        self.cmd(agent=A, op="close", tabs=[r["tab"]])
        self.spawn()
        self.assertEqual(self.titles(), [("proj-a", 2)])

    def test_after_stops_and_restarts(self):
        self.spawn()
        with self.subTest("Chrome stopped the worker"):
            self.stop_worker()
            t = time.time()
            self.spawn(timeout=40)
            print(f"open after the worker was stopped: {time.time() - t:.1f} s")
        with self.subTest("the server was restarted"):
            self.kill_server()
            type(self).boot_server()
            t = time.time()
            self.assertEqual(self.spawn(timeout=40)["data"]["group"], "proj-a")  # the session has not said hello to it yet
            print(f"open after a restart of the server: {time.time() - t:.1f} s")
        with self.subTest("the extension was reloaded"):
            self.reload_extension()
            self.spawn(timeout=40)
        self.assertEqual(self.titles(), [("proj-a", 4)])


class Commands(ExtTest):
    def test_ops(self):
        page = self.open(self.site_url("/p/ops"))
        tab = self.share(page)

        def op(**b):
            return self.cmd(tab=tab, **b)
        self.assertEqual(op(op="text", selector="h1")["data"]["text"], "ops")
        self.assertIn("Press me", str(op(op="snapshot")["data"]))
        self.assertTrue(op(op="fill", selector="#q", value="привет")["ok"])
        self.assertEqual(page.input_value("#q"), "привет")
        r = wait_for(lambda: (lambda x: x if x["ok"] else None)(op(op="fill", selector="#inframe", value="внутри")))  # found in the frame
        self.assertTrue(r, op(op="tabs"))
        self.assertEqual(next(f for f in page.frames if "/frame" in f.url).input_value("#inframe"), "внутри")
        page.evaluate("() => { document.querySelector('#b').onclick = () => { document.title = 'clicked'; }; }")
        self.assertTrue(op(op="click", selector="#b")["ok"])
        self.assertEqual(page.title(), "clicked")
        r = op(op="screenshot")
        self.assertTrue(r["ok"], r)
        self.assertGreater(r["data"]["width"], 300)
        r = op(op="screenshot", clip={"x": 0, "y": 0, "width": 50, "height": 40})
        self.assertEqual((r["data"]["width"], r["data"]["height"]), (50, 40))
        t0 = time.time()
        for _ in range(10):
            self.assertTrue(op(op="probe", selectors=["h1"])["ok"])
        self.assertLess(time.time() - t0, 3)
        self.assertEqual(page.errors, [])

    def test_navigate_then_next_command(self):
        page = self.open(self.site_url("/p/one"))
        tab = self.share(page)
        self.assertTrue(self.cmd(op="navigate", url=self.site_url("/p/two"), tab=tab)["ok"])
        r = self.cmd(op="text", selector="h1", tab=tab)  # waits for the new page
        self.assertEqual((r.get("data") or {}).get("text"), "two", r)
        page.reload()
        self.assertEqual(self.cmd(op="text", selector="h1", tab=tab)["data"]["text"], "two")
        page.click("#plain")
        page.wait_for_url("**/p/plain")
        page.go_back()  # back/forward cache or a new load: either way the page answers
        self.assertTrue(wait_for(lambda: (self.cmd(op="text", selector="h1", tab=tab, timeout=3).get("data") or {}).get("text") == "two"))

    def test_eval_under_strict_csp(self):
        page = self.open(self.site_url("/strict/csp"))
        tab = self.share(page)

        def ev(js):
            return self.cmd(op="eval", js=js, tab=tab)
        self.assertEqual(ev("document.title")["data"]["value"], "csp")
        for i in range(3):  # as often as needed
            self.assertEqual(ev("window.n = (window.n || 0) + 1")["data"]["value"], i + 1)
        self.assertEqual(page.evaluate("() => window.n"), 3)  # the page's own world
        self.assertEqual(ev("const a = 2; return a * 21")["data"]["value"], 42)
        self.assertEqual(ev("await new Promise((r) => setTimeout(() => r({ x: 1 }), 50))")["data"]["value"], {"x": 1})
        self.assertIn("boom", ev("throw new Error('boom')")["error"])
        self.assertIn("синтакс", ev("let x = ;")["error"])
        self.assertIsNone(ev("undefined")["data"]["value"])

    def test_cursor_is_styled_under_strict_csp(self):
        page = self.open(self.site_url("/strict/cursor"))
        tab = self.share(page)
        self.assertTrue(self.cmd(op="hover", selector="h1", tab=tab, hold=20)["ok"])
        cdp = self.ctx.new_cdp_session(page)
        cdp.send("DOM.enable")
        cdp.send("CSS.enable")

        def position():  # its shadow root is closed: only the debugger sees inside
            for n in cdp.send("DOM.getFlattenedDocument", {"depth": -1, "pierce": True})["nodes"]:
                at = n.get("attributes") or []
                if "fr" in dict(zip(at[::2], at[1::2])).get("class", "").split():
                    return next(p["value"] for p in cdp.send("CSS.getComputedStyleForNode", {"nodeId": n["nodeId"]})["computedStyle"] if p["name"] == "position")
        self.assertEqual(wait_for(position), "fixed")

    def test_slow_op_does_not_block_reads(self):
        page = self.open(self.site_url("/p/slow"))
        tab = self.share(page)
        th = threading.Thread(target=lambda: self.cmd(op="eval", js="new Promise((r) => setTimeout(r, 3000))", tab=tab))
        th.start()
        time.sleep(0.3)
        t0 = time.time()
        self.assertTrue(self.cmd(op="text", selector="h1", tab=tab)["ok"])
        self.assertLess(time.time() - t0, 1)
        th.join()

    def test_many_tabs_at_once(self):
        tabs = [self.share(self.open(self.site_url(f"/p/m{i}"))) for i in range(9)]
        t0 = time.time()
        for i, t in enumerate(tabs):
            self.assertEqual(self.cmd(op="text", selector="h1", tab=t)["data"]["text"], f"m{i}")
        self.assertLess(time.time() - t0, 3, "every shared tab takes its command at once")

    def test_events(self):
        page = self.open(self.site_url("/p/ev"))
        tab = self.share(page)
        page.click("#b")
        page.fill("#q", "текст")
        page.keyboard.press("Tab")

        def evs():
            return [e for e in self.events() if e["tab"] == tab]
        self.assertTrue(wait_for(lambda: {"click", "share"} <= {e["type"] for e in evs()} and any(e.get("value") == "текст" for e in evs())), evs())
        n = len(self.events())
        other = self.open(self.site_url("/p/private"))  # not shared: nothing goes out
        other.click("#b")
        time.sleep(0.8)
        self.assertFalse([e for e in self.events()[n:] if e["tab"] == self.tab_id(other)])


class Survives(ExtTest):
    def test_worker_stop_bridge_restart_extension_reload(self):
        page = self.open(self.site_url("/p/live"))
        tab = self.share(page)

        def ok():
            return self.cmd(op="text", selector="h1", tab=tab, timeout=4).get("ok")
        with self.subTest("the worker is stopped"):
            self.stop_worker()
            self.assertTrue(wait_for(ok, 12))
            self.assertEqual(self.tab_id(page), tab)
        with self.subTest("the server restarts"):
            self.kill_server()
            time.sleep(1.5)
            self.boot_server()
            self.assertTrue(wait_for(lambda: tab in self.tabs(), 15))
            self.assertTrue(ok())
        with self.subTest("the extension is reloaded: no F5 needed"):
            self.reload_extension()
            self.assertTrue(wait_for(ok, 15))
            self.assertEqual(self.tab_id(page), tab)
            self.assertEqual(page.evaluate("() => document.querySelectorAll('[data-cb-badge]').length"), 1)


class LazyConsole(ExtTest):
    def loaded(self, page):
        return page.evaluate("() => { const e = document.querySelector('#elitra-root'); return e ? (e.hidden ? 'hidden' : 'shown') : null; }")

    def test_only_where_opened(self):
        page = self.open(self.site_url("/p/lazy"))
        time.sleep(1.2)
        self.assertIsNone(self.loaded(page), "never opened here: not loaded")
        self.assertIsNone(page.evaluate("() => window.__cbRunner ? 1 : null"), "nothing of ours in the page")
        self.badge(page, "✳")
        self.assertTrue(wait_for(lambda: self.loaded(page) == "shown"))
        self.assertIn('"open":true', self.attr(page, "console"))
        page.reload()
        self.ready(page)
        self.assertTrue(wait_for(lambda: self.loaded(page)), "opened once in this tab: loads by itself")
        kid = new_tab(self, lambda: page.click("#blank"))
        time.sleep(1.2)
        self.assertIsNone(self.loaded(kid), "a tab opened from it does not load it")

    def test_keys(self):
        page = self.open(self.site_url("/p/keys"))
        page.click("h1")
        page.keyboard.press("ControlLeft")
        time.sleep(0.5)
        self.assertIsNone(self.loaded(page))
        page.keyboard.press("ControlRight")
        self.assertTrue(wait_for(lambda: self.loaded(page) == "shown"))
        page = self.open(self.site_url("/p/tick"))
        page.click("#q")
        page.keyboard.press("Backquote")
        time.sleep(0.5)
        self.assertIsNone(self.loaded(page), "typed into a field")
        self.assertEqual(page.input_value("#q"), "`")
        page.evaluate("() => document.activeElement.blur()")
        page.keyboard.press("Backquote")
        self.assertTrue(wait_for(lambda: self.loaded(page) == "shown"))
        page = self.open(self.site_url("/p/inframe"))
        next(f for f in page.frames if "/frame" in f.url).click("#inframe")
        page.keyboard.press("ControlRight")
        self.assertTrue(wait_for(lambda: self.loaded(page) == "shown"), "right Ctrl inside an iframe")


class Corner(ExtTest):
    """✳ 🔗 ⋮ of the extension (the console is not loaded) and of the real console: there on every page, seen only near the mouse."""
    CONSOLE = True

    def seen(self, page):
        """{glyph: opacity} of the corner buttons that are drawn."""
        cdp = self.ctx.new_cdp_session(page)
        cdp.send("DOM.enable")
        cdp.send("CSS.enable")
        out = {}
        for n in cdp.send("DOM.getFlattenedDocument", {"depth": -1, "pierce": True})["nodes"]:
            at = dict(zip((n.get("attributes") or [])[::2], (n.get("attributes") or [])[1::2]))
            tip = at.get("aria-label", "")
            key = "✳" if tip.startswith(("Открыть консоль Claude", "Claude: открыть")) else "🔗" if tip.startswith(("Привязать вкладку", "Привязка вкладки")) else "⋮" if tip.startswith("Claude и скрипты") else ""
            if n["nodeName"] != "BUTTON" or not key:
                continue
            try:
                cdp.send("DOM.getBoxModel", {"nodeId": n["nodeId"]})
            except Exception:  # noqa: BLE001 - display: none
                continue
            st = {p["name"]: p["value"] for p in cdp.send("CSS.getComputedStyleForNode", {"nodeId": n["nodeId"]})["computedStyle"]}
            self.assertNotIn(key, out, "drawn twice")
            out[key] = float(st["opacity"])
        cdp.detach()
        return out

    def near_and_far(self, page):
        v = page.viewport_size
        page.mouse.move(v["width"] - 60, v["height"] - 60)
        self.assertTrue(wait_for(lambda: self.seen(page) == {"✳": 1, "🔗": 1, "⋮": 1}, 5), self.seen(page))
        page.mouse.move(200, 200)
        self.assertTrue(wait_for(lambda: self.seen(page) == {"✳": 0, "🔗": 0, "⋮": 0}, 5), self.seen(page))

    def test_three_buttons(self):
        self.sessions()
        page = self.open(self.site_url("/strict/corner"))
        self.assertEqual(self.seen(page), {"✳": 0, "🔗": 0, "⋮": 0})
        self.near_and_far(page)
        self.assertIsNone(page.evaluate("() => document.querySelector('#elitra-root')"), "not loaded by the mouse alone")
        page.mouse.move(1200, 780)
        time.sleep(0.4)
        page.mouse.click(1280 - 12 - 17, 800 - 12 - 17)  # ⋮
        page.wait_for_selector("#ec-dotsmenu:not([hidden])")
        self.assertFalse(page.evaluate("() => getComputedStyle(document.querySelector('#elitra-root .elitra-win')).display !== 'none'"), "⋮ does not open the window")
        page.keyboard.press("Escape")
        self.bind(page, A)
        self.assertEqual(self.attr(page, "shared"), "1")
        self.near_and_far(page)  # the console's own, also in a shared and bound tab

        page = self.open(self.site_url("/p/corner2"))
        page.mouse.move(1200, 780)
        time.sleep(0.4)
        page.mouse.click(1280 - 12 - 34 - 6 - 17, 800 - 12 - 17)  # 🔗
        page.wait_for_selector(".ec-bindpop")
        self.assertTrue(wait_for(lambda: "proj-a" in page.inner_text(".ec-bindpop")), page.inner_text(".ec-bindpop"))

    def test_styles_come_late(self):
        """The console's CSS is fetched after its buttons are there: they move into the corner under a mouse that already rests."""
        page = self.open(self.site_url("/p/latestyles"))
        self.worker("""() => { const f = self.fetch; self.fetch = async (u, o) => { const r = await f(u, o); if (/[?/](ui|css|style)/.test(String(u))) await new Promise((x) => setTimeout(x, 1500)); return r; };
            setTimeout(() => { self.fetch = f; }, 6000); }""")
        page.mouse.move(1200, 780)
        time.sleep(0.4)
        page.mouse.click(1280 - 12 - 17, 800 - 12 - 17)  # ⋮
        page.wait_for_selector("#ec-dotsmenu", state="attached")
        page.keyboard.press("Escape")
        page.mouse.click(900, 5)  # a focused button is shown anyway
        page.mouse.move(1220, 740)
        self.assertNotEqual(page.evaluate("() => getComputedStyle(document.querySelector('.ec-cluster')).position"), "fixed", "the styles were not late")
        page.wait_for_function("() => getComputedStyle(document.querySelector('.ec-cluster')).position === 'fixed'")
        time.sleep(1)  # unstyled they are opaque and fade from there
        self.assertEqual(self.seen(page), {"✳": 1, "🔗": 1, "⋮": 1})

    def test_worker_is_slow(self):
        """A busy computer: Chrome runs the worker at idle priority and it may not answer for seconds. The buttons do not wait for it."""
        page = self.ctx.new_page()
        self.addCleanup(page.close)
        self.worker("() => { setTimeout(() => { const e = Date.now() + 6000; while (Date.now() < e); }, 200); }")
        time.sleep(0.3)
        t = time.time()
        page.goto(self.site_url("/p/slowworker"))
        page.wait_for_function("() => document.querySelector('[data-cb-badge]')", timeout=3000, polling=10)
        self.assertLess(time.time() - t, 3)
        self.assertIsNone(self.attr(page, "tab"), "the worker has not answered yet")
        page.mouse.move(1200, 780)
        time.sleep(0.4)
        page.mouse.click(1280 - 12 - 2 * 40 - 17, 800 - 12 - 17)  # ✳
        self.assertTrue(wait_for(lambda: "открываю" in self.badge_text(page), 2), self.badge_text(page))
        page.wait_for_function("() => { const w = document.querySelector('#elitra-root .elitra-win'); return w && getComputedStyle(w).display !== 'none'; }", timeout=20000)

    def test_every_load(self):
        """Many loads in a row, strict CSP and plain, reload and navigation: the buttons are there each time."""
        page = self.ctx.new_page()
        self.addCleanup(page.close)
        took = []
        for i in range(60):
            t = time.time()
            if i % 3 == 2:
                page.reload()
            else:
                page.goto(self.site_url(("/strict/" if i % 2 else "/p/") + f"load{i}"))
            page.wait_for_function("() => document.querySelector('[data-cb-badge]')", timeout=15000, polling=10)
            took.append(time.time() - t)
        took.sort()
        print(f"60 loads: the buttons are there, page load included: median {took[30] * 1000:.0f} ms, slowest {took[-1] * 1000:.0f} ms")


class PageScripts(ExtTest):
    def save(self, sid, code, **kw):
        r = self.cmd(op="script_save", id=sid, name=sid, match="127.0.0.1", code=code, **kw)
        self.assertTrue(r["ok"], r)

    def test_auto_css_hot_swap_settings(self):
        self.save("one", "document.body.dataset.one = 'v1 ' + panel.get('size'); return () => { delete document.body.dataset.one; };",
                  auto=True, css="h1 { color: rgb(1, 2, 3) }",
                  widgets=[{"type": "run"}, {"type": "toggle", "value": "size", "label": "Размер", "default": False}])
        self.open(self.site_url("/p/first"))  # the extension takes its copy of the new script on a page load
        page = self.open(self.site_url("/strict/scripts"))

        def one():
            return page.evaluate("() => document.body.dataset.one")
        self.assertTrue(wait_for(lambda: one() == "v1 false"), one())
        self.assertEqual(page.evaluate("() => getComputedStyle(document.querySelector('h1')).color"), "rgb(1, 2, 3)")
        tab = self.share(page)
        self.save("one", "document.body.dataset.one = 'v2'; return () => { delete document.body.dataset.one; };", auto=True)
        self.assertTrue(wait_for(lambda: one() == "v2", 25), "a re-saved script is swapped in the open page")
        r = self.cmd(op="script", script="one", action="stop", tab=tab)
        self.assertEqual((r["ok"], one()), (True, None), r)
        self.save("bad", "throw new Error('kaput')")
        r = self.cmd(op="script", script="bad", action="run", tab=tab)
        self.assertIn("kaput", r["error"])
        self.save("two", "const r = await panel.fetch('http://127.0.0.1:%d/health'); panel.flash('s' + r.status);" % self.port)
        r = self.cmd(op="script", script="two", action="run", tab=tab)
        self.assertIn("не подвязана", r.get("error", ""))  # a site script reaches Elitra only from a bound tab
        self.assertEqual(page.errors, [])


class ToggleOff(ExtTest):
    TOGGLE = False

    def test_says_what_to_do(self):
        page = self.open(self.site_url("/p/off"))
        self.badge(page, "✳")
        self.assertTrue(wait_for(lambda: "Разреши пользовательские скрипты" in self.badge_text(page)), self.badge_text(page))
        tab = self.share(page)  # sharing works without it
        self.assertTrue(self.cmd(op="text", selector="h1", tab=tab)["ok"])
        self.assertIn("Разрешить пользовательские скрипты", self.cmd(op="eval", js="1", tab=tab)["error"])
        with self.ctx.expect_page() as p:
            self.badge(page, "⚠ Разреши пользовательские скрипты")
        self.assertTrue(wait_for(lambda: "chrome://extensions" in p.value.url))
        self.toggle(True)
        page.reload()
        self.ready(page)
        self.assertTrue(wait_for(lambda: page.evaluate("() => !!document.querySelector('#elitra-root')")))


if __name__ == "__main__":
    unittest.main()
