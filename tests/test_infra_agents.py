"""Tests of infra_agents.py (background agents list + message/stop relay). Run: .venv\\Scripts\\python.exe -I tests/test_infra_agents.py"""
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import infra_agent  # noqa: E402
import infra_agents  # noqa: E402

NOW = 1_800_000_000.0


def iso(ago):
    from datetime import datetime, timezone
    return datetime.fromtimestamp(NOW - ago, timezone.utc).isoformat()


def start(n, desc, key, ts):
    return {"n": n, "ts": ts, "role": "agent_start", "text": json.dumps({"id": "toolu_" + str(n), "description": desc, "model": "sonnet", "key": key})}


class T(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp(prefix="elitra-agents-test-"))
        self.sent = []
        self._send, self._tr = infra_agent.send, infra_agent.tr_get
        infra_agent.send = lambda t: (self.sent.append(t) or True)
        self.items = []
        infra_agent.tr_get = lambda since, tail: (list(self.items), len(self.items))
        self._dir = infra_agents.agents_dir
        infra_agents.agents_dir = lambda: self.dir

    def tearDown(self):
        infra_agent.send, infra_agent.tr_get = self._send, self._tr
        infra_agents.agents_dir = self._dir

    def put(self, key, ago, **kw):
        d = {"name": key, "model": "sonnet", "task": "t " + key, "percent": 10, "note": "n", "ts": iso(ago), "request": 7}
        d.update(kw)
        (self.dir / (key + ".json")).write_text(json.dumps(d), encoding="utf-8")

    def rows(self):
        return {r["key"]: r for r in infra_agents.build(self.items, self.dir, NOW)}

    def test_file_statuses_and_sort(self):
        self.put("fresh", 20)
        self.put("silent", 600)
        self.put("finished", 5, percent=100)
        self.put("old", 90000, percent=100)  # > 24 h: dropped
        (self.dir / "x.chat.jsonl").write_text("{}", encoding="utf-8")
        r = self.rows()
        self.assertEqual({k: v["status"] for k, v in r.items()}, {"fresh": "running", "silent": "stuck", "finished": "done"})
        self.assertEqual(r["fresh"]["request"], 7)
        self.assertEqual(r["fresh"]["source"], "file")
        order = [x["key"] for x in infra_agents.build(self.items, self.dir, NOW)]
        self.assertEqual(order, ["fresh", "silent", "finished"])

    def test_stream_matching(self):
        self.put("draw", 400, percent=50)  # file says stuck, the stream says completed -> done
        self.put("ext", 30)
        self.items = [start(1, "Draw", "draw", NOW - 500), start(2, "Ext", "ext", NOW - 100),
                      start(3, "No file yet", None, NOW - 10),
                      {"n": 4, "ts": NOW - 50, "role": "agent_event", "text": "<task-notification><status>completed</status><summary>Agent \"Draw\" completed</summary></task-notification>"}]
        r = self.rows()
        self.assertEqual(r["draw"]["status"], "done")
        self.assertEqual(r["draw"]["source"], "stream+file")
        self.assertEqual(r["ext"]["status"], "running")
        self.assertEqual(r["run:no-file-yet"]["status"], "running")
        self.assertEqual(r["run:no-file-yet"]["source"], "stream")

    def test_stopped_and_legacy(self):
        self.put("a", 10)
        self.items = [{"n": 1, "ts": NOW - 100, "role": "tool", "text": 'Agent {"description": "Legacy", "model": "haiku", "prompt": "see agents\\\\\\\\a.json"}'},
                      {"n": 2, "ts": NOW - 20, "role": "agent_event", "text": "<task-notification>status: stopped Legacy</task-notification>"}]
        r = self.rows()
        self.assertEqual(r["a"]["status"], "stopped")
        self.assertEqual(r["a"]["model"], "sonnet")

    def test_normalize_agent_start(self):
        out = infra_agent.normalize({"type": "assistant", "message": {"content": [{"type": "tool_use", "id": "t1", "name": "Agent", "input": {
            "description": "D", "model": "sonnet", "prompt": "x" * 900 + " пиши в D:\\BrowserUI-Elitra\\agents\\my-key.json"}}]}})
        self.assertEqual([r for r, _ in out], ["tool", "agent_start"])
        self.assertEqual(json.loads(out[1][1])["key"], "my-key")
        ev = infra_agent.normalize({"type": "user", "message": {"content": "<task-notification>x</task-notification>"}})
        self.assertEqual(ev[0][0], "agent_event")

    def test_message_and_stop(self):
        self.put("fresh", 5)
        self.assertEqual(infra_agents.handle_post("/api/infra/agents/message", {"key": "fresh", "text": " привет "})[1], 200)
        self.assertEqual(infra_agents.handle_post("/api/infra/agents/stop", {"key": "fresh"})[1], 200)
        self.assertEqual(self.sent, ["[агенту fresh] привет", "[остановить агента fresh]"])
        self.assertEqual(infra_agents.handle_post("/api/infra/agents/stop", {"key": "nope"})[1], 404)
        self.assertEqual(infra_agents.handle_post("/api/infra/agents/message", {"key": "fresh", "text": " "})[1], 400)
        infra_agent.send = lambda t: False
        self.assertEqual(infra_agents.handle_post("/api/infra/agents/stop", {"key": "fresh"})[1], 409)

    def test_routing(self):
        self.put("fresh", 5)
        body, code = infra_agent.handle_get("/api/infra/agents", {})
        self.assertEqual((code, body["active"]), (200, 1))
        self.assertTrue(infra_agent.protected("/api/infra/agents/stop"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
