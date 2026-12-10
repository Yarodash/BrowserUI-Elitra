"""«События в консоль» (global on / off). Run: .venv\\Scripts\\python.exe -I tests/test_user_events.py

Starts a COPY of server.py hosting a copy of the bridge (own data dir, home and free ports; the live 8790/8766 are not touched).
Switched off with the CLI (tools/elitra_api.py events off), a tab event posted to the bridge reaches neither the channel path
(mcp/tab_events.follow, what elitra_link pushes as `#tab …` channel events) nor the inbox path (inbox_watch.py --origin, the
Monitor fallback), while /events?all=1 (the `events` tool) still has it; switched on, the next event reaches both.
Per tab (the console's 🔔 button next to the tab's binding): one tab switched off is not pushed, the others are; the global
switch keeps the per-tab list."""
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "mcp"))
import tab_events  # noqa: E402

HDR = {"X-Claude-Page-Script": "1", "Content-Type": "application/json"}
WORK = tempfile.mkdtemp(prefix="elitra-uevents-")
NOCH = "bbbbbbbb-0000-0000-0000-000000000001"
TAB = "tuev01"


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def wait_for(cond, seconds):
    end = time.time() + seconds
    while time.time() < end:
        if cond():
            return True
        time.sleep(0.1)
    return cond()


class UserEvents(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = Path(WORK) / "srv"
        (cls.dir / "bridge").mkdir(parents=True)
        for f in ("server.py", "pdf_viewer.py", "bridge/elitra_bridge.py"):
            shutil.copy(ROOT / f, cls.dir / f)
        home = Path(WORK) / "home"
        (home / ".claude" / "projects" / "D--x").mkdir(parents=True)
        cls.folder = str(Path(WORK) / "f")
        os.makedirs(cls.folder)
        cls.port, cls.bport = free_port(), free_port()
        cls.env = dict(os.environ, ELITRA_PORT=str(cls.port), ELITRA_BRIDGE_PORT=str(cls.bport), ELITRA_NO_WATCH="1",
                       ELITRA_NO_CRON="1", USERPROFILE=str(home), HOME=str(home))
        cls.env.pop("ELITRA_NO_BRIDGE", None)
        cls.proc = subprocess.Popen([sys.executable, "-u", str(cls.dir / "server.py")], cwd=cls.dir, env=cls.env,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        up = lambda: cls.get(f"http://127.0.0.1:{cls.port}/health", raw=True) and cls.get(f"http://127.0.0.1:{cls.bport}/ping", raw=True)
        if not wait_for(up, 15):
            raise RuntimeError("test server / bridge did not start")
        cls.bridge = f"http://127.0.0.1:{cls.bport}"

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()
        try:
            cls.proc.wait(5)
        except subprocess.TimeoutExpired:
            cls.proc.kill()
        shutil.rmtree(WORK, ignore_errors=True)

    @staticmethod
    def get(url, raw=False):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"X-Claude-Bridge": "1", **HDR}), timeout=10) as r:
                body = r.read()
                return True if raw else json.loads(body)
        except OSError:
            if raw:
                return False
            raise

    def call(self, method, path, body=None):
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", method=method, headers=HDR,
                                     data=json.dumps(body).encode() if body is not None else None)
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read())

    def cli(self, *args):
        r = subprocess.run([sys.executable, "-I", str(ROOT / "tools" / "elitra_api.py"), "events", *args], env=self.env,
                           capture_output=True, timeout=60)
        return r.stdout.decode("utf-8").strip()

    def tab_event(self, text, tab=TAB):
        req = urllib.request.Request(f"{self.bridge}/event", method="POST",
                                     headers={"X-Claude-Bridge": "1", "Content-Type": "application/json"},
                                     data=json.dumps({"tab": tab, "frame": "top", "events": [
                                         {"type": "click", "el": {"tag": "button", "text": text, "path": "body>button"}}]}).encode())
        with urllib.request.urlopen(req, timeout=10) as r:
            res = json.loads(r.read())
            self.assertTrue(res["ok"])
            return res

    def test_per_tab_switch(self):
        quiet, loud = "tuev02", TAB
        self.cli("on")
        self.assertEqual(self.call("POST", "/api/user_events", {"on": False, "tab": quiet}), {"ok": True, "on": True, "tab": quiet, "tab_on": False})
        self.assertEqual(self.call("GET", f"/api/user_events?tab={quiet}"), {"on": True, "tab": quiet, "tab_on": False})
        self.assertEqual(self.call("GET", f"/api/user_events?tab={loud}")["tab_on"], True)
        self.assertEqual(self.call("GET", "/api/user_events"), {"on": True})  # the global switch is untouched
        self.assertEqual(json.loads(self.cli("status", quiet))["tab_on"], False)
        with self.assertRaises(urllib.error.HTTPError):
            self.call("POST", "/api/user_events", {"on": True, "tab": "../x"})
        got, stop = [], threading.Event()
        threading.Thread(target=tab_events.follow, args=(self.bridge, tab_events.Watch({quiet, loud}), lambda tab, line: got.append(line), stop, 0.2),
                         daemon=True).start()
        try:
            time.sleep(2.5)
            self.assertIs(self.tab_event("quiet-click", quiet)["on"], False)
            self.assertIs(self.tab_event("loud-click", loud)["on"], True)
            self.assertTrue(wait_for(lambda: any("loud-click" in l for l in got), 10), got)
            time.sleep(1)
            self.assertFalse(any("quiet-click" in l for l in got), got)
            log = self.get(f"{self.bridge}/events?since=0&all=1")["events"]
            self.assertTrue(any((e.get("el") or {}).get("text") == "quiet-click" for e in log))  # still in the log
            # the global switch off and on again keeps the tab's own switch
            self.cli("off")
            self.cli("on")
            self.assertEqual(self.call("GET", f"/api/user_events?tab={quiet}")["tab_on"], False)
            self.assertEqual(json.loads(self.cli("on", quiet)), {"ok": True, "on": True, "tab": quiet, "tab_on": True})
            time.sleep(0.5)
            self.tab_event("quiet-again", quiet)
            self.assertTrue(wait_for(lambda: any("quiet-again" in l for l in got), 10), got)
            self.assertFalse(any("quiet-click" in l for l in got), got)  # nothing replayed
        finally:
            stop.set()
            self.call("POST", "/api/user_events", {"on": True, "tab": quiet})

    def test_off_not_delivered_on_delivered(self):
        # the switch: CLI (= the panel actions), the API the ⋮ tile and the MCP tool call, persisted in the server's data/
        self.assertEqual(self.call("GET", "/api/user_events"), {"on": True})  # no file = on
        self.assertEqual(json.loads(self.cli("off")), {"ok": True, "on": False})
        self.assertEqual(self.call("GET", "/api/user_events"), {"on": False})
        self.assertEqual(self.cli("summary"), "события: выкл")
        self.assertEqual(json.loads((self.dir / "data" / "user_events.json").read_text(encoding="utf-8")), {"on": False})
        with self.assertRaises(urllib.error.HTTPError):
            self.call("POST", "/api/user_events", {"on": "yes"})

        # the channel path (what elitra_link.tab_loop runs) and the inbox path (inbox_watch.py for a session without a channel)
        got, stop = [], threading.Event()
        watch = tab_events.Watch({TAB})
        threading.Thread(target=tab_events.follow, args=(self.bridge, watch, lambda tab, line: got.append(line), stop, 0.2),
                         daemon=True).start()
        self.call("POST", "/api/origins/hello", {"session_id": NOCH, "cwd": self.folder, "pid": 1, "proto": 2, "channel_active": False})
        iw = subprocess.Popen([sys.executable, "-u", "-I", str(ROOT / "inbox_watch.py"), "--origin", NOCH, "--tab", TAB],
                              env=self.env, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        printed = []
        threading.Thread(target=lambda: [printed.append(l.decode("utf-8")) for l in iw.stdout], daemon=True).start()
        try:
            time.sleep(2.5)  # both made their first /events call (it only skips what exists)
            self.tab_event("muted-click")
            time.sleep(2.5)
            self.assertFalse(any("muted-click" in l for l in got), got)
            self.assertFalse(any("muted-click" in l for l in printed), printed)
            log = self.get(f"{self.bridge}/events?since=0&all=1")
            self.assertTrue(any((e.get("el") or {}).get("text") == "muted-click" for e in log["events"]), log)
            self.assertFalse(log["user_events"])
            self.assertEqual(self.get(f"{self.bridge}/events?since=0")["events"], [])

            self.assertEqual(json.loads(self.cli("on")), {"ok": True, "on": True})
            self.assertEqual(self.cli("summary"), "события: вкл")
            time.sleep(0.5)
            self.tab_event("live-click")
            self.assertTrue(wait_for(lambda: any("live-click" in l for l in got), 10), got)
            self.assertTrue(wait_for(lambda: any("live-click" in l for l in printed), 10), printed)
            line = next(l for l in got if "live-click" in l)
            self.assertTrue(line.startswith(f"#tab {TAB} "), line)
            self.assertFalse(any("muted-click" in l for l in got + printed), (got, printed))  # nothing replayed
        finally:
            stop.set()
            iw.terminate()
            iw.wait(5)
            iw.stdout.close()


class Faces(unittest.TestCase):
    def test_bind_and_release_text(self):
        # the userscript binds a tab with «чекни вкладку tX (url)» and releases it with «отпусти вкладку tX (…)» (another session
        # took it / it was unbound): the session's watch set follows both (elitra_link / inbox_watch call add_from_text)
        w = tab_events.Watch(set())
        self.assertEqual(w.add_from_text("чекни вкладку t0a1b2 (https://example.com/)"), ["t0a1b2"])
        w.add_from_text("чекни вкладку tzz999 (https://e.org/)")
        self.assertEqual(w.listed(), ["t0a1b2", "tzz999"])
        w.add_from_text("отпусти вкладку t0a1b2 (за неё теперь отвечает elitra)")
        self.assertEqual(w.listed(), ["tzz999"])
        self.assertIsNone(w.feed({"type": "click", "tab": "t0a1b2", "el": {"tag": "a", "text": "x"}}))
        self.assertIsNotNone(w.feed({"type": "click", "tab": "tzz999", "el": {"tag": "a", "text": "x"}}))
        everything = tab_events.Watch(None)  # the main console (tabs=None) keeps every tab
        everything.add_from_text("отпусти вкладку tzz999 (вкладку отвязали)")
        self.assertIsNone(everything.listed())

    def test_bind_event_selects_tabs(self):
        # the bridge's `bind` events (userscript 3.26+): a tab bound to this session is watched (also one it opened itself
        # with `open` from its bound tab), one bound to another session is dropped, unbinding keeps the selection
        me, other = "aaaa1111-0000-4000-8000-00000000000a", "bbbb2222-0000-4000-8000-00000000000b"
        w = tab_events.Watch({"tkeep1"})
        w.bound({"type": "bind", "tab": "tnew01", "session": me}, me)
        w.bound({"type": "bind", "tab": "tkeep1", "session": ""}, me)
        self.assertEqual(w.listed(), ["tkeep1", "tnew01"])
        self.assertIsNone(w.feed({"type": "bind", "tab": "tnew01", "session": me}))  # no `#tab` line for it
        w.bound({"type": "bind", "tab": "tkeep1", "session": other}, me)
        w.bound({"type": "click", "tab": "tzz000", "session": me}, me)  # only bind events count
        w.bound({"type": "bind", "tab": "tzz001", "session": me}, None)  # no session id yet: nothing
        self.assertEqual(w.listed(), ["tnew01"])
        everything = tab_events.Watch(None)
        everything.bound({"type": "bind", "tab": "tnew01", "session": other}, me)
        self.assertIsNone(everything.listed())

    def test_main_console_skips_tabs_bound_elsewhere(self):
        # the main console (inbox_watch --project, tabs=None) gets every tab except those Yarik bound to another session:
        # the ones bound when it starts (the bridge's `tabs`) and later `bind` events; its own and unbound tabs stay in
        me, other = "aaaa1111-0000-4000-8000-00000000000a", "bbbb2222-0000-4000-8000-00000000000b"
        click = lambda tab: {"type": "click", "tab": tab, "el": {"tag": "a", "text": "x"}}  # noqa: E731
        w = tab_events.Watch(None)
        w.seed({"tother": {"bound": {"session": other}}, "tmine1": {"bound": {"session": me}}, "tfree1": {}}, me)
        self.assertIsNone(w.feed(click("tother")))
        self.assertIsNotNone(w.feed(click("tmine1")))
        self.assertIsNotNone(w.feed(click("tfree1")))
        w.bound({"type": "bind", "tab": "tfree1", "session": other}, me)  # bound to the other session later
        self.assertIsNone(w.feed(click("tfree1")))
        w.bound({"type": "bind", "tab": "tother", "session": ""}, me)  # unbound again: everyone's
        self.assertIsNotNone(w.feed(click("tother")))
        anon = tab_events.Watch(None)  # no session id known: any tab bound to a session is someone else's
        anon.bound({"type": "bind", "tab": "tx0001", "session": me}, None)
        self.assertIsNone(anon.feed(click("tx0001")))
        self.assertIsNone(anon.listed())

    def test_mcp_tool_and_explicit_events(self):
        src = (ROOT / "mcp" / "browser_elitra_mcp.py").read_text(encoding="utf-8")
        self.assertIn("async def user_events(on: bool | None = None, tab: str | None = None)", src)
        self.assertEqual(src.count("&all=1"), 2)  # the `events` tool asks for the log explicitly
        panel = json.loads((ROOT / ".explorer_components" / "panel.json").read_text(encoding="utf-8"))
        labels = [i["label"] for w in panel["widgets"] if w.get("type") == "menu" for i in w["items"]]
        self.assertIn("События юзера: вкл", labels)
        self.assertIn("События юзера: выкл", labels)
        self.assertIn("События вкладки: выкл (id вкладки из буфера)", labels)
        self.assertIn("user_events", panel["values"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
