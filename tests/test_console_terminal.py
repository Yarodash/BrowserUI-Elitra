"""Claude Code sessions in the Elitra console's own terminal (termhost, phase 2). Run: python tests/test_console_terminal.py
(Python Playwright, headless Chromium; node for the host).

Starts a TEST terminal host (termhost/host.mjs on a free port) that runs termhost/test/fixtures/fake_claude.mjs instead of
claude.exe; the fake first shows the development-channels warning, as Claude Code does with the channel flag, and registers
only after Enter. Then the throw-away server, bridge and extension of ext_harness.py (the live 8790 / 8766 /
8791 are never touched) with the real console, following that host. Checks:
  - «>_» → a typed folder → «Новая» starts a session; the console shows its terminal at once in a tab of its own; the start
    question makes the tab «waiting» (orange), «ждёт тебя: …» shows next to ✳ in every browser tab, and the terminal has the
    keyboard: Enter typed there answers it (the host never does), the session registers and is idle;
  - typing reaches Claude (the fake echoes it), in order;
  - its Elitra origin (the same claude pid) makes it ONE tab: the origin's tab shows the terminal («>_»), its switch goes to
    the chat and back;
  - waiting from the registry (a permission prompt) highlights the tab;
  - a hidden browser tab closes its socket to the host and comes back with a snapshot;
  - ■ (twice) ends it; its Claude gone, the ended terminal stays in view with «Продолжить» = --resume <its Claude session>;
  - /api/projects/add and the badge's «▸ Claude» (bridge op launch) start host sessions (no window): the launch prompt and the
    channel flag reach claude; cb-term-open opens that session's terminal in the console.
termhost/autostart.py's launch() refuses without a host (can_window: the explicit «open in a terminal window» offer) and never
uses the live host from a test server.
"""
import json
import os
import shutil
import subprocess
import threading
import time
import unittest
import urllib.request

from ext_harness import ROOT, ExtTest, free_port, wait_for

FAKE = ROOT / "termhost" / "test" / "fixtures" / "fake_claude.mjs"
C = "cccccccc-3333-4000-8000-00000000000c"  # the Claude session id the fake registers (= its Elitra origin's id)


class ConsoleTerminal(ExtTest):
    CONSOLE = True

    @classmethod
    def boot_server(cls):
        """The test host first (the server follows it), then the server."""
        (cls.srv_dir / "termhost").mkdir()
        shutil.copy(ROOT / "termhost" / "autostart.py", cls.srv_dir / "termhost" / "autostart.py")
        home = cls.work / "home"
        cls.folder, cls.folder_b, cls.folder_c = (str(cls.work / n) for n in ("term-a", "term-b", "term-c"))
        for f in (cls.folder, cls.folder_b, cls.folder_c):
            os.makedirs(f)
        # the fake asks the development-channels question first, then registers as session C
        node = shutil.which("node")
        with open(cls.work / "termhost.log", "w", encoding="utf-8") as log:
            cls.th = subprocess.Popen([node, str(ROOT / "termhost" / "host.mjs")], cwd=ROOT / "termhost", stdout=log, stderr=subprocess.STDOUT,
                                      env=dict(os.environ, ELITRA_TERMHOST_PORT=str(cls.tport), ELITRA_TERMHOST_STATE=str(cls.work / "th-sessions.json"),
                                               ELITRA_TERMHOST_COMMAND=json.dumps([node, str(FAKE), "--register", str(home / ".claude" / "sessions")]),
                                               ELITRA_TERMHOST_CLAUDE_HOME=str(home / ".claude"), ELITRA_ROOT=str(cls.srv_dir), ELITRA_PORT=str(cls.port),
                                               FAKE_CLAUDE_PROMPT="channels", FAKE_CLAUDE_SESSION=C))
        cls.addClassCleanup(cls.stop_host)
        if not wait_for(lambda: cls.th_get("/health").get("app") == "elitra-termhost"):
            raise RuntimeError("test termhost did not start: " + (cls.work / "termhost.log").read_text(encoding="utf-8", errors="replace"))
        cls.env.pop("ELITRA_NO_TERMHOST")
        super().boot_server()
        if not wait_for(lambda: cls.api("GET", "/api/origins").get("termhost", {}).get("ok")):
            raise RuntimeError("the test server does not follow the test host: " + json.dumps(cls.api("GET", "/api/origins").get("termhost")))

    @classmethod
    def stop_host(cls):
        try:
            cls.th_post("/api/shutdown", {})  # the test host only: its fake sessions end with it
        except OSError:
            pass
        try:
            cls.th.wait(10)
        except subprocess.TimeoutExpired:
            cls.th.kill()

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.alive = threading.Event()
        cls.origin_pid = None  # the claude pid the origin C reports (set by the test): its heartbeat keeps it live

        def hello():
            while not cls.alive.is_set():
                if cls.origin_pid:
                    cls.api("POST", "/api/origins/hello", {"session_id": C, "cwd": cls.folder, "pid": 1, "claude_pid": cls.origin_pid, "proto": 2, "channel_active": True})
                    cls.api("POST", "/api/origins/chat", {"session_id": C, "on": True})
                cls.alive.wait(2)
        threading.Thread(target=hello, daemon=True).start()

        cls.addClassCleanup(cls.alive.set)

    # ------------------------------------------------------------------------------------------ helpers
    @classmethod
    def th_get(cls, path):
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{cls.tport}{path}", timeout=10) as r:
                return json.loads(r.read())
        except OSError:
            return {}

    @classmethod
    def th_post(cls, path, body):
        req = urllib.request.Request(f"http://127.0.0.1:{cls.tport}{path}", method="POST", data=json.dumps(body).encode(),
                                     headers={"X-Claude-Page-Script": "test", "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=10) as r:
            return json.loads(r.read())

    @classmethod
    def sockets(cls):
        """How many connections the browser holds to the test host."""
        out = subprocess.run(["netstat", "-ano", "-p", "TCP"], capture_output=True, text=True, errors="replace").stdout
        rows = [r.split() for r in out.splitlines()]
        return sum(1 for r in rows if len(r) == 5 and r[1] == f"127.0.0.1:{cls.tport}" and r[3] == "ESTABLISHED")

    def raw(self, sid):
        """Everything the session wrote, unwrapped (the host's output log from its start)."""
        return self.th_get(f"/api/sessions/{sid}/output?cursor=0&wait=0").get("data", "")

    def session(self, sid):
        return next((s for s in self.th_get("/api/sessions").get("sessions", []) if s["id"] == sid), None)

    def open_tab(self, key):
        page = self.open(self.site_url(f"/plain/{key}"))
        page.bring_to_front()
        page.keyboard.press("ControlRight")
        page.wait_for_selector(".ec-stabs-wrap", timeout=30000)
        return page

    @staticmethod
    def shot(page, name):
        """ELITRA_SHOTS=<dir>: screenshots of the steps (to look at the looks)."""
        if os.environ.get("ELITRA_SHOTS"):
            page.screenshot(path=str(Path(os.environ["ELITRA_SHOTS"]) / f"term-{name}.png"))

    @staticmethod
    def screen(page):
        """The text of the console's terminal (xterm's DOM rows)."""
        return page.evaluate("() => { const r = document.querySelector('.ec-term .xterm-rows'); return r ? r.innerText : ''; }")

    def wait_screen(self, page, text, seconds=15):
        self.assertTrue(wait_for(lambda: text in self.screen(page), seconds), f"{text!r} not in the terminal:\n{self.screen(page)}")

    # ------------------------------------------------------------------------------------------ the test
    def test_terminal_sessions(self):
        page = self.open_tab("tab-one")
        other = self.open_tab("tab-two")
        # «>_» → a typed folder → «Новая»
        page.click(".ec-tb[aria-label='Новая сессия Claude в консоли']")
        page.fill(".ec-tnew input", self.folder)
        page.press(".ec-tnew input", "Enter")
        page.click(".ec-tnew button:has-text('Новая')")
        page.wait_for_selector(".ec-term .xterm-rows", timeout=15000)
        self.wait_screen(page, "Loading development channels")
        sid = wait_for(lambda: next((s["id"] for s in self.th_get("/api/sessions")["sessions"] if s["folder"].lower() == self.folder.lower()), None), 10) and \
            next(s["id"] for s in self.th_get("/api/sessions")["sessions"] if s["folder"].lower() == self.folder.lower())
        tab = f".ec-stab[data-tab='t:{sid}']"
        # the start question: waiting in the tab, «ждёт тебя» in both browser tabs, the keyboard in the terminal
        page.wait_for_selector(tab + ".ec-stab-wait.on", timeout=15000)
        self.assertEqual(self.session(sid)["startPrompt"], "channels")
        for p in (page, other):
            p.wait_for_selector(".ec-twait", timeout=15000)
            self.assertIn("ждёт тебя", p.inner_text(".ec-twait"))
        self.assertIn("development channels", page.inner_text(".ec-tbar .ec-tstate"))
        self.shot(page, "1-waiting")
        self.assertTrue(wait_for(lambda: page.evaluate("() => document.activeElement && document.activeElement.classList.contains('xterm-helper-textarea')"), 5),
                        "the terminal has the keyboard")
        time.sleep(1.5)
        self.assertEqual(self.session(sid)["state"], "starting", "nobody pressed Enter: the host never answers the question itself")
        page.keyboard.press("Enter")
        self.wait_screen(page, "FAKE STARTED")
        self.assertTrue(wait_for(lambda: self.session(sid)["state"] == "idle", 10), self.session(sid))
        page.wait_for_selector(tab + ":not(.ec-stab-wait)", timeout=15000)
        other.wait_for_selector(".ec-twait", state="detached", timeout=15000)
        # ⋮ → «Шрифт» 150 %: xterm's font grows (13 -> 19.5) and the grid is re-fitted, the size goes to the pty; 100 % brings it back
        rows_fs = lambda: page.evaluate("() => parseFloat(getComputedStyle(document.querySelector('.ec-term .xterm-rows')).fontSize)")
        cols0 = self.session(sid).get("cols")
        self.assertAlmostEqual(rows_fs(), 13, delta=0.1)
        for v in ("1.5", "1"):
            page.evaluate("() => document.querySelector('.ec-dots').click()")
            page.wait_for_selector(f".ec-dotsmenu:not([hidden]) .ec-fsz[data-font='{v}']", timeout=5000)
            page.evaluate("(v) => document.querySelector(`.ec-fsz[data-font='${v}']`).click()", v)
            self.assertTrue(wait_for(lambda: abs(rows_fs() - 13 * float(v)) < 0.1, 5), rows_fs())
            if v == "1.5" and cols0:
                self.assertTrue(wait_for(lambda: (self.session(sid).get("cols") or cols0) < cols0, 8), (cols0, self.session(sid).get("cols")))
            page.evaluate("() => document.querySelector('.ec-dots').click()")
        page.evaluate("() => document.querySelector('.ec-term .xterm-helper-textarea').focus()")  # the menu took the keyboard
        # typing reaches Claude, in order
        page.keyboard.type("hello")
        self.assertTrue(wait_for(lambda: "".join(__import__("re").findall(r'IN:"([a-z]+)"', self.screen(page))).endswith("hello"), 10), self.screen(page))
        # its origin (the same claude pid): ONE tab, the terminal and the chat in it
        self.__class__.origin_pid = self.session(sid)["pid"]
        otab = f".ec-stab[data-tab='o:{C}']"
        page.wait_for_selector(otab + ".on", timeout=15000)
        mode = ".ec-curctl .ec-tmode"  # the current tab's chat / terminal switch
        page.wait_for_selector(mode + "[data-mode='term']", timeout=15000)
        self.shot(page, "2-linked")
        self.assertEqual(page.locator(tab).count(), 0, "no second tab for the same session")
        self.assertTrue(page.is_visible(".ec-term"))
        self.assertEqual(self.api("GET", "/api/origins")["terms"][0]["origin"], C)
        page.click(mode)
        page.wait_for_selector(".ec-term", state="detached", timeout=5000)
        self.assertTrue(page.is_visible(".ec-pane"))
        self.assertEqual(page.get_attribute(mode, "data-mode"), "chat")
        other.click(otab)  # the viewed tab is per browser tab: tab two picks it itself
        other.wait_for_selector(mode + "[data-mode='chat']", timeout=10000)  # the chat / terminal mode of a session (tchat) is shared by every browser tab
        page.click(mode)
        page.wait_for_selector(".ec-term .xterm-rows", timeout=5000)
        self.wait_screen(page, "FAKE STARTED")
        # waiting from the registry (a permission prompt)
        page.click(".ec-term-box")
        page.keyboard.type("w")
        page.wait_for_selector(otab + ".ec-stab-wait", timeout=15000)
        self.assertIn("permission prompt", page.inner_text(".ec-tbar .ec-tstate"))
        page.keyboard.type("b")
        page.wait_for_selector(otab + ":not(.ec-stab-wait)", timeout=15000)
        # a hidden browser tab closes its socket to the host; shown again it attaches with a snapshot
        other.wait_for_selector(".ec-term .xterm-rows", timeout=15000)
        self.wait_screen(other, "FAKE STARTED")
        hide = """(h) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
                    document.dispatchEvent(new Event('visibilitychange')); }"""
        n = self.sockets()
        other.evaluate(hide, True)
        self.assertTrue(wait_for(lambda: self.sockets() == n - 1), (n, self.sockets()))
        other.evaluate(hide, False)
        self.assertTrue(wait_for(lambda: self.sockets() == n), (n, self.sockets()))
        self.wait_screen(other, "FAKE STARTED")
        other.close()
        # ■ twice ends it: the ended terminal stays in view in a tab of its own, also when its Claude's origin goes (the MCP
        # says bye), with «Продолжить» = --resume C
        page.click(".ec-tbar button.ec-tdanger")
        page.click(".ec-tbar button.ec-tdanger:has-text('Точно?')")
        self.assertTrue(wait_for(lambda: self.session(sid)["state"] == "dead", 10))
        page.wait_for_selector(tab + ".on", timeout=15000)
        self.__class__.origin_pid = None
        time.sleep(2.5)  # the heartbeat thread is idle now
        self.api("POST", "/api/origins/bye", {"session_id": C})
        time.sleep(2)
        page.wait_for_selector(tab + ".on", timeout=15000)
        page.wait_for_selector(".ec-tbar button:has-text('Продолжить')", timeout=10000)
        self.shot(page, "3-ended")
        page.click(".ec-tbar button:has-text('Продолжить')")
        others = lambda: [s for s in self.th_get("/api/sessions")["sessions"] if s["id"] != sid and s["folder"].lower() == self.folder.lower()]
        self.assertTrue(wait_for(others, 10))
        n2 = others()[0]
        self.assertEqual((n2["mode"], n2.get("resume")), ("resume", C))
        self.assertTrue(wait_for(lambda: '"--resume","' + C + '"' in self.raw(n2["id"]), 10), self.raw(n2["id"]))
        page.wait_for_selector(f".ec-stab[data-tab='t:{n2['id']}'].on.ec-stab-wait", timeout=15000)
        self.wait_screen(page, "Loading development channels")
        page.keyboard.press("Enter")
        self.wait_screen(page, "FAKE STARTED")
        self.__class__.origin_pid = n2["pid"]  # its MCP says hello: the origin's tab takes it over
        page.wait_for_selector(otab + ".on", timeout=15000)
        page.wait_for_selector(mode + "[data-mode='term']", timeout=15000)
        self.wait_screen(page, "FAKE STARTED")
        self.__class__.origin_pid = None
        self.th_post(f"/api/sessions/{n2['id']}/kill", {})
        # a new project: a host session (no window) with the launch prompt and the channel flag
        r = self.api("POST", "/api/projects/add", {"path": self.folder_b})
        self.assertTrue(r.get("ok"), r)
        self.assertNotIn("window", r)
        pb = self.session(r["term"]["id"])
        self.assertTrue(pb and pb["folder"].lower() == self.folder_b.lower(), pb)
        self.assertTrue(wait_for(lambda: "FAKE ARGS" in self.raw(pb["id"]), 10))
        args = json.loads(self.raw(pb["id"]).split("FAKE ARGS ", 1)[1].split("\r\n", 1)[0])
        self.assertIn("PROTOCOL.md", args[-3])  # the protocol prompt (launch_prompt), then the channel flag
        self.assertEqual(args[-2:], ["--dangerously-load-development-channels", "server:browser-elitra"])
        self.th_post(f"/api/sessions/{pb['id']}/kill", {})
        # the badge's «▸ Claude»: the bridge starts a host session; cb-term-open shows its terminal in the console
        lid = self.cmd(op="bind", folder=self.folder_c, label="proj-c")["launcher"]["id"]
        r = self.cmd(op="launch", id=lid, tab="")
        self.assertTrue(r.get("ok"), r)
        self.assertNotIn("window", r)
        tid = r["term"]["id"]
        self.assertTrue(wait_for(lambda: "FAKE ARGS" in self.raw(tid), 10))
        self.assertIn("watch_tab", self.raw(tid).split("FAKE ARGS ", 1)[1].split("\r\n", 1)[0])
        page.evaluate("(id) => document.dispatchEvent(new CustomEvent('cb-term-open', { detail: JSON.stringify({ id }) }))", tid)
        page.wait_for_selector(f".ec-stab[data-tab='t:{tid}'].on", timeout=15000)
        self.wait_screen(page, "Loading development channels")
        self.th_post(f"/api/sessions/{tid}/kill", {})
        page.close()


class LaunchWithoutHost(unittest.TestCase):
    """termhost/autostart.py launch(): no host = an error with can_window (offered, never taken by itself); a server on a test
    port without ELITRA_TERMHOST_PORT never touches the live host."""

    def load(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location("autostart_t", ROOT / "termhost" / "autostart.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod

    def test_no_host(self):
        mod = self.load()
        old = {k: os.environ.get(k) for k in ("ELITRA_PORT", "ELITRA_TERMHOST_PORT", "ELITRA_NO_TERMHOST")}
        try:
            os.environ.pop("ELITRA_NO_TERMHOST", None)
            os.environ["ELITRA_PORT"] = "1234"
            os.environ.pop("ELITRA_TERMHOST_PORT", None)
            mod.call = lambda *a, **k: self.fail("a test server must not call the live host")
            r = mod.launch(str(ROOT))
            self.assertEqual((r["ok"], r["can_window"]), (False, True))
            self.assertIn("test port", r["error"])
            os.environ["ELITRA_TERMHOST_PORT"] = str(free_port())  # nothing answers there
            mod.ensure = lambda wait=5.0: {"skipped": "no termhost/host.mjs"}
            r = mod.launch(str(ROOT))
            self.assertEqual((r["ok"], r["can_window"]), (False, True))
            self.assertIn("недоступен", r["error"])
        finally:
            for k, v in old.items():
                if v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = v


if __name__ == "__main__":
    unittest.main()
