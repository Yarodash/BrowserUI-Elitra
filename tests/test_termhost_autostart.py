"""termhost/autostart.py: server.py and `elitra_bridge.py start` make sure the terminal session host runs.
Run: .venv\\Scripts\\python.exe -I tests/test_termhost_autostart.py   (needs `npm install` in termhost/ once)

Free ports only (the live 8790/8766/8791 are not touched); the host runs the fake claude of termhost/test, its sessions file and
log go to a temp folder. Cases: ELITRA_NO_TERMHOST and a server on a test port skip it; a port held by another program is an
error, not a second host; a start answers /health, the next call finds it running (same pid) and the host outlives the process
that started it; a copy of server.py calls ensure() in a thread at boot."""
import http.server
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
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
AUTOSTART = ROOT / "termhost" / "autostart.py"
FAKE = ROOT / "termhost" / "test" / "fixtures" / "fake_claude.mjs"
WORK = tempfile.mkdtemp(prefix="elitra-termhost-autostart-")


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def run_autostart(**env):
    base = {k: v for k, v in os.environ.items() if not k.startswith("ELITRA_")}
    out = subprocess.run([sys.executable, "-I", str(AUTOSTART)], env={**base, **env}, capture_output=True, text=True,
                         encoding="utf-8", timeout=30)
    return json.loads(out.stdout.strip().splitlines()[-1])


def health(port):
    with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=2) as r:
        return json.loads(r.read())


def pid_alive(pid):
    out = subprocess.run(["tasklist", "/FI", f"PID eq {pid}", "/NH"], capture_output=True, text=True).stdout
    return str(pid) in out


@unittest.skipUnless((ROOT / "termhost" / "node_modules" / "node-pty").exists(), "run `npm install` in termhost/ first")
class Autostart(unittest.TestCase):
    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(WORK, ignore_errors=True)

    def host_env(self, port):
        return {"ELITRA_TERMHOST_PORT": str(port), "ELITRA_TERMHOST_STATE": str(Path(WORK) / f"sessions-{port}.json"),
                "ELITRA_TERMHOST_LOG": str(Path(WORK) / f"termhost-{port}.log"), "ELITRA_PORT": "9",
                "ELITRA_TERMHOST_COMMAND": json.dumps([shutil.which("node"), str(FAKE)])}

    def shutdown(self, port, pid):
        req = urllib.request.Request(f"http://127.0.0.1:{port}/api/shutdown", data=b"{}", method="POST",
                                     headers={"X-Claude-Page-Script": "test", "Content-Type": "application/json"})
        urllib.request.urlopen(req, timeout=5).read()
        for _ in range(50):
            if not pid_alive(pid):
                return
            time.sleep(0.1)
        self.fail(f"host {pid} still runs after /api/shutdown")

    def test_skips(self):
        self.assertEqual(run_autostart(ELITRA_NO_TERMHOST="1"), {"skipped": "ELITRA_NO_TERMHOST"})
        r = run_autostart(ELITRA_PORT=str(free_port()))  # a test server: no host unless ELITRA_TERMHOST_PORT says so
        self.assertIn("test port", r.get("skipped", ""))

    def test_port_of_another_program(self):
        class Other(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                body = b'{"app": "something else"}'
                self.send_response(200)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *a):
                pass

        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Other)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            r = run_autostart(**self.host_env(srv.server_address[1]))
            self.assertIs(r.get("ok"), False)
            self.assertIn("another program", r["error"])
        finally:
            srv.shutdown()
            srv.server_close()

    def test_start_then_running(self):
        port = free_port()
        r = run_autostart(**self.host_env(port))
        self.assertTrue(r.get("started"), r)
        pid = r["pid"]
        try:
            h = health(port)  # the autostart process has ended; the host it started has not
            self.assertEqual((h["app"], h["pid"], h["port"]), ("elitra-termhost", pid, port))
            r2 = run_autostart(**self.host_env(port))
            self.assertEqual(r2, {"running": True, "pid": pid, "port": port})
            self.assertIn("elitra termhost", Path(r["log"]).read_text(encoding="utf-8"))
        finally:
            self.shutdown(port, pid)

    def test_server_py_calls_it(self):
        srv = Path(WORK) / "srv"
        (srv / "termhost").mkdir(parents=True)
        for f in ("server.py", "pdf_viewer.py"):
            shutil.copy(ROOT / f, srv / f)
        mark = Path(WORK) / "ensure-called.txt"
        (srv / "termhost" / "autostart.py").write_text(  # a stand-in that only records the call
            f"def ensure():\n    open({str(mark)!r}, 'w').write('called')\n    return {{'stub': True}}\n", encoding="utf-8")
        home = Path(WORK) / "home"
        (home / ".claude" / "projects").mkdir(parents=True, exist_ok=True)
        port = free_port()
        env = dict(os.environ, ELITRA_PORT=str(port), ELITRA_NO_BRIDGE="1", ELITRA_NO_WATCH="1",
                   ELITRA_BRIDGE_PORT=str(free_port()), USERPROFILE=str(home), HOME=str(home))
        proc = subprocess.Popen([sys.executable, "-u", str(srv / "server.py")], cwd=srv, env=env,
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8")
        try:
            for _ in range(100):
                if mark.exists():
                    break
                time.sleep(0.1)
            self.assertEqual(mark.read_text(), "called")
        finally:
            proc.terminate()
            out = proc.communicate(timeout=10)[0]
        self.assertIn('termhost: {"stub": true}', out)


if __name__ == "__main__":
    unittest.main(verbosity=2)
