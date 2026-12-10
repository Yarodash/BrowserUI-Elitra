"""Tests of local PDFs (pdf_viewer.py + /pdf/* of server.py). Run: .venv\\Scripts\\python.exe -I tests/test_pdf.py

HTTP tests start a COPY of server.py in a temp dir on a free port (no bridge, no watcher): the live server (8790/8766) is not touched.
"""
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
sys.path.insert(0, str(ROOT / "bridge"))
import pdf_viewer  # noqa: E402
import elitra_bridge as bb  # noqa: E402

WORK = Path(tempfile.mkdtemp(prefix="elitra-pdf-"))
PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Paths(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        (WORK / "a b").mkdir(exist_ok=True)
        cls.pdf = WORK / "a b" / "doc.pdf"
        cls.pdf.write_bytes(PDF)
        cls.txt = WORK / "secret.txt"
        cls.txt.write_text("secret")
        cls.fake = WORK / "fake.pdf"  # right extension, not a PDF
        cls.fake.write_text("not a pdf")

    def test_ok(self):
        p, err = pdf_viewer.pdf_file(str(self.pdf))
        self.assertIsNone(err)
        self.assertEqual(p, self.pdf.resolve())

    def test_refused(self):
        cases = {
            "": 400, "doc.pdf": 400, "a/b/doc.pdf": 400, "\\\\server\\share\\x.pdf": 400, "//server/share/x.pdf": 400,
            str(self.txt): 403, str(self.txt) + ".pdf": 404, str(self.fake): 403, str(WORK / "none.pdf"): 404,
            str(WORK): 403, str(WORK / "a b") + os.sep + ".." + os.sep + "secret.txt": 403,
            str(self.pdf) + "\0.txt": 400,
        }
        for path, code in cases.items():
            p, err = pdf_viewer.pdf_file(path)
            self.assertIsNone(p, path)
            self.assertEqual(err[0], code, path)

    def test_traversal_to_non_pdf(self):  # .. in the path is resolved first, the result must still be a PDF
        p, err = pdf_viewer.pdf_file(str(WORK / "a b" / ".." / "a b" / "doc.pdf"))
        self.assertIsNone(err)

    def test_static_traversal(self):
        if not pdf_viewer.installed():
            self.skipTest("pdf.js not installed")
        self.assertIsNotNone(pdf_viewer.static_file("web/viewer.html"))
        for rel in ("../server.py", "web/../../server.py", "..\\server.py", "web/nope.html", "web"):
            self.assertIsNone(pdf_viewer.static_file(rel), rel)
        self.assertEqual(pdf_viewer.static_file("build/pdf.mjs")[1], "text/javascript")

    def test_fetch_site(self):
        self.assertTrue(pdf_viewer.fetch_site_ok("same-origin"))
        self.assertTrue(pdf_viewer.fetch_site_ok(None))
        self.assertFalse(pdf_viewer.fetch_site_ok("cross-site"))
        self.assertFalse(pdf_viewer.fetch_site_ok("same-site"))


class Match(unittest.TestCase):
    """Page-script match value 'file' = local files (file:// pages)."""

    def test_norm_match(self):
        self.assertEqual(bb.norm_match("file"), ["file"])
        self.assertEqual(bb.norm_match("github.com, file"), ["github.com", "file"])

    def test_host_matches(self):
        self.assertTrue(bb.host_matches("file", "file"))
        self.assertFalse(bb.host_matches("file", "github.com"))
        self.assertTrue(bb.host_matches("*", "file"))

    def test_userscript_declares_file(self):
        src = (ROOT / "bridge" / "browser-elitra.user.js").read_text(encoding="utf-8")
        self.assertIn("// @match        file:///*", src)
        self.assertIn("p === 'file' ? IS_FILE", src)


class Server(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = WORK / "srv"
        cls.dir.mkdir()
        for f in ("server.py", "infra.py", "infra_agent.py", "pdf_viewer.py"):
            shutil.copy(ROOT / f, cls.dir / f)
        cls.pdf = WORK / "srv-doc.pdf"
        cls.pdf.write_bytes(PDF)
        cls.txt = WORK / "srv-secret.txt"
        cls.txt.write_text("secret")
        cls.port = free_port()
        env = dict(os.environ, ELITRA_PORT=str(cls.port), ELITRA_NO_BRIDGE="1", ELITRA_NO_WATCH="1", ELITRA_NO_INFRA_AGENT="1",
                   ELITRA_FAKE_SPAWN="1", USERPROFILE=str(WORK / "home"), HOME=str(WORK / "home"))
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

    def get(self, path, headers=None):
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", headers=headers or {})
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                return r.status, r.read(), r.headers
        except urllib.error.HTTPError as e:
            return e.code, e.read(), e.headers

    def q(self, p):
        return "/pdf/file?path=" + urllib.request.quote(str(p), safe="")

    def test_file_ok(self):
        code, body, h = self.get(self.q(self.pdf))
        self.assertEqual(code, 200)
        self.assertEqual(body, PDF)
        self.assertEqual(h["Content-Type"], "application/pdf")
        self.assertEqual(h["X-Content-Type-Options"], "nosniff")
        self.assertEqual(self.get(self.q(self.pdf), {"Sec-Fetch-Site": "same-origin"})[0], 200)

    def test_file_refused(self):
        self.assertEqual(self.get(self.q(self.txt))[0], 403)
        self.assertEqual(self.get(self.q(WORK / "nope.pdf"))[0], 404)
        self.assertEqual(self.get("/pdf/file?path=doc.pdf")[0], 400)
        self.assertEqual(self.get("/pdf/file")[0], 400)
        self.assertEqual(self.get(self.q(self.pdf), {"Sec-Fetch-Site": "cross-site"})[0], 403)
        self.assertEqual(self.get(self.q(self.pdf), {"Host": "evil.example"})[0], 403)  # DNS rebinding

    def test_static_traversal(self):
        for p in ("/pdf/../server.py", "/pdf/%2e%2e/server.py", "/pdf/web/..%2f..%2fserver.py", "/pdf/..%5cserver.py"):
            code, body, _ = self.get(p)
            self.assertNotEqual(code, 200, p)
            self.assertNotIn(b"class Handler", body, p)

    def test_ready_and_viewer(self):
        self.assertEqual(self.get("/pdf/ready")[0], 503)  # the copy has no vendor/pdfjs yet
        self.assertEqual(self.get("/pdf/web/viewer.html")[0], 404)
        web = self.dir / "vendor" / "pdfjs" / "web"
        web.mkdir(parents=True)
        (web / "viewer.html").write_text("<html>viewer</html>")
        (self.dir / "vendor" / "pdfjs" / "build").mkdir()
        (self.dir / "vendor" / "pdfjs" / "build" / "pdf.mjs").write_text("export {}")
        self.assertEqual(self.get("/pdf/ready")[0], 200)
        code, body, h = self.get("/pdf/web/viewer.html")
        self.assertEqual((code, body), (200, b"<html>viewer</html>"))
        self.assertEqual(self.get("/pdf/build/pdf.mjs")[2]["Content-Type"], "text/javascript")
        self.assertEqual(self.get("/pdf/web/../../server.py")[0], 404)


if __name__ == "__main__":
    unittest.main(verbosity=2)
