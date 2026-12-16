"""A throw-away Browser Elitra for tests: the real server + bridge on free ports (a copy in a temp dir, nothing of data/ or ports
8766 / 8790 is touched) and Chromium with the real extension, its «Разрешить пользовательские скрипты» switched on.

    class MyTest(ext_harness.ExtTest):
        def test_x(self): page = self.open(self.site_url("/p/one")); self.share(page); ...

Needs Playwright with a downloaded Chromium (headless), else the tests are skipped."""
import glob
import json
import os
import pathlib
import re
import shutil
import signal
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

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

ROOT = pathlib.Path(__file__).resolve().parent.parent
A, B = "aaaa1111-0000-4000-8000-00000000000a", "bbbb2222-0000-4000-8000-00000000000b"  # two Claude sessions (see sessions())
STRICT = "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-src *; require-trusted-types-for 'script'"


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def wait_for(fn, t=20, step=0.1):
    end = time.time() + t
    while True:
        v = fn()
        if v or time.time() > end:
            return v
        time.sleep(step)


def chromium_exe():
    base = pathlib.Path(os.environ.get("PLAYWRIGHT_BROWSERS_PATH") or pathlib.Path.home() / "AppData/Local/ms-playwright")
    found = glob.glob(str(base / "chromium-*" / "chrome-win*" / "chrome.exe"))
    return max(found, key=lambda x: int(re.search(r"chromium-(\d+)", x).group(1))) if found else None


LIVE_PORTS = ("8766", "8790", "8791")  # Yarik's running bridge, server and terminal host


def off_live(code, bridge, elitra, term):
    """The code with the live servers' ports replaced by the test's: whatever a test does, it cannot reach the live ones."""
    for live, test in zip(LIVE_PORTS, (bridge, elitra, term)):
        code = code.replace(live, str(test))
    return code


def console_script():
    """The console page script as build.py makes it (browser/dist of the checkout is not touched). It talks to the LIVE server: off_live()."""
    with tempfile.TemporaryDirectory() as d:
        out = pathlib.Path(d) / "ui.js"
        js = ("import('esbuild').then(({build}) => build({entryPoints: [process.argv[1]], outfile: process.argv[2], bundle: true,"
              " format: 'iife', globalName: 'ElitraUI', jsx: 'automatic', minify: true, target: 'es2020',"
              " define: {'process.env.NODE_ENV': '\"production\"'}, logLevel: 'error'})).catch(() => process.exit(1));")
        subprocess.run(["node", "-e", js, str(ROOT / "browser" / "entry.jsx"), str(out)], cwd=ROOT, check=True)
        return "const ELITRA_BUILD = \"test\";\n" + out.read_text(encoding="utf-8") + "\n" + (ROOT / "browser" / "mount.js").read_text(encoding="utf-8")


class Site(BaseHTTPRequestHandler):
    """The test site: /p/<name> an ordinary page, /strict/<name> the same under a strict CSP, /plain/<name> a page
    without an iframe, /frame a form page for iframes.
    A test class may add pages: PAGES = {"/x": "<html>…" or fn(port)}."""
    pages = {}
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def do_GET(self):
        path = self.path.split("?")[0]
        port = self.server.server_address[1]
        name = path.rsplit("/", 1)[-1]
        if path in self.pages:
            html = self.pages[path]
            html = html(port) if callable(html) else html
            if isinstance(html, tuple):  # a file: (headers, bytes)
                self.send_response(200)
                for k, v in {**html[0], "Content-Length": str(len(html[1]))}.items():
                    self.send_header(k, v)
                self.end_headers()
                return self.wfile.write(html[1])
        elif path.startswith(("/p/", "/strict/")):
            html = (f"<!doctype html><title>{name}</title><h1>{name}</h1><input id=q aria-label=Query><button id=b>Press me</button>"
                    f"<a id=plain href='/p/plain'>plain</a> <a id=blank href='/p/blank' target=_blank rel='noopener noreferrer'>blank</a> "
                    f"<iframe src='http://localhost:{port}/frame' width=500 height=200></iframe>")
        elif path.startswith("/plain/"):
            html = (f"<!doctype html><title>{name}</title><body style='font:14px sans-serif;margin:40px'><h1>{name}</h1>"
                    f"<a id=blank href='/plain/blank' target=_blank rel=noopener>blank</a>")
        elif path == "/frame":
            html = ("<!doctype html><title>frame</title><input id=inframe><button id=fb>frame button</button>"
                    "<a id=fblank href='/p/fromframe' target=_blank rel=noopener>from frame</a>")
        else:
            self.send_response(404)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        data = html.encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        if path.startswith("/strict/"):
            self.send_header("Content-Security-Policy", STRICT)
        self.end_headers()
        self.wfile.write(data)


class SiteServer(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):
        pass


@unittest.skipIf(sync_playwright is None or not chromium_exe(), "Playwright / Chromium not installed")
class ExtTest(unittest.TestCase):
    CONSOLE = False  # deploy the real console page script (else a small stand-in of the same id)
    PAGES = {}
    TOGGLE = True  # «Разрешить пользовательские скрипты»
    VIEWPORT = {"width": 1280, "height": 800}
    ARGS = []  # more Chromium switches

    @classmethod
    def setUpClass(cls):
        cls.work = pathlib.Path(tempfile.mkdtemp(prefix="elitra-ext-"))
        cls.addClassCleanup(shutil.rmtree, cls.work, ignore_errors=True)
        cls.start_server()
        cls.start_site()
        cls.start_browser()

    @classmethod
    def start_server(cls):
        cls.srv_dir = cls.work / "srv"
        for f in ("server.py", "pdf_viewer.py", "bridge/elitra_bridge.py", "mcp/tab_events.py", "ui/App.jsx"):
            (cls.srv_dir / f).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(ROOT / f, cls.srv_dir / f)
        shutil.copytree(ROOT / "ui" / "themes", cls.srv_dir / "ui" / "themes")
        home = cls.work / "home"
        (home / ".claude" / "projects" / "D--x").mkdir(parents=True)
        cls.port, cls.bport, cls.tport = free_port(), free_port(), free_port()  # tport: nobody listens unless a suite starts a host
        cls.env = dict(os.environ, ELITRA_PORT=str(cls.port), ELITRA_BRIDGE_PORT=str(cls.bport), ELITRA_NO_WATCH="1", ELITRA_NO_CRON="1",
                       ELITRA_TERMHOST_PORT=str(cls.tport), ELITRA_NO_TERMHOST="1", USERPROFILE=str(home), HOME=str(home))
        cls.env.pop("ELITRA_NO_BRIDGE", None)
        cls.boot_server()
        cls.addClassCleanup(cls.kill_server)
        if cls.CONSOLE:
            code = off_live(console_script(), cls.bport, cls.port, cls.tport)
        else:
            code = ("const e = document.createElement('div'); e.id = 'elitra-root'; e.textContent = 'CONSOLE'; document.body.appendChild(e);"
                    "const t = () => { e.hidden = !e.hidden; }; document.addEventListener('elitra-console-toggle', t);"
                    # its ⋮ and the dock in its menu, as the real one has them
                    "const b = document.createElement('button'), d = document.createElement('div'); b.className = 'ec-dots'; b.textContent = '⋮'; b.style.cssText = 'position:fixed;right:12px;bottom:12px';"
                    "d.setAttribute('data-cb-badge-dock', ''); d.hidden = true; d.style.cssText = 'position:fixed;right:12px;bottom:50px;background:#222;color:#fff';"
                    "b.onclick = () => { d.hidden = !d.hidden; b.setAttribute('aria-expanded', String(!d.hidden)); }; document.body.append(b, d);"
                    "return () => { e.remove(); b.remove(); d.remove(); document.removeEventListener('elitra-console-toggle', t); };")
        r = cls.cmd(op="script_save", id="elitra-console", name="Elitra: консоль Claude", match="*", code=code, auto=True)
        assert r["ok"], r

    @classmethod
    def boot_server(cls):
        cls.proc = subprocess.Popen([sys.executable, "-u", str(cls.srv_dir / "server.py")], cwd=cls.srv_dir, env=cls.env,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if not wait_for(lambda: cls.up(cls.port, "/health") and cls.up(cls.bport, "/ping"), 20):
            raise RuntimeError("test server / bridge did not start")

    @classmethod
    def kill_server(cls):
        cls.proc.terminate()
        try:
            cls.proc.wait(5)
        except subprocess.TimeoutExpired:
            cls.proc.kill()

    @classmethod
    def start_site(cls):
        cls.site = SiteServer(("127.0.0.1", 0), type("S", (Site,), {"pages": cls.PAGES}))
        cls.sport = cls.site.server_address[1]
        threading.Thread(target=cls.site.serve_forever, daemon=True).start()
        cls.addClassCleanup(cls.site.shutdown)

    @classmethod
    def start_browser(cls):
        cls.ext = cls.work / "ext"
        shutil.copytree(ROOT / "extension", cls.ext, ignore=shutil.ignore_patterns("src", "*.md", "build.mjs"))
        for f in cls.ext.rglob("*.js"):
            f.write_text(off_live(f.read_text(encoding="utf-8"), cls.bport, cls.port, cls.tport), encoding="utf-8")
        assert f"bridge: {cls.bport}, elitra: {cls.port}" in (cls.ext / "bg" / "net.js").read_text(encoding="utf-8")
        cls.pw = sync_playwright().start()
        cls.addClassCleanup(cls.pw.stop)
        cls.launch()

    @classmethod
    def launch(cls):
        cls.ctx = cls.pw.chromium.launch_persistent_context(
            str(cls.work / "profile"), executable_path=chromium_exe(), headless=False, viewport=cls.VIEWPORT,
            args=["--headless=new", f"--disable-extensions-except={cls.ext}", f"--load-extension={cls.ext}", *cls.ARGS])
        cls.addClassCleanup(cls.ctx.close)
        sw = cls.ctx.service_workers[0] if cls.ctx.service_workers else cls.ctx.wait_for_event("serviceworker")
        cls.ext_id = sw.url.split("/")[2]
        cls.admin = cls.ctx.new_page()
        cls.admin.goto("chrome://extensions")
        if cls.TOGGLE:
            cls.toggle(True)

    @classmethod
    def toggle(cls, on):  # Chrome reloads the extension when this changes
        cls.admin.evaluate("""async ([id, on]) => { await chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true });
            await chrome.developerPrivate.updateExtensionConfiguration({ extensionId: id, userScriptsAccess: on }); }""", [cls.ext_id, on])
        time.sleep(1.5)

    @classmethod
    def reload_extension(cls):
        cls.admin.evaluate("(id) => chrome.developerPrivate.reload(id, { failQuietly: true })", cls.ext_id)
        time.sleep(2)

    @classmethod
    def worker(cls, js, arg=None):
        """Evaluate in the extension's service worker (the newest one: a reload or a stop makes a new one)."""
        why = ""
        for _ in range(50):
            for sw in reversed(cls.ctx.service_workers):
                try:
                    return sw.evaluate(js, arg)
                except Exception as e:  # noqa: BLE001 - a dead worker's handle
                    why = e
            cls.admin.wait_for_timeout(100)  # Playwright hears of a new worker only while it runs
        raise RuntimeError(f"no service worker: {why}")

    def stop_worker(self):
        """Stops the extension's service worker, as Chrome does with an idle one."""
        page = self.ctx.new_page()
        page.goto(f"chrome-extension://{self.ext_id}/manifest.json")
        cdp = self.ctx.new_cdp_session(page)
        cdp.send("ServiceWorker.enable")
        cdp.send("ServiceWorker.stopAllWorkers")
        time.sleep(0.5)
        page.close()

    # ---------------------------------------------------------------- the servers
    @staticmethod
    def up(port, path):
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}", timeout=3) as r:
                return r.status == 200
        except OSError:
            return False

    @classmethod
    def http(cls, method, url, body=None):
        req = urllib.request.Request(url, method=method, data=json.dumps(body).encode() if body is not None else None,
                                     headers={"X-Claude-Bridge": "1", "X-Claude-Page-Script": "1", "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            return json.loads(e.read() or b"{}")

    @classmethod
    def api(cls, method, path, body=None):
        return cls.http(method, f"http://127.0.0.1:{cls.port}{path}", body)

    @classmethod
    def cmd(cls, agent=None, **body):
        """A bridge command, as the MCP server sends it (agent: the session id) or the CLI."""
        body = {"timeout": 15, **body, **({"agent": {"id": agent, "name": "t"}} if agent else {})}
        return cls.http("POST", f"http://127.0.0.1:{cls.bport}/cmd", body)

    @classmethod
    def tabs(cls):
        return cls.cmd(op="tabs")["tabs"]

    @classmethod
    def events(cls, since=0):
        return cls.http("GET", f"http://127.0.0.1:{cls.bport}/events?since={since}&all=1")["events"]

    @classmethod
    def sessions(cls):
        """Two live Claude sessions A and B (a heartbeat like mcp/elitra_link.py's)."""
        stop = threading.Event()

        def beat():
            while not stop.is_set():
                for sid, name in ((A, "proj-a"), (B, "proj-b")):
                    (cls.work / name).mkdir(exist_ok=True)
                    try:
                        cls.api("POST", "/api/origins/hello", {"session_id": sid, "cwd": str(cls.work / name), "pid": 1, "proto": 2, "channel_active": True})
                        cls.api("POST", "/api/origins/chat", {"session_id": sid, "on": True})
                    except OSError:
                        pass  # the server is being restarted / is gone
                stop.wait(5)
        threading.Thread(target=beat, daemon=True).start()
        cls.addClassCleanup(stop.set)
        wait_for(lambda: len(cls.api("GET", "/api/origins")["origins"]) >= 2)

    @classmethod
    def inbox(cls, sid):
        return [m["text"] for m in cls.api("GET", f"/api/origins/next?session={sid}&wait=0").get("items", [])]

    # ---------------------------------------------------------------- pages
    def site_url(self, path):
        return f"http://127.0.0.1:{self.sport}{path}"

    def open(self, url, **kw):
        page = self.ctx.new_page()
        self.addCleanup(lambda: page.is_closed() or page.close())
        page.errors = []
        page.on("pageerror", lambda e: page.errors.append(str(e)))
        page.goto(url, **kw)
        return self.ready(page)

    @staticmethod
    def ready(page, t=40000):
        page.wait_for_function("() => document.documentElement && document.documentElement.hasAttribute('data-cb-tab')", timeout=t)
        return page

    @staticmethod
    def attr(page, name):
        return page.evaluate("(n) => document.documentElement.getAttribute('data-cb-' + n)", name)

    def tab_id(self, page):
        return self.attr(page, "tab")

    def badge(self, page, text):
        """Click a button of the badge by its text (its shadow root is closed, so it is found through CDP). One that is not shown is
        in the ⋮ menu: that is opened first."""
        cdp = self.ctx.new_cdp_session(page)

        def find():
            stack = [cdp.send("DOM.getDocument", {"depth": -1, "pierce": True})["root"]]
            while stack:
                n = stack.pop()
                kids = n.get("children", []) + n.get("shadowRoots", [])
                if n["nodeName"] in ("BUTTON", "SPAN", "DIV") and any(k["nodeType"] == 3 and k["nodeValue"].strip() == text for k in kids):
                    try:
                        q = cdp.send("DOM.getBoxModel", {"backendNodeId": n["backendNodeId"]})["model"]["content"]
                        return (q[0] + q[4]) / 2, (q[1] + q[5]) / 2
                    except Exception:  # noqa: BLE001 - not shown
                        continue
                stack += kids
            return None
        want, v = text, page.viewport_size
        try:
            at = wait_for(find, 1)
            if not at and text != "⋮":
                text = "⋮"
                dots = wait_for(find, 8)
                if dots:
                    page.mouse.move(v["width"] - 60, v["height"] - 30)  # the corner buttons show only near the mouse
                    time.sleep(0.4)
                    page.mouse.click(*dots)
                text = want
                at = wait_for(find, 8)
            if at:
                page.mouse.move(at[0] + 1, at[1] + 1)
                time.sleep(0.3)
                at = find()
        finally:
            cdp.detach()
        self.assertTrue(at, f"no «{text}» in the badge: {self.badge_text(page)}")
        page.mouse.click(*at)

    def badge_marks(self, page):
        """The state marks next to the page scripts in the badge: ['error:«name»: …', …]."""
        cdp = self.ctx.new_cdp_session(page)
        out, stack = [], [cdp.send("DOM.getDocument", {"depth": -1, "pierce": True})["root"]]
        while stack:
            n = stack.pop()
            at = dict(zip(n.get("attributes", [])[::2], n.get("attributes", [])[1::2]))
            if "data-cb-state" in at:
                out.append(at["data-cb-state"] + ":" + at.get("title", ""))
            stack += n.get("children", []) + n.get("shadowRoots", [])
        cdp.detach()
        return out

    def badge_text(self, page):
        cdp = self.ctx.new_cdp_session(page)
        out, stack = [], [(cdp.send("DOM.getDocument", {"depth": -1, "pierce": True})["root"], False)]
        while stack:
            n, inside = stack.pop()
            at = n.get("attributes", [])
            inside = inside or "data-cb-badge" in at or "data-cb-scripts" in at
            if inside and n["nodeType"] == 3:
                out.append(n["nodeValue"])
            if n["nodeName"] != "STYLE":
                stack += [(k, inside) for k in reversed(n.get("children", []) + n.get("shadowRoots", []))]
        cdp.detach()
        return " | ".join(out)

    def share(self, page):
        self.badge(page, "Раздать вкладку")
        tab = self.tab_id(page)
        self.assertTrue(wait_for(lambda: tab in self.tabs()), "the tab did not reach the bridge")
        return tab

    def bind(self, page, sid, label="proj"):
        """What the console's 🔗 does (a real click, then cb-connect)."""
        page.mouse.click(900, 5)
        r = page.evaluate("""(d) => new Promise((res) => { window.addEventListener('cb-connect-result', (e) => res(JSON.parse(e.detail)), { once: true });
            window.dispatchEvent(new CustomEvent('cb-connect', { detail: JSON.stringify(d) })); })""", {"id": sid, "label": label})
        self.assertTrue(r["ok"], r)
        return r["tab"]


class PlainTest(ExtTest):
    """Chromium without Playwright, which answers every alert itself and keeps every page awake. The tabs are driven by bridge commands."""
    @classmethod
    def launch(cls):
        cls.chrome = subprocess.Popen(
            [chromium_exe(), "--headless=new", f"--user-data-dir={cls.work / 'profile'}", f"--disable-extensions-except={cls.ext}", f"--load-extension={cls.ext}",
             "--no-first-run", "--no-default-browser-check", "--window-size=1200,800", "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        cls.addClassCleanup(cls.quit)
        cls.sessions()

    @classmethod
    def quit(cls):
        if sys.platform == "win32":
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(cls.chrome.pid)], capture_output=True)  # this very process and its children
        else:
            os.kill(cls.chrome.pid, signal.SIGTERM)
        cls.chrome.wait(10)

    def spawn(self, path, agent=A, **kw):
        """A new tab (bound to the session `agent`), in the background. -> its id"""
        r = self.cmd(agent=agent, op="open", url=self.site_url(path), timeout=40, **kw)
        self.assertTrue(r["ok"] and r["data"]["loaded"], r)
        return r["tab"]


class BridgeExtTest(ExtTest):
    """The same with only the bridge, run in this process (`bb`: its functions can be called directly), page scripts in a temp dir."""

    @classmethod
    def start_server(cls):
        sys.path.insert(0, str(ROOT / "bridge"))
        import elitra_bridge as bb
        cls.bb = bb
        old = (bb.PAGE_SCRIPTS, bb.LOG_DIR, bb.EVENT_LOG, bb.USER_EVENTS, bb.SHOTS, bb.FILES, bb.FILES_LOG)
        bb.PAGE_SCRIPTS, bb.LOG_DIR, bb.USER_EVENTS, bb.SHOTS, bb.FILES, bb.FILES_LOG = (cls.work / n for n in ("page-scripts", "logs", "user_events.json", "shots", "files", "files.jsonl"))
        bb.EVENT_LOG = bb.LOG_DIR / "bridge-events.jsonl"
        bb.log = lambda *a: None
        srv = bb.make_server(free_port())
        cls.bport, cls.port, cls.tport = bb.PORT, free_port(), free_port()
        threading.Thread(target=srv.serve_forever, daemon=True).start()

        def stop():
            srv.shutdown()
            srv.server_close()
            bb.PAGE_SCRIPTS, bb.LOG_DIR, bb.EVENT_LOG, bb.USER_EVENTS, bb.SHOTS, bb.FILES, bb.FILES_LOG = old
        cls.addClassCleanup(stop)

    def setUp(self):
        for f in self.bb.PAGE_SCRIPTS.glob("*") if self.bb.PAGE_SCRIPTS.exists() else []:
            f.unlink()
        self.bb.scripts_changed()
        self.page = self.ctx.new_page()
        self.addCleanup(self.page.close)
        self.errors = []
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.on("console", lambda m: self.errors.append(m.text) if m.type == "error" and "favicon" not in str(m.location) else None)

    def synced(self):
        """Waits until the extension has the scripts as they are now (a page load makes it ask)."""
        rev = self.bb.scripts_rev()
        self.worker("() => 1")
        self.assertTrue(wait_for(lambda: self.worker("async () => (await chrome.storage.local.get({ scripts: {} })).scripts.rev") == rev), "the scripts did not reach the extension")
