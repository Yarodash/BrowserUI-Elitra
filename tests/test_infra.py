"""Tests of infra.py (router, infra requests, cron). Run: .venv\\Scripts\\python.exe -I tests/test_infra.py

HTTP tests start a COPY of server.py + infra.py in a temp dir (own data, inbox, projects.json, fake home with one
transcript) on a free port with ELITRA_FAKE_LLM=1, so neither the live server (8790/8766) nor its files are touched.
Set ELITRA_REAL_LLM=1 to also run one real `claude -p` cron call (costs a few cents).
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
from datetime import datetime
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import infra  # noqa: E402

HDR = {"X-Claude-Page-Script": "1", "Content-Type": "application/json"}
INFRA_SID = "11111111-aaaa-bbbb-cccc-000000000001"
REQ_SID = "22222222-aaaa-bbbb-cccc-000000000002"
WORK = tempfile.mkdtemp(prefix="elitra-test-")


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Cron(unittest.TestCase):
    """Scheduling math and the scheduler pass, in-process, no server."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="elitra-cron-"))
        self.p = [mock.patch.object(infra, "DATA", self.tmp), mock.patch.object(infra, "S", mock.MagicMock())]
        for p in self.p:
            p.start()
        infra.S.SID.match = lambda s: True

    def tearDown(self):
        for p in self.p:
            p.stop()
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_next_run_weekdays(self):
        fri = datetime(2026, 12, 11, 10, 0).timestamp()  # Friday 10:00: next 9:00 weekday is Monday
        n = datetime.fromtimestamp(infra.next_run("0 9 * * 1-5", fri))
        self.assertEqual((n.year, n.month, n.day, n.hour, n.minute), (2026, 12, 14, 9, 0))
        thu = datetime(2026, 12, 10, 8, 59).timestamp()
        self.assertEqual(datetime.fromtimestamp(infra.next_run("0 9 * * 1-5", thu)).day, 10)
        self.assertEqual(datetime.fromtimestamp(infra.next_run("*/5 * * * *", datetime(2026, 12, 10, 8, 59).timestamp())).minute, 0 + 0)

    def test_valid(self):
        self.assertTrue(infra.cron_valid("0 9 * * 1-5"))
        for bad in ("", "0 9 * *", "61 9 * * *", "every day", None, "0 0 9 * * *"):
            self.assertFalse(infra.cron_valid(bad), bad)

    def _job(self, next_run, enabled=True):
        job = {"id": 1, "title": "t", "prompt": "p", "cron": "0 9 * * *", "target": {"kind": "infra"}, "enabled": enabled,
               "next_run": next_run, "last_run": None, "last_result": None}
        infra.cron_save([job])

    def test_tick_runs_once_when_slightly_late(self):
        base = datetime(2026, 12, 10, 9, 0).timestamp()
        self._job(base)
        with mock.patch.object(infra, "deliver", return_value={"delivered_to": "abcdefgh1"}) as d:
            self.assertEqual(infra.cron_tick(base + 30), [1])  # on time
            self.assertEqual(infra.cron_tick(base + 60), [])  # already advanced
        self.assertEqual(d.call_count, 1)
        self.assertIn("[cron «t»] p", d.call_args[0][1])
        j = infra.cron_load()[0]
        self.assertGreater(j["next_run"], base + 3600)
        self.assertTrue(j["last_result"].startswith("доставлено"))

    def test_tick_skips_when_too_late_or_disabled(self):
        base = datetime(2026, 12, 10, 9, 0).timestamp()
        self._job(base)
        with mock.patch.object(infra, "deliver") as d:
            self.assertEqual(infra.cron_tick(base + 601), [])  # server was down for > 10 min: no catch-up
            d.assert_not_called()
        self.assertGreater(infra.cron_load()[0]["next_run"], base + 601)
        self._job(base, enabled=False)
        with mock.patch.object(infra, "deliver") as d:
            self.assertEqual(infra.cron_tick(base + 5), [])
            d.assert_not_called()

    def test_fire_reports_errors(self):
        with mock.patch.object(infra, "deliver", side_effect=ValueError("no such folder")):
            self.assertIn("no such folder", infra.fire({"title": "t", "prompt": "p", "target": {}}))


class Server(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = Path(WORK) / "srv"
        cls.dir.mkdir()
        for f in ("server.py", "infra.py", "infra_agent.py", "pdf_viewer.py"):
            shutil.copy(ROOT / f, cls.dir / f)
        home = Path(WORK) / "home"
        tdir = home / ".claude" / "projects" / "D--BrowserUI-Elitra"
        tdir.mkdir(parents=True)
        (tdir / f"{INFRA_SID}.jsonl").write_text("", encoding="utf-8")  # makes INFRA_SID the default (infra) session
        cls.folder = str(Path(WORK) / "somefolder")
        os.makedirs(cls.folder)
        cls.port = free_port()
        env = dict(os.environ, ELITRA_PORT=str(cls.port), ELITRA_NO_BRIDGE="1", ELITRA_NO_WATCH="1", ELITRA_FAKE_LLM="1",
                   ELITRA_FAKE_SPAWN="1", ELITRA_NO_INFRA_AGENT="1", USERPROFILE=str(home), HOME=str(home))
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
        cls.proc.terminate()  # this instance only, by its own handle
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
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read() or b"{}")

    def live(self, sid, cwd):
        self.assertEqual(self.call("POST", "/api/origins/hello", {"session_id": sid, "cwd": cwd, "pid": 1})[0], 200)

    def infra_inbox(self):
        return [m["text"] for m in self.call("GET", "/api/inbox?after=0")[1]["items"]]

    def origin_msgs(self, sid):
        return [m["text"] for m in self.call("GET", f"/api/origins/next?session={sid}&wait=0")[1]["items"]]

    def test_00_untrusted_post_refused(self):
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}/api/route", method="POST", data=b"{}")
        with self.assertRaises(urllib.error.HTTPError) as c:
            urllib.request.urlopen(req)
        self.assertEqual(c.exception.code, 403)

    def test_infra_request_flow(self):
        self.live(REQ_SID, self.folder)
        c, r = self.call("POST", "/api/infra/request", {"from_origin": REQ_SID, "from_folder": self.folder, "task": "fix the bridge"})
        self.assertEqual(c, 200, r)
        rid = r["id"]
        self.assertEqual(r["request"]["status"], "new")
        self.assertTrue(any(t.startswith(f"[запрос из {self.folder} #{rid}] fix the bridge") for t in self.infra_inbox()))
        c, lst = self.call("GET", "/api/infra/requests?status=new")
        self.assertIn(rid, [x["id"] for x in lst["requests"]])
        c, r = self.call("POST", "/api/infra/update", {"id": rid, "status": "in_progress", "note": "agent started", "agent": "ag1"})
        self.assertEqual(c, 200, r)
        self.assertTrue(r["echoed"])
        self.assertEqual(r["request"]["agent"], "ag1")
        self.assertIn(f"[infra #{rid}] in_progress: agent started", self.origin_msgs(REQ_SID))
        self.assertNotIn(rid, [x["id"] for x in self.call("GET", "/api/infra/requests?status=new")[1]["requests"]])
        self.assertEqual(self.call("POST", "/api/infra/update", {"id": rid, "status": "bogus"})[0], 400)
        self.assertEqual(self.call("POST", "/api/infra/update", {"id": 9999, "status": "done"})[0], 404)
        self.assertEqual(self.call("POST", "/api/infra/request", {"from_folder": "x", "task": ""})[0], 400)
        persisted = [json.loads(x) for x in (self.dir / "data" / "infra_requests.jsonl").read_text(encoding="utf-8").splitlines()]
        self.assertEqual(next(x for x in persisted if x["id"] == rid)["status"], "in_progress")

    def test_cron_lifecycle(self):
        self.live(INFRA_SID, str(self.dir))
        c, r = self.call("POST", "/api/cron/add", {"text": "каждый будний день в 9:00 проверь почту"})
        self.assertEqual(c, 200, r)
        job = r["job"]
        self.assertEqual((job["cron"], job["title"], job["enabled"], job["target"]), ("0 9 * * 1-5", "fake job", True, {"kind": "infra"}))
        self.assertGreater(job["next_run"], time.time())
        self.assertIn(job["id"], [j["id"] for j in self.call("GET", "/api/cron")[1]["jobs"]])
        c, r = self.call("POST", "/api/cron/update", {"id": job["id"], "cron": "30 7 * * *", "enabled": False})
        self.assertEqual(c, 200, r)
        self.assertEqual((r["job"]["cron"], r["job"]["enabled"]), ("30 7 * * *", False))
        self.assertEqual(self.call("POST", "/api/cron/update", {"id": job["id"], "cron": "nonsense"})[0], 400)
        c, r = self.call("POST", "/api/cron/run", {"id": job["id"]})  # run now works even when disabled
        self.assertEqual(c, 200, r)
        self.assertTrue(r["result"].startswith("доставлено"), r)
        self.assertIn("[cron «fake job»] fake prompt", self.infra_inbox())
        self.assertIsNotNone(r["job"]["last_run"])
        self.assertEqual(self.call("POST", "/api/cron/remove", {"id": job["id"]})[0], 200)
        self.assertEqual(self.call("POST", "/api/cron/remove", {"id": job["id"]})[0], 404)
        self.assertNotIn(job["id"], [j["id"] for j in self.call("GET", "/api/cron")[1]["jobs"]])

    def test_cron_add_llm_failure(self):
        c, r = self.call("POST", "/api/cron/add", {"text": "FAKE:fail whatever"})
        self.assertEqual(c, 502)
        self.assertIn("error", r)

    def test_route_fallback_and_decisions(self):
        self.live(INFRA_SID, str(self.dir))
        self.live(REQ_SID, self.folder)
        # router failure -> infra
        c, r = self.call("POST", "/api/route", {"prompt": "FAKE:fail do something", "tab": "t1abc", "url": "https://example.com/x"})
        self.assertEqual(c, 200, r)
        self.assertEqual((r["decision"]["action"], r["delivered_to"], bool(r["fallback"])), ("infra", INFRA_SID, True))
        self.assertTrue(any("do something (вкладка t1abc: https://example.com/x)" in t for t in self.infra_inbox()))
        # a valid send to a live origin
        c, r = self.call("POST", "/api/route", {"prompt": f"FAKE:send:{REQ_SID} hello there"})
        self.assertEqual((r["decision"]["action"], r["delivered_to"]), ("send", REQ_SID))
        self.assertTrue(any("hello there" in t for t in self.origin_msgs(REQ_SID)))
        # an invented origin becomes infra
        c, r = self.call("POST", "/api/route", {"prompt": "FAKE:send:99999999-0000-0000-0000-000000000000 x"})
        self.assertEqual((r["decision"]["action"], r.get("delivered_to")), ("infra", INFRA_SID))
        # a folder that is not a candidate becomes infra; a known one (a live origin's cwd) is spawned
        c, r = self.call("POST", "/api/route", {"prompt": f"FAKE:continue:{WORK} x"})
        self.assertEqual(r["decision"]["action"], "infra")
        c, r = self.call("POST", "/api/route", {"prompt": f"FAKE:continue:{self.folder} go on"})
        self.assertEqual((c, r["decision"]["action"], r["spawned_pid"]), (200, "continue", 0), r)
        c, r = self.call("POST", "/api/route", {"prompt": f"FAKE:new:{self.folder} fresh"})
        self.assertEqual((r["decision"]["action"], r["spawned_pid"]), ("new", 0))
        self.assertEqual(self.call("POST", "/api/route", {"prompt": "  "})[0], 400)
        log = [json.loads(x) for x in (self.dir / "data" / "route.jsonl").read_text(encoding="utf-8").splitlines()]
        self.assertGreaterEqual(len(log), 6)
        self.assertTrue(log[0]["fallback"])

    def test_route_infra_not_live_spawns(self):
        # the infra session has no heartbeat here (origin never said hello in this fresh process state is not guaranteed
        # across tests), so check the pure function instead
        with mock.patch.object(infra, "S", mock.MagicMock()), mock.patch.object(infra, "is_live", return_value=False), \
                mock.patch.object(infra, "spawn_claude", return_value={"pid": 77}) as sp:
            self.assertEqual(infra.deliver({"kind": "infra"}, "hi"), {"spawned_pid": 77})
            self.assertEqual(sp.call_args[0][0], infra.INFRA_ROOT)
            self.assertTrue(sp.call_args[0][2])  # --continue


@unittest.skipUnless(os.environ.get("ELITRA_REAL_LLM"), "set ELITRA_REAL_LLM=1 for one real Haiku call")
class RealLlm(unittest.TestCase):
    def test_haiku_cron(self):
        d = infra.llm_json("cron", "haiku", "Turn into a job. Now: 2026-12-10 10:00.\nTEXT: every weekday at 9:00 check mail\n", infra.CRON_SCHEMA)
        self.assertTrue(infra.cron_valid(d["cron"]), d)


if __name__ == "__main__":
    unittest.main(verbosity=2)
