"""Form ops of the content script (extension/src/dom.js) on real-world kinds of fields, end to end with the real extension
(ext_harness.py): React-controlled inputs, contenteditable, react-select, a Knockout field, an Oracle picklist, uploads, a
cross-origin iframe; «Send» is refused; what counts as a notice. The page: tests/pages/forms.html.

  python tests/test_forms.py [-v]"""
import pathlib
import subprocess
import time
import unittest

from ext_harness import ROOT, BridgeExtTest, wait_for

PAGES = pathlib.Path(__file__).resolve().parent / "pages"


class Forms(BridgeExtTest):
    @classmethod
    def setUpClass(cls):
        js = ("import * as React from 'react'; import * as ReactDOM from 'react-dom/client'; Object.assign(window, { React, ReactDOM });")
        react = subprocess.run(["node", str(ROOT / "node_modules" / "esbuild" / "bin" / "esbuild"), "--bundle", "--minify",
                                "--define:process.env.NODE_ENV=\"production\""], input=js, cwd=ROOT, capture_output=True, check=True, encoding="utf-8").stdout
        cls.PAGES = {f"/{f.name}": f.read_text(encoding="utf-8") for f in PAGES.glob("*.html")}
        cls.PAGES["/forms.html"] = cls.PAGES["/forms.html"].replace('<script src="/react.js"></script>', "<script>" + react.replace("</script", "<\\/script") + "</script>")
        super().setUpClass()
        old = (cls.bb.DATA, cls.bb.FILE_ROOT)
        cls.bb.DATA, cls.bb.FILE_ROOT = cls.work / "data", (cls.work / "data" / "cv").resolve()
        cls.bb.FILE_ROOT.mkdir(parents=True)
        (cls.bb.FILE_ROOT / "cv.pdf").write_bytes(b"%PDF-1.4 test")
        (cls.bb.DATA / "secret.txt").write_text("no")

        def back():
            cls.bb.DATA, cls.bb.FILE_ROOT = old
        cls.addClassCleanup(back)

    def setUp(self):
        super().setUp()
        self.page.goto(self.site_url("/forms.html"))
        self.ready(self.page)
        self.tab = self.share(self.page)

    def op(self, op, **kw):
        return self.bb.send({"op": op, "tab": self.tab, "timeout": 10, **kw})

    def ok(self, op, **kw):
        r = self.op(op, **kw)
        self.assertTrue(r.get("ok"), r)
        return r["data"]

    def refused(self, why, op, **kw):
        r = self.op(op, **kw)
        self.assertFalse(r.get("ok"), r)
        self.assertIn(why, r["error"])

    def text(self, sel):
        return self.page.inner_text(sel)

    def test_fields(self):
        self.ok("fill", selector="#rname", value="Jan Kowalski")
        self.assertIn("state:Jan Kowalski", self.text("#rname-state"))
        self.ok("fill", selector="#rcover", value="Line one\nLine two")
        self.assertIn("state:17", self.text("#rcover-state"))
        self.ok("select", selector="#rlang", text="English")
        self.assertIn("state:en", self.text("#rlang-state"))
        self.ok("fill", selector="#ce", value="Hello Anna,\nthanks for the reply!")
        self.assertIn("thanks for the reply", self.text("#ce-mirror"))
        self.assertTrue(self.ok("radio", name="lvl", text="B2")["checked"])
        self.assertTrue(self.ok("check", selector="#agree")["checked"])
        self.ok("fill", selector="#ko", value="Backend Engineer")  # the model updates on keyup, blur writes the model back
        self.assertEqual((self.text("#ko-state"), self.page.input_value("#ko")), ("Backend Engineer", "Backend Engineer"))
        self.ok("fill", selector="#pw", value="hunter2")
        self.assertNotIn("hunter2", str(self.ok("snapshot")))  # a password is never read out
        self.assertEqual(self.errors, [])

    def test_choices(self):
        self.ok("select", selector="#combo", text="Maz")
        self.assertEqual(self.text("#combo-value"), "Mazovia")
        self.ok("select", selector="#react-select-9-input", text="Lower Silesia")
        self.assertEqual(self.text("#combo-value"), "Lower Silesia")
        self.refused("option not found", "select", selector="#combo", text="Atlantis")
        self.ok("select", selector="#skills", text="FastAPI")
        self.assertEqual(self.text("#skills-state"), "FastAPI")
        self.ok("select", selector="#skills", text="Python", free=True)  # no partial match
        self.assertEqual(self.text("#skills-state"), "free:Python")
        self.ok("select", selector="#skills", text="Kafka", free=True)
        self.assertEqual(self.text("#skills-state"), "free:Kafka")

    def test_send_is_refused(self):
        self.refused("refused", "click", selector="#send", nosend=True)  # nosend: the MCP server always sets it
        self.refused("refused", "click", text="Submit application", nosend=True)  # in the iframe
        self.assertEqual(self.text("#sent"), "0")
        self.ok("fill", selector="#skill", value="SQL")
        self.ok("click", text="ADD SKILL", nosend=True)  # a submit button that only adds a row
        self.assertIn("SQL;", self.text("#skills-added"))

    def test_upload_and_frames(self):
        self.ok("upload", selector="#cvfile", path="cv/cv.pdf")
        self.assertEqual(self.text("#cvname"), "cv.pdf 13")
        for path in ("secret.txt", "cv/../secret.txt"):
            self.assertFalse(self.op("upload", selector="#cvfile", path=path)["ok"])
        r = wait_for(lambda: (lambda x: x if x["ok"] else None)(self.op("fill", selector="#fname", value="Jan")))
        self.assertNotEqual(r.get("frame", "top"), "top", r)
        self.ok("upload", selector="#ffile", path="cv/cv.pdf")
        frame = next(f for f in self.page.frames if "forms_frame" in f.url)
        self.assertEqual((frame.input_value("#fname"), frame.inner_text("#ffname")), ("Jan", "cv.pdf"))
        self.assertIn("First name", self.ok("text", frame="localhost")["text"])  # a frame by a part of its URL
        self.assertTrue(self.ok("snapshot")["frames"][0]["elements"])

    def test_full_page_screenshot(self):
        d = self.ok("screenshot", fullPage=True)
        self.assertGreater(d["height"], self.VIEWPORT["height"])

    def test_notices(self):
        last = self.events_now()["last"]
        self.page.evaluate("""() => {
            document.querySelector('#noisy-wrap header').append(' Всего 0 уведомлений');
            document.getElementById('vjs-live').textContent = 'Unmute';
            document.getElementById('vjs-modal').textContent = 'This is a modal window. Caption settings';
            const h = document.createElement('div'); h.setAttribute('role', 'dialog'); h.style.display = 'none';
            h.textContent = 'Hidden dialog text'; document.getElementById('toast-zone').append(h);
            document.getElementById('noisy-live').textContent = 'Message saved';
            const t = document.createElement('div'); t.setAttribute('role', 'alert'); t.textContent = 'Visible toast: profile updated';
            document.getElementById('toast-zone').append(t); }""")
        texts = wait_for(lambda: " | ".join(e.get("text", "") for e in self.events_now(last)["events"] if e.get("type") == "dialog"), 10)
        self.assertIn("Message saved", texts)
        self.assertIn("profile updated", texts)
        for noise in ("Nav: Home", "Lorem ipsum", "Unmute", "Caption settings", "Hidden dialog"):
            self.assertNotIn(noise, texts)

    def events_now(self, since=0):
        return self.http("GET", f"http://127.0.0.1:{self.bport}/events?since={since}&all=1")

    def test_dock_takes_the_badge(self):
        """While the page has [data-cb-badge-dock] (the console's ⋮ menu) the badge is hidden and its controls are there."""
        shown = lambda: self.page.evaluate("() => { const b = document.querySelector('[data-cb-badge]'); return b ? getComputedStyle(b).display : ''; }")  # noqa: E731
        self.assertEqual(shown(), "block")
        self.page.evaluate("() => { const d = document.createElement('div'); d.id = 'dock'; d.setAttribute('data-cb-badge-dock', ''); document.body.prepend(d); }")
        self.assertTrue(wait_for(lambda: shown() == "none", 5), shown())
        self.assertIn("Забрать", self.badge_text(self.page))
        self.page.evaluate("() => document.getElementById('dock').remove()")
        self.assertTrue(wait_for(lambda: shown() == "block", 8), shown())
        time.sleep(0.2)
        self.assertEqual(self.errors, [])


if __name__ == "__main__":
    unittest.main()
