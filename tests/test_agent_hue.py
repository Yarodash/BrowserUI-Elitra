"""One colour per Claude session everywhere, and the turn state of the agent cursor. Run: .venv\\Scripts\\python.exe -I tests/test_agent_hue.py

- server.agent_hue / pick_hue (Python) give exactly the userscript's acHue / acPickHue (JS, run by node) for many ids;
- a COPY of server.py (own data/home, free port, no bridge; the live 8790/8766 are not touched): hello answers the
  session's hue, /api/origins and /api/tabs carry it (tabs also as `color`), live sessions are ≥ 40° apart, a session
  keeps its hue across hellos;
- elitra_link.agent_info carries the hue the hello returned (the MCP's `agent` field → the cursor);
- the userscript's acAgentHue takes that hue as is (so the cursor and the console tab match); the console's fallback
  (ui/App.jsx agentHue, for an older server) hashes like the userscript;
- bridge feed: POST /event answers {fwd, to, on} from the followers' polls (sid, tabs) and «События в консоль»;
- bridge turn state (GET /agents): busy / done / interrupted / stale from a transcript tail, the latest request as
  `task`, a background agent's newer transcript keeps a done session busy.
"""
import ast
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
HDR = {"X-Claude-Page-Script": "1", "Content-Type": "application/json"}
WORK = tempfile.mkdtemp(prefix="elitra-hue-")
IDS = ["0c39462d-3162-4b31-932c-2fe0014d940b", "7f046415-1111-4222-8333-944455556666", "fe569403-7e52-470a-a2c5-08c7be6902d6",
       "aaaaaaaa-0000-0000-0000-000000000001", "aaaaaaaa-0000-0000-0000-000000000002", "aaaaaaaa-0000-0000-0000-000000000003"] + \
      [f"{i:08x}-1234-5678-9abc-def012345678" for i in range(0, 4000, 97)] + ["é-ü-ж-😀"]


def server_funcs():
    """agent_hue and pick_hue cut out of server.py (importing it would start nothing, but needs its environment)."""
    src = (ROOT / "server.py").read_text(encoding="utf-8")
    ns = {}
    for node in ast.parse(src).body:
        if isinstance(node, ast.FunctionDef) and node.name in ("agent_hue", "pick_hue"):
            exec(compile(ast.Module([node], []), "server.py", "exec"), ns)  # noqa: S102
    return ns["agent_hue"], ns["pick_hue"]


def js_hues(ids):
    us = (ROOT / "extension" / "src" / "cursor.js").read_text(encoding="utf-8").replace("export ", "")
    a, b = us.index("// agent-cursor:pure:begin"), us.index("// agent-cursor:pure:end")
    app = (ROOT / "ui" / "App.jsx").read_text(encoding="utf-8")
    i = app.index("function agentHue(id) {")
    ui_fn = app[i:app.index("\n}\n", i) + 3].replace("function agentHue", "function uiAgentHue")
    code = us[a:b] + ui_fn + """
const ids = JSON.parse(process.argv[2]); const used = [];
const out = { hue: ids.map(acHue), pick: ids.map((id) => { const h = acPickHue(id, used); used.push(h); return h; }),
  ui: ids.map(uiAgentHue), agent: [acAgentHue({ id: 'x', hue: 123 }, [120]), acAgentHue({ id: ids[0] }, [])] };
console.log(JSON.stringify(out));"""
    f = Path(WORK) / "hue.js"
    f.write_text(code, encoding="utf-8")
    r = subprocess.run(["node", str(f), json.dumps(ids)], capture_output=True, text=True, encoding="utf-8", check=False)
    if r.returncode:
        raise AssertionError(r.stderr[-2000:])
    return json.loads(r.stdout)


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def gap(a, b):
    return min(abs(a - b), 360 - abs(a - b))


class Hues(unittest.TestCase):
    def test_1_python_equals_js(self):
        agent_hue, pick_hue = server_funcs()
        js = js_hues(IDS)
        self.assertEqual([agent_hue(i) for i in IDS], js["hue"])
        self.assertEqual(js["ui"], js["hue"], "the console tab's fallback colour (ui/App.jsx agentHue) = the cursor's")
        used = []
        py = []
        for i in IDS:
            h = pick_hue(i, used)
            used.append(h)
            py.append(h)
        self.assertEqual(py, js["pick"])
        self.assertEqual(js["agent"], [123, agent_hue(IDS[0])])  # the server's hue is taken as is
        self.assertEqual(agent_hue(""), 214)

    def test_2_link_agent_info_carries_the_hue(self):
        sys.path.insert(0, str(ROOT / "mcp"))
        import elitra_link as L
        L.AGENT.update(id="x", cwd=str(ROOT))
        L.STATE.update(session=IDS[0], hue=77)
        self.assertEqual(L.agent_info(), {"id": IDS[0], "name": ROOT.name, "hue": 77})
        L.STATE.update(hue=None)
        self.assertNotIn("hue", L.agent_info())


class ServerHues(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = Path(WORK) / "srv"
        cls.dir.mkdir()
        for f in ("server.py", "pdf_viewer.py"):
            shutil.copy(ROOT / f, cls.dir / f)
        home = Path(WORK) / "home"
        (home / ".claude" / "projects").mkdir(parents=True)
        cls.folder = str(Path(WORK) / "proj")
        os.makedirs(cls.folder)
        cls.port = free_port()
        env = dict(os.environ, ELITRA_PORT=str(cls.port), ELITRA_NO_BRIDGE="1", ELITRA_NO_WATCH="1",
                   ELITRA_BRIDGE_PORT=str(free_port()), USERPROFILE=str(home), HOME=str(home))
        cls.proc = subprocess.Popen([sys.executable, "-u", str(cls.dir / "server.py")], cwd=cls.dir, env=env,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{cls.port}/health", timeout=1)
                return
            except OSError:
                time.sleep(0.1)
        raise RuntimeError("test server did not start")

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()
        try:
            cls.proc.wait(5)
        except subprocess.TimeoutExpired:
            cls.proc.kill()

    def call(self, method, path, body=None):
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", method=method, headers=HDR,
                                     data=json.dumps(body).encode() if body is not None else None)
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read())

    def test_hello_origins_tabs(self):
        agent_hue, _ = server_funcs()
        # two ids whose own hashes are close: the second one is turned away from the first
        ids = sorted(IDS[3:], key=agent_hue)
        pair = next((a, b) for a, b in zip(ids, ids[1:]) if gap(agent_hue(a), agent_hue(b)) < 40)
        hues = {}
        for sid in pair + (IDS[0],):
            r = self.call("POST", "/api/origins/hello", {"session_id": sid, "cwd": self.folder, "pid": 1})
            self.assertTrue(r["ok"])
            hues[sid] = r["hue"]
        self.assertEqual(hues[pair[0]], agent_hue(pair[0]))
        self.assertNotEqual(hues[pair[1]], agent_hue(pair[1]))
        vals = list(hues.values())
        for i in range(len(vals)):
            for j in range(i + 1, len(vals)):
                self.assertGreaterEqual(gap(vals[i], vals[j]), 40, vals)
        again = self.call("POST", "/api/origins/hello", {"session_id": pair[1], "cwd": self.folder, "pid": 1})["hue"]
        self.assertEqual(again, hues[pair[1]], "kept across heartbeats")
        rows = {o["id"]: o for o in self.call("GET", "/api/origins")["origins"]}
        for sid, h in hues.items():
            self.assertEqual(rows[sid]["hue"], h)
            self.assertIn("task", rows[sid])
        tabs = {t["id"]: t for t in self.call("GET", "/api/tabs")["tabs"] if t["kind"] == "origin"}
        for sid, h in hues.items():
            self.assertEqual(tabs[sid]["hue"], h)
            self.assertEqual(tabs[sid]["color"], f"hsl({h} 92% 58%)")


class Turn(unittest.TestCase):
    def setUp(self):
        sys.path.insert(0, str(ROOT / "bridge"))
        import elitra_bridge as bb
        self.bb = bb
        self.home = Path(WORK) / "turnhome"
        self.proj = self.home / ".claude" / "projects" / "D--x"
        self.proj.mkdir(parents=True, exist_ok=True)
        self.old_home = os.environ.get("USERPROFILE"), os.environ.get("HOME")
        os.environ["USERPROFILE"] = os.environ["HOME"] = str(self.home)
        bb._turn_paths.clear()
        bb._turn_cache.clear()

    def tearDown(self):
        for k, v in zip(("USERPROFILE", "HOME"), self.old_home):
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v

    @staticmethod
    def line(kind, content, stop=None, ts="2026-12-10T10:00:00.000Z", **kw):
        msg = {"role": kind, "content": content}
        if kind == "assistant":
            msg["stop_reason"] = stop
        return json.dumps({"type": kind, "timestamp": ts, "message": msg, **kw})

    def write(self, sid, lines):
        p = self.proj / f"{sid}.jsonl"
        p.write_text("\n".join(lines) + "\n", encoding="utf-8")
        return p

    def test_states_and_task(self):
        bb, L = self.bb, self.line
        sid = IDS[3]
        prompt = L("user", "<system-reminder>ignore me</system-reminder>Заполни форму на сайте вакансии")
        self.write(sid, [prompt, L("assistant", [{"type": "tool_use"}], "tool_use")])
        st = bb.turn_state(sid)
        self.assertEqual(st["turn"], "busy")
        self.assertEqual(st["task"], "Заполни форму на сайте вакансии")
        self.write(sid, [prompt, L("assistant", [{"type": "tool_use"}], "tool_use"), L("user", [{"type": "tool_result", "content": "ok"}])])
        self.assertEqual(bb.turn_state(sid)["turn"], "busy")
        self.write(sid, [prompt, L("assistant", [{"type": "text", "text": "Готово"}], "end_turn", ts="2026-12-10T10:00:05.500Z"),
                         json.dumps({"type": "system", "subtype": "x"}), L("user", "meta", isMeta=True)])
        st = bb.turn_state(sid)
        self.assertEqual(st["turn"], "done")
        self.assertAlmostEqual(st["at"], 1796896805.5, places=1)
        self.write(sid, [prompt, L("assistant", [{"type": "tool_use"}], "tool_use"), L("user", [{"type": "text", "text": "[Request interrupted by user]"}])])
        self.assertEqual(bb.turn_state(sid)["turn"], "done")
        self.assertEqual(bb.turn_state(sid)["task"], "Заполни форму на сайте вакансии")
        self.assertEqual(bb.turn_state("../etc")["turn"], "unknown")
        self.assertEqual(bb.turn_state(IDS[4])["turn"], "unknown")  # no transcript

    def test_stale_and_background_agent(self):
        bb, L = self.bb, self.line
        sid = IDS[5]
        p = self.write(sid, [L("user", "go"), L("assistant", [{"type": "tool_use"}], "tool_use")])
        os.utime(p, (time.time() - 2000, time.time() - 2000))
        self.assertEqual(bb.turn_state(sid)["turn"], "unknown", "busy but untouched for long: the session died")
        p = self.write(sid, [L("user", "go"), L("assistant", [{"type": "text", "text": "ok"}], "end_turn")])
        self.assertEqual(bb.turn_state(sid)["turn"], "done")
        sub = p.with_suffix("") / "subagents"
        sub.mkdir(parents=True, exist_ok=True)
        (sub / "agent-1.jsonl").write_text("{}\n", encoding="utf-8")
        self.assertEqual(bb.turn_state(sid)["turn"], "busy", "a background agent writes after the main turn ended")


class Feed(unittest.TestCase):
    """POST /event answers which events go to which sessions (the cursor flies them into those sessions' cursors)."""

    def setUp(self):
        sys.path.insert(0, str(ROOT / "bridge"))
        import elitra_bridge as bb
        self.bb = bb
        bb.FOLLOWERS.clear()
        self.old = bb.USER_EVENTS
        bb.USER_EVENTS = Path(WORK) / "user_events.json"
        bb.set_user_events(True)

    def tearDown(self):
        self.bb.USER_EVENTS = self.old
        self.bb._user_events["key"] = None
        self.bb.FOLLOWERS.clear()

    def test_receivers(self):
        bb = self.bb
        bb.follower_seen(IDS[0], "tw001,tw002")
        bb.follower_seen(IDS[1], "*")
        bb.follower_seen(IDS[2], "tother")
        bb.follower_seen("not a session", "*")
        evs = [{"type": "click", "el": {"tag": "button", "text": "Save"}}, {"type": "input", "value": "x"}, {"type": "mutation", "text": "x"},
               {"type": "selection", "text": "hello"}]
        r = bb.handle_events({"tab": "tw001", "events": evs})
        self.assertEqual(r["fwd"], [0, 3], "typing and mutations are not forwarded")
        self.assertEqual(r["to"], sorted([IDS[0], IDS[1]]))
        self.assertTrue(r["on"])
        self.assertEqual(bb.handle_events({"tab": "tw009", "events": evs[:1]})["to"], [IDS[1]])
        self.assertEqual(bb.handle_events({"tab": "tw001", "events": evs[1:3]})["to"], [], "nothing forwarded: nobody to fly to")
        bb.FOLLOWERS[IDS[1]]["at"] -= bb.FOLLOW_TTL + 1
        self.assertEqual(bb.handle_events({"tab": "tw009", "events": evs[:1]})["to"], [], "a follower that stopped polling")
        bb.set_user_events(False)
        r = bb.handle_events({"tab": "tw001", "events": evs[:1]})
        self.assertEqual((r["to"], r["on"]), ([], False), "«События в консоль» off: nothing flies")

    def test_follow_says_who(self):
        sys.path.insert(0, str(ROOT / "mcp"))
        import threading
        import tab_events
        seen = []

        import http.server
        class Q(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                seen.append(self.path)
                body = b'{"boot": 1, "last": 0, "events": []}'
                self.send_response(200)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *a):
                pass
        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Q)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        stop = threading.Event()
        w = tab_events.Watch({"tab1"})
        t = threading.Thread(target=tab_events.follow, args=(f"http://127.0.0.1:{srv.server_address[1]}", w, lambda *a: None, stop), kwargs={"who": lambda: IDS[0]}, daemon=True)
        t.start()
        for _ in range(50):
            if seen:
                break
            time.sleep(0.05)
        stop.set()
        srv.shutdown()
        self.assertIn(f"sid={IDS[0]}", seen[0])
        self.assertIn("tabs=tab1", seen[0])


if __name__ == "__main__":
    try:
        unittest.main(verbosity=2)
    finally:
        shutil.rmtree(WORK, ignore_errors=True)
