"""Session tab names (data/tab_labels.json). Run: .venv\\Scripts\\python.exe -I tests/test_tab_labels.py

Starts a COPY of server.py (own data/home, free port, no bridge, no watcher); the live 8790/8766 are not touched. Cases: rename an
origin by kind+id -> "label" in /api/origins, /api/tabs; the name survives a server restart; a new session id in the same folder
inherits the folder's name once the named one is gone, but not while it is still live; "" and the folder name reset; target
resolution by id prefix / folder name / label; 40 chars max; a project tab; no trust header -> 403."""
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
WORK = tempfile.mkdtemp(prefix="elitra-labels-")
A, B, C = ("bbbbbbbb-0000-0000-0000-00000000000%d" % i for i in (1, 2, 3))


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class TabLabels(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = Path(WORK) / "srv"
        cls.dir.mkdir()
        for f in ("server.py", "pdf_viewer.py"):
            shutil.copy(ROOT / f, cls.dir / f)
        home = Path(WORK) / "home"
        (home / ".claude" / "projects").mkdir(parents=True)
        cls.folder = str(Path(WORK) / "myproj")
        cls.other = str(Path(WORK) / "other")
        os.makedirs(cls.folder)
        os.makedirs(cls.other)
        cls.port = free_port()
        cls.env = dict(os.environ, ELITRA_PORT=str(cls.port), ELITRA_NO_BRIDGE="1", ELITRA_NO_WATCH="1",
                       ELITRA_BRIDGE_PORT=str(free_port()), USERPROFILE=str(home), HOME=str(home))
        cls.start()

    @classmethod
    def start(cls):
        cls.proc = subprocess.Popen([sys.executable, "-u", str(cls.dir / "server.py")], cwd=cls.dir, env=cls.env,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{cls.port}/health", timeout=1)
                return
            except OSError:
                time.sleep(0.1)
        raise RuntimeError("test server did not start")

    @classmethod
    def stop(cls):
        cls.proc.terminate()
        try:
            cls.proc.wait(5)
        except subprocess.TimeoutExpired:
            cls.proc.kill()

    @classmethod
    def tearDownClass(cls):
        cls.stop()
        shutil.rmtree(WORK, ignore_errors=True)

    def call(self, method, path, body=None, headers=HDR):
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", method=method, headers=headers,
                                     data=json.dumps(body).encode() if body is not None else None)
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            body = e.read()
            return {"http": e.code, **(json.loads(body) if body.startswith(b"{") else {})}

    def hello(self, sid, cwd=None):
        self.call("POST", "/api/origins/hello", {"session_id": sid, "cwd": cwd or self.folder, "pid": 1})

    def label(self, sid):
        return next(o for o in self.call("GET", "/api/origins")["origins"] if o["id"] == sid)["label"]

    def rename(self, **body):
        return self.call("POST", "/api/tabs/rename", body)

    def test_1_rename_persist_inherit_reset(self):
        self.hello(A)
        self.hello(C, self.other)
        r = self.rename(kind="origin", id=A, label="  Мой   проект  ")
        self.assertTrue(r["ok"], r)
        self.assertEqual(r["label"], "Мой проект")
        self.assertEqual(self.label(A), "Мой проект")
        self.assertEqual(self.label(C), "")
        self.assertIn("Мой проект", [t["label"] for t in self.call("GET", "/api/tabs")["tabs"]])
        self.assertTrue((self.dir / "data" / "tab_labels.json").is_file())
        # a second live session in the same folder keeps the folder name
        self.hello(B)
        self.assertEqual(self.label(B), "")
        # restart: the names come back from data/tab_labels.json
        type(self).stop()
        type(self).start()
        self.hello(A)
        self.assertEqual(self.label(A), "Мой проект")
        # the named session ends, a new one (new id, same folder) inherits the folder's name
        self.call("POST", "/api/origins/bye", {"session_id": A})
        self.hello(B)
        self.assertEqual(self.label(B), "Мой проект")
        # target by folder name -> the live session there; the folder name itself resets
        r = self.rename(target="myproj", label="myproj")
        self.assertTrue(r["ok"], r)
        self.assertEqual((r["id"], r["label"]), (B, ""))
        self.assertEqual(self.label(B), "")
        saved = json.loads((self.dir / "data" / "tab_labels.json").read_text(encoding="utf-8"))
        self.assertEqual(saved.get("o:" + A), "Мой проект")  # its own name stays (A left the list on bye)
        # id prefix, o-xxxxxxxx form, current label, 40 chars max, "" resets
        self.assertEqual(self.rename(target=B[:8], label="x" * 60)["label"], "x" * 40)
        self.assertEqual(self.rename(target="o-" + B[:8], label="Второй")["id"], B)
        self.assertEqual(self.rename(target="второй", label="")["label"], "")
        self.assertEqual(self.label(B), "")

    def test_2_project_and_errors(self):
        r = self.call("POST", "/api/projects/add", {"path": self.other, "dry_run": True})
        pid = r["project"]["id"]
        r = self.rename(kind="project", id=pid, label="Проект Б")
        self.assertTrue(r["ok"], r)
        self.assertEqual(next(p for p in self.call("GET", "/api/projects")["projects"] if p["id"] == pid)["label"], "Проект Б")
        self.assertEqual(self.rename(target="нет-такой", label="x")["http"], 400)
        self.assertEqual(self.call("POST", "/api/tabs/rename", {"target": pid, "label": "x"},
                                   headers={"Content-Type": "application/json"})["http"], 403)


if __name__ == "__main__":
    unittest.main(verbosity=2)
