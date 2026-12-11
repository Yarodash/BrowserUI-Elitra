"""Cheap page scripts (docs/CHEAP_SCRIPTS.md), end to end in headless Chromium (Playwright), like tests/test_scenes.py.

  python -I tests/test_cheap_scripts.py [-v]          (skips when Playwright or a Chromium build is missing)

A throw-away bridge and a local SPA-like page (a «Show more» nav in a react-partial, a list of rows, a title) whose
parts are re-rendered from scratch by window.rerender(). Checks:
  - the header (// @name, @match, @auto, /* @css */) fills script_save; @auto only for a new script;
  - the panel kit: mount after an anchor found by text, kept there across re-renders; css; watch (also for new rows);
    patch / move restored on stop; listen / every / loop (paused while hidden, one still frame on reduced motion);
    a script that returns nothing but used the kit is «running», and its stop leaves nothing behind (elements,
    stylesheets, listeners, rAF loops, patched styles, moved rows);
  - a throwing kit callback becomes a note of its script (probe), the rest keeps working;
  - the `probe` op: counts, boxes, shown, text, css, script state; the MCP `mod` flow against this bridge;
  - a CDP clip at probe's doc coordinates is the element (the coordinates `mod` crops with).
"""
import base64
import importlib
import io
import json
import os
import pathlib
import sys
import tempfile
import threading
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tests"))
sys.path.insert(0, str(ROOT / "bridge"))
sys.path.insert(0, str(ROOT / "mcp"))
import elitra_bridge as bb  # noqa: E402
import test_scenes as ts  # noqa: E402  (its GM shim, instrumentation and site server)

PAGE = """<!doctype html><html><head><meta charset="utf-8"><title>SPA</title>
<style>body{margin:0;font:14px sans-serif} nav{width:300px;padding:8px;background:#eee} #rows li{height:20px}
#spacer{height:1600px}</style></head><body>
<h1 id="title">Dashboard</h1>
<div id="side"></div>
<ul id="rows"></ul>
<table class="F"><tbody><tr class="zA"><td>Akamai Technologies - Please complete your application</td></tr>
<tr class="zA"><td>Newsletter</td></tr><tr class="zA"><td>Request to Schedule HelloFresh Group Virtual Interview</td></tr></tbody></table>
<div id="spacer"></div><p id="far">far below</p>
<script>
window.rerender = (n) => {
  document.getElementById('side').innerHTML = '<react-partial><nav><a href="#">Repo A</a><button>Show more</button></nav></react-partial>';
  document.getElementById('rows').innerHTML = Array.from({length: n || 3}, (_, i) => '<li>row ' + (i + 1) + '</li>').join('');
};
rerender(3);
</script>
<script src="/shim.js"></script><script src="/userscript.js"></script>
</body></html>"""

KIT_SCRIPT = r"""// @name Kit test
// @match 127.0.0.1
// @auto
/* @css
#kit-box { width: 60px; height: 40px; background: rgb(255, 0, 0); }
*/
const anchor = () => panel.find('Show more', 'nav button')?.closest('react-partial');
const box = panel.mount('<div id="kit-box"><b>kit</b></div>', anchor, 'after');
panel.css`#kit-box b { color: rgb(0, 0, 255); }`;
panel.listen(window, 'resize', () => {});
panel.every(1000, () => {});
const cv = panel.mount(panel.canvas(50, 40), box, 'append');
panel.loop(() => { window.__frames = (window.__frames || 0) + 1; }, cv);
panel.watch('#rows li', (li) => { li.dataset.kit = '1'; return () => { delete li.dataset.kit; }; });
panel.patch('#title', { style: { color: 'rgb(0, 128, 0)' }, class: '+kit' });
panel.watch(() => panel.move(panel.find('row 1', '#rows li'), panel.find('row 3', '#rows li'), 'after'));
"""


class Site(ts.Site):
    def route(self, method):
        if self.path.split("?")[0] == "/spa.html":
            return self.send(200, PAGE.encode(), "text/html; charset=utf-8")
        return super().route(method)


@unittest.skipIf(ts.sync_playwright is None, "playwright / numpy / PIL not installed")
class CheapScriptsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.old = (bb.PAGE_SCRIPTS, bb.LOG_DIR, bb.EVENT_LOG)
        bb.PAGE_SCRIPTS = pathlib.Path(cls.tmp.name) / "page-scripts"
        bb.LOG_DIR = pathlib.Path(cls.tmp.name)
        bb.EVENT_LOG = bb.LOG_DIR / "bridge-events.jsonl"
        cls.bridge = bb.make_server(ts.free_port())
        threading.Thread(target=cls.bridge.serve_forever, daemon=True).start()
        Site.bridge_port = bb.PORT
        cls.site = ts.ThreadingHTTPServer(("127.0.0.1", ts.free_port()), Site)
        threading.Thread(target=cls.site.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.site.server_address[1]}/spa.html"
        cls.pw = ts.sync_playwright().start()
        try:
            cls.browser = cls.pw.chromium.launch()
        except Exception:  # noqa: BLE001  the Playwright build's own browser is missing: an installed one
            exe = sorted(ts.glob.glob(os.path.expandvars(r"%LOCALAPPDATA%\ms-playwright\chromium-*\chrome-win*\chrome.exe")))
            if not exe:
                cls.pw.stop()
                raise unittest.SkipTest("no Chromium for Playwright")
            cls.browser = cls.pw.chromium.launch(executable_path=exe[-1])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.site.shutdown()
        cls.bridge.shutdown()
        cls.bridge.server_close()
        bb.PAGE_SCRIPTS, bb.LOG_DIR, bb.EVENT_LOG = cls.old
        cls.tmp.cleanup()

    def setUp(self):
        for f in bb.PAGE_SCRIPTS.glob("*") if bb.PAGE_SCRIPTS.exists() else []:
            f.unlink()
        self.ctx = self.browser.new_context(viewport={"width": 900, "height": 600})
        self.ctx.add_init_script(ts.INSTRUMENT)
        self.page = self.ctx.new_page()
        self.errors = []
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.on("console", lambda m: self.errors.append(m.text) if m.type == "error" else None)

    def tearDown(self):
        self.ctx.close()

    def open(self, share=True):
        self.page.goto(self.url)
        self.page.wait_for_function("() => window.__cbRoots && window.__cbRoots.length > 0", timeout=10000)
        self.page.wait_for_timeout(500)
        if share:
            self.page.locator("button", has_text="Раздать вкладку").first.click()
            self.page.wait_for_timeout(1200)

    def wait_js(self, js, timeout=5000):
        self.page.wait_for_function(js, timeout=timeout)

    def op(self, **cmd):
        r = bb.send({"frame": "top", "timeout": 15, **cmd})
        self.assertTrue(r.get("ok"), r)
        return r["data"]

    def state(self):
        return self.page.evaluate("""() => ({
            box: document.querySelectorAll('#kit-box').length,
            boxAfterPartial: !!document.querySelector('react-partial + #kit-box'),
            canvas: document.querySelectorAll('#kit-box canvas').length,
            sheets: document.adoptedStyleSheets.length,
            listeners: window.__listeners.size, loops: window.__loops(),
            kitRows: document.querySelectorAll('#rows li[data-kit]').length,
            rows: [...document.querySelectorAll('#rows li')].map((e) => e.textContent).join(','),
            title: document.getElementById('title').style.color, titleClass: document.getElementById('title').className,
            bColor: document.querySelector('#kit-box b') ? getComputedStyle(document.querySelector('#kit-box b')).color : '',
            boxBg: document.querySelector('#kit-box') ? getComputedStyle(document.querySelector('#kit-box')).backgroundColor : '' })""")

    # ------------------------------------------------------------------------------------------------ header
    def test_1_header(self):
        h = bb.parse_header(KIT_SCRIPT)
        self.assertEqual((h["name"], h["match"], h["auto"]), ("Kit test", "127.0.0.1", True))
        self.assertIn("background: rgb(255, 0, 0)", h["css"])
        self.assertNotIn("@css", h["css"])
        self.assertEqual(bb.parse_header("const a = 1;\n// @name late"), {})  # the header ends at the first code line
        self.assertEqual(bb.parse_header("// @scene\nreturn 1;"), {"scene": True})
        self.assertEqual(bb.parse_header("// @auto off\n// @id x-y\n1;"), {"auto": False, "id": "x-y"})
        r = bb.save_script(code=KIT_SCRIPT, id="kit")
        self.assertTrue(r["ok"], r)
        self.assertEqual((r["script"]["name"], r["script"]["match"], r["script"]["auto"]), ("Kit test", ["127.0.0.1"], True))
        self.assertIn("rgb(255, 0, 0)", (bb.PAGE_SCRIPTS / "kit.css").read_text(encoding="utf-8"))
        bb.set_script_auto("kit", False)  # Yarik turned «авто» off: a re-save with // @auto keeps it off
        self.assertFalse(bb.save_script(code=KIT_SCRIPT, id="kit")["script"]["auto"])
        self.assertTrue(bb.save_script(code="// no header\nreturn 1;", id="kit")["ok"])  # no block: CSS kept
        self.assertTrue((bb.PAGE_SCRIPTS / "kit.css").exists())
        self.assertTrue(bb.save_script(code="/* @css */\nreturn 1;", id="kit")["ok"])  # an empty block removes it
        self.assertFalse((bb.PAGE_SCRIPTS / "kit.css").exists())

    # ------------------------------------------------------------------------------------------------ kit
    def test_2_kit_survives_rerender_and_cleans_up(self):
        self.assertTrue(bb.save_script(code="// @match 127.0.0.1\nreturn () => {};", id="noop")["ok"])
        self.assertTrue(bb.save_script(code=KIT_SCRIPT, id="kit", auto=False)["ok"])
        self.open()
        self.op(op="script", script="noop", action="run")  # the base: the runner is in the page, page ops have run
        self.op(op="script", script="noop", action="stop")
        self.page.wait_for_timeout(2500)
        base = self.state()
        d = self.op(op="script", script="kit", action="run", wait=8)
        self.assertEqual(d["state"], "running", d)  # returned nothing, but used the kit
        self.page.wait_for_timeout(400)
        st = self.state()
        self.assertEqual((st["box"], st["boxAfterPartial"], st["canvas"], st["kitRows"]), (1, True, 1, 3), st)
        self.assertEqual(st["sheets"], base["sheets"] + 1, st)
        self.assertEqual((st["title"], st["titleClass"], st["bColor"], st["boxBg"]), ("rgb(0, 128, 0)", "kit", "rgb(0, 0, 255)", "rgb(255, 0, 0)"), st)
        self.assertEqual(st["rows"], "row 2,row 3,row 1", st)  # moved after the third row
        self.assertGreaterEqual(st["loops"], 1, st)
        # the SPA re-renders the side bar and the rows: the box is put back after the new partial, new rows are watched
        self.page.evaluate("rerender(4)")
        self.page.wait_for_timeout(400)
        st = self.state()
        self.assertEqual((st["box"], st["boxAfterPartial"], st["kitRows"]), (1, True, 4), st)
        self.assertEqual(st["rows"], "row 2,row 3,row 1,row 4", st)
        # loop pauses while the canvas is off screen
        f0 = self.page.evaluate("window.__frames")
        self.page.evaluate("document.getElementById('kit-box').style.marginTop = '3000px'")
        self.page.wait_for_timeout(300)
        f1 = self.page.evaluate("window.__frames")
        self.page.wait_for_timeout(400)
        self.assertLessEqual(self.page.evaluate("window.__frames") - f1, 2, "the loop runs while off screen")
        self.assertGreater(f1, f0)
        # probe: DOM facts as text
        p = self.op(op="probe", selectors=["#kit-box", "#nope", "#title"], props=["color"], script="kit")
        box, nope, title = p["items"]
        self.assertEqual((box["n"], box["rect"][2:], box["shown"], box["inView"]), (1, [60, 40], True, False), box)
        self.assertEqual(nope["n"], 0)
        self.assertEqual((title["text"], title["css"]["color"]), ("Dashboard", "rgb(0, 128, 0)"), title)
        self.assertEqual(p["script"]["state"], "running")
        # stop: nothing left
        d = self.op(op="script", script="kit", action="stop")
        self.assertEqual(d["state"], "stopped")
        self.page.wait_for_timeout(2500)  # the agent cursor of the op settles; __loops() counts the last 0.5 s
        st = self.state()
        self.assertEqual((st["box"], st["sheets"], st["kitRows"], st["title"], st["titleClass"], st["loops"]),
                         (0, base["sheets"], 0, "", "", base["loops"]), (base, st))
        self.assertEqual(st["listeners"], base["listeners"], (base, st))
        self.assertEqual(st["rows"], "row 1,row 2,row 3,row 4", st)  # the moved row is back home
        self.assertEqual(self.errors, [])

    def test_3_errors_become_notes_and_reduced_motion(self):
        self.page.emulate_media(reduced_motion="reduce")
        code = ("// @match 127.0.0.1\n"
                "panel.loop((dt, t) => { window.__still = (window.__still || []).concat([[dt, t]]); });\n"
                "panel.watch('#rows li', (li) => { if (li.textContent === 'row 2') throw new Error('bad row'); li.dataset.ok = 1; });\n")
        self.assertTrue(bb.save_script(code=code, id="notes")["ok"])
        self.open()
        d = self.op(op="script", script="notes", action="run")
        self.assertEqual(d["state"], "running", d)
        self.page.wait_for_timeout(500)
        self.assertEqual(self.page.evaluate("window.__still"), [[0, 0]], "reduced motion: one still frame")
        p = self.op(op="probe", selectors=["#rows li[data-ok]"], script="notes")
        self.assertTrue(any("bad row" in n for n in p["script"].get("notes", [])), p)
        self.assertEqual(p["items"][0]["n"], 2, "a throwing watch callback stops only its own element")
        self.op(op="script", script="notes", action="stop")
        self.assertEqual([e for e in self.errors if "bad row" not in e], [])

    def test_4_late_registration_after_stop_is_undone(self):
        code = ("// @match 127.0.0.1\n"
                "await new Promise((r) => setTimeout(r, 1200));\n"
                "panel.mount('<i id=\"late\">late</i>');\n")
        self.assertTrue(bb.save_script(code=code, id="late")["ok"])
        self.open()
        self.op(op="script", script="late", action="run", wait=0)
        self.page.wait_for_timeout(200)
        self.op(op="script", script="late", action="stop")
        self.page.wait_for_timeout(1600)
        self.assertEqual(self.page.evaluate("document.querySelectorAll('#late').length"), 0)

    def test_4b_css_only_script(self):
        code = "// @name Hide rows\n// @match 127.0.0.1\n/* @css\n#rows { display: none !important; }\n*/\n"
        self.assertTrue(bb.save_script(code=code, id="css-only")["ok"])
        self.open()
        self.assertEqual(self.op(op="script", script="css-only", action="run")["state"], "running")  # on while its CSS is
        self.page.wait_for_timeout(300)
        self.assertEqual(self.page.evaluate("getComputedStyle(document.getElementById('rows')).display"), "none")
        self.op(op="script", script="css-only", action="stop")
        self.page.wait_for_timeout(300)
        self.assertEqual(self.page.evaluate("getComputedStyle(document.getElementById('rows')).display"), "block")

    def test_5_mcp_mod_flow_and_clip(self):
        mcp = importlib.import_module("browser_elitra_mcp")
        old = mcp._call
        mcp._call = lambda cmd: bb.send({k: v for k, v in cmd.items() if v is not None and v != ""})
        try:
            self.open()
            f = pathlib.Path(self.tmp.name) / "kit-mod.js"
            f.write_text(KIT_SCRIPT, encoding="utf-8")
            lines, png = mcp._mod(str(f), "", "", ["#kit-box", "#title"], True)
            text = "\n".join(lines)
            self.assertIn("saved kit-mod · 127.0.0.1 · auto", text)
            self.assertIn("run: running", text)
            self.assertIn("#kit-box: 1× · 60×40", text)
            self.assertIsNone(png)
        finally:
            mcp._call = old
        # the clip `mod` sends: probe's doc coordinates after scrolling the element into view, at any scroll position
        d = self.op(op="probe", selectors=["#far"], into="#far")
        it = d["items"][0]
        self.assertGreater(d["scroll"][1], 0, d)
        cdp = self.ctx.new_cdp_session(self.page)
        x, y = it["doc"]
        shot = cdp.send("Page.captureScreenshot", {"format": "png", "clip": {"x": x, "y": y, "width": it["rect"][2], "height": it["rect"][3], "scale": 1}})
        img = ts.Image.open(io.BytesIO(base64.b64decode(shot["data"]))).convert("L")
        dark = sum(1 for v in img.tobytes() if v < 128)
        self.assertGreater(dark, 10, "the clip shows the text of #far")
        self.op(op="script", script="kit-mod", action="stop")

    def test_6_rewritten_mods_run(self):
        """The mods rewritten with the kit (bridge/page_scripts/cheap/) on this page: aquarium after the «Show more»
        partial, the crab inside it (both back after a re-render), Gmail rows in Yarik's order; a stop undoes them."""
        src = ROOT / "bridge" / "page_scripts" / "cheap"
        for sid in ("github-aquarium", "github-aquarium-crab", "gmail-row-order"):
            r = bb.save_script(code=(src / f"{sid}.js").read_text(encoding="utf-8"), id=sid, match="127.0.0.1", auto=False)
            self.assertTrue(r["ok"], r)
        self.open()
        for sid in ("github-aquarium", "github-aquarium-crab", "gmail-row-order"):
            self.assertEqual(self.op(op="script", script=sid, action="run")["state"], "running", sid)
        self.page.wait_for_timeout(500)
        q = """() => ({ tank: !!document.querySelector('react-partial + #elitra-aquarium > canvas'),
            crab: !!document.querySelector('#elitra-aquarium > #elitra-crab svg'), eaten: document.querySelector('#elitra-aquarium')?.dataset.food,
            tankW: document.querySelector('#elitra-aquarium canvas')?.getBoundingClientRect().width,
            mail: [...document.querySelectorAll('table.F tr.zA')].map((e) => e.textContent.slice(0, 8)).join('|') })"""
        st = self.page.evaluate(q)
        self.assertEqual((st["tank"], st["crab"], st["eaten"]), (True, True, "0"), st)
        self.assertLess(st["tankW"], 291, st)
        self.assertEqual(st["mail"], "Akamai T|Request |Newslett", st)
        self.page.evaluate("rerender(3)")
        self.page.wait_for_timeout(500)
        st = self.page.evaluate(q)
        self.assertEqual((st["tank"], st["crab"]), (True, True), st)
        self.page.locator("#elitra-aquarium canvas").click()  # feeding still works (food falls, fish eat it)
        try:
            self.wait_js("() => { const d = document.querySelector('#elitra-aquarium').dataset; return d.food !== '0' || d.eaten !== '0'; }", 3000)
        except Exception as e:  # noqa: BLE001
            diag = self.page.evaluate("[window.__loops(), JSON.stringify(document.querySelector('#elitra-aquarium').dataset), document.hidden]")
            self.fail(f"no food after a click: {diag} {e}")
        for sid in ("github-aquarium-crab", "github-aquarium", "gmail-row-order"):
            self.op(op="script", script=sid, action="stop")
        self.page.wait_for_timeout(300)
        st = self.page.evaluate(q)
        self.assertEqual((st["tank"], st["crab"], st["mail"]), (False, False, "Akamai T|Newslett|Request "), st)
        self.assertEqual(self.errors, [])


if __name__ == "__main__":
    unittest.main()
