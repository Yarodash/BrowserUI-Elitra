"""Tests for bridge/elitra_bridge.py with a fake userscript client (no browser).

Run from the project root:  python -I bridge/tests/test_elitra_bridge.py -v
"""
import json
import pathlib
import socket
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import elitra_bridge as bb  # noqa: E402

CRLF = chr(13) + chr(10)


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def http(method, path, data=None, headers=None, timeout=30):
    h = {"X-Claude-Bridge": "1", "Content-Type": "application/json"} if headers is None else headers
    req = urllib.request.Request(f"http://127.0.0.1:{bb.PORT}{path}", method=method, headers=h,
                                 data=json.dumps(data).encode() if data is not None else None)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            body = r.read()
            return r.status, (json.loads(body) if body[:1] in (b"{", b"[") else body)
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


class FakeTab:
    """What the userscript does: poll /next, run the command, post /result."""
    all = []  # every fake tab: setUp stops the earlier ones, or their polls re-register tabs in the next test

    def __init__(self, tab, frame="top", page="p1", url="https://example.com/a", handler=None, bind=None):
        self.tab, self.frame, self.page, self.url = tab, frame, page, url
        self.bind = bind  # (session id, label) the tab is bound to, '' = unbound (3.26+); None = an older userscript
        self.handler = handler or (lambda cmd: {"echo": cmd["op"]})
        self.got, self.stop = [], False
        FakeTab.all.append(self)

    def poll_once(self, wait=5):
        q = f"/next?wait={wait}&tab={self.tab}&frame={self.frame}&page={self.page}&url={self.url}&title=T"
        if self.bind is not None:
            sid, label = self.bind or ("", "")
            q += "&" + urllib.parse.urlencode({"bind": sid, "bindl": label})
        return http("GET", q)[1]

    def run(self):
        while not self.stop:
            d = self.poll_once(2)
            cmd = d.get("cmd")
            if cmd:
                self.got.append(cmd)
                try:
                    res = {"id": cmd["id"], "ok": True, "data": self.handler(cmd)}
                except LookupError as e:
                    res = {"id": cmd["id"], "ok": False, "error": str(e)}
                http("POST", "/result", res)

    def start(self):
        threading.Thread(target=self.run, daemon=True).start()
        return self


def share(tab, url="https://example.com/a"):
    return http("POST", "/event", {"tab": tab, "frame": "top", "events": [{"type": "share", "url": url, "title": "A"}]})


class BridgeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        bb.LOG_DIR = pathlib.Path(cls.tmp.name)
        bb.EVENT_LOG = bb.LOG_DIR / "bridge-events.jsonl"
        bb.USER_EVENTS = bb.LOG_DIR / "user_events.json"  # «События в консоль»: never the live data/ setting
        cls.srv = bb.make_server(free_port())
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()
        cls.tmp.cleanup()

    def setUp(self):
        for t in FakeTab.all:
            t.stop = True
        FakeTab.all.clear()
        time.sleep(0.2)
        with bb.cv:
            bb.tabs.clear()
            bb.clients.clear()
            bb.unshared.clear()

    # ---------------------------------------------------------------- watch --tab follows child tabs
    def test_watch_follows_child_tabs(self):
        w = {"ta"}
        evs = [{"type": "click", "tab": "ta"},
               {"type": "click", "tab": "tx"},                                   # an unrelated tab
               {"type": "share", "tab": "tb", "reason": "child", "from": "ta"},  # opened from ta
               {"type": "page", "tab": "tb"},
               {"type": "share", "tab": "tc", "reason": "child", "from": "tb"},  # grandchild
               {"type": "share", "tab": "td", "reason": "child", "from": "tx"},  # child of the other tab
               {"type": "click", "tab": "tc"}]
        self.assertEqual([bb.follow(w, e) for e in evs], [True, False, True, True, True, False, True])
        self.assertEqual(w, {"ta", "tb", "tc"})
        self.assertTrue(bb.follow(None, {"type": "click", "tab": "tz"}))  # no --tab: every tab

    # ---------------------------------------------------------------- latency (bridge 2.3)
    def test_hot_tab_takes_a_held_slot_and_timing_split(self):
        """More shared tabs than held polls: the tab Claude works with gets an idle tab's slot, so each of its commands
        is delivered at once (not on its next 1 s retry); results carry `t` = {queued, page, back}."""
        idle = [FakeTab(f"ti{i}") for i in range(bb.MAX_HELD)]
        for t in idle:
            t.start()
        time.sleep(0.4)  # the idle tabs hold every slot
        hot = FakeTab("thot", handler=lambda cmd: {"echo": cmd["op"]})
        polls = []

        def run():  # like the userscript: a held poll answered with retry -> sleep, else poll again at once
            while not hot.stop:
                d = hot.poll_once(5)
                polls.append(d.get("retry"))
                if d.get("cmd"):
                    http("POST", "/result", {"id": d["cmd"]["id"], "ok": True, "data": {}, "ms": 3})
                elif d.get("retry"):
                    time.sleep(d["retry"] / 1000)
        threading.Thread(target=run, daemon=True).start()
        time.sleep(0.3)
        self.assertIn(1000, polls, "with every slot held, an idle tab polls every second")
        times = []
        for _ in range(5):
            t0 = time.time()
            r = bb.send({"op": "text", "tab": "thot", "timeout": 5})
            times.append(time.time() - t0)
            self.assertTrue(r["ok"], r)
            time.sleep(0.05)
        hot.stop = True
        self.assertEqual(set(r["t"]), {"queued", "page", "back"})
        self.assertEqual(r["t"]["page"], 3)
        # the first one may wait for the 1 s retry; from then on the tab holds a slot
        self.assertLess(max(times[1:]), 0.5, times)

    # ---------------------------------------------------------------- security
    def test_security(self):
        self.assertEqual(http("GET", "/ping", headers={})[0], 200)
        self.assertEqual(http("POST", "/cmd", {"op": "tabs"}, headers={"Content-Type": "application/json"})[0], 403)
        self.assertEqual(http("GET", "/next?tab=x", headers={})[0], 403)
        self.assertEqual(http("POST", "/cmd", {"op": "tabs"}, headers={"X-Claude-Bridge": "1", "Host": "evil.example:80"})[0], 403)
        self.assertEqual(http("OPTIONS", "/cmd", headers={})[0], 403)
        self.assertEqual(http("GET", "/file?path=FACTS.md")[0], 403)
        self.assertEqual(http("GET", "/file?path=cv/../FACTS.md")[0], 403)
        pdf = next((bb.DATA / "cv").rglob("*.pdf"), None)
        if pdf:
            self.assertEqual(http("GET", "/file?path=" + str(pdf.relative_to(bb.DATA)).replace("\\", "/"))[0], 200)
        code, body = http("GET", "/claude-bridge.user.js", headers={})
        self.assertEqual(code, 200)
        self.assertIn(b"==UserScript==", body)

    def test_no_shared_tab(self):
        code, res = http("POST", "/cmd", {"op": "snapshot"})
        self.assertEqual(code, 409)
        self.assertIn("Раздать доступ", res["error"])

    # ---------------------------------------------------------------- commands
    def test_roundtrip_and_default_tab(self):
        share("tA")
        a = FakeTab("tA", page="pa").start()
        time.sleep(0.2)
        share("tB", "https://example.com/b")  # shared later: becomes the default
        b = FakeTab("tB", url="https://example.com/b").start()
        time.sleep(0.2)
        t0 = time.time()
        res = bb.send({"op": "text", "timeout": 5})
        self.assertTrue(res["ok"], res)
        self.assertEqual(res["tab"], "tB")
        self.assertLess(time.time() - t0, 1.5, "long poll must deliver at once")
        res = bb.send({"op": "text", "tab": "tA", "timeout": 5})
        self.assertEqual(res["tab"], "tA")
        self.assertEqual(len(a.got) + len(b.got), 2)
        tabs = bb.send({"op": "tabs"})["tabs"]
        self.assertEqual(set(tabs), {"tA", "tB"})
        a.stop = b.stop = True

    def test_agent_field_reaches_tab(self):
        """The MCP server stamps page ops with `agent` ({id, name} of the session): the bridge hands it to the page
        unchanged (the userscript draws that session's cursor); ops without it still work (one shared cursor)."""
        share("tAg")
        t = FakeTab("tAg").start()
        time.sleep(0.2)
        agent = {"id": "0c39462d-aaaa", "name": "BrowserUI-Elitra"}
        res = bb.send({"op": "click", "selector": "#go", "agent": agent, "timeout": 5})
        self.assertTrue(res["ok"], res)
        self.assertEqual(t.got[-1]["agent"], agent)
        self.assertTrue(bb.send({"op": "text", "timeout": 5})["ok"])
        self.assertNotIn("agent", t.got[-1])
        t.stop = True

    # ---------------------------------------------------------------- the tab binding, both ways (userscript 3.26+)
    SA, SB, SC = "aaaa1111-0000-4000-8000-00000000000a", "bbbb2222-0000-4000-8000-00000000000b", "cccc3333-0000-4000-8000-00000000000c"

    def bound_to(self, tab, sid, t=5):  # the tab's first poll (with its binding) has reached the bridge
        end = time.time() + t
        while time.time() < end:
            with bb.cv:
                if (bb.tabs.get(tab) or {}).get("owner") == sid:
                    return True
            time.sleep(0.05)
        return False

    def op(self, sid=None, tab=None, op="text"):
        return bb.send({"op": op, "timeout": 5, **({"tab": tab} if tab else {}),
                        **({"agent": {"id": sid, "name": "proj"}} if sid else {})})

    def test_binding_routes_and_refuses(self):
        """A tab bound to a session (its userscript sends the binding with every poll): that session's commands without
        `tab` go there, another session's commands on it are refused naming the owner; an unbound tab and commands
        without a session id (CLI, Explorer panel, the console) work as before."""
        share("tA")
        a = FakeTab("tA", bind=(self.SA, "proj-a")).start()
        time.sleep(0.2)
        share("tB", "https://example.com/b")
        b = FakeTab("tB", url="https://example.com/b", bind=(self.SB, "proj-b")).start()
        time.sleep(0.2)
        share("tC", "https://example.com/c")  # shared last: the tab Yarik used last
        c = FakeTab("tC", url="https://example.com/c", bind=("", "")).start()
        self.assertTrue(self.bound_to("tA", self.SA) and self.bound_to("tB", self.SB))
        time.sleep(0.2)
        # bound: each session's commands without `tab` go to its own tab, not to the one used last
        self.assertEqual(self.op(self.SA)["tab"], "tA")
        self.assertEqual(self.op(self.SB)["tab"], "tB")
        self.assertEqual(a.got[-1]["agent"]["id"], self.SA)
        # refused: another session's tab, by id; the error names the owner and says how to re-bind (🔗)
        n = len(b.got)
        code, res = http("POST", "/cmd", {"op": "click", "selector": "#x", "tab": "tB", "timeout": 5,
                                         "agent": {"id": self.SA, "name": "proj-a"}})
        self.assertEqual(code, 409, res)
        self.assertFalse(res["ok"])
        self.assertEqual(res["bound"], {"session": self.SB, "label": "proj-b"})
        self.assertIn("«proj-b»", res["error"])
        self.assertIn("🔗", res["error"])
        time.sleep(0.3)
        self.assertEqual(len(b.got), n, "a refused command never reaches the tab")
        # unbound: open to every session; a session with no tab of its own gets the unbound tab used last
        self.assertTrue(self.op(self.SA, "tC")["ok"])
        self.assertEqual(self.op(self.SC)["tab"], "tC")
        # no session id: as before (the tab used last, any tab by id)
        self.assertEqual(self.op()["tab"], "tC")
        self.assertTrue(self.op(None, "tB")["ok"])
        # tabs: `default` and `bound.yours` are the asking session's
        tl = bb.send({"op": "tabs", "agent": {"id": self.SA, "name": "proj-a"}})
        self.assertEqual(tl["default"], "tA")
        self.assertEqual(tl["tabs"]["tA"]["bound"], {"session": self.SA, "label": "proj-a", "yours": True})
        self.assertFalse(tl["tabs"]["tB"]["bound"]["yours"])
        self.assertNotIn("bound", tl["tabs"]["tC"])
        self.assertEqual(bb.send({"op": "tabs"})["default"], "tC")
        a.stop = b.stop = c.stop = True

    def test_bind_event_rebinds_at_once(self):
        """The `bind` event (sent when Yarik binds / unbinds in the console) takes effect at once, without waiting for
        the next poll; a re-bind moves the tab to the other session, '' unbinds it; an older userscript (no `bind` in
        its polls) leaves the tab unbound."""
        share("tE")
        e = FakeTab("tE").start()  # an older userscript: no binding reported
        time.sleep(0.2)
        self.assertTrue(self.op(self.SB, "tE")["ok"])
        bind = lambda sid, label: http("POST", "/event", {"tab": "tE", "frame": "top",
                                                          "events": [{"type": "bind", "session": sid, "label": label}]})
        bind(self.SA, "proj-a")
        self.assertEqual(http("POST", "/cmd", {"op": "text", "tab": "tE", "timeout": 5, "agent": {"id": self.SB}})[0], 409)
        self.assertTrue(self.op(self.SA, "tE")["ok"])
        bind(self.SB, "proj-b")  # re-bound to B: A is refused now
        self.assertTrue(self.op(self.SB)["ok"])
        code, res = http("POST", "/cmd", {"op": "text", "tab": "tE", "timeout": 5, "agent": {"id": self.SA}})
        self.assertEqual((code, res["bound"]["session"]), (409, self.SB))
        bind("", "")  # unbound
        self.assertTrue(self.op(self.SA, "tE")["ok"])
        bind("main", "главная")  # not a session id (a console that did not know the main one's id): unbound too
        self.assertTrue(self.op(self.SA, "tE")["ok"])
        binds = [ev for ev in http("GET", "/events?since=0&all=1")[1]["events"] if ev["type"] == "bind" and ev["tab"] == "tE"]
        self.assertEqual([ev["session"] for ev in binds], [self.SA, self.SB, "", "main"])  # in the log, not forwarded
        self.assertIn("bind", bb.KEY_TYPES)
        e.stop = True

    def test_several_own_tabs_and_all_taken(self):
        """A session with several bound tabs: without `tab` its commands go to the one bound or used last. A session
        whose shared tabs are all bound to others is refused (none of them is its); without a session id it still works."""
        share("tF")
        f = FakeTab("tF", bind=(self.SA, "proj-a")).start()
        self.assertTrue(self.bound_to("tF", self.SA))
        code, res = http("POST", "/cmd", {"op": "text", "timeout": 5, "agent": {"id": self.SB, "name": "proj-b"}})
        self.assertEqual(code, 409, res)
        self.assertIn("every shared tab is bound to another", res["error"])
        self.assertIn("tF → «proj-a»", res["error"])
        self.assertEqual(self.op()["tab"], "tF")
        share("tG")
        g = FakeTab("tG", bind=(self.SA, "proj-a")).start()  # bound later: the default for A now
        self.assertTrue(self.bound_to("tG", self.SA))
        self.assertEqual(self.op(self.SA)["tab"], "tG")
        time.sleep(0.05)
        self.assertEqual(self.op(self.SA, "tF")["tab"], "tF")  # used last: the default again
        self.assertEqual(self.op(self.SA)["tab"], "tF")
        f.stop = g.stop = True

    def test_hover_op_reaches_tab(self):
        """hover (point at an element without clicking): the op and its args (selector, note, events, hold, agent) reach
        the tab unchanged; like click it is looked for in the frames when the top page has no such element."""
        share("tH")
        top = FakeTab("tH", handler=self._not_found).start()
        fr = FakeTab("tH", frame="f1", url="https://boards.example.com/embed",
                     handler=lambda c: {"hovered": {"tag": "button", "text": "Menu"}, "changed": True, "appeared": "Item 1"}).start()
        time.sleep(0.3)
        agent = {"id": "0c39462d-bbbb", "name": "BrowserUI-Elitra"}
        res = bb.send({"op": "hover", "selector": "[data-cb-ref=r7]", "note": "вот эта кнопка", "events": False, "hold": 6,
                       "agent": agent, "timeout": 5})
        self.assertTrue(res["ok"], res)
        self.assertEqual(res["frame"], "f1")
        self.assertEqual(res["data"]["appeared"], "Item 1")
        got = fr.got[-1]
        self.assertEqual((got["op"], got["selector"], got["note"], got["events"], got["hold"], got["agent"]),
                         ("hover", "[data-cb-ref=r7]", "вот эта кнопка", False, 6, agent))
        self.assertEqual(top.got[-1]["op"], "hover")  # tried in the top page first
        top.stop = fr.stop = True

    @staticmethod
    def _not_found(cmd):
        raise LookupError("not found: " + cmd.get("selector", ""))

    def test_userscript_hover(self):
        """The userscript's hover op: the cursor's hover look, the mouse-over sequence with spec flags, the leave
        sequence on the next op elsewhere, never a click / focus / key; the CLI and the MCP server know the op."""
        src = (pathlib.Path(bb.__file__).parent / "browser-elitra.user.js").read_text(encoding="utf-8")
        run = src[src.index("  async function run(cmd) {"):]
        self.assertIn("case 'hover': return hoverOp(cmd);", run)
        hv = src[src.index(" hover\n  // op hover:"):src.index("  async function run(cmd) {")]
        self.assertIn("actionGlow(el, clip(squash(cmd.note), 60) || 'наведение', 'hover')", hv)
        enter = hv[hv.index("function hvEnter("):hv.index("function hvAway(")]
        order = [enter.index(f"'{t}'") for t in ("pointerover", "pointerenter", "mouseover", "mouseenter", "pointermove", "mousemove")]
        self.assertEqual(order, sorted(order), "enter sequence out of order")
        leave = hv[hv.index("function hvLeave("):hv.index("function hvEnter(")]
        order = [leave.index(f"'{t}'") for t in ("pointerout", "pointerleave", "mouseout", "mouseleave")]
        self.assertEqual(order, sorted(order), "leave sequence out of order")
        self.assertIn("bubbles: !quiet, cancelable: !quiet, composed: !quiet", hv)  # enter / leave: no bubbling
        for bad in (".click(", ".focus(", "KeyboardEvent", "pointerdown", "mousedown"):
            self.assertNotIn(bad, hv)
        for op in ("click", "fill", "select", "check", "radio"):
            seg = run[run.index(f"case '{op}'"):][:900]
            self.assertIn("hvAway(", seg, f"op {op} does not move the virtual mouse away")
        self.assertEqual(bb.ARGS["hover"], ["selector", "note"])
        self.assertIn("hover", bb.SEARCH_OPS)
        mcp_src = (pathlib.Path(bb.__file__).parent.parent / "mcp" / "browser_elitra_mcp.py").read_text(encoding="utf-8")
        self.assertIn("async def hover(selector: str, note: str = \"\", events: bool = True, hold: float = 4", mcp_src)
        self.assertIn("`hover` to show Yarik an element", mcp_src)

    def test_mcp_agent_info(self):
        """elitra_link.agent_info: the session id (the registered one once hello ran) and the project folder's name."""
        import importlib
        import os
        sys.path.insert(0, str(pathlib.Path(bb.__file__).resolve().parent.parent / "mcp"))
        link = importlib.import_module("elitra_link")
        old_env, old_state, old_agent = os.environ.get("ELITRA_SESSION_ID"), link.STATE["session"], dict(link.AGENT)
        try:
            os.environ["ELITRA_SESSION_ID"] = "sess-test-1"
            link.AGENT.clear()
            link.STATE["session"] = None
            a = link.agent_info()
            self.assertEqual(a, {"id": "sess-test-1", "name": pathlib.Path(os.getcwd()).name})
            link.STATE["session"] = "sess-after-clear"  # hello follows /clear: the cursor follows the session
            self.assertEqual(link.agent_info()["id"], "sess-after-clear")
        finally:
            link.STATE["session"] = old_state
            link.AGENT.clear()
            link.AGENT.update(old_agent)
            if old_env is None:
                os.environ.pop("ELITRA_SESSION_ID", None)
            else:
                os.environ["ELITRA_SESSION_ID"] = old_env
        mcp_src = (pathlib.Path(link.__file__).parent / "browser_elitra_mcp.py").read_text(encoding="utf-8")
        self.assertIn('cmd["agent"] = elitra.agent_info()', mcp_src)
        for op in ("snapshot", "text", "fill", "click", "hover", "select", "scroll", "eval", "navigate", "script"):
            self.assertIn(f'"{op}"', mcp_src[mcp_src.index("PAGE_OPS = {"):mcp_src.index("def _call(")])

    def test_timeout_not_executed_and_not_delivered_later(self):
        share("tC")
        res = bb.send({"op": "click", "selector": "#x", "timeout": 1})
        self.assertFalse(res["ok"])
        self.assertIs(res["executed"], False)
        self.assertIsNone(FakeTab("tC").poll_once(0)["cmd"], "a timed-out command must not run later")

    def test_navigation_keeps_commands(self):
        """navigate answers before the page leaves; the next command waits for the new page and reaches it,
        even while the old page's poll was still held when it unloaded."""
        share("tN")
        old = FakeTab("tN", page="old")
        old.start()
        time.sleep(0.3)
        res = bb.send({"op": "navigate", "url": "https://other.example/x", "timeout": 5})
        self.assertTrue(res["ok"], res)
        old.stop = True  # the old page leaves ...
        # ... but a poll of it may still arrive: it must not take the next command
        self.assertIsNone(old.poll_once(0)["cmd"])
        # a held poll whose page unloaded (socket closed by the browser) must not swallow a command either
        raw = socket.create_connection(("127.0.0.1", bb.PORT))
        raw.sendall(("GET /next?wait=10&tab=tN&frame=top&page=gone HTTP/1.1" + CRLF + f"Host: 127.0.0.1:{bb.PORT}" + CRLF
                     + "X-Claude-Bridge: 1" + CRLF + CRLF).encode())
        time.sleep(0.3)
        raw.close()
        out = {}
        sender = threading.Thread(target=lambda: out.setdefault("r", bb.send({"op": "text", "timeout": 8})))
        sender.start()
        time.sleep(1.0)  # the new page is still loading
        new = FakeTab("tN", page="new", url="https://other.example/x").start()
        sender.join(10)
        self.assertTrue(out["r"]["ok"], out["r"])
        self.assertEqual([c["op"] for c in new.got], ["text"])
        new.stop = True

    def test_command_waits_for_reconnect(self):
        share("tR")
        out = {}
        sender = threading.Thread(target=lambda: out.setdefault("r", bb.send({"op": "text", "timeout": 8})))
        sender.start()
        time.sleep(1.5)  # nobody polls: the page is loading
        t = FakeTab("tR", page="p2").start()
        sender.join(10)
        self.assertTrue(out["r"]["ok"], out["r"])
        t.stop = True

    def test_frame_search(self):
        share("tF")

        def top(cmd):
            raise LookupError("not found: #inframe")

        a = FakeTab("tF", handler=top).start()
        f = FakeTab("tF", frame="fx1", url="https://boards.greenhouse.io/embed/job_app", handler=lambda c: {"filled": True}).start()
        time.sleep(0.3)
        res = bb.send({"op": "fill", "selector": "#inframe", "value": "v", "timeout": 5})
        self.assertTrue(res["ok"], res)
        self.assertEqual(res["frame"], "fx1")
        res = bb.send({"op": "fill", "selector": "#a", "value": "v", "frame": "greenhouse", "timeout": 5})
        self.assertEqual(res["frame"], "fx1")
        self.assertEqual(bb.send({"op": "tabs"})["tabs"]["tF"]["frames"][0]["frame"], "fx1")
        a.stop = f.stop = True

    # ---------------------------------------------------------------- events
    def test_events_unshare_and_log(self):
        last = http("GET", "/events?since=999999999")[1]["last"]
        share("tE")
        http("POST", "/event", {"tab": "tE", "frame": "top", "events": [
            {"type": "click", "el": {"tag": "button", "text": "Next"}},
            {"type": "input", "field": {"label": "Message"}, "value": "x" * 5000},
            {"type": "bogus"}]})
        evs = http("GET", f"/events?since={last}")[1]["events"]
        self.assertEqual([e["type"] for e in evs], ["share", "click", "input"])
        self.assertLessEqual(len(evs[2]["value"]), 4000)
        http("POST", "/event", {"tab": "tE", "frame": "top", "events": [{"type": "unshare"}]})
        self.assertNotIn("tE", bb.send({"op": "tabs"})["tabs"])
        d = FakeTab("tE").poll_once(0)  # a poll that was already on its way
        self.assertTrue(d["unshared"])
        self.assertNotIn("tE", bb.send({"op": "tabs"})["tabs"])
        logged = [json.loads(x) for x in bb.EVENT_LOG.read_text(encoding="utf-8").splitlines()]
        self.assertIn("unshare", [r["type"] for r in logged])

    def test_events_long_poll_wakes(self):
        last = http("GET", "/events?since=999999999")[1]["last"]
        threading.Timer(0.5, lambda: share("tW")).start()
        t0 = time.time()
        r = http("GET", f"/events?since={last}&wait=10")[1]
        self.assertLess(time.time() - t0, 3)
        self.assertEqual(r["events"][0]["type"], "share")

    def test_user_events_off_mutes_followers_not_the_log(self):
        """«События в консоль» off: /events gives the live followers nothing (seq moves on), all=1 still returns them."""
        last = http("GET", "/events?since=999999999")[1]["last"]
        self.assertFalse(bb.set_user_events(False))
        try:
            share("tU")
            r = http("GET", f"/events?since={last}")[1]
            self.assertEqual((r["events"], r["user_events"]), ([], False))
            self.assertGreater(r["last"], last)
            self.assertEqual([e["type"] for e in http("GET", f"/events?since={last}&all=1")[1]["events"]], ["share"])
        finally:
            self.assertTrue(bb.set_user_events(True))
        r = http("GET", f"/events?since={last}")[1]
        self.assertEqual(([e["type"] for e in r["events"]], r["user_events"]), (["share"], True))

    def test_command_logged(self):
        share("tL")
        t = FakeTab("tL").start()
        bb.send({"op": "fill", "selector": "#a", "value": "hello", "timeout": 5})
        t.stop = True
        recs = [json.loads(x) for x in bb.EVENT_LOG.read_text(encoding="utf-8").splitlines()]
        cmd = [r for r in recs if r["type"] == "command"][-1]
        self.assertEqual(cmd["cmd"]["value"], "hello")
        self.assertTrue(cmd["ok"])

    def test_cli_value_file(self):
        f = pathlib.Path(self.tmp.name) / "msg.txt"
        f.write_text("﻿Привіт", encoding="utf-8")
        opts, pos = bb.parse(["fill", "#m", "--value-file", str(f), "--tab", "t1"])
        self.assertEqual(pos, ["fill", "#m"])
        self.assertEqual(opts["value_file"], str(f))

    def test_autofill_plan_file_values(self):
        if not bb.AUTOFILL.is_file():
            self.skipTest("no data/autofill.json (optional)")
        plans = json.loads(bb.AUTOFILL.read_text(encoding="utf-8"))
        with_file = next((p for p in plans if not p.get("done") and any(s.get("file") for s in p["steps"])), None)
        if with_file:
            plan = bb.find_plan(with_file["match"])
            step = next(s for s in plan["steps"] if s.get("file"))
            self.assertTrue(step["value"])


def tiny_png(w=3, h=2):
    import struct
    import zlib

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    rows = b"".join(b"\x00" + b"\xff\x00\x00" * w for _ in range(h))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))


EXT = {"Origin": "chrome-extension://abcdefghijklmnop", "Content-Type": "text/plain;charset=UTF-8"}


class ScreenshotTest(unittest.TestCase):
    """op screenshot: the userscript hands it to the extension, which checks the id with /ext/check and uploads the
    PNG to /ext/shot itself; the bridge saves it under SHOTS and answers {path, width, height}."""
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        bb.LOG_DIR = pathlib.Path(cls.tmp.name)
        bb.EVENT_LOG = bb.LOG_DIR / "bridge-events.jsonl"
        cls.old_shots, bb.SHOTS = bb.SHOTS, pathlib.Path(cls.tmp.name) / "shots"
        cls.srv = bb.make_server(free_port())
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        bb.SHOTS = cls.old_shots
        cls.srv.shutdown()
        cls.srv.server_close()
        cls.tmp.cleanup()

    def setUp(self):
        BridgeTest.setUp(self)

    def ext_tab(self, tab, upload=True, check=True, forged_path=None):
        """A fake tab whose 'extension' does what extension/background.js does."""
        seen = {}

        def handler(cmd):
            seen["cmd"] = cmd
            if check:
                seen["check"] = http("POST", "/ext/check", {"id": cmd["id"], "op": cmd["op"]}, headers=EXT)
                seen["check2"] = http("POST", "/ext/check", {"id": cmd["id"], "op": cmd["op"]}, headers=EXT)
            if upload:
                data = "data:image/png;base64," + __import__("base64").b64encode(tiny_png(3, 2)).decode()
                seen["shot"] = http("POST", "/ext/shot", {"id": cmd["id"], "data": data, "method": "debugger"}, headers=EXT)
            return {"width": 3, "height": 2, "method": "debugger", **({"path": forged_path} if forged_path else {})}
        share(tab)
        return FakeTab(tab, handler=handler).start(), seen

    def test_screenshot_saved(self):
        t, seen = self.ext_tab("tS1", forged_path="C:/evil.png")
        res = bb.send({"op": "screenshot", "full_page": "1", "timeout": 5})
        t.stop = True
        self.assertTrue(res["ok"], res)
        self.assertIs(seen["cmd"]["fullPage"], True)
        self.assertEqual(seen["check"][0], 200)
        self.assertEqual(seen["check2"][0], 403, "one check per command id")
        d = res["data"]
        self.assertEqual((d["width"], d["height"], d["method"]), (3, 2, "debugger"))
        path = pathlib.Path(d["path"])
        self.assertEqual(path.parent, bb.SHOTS, "the page cannot choose the path")
        self.assertRegex(path.name, r"^tS1-\d{8}-\d{6}(-\d+)?\.png$")
        self.assertEqual(path.read_bytes(), tiny_png(3, 2))
        self.assertNotIn("data:image", json.dumps(res))

    def test_claimed_capture_without_upload_fails(self):
        t, _ = self.ext_tab("tS2", upload=False)
        res = bb.send({"op": "screenshot", "timeout": 5})
        t.stop = True
        self.assertFalse(res["ok"])
        self.assertIn("no image", res["error"])

    def test_ext_endpoints_refuse_strangers(self):
        png = __import__("base64").b64encode(tiny_png()).decode()
        self.assertEqual(http("POST", "/ext/check", {"id": "x", "op": "screenshot"}, headers=EXT)[0], 403)  # no such command
        self.assertEqual(http("POST", "/ext/shot", {"id": "x", "data": png}, headers=EXT)[0], 403)
        page = {"Origin": "https://evil.example", "Content-Type": "text/plain"}
        self.assertEqual(http("POST", "/ext/check", {"id": "x", "op": "screenshot"}, headers=page)[0], 403)
        self.assertEqual(http("POST", "/ext/check", {"id": "x", "op": "screenshot"}, headers={"Content-Type": "text/plain"})[0], 403)
        # a page posting the request to the content script: the bridge never sent that id, so nothing is captured
        t, seen = self.ext_tab("tS3", upload=False)
        res = bb.send({"op": "text", "timeout": 5})  # an op that is not an extension op
        t.stop = True
        self.assertTrue(res["ok"])
        self.assertEqual(seen["check"][0], 403, "only screenshot / ext_reload commands may be checked")

    def test_upload_must_be_png(self):
        def handler(cmd):
            http("POST", "/ext/check", {"id": cmd["id"], "op": "screenshot"}, headers=EXT)
            r = http("POST", "/ext/shot", {"id": cmd["id"], "data": "aGVsbG8="}, headers=EXT)
            self.assertEqual(r[0], 400)
            return {}
        share("tS4")
        t = FakeTab("tS4", handler=handler).start()
        res = bb.send({"op": "screenshot", "timeout": 5})
        t.stop = True
        self.assertFalse(res["ok"])


class ScriptsTest(unittest.TestCase):
    """Page scripts: the registry, /scripts for the userscript, srev in /next, the `script` op."""

    @classmethod
    def setUpClass(cls):
        cls.tmp_logs = tempfile.TemporaryDirectory()
        bb.LOG_DIR = pathlib.Path(cls.tmp_logs.name)
        bb.EVENT_LOG = bb.LOG_DIR / "bridge-events.jsonl"
        cls.srv = bb.make_server(free_port())
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()
        cls.tmp_logs.cleanup()

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.old = bb.PAGE_SCRIPTS
        bb.PAGE_SCRIPTS = pathlib.Path(self.tmp.name) / "page-scripts"
        bb._scripts_cache.update(key=None, rev="")
        with bb.cv:
            bb.tabs.clear()
            bb.clients.clear()
            bb.unshared.clear()

    def tearDown(self):
        bb.PAGE_SCRIPTS = self.old
        bb._scripts_cache.update(key=None, rev="")
        self.tmp.cleanup()

    def test_match_hosts(self):
        self.assertEqual(bb.norm_match("https://www.GitHub.com/x, gist.github.com *"), ["github.com", "gist.github.com", "*"])
        for bad in ("", "*.github.com", "ex_ample.com", "a..b"):
            with self.assertRaises(ValueError, msg=bad):
                bb.norm_match(bad)
        self.assertTrue(bb.host_matches("github.com", "github.com"))
        self.assertTrue(bb.host_matches("github.com", "gist.github.com"))
        self.assertFalse(bb.host_matches("github.com", "notgithub.com"))
        self.assertTrue(bb.host_matches("*", "anything.org"))

    def test_save_list_auto_remove(self):
        self.assertFalse(bb.save_script("x", "github.com", "")["ok"])          # no code
        self.assertFalse(bb.save_script("x", "", "1;")["ok"])                  # no host for a new script
        self.assertFalse(bb.save_script("x", "github.com", "1;", id="../evil")["ok"])
        r = bb.save_script("Аквариум test", "github.com", "return () => 1;", id="aq")
        self.assertTrue(r["ok"], r)
        self.assertEqual(r["script"], {**r["script"], "id": "aq", "match": ["github.com"], "auto": False})
        rev1 = r["rev"]
        self.assertTrue(rev1)
        r = bb.save_script("", "", "return () => 2;", id="aq")                   # update: host and name kept
        self.assertEqual((r["script"]["match"], r["script"]["name"]), (["github.com"], "Аквариум test"))
        self.assertNotEqual(r["rev"], rev1)
        self.assertTrue(bb.set_script_auto("aq", "true")["script"]["auto"])
        self.assertTrue(bb.save_script("", "", "return 3;", id="aq")["script"]["auto"])  # auto kept on update
        self.assertFalse(bb.set_script_auto("nope", True)["ok"])
        self.assertEqual([s["id"] for s in bb.load_scripts(host="gist.github.com")], ["aq"])
        self.assertEqual(bb.load_scripts(host="example.com"), [])
        self.assertTrue(bb.remove_script("aq")["ok"])
        self.assertFalse((bb.PAGE_SCRIPTS / "aq.js").exists())
        self.assertFalse(bb.remove_script("aq")["ok"])

    def test_scene_flag_kept_and_srev_on_ping(self):
        r = bb.save_script("Hall", "kinogo.org", "return () => 1;", id="hall", scene=True)
        self.assertTrue(r["script"]["scene"], r)
        self.assertTrue(bb.save_script("", "", "return () => 2;", id="hall")["script"]["scene"])   # None keeps it
        self.assertNotIn("scene", bb.save_script("", "", "return () => 3;", id="hall", scene=False)["script"])
        self.assertNotIn("scene", bb.save_script("Plain", "kinogo.org", "1;", id="plain")["script"])
        code, body = http("GET", "/ping", headers={})   # no header needed: tabs poll it for hot updates
        self.assertEqual(code, 200)
        self.assertEqual(body["srev"], bb.scripts_rev())
        r = bb.send({"op": "script_save", "name": "Hall", "match": "kinogo.org", "code": "return () => 4;", "id": "hall", "scene": True})
        self.assertTrue(r["script"]["scene"], r)
        self.assertNotEqual(http("GET", "/ping", headers={})[1]["srev"], body["srev"])

    def test_css(self):
        css = "body { background: #123 !important; }"
        r = bb.save_script("C", "github.com", "return 1;", id="c", css=css)
        self.assertTrue(r["ok"], r)
        self.assertEqual((bb.PAGE_SCRIPTS / "c.css").read_text(encoding="utf-8"), css)
        self.assertEqual(bb.load_scripts(with_code=True)[0]["css"], css)                  # /scripts and script_get carry it
        self.assertNotIn("css", bb.load_scripts()[0])                                      # the listing does not
        self.assertEqual(bb.load_scripts()[0]["css_bytes"], len(css))
        rev = bb.scripts_rev()
        self.assertEqual(bb.save_script("", "", "return 2;", id="c")["ok"], True)          # css kept on update
        self.assertEqual(bb.load_scripts(with_code=True)[0]["css"], css)
        (bb.PAGE_SCRIPTS / "c.css").write_text("a{}", encoding="utf-8")                    # a hand edit changes the revision
        self.assertNotEqual(bb.scripts_rev(), rev)
        self.assertFalse(bb.save_script("", "", "return 1;", id="c", css="</style><script>")["ok"])
        self.assertFalse(bb.save_script("", "", "return 1;", id="c", css=5)["ok"])
        self.assertTrue(bb.save_script("", "", "return 1;", id="c", css="")["ok"])         # "" removes it
        self.assertFalse((bb.PAGE_SCRIPTS / "c.css").exists())
        self.assertNotIn("css", bb.load_scripts(with_code=True)[0])
        bb.save_script("", "", "return 1;", id="c", css="a{}")
        self.assertTrue(bb.remove_script("c")["ok"])
        self.assertFalse((bb.PAGE_SCRIPTS / "c.css").exists())

    def test_widgets(self):
        w = [{"type": "run"}, {"type": "slider", "value": "volume", "min": 0, "max": 100, "default": 60, "label": "🔊"},
             {"type": "text", "text": "💨 {wind}", "when": "running"}, {"type": "slot", "name": "extra"}]
        r = bb.save_script("W", "github.com", "return () => {};", id="w", widgets=json.dumps(w))
        self.assertTrue(r["ok"], r)
        self.assertEqual(r["script"]["widgets"], w)
        self.assertEqual(bb.save_script("", "", "return 1;", id="w")["script"]["widgets"], w)  # kept on update
        self.assertNotIn("widgets", bb.save_script("", "", "return 1;", id="w", widgets="")["script"])  # back to default
        for bad, why in (([{"type": "knob"}], "type"), ([{"type": "slider"}], "value"),
                         ([{"type": "button", "do": "a b"}], "letters"), ([{"type": "run", "color": 1}], "unknown keys"),
                         ([{"type": "slider", "value": "v", "max": "10"}], "number"), ("[1,", "JSON"),
                         ([{"type": "run", "when": "always"}], "when")):
            r = bb.save_script("W", "github.com", "return 1;", id="w", widgets=bad)
            self.assertFalse(r["ok"], bad)
            self.assertIn(why, r["error"])

    def test_panel_param_is_not_redeclared(self):
        if not bb.shutil.which("node"):
            self.skipTest("node not installed")
        self.assertTrue(bb.save_script("p", "github.com", "panel.on('x', () => {}); return 1;")["ok"])
        self.assertFalse(bb.save_script("p", "github.com", "const panel = 1;")["ok"])  # it is the parameter

    def test_userscript_has_no_shadowed_functions(self):
        """Two `function x` in the userscript's one scope: the later one silently replaces the first
        (a widget `setValue` once turned every `fill` into a no-op)."""
        import collections
        import re
        src = (pathlib.Path(bb.__file__).parent / "browser-elitra.user.js").read_text(encoding="utf-8")
        names = re.findall(r"^  (?:async )?function (\w+)\(", src, re.M)
        dup = [n for n, c in collections.Counter(names).items() if c > 1]
        self.assertEqual(dup, [], f"functions declared twice in browser-elitra.user.js: {dup}")

    def test_userscript_action_glow(self):
        """The agent cursor: called by the read / write ops, told whose op runs (cmd.agent), a pointer-events:none
        Shadow DOM host under <html> (not in <body>, so text / snapshot never contain it), hidden for screenshots,
        watches page changes only in <body>, switchable; the file parses. Its pure helpers: tests/test_agent_cursor.mjs."""
        import re
        import subprocess
        import tempfile
        path = pathlib.Path(bb.__file__).parent / "browser-elitra.user.js"
        src = path.read_text(encoding="utf-8")
        run = src[src.index("  async function run(cmd) {"):]
        for op in ("snapshot", "text", "fill", "click", "select", "scroll", "eval"):
            seg = run[run.index(f"case '{op}'"):][:1600]
            self.assertIn("actionGlow(", seg, f"op {op} does not light the page")
        glow = src[src.index(" agent cursor\n"):src.index("  async function run(cmd) {")]
        self.assertIn("pointer-events:none", glow)
        self.assertIn("attachShadow", glow)
        self.assertIn("de.appendChild(acHost)", glow)
        self.assertNotIn("document.body.append", glow)
        self.assertIn("prefers-reduced-motion", glow)
        self.assertIn("acObs.observe(document.body", glow)  # our host under <html> never counts as a page change
        self.assertIn("cmd.agent", glow)
        self.assertIn("agent-cursor:pure:begin", glow)
        self.assertIn("agent-cursor:pure:end", glow)
        execute = src[src.index("  async function execute(cmd) {"):][:1200]
        self.assertIn("acBegin(cmd)", execute)
        self.assertIn("acEnd(cmd, res.ok)", execute)
        self.assertIn("glowHide(true)", run)  # screenshots do not show it
        self.assertIn("cbGlow", src)
        ver = re.search(r"@version\s+(\S+)", src).group(1)
        self.assertTrue(ver)
        if bb.shutil.which("node"):
            with tempfile.TemporaryDirectory() as d:
                f = pathlib.Path(d) / "u.js"
                f.write_text(src, encoding="utf-8")
                r = subprocess.run(["node", "--check", str(f)], capture_output=True, text=True)
                self.assertEqual(r.returncode, 0, r.stderr)

    def test_syntax_checked(self):
        if not bb.shutil.which("node"):
            self.skipTest("node not installed")
        r = bb.save_script("bad", "github.com", "const x = ;\n")
        self.assertFalse(r["ok"])
        self.assertIn("syntax error", r["error"])
        self.assertIn("line 1", r["error"])
        self.assertTrue(bb.save_script("await ok", "github.com", "await new Promise(r => setTimeout(r, 1)); return 1;")["ok"])

    def test_http_scripts_and_srev(self):
        share("tS")
        d = FakeTab("tS").poll_once(0)
        self.assertEqual(d["srev"], "")
        bb.save_script("Fish", "github.com", "return () => {};", id="fish")
        d = FakeTab("tS").poll_once(0)
        self.assertTrue(d["srev"])
        code, body = http("GET", "/scripts")
        self.assertEqual(code, 200)
        self.assertEqual(body["rev"], d["srev"])
        self.assertEqual(body["scripts"][0]["code"], "return () => {};")
        self.assertEqual(http("GET", "/scripts", headers={})[0], 403)  # the header is required
        r = bb.send({"op": "scripts"})
        self.assertNotIn("code", r["scripts"][0])
        self.assertEqual(bb.send({"op": "script_get", "id": "fish"})["script"]["code"], "return () => {};")
        r = bb.send({"op": "script_auto", "id": "fish", "auto": True})
        self.assertTrue(r["script"]["auto"], r)
        (bb.PAGE_SCRIPTS / "fish.js").write_text("return () => { /* edited by hand */ };", encoding="utf-8")
        self.assertNotEqual(FakeTab("tS").poll_once(0)["srev"], r["rev"])  # a hand edit changes srev too

    def test_script_op_reaches_tab(self):
        share("tP")
        t = FakeTab("tP", handler=lambda c: {"script": c["script"], "state": "running" if c["action"] == "run" else "stopped"}).start()
        time.sleep(0.2)
        r = bb.send({"op": "script", "script": "fish", "action": "run", "frame": "top", "timeout": 5})
        self.assertTrue(r["ok"], r)
        self.assertEqual(r["data"], {"script": "fish", "state": "running"})  # `id` is the command's own id
        self.assertEqual(t.got[-1]["op"], "script")
        t.stop = True


class FakeTermhost:
    """termhost/autostart.py as launch_claude uses it: records launch() calls, answers `answer`."""

    def __init__(self, answer):
        self.answer, self.calls = answer, []

    def launch(self, folder, **kw):
        self.calls.append((folder, kw))
        return self.answer


class LauncherTest(unittest.TestCase):
    """Folders bound to «▸ Claude» (no console is opened: Popen is replaced; the terminal host is a fake)."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.old = bb.LAUNCHERS, bb.subprocess.Popen, list(bb._TERMHOST)
        bb.LAUNCHERS = pathlib.Path(self.tmp.name) / "launchers.json"
        self.calls = []
        bb.subprocess.Popen = lambda args, **kw: self.calls.append((args, kw))
        bb._TERMHOST[:] = [FakeTermhost({"ok": False, "can_window": True, "error": "test: no host"})]  # never the live 8791

    def tearDown(self):
        bb.LAUNCHERS, bb.subprocess.Popen = self.old[:2]
        bb._TERMHOST[:] = self.old[2]
        self.tmp.cleanup()

    def test_launch_is_a_terminal_session(self):
        """«▸ Claude» starts a session of the terminal host (no window): mode, prompt with the tab, the folder's label; the
        `launch` event names it. The host unavailable: an error with can_window, and nothing opened by itself."""
        lid = bb.bind_folder(self.tmp.name, "proj")["launcher"]["id"]
        th = FakeTermhost({"ok": True, "session": {"id": "abcd1234", "state": "starting"}})
        bb._TERMHOST[:] = [th]
        res = bb.launch_claude(lid, "tabc12")
        self.assertTrue(res["ok"], res)
        self.assertEqual(res["term"]["id"], "abcd1234")
        folder, kw = th.calls[-1]
        self.assertEqual(pathlib.Path(folder), pathlib.Path(self.tmp.name).resolve())
        self.assertEqual((kw["mode"], kw["title"]), ("new", "proj"))  # a temp folder has no conversation to --continue
        self.assertIn("watch_tab(tabc12)", kw["prompt"])
        self.assertEqual(self.calls, [], "no window")
        with bb.cv:
            ev = [e for e in bb.events if e.get("type") == "launch"][-1]
        self.assertEqual(ev.get("term"), "abcd1234")
        bb._TERMHOST[:] = [FakeTermhost({"ok": False, "can_window": True, "error": "хост недоступен"})]
        res = bb.launch_claude(lid, "tabc12")
        self.assertEqual((res["ok"], res["can_window"]), (False, True))
        self.assertIn("хост недоступен", res["error"])
        self.assertEqual(self.calls, [], "no silent fallback to a window")

    def test_bind_launch_unbind(self):
        self.assertFalse(bb.bind_folder("relative/path")["ok"])
        self.assertFalse(bb.bind_folder(self.tmp.name + "/missing")["ok"])
        r = bb.bind_folder(self.tmp.name, "proj")
        self.assertTrue(r["ok"])
        lid = r["launcher"]["id"]
        self.assertEqual(bb.bind_folder(self.tmp.name)["launchers"].__len__(), 1)  # same folder: replaced
        self.assertFalse(bb.launch_claude(lid, 'x" & calc')["ok"])  # tab ids only
        self.assertFalse(bb.launch_claude("nope", "tabc")["ok"])
        bb.os.environ.update(NO_COLOR="1", FORCE_COLOR="0", AI_AGENT="x")
        try:
            res = bb.launch_claude(lid, "tabc12", window=True)  # the explicit «open in a terminal window»
        finally:
            for k in ("NO_COLOR", "FORCE_COLOR", "AI_AGENT"):
                bb.os.environ.pop(k, None)
        if not res["ok"] and "not found" in res["error"]:
            self.skipTest("claude CLI not installed")
        self.assertTrue(res["ok"], res)
        args, kw = self.calls[-1]
        self.assertEqual(kw["cwd"], str(pathlib.Path(self.tmp.name).resolve()))
        self.assertNotIn("--continue", args)  # a temp folder has no conversation
        self.assertEqual(args[-2:], bb.CHANNEL_FLAG)  # the channel flag goes after the prompt
        self.assertIn("tabc12", args[-3])
        self.assertIn("watch_tab(tabc12)", args[-3])  # asks for the channel events of this tab, no Monitor
        self.assertNotIn("CLAUDECODE", kw["env"])
        for k in ("NO_COLOR", "FORCE_COLOR", "AI_AGENT"):  # an MCP-started bridge has these; Claude would draw white
            self.assertNotIn(k, kw["env"])
        self.assertTrue(bb.unbind_folder(lid)["ok"])
        self.assertFalse(bb.unbind_folder(lid)["ok"])

    def test_project_dir_name(self):
        d = bb.claude_project_dir("Z:\\no_such\\folder.x")
        self.assertIsNone(d)


if __name__ == "__main__":
    unittest.main()
