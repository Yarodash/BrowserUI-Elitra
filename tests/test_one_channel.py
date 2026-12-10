"""One delivery path per session. Run: .venv\\Scripts\\python.exe -I tests/test_one_channel.py

Starts a COPY of server.py (own data/home, free port, no bridge) and a fake bridge for the tab events; the live 8790/8766 are not
touched. Cases: old hello {channel: true} without proto -> unknown (both the channel queue and the inbox_watch see the message);
proto 2 + channel_active=false -> only inbox_watch; proto 2 + channel_active=true -> only the channel, inbox_watch says so and exits.
Tab events: a watched session's tab event becomes a `#tab …` channel push, another tab's event does not."""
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
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "mcp"))
import tab_events  # noqa: E402

HDR = {"X-Claude-Page-Script": "1", "Content-Type": "application/json"}
WORK = tempfile.mkdtemp(prefix="elitra-onech-")
OLD, NOCH, CH = ("aaaaaaaa-0000-0000-0000-00000000000%d" % i for i in (1, 2, 3))


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Delivery(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = Path(WORK) / "srv"
        cls.dir.mkdir()
        for f in ("server.py", "infra.py", "infra_agent.py", "pdf_viewer.py"):
            shutil.copy(ROOT / f, cls.dir / f)
        home = Path(WORK) / "home"
        (home / ".claude" / "projects" / "D--x").mkdir(parents=True)
        cls.folder = str(Path(WORK) / "f")
        os.makedirs(cls.folder)
        cls.port = free_port()
        cls.env = dict(os.environ, ELITRA_PORT=str(cls.port), ELITRA_NO_BRIDGE="1", ELITRA_NO_WATCH="1", ELITRA_FAKE_LLM="1",
                       ELITRA_FAKE_SPAWN="1", ELITRA_NO_INFRA_AGENT="1", ELITRA_BRIDGE_PORT=str(free_port()),
                       USERPROFILE=str(home), HOME=str(home))
        cls.proc = subprocess.Popen([sys.executable, "-u", str(cls.dir / "server.py")], cwd=cls.dir, env=cls.env,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{cls.port}/health", timeout=1)
                break
            except OSError:
                time.sleep(0.1)
        else:
            raise RuntimeError("test server did not start")

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()
        try:
            cls.proc.wait(5)
        except subprocess.TimeoutExpired:
            cls.proc.kill()
        shutil.rmtree(WORK, ignore_errors=True)

    def call(self, method, path, body=None):
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", method=method, headers=HDR,
                                     data=json.dumps(body).encode() if body is not None else None)
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read())

    def hello(self, sid, **extra):
        self.call("POST", "/api/origins/hello", dict({"session_id": sid, "cwd": self.folder, "pid": 1}, **extra))

    def channel_msgs(self, sid):
        return [m["text"] for m in self.call("GET", f"/api/origins/next?session={sid}&wait=0")["items"]]

    def watch_run(self, sid, seconds=3.5):
        """inbox_watch.py --origin sid from the start of the inbox; its stdout after `seconds`, and whether it exited by itself."""
        p = subprocess.Popen([sys.executable, "-u", "-I", str(ROOT / "inbox_watch.py"), "--origin", sid, "--no-tabs", "0"],
                             env=self.env, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        try:
            p.wait(seconds)
            exited = True
        except subprocess.TimeoutExpired:
            exited = False
            p.terminate()
            p.wait(5)
        out = p.stdout.read().decode("utf-8")
        p.stdout.close()
        return out, exited

    def test_old_hello_unknown_gets_both(self):  # (1)
        self.hello(OLD, channel=True)  # what an old elitra_link always sent
        self.call("POST", "/api/send", {"text": "msg-old", "origin": OLD})
        o = next(x for x in self.call("GET", "/api/origins")["origins"] if x["id"] == OLD)
        self.assertEqual((o["channel_mode"], o["channel"]), ("unknown", False))
        out, exited = self.watch_run(OLD)
        self.assertIn("msg-old", out)
        self.assertFalse(exited)
        self.assertEqual(self.channel_msgs(OLD), ["msg-old"])

    def test_proto2_no_channel_only_inbox(self):  # (2)
        self.hello(NOCH, proto=2, channel_active=False, channel=True)
        self.call("POST", "/api/send", {"text": "msg-no", "origin": NOCH})
        self.assertEqual(self.channel_msgs(NOCH), [])  # not queued: nothing for a channel nobody listens to
        out, exited = self.watch_run(NOCH)
        self.assertIn("msg-no", out)
        self.assertFalse(exited)

    def test_proto2_channel_only_channel(self):  # (3)
        self.hello(CH, proto=2, channel_active=True)
        self.call("POST", "/api/send", {"text": "msg-ch", "origin": CH})
        out, exited = self.watch_run(CH)
        self.assertNotIn("msg-ch", out)
        self.assertIn("#status: у сессии есть канал", out)
        self.assertTrue(exited)
        self.assertEqual(self.channel_msgs(CH), ["msg-ch"])
        o = next(x for x in self.call("GET", "/api/origins")["origins"] if x["id"] == CH)
        self.assertEqual((o["channel_mode"], o["channel"]), ("yes", True))


class LaunchFlag(unittest.TestCase):
    def test_one_flag_everywhere(self):
        sys.path.insert(0, str(ROOT))
        sys.path.insert(0, str(ROOT / "bridge"))
        import infra
        import elitra_bridge
        self.assertEqual(infra.CHANNEL_FLAG, elitra_bridge.CHANNEL_FLAG)
        cmd = infra.terminal_cmd("C:/x", "x", ["--continue", "prompt"])
        self.assertEqual(cmd[-3:], ["prompt", *infra.CHANNEL_FLAG])  # the flag is after the prompt
        panel = (ROOT / ".explorer_components" / "panel.json").read_text(encoding="utf-8")
        self.assertIn(" ".join(infra.CHANNEL_FLAG), panel)


class FakeBridge(BaseHTTPRequestHandler):
    events = []
    def do_GET(self):
        since = int(urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("since", ["0"])[0])
        time.sleep(0.1)
        evs = [e for e in FakeBridge.events if e["seq"] > since]
        body = json.dumps({"boot": "b1", "last": max([e["seq"] for e in FakeBridge.events] or [0]), "events": evs}).encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
        self.close_connection = True

    def log_message(self, *a):
        pass


class TabEvents(unittest.TestCase):
    def test_watched_tab_event_pushed_other_not(self):
        FakeBridge.events = []
        srv = ThreadingHTTPServer(("127.0.0.1", 0), FakeBridge)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        watch, got, stop = tab_events.Watch(), [], threading.Event()
        watch.add_from_text("чекни вкладку tmine1")  # as in a console message
        th = threading.Thread(target=tab_events.follow, args=(f"http://127.0.0.1:{srv.server_port}", watch,
                                                              lambda tab, line: got.append((tab, line)), stop, 0.1), daemon=True)
        th.start()
        time.sleep(0.5)  # the first poll only skips what already exists
        FakeBridge.events = [
            {"seq": 1, "type": "click", "tab": "tother", "ts": "2026-12-10T10:00:01", "el": {"tag": "a", "text": "foreign"}},
            {"seq": 2, "type": "click", "tab": "tmine1", "ts": "2026-12-10T10:00:02", "el": {"tag": "button", "text": "Buy"}},
            {"seq": 3, "type": "share", "tab": "tchild1", "from": "tmine1", "reason": "child", "ts": "2026-12-10T10:00:03", "url": "http://x"},
            {"seq": 4, "type": "click", "tab": "tchild1", "ts": "2026-12-10T10:00:04", "el": {"tag": "a", "text": "inchild"}},
        ]
        for _ in range(50):
            if len(got) >= 3:
                break
            time.sleep(0.1)
        stop.set()
        srv.shutdown()
        lines = [l for _, l in got]
        self.assertTrue(any(l.startswith("#tab tmine1 10:00:02 клик button «Buy»") for l in lines), lines)
        self.assertTrue(any("tchild1" in l and "child" in l for l in lines), lines)
        self.assertTrue(any("inchild" in l for l in lines), lines)
        self.assertFalse(any("foreign" in l for l in lines), lines)

    def test_link_pushes_with_meta(self):
        import importlib
        os.environ["ELITRA_BRIDGE_PORT"] = "1"
        link = importlib.import_module("elitra_link")
        pushed = []
        link.STATE.update(push=pushed.append, channel=True)
        link.READY.set()
        FakeBridge.events = []
        srv = ThreadingHTTPServer(("127.0.0.1", 0), FakeBridge)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        link.BRIDGE = f"http://127.0.0.1:{srv.server_port}"
        self.assertIn("Watching tmine2", link.watch_tab("tmine2", True))
        threading.Thread(target=link.tab_loop, daemon=True).start()
        time.sleep(2.5)
        FakeBridge.events = [{"seq": 1, "type": "click", "tab": "tmine2", "ts": "2026-12-10T10:00:02", "el": {"tag": "b", "text": "Go"}},
                             {"seq": 2, "type": "click", "tab": "tnot", "ts": "2026-12-10T10:00:03", "el": {"tag": "b", "text": "No"}}]
        for _ in range(100):
            if pushed:
                break
            time.sleep(0.1)
        link.STOP.set()
        srv.shutdown()
        self.assertEqual(len(pushed), 1, pushed)
        self.assertTrue(pushed[0]["text"].startswith("#tab tmine2 "))
        self.assertEqual(pushed[0]["meta"], {"via": "tab_event", "tab": "tmine2"})


if __name__ == "__main__":
    unittest.main(verbosity=2)
