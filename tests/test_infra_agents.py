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

    # --- gluing, completion, interrupted / stuck (request #8)
    def marker(self, n, ts):
        return {"n": n, "ts": ts, "role": "system", "text": "запущен pid 1, режим continue, модель opus, permission auto"}

    def legacy(self, n, desc, ts, model="sonnet"):
        return {"n": n, "ts": ts, "role": "tool", "text": 'Agent {"description": "%s", "subagent_type": "general-purpose", "model": "%s", "run_in_background": true, "prompt": "Ты агент про' % (desc, model)}

    def note(self, n, ts, tid, status, summary="s"):
        return {"n": n, "ts": ts, "role": "agent_event", "text": json.dumps({"task_id": tid, "status": status, "summary": summary, "raw": ""})}

    def test_legacy_truncated_glued_to_json(self):
        # (a) no key in the truncated prompt: matched by description words, one done row, no run:* duplicate
        self.put("draw-voice", 300, percent=100, task="рисование + голос")
        self.items = [self.legacy(1, "Draw + voice word binding", NOW - 900)]
        r = self.rows()
        self.assertEqual(list(r), ["draw-voice"])
        self.assertEqual((r["draw-voice"]["status"], r["draw-voice"]["source"]), ("done", "stream+file"))

    def test_glue_by_run_id_and_time(self):
        self.put("zzz", 100, run_id="agentX", percent=100)
        self.put("qqq", 50, percent=100)
        self.items = [start(1, "Unrelated words", None, NOW - 900), {"n": 2, "ts": NOW - 899, "role": "agent_launch", "text": json.dumps({"id": "toolu_1", "agent_id": "agentX"})}]
        r = self.rows()
        self.assertEqual(r["zzz"]["source"], "stream+file")
        self.assertEqual(sorted(r), ["qqq", "zzz"])

    def test_notification_completed(self):
        # (b) key + task-notification matched through agentId from the launch result
        self.put("kk", 100)
        self.items = [start(1, "K", "kk", NOW - 600), {"n": 2, "ts": NOW - 599, "role": "agent_launch", "text": json.dumps({"id": "toolu_1", "agent_id": "ag1"})},
                      self.note(3, NOW - 50, "ag1", "completed")]
        self.assertEqual(self.rows()["kk"]["status"], "done")

    def test_interrupted_by_restart(self):
        # (c) launched before the process start marker, no json, no completion
        self.items = [start(1, "Old run", None, NOW - 3000), self.marker(2, NOW - 2000)]
        r = self.rows()
        self.assertEqual(r["run:old-run"]["status"], "interrupted")
        self.assertEqual(sum(1 for x in infra_agents.build(self.items, self.dir, NOW) if x["status"] in infra_agents.ACTIVE), 0)

    def test_live_stuck_vs_running(self):
        # (d)
        self.put("a6", 360)
        self.put("a2", 120)
        self.items = [self.marker(1, NOW - 4000), start(2, "A6", "a6", NOW - 3000), start(3, "A2", "a2", NOW - 3000)]
        r = self.rows()
        self.assertEqual((r["a6"]["status"], r["a2"]["status"]), ("stuck", "running"))

    def test_stopped_then_resumed_completed(self):
        # (e) the stop notification after a restart, SendMessage to the same agentId, then completed -> done
        self.put("rr", 400, percent=60)
        self.items = [start(1, "R", "rr", NOW - 5000), {"n": 2, "ts": NOW - 4999, "role": "agent_launch", "text": json.dumps({"id": "toolu_1", "agent_id": "ag9"})},
                      self.marker(3, NOW - 3000), self.note(4, NOW - 2990, "ag9", "stopped", "didn't finish before the previous session ended")]
        self.assertEqual(self.rows()["rr"]["status"], "stopped")
        self.items += [{"n": 5, "ts": NOW - 2500, "role": "agent_resume", "text": json.dumps({"to": "ag9"})}]
        self.assertEqual(self.rows()["rr"]["status"], "stuck")  # resumed after the restart, json 400 s old
        self.items += [self.note(6, NOW - 100, "ag9", "completed")]
        self.assertEqual(self.rows()["rr"]["status"], "done")

    def test_normalize_launch_resume_notification(self):
        out = infra_agent.normalize({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": "t7",
                                     "content": "Async agent launched successfully.\nagentId: abc123 (internal)"}]}})
        self.assertEqual([r for r, _ in out], ["tool", "agent_launch"])
        self.assertEqual(json.loads(out[1][1]), {"id": "t7", "agent_id": "abc123"})
        out = infra_agent.normalize({"type": "assistant", "message": {"content": [{"type": "tool_use", "id": "t8", "name": "SendMessage", "input": {"to": "abc123", "message": "x"}}]}})
        self.assertEqual([r for r, _ in out], ["tool", "agent_resume"])
        ev = infra_agent.normalize({"type": "user", "message": {"content": "<task-notification><task-id>abc123</task-id><status>completed</status><summary>ok</summary></task-notification>"}})
        d = json.loads(ev[0][1])
        self.assertEqual((ev[0][0], d["task_id"], d["status"], d["summary"]), ("agent_event", "abc123", "completed", "ok"))

    def test_normalize_real_formats(self):
        notif = ("<task-notification>\n<task-id>agentZ1</task-id>\n<tool-use-id>toolu_x</tool-use-id>\n<status>completed</status>\n"
                 "<summary>Agent \"Demo\" finished</summary>\n</task-notification>")
        hand = ('Another Claude session sent a message:\n<agent-message from="agentZ1">\n[Subagent hand-back] The text below is the final report'
                ' of a subagent.\n  report text\n</agent-message>')
        forms = [{"type": "attachment", "attachment": {"type": "queued_command", "prompt": notif, "commandMode": "task-notification"}},
                 {"type": "queue-operation", "operation": "enqueue", "content": notif},
                 {"type": "user", "message": {"role": "user", "content": [{"type": "text", "text": notif}]}},
                 {"type": "system", "subtype": "task_notification", "message": notif}]
        for f in forms:
            ev = infra_agent.normalize(f)
            self.assertEqual(len(ev), 1, f)
            d = json.loads(ev[0][1])
            self.assertEqual((ev[0][0], d["task_id"], d["status"]), ("agent_event", "agentZ1", "completed"))
        ev = infra_agent.normalize({"type": "user", "message": {"role": "user", "content": hand}})
        d = json.loads(ev[0][1])
        self.assertEqual((d["task_id"], d["status"]), ("agentZ1", "completed"))

    def test_completed_without_file_is_done(self):
        self.items = [start(1, "No json", None, NOW - 5000), {"n": 2, "ts": NOW - 4999, "role": "agent_launch", "text": json.dumps({"id": "toolu_1", "agent_id": "agQ"})},
                      self.marker(3, NOW - 3000), {"n": 4, "ts": NOW - 2000, "role": "agent_event",
                                                   "text": json.dumps({"task_id": "agQ", "status": "completed", "summary": "hand-back", "raw": ""})}]
        self.assertEqual(self.rows()["run:no-json"]["status"], "done")

    def test_real_transcript(self):
        f = ROOT / "data" / "infra" / "transcript.jsonl"
        if not f.exists():
            self.skipTest("no real transcript")
        items = [json.loads(x) for x in f.read_text(encoding="utf-8", errors="replace").splitlines() if x.strip()]
        rows = infra_agents.build(items, ROOT / "agents", None)
        for r in rows:
            print("  real:", r["key"], r["status"], r["source"])
        self.assertEqual(len({r["key"] for r in rows}), len(rows))
        runs = [r["key"] for r in rows if r["key"].startswith("run:")]
        self.assertFalse([x for x in runs if x in ("run:highlight-claude-actions-in-tab", "run:draw-button-in-right-click-window", "run:draw-voice-word-binding")])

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
