"""Tests of the managed infra agent (infra_agent.py + the server hooks + /admin). Run: .venv\\Scripts\\python.exe -I tests/test_infra_agent.py

Starts a COPY of server.py / infra.py / infra_agent.py in a temp dir (own data, free port, no bridge) with a fake claude
(ELITRA_FAKE_CLAUDE): a tiny script that speaks stream-json like `claude -p --input-format stream-json`. The live server
(8790/8766) is never touched.
"""
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import infra_agent  # noqa: E402

HDR = {"X-Claude-Page-Script": "1", "Content-Type": "application/json"}
WORK = tempfile.mkdtemp(prefix="elitra-agent-test-")
FAKE = r'''
import json, sys, uuid, os
args = sys.argv[1:]
with open(os.path.join(os.path.dirname(__file__), "argv.log"), "a", encoding="utf-8") as f:
    f.write(json.dumps({"pid": os.getpid(), "args": args}) + "\n")
sid = args[args.index("--resume") + 1] if "--resume" in args else str(uuid.uuid4())
def out(o):
    o["session_id"] = sid
    print(json.dumps(o, ensure_ascii=False), flush=True)
out({"type": "system", "subtype": "hook_started"})
out({"type": "system", "subtype": "init", "model": args[args.index("--model") + 1]})
for line in sys.stdin:
    d = json.loads(line)
    text = d["message"]["content"]
    out({"type": "assistant", "message": {"role": "assistant", "content": [{"type": "text", "text": "echo: " + text}, {"type": "tool_use", "name": "Bash", "input": {"command": "ls"}}]}})
    out({"type": "user", "message": {"role": "user", "content": [{"type": "tool_result", "content": "file.txt"}]}})
    out({"type": "result", "subtype": "success", "is_error": False, "result": "done " + text})
'''


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def pid_alive(pid):
    r = subprocess.run(["tasklist", "/FI", f"PID eq {pid}", "/NH"], capture_output=True, text=True)
    return str(pid) in r.stdout


class Normalize(unittest.TestCase):
    def test_normalize(self):
        n = infra_agent.normalize
        self.assertEqual(n({"type": "system", "subtype": "hook_started"}), [])
        self.assertEqual(n({"type": "system", "subtype": "init", "session_id": "s1", "model": "m"})[0][0], "system")
        a = n({"type": "assistant", "message": {"content": [{"type": "text", "text": "hi"}, {"type": "tool_use", "name": "Read", "input": {"a": 1}},
                                                           {"type": "thinking", "thinking": "x"}]}})
        self.assertEqual([r for r, _ in a], ["assistant", "tool"])
        self.assertEqual(n({"type": "user", "message": {"content": [{"type": "tool_result", "content": [{"type": "text", "text": "out"}]}]}}), [("tool", "→ out")])
        self.assertEqual(n({"type": "result", "result": "ok"}), [("result", "ok")])
        self.assertEqual(n({"type": "rate_limit_event"}), [])


class Agent(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = Path(WORK) / "srv"
        (cls.dir / "infra").mkdir(parents=True)
        for f in ("server.py", "infra.py", "infra_agent.py", "pdf_viewer.py"):
            shutil.copy(ROOT / f, cls.dir / f)
        shutil.copy(ROOT / "infra" / "BASE_PROMPT.md", cls.dir / "infra" / "BASE_PROMPT.md")
        (cls.dir / "web").mkdir()
        shutil.copy(ROOT / "web" / "admin.html", cls.dir / "web" / "admin.html")
        (cls.dir / "fake_claude.py").write_text(FAKE, encoding="utf-8")
        home = Path(WORK) / "home"
        (home / ".claude" / "projects").mkdir(parents=True)
        cls.port = free_port()
        env = dict(os.environ, ELITRA_PORT=str(cls.port), ELITRA_NO_BRIDGE="1", ELITRA_NO_WATCH="1", ELITRA_FAKE_LLM="1",
                   ELITRA_FAKE_SPAWN="1", ELITRA_FAKE_CLAUDE=str(cls.dir / "fake_claude.py"), ELITRA_INFRA_IDLE_S="1",
                   ELITRA_INFRA_TICK_S="1", USERPROFILE=str(home), HOME=str(home))
        env.pop("ELITRA_NO_INFRA_AGENT", None)
        cls.proc = subprocess.Popen([sys.executable, "-u", str(cls.dir / "server.py")], cwd=cls.dir, env=env,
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
        cls.proc.terminate()  # this instance only, by its own handle (the fake agent dies with it)
        try:
            cls.proc.wait(5)
        except subprocess.TimeoutExpired:
            cls.proc.kill()
        shutil.rmtree(WORK, ignore_errors=True)

    def call(self, method, path, body=None, headers=HDR):
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", method=method, headers=headers,
                                     data=json.dumps(body).encode() if body is not None else None)
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                raw = r.read()
                return r.status, json.loads(raw) if r.headers.get_content_type() == "application/json" else raw.decode()
        except urllib.error.HTTPError as e:
            raw = e.read()
            try:
                return e.code, json.loads(raw or b"{}")
            except ValueError:
                return e.code, raw.decode()

    def status(self):
        return self.call("GET", "/api/infra/agent")[1]

    def wait(self, cond, what, t=15):
        end = time.time() + t
        while time.time() < end:
            v = cond()
            if v:
                return v
            time.sleep(0.15)
        self.fail("timeout: " + what)

    def texts(self, role=None):
        items = self.call("GET", "/api/infra/agent/transcript?tail=500")[1]["items"]
        return [i["text"] for i in items if role in (None, i["role"])]

    def argv(self):
        return [json.loads(x) for x in (self.dir / "argv.log").read_text(encoding="utf-8").splitlines()]

    def ensure_running(self):
        if not self.status()["alive"]:
            self.call("POST", "/api/infra/agent/start", {"mode": "continue"})
        return self.wait(lambda: (lambda s: s if s["alive"] and s["session_id"] else None)(self.status()), "agent alive with session")

    def test_01_autostart_args_and_init(self):
        s = self.wait(lambda: (lambda s: s if s["alive"] and s["session_id"] else None)(self.status()), "autostart + init")
        self.assertEqual((s["model"], s["permission_mode"], s["mode"]), ("opus", "auto", "continue"))
        a = self.argv()[0]["args"]
        for flag in ("-p", "--input-format", "stream-json", "--output-format", "--verbose", "--permission-mode", "auto", "--model", "opus",
                     "--append-system-prompt-file", "-n", "Elitra infra"):
            self.assertIn(flag, a)
        self.assertIn("--continue", a)  # no stored session yet
        self.assertTrue(any(t.startswith("init:") for t in self.texts("system")))

    def test_02_send_transcript_and_since(self):
        s = self.ensure_running()
        self.assertEqual(self.call("POST", "/api/infra/agent/send", {"text": "привет"})[0], 200)
        self.wait(lambda: "echo: привет" in self.texts("assistant"), "assistant echo")
        self.assertIn("привет", self.texts("user"))
        self.assertTrue(any(t.startswith("Bash ") for t in self.texts("tool")))
        self.assertIn("done привет", self.texts("result"))
        r = self.call("GET", "/api/infra/agent/transcript?since=0")[1]
        self.assertEqual(self.call("GET", f"/api/infra/agent/transcript?since={r['next']}")[1]["items"], [])
        self.assertEqual(self.call("POST", "/api/infra/agent/send", {"text": " "})[0], 400)
        self.assertGreater(s["last_output_ts"], 0)
        lines = [json.loads(x) for x in (self.dir / "data" / "infra" / "transcript.jsonl").read_text(encoding="utf-8").splitlines()]
        self.assertTrue(all({"ts", "role", "text"} <= set(x) for x in lines))

    def test_03_default_origin_and_inbox_delivery(self):
        s = self.ensure_running()
        origins = self.call("GET", "/api/origins")[1]["origins"]
        d = [o for o in origins if o["default"]]
        self.assertEqual((d[0]["id"], d[0]["title"], d[0]["live"]), (s["session_id"], "Инфра-агент", True))
        self.assertEqual(self.call("POST", "/api/send", {"text": "из консоли"})[0], 200)  # default project inbox
        self.wait(lambda: "echo: из консоли" in self.texts("assistant"), "inbox delivered to stdin")
        c = self.call("GET", "/api/console?after=-1")[1]
        self.assertTrue(c["listening"])

    def test_04_infra_request_route_cron_go_to_agent(self):
        self.ensure_running()
        r = self.call("POST", "/api/infra/request", {"from_folder": "X:\\proj", "task": "починить мост"})[1]
        self.wait(lambda: any(t.startswith(f"echo: [запрос из X:\\proj #{r['id']}]") for t in self.texts("assistant")), "request on stdin")
        r = self.call("POST", "/api/route", {"prompt": "FAKE:fail маршрут тест"})[1]
        self.assertEqual(r["decision"]["action"], "infra")
        self.assertIn("delivered_to", r)
        self.wait(lambda: any("маршрут тест" in t for t in self.texts("assistant")), "route on stdin")
        job = self.call("POST", "/api/cron/add", {"text": "каждый день проверь"})[1]["job"]
        self.call("POST", "/api/cron/run", {"id": job["id"]})
        self.wait(lambda: any("[cron «fake job»]" in t for t in self.texts("assistant")), "cron on stdin")

    def test_05_origin_and_header_protection(self):
        body = {"model": "opus"}
        self.assertEqual(self.call("POST", "/api/infra/settings", body, {"Content-Type": "application/json"})[0], 403)
        self.assertEqual(self.call("POST", "/api/infra/settings", body, dict(HDR, Origin="http://evil.example"))[0], 403)
        self.assertEqual(self.call("POST", "/api/infra/agent/stop", {}, dict(HDR, Origin="https://github.com"))[0], 403)
        self.assertEqual(self.call("POST", "/api/infra/settings", body, dict(HDR, Origin=f"http://127.0.0.1:{self.port}"))[0], 200)
        self.assertEqual(self.call("POST", "/api/infra/settings", body)[0], 200)  # no Origin: non-browser client
        self.assertTrue(self.status()["alive"])

    def test_06_settings(self):
        c, r = self.call("GET", "/api/infra/settings")
        self.assertEqual(r["settings"], {"model": "opus", "permission_mode": "auto", "autostart": True, "review_every_min": 30})
        self.assertEqual(self.call("POST", "/api/infra/settings", {"permission_mode": "yolo"})[0], 400)
        self.assertEqual(self.call("POST", "/api/infra/settings", {"model": "bad model!"})[0], 400)
        self.assertEqual(self.call("POST", "/api/infra/settings", {"review_every_min": -1})[0], 400)
        c, r = self.call("POST", "/api/infra/settings", {"model": "haiku", "permission_mode": "acceptEdits", "autostart": True, "review_every_min": 30})
        self.assertEqual((c, r["settings"]["model"]), (200, "haiku"))
        saved = json.loads((self.dir / "data" / "infra" / "settings.json").read_text(encoding="utf-8"))
        self.assertEqual(saved["permission_mode"], "acceptEdits")

    def test_07_restart_kills_only_stored_pid_and_resumes(self):
        s = self.ensure_running()
        old_pid, sid = s["pid"], s["session_id"]
        t0 = time.time()
        c, r = self.call("POST", "/api/infra/agent/restart", {"mode": "continue"})
        self.assertEqual((c, r["restarting"]), (200, True))
        self.assertLess(time.time() - t0, 1.5)  # replied first
        self.assertTrue(pid_alive(old_pid))      # still alive right after the reply
        n = self.wait(lambda: (lambda s2: s2 if s2["alive"] and s2["pid"] != old_pid else None)(self.status()), "new pid", 20)
        self.assertFalse(pid_alive(old_pid))
        self.assertEqual(n["session_id"], sid)   # --resume <stored session>
        self.assertEqual((n["model"], n["permission_mode"]), ("haiku", "acceptEdits"))  # new settings applied at restart
        last = self.argv()[-1]["args"]
        self.assertEqual(last[last.index("--resume") + 1], sid)
        self.assertEqual(n["restarts"], s["restarts"] + 1)

    def test_08_fresh_stop_start_send_refused(self):
        s = self.ensure_running()
        self.call("POST", "/api/infra/agent/restart", {"mode": "fresh"})
        n = self.wait(lambda: (lambda s2: s2 if s2["alive"] and s2["pid"] != s["pid"] and s2["session_id"] != s["session_id"] else None)(self.status()),
                      "fresh session", 20)
        last = self.argv()[-1]["args"]
        self.assertNotIn("--resume", last)
        self.assertNotIn("--continue", last)
        self.assertEqual(self.call("POST", "/api/infra/agent/restart", {"mode": "weird"})[0], 400)
        self.assertEqual(self.call("POST", "/api/infra/agent/stop", {})[0], 200)
        self.assertFalse(self.status()["alive"])
        self.assertFalse(pid_alive(n["pid"]))
        self.assertEqual(self.call("POST", "/api/infra/agent/send", {"text": "x"})[0], 409)
        # stopped agent: the default origin falls back to the old behaviour (no stdin), inbox still stores the message
        self.assertEqual(self.call("POST", "/api/send", {"text": "в никуда"})[0], 200)
        c, r = self.call("POST", "/api/infra/agent/start", {"mode": "continue"})
        self.assertEqual(c, 200, r)
        self.wait(lambda: self.status()["alive"], "started again")
        self.call("POST", "/api/infra/agent/send", {"text": "after start"})
        self.wait(lambda: "echo: after start" in self.texts("assistant"), "works after start")

    def test_09_prompt_history_revert(self):
        c, r = self.call("GET", "/api/infra/prompt")
        orig = r["text"]
        self.assertIn("инфра-агент", orig.lower())
        c, r = self.call("POST", "/api/infra/prompt", {"text": orig + "\nТЕСТ-ПРАВИЛО\n"})
        self.assertEqual((c, r["changed"]), (200, True))
        self.assertIn("ТЕСТ-ПРАВИЛО", (self.dir / "infra" / "BASE_PROMPT.md").read_text(encoding="utf-8"))
        h = self.call("GET", "/api/infra/prompt/history")[1]["history"]
        self.assertEqual(len(h), 1)
        self.assertEqual(self.call("GET", "/api/infra/prompt/history?file=" + h[0]["file"])[1]["text"], orig.replace("\r\n", "\n"))
        self.assertEqual(self.call("POST", "/api/infra/prompt", {"text": ""})[0], 400)
        self.assertEqual(self.call("POST", "/api/infra/prompt/revert", {"file": "../../server.py"})[0], 404)
        c, r = self.call("POST", "/api/infra/prompt/revert", {"file": h[0]["file"]})
        self.assertEqual(c, 200, r)
        self.assertNotIn("ТЕСТ-ПРАВИЛО", self.call("GET", "/api/infra/prompt")[1]["text"])
        self.assertEqual(len(self.call("GET", "/api/infra/prompt/history")[1]["history"]), 2)  # the reverted-away text is archived too

    def test_10_review_tick_when_idle(self):
        self.ensure_running()
        self.call("POST", "/api/infra/settings", {"review_every_min": 0.02})
        self.wait(lambda: any(t.startswith("[тик] плановая проверка") for t in self.texts("user")), "tick sent", 20)
        self.call("POST", "/api/infra/settings", {"review_every_min": 30})

    def test_11_admin_page(self):
        c, html = self.call("GET", "/admin")
        self.assertEqual(c, 200)
        for label in ("Перезапустить (с историей)", "Новая сессия", "Остановить", "Запустить", "Сохранить настройки", "Откатить", "Отправить"):
            self.assertIn(label, html)
        self.assertIn("X-Claude-Page-Script", html)


if __name__ == "__main__":
    unittest.main(verbosity=2)
