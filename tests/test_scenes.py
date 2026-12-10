"""Page-script scenes and concurrent page scripts, end to end in headless Chromium (Playwright).

  python -I tests/test_scenes.py [-v]          (skips when Playwright or a Chromium build is missing)

A throw-away bridge (another port, page scripts in a temp dir) and a local kinogo-like page (magenta header, green
side bar, white page, a player box with an iframe) that runs bridge/browser-elitra.user.js through a tiny GM_* shim.
Checks (see docs/SCENES.md):
  - scenes A -> B -> C switch by their buttons without a stop, and no frame between shows the page under them
    (CDP screencast frames: magenta / green / white pixels), swap timings come from __cbScenes.swaps;
  - a re-saved running scene is hot-swapped by itself (the tab polls /ping srev) and its panel.keep object survives;
  - 20 quick swaps leave no canvases, ghosts, rAF loops or listeners behind, and no console errors;
  - the real kinogo scenes (copies of data/page-scripts/kinogo-*.js, if present) switch castle -> explode -> scifi ->
    castle without the page showing;
  - five page scripts start concurrently (one slow, one throwing): the slow one does not hold up others or page ops,
    the error stays with its script, stopping one leaves the others running, a stop while starting undoes the setup.
Swap timings are printed (ELITRA_SCENES_REPORT=1 prints every swap).
"""
import glob
import http.client
import io
import json
import os
import pathlib
import socket
import sys
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "bridge"))
import elitra_bridge as bb  # noqa: E402

try:
    from playwright.sync_api import sync_playwright
    import numpy as np
    from PIL import Image
except ImportError:  # pragma: no cover
    sync_playwright = None

USERSCRIPT = pathlib.Path(os.environ.get("ELITRA_USERSCRIPT") or ROOT / "bridge" / "browser-elitra.user.js")  # another copy to test
REAL = pathlib.Path(os.environ.get("ELITRA_SCENES_SRC") or ROOT / "data" / "page-scripts")  # where the kinogo scenes are read from
REPORT = []


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


SHIM = r"""
(function () {
  const BRIDGE = 'http://127.0.0.1:8766';
  const attach = Element.prototype.attachShadow;
  window.__cbRoots = [];
  Element.prototype.attachShadow = function (init) { const r = attach.call(this, Object.assign({}, init, { mode: 'open' })); window.__cbRoots.push(r); return r; };
  window.GM_info = { script: { version: '0' } };
  window.GM_xmlhttpRequest = function (d) {
    const ac = new AbortController();
    let done = false;
    const finish = (fn, arg) => { if (done) return; done = true; clearTimeout(timer); if (fn) fn(arg); };
    const timer = d.timeout ? setTimeout(() => { ac.abort(); finish(d.ontimeout); }, d.timeout) : null;
    fetch(d.url.replace(BRIDGE, '/bridge'), { method: d.method, headers: d.headers, body: d.data, signal: ac.signal })
      .then(async (r) => finish(d.onload, { status: r.status, responseText: await r.text() }))
      .catch(() => finish(d.onerror));
    return { abort() { ac.abort(); finish(d.onabort); } };
  };
  window.GM_getTab = (cb) => setTimeout(() => cb(JSON.parse(sessionStorage.getItem('gm_tab') || '{}')), 0);
  window.GM_saveTab = (t) => sessionStorage.setItem('gm_tab', JSON.stringify(t));
  window.GM_getValue = (k, def) => { const v = localStorage.getItem('gm_' + k); return v == null ? def : JSON.parse(v); };
  window.GM_setValue = (k, v) => localStorage.setItem('gm_' + k, JSON.stringify(v));
  window.GM_openInTab = () => {};
  window.GM_addElement = (tag, attrs) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (k === 'textContent') e.textContent = v; else e.setAttribute(k, v); }
    (document.head || document.documentElement).appendChild(e);
    return e;
  };
  window.GM_addStyle = (css) => window.GM_addElement('style', { textContent: css });
  window.GM_addValueChangeListener = () => 0;
})();
"""

# what the test counts in the page: rAF callbacks per frame (= live loops), window/document listeners
INSTRUMENT = r"""
(() => {
  const raf = window.requestAnimationFrame.bind(window);
  const frames = window.__rafFrames = new Map();
  window.requestAnimationFrame = (cb) => raf((t) => { frames.set(t, (frames.get(t) || 0) + 1); if (frames.size > 400) frames.delete(frames.keys().next().value); cb(t); });
  // live loops = rAF callbacks per frame, over the frames of the last 0.5 s (none drawn: no loop)
  window.__loops = () => { const now = performance.now(); const v = [...frames].filter(([t]) => now - t < 500).map((x) => x[1]); v.sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : 0; };
  const live = window.__listeners = new Set();
  for (const target of [window, document]) {
    const add = target.addEventListener.bind(target), rem = target.removeEventListener.bind(target);
    const key = (type, fn, o) => (target === window ? 'w:' : 'd:') + type + ':' + (typeof o === 'boolean' ? o : !!(o && o.capture));
    const ids = new WeakMap(); let n = 0;
    const id = (fn) => { if (!ids.has(fn)) ids.set(fn, ++n); return ids.get(fn); };
    target.addEventListener = (type, fn, o) => { if (fn && !(o && o.once)) live.add(key(type, fn, o) + ':' + id(fn)); return add(type, fn, o); };
    target.removeEventListener = (type, fn, o) => { if (fn) live.delete(key(type, fn, o) + ':' + id(fn)); return rem(type, fn, o); };
  }
})();
"""

PAGE = """<!doctype html><html><head><meta charset="utf-8"><title>Тестовый фильм (2026) смотреть онлайн</title>
<style>
body{margin:0;background:#fff;font:14px/1.4 sans-serif;color:#000}
header{height:90px;background:#ff00ff;font:bold 40px sans-serif;padding:20px}
.side{position:absolute;left:0;top:130px;width:170px;height:700px;background:#00ff00}
main{margin-left:190px;padding:10px}
.js-player-container{position:relative;width:560px;height:315px;background:#111}
.js-player-container iframe{width:100%;height:100%;border:0;display:block}
.js-player-trailer{position:absolute;left:10px;bottom:10px}
.card{display:inline-block;width:150px;height:90px;margin:6px;background:#ff00ff}
</style></head><body>
<header>KINOGO</header><div class="side">меню<br>фильмы<br>сериалы</div>
<main><h1>Тестовый фильм (2026)</h1>
<div class="js-player-container"><iframe src="/player.html"></iframe><button class="js-player-trailer">Трейлер</button></div>
<p>Описание фильма. Описание фильма. Описание фильма.</p>
<div class="card"></div><div class="card"></div><div class="card"></div><div class="card"></div><div class="card"></div>
</main>
<script src="/shim.js"></script><script src="/userscript.js"></script>
</body></html>"""

PLAYER = """<!doctype html><html><body style="margin:0;background:#223"><canvas id=c width=320 height=180 style="width:100%;height:100%"></canvas>
<script>const g=c.getContext('2d');(function f(t){g.fillStyle='#223';g.fillRect(0,0,320,180);g.fillStyle='#8899aa';g.fillRect((t/10)%320,60,40,60);requestAnimationFrame(f)})(0)</script></body></html>"""


class Site(BaseHTTPRequestHandler):
    bridge_port = 0

    def log_message(self, *a):
        pass

    def send(self, code, body, ctype):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.route("GET")

    def do_POST(self):
        self.route("POST")

    def route(self, method):
        if self.path.startswith("/bridge/"):
            n = int(self.headers.get("Content-Length") or 0)
            body = self.rfile.read(n) if n else None
            conn = http.client.HTTPConnection("127.0.0.1", self.bridge_port, timeout=40)
            hdr = {k: v for k, v in self.headers.items() if k.lower() in ("x-claude-bridge", "content-type", "x-claude-page-script")}
            hdr["Host"] = f"127.0.0.1:{self.bridge_port}"
            try:
                conn.request(method, self.path[len("/bridge"):], body=body, headers=hdr)
                r = conn.getresponse()
                return self.send(r.status, r.read(), r.getheader("Content-Type") or "application/json")
            except OSError as e:
                return self.send(502, json.dumps({"error": str(e)}).encode(), "application/json")
        path = self.path.split("?")[0]
        if path in ("/", "/film.html"):
            return self.send(200, PAGE.encode(), "text/html; charset=utf-8")
        if path == "/favicon.ico":
            return self.send(204, b"", "image/x-icon")
        if path == "/player.html":
            return self.send(200, PLAYER.encode(), "text/html; charset=utf-8")
        if path == "/shim.js":
            return self.send(200, SHIM.encode(), "text/javascript; charset=utf-8")
        if path == "/userscript.js":
            return self.send(200, USERSCRIPT.read_bytes(), "text/javascript; charset=utf-8")
        self.send(404, b"no", "text/plain")


def synth_scene(color, ver=1, legacy=False):
    """A test scene: an opaque stage (its colour), a canvas drawn every frame, a listener, a timer, a kept object.
    legacy: the old contract (returns an undo function, its own rAF loop)."""
    loop = ("let raf = 0; const tick = (t) => { g.fillStyle = `hsl(${(t / 10) % 360} 60% 50%)`; g.fillRect(0, 0, 64, 64); raf = requestAnimationFrame(tick); }; raf = requestAnimationFrame(tick);"
            if legacy else "")
    stop = "removeEventListener('mousemove', onMove, true); clearInterval(timer); a.cancel(); st.remove(); delete document.documentElement.dataset.scene;"
    ret = (f"return () => {{ cancelAnimationFrame(raf); {stop} }};" if legacy else
           f"return {{ update(dt, t) {{ g.fillStyle = `hsl(${{(t * 90) % 360}} 60% 50%)`; g.fillRect(0, 0, 64, 64); }}, dispose(info) {{ window.__disposeInfo = info; {stop} }} }};")
    return f"""
const SW = panel.scene && panel.scene.from;
const st = document.createElement('div');
st.style.cssText = 'position:fixed;inset:0;z-index:2147482999;background:{color};opacity:0;pointer-events:none';
const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
cv.style.cssText = 'position:absolute;left:30px;top:30px;width:64px;height:64px';
st.appendChild(cv); document.body.appendChild(st);
const a = st.animate([{{ opacity: 0 }}, {{ opacity: 1 }}], {{ duration: 600, fill: 'forwards' }});
if (SW) a.finish();
const obj = panel.keep('obj', () => ({{ born: Math.random(), made: (window.__made = (window.__made || 0) + 1) }}), 'v1');
(window.__seen = window.__seen || []).push([panel.id, {ver}, obj.born]);
window.__ver = Object.assign(window.__ver || {{}}, {{ [panel.id]: {ver} }});
const g = cv.getContext('2d');
const onMove = () => {{}}; addEventListener('mousemove', onMove, true);
const timer = setInterval(() => {{}}, 1000);
document.documentElement.dataset.scene = panel.id;
{loop}
{ret}
"""


def conc_script(kind):
    attr = f"document.documentElement.setAttribute('data-c-{kind}', '1');"
    undo = f"return () => document.documentElement.removeAttribute('data-c-{kind}');"
    return {
        "fast1": f"{attr} {undo}",
        "fast2": f"await new Promise(r => setTimeout(r, 50)); {attr} {undo}",
        "slow": f"await new Promise(r => setTimeout(r, 5000)); {attr} window.__slowSetups = (window.__slowSetups || 0) + 1; {undo}",
        "boom": "await new Promise(r => setTimeout(r, 100)); throw new Error('boom on purpose');",
        "slots": f"panel.on('ping', () => {{}}); {attr} {undo}",
    }[kind]


@unittest.skipIf(sync_playwright is None, "playwright / numpy / PIL not installed")
class ScenesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        exe = sorted(glob.glob(os.path.expandvars(r"%LOCALAPPDATA%\ms-playwright\chromium-*\chrome-win*\chrome.exe")))
        cls.tmp = tempfile.TemporaryDirectory()
        cls.old = (bb.PAGE_SCRIPTS, bb.LOG_DIR, bb.EVENT_LOG)
        bb.PAGE_SCRIPTS = pathlib.Path(cls.tmp.name) / "page-scripts"
        bb.LOG_DIR = pathlib.Path(cls.tmp.name)
        bb.EVENT_LOG = bb.LOG_DIR / "bridge-events.jsonl"
        cls.bridge = bb.make_server(free_port())
        threading.Thread(target=cls.bridge.serve_forever, daemon=True).start()
        Site.bridge_port = bb.PORT
        cls.site = ThreadingHTTPServer(("127.0.0.1", free_port()), Site)
        threading.Thread(target=cls.site.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.site.server_address[1]}/film.html"
        cls.pw = sync_playwright().start()
        kw = {"args": ["--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"]}
        try:
            cls.browser = cls.pw.chromium.launch(**kw)
        except Exception:  # noqa: BLE001  the Playwright build's own browser is missing: an installed one
            if not exe:
                cls.pw.stop()
                raise unittest.SkipTest("no Chromium for Playwright")
            cls.browser = cls.pw.chromium.launch(executable_path=exe[-1], **kw)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.site.shutdown()
        cls.bridge.shutdown()
        cls.bridge.server_close()
        bb.PAGE_SCRIPTS, bb.LOG_DIR, bb.EVENT_LOG = cls.old
        cls.tmp.cleanup()
        if REPORT:
            print("\nswap timings (ms):")
            for line in REPORT:
                print("  " + line)

    def setUp(self):
        for f in bb.PAGE_SCRIPTS.glob("*") if bb.PAGE_SCRIPTS.exists() else []:
            f.unlink()
        self.ctx = self.browser.new_context(viewport={"width": 960, "height": 540})
        self.ctx.add_init_script(INSTRUMENT)
        self.page = self.ctx.new_page()
        self.errors = []
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.on("console", lambda m: self.errors.append(m.text) if m.type == "error" else None)
        self.frames = []
        self.cdp = self.ctx.new_cdp_session(self.page)
        self.cdp.on("Page.screencastFrame", self._frame)

    def tearDown(self):
        self.ctx.close()

    # ---------------------------------------------------------------- helpers
    def _frame(self, f):
        self.frames.append((f["metadata"]["timestamp"], f["data"]))
        try:
            self.cdp.send("Page.screencastFrameAck", {"sessionId": f["sessionId"]})
        except Exception:  # noqa: BLE001
            pass

    def save(self, sid, code, widgets=None, auto=False, scene=False):
        r = bb.save_script(sid, "127.0.0.1", code, id=sid, auto=auto, scene=scene,
                           widgets=json.dumps(widgets) if widgets is not None else None)
        self.assertTrue(r["ok"], r)

    def open(self):
        self.page.goto(self.url)
        self.page.wait_for_function("() => window.__cbRoots && window.__cbRoots.length > 0", timeout=10000)
        self.page.wait_for_timeout(600)

    def click(self, label):
        self.page.locator("button", has_text=label).first.click()

    def wait(self, js, timeout=10000):
        self.page.wait_for_function(js, timeout=timeout)

    def record(self, fn, seconds):
        """Screencast frames while fn() runs and `seconds` after; returns [(t from start, page-visible fraction)]."""
        self.frames = []
        self.cdp.send("Page.startScreencast", {"format": "png", "maxWidth": 480, "maxHeight": 270, "everyNthFrame": 1})
        self.page.wait_for_timeout(300)
        t0 = self.page.evaluate("Date.now() / 1000")
        fn()
        self.page.wait_for_timeout(int(seconds * 1000))
        self.cdp.send("Page.stopScreencast")
        out = []
        for ts, data in self.frames:
            if ts < t0 - 0.02:
                continue
            import base64
            a = np.asarray(Image.open(io.BytesIO(base64.b64decode(data))).convert("RGB")).astype(int)
            r, g, b = a[..., 0], a[..., 1], a[..., 2]
            page = ((r > 200) & (g < 90) & (b > 200)) | ((r < 90) & (g > 200) & (b < 90)) | ((r > 235) & (g > 235) & (b > 235))
            out.append((round(ts - t0, 3), float(page.mean())))
        return out

    def assert_hidden(self, frames, what, limit=0.02):
        self.assertTrue(frames, f"{what}: no frames captured")
        worst = max(frames, key=lambda x: x[1])
        self.assertLess(worst[1], limit, f"{what}: the page showed through at +{worst[0]}s ({worst[1]:.1%}); frames {frames[:40]}")

    def swaps(self):
        return self.page.evaluate("() => (window.__cbScenes && window.__cbScenes.swaps) || []")

    def report(self, what, sw):
        REPORT.append(f"{what}: dispose {sw['disposeMs']} (snapshot {sw['snapMs']}), setup {sw['setupMs']}, first frame at {sw['firstFrameMs']}, ghost ({sw['ghostEls']} layers) gone at {sw['doneMs']}")

    def leaks(self):
        return self.page.evaluate("""() => ({
            canvases: document.querySelectorAll('canvas').length,
            ghosts: document.querySelectorAll('[data-cb-ghost]').length,
            loops: window.__loops(), listeners: window.__listeners.size,
            stages: [...document.body.children].filter((e) => e.style.position === 'fixed' && e.style.zIndex === '2147482999').length })""")

    # ---------------------------------------------------------------- tests
    def test_1_switch_without_stop_no_blank_frame(self):
        w = lambda label: [{"type": "button", "label": label, "do": "toggle"}]  # noqa: E731
        self.save("scene-a", synth_scene("#203a8c"), w("A-scene"), scene=True)
        self.save("scene-b", synth_scene("#8c2030"), w("B-scene"), scene=True)
        self.save("scene-c", "// @scene\n" + synth_scene("#6a5a10", legacy=True), w("C-scene"))  # the marker, old contract
        self.open()
        frames = self.record(lambda: self.click("A-scene"), 1.2)
        self.assertGreater(max(f[1] for f in frames[:2]), 0.2, "the page is visible before the first scene")  # sanity of the detector
        self.wait("() => document.documentElement.dataset.scene === 'scene-a'")
        self.page.wait_for_timeout(500)
        base = self.leaks()  # one scene up (the runner exists now)
        for label, sid in (("B-scene", "scene-b"), ("C-scene", "scene-c"), ("A-scene", "scene-a")):
            frames = self.record(lambda: self.click(label), 1.3)
            self.wait(f"() => document.documentElement.dataset.scene === '{sid}'")
            self.assert_hidden(frames, f"swap to {sid}")
            sw = self.swaps()[-1]
            self.assertEqual(sw["to"], sid)
            self.report(f"{sw['from']} -> {sid}", sw)
        self.assertEqual(self.page.evaluate("window.__disposeInfo.swap"), "scene-c")  # dispose(info) of a contract scene
        self.page.wait_for_timeout(1200)
        st = self.leaks()
        self.assertEqual(st["ghosts"], 0)
        self.assertEqual(st["stages"], 1)
        # 20 quick swaps, then nothing left behind
        order = ["B-scene", "C-scene", "A-scene"]
        for i in range(20):
            self.click(order[i % 3])
            self.page.wait_for_timeout(250)
        self.page.wait_for_timeout(2000)
        st = self.leaks()
        sid = {"A-scene": "scene-a", "B-scene": "scene-b", "C-scene": "scene-c"}[order[19 % 3]]
        self.assertEqual(self.page.evaluate("document.documentElement.dataset.scene"), sid)
        self.assertEqual(st["ghosts"], 0, st)
        self.assertEqual(st["stages"], 1, st)
        self.assertEqual(st["canvases"], base["canvases"], (base, st))
        self.assertEqual(st["listeners"], base["listeners"], (base, st))
        self.assertLessEqual(st["loops"], base["loops"], (base, st))  # one loop: the host's (or C's own)
        self.assertEqual(self.page.evaluate("window.__made"), 3, "panel.keep: one object per scene, reused by every swap back")
        self.assertEqual(self.errors, [])
        self.click(order[19 % 3])  # ■: a plain stop shows the page again, nothing left
        self.page.wait_for_timeout(800)
        st = self.leaks()
        self.assertEqual((st["stages"], st["canvases"], st["ghosts"], st["loops"]), (0, 0, 0, 0), st)
        self.assertEqual(st["listeners"], base["listeners"] - 1, (base, st))

    def test_2_hot_update_keeps_objects(self):
        self.save("scene-hot", synth_scene("#203a8c", ver=1), [{"type": "button", "label": "HOT", "do": "toggle"}], scene=True)
        self.open()
        self.click("HOT")
        self.wait("() => window.__ver && window.__ver['scene-hot'] === 1")
        self.page.wait_for_timeout(800)
        def resave():  # noqa: E306  a Claude session re-saves the scene (script_save)
            self.save("scene-hot", synth_scene("#2a4a9c", ver=2), scene=True)
        frames = self.record(resave, 4.5)   # the tab polls /ping every 2 s
        self.wait("() => window.__ver['scene-hot'] === 2", 8000)
        self.page.wait_for_timeout(1000)
        self.assert_hidden(frames, "hot update")
        seen = self.page.evaluate("window.__seen")
        self.assertEqual([s[1] for s in seen], [1, 2])
        self.assertEqual(seen[0][2], seen[1][2], "the kept object is the same one after the hot update")
        self.assertEqual(self.page.evaluate("window.__made"), 1)
        sw = self.swaps()[-1]
        self.assertTrue(sw["hot"])
        self.report("hot update scene-hot", sw)
        self.assertEqual(self.leaks()["ghosts"], 0)
        self.assertEqual(self.errors, [])

    def test_3_real_kinogo_scenes(self):
        ids = ["kinogo-castle", "kinogo-explode", "kinogo-scifi"]
        if not all((REAL / f"{i}.js").exists() for i in ids):
            self.skipTest("no kinogo scenes in data/page-scripts")
        index = {d["id"]: d for d in json.loads((ROOT / "data" / "page-scripts" / "index.json").read_text(encoding="utf-8"))}
        for i in ids:
            d = index[i]
            self.save(i, (REAL / f"{i}.js").read_text(encoding="utf-8"), d.get("widgets"), auto=d.get("auto", False))
        self.page.set_viewport_size({"width": 960, "height": 540})
        self.open()
        self.click("Замок")
        self.wait("() => !!document.querySelector('.js-player-container[style*=fixed]')")
        self.page.wait_for_timeout(6500)  # the castle's intro
        scifi_ok = self.page.evaluate("!!document.createElement('canvas').getContext('webgl2')")
        steps = [("Плеер в центр", "kinogo-explode"), ("Командный зал", "kinogo-scifi"), ("Замок", "kinogo-castle")]
        for label, sid in steps:
            if sid == "kinogo-scifi" and not scifi_ok:
                continue
            frames = self.record(lambda: self.click(label), 2.5 if sid != "kinogo-scifi" else 6)
            self.assert_hidden(frames, f"kinogo swap to {sid}", limit=0.03)
            sw = self.swaps()[-1]
            self.assertEqual(sw["to"], sid, self.swaps())
            self.report(f"kinogo {sw['from']} -> {sid}", sw)
            self.page.wait_for_timeout(1500)
        self.assertEqual(self.leaks()["ghosts"], 0)
        bad = [e for e in self.errors if "panel.frame" not in e]
        self.assertEqual(bad, [])

    def test_4_concurrent_scripts(self):
        kinds = ["fast1", "fast2", "slow", "boom", "slots"]
        for k in kinds:
            self.save("c-" + k, conc_script(k), [{"type": "run", "label": k}])
        self.open()
        self.click("Раздать вкладку")
        self.page.wait_for_timeout(1500)
        results, t0 = {}, time.time()

        def run(k):
            results[k] = bb.send({"op": "script", "script": "c-" + k, "action": "run", "frame": "top", "timeout": 10, "wait": 0})

        threads = [threading.Thread(target=run, args=(k,)) for k in kinds]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        took = time.time() - t0
        self.assertLess(took, 4, f"5 starts with wait=0 took {took:.1f}s: {results}")
        self.assertEqual(results["slow"]["data"]["state"], "starting", results["slow"])
        t1 = time.time()
        r = bb.send({"op": "text", "selector": "h1", "frame": "top", "timeout": 10})
        self.assertTrue(r["ok"] and "Тестовый" in r["data"]["text"], r)
        self.assertLess(time.time() - t1, 3, "a page op waited for the slow setup")
        self.wait("() => document.documentElement.hasAttribute('data-c-fast1') && document.documentElement.hasAttribute('data-c-fast2') && document.documentElement.hasAttribute('data-c-slots')", 4000)
        self.assertFalse(self.page.evaluate("document.documentElement.hasAttribute('data-c-slow')"))
        marks = lambda: self.page.evaluate("() => window.__cbRoots.flatMap((r) => [...r.querySelectorAll('[data-cb-state]')].map((e) => e.getAttribute('data-cb-state') + ':' + e.title))")  # noqa: E731
        self.wait("() => window.__cbRoots.some((r) => r.querySelector('[data-cb-state=error]'))", 4000)  # boom throws after 0.1 s
        m = marks()
        self.assertTrue(any(x.startswith("starting:«c-slow»") for x in m), m)
        self.assertTrue(any(x.startswith("error:«c-boom»") and "boom on purpose" in x for x in m), m)
        self.wait("() => document.documentElement.hasAttribute('data-c-slow')", 8000)
        self.page.wait_for_timeout(300)
        self.assertFalse(any(x.startswith("starting:") for x in marks()), marks())
        r = bb.send({"op": "script", "script": "c-fast1", "action": "stop", "frame": "top", "timeout": 10})
        self.assertEqual(r["data"]["state"], "stopped", r)
        self.page.wait_for_timeout(300)
        on = self.page.evaluate("() => ['fast1', 'fast2', 'slow', 'slots'].map((k) => document.documentElement.hasAttribute('data-c-' + k))")
        self.assertEqual(on, [False, True, True, True])
        # default wait: a run answers once the setup is over
        r = bb.send({"op": "script", "script": "c-fast1", "action": "run", "frame": "top", "timeout": 10})
        self.assertEqual(r["data"]["state"], "running", r)
        # a stop while the slow one is (re)starting: its setup is undone when it finishes, nothing stays
        bb.send({"op": "script", "script": "c-slow", "action": "run", "frame": "top", "timeout": 10, "wait": 0})
        self.page.wait_for_timeout(300)
        bb.send({"op": "script", "script": "c-slow", "action": "stop", "frame": "top", "timeout": 10})
        self.page.wait_for_timeout(6000)
        self.assertFalse(self.page.evaluate("document.documentElement.hasAttribute('data-c-slow')"))
        self.assertEqual(self.page.evaluate("window.__slowSetups"), 2)
        bad = [e for e in self.errors if "boom on purpose" not in e]
        self.assertEqual(bad, [])


if __name__ == "__main__":
    unittest.main()
