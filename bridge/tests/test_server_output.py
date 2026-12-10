"""The bridge keeps answering when its output is gone (the 2026-12-10 hang).

At 20:14 Explorer Panels was reinstalled; its pump (the reader of the server's stdout pipe) went away while the server ran on.
Every print() then raised OSError, and BaseHTTPRequestHandler logs each /cmd before answering it: every /cmd ended with
«Remote end closed connection without response» while /ping (never logged) still answered.

Run from the project root:  .venv/Scripts/python.exe -I bridge/tests/test_server_output.py -v
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import os
import pathlib
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import elitra_bridge as bb  # noqa: E402


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def http(port, method, path, data=None, timeout=15):
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", method=method,
                                 headers={"X-Claude-Bridge": "1", "Content-Type": "application/json"},
                                 data=data if isinstance(data, bytes) else json.dumps(data).encode() if data is not None else None)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


class BrokenStream(io.TextIOBase):
    """A stdout whose pipe reader is gone: what Windows gives a print() then."""

    def writable(self):
        return True

    def write(self, s):
        raise OSError(22, "Invalid argument")

    def flush(self):
        raise OSError(22, "Invalid argument")

    def close(self):  # garbage collection must not flush it
        pass


class StuckStream(io.TextIOBase):
    """A stdout whose reader stopped reading: the pipe is full, every write blocks."""

    def __init__(self):
        super().__init__()
        self.release = threading.Event()

    def writable(self):
        return True

    def write(self, s):
        self.release.wait(30)
        return len(s)


class PipeLostTest(unittest.TestCase):
    """The incident itself, end to end: a real bridge process whose stdout pipe loses its reader."""

    def test_cmd_answers_after_the_stdout_reader_is_gone(self):
        with tempfile.TemporaryDirectory() as tmp:
            port = free_port()
            env = dict(os.environ, ELITRA_BRIDGE_PORT=str(port), ELITRA_LOG_DIR=tmp)
            p = subprocess.Popen([sys.executable, "-I", "-u", str(HERE.parent / "elitra_bridge.py"), "serve"],
                                 stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=env)
            try:
                self.assertIn(b"browser bridge", p.stdout.readline())
                self.assertEqual(http(port, "POST", "/cmd", {"op": "tabs"})[0], 200)
                p.stdout.close()  # the Explorer Panels pump died
                time.sleep(0.3)
                self.assertEqual(http(port, "GET", "/ping")[0], 200)
                for _ in range(3):  # before the fix: RemoteDisconnected («Remote end closed connection without response»)
                    code, res = http(port, "POST", "/cmd", {"op": "tabs"})
                    self.assertEqual(code, 200, res)
                    self.assertTrue(res["ok"])
                code, res = http(port, "POST", "/cmd", {"op": "text"})  # no shared tab: a normal 409, not a dropped connection
                self.assertEqual(code, 409, res)
                # a late result with page text cut mid-emoji (a lone surrogate) is logged, not fatal
                self.assertEqual(http(port, "POST", "/result", b'{"id": "x-1", "ok": true, "data": "a\\ud83e b"}')[0], 200)
                log = pathlib.Path(tmp, "elitra-server.log")
                for _ in range(50):
                    if log.exists() and "late result ignored" in log.read_text(encoding="utf-8"):
                        break
                    time.sleep(0.1)
                text = log.read_text(encoding="utf-8")
                self.assertIn("stdout failed", text)  # the output goes on in data/logs/elitra-server.log
                self.assertIn('"POST /cmd HTTP/1.1" 200', text)
                self.assertIn("late result ignored", text)
                self.assertIn("\\ud83e", text)
            finally:
                p.kill()
                p.wait(10)


class InProcessTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        bb.LOG_DIR = pathlib.Path(cls.tmp.name)
        bb.EVENT_LOG = bb.LOG_DIR / "bridge-events.jsonl"
        bb.SERVER_LOG = bb.LOG_DIR / "elitra-server.log"
        bb.USER_EVENTS = bb.LOG_DIR / "user_events.json"
        cls.port = free_port()
        cls.srv = bb.make_server(cls.port)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()
        bb.log_flush()
        cls.tmp.cleanup()

    def setUp(self):
        self.stdout = sys.stdout

    def tearDown(self):
        bb.log_flush()
        sys.stdout = self.stdout

    def test_log_never_raises_on_a_broken_stdout(self):
        sys.stdout = BrokenStream()  # not hardened: log() alone must cope
        bb.log("plain line", "\ud83e lone surrogate")
        self.assertEqual(http(self.port, "POST", "/cmd", {"op": "tabs"})[0], 200)
        bb.log_flush()
        self.assertIn("plain line", bb.SERVER_LOG.read_text(encoding="utf-8"))

    def test_safe_stream_print_never_raises(self):
        s = bb.SafeStream(BrokenStream(), "stdout")
        print("one", "\ud83e", file=s, flush=True)  # would raise OSError / UnicodeEncodeError on the raw stream
        self.assertTrue(s.dead)
        print("two", file=s, flush=True)
        text = bb.SERVER_LOG.read_text(encoding="utf-8")
        self.assertIn("stdout failed", text)
        self.assertIn("two", text)
        ok = io.StringIO()
        s2 = bb.SafeStream(ok, "stdout")
        print("fine", file=s2, flush=True)
        self.assertFalse(s2.dead)
        self.assertEqual(ok.getvalue(), "fine\n")

    def test_a_stuck_stdout_does_not_block_commands(self):
        stuck = StuckStream()
        sys.stdout = stuck
        try:
            t0 = time.time()
            for i in range(50):
                bb.log("line", i)
            with bb.cv:
                bb.log("under cv")  # never blocks, also while every command waits for cv
            self.assertLess(time.time() - t0, 1)
            self.assertEqual(http(self.port, "POST", "/cmd", {"op": "tabs"}, timeout=5)[0], 200)
            self.assertEqual(http(self.port, "POST", "/result", {"id": "nope", "ok": True}, timeout=5)[0], 200)
        finally:
            stuck.release.set()

    def test_handler_exception_answers_500(self):
        real = bb.run_command

        def boom(body):
            raise RuntimeError("boom")
        bb.run_command = boom
        try:
            code, res = http(self.port, "POST", "/cmd", {"op": "tabs"})
        finally:
            bb.run_command = real
        self.assertEqual(code, 500)
        self.assertFalse(res["ok"])
        self.assertIn("RuntimeError: boom", res["error"])
        self.assertEqual(http(self.port, "POST", "/cmd", {"op": "tabs"})[0], 200)  # the next request is fine


class ClientMessageTest(unittest.TestCase):
    """/ping answers but /cmd drops the connection: the CLI / MCP must not say «bridge not running»."""

    def test_broken_bridge_is_reported_as_broken(self):
        class Half(BaseHTTPRequestHandler):
            def do_GET(self):
                body = b'{"ok": true, "boot": "x", "version": "t"}'
                self.send_response(200)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_POST(self):
                self.rfile.read(int(self.headers.get("Content-Length") or 0))
                self.close_connection = True  # what the hung bridge did: no answer at all

            def log_message(self, *a):
                pass

        port = free_port()
        srv = ThreadingHTTPServer(("127.0.0.1", port), Half)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        old = bb.PORT
        bb.PORT = port
        try:
            res = bb.send({"op": "tabs"})
        finally:
            bb.PORT = old
            srv.shutdown()
            srv.server_close()
        self.assertFalse(res["ok"])
        self.assertTrue(res.get("broken"), res)
        self.assertFalse(res.get("down"))  # the MCP would otherwise try `start`, which sees /ping and does nothing
        self.assertIn("answers /ping", res["error"])
        self.assertIn("restart", res["error"])

    def test_down_bridge_is_reported_as_down(self):
        old = bb.PORT
        bb.PORT = free_port()
        try:
            res = bb.send({"op": "tabs"})
        finally:
            bb.PORT = old
        self.assertTrue(res.get("down"), res)
        self.assertIn("not running", res["error"])


if __name__ == "__main__":
    unittest.main()
