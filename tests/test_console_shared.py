"""One Elitra console for all tabs, a binding per tab. Run: python -I tests/test_console_shared.py  (Python Playwright, like
tests/cursor_lab; headless Chromium).

Starts a COPY of server.py hosting a copy of the bridge (own data dir, home and free ports: the live 8790 / 8766 are not
touched), deploys the console page script built from this checkout (ui/App.jsx + browser/store.js + browser/mount.js) into
that bridge, and opens two tabs on two different origins (127.0.0.1 and localhost of a small test site) that run the real
userscript (bridge/browser-elitra.user.js) under a GM_* shim whose storage is shared by all tabs, like Tampermonkey's.
Checks:
  - the console's window (open / closed, place and size) and the viewed session are per browser tab (userscript 3.28+): another
    tab neither opens, moves nor closes the window and does not switch the session; a tab opened with Ctrl+T starts from the
    last choice, one opened from a tab by a click takes that tab's settings; they survive a reload; nothing of it in the
    sites' localStorage;
  - the console shows the chat in a tab that is bound to no session, and its right-click menu (writing) works there too;
  - 🔗 binds one tab to a session (that session gets «чекни вкладку tX», the other tab stays unbound), binding it to another
    session releases the first one («отпусти вкладку tX»), «Отвязать» releases it and takes the tab back; the button and the
    console's top line wear the bound session's colour;
  - the binding works both ways in the bridge (userscript 3.26+): the bound session's ops without `tab` reach that tab, the
    other session's are refused (409, naming the owner), after a re-bind the other way round; ops without a session id
    work on any tab;
  - 🔔 switches this tab's events off / on on the server (/api/user_events?tab=), the other tab's stay on.
"""
import http.client
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORK = Path(tempfile.mkdtemp(prefix="elitra-console-shared-"))
A, B = "aaaaaaaa-1111-4000-8000-00000000000a", "bbbbbbbb-2222-4000-8000-00000000000b"
HDR = {"X-Claude-Page-Script": "1", "Content-Type": "application/json"}

# ---------------------------------------------------------------------------------------------- the GM_* shim
# Tampermonkey's storage is one for every site: here it lives on the test site (/gm/values, same path on both origins);
# a change made by one tab reaches the others' GM_addValueChangeListener within ~200 ms. GM_getTab / GM_saveTab keep one
# object per test tab (window.__gmTab, set per Playwright page). Requests to 127.0.0.1:8766 / 8790 (the userscript's
# bridge and Elitra) go through the site's /bridge/ and /elitra/ proxies (same origin, no CORS).
SHIM = r"""
(function () {
  const me = Math.random().toString(36).slice(2);
  const sx = (m, u, b) => { const x = new XMLHttpRequest(); x.open(m, u, false); if (b != null) x.setRequestHeader('Content-Type', 'application/json'); x.send(b == null ? null : b); return x.status === 200 ? JSON.parse(x.responseText) : null; };
  const snap = sx('GET', '/gm/values') || { rev: 0, values: {} };
  const vals = snap.values; let rev = snap.rev;
  const ls = {}; let lid = 0;
  const copy = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const fire = (k, o, n, remote) => { for (const l of Object.values(ls)) if (l.k === k) { try { l.fn(k, o, n, remote); } catch (e) { console.error(e); } } };
  window.GM_getValue = (k, d) => (k in vals ? copy(vals[k]) : d);
  window.GM_setValue = (k, v) => { const o = vals[k]; vals[k] = copy(v); sx('POST', '/gm/values', JSON.stringify({ k, v, by: me })); fire(k, o, copy(v), false); };
  window.GM_addValueChangeListener = (k, fn) => { ls[++lid] = { k, fn }; return lid; };
  setInterval(async () => {
    try {
      const r = await (await fetch('/gm/values?since=' + rev + '&me=' + me)).json();
      rev = r.rev;
      for (const [k, v] of Object.entries(r.changed)) { const o = vals[k]; vals[k] = v; fire(k, o, copy(v), true); }
    } catch (e) { /* the page is going away */ }
  }, 200);
  const TAB = () => window.__gmTab || 'nokey';  // the page's own init script (it runs after this one)
  window.GM_getTab = (cb) => { fetch('/gm/tab?k=' + TAB()).then((r) => r.json()).then(cb, () => cb({})); };
  window.GM_saveTab = (t) => { sx('POST', '/gm/tab?k=' + TAB(), JSON.stringify(t)); };
  const attach = Element.prototype.attachShadow;  // closed shadow roots open: the test can look into the badge
  Element.prototype.attachShadow = function (init) { return attach.call(this, Object.assign({}, init, { mode: 'open' })); };
  window.GM_xmlhttpRequest = function (d) {
    const ac = new AbortController();
    let done = false;
    const finish = (fn, arg) => { if (done) return; done = true; clearTimeout(timer); if (fn) fn(arg); };
    const timer = d.timeout ? setTimeout(() => { ac.abort(); finish(d.ontimeout); }, d.timeout) : null;
    const url = d.url.replace('http://127.0.0.1:8766', '/bridge').replace('http://127.0.0.1:8790', '/elitra');
    fetch(url, { method: d.method, headers: d.headers, body: d.data, signal: ac.signal })
      .then(async (r) => { const t = await r.text(); finish(d.onload, { status: r.status, responseText: t, response: t }); })
      .catch(() => finish(d.onerror));
    return { abort() { ac.abort(); finish(d.onabort); } };
  };
  window.GM_addElement = function (a, b, c) {
    const parent = typeof a === 'string' ? (document.head || document.documentElement) : a;
    const tag = typeof a === 'string' ? a : b, attrs = (typeof a === 'string' ? b : c) || {};
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (k === 'textContent') e.textContent = v; else e.setAttribute(k, v); }
    parent.appendChild(e);
    return e;
  };
  window.GM_addStyle = (css) => window.GM_addElement('style', { textContent: css });
  // a tab of its own (window.open's popup would get no init scripts here): the test opens the url (GM["opened"])
  window.GM_openInTab = (url) => { sx('POST', '/gm/open', JSON.stringify({ url: new URL(url, location.href).href })); };
})();
"""

GM = {"rev": 0, "values": {}, "tabs": {}, "opened": [], "lock": threading.Lock()}
PAGE = """<!doctype html><html><head><meta charset="utf-8"><title>{name}</title></head>
<body style="font:14px sans-serif;margin:40px"><h1>{name}</h1><p>Тестовая страница {name}.</p><button id="b">кнопка {name}</button></body></html>"""


class QuietServer(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):  # a page that navigates away aborts its held long poll: not an error
        pass


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def wait_for(cond, seconds, step=0.1):
    end = time.time() + seconds
    while time.time() < end:
        try:
            if cond():
                return True
        except Exception:  # noqa: BLE001 - the page is navigating
            pass
        time.sleep(step)
    return cond()


class Site(BaseHTTPRequestHandler):
    bport = eport = 0

    def log_message(self, *a):
        pass

    def send(self, code, body, ctype="application/json"):
        body = body if isinstance(body, bytes) else body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.route("GET")

    def do_POST(self):
        self.route("POST")

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(n) if n else b""

    def route(self, method):
        path, _, qs = self.path.partition("?")
        q = dict(p.split("=", 1) for p in qs.split("&") if "=" in p)
        if path.startswith("/bridge/") or path.startswith("/elitra/"):
            port = self.bport if path.startswith("/bridge/") else self.eport
            target = self.path.split("/", 2)[2]
            hdr = {k: v for k, v in self.headers.items() if k.lower() in ("content-type", "x-claude-bridge", "x-claude-page-script")}
            try:
                c = http.client.HTTPConnection("127.0.0.1", port, timeout=40)
                c.request(method, "/" + target, body=self.body() if method == "POST" else None, headers=hdr)
                r = c.getresponse()
                data = r.read()
                return self.send(r.status, data, r.getheader("Content-Type") or "application/json")
            except OSError as e:
                return self.send(502, json.dumps({"error": str(e)}))
        if path == "/gm/values":
            with GM["lock"]:
                if method == "POST":
                    d = json.loads(self.body())
                    GM["rev"] += 1
                    GM["values"][d["k"]] = {"v": d["v"], "rev": GM["rev"], "by": d.get("by")}
                    return self.send(200, json.dumps({"rev": GM["rev"]}))
                if "since" in q:
                    since, me = int(q["since"]), q.get("me")
                    changed = {k: x["v"] for k, x in GM["values"].items() if x["rev"] > since and x["by"] != me}
                    return self.send(200, json.dumps({"rev": GM["rev"], "changed": changed}))
                return self.send(200, json.dumps({"rev": GM["rev"], "values": {k: x["v"] for k, x in GM["values"].items()}}))
        if path == "/gm/tab":
            with GM["lock"]:
                if method == "POST":
                    GM["tabs"][q.get("k", "")] = json.loads(self.body() or b"{}")
                    return self.send(200, "{}")
                return self.send(200, json.dumps(GM["tabs"].get(q.get("k", ""), {})))
        if path == "/gm/open" and method == "POST":  # GM_openInTab: the test opens it as a real tab (see open_tab)
            with GM["lock"]:
                GM["opened"].append(json.loads(self.body())["url"])
            return self.send(200, "{}")
        if path.startswith("/p/"):
            return self.send(200, PAGE.format(name=path[3:]), "text/html; charset=utf-8")
        return self.send(404, "{}")


def build_page_script():
    """The console page script as build.py makes it, but into the temp dir (the checkout's browser/dist is not touched)."""
    out = WORK / "ui.js"
    js = ("import('esbuild').then(({build}) => build({entryPoints: [process.argv[1]], outfile: process.argv[2], bundle: true,"
          " format: 'iife', globalName: 'ElitraUI', jsx: 'automatic', minify: true, target: 'es2020',"
          " define: {'process.env.NODE_ENV': '\"production\"'}, logLevel: 'error'})).catch(() => process.exit(1));")
    subprocess.run(["node", "-e", js, str(ROOT / "browser" / "entry.jsx"), str(out)], cwd=ROOT, check=True)
    return "const ELITRA_BUILD = \"test\";\n" + out.read_text(encoding="utf-8") + "\n" + (ROOT / "browser" / "mount.js").read_text(encoding="utf-8")


def chromium(p):
    try:
        return p.chromium.launch()
    except Exception:  # noqa: BLE001 - Python Playwright newer than the downloaded browser: the newest one in its cache
        import glob
        base = Path(os.environ.get("PLAYWRIGHT_BROWSERS_PATH") or Path.home() / "AppData/Local/ms-playwright")
        cands = sorted(glob.glob(str(base / "chromium-*" / "chrome-*" / "chrome.exe")), key=lambda x: int(re.search(r"chromium-(\d+)", x).group(1)), reverse=True)
        return p.chromium.launch(executable_path=cands[0])


class SharedConsole(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = WORK / "srv"
        (cls.dir / "bridge").mkdir(parents=True)
        (cls.dir / "mcp").mkdir()
        (cls.dir / "ui").mkdir()
        for f in ("server.py", "pdf_viewer.py", "bridge/elitra_bridge.py", "mcp/tab_events.py", "ui/App.jsx"):  # App.jsx: the CSS
            shutil.copy(ROOT / f, cls.dir / f)
        shutil.copytree(ROOT / "ui" / "themes", cls.dir / "ui" / "themes")
        home = WORK / "home"
        (home / ".claude" / "projects" / "D--x").mkdir(parents=True)
        cls.folder = str(WORK / "proj-a")
        os.makedirs(cls.folder)
        os.makedirs(WORK / "proj-b")
        cls.port, cls.bport = free_port(), free_port()
        cls.env = dict(os.environ, ELITRA_PORT=str(cls.port), ELITRA_BRIDGE_PORT=str(cls.bport), ELITRA_NO_WATCH="1",
                       ELITRA_NO_CRON="1", USERPROFILE=str(home), HOME=str(home))
        cls.env.pop("ELITRA_NO_BRIDGE", None)
        cls.proc = subprocess.Popen([sys.executable, "-u", str(cls.dir / "server.py")], cwd=cls.dir, env=cls.env,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        up = lambda: cls.http("GET", f"http://127.0.0.1:{cls.port}/health", raw=True) and cls.http("GET", f"http://127.0.0.1:{cls.bport}/ping", raw=True)
        if not wait_for(up, 20):
            raise RuntimeError("test server / bridge did not start")
        # two Claude sessions with the browser chat on (kept live by a heartbeat, like elitra_link)
        cls.alive = threading.Event()

        def hello():
            while not cls.alive.is_set():
                for sid, cwd in ((A, cls.folder), (B, str(WORK / "proj-b"))):
                    cls.api("POST", "/api/origins/hello", {"session_id": sid, "cwd": cwd, "pid": 1, "proto": 2, "channel_active": True})
                    cls.api("POST", "/api/origins/chat", {"session_id": sid, "on": True})
                cls.alive.wait(5)
        threading.Thread(target=hello, daemon=True).start()
        # the console page script, deployed into the test bridge like build.py --deploy does
        code = build_page_script()
        r = cls.http("POST", f"http://127.0.0.1:{cls.bport}/cmd", {"op": "script_save", "id": "elitra-console", "name": "Elitra: консоль Claude",
                                                                    "match": "*", "code": code, "auto": True})
        assert r.get("ok"), r
        if os.environ.get("ELITRA_THEME"):  # screenshots in another look (ui/themes/<name>.css)
            cls.api("POST", "/api/theme", {"theme": os.environ["ELITRA_THEME"]})
        Site.bport, Site.eport = cls.bport, cls.port
        cls.site = QuietServer(("127.0.0.1", 0), Site)
        cls.sport = cls.site.server_address[1]
        threading.Thread(target=cls.site.serve_forever, daemon=True).start()
        from playwright.sync_api import sync_playwright
        cls.pw = sync_playwright().start()
        cls.browser = chromium(cls.pw)
        cls.ctx = cls.browser.new_context(viewport={"width": 1280, "height": 800})
        userscript = (ROOT / "bridge" / "browser-elitra.user.js").read_text(encoding="utf-8")
        # @run-at document-end
        cls.ctx.add_init_script(SHIM + "\n;(() => { const run = () => {\n" + userscript + "\n}; if (document.readyState === 'loading') "
                                "document.addEventListener('DOMContentLoaded', run, { once: true }); else run(); })();")

    @classmethod
    def tearDownClass(cls):
        try:
            cls.alive.set()
            cls.ctx.close()
            cls.browser.close()
            cls.pw.stop()
        finally:
            cls.site.shutdown()
            cls.proc.terminate()
            try:
                cls.proc.wait(5)
            except subprocess.TimeoutExpired:
                cls.proc.kill()
            shutil.rmtree(WORK, ignore_errors=True)

    @staticmethod
    def http(method, url, body=None, raw=False):
        req = urllib.request.Request(url, method=method, data=json.dumps(body).encode() if body is not None else None,
                                     headers={"X-Claude-Bridge": "1", **HDR})
        try:
            with urllib.request.urlopen(req, timeout=15) as r:
                data = r.read()
                return True if raw else json.loads(data)
        except OSError:
            if raw:
                return False
            raise

    @classmethod
    def api(cls, method, path, body=None):
        return cls.http(method, f"http://127.0.0.1:{cls.port}{path}", body)

    def inbox(self, sid):
        return [m["text"] for m in self.api("GET", f"/api/origins/next?session={sid}&wait=0").get("items", [])]

    def op(self, sid=None, **body):
        """A bridge command as session `sid` would send it through the MCP server (`agent`), None = the CLI. -> (http code, json)"""
        body = {"op": "text", "selector": "h1", "timeout": 15, **body, **({"agent": {"id": sid, "name": "t"}} if sid else {})}
        req = urllib.request.Request(f"http://127.0.0.1:{self.bport}/cmd", method="POST", data=json.dumps(body).encode(),
                                     headers={"X-Claude-Bridge": "1", "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read() or b"{}")

    def owner(self, tab):
        return (self.op(op="tabs")[1]["tabs"].get(tab) or {}).get("bound", {}).get("session")

    # ------------------------------------------------------------------------------------------ helpers
    def open_tab(self, key, url, referer=None):  # referer: a tab opened by a link has one (a Ctrl+T one has none)
        page = self.ctx.new_page()
        page.add_init_script(f"window.__gmTab = {json.dumps(key)};")
        page.goto(url, referer=referer)
        page.wait_for_function("() => document.documentElement.hasAttribute('data-cb-console') && document.querySelector('#elitra-root .elitra-win') "
                               "&& document.querySelector('.ec-tabbind')", timeout=30000)
        return page

    @staticmethod
    def ensure_open(page):
        """Open the console window unless it already is (a new tab inherits the last open / closed choice)."""
        page.wait_for_selector(".ec-open", state="attached", timeout=10000)
        if page.evaluate("() => getComputedStyle(document.querySelector('#elitra-root .elitra-win')).display === 'none'"):
            page.evaluate("() => document.querySelector('.ec-open').click()")

    @staticmethod
    def win(page):
        return page.evaluate("""() => { const w = document.querySelector('#elitra-root .elitra-win'); const r = w.getBoundingClientRect();
            return { open: getComputedStyle(w).display !== 'none', right: Math.round(innerWidth - r.right), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) }; }""")

    @staticmethod
    def attr(page, name):
        return page.evaluate("(n) => document.documentElement.getAttribute(n)", name)

    @staticmethod
    def bind(page):
        v = page.evaluate("() => document.documentElement.getAttribute('data-cb-bind')")
        return json.loads(v) if v else None

    @staticmethod
    def viewed(page):
        return page.evaluate("() => { const t = document.querySelector('.ec-stab.on .ec-stab-t'); return t ? t.textContent : ''; }")

    @staticmethod
    def shot(page, name):  # ELITRA_SHOTS=<dir>: screenshots of the console at the main steps (for a look by eye)
        if os.environ.get("ELITRA_SHOTS"):
            page.bring_to_front()
            box = page.locator("#elitra-root .elitra-win").bounding_box()
            page.screenshot(path=str(Path(os.environ["ELITRA_SHOTS"]) / f"{name}.png"),
                            clip={"x": box["x"] - 10, "y": box["y"] - 10, "width": box["width"] + 20, "height": min(box["height"], 420) + 20})

    def pick_session(self, page, label):
        page.click(".ec-bindbtn .ec-bl")  # 🔗 sits in the bottom-right cluster (✳ 🔗 ⋮)
        page.wait_for_selector(".ec-bindpop")
        page.click(f".ec-bindpop .ec-bindrow:has-text('{label}')")

    # ------------------------------------------------------------------------------------------ the scenario
    def test_one_console_per_tab_binding(self):
        p1 = self.open_tab("tab-one", f"http://127.0.0.1:{self.sport}/p/one")
        p2 = self.open_tab("tab-two", f"http://localhost:{self.sport}/p/two")  # another origin: no shared localStorage
        t1, t2 = self.attr(p1, "data-cb-tab"), self.attr(p2, "data-cb-tab")
        self.assertTrue(t1 and t2 and t1 != t2, (t1, t2))

        # unbound, unshared: the console still opens with the chat (the session tabs show the sessions)
        self.assertEqual(self.attr(p1, "data-cb-shared"), "0")
        self.assertIsNone(self.bind(p1))
        p1.bring_to_front()
        p1.evaluate("() => document.querySelector('.ec-open').click()")
        self.assertTrue(wait_for(lambda: self.win(p1)["open"], 5), self.win(p1))
        self.assertTrue(wait_for(lambda: p1.locator(".ec-stab").count() >= 2, 15), "session tabs did not show")
        self.assertTrue(p1.locator(".ec-composer textarea, .ec textarea").count() >= 1, "no composer in an unbound tab")

        # the other tab (other origin) does not follow: its window stays closed (the place is per tab)
        time.sleep(1.5)
        self.assertFalse(self.win(p2)["open"], self.win(p2))
        self.assertIs(GM["values"]["cbConsole"]["v"]["open"], True)  # ... the last choice, for a new tab

        # move and resize in tab one (drag the header, then the left edge)
        g = p1.locator(".elitra-win .ec-grip").bounding_box()
        p1.mouse.move(g["x"] + 60, g["y"] + 10)
        p1.mouse.down()
        p1.mouse.move(g["x"] - 140, g["y"] + 70, steps=8)
        p1.mouse.up()
        w1 = self.win(p1)
        lb = p1.locator(".elitra-win .elitra-h[data-mode=l]").bounding_box()
        p1.mouse.move(lb["x"] + 3, lb["y"] + 40)
        p1.mouse.down()
        p1.mouse.move(lb["x"] - 77, lb["y"] + 40, steps=6)
        p1.mouse.up()
        w1 = self.win(p1)
        self.assertGreater(w1["width"], 450, w1)
        geo = GM["values"]["cbConsole"]["v"]["geo"]
        self.assertEqual((geo["right"], geo["top"], geo["width"]), (w1["right"], w1["top"], w1["width"]), (geo, w1))
        for p in (p1, p2):  # nothing per site any more
            self.assertEqual(p.evaluate("() => Object.keys(localStorage).filter((k) => /^elitra-(win|open):/.test(k))"), [])
        self.assertFalse(self.win(p2)["open"], self.win(p2))

        # a tab opened later (Ctrl+T) starts from the last choice: open, same place; then it is on its own
        p5 = self.open_tab("tab-five", f"http://127.0.0.1:{self.sport}/p/five")
        self.assertTrue(wait_for(lambda: self.win(p5) == w1, 5), (self.win(p5), w1))
        p5.close()
        p1.bring_to_front()

        # the viewed session is per tab: pick session B in tab one; tab two (opened below) is not switched
        p1.click(".ec-stab:has-text('proj-b')")
        self.assertTrue(wait_for(lambda: self.viewed(p1) == "proj-b", 5), self.viewed(p1))
        p2.bring_to_front()
        p2.evaluate("() => document.querySelector('.ec-open').click()")  # tab two opens its own window, where the last choice put it
        self.assertTrue(wait_for(lambda: self.win(p2)["open"], 5), self.win(p2))
        self.assertTrue(wait_for(lambda: p2.locator(".ec-stab").count() >= 2, 15))
        self.assertTrue(wait_for(lambda: self.win(p1) == w1, 5), (self.win(p1), w1))  # tab one's window did not move
        self.assertNotEqual(self.viewed(p2), "proj-b", self.viewed(p2))
        p2.click(".ec-stab:has-text('proj-b')")  # ... and what it picks does not switch tab one
        self.assertTrue(wait_for(lambda: self.viewed(p2) == "proj-b", 5))
        p1.click(".ec-stab:has-text('proj-a')")
        self.assertTrue(wait_for(lambda: self.viewed(p1) == "proj-a", 5))
        time.sleep(1)
        self.assertEqual(self.viewed(p2), "proj-b")
        # a tab opened from an UNSHARED tab takes its console settings only: not shared, not bound
        p2.evaluate("""() => { const a = document.createElement('a'); a.href = '#k'; a.target = '_blank'; a.textContent = 'k';
          a.addEventListener('click', (e) => e.preventDefault()); document.body.prepend(a); }""")
        p2.click("a[target=_blank]")
        p6 = self.open_tab("tab-six", f"http://localhost:{self.sport}/p/six", referer=p2.url)
        self.assertTrue(wait_for(lambda: self.viewed(p6) == "proj-b", 10), self.viewed(p6))
        self.assertEqual((self.attr(p6, "data-cb-shared"), self.bind(p6)), ("0", None))
        p6.close()
        p1.bring_to_front()
        p1.click(".ec-stab:has-text('proj-b')")
        self.assertTrue(wait_for(lambda: self.viewed(p1) == "proj-b", 5))

        # writing works from an unbound tab too: the right-click Elitra menu opens there (the binding is only about events)
        p2.bring_to_front()
        p2.click("h1", button="right")
        self.assertTrue(wait_for(lambda: p2.locator(".ecm").count() == 1, 5), "no right-click menu in an unbound tab")
        p2.keyboard.press("Escape")
        p1.bring_to_front()

        # bind tab one to A: A is told, the tab is shared, tab two stays unbound
        self.inbox(A), self.inbox(B)
        self.pick_session(p1, "proj-a")
        self.assertTrue(wait_for(lambda: (self.bind(p1) or {}).get("id") == A, 10), self.bind(p1))
        self.assertEqual(self.attr(p1, "data-cb-shared"), "1")
        self.assertTrue(wait_for(lambda: any(f"чекни вкладку {t1}" in x for x in self.inbox(A)), 10))
        self.assertIsNone(self.bind(p2))
        self.assertEqual(self.attr(p2, "data-cb-shared"), "0")
        # both ways: only A works with the tab now (its ops without `tab` land there), B is refused, the CLI is not
        self.assertEqual(self.owner(t1), A)
        code, res = self.op(A)
        self.assertEqual((code, res.get("ok"), res.get("tab")), (200, True, t1), res)
        code, res = self.op(B, tab=t1)
        self.assertEqual(code, 409, res)
        self.assertIn("proj-a", res["error"])
        self.assertEqual(self.op(B)[0], 409)  # B has no tab of its own and the only shared tab is A's
        self.assertEqual(self.op(tab=t1)[1].get("ok"), True)
        hue_a = next(o["hue"] for o in self.api("GET", "/api/origins")["origins"] if o["id"] == A)
        bh = p1.evaluate("() => [document.querySelector('.ec-tabbind .ec-tb').style.getPropertyValue('--bh'), document.querySelector('.ec.ec-bound').style.getPropertyValue('--bh')]")
        self.assertEqual(bh, [str(hue_a), str(hue_a)])
        self.assertEqual(p2.locator(".ec.ec-bound").count(), 0)
        self.assertEqual(p2.locator(".ec-tabbind .ec-tb.bound").count(), 0)
        self.assertEqual(self.viewed(p1), "proj-b")  # binding does not change what the console shows
        self.shot(p1, "1-bound-to-a")
        self.shot(p2, "2-other-tab-unbound")
        p1.click(".ec-tabbind .ec-tb >> nth=0")
        p1.wait_for_selector(".ec-bindpop")
        self.shot(p1, "3-bind-picker")
        p1.keyboard.press("Escape")

        # rebind tab one to B: B is told, A is released
        self.pick_session(p1, "proj-b")
        self.assertTrue(wait_for(lambda: (self.bind(p1) or {}).get("id") == B, 10), self.bind(p1))
        self.assertTrue(wait_for(lambda: any(f"чекни вкладку {t1}" in x for x in self.inbox(B)), 10))
        self.assertTrue(wait_for(lambda: any(f"отпусти вкладку {t1}" in x for x in self.inbox(A)), 10))
        self.assertEqual(self.owner(t1), B)  # at once (the `bind` event), not after the next poll
        self.assertEqual(self.op(A, tab=t1)[0], 409)
        self.assertEqual(self.op(B)[1].get("tab"), t1)
        # a tab B opens from its tab with the `open` op shares itself bound to B: B's ops without `tab` go there now
        self.assertTrue(self.op(B, op="open", url="/p/three")[1].get("ok"))
        self.assertEqual(GM["opened"], [f"http://127.0.0.1:{self.sport}/p/three"])
        p3 = self.open_tab("tab-three", GM["opened"][0])
        p3.wait_for_function("() => document.documentElement.getAttribute('data-cb-bind')", timeout=30000)
        t3 = self.attr(p3, "data-cb-tab")
        self.assertEqual((self.bind(p3)["id"], self.attr(p3, "data-cb-shared")), (B, "1"))
        self.assertTrue(wait_for(lambda: self.owner(t3) == B, 10), self.owner(t3))
        evs = lambda: self.http("GET", f"http://127.0.0.1:{self.bport}/events?since=0&all=1")["events"]
        self.assertTrue(wait_for(lambda: any(e["type"] == "bind" and e["tab"] == t3 and e.get("session") == B for e in evs()), 10))  # B's follower watches it
        self.assertEqual(self.op(B)[1].get("tab"), t3)
        self.assertEqual(self.op(A, tab=t3)[0], 409)
        p3.close()
        p1.bring_to_front()
        # a tab opened FROM the bound tab (a target=_blank click; userscript 3.28+) shares itself and takes the binding too
        p1.evaluate("""() => { const a = document.createElement('a'); a.id = 'kid'; a.href = '#kid'; a.target = '_blank'; a.textContent = 'kid';
          a.addEventListener('click', (e) => e.preventDefault()); document.body.prepend(a); }""")
        p1.click("#kid")
        p4 = self.open_tab("tab-four", f"http://127.0.0.1:{self.sport}/p/four", referer=p1.url)
        p4.wait_for_function("() => document.documentElement.getAttribute('data-cb-bind')", timeout=30000)
        t4 = self.attr(p4, "data-cb-tab")
        self.assertEqual((self.bind(p4)["id"], self.attr(p4, "data-cb-shared")), (B, "1"))
        self.assertTrue(wait_for(lambda: self.owner(t4) == B, 10), self.owner(t4))
        self.assertTrue(wait_for(lambda: any(e["type"] == "bind" and e["tab"] == t4 and e.get("session") == B for e in evs()), 10))
        self.assertEqual(self.op(A, tab=t4)[0], 409)
        self.assertTrue(wait_for(lambda: self.viewed(p4) == "proj-b", 10), self.viewed(p4))  # it takes the opener's console settings too
        self.assertTrue(self.win(p4)["open"])
        p4.close()
        p1.bring_to_front()

        # 🔔: this tab's events off on the server, the other tab's untouched; on again
        ev = p1.locator(".ec-tabbind .ec-tb >> nth=1")
        self.assertTrue(wait_for(lambda: ev.get_attribute("aria-pressed") == "true", 10))
        ev.click()
        self.assertTrue(wait_for(lambda: self.api("GET", f"/api/user_events?tab={t1}")["tab_on"] is False, 10))
        self.assertTrue(wait_for(lambda: ev.get_attribute("aria-pressed") == "false", 5))
        self.assertIs(self.api("GET", f"/api/user_events?tab={t2}")["tab_on"], True)
        self.assertIs(self.api("GET", "/api/user_events")["on"], True)
        ev.click()
        self.assertTrue(wait_for(lambda: self.api("GET", f"/api/user_events?tab={t1}")["tab_on"] is True, 10))

        # a reload keeps everything: the binding (per tab), the window and the view (shared)
        p1.reload()
        p1.wait_for_function("() => document.querySelector('.ec-tabbind')", timeout=30000)
        self.assertTrue(wait_for(lambda: (self.bind(p1) or {}).get("id") == B, 10), self.bind(p1))
        self.assertTrue(wait_for(lambda: self.win(p1) == w1, 10), (self.win(p1), w1))
        self.assertTrue(wait_for(lambda: self.viewed(p1) == "proj-b", 10), self.viewed(p1))
        self.assertTrue(wait_for(lambda: self.owner(t1) == B, 10))

        # «Отвязать»: B is released, the tab is taken back, the console stays open with the chat
        p1.click(".ec-tabbind .ec-tb >> nth=0")
        p1.click(".ec-bindpop .ec-unbind")
        self.assertTrue(wait_for(lambda: self.bind(p1) is None and self.attr(p1, "data-cb-shared") == "0", 10), (self.bind(p1), self.attr(p1, "data-cb-shared")))
        self.assertTrue(wait_for(lambda: any(f"отпусти вкладку {t1}" in x for x in self.inbox(B)), 10))
        self.assertTrue(self.win(p1)["open"])
        self.assertEqual(p1.locator(".ec.ec-bound").count(), 0)
        self.assertNotIn(t1, self.op(op="tabs")[1]["tabs"])  # taken back: no session works with it

        # closing in one tab does not close it in the other (only the last choice changes)
        p2.evaluate("() => document.querySelector('.elitra-win .ec-x').click()")
        self.assertTrue(wait_for(lambda: not self.win(p2)["open"], 5), self.win(p2))
        time.sleep(1)
        self.assertTrue(self.win(p1)["open"], self.win(p1))
        self.assertIs(GM["values"]["cbConsole"]["v"]["open"], False)

    def test_zz_tab_order(self):
        """Session tabs are reordered by dragging (and Alt+Shift+arrows); the order (prefs `order`) is shared by every browser tab and survives a reload."""
        p = self.open_tab("tab-order", f"http://127.0.0.1:{self.sport}/p/order")
        q = self.open_tab("tab-order2", f"http://localhost:{self.sport}/p/order2")  # another origin: only the shared GM storage links them
        for pg in (p, q):
            pg.bring_to_front()
            if not self.win(pg)["open"]:
                pg.evaluate("() => document.querySelector('.ec-open').click()")
            self.assertTrue(wait_for(lambda: self.win(pg)["open"], 5))
            self.assertTrue(wait_for(lambda: pg.locator(".ec-stabs > .ec-stab").count() >= 2, 15))
        names = lambda pg: pg.evaluate("() => [...document.querySelectorAll('.ec-stabs > .ec-stab .ec-stab-t')].map((e) => e.textContent)")
        n0 = names(p)
        self.assertGreaterEqual(len(n0), 2, n0)
        want = [n0[1], n0[0]] + n0[2:]
        p.bring_to_front()
        viewed0 = self.viewed(p)
        b1, b2 = p.locator(".ec-stabs > .ec-stab").nth(0).bounding_box(), p.locator(".ec-stabs > .ec-stab").nth(1).bounding_box()
        y = b1["y"] + 6  # the name row: not a control of the second row
        p.mouse.move(b1["x"] + b1["width"] / 2, y)
        p.mouse.down()
        p.mouse.move(b1["x"] + b1["width"] / 2 + 8, y, steps=3)  # past the 5 px threshold
        p.mouse.move(b2["x"] + b2["width"] - 4, y, steps=10)
        self.assertGreaterEqual(p.locator(".ec-stab.ec-dragging").count(), 1)
        self.assertGreaterEqual(p.locator(".ec-stab.ec-drop-r, .ec-stab.ec-drop-l").count(), 1)  # the landing marker
        p.mouse.up()
        self.assertTrue(wait_for(lambda: names(p) == want, 5), (names(p), want))
        self.assertEqual(self.viewed(p), viewed0)  # the drag was not a click
        self.assertEqual(p.locator(".ec-stab-in").count(), 0)  # nor a rename
        self.assertTrue(wait_for(lambda: names(q) == want, 20), (names(q), want, self.attr(q, 'data-cb-console'), self.attr(p, 'data-cb-console')))  # the other browser tab shows the same order
        p.reload()
        p.wait_for_selector(".ec-stabs > .ec-stab", timeout=30000)
        self.assertTrue(wait_for(lambda: names(p) == want, 8), (names(p), want))  # kept after a reload
        # keyboard: Alt+Shift+Right on the first tab moves it one step back
        p.focus(".ec-stabs > .ec-stab >> nth=0")
        p.keyboard.press("Alt+Shift+ArrowRight")
        self.assertTrue(wait_for(lambda: names(p) == n0, 5), (names(p), n0))
        self.assertTrue(wait_for(lambda: names(q) == n0, 20), (names(q), n0))
        p.close(); q.close()

    def test_zz_font_size(self):
        """⋮ → «Шрифт»: 150 % scales the feed text and the message box (prefs `font`), not the header; it survives a reload."""
        url = f"http://127.0.0.1:{self.sport}/p/font"
        p = self.open_tab("tab-font", url)
        p.bring_to_front()
        self.ensure_open(p)
        self.assertTrue(wait_for(lambda: self.win(p)["open"], 5))
        ta = p.locator(".elitra-win textarea").first
        ta.click()
        ta.fill("шрифт-проба")
        p.keyboard.press("Enter")
        p.wait_for_selector(".elitra-win .ec-post .ec-pb", timeout=10000)
        fs = lambda sel: p.evaluate("(s) => { const e = document.querySelector(s); const r = e.getBoundingClientRect(); return { fs: parseFloat(getComputedStyle(e).fontSize), z: parseFloat(getComputedStyle(e).zoom || '1'), h: r.height }; }", sel)
        post0, inp0 = fs(".elitra-win .ec-post .ec-pb"), fs(".elitra-win .ec-input")
        head0 = fs(".elitra-win .ec-stab")
        p.evaluate("() => document.querySelector('.ec-dots').click()")
        p.wait_for_selector(".ec-dotsmenu:not([hidden]) .ec-fsz[data-font='1.5']", timeout=5000)
        self.assertEqual(p.get_attribute(".ec-fsz[data-font='1']", "aria-pressed"), "true")
        self.assertIn("150 %", p.get_attribute(".ec-fsz[data-font='1.5']", "title"))
        p.evaluate("() => document.querySelector(\".ec-fsz[data-font='1.5']\").click()")
        self.assertTrue(wait_for(lambda: GM["values"]["cbConsole"]["v"].get("font") == 1.5, 5), GM["values"]["cbConsole"]["v"])
        self.assertTrue(wait_for(lambda: p.get_attribute(".ec-fsz[data-font='1.5']", "aria-pressed") == "true", 5))
        post1, inp1 = fs(".elitra-win .ec-post .ec-pb"), fs(".elitra-win .ec-input")
        self.assertAlmostEqual(post1["h"] / post0["h"], 1.5, delta=0.08, msg=(post0, post1))  # zoom on the wrapper: the text rect grows 1.5x
        self.assertAlmostEqual(inp1["fs"], inp0["fs"] * 1.5, delta=0.6, msg=(inp0, inp1))
        self.assertEqual(fs(".elitra-win .ec-stab")["fs"], head0["fs"], "the header must not scale")
        # still at the bottom, the feed box itself keeps its size
        self.assertTrue(p.evaluate("() => { const b = document.querySelector('.elitra-win .ec-body'); return b.scrollHeight - b.scrollTop - b.clientHeight < 3; }"))
        # a reload (a new page of the same tab) keeps the choice
        p.reload()
        p.wait_for_selector(".elitra-win .ec-body", timeout=30000)
        self.assertEqual(GM["values"]["cbConsole"]["v"].get("font"), 1.5)
        p.evaluate("() => { const w = document.querySelector('#elitra-root .elitra-win'); if (getComputedStyle(w).display === 'none') document.querySelector('.ec-open').click(); }")
        self.assertTrue(wait_for(lambda: fs(".elitra-win .ec-input")["fs"] > inp0["fs"] * 1.4, 10), fs(".elitra-win .ec-input"))
        # back to 100 %: the key is removed
        p.evaluate("() => document.querySelector('.ec-dots').click()")
        p.wait_for_selector(".ec-dotsmenu:not([hidden]) .ec-fsz[data-font='1']", timeout=5000)
        p.evaluate("() => document.querySelector(\".ec-fsz[data-font='1']\").click()")
        self.assertTrue(wait_for(lambda: GM["values"]["cbConsole"]["v"].get("font") is None, 5), GM["values"]["cbConsole"]["v"])
        p.close()

    def test_zz_minimize_to_button(self):
        """«Свернуть» turns the console into an 80x80 draggable button (prefs `min` / `mini`); a click brings the window back."""
        p = self.open_tab("tab-min", f"http://127.0.0.1:{self.sport}/p/min")
        p.bring_to_front()
        btn = lambda: p.evaluate("""() => { const b = document.querySelector('#elitra-root .elitra-btn'); const r = b.getBoundingClientRect();
            return { shown: getComputedStyle(b).display !== 'none', w: Math.round(r.width), h: Math.round(r.height), right: Math.round(innerWidth - r.right), top: Math.round(r.top) }; }""")
        self.ensure_open(p)
        self.assertTrue(wait_for(lambda: self.win(p)["open"], 5))
        p.click(".elitra-win .ec-min")
        self.assertTrue(wait_for(lambda: not self.win(p)["open"] and btn()["shown"], 5), (self.win(p), btn()))
        b = btn()
        self.assertEqual((b["w"], b["h"]), (80, 80))
        self.assertIs(GM["values"]["cbConsole"]["v"].get("min"), True)
        # drag by 100px left and 60px down: the place is saved, the click that ends the drag does not open the console
        box = p.locator("#elitra-root .elitra-btn").bounding_box()
        p.mouse.move(box["x"] + 40, box["y"] + 40)
        p.mouse.down()
        p.mouse.move(box["x"] - 60, box["y"] + 100, steps=8)
        p.mouse.up()
        b2 = btn()
        self.assertEqual((b2["right"], b2["top"]), (b["right"] + 100, b["top"] + 60), (b, b2))
        self.assertTrue(wait_for(lambda: GM["values"]["cbConsole"]["v"].get("mini") == {"right": b2["right"], "top": b2["top"]}, 5), GM["values"]["cbConsole"]["v"])
        self.assertTrue(btn()["shown"] and not self.win(p)["open"])
        # clamped to the window, also after a resize
        p.set_viewport_size({"width": 500, "height": 400})
        self.assertTrue(wait_for(lambda: btn()["right"] <= 420 and btn()["top"] <= 320, 5), btn())
        p.set_viewport_size({"width": 1280, "height": 800})
        # a click opens the window back and clears `min`
        p.click("#elitra-root .elitra-btn")
        self.assertTrue(wait_for(lambda: self.win(p)["open"] and not btn()["shown"], 5), (self.win(p), btn()))
        self.assertTrue(wait_for(lambda: GM["values"]["cbConsole"]["v"].get("min") is None, 5), GM["values"]["cbConsole"]["v"])
        p.close()

    def prefs_off(self, p):
        p.evaluate("() => window.dispatchEvent(new CustomEvent('cb-console-set', { detail: JSON.stringify({ autohide: null, min: null }) }))")

    def test_zz_autohide_and_hotkey(self):
        """📌 toggle: a primary click outside hides the console into the button; ` (Backquote) shows / hides it, but never while typing."""
        p = self.open_tab("tab-autohide", f"http://127.0.0.1:{self.sport}/p/autohide")
        p.bring_to_front()
        try:
            btn_shown = lambda: p.evaluate("() => getComputedStyle(document.querySelector('#elitra-root .elitra-btn')).display !== 'none'")
            self.ensure_open(p)
            self.assertTrue(wait_for(lambda: self.win(p)["open"], 5))
            pin = ".elitra-win .ec-autohide"
            p.wait_for_selector(pin, timeout=5000)
            self.assertEqual(p.get_attribute(pin, "aria-pressed"), "false")
            self.assertIn("выкл", p.get_attribute(pin, "title"))
            # OFF: a click outside keeps it open
            p.mouse.click(30, 400)
            time.sleep(0.5)
            self.assertTrue(self.win(p)["open"])
            # ON: a click on the page hides it into the 80x80 button
            p.click(pin)
            self.assertTrue(wait_for(lambda: GM["values"]["cbConsole"]["v"].get("autohide") is True, 5), GM["values"]["cbConsole"]["v"])
            self.assertEqual(p.get_attribute(pin, "aria-pressed"), "true")
            self.assertTrue(self.win(p)["open"])  # a click inside does not hide it
            p.mouse.click(30, 400, button="right")
            time.sleep(0.5)
            self.assertTrue(self.win(p)["open"], "right click must not hide")
            dbg = p.evaluate("() => { const e = document.elementFromPoint(700, 300); const path = []; for (let n = e; n; n = n.parentElement) path.push(n.tagName + '.' + n.className); return { path, attr: document.documentElement.getAttribute('data-cb-console') }; }")
            p.mouse.click(700, 300)
            self.assertTrue(wait_for(lambda: not self.win(p)["open"] and btn_shown(), 5), (self.win(p), btn_shown(), dbg))
            p.click("#elitra-root .elitra-btn")
            self.assertTrue(wait_for(lambda: self.win(p)["open"] and not btn_shown(), 5))
            # OFF again: stays
            p.click(pin)
            self.assertTrue(wait_for(lambda: GM["values"]["cbConsole"]["v"].get("autohide") is None, 5), GM["values"]["cbConsole"]["v"])
            p.mouse.click(30, 400)
            time.sleep(0.5)
            self.assertTrue(self.win(p)["open"])
            # hotkey: the page body focused
            p.evaluate("() => { if (document.activeElement) document.activeElement.blur(); document.body.focus(); }")
            p.keyboard.press("Backquote")
            self.assertTrue(wait_for(lambda: not self.win(p)["open"] and btn_shown(), 5), (self.win(p), btn_shown()))
            p.keyboard.press("Backquote")
            self.assertTrue(wait_for(lambda: self.win(p)["open"] and not btn_shown(), 5), (self.win(p), btn_shown()))
            # typing in the message box: the character is typed, the console stays
            ta = p.locator(".elitra-win textarea").first
            ta.click()
            p.keyboard.press("Backquote")
            time.sleep(0.5)
            self.assertTrue(self.win(p)["open"])
            self.assertEqual(ta.input_value(), "`")
        finally:
            self.prefs_off(p)
            p.evaluate("() => { const x = document.querySelector('.elitra-win .ec-x'); if (x && getComputedStyle(document.querySelector('.elitra-win')).display !== 'none') x.click(); }")
            wait_for(lambda: not self.win(p)["open"], 5)
            p.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
