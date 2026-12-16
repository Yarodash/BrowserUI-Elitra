"""Browser bridge: Claude sees and drives only the Chrome tabs Yarik shares (the extension's ⋮ menu at the bottom right of a page,
«Раздать вкладку» / «Забрать») and the tabs it opens itself.
Claude sends / submits only when Yarik explicitly asked for it. Docs and examples: docs/BRIDGE.md.
It is part of Browser Elitra: server.py (127.0.0.1:8790) hosts this HTTP API (127.0.0.1:8766) in a thread, so there is
ONE server process; `start` below starts that server.py. The CLI/`watch` side is stdlib-only and works against it.

  python -I bridge/elitra_bridge.py start          start in the background if not running and check it is up
  python -I bridge/elitra_bridge.py status | stop | serve (foreground)
  python -I bridge/elitra_bridge.py tabs           shared tabs and their frames
  python -I bridge/elitra_bridge.py watch [--tab ID] [--level key]   endless: one JSON line per event (Monitor);
                                                   with --tab also the tabs opened from that tab
  python -I bridge/elitra_bridge.py events [--since N]
  python -I bridge/elitra_bridge.py snapshot | text [selector] | fill <selector> <value> | click <selector|text> ...
  Options anywhere: --tab <id> (default: the shared tab Yarik used last), --frame top|<frame id>|<url part>,
  --timeout <s> (default 20), --value-file <path> (value read from a UTF-8 file).

Ops (run in the page): snapshot, text {selector}, navigate {url}, fill/type {selector, value},
fill/type also {instant} (else the page shows it typed letter by letter, ≤ 1.5 s),
radio {name, text}, click {selector | text}, hover {selector | text, note, events, hold} (points without clicking),
select {selector, value | text}, check {selector, checked},
upload {selector, path under cv/ | paths}, scroll {selector | dx, dy}, wait {ms}, eval {js}.
With a real mouse and keyboard (the extension's debugger, extension/bg/input.js): click {real | button, double, modifiers | x, y}, press {key, selector?},
keys {text, selector?, slowly?, submit?}, drag {from, to | dx, dy}, upload {paths}; video {frames, interval, selector?}: a burst of pictures.
save {selector | url, all?, name?, to?}: a picture, a linked file or what a «Download» button gives -> uploads/files/<session>/ or `to`; answers
full paths. files {limit, all, wait}: everything saved so far, with full paths.
Done by the extension itself, for the tab (bg/inspect.js): dialog {accept, text}, console {level, limit, clear}, network {filter, request, all, limit, clear,
reload, off}, idle {timeout}, history {go: back | forward | reload}, show, tree {grep, selector, depth},
listen {events, selector, off}: further DOM events as events `dom`. docs/BRIDGE.md «DevTools ops».
screenshot {fullPage?, clip?}: the extension's service worker captures the tab (also a background one) and uploads the PNG itself
(POST /shot); the bridge saves it under uploads/shots/ and answers {path, width, height}. ext_reload reloads the extension.

Ops of the browser itself (the extension's worker runs them; no tab has to be shared): open {url, active?, group?}, close {tabs},
group {tabs?, group?}; the new tab is bound to the session that asked and joins the tab group named after it (browser_command).

The extension's worker holds ONE long poll for all shared tabs and frames and for itself (tab ''): POST /next {link, seq, wait, clients: [{tab, frame, page,
url, title, bind, bindl}], srev} -> {cmds: [{tab, frame, cmd, ttl}], srev}; it also returns when the page scripts change (srev). A newer poll of the same link (its list of clients changed)
makes the older one return empty. Results come by POST /result, events by POST /event.
Without --frame, element ops try the top page first, then each frame of the tab (Greenhouse / Lever embeds).

GET /agents?ids=<session ids>: each session's turn (busy | done | unknown), its latest request (task) and console tab
name (label), for the agent cursor's «думает» / «готово ✓» and its hover card (turn_state below).

Everything (events and commands) is appended to data/logs/bridge-events.jsonl (gitignored).

Launchers: folders bound to the badge's «▸ Claude» button (data/launchers.json). Pressing it shares the tab
and starts `claude --continue "<check tab ...>"` in that folder (without --continue when the folder has no conversation
yet) as a session of the terminal host (termhost/: the Elitra console shows its terminal, no window). Host unavailable:
an error with can_window, and the badge offers «открыть в окне терминала» (launch {window: true}), never by itself.
Ops: launchers, bind {folder, label}, unbind {id}, launch {id, tab, window?}.

Safety: 127.0.0.1 only and the Host header is checked (no DNS rebinding); every endpoint except /ping needs
the header X-Claude-Bridge, which a web page cannot send without a CORS preflight (never
allowed); /file serves only files under data/cv/; a command with `nosend`
(every step of a chain) refuses to press submit / send buttons.
/shot takes one upload for a screenshot command the bridge has just delivered.
"""
import atexit
import base64
import collections
import io
import itertools
import json
import mimetypes
import hashlib
import os
import pathlib
import queue
import re
import secrets
import select
import shutil
import socket
import subprocess
import sys
import threading
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="backslashreplace")  # page text may hold lone surrogates
ROOT = pathlib.Path(__file__).resolve().parent.parent   # the Browser Elitra project folder
DATA = ROOT / "data"                                    # gitignored: page scripts, launchers, logs, CV files, autofill
HOST, PORT = "127.0.0.1", int(os.environ.get("ELITRA_BRIDGE_PORT") or os.environ.get("CLAUDE_BRIDGE_PORT") or 8766)  # another port only for tests
VERSION = "3.0"
FILE_ROOT = (DATA / "cv").resolve()
SERVER_PY = ROOT / "server.py"      # the merged server that hosts this bridge
HOSTED = False                      # True inside server.py: `stop` over HTTP must not shut the whole server down
LOG_DIR = pathlib.Path(os.environ.get("ELITRA_LOG_DIR") or DATA / "logs")  # gitignored: holds what Yarik types in shared tabs (another dir only for tests)
EVENT_LOG = LOG_DIR / "bridge-events.jsonl"     # every event and every command, one JSON per line
SERVER_LOG = LOG_DIR / "elitra-server.log"
BOOT = secrets.token_hex(3)   # command ids stay unique across bridge restarts
LIVE_S = 75                   # a shared tab no poll has named for this long is gone
DEBUG = bool(os.environ.get("CLAUDE_BRIDGE_DEBUG"))
HOLD_S = 25                   # the longest long poll (the extension asks for 20 s)
DEFAULT_TIMEOUT = 20
KEY_TYPES = {"page", "active", "share", "unshare", "gone", "submit", "file", "dialog", "download", "launch", "selection", "bind"}
EVENT_TYPES = KEY_TYPES | {"click", "input", "change", "mutation", "dom"}
SEARCH_OPS = {"fill", "type", "click", "hover", "select", "check", "radio", "upload", "text", "scroll", "press", "keys", "drag", "video", "save"}
SLOW_OPS = {"save", "video", "upload", "keys"}  # not cut to 6 s in a frame
WORKER_OPS = {"dialog", "console", "network", "idle", "history", "show", "tree", "listen"}  # the extension does them itself (bg/inspect.js), for the whole tab
EXT_OPS = {"screenshot", "ext_reload"}   # ops of the extension itself, not of the page
BROWSER_OPS = {"open", "close", "group"}  # tabs and tab groups: see browser_command
EXT_TIMEOUT = 45                         # a full-page capture of a big page takes a while
TIMEOUTS = {**dict.fromkeys(EXT_OPS | {"video", "tree", "network", "upload"}, EXT_TIMEOUT), "keys": 60, "idle": 10, "save": 120}
# op upload: files that must never go to a website, whoever asks
SECRET_FILE = re.compile(r"(^|[\\/])(\.env[^\\/]*|\.ssh|\.aws|\.gnupg|\.claude|id_(rsa|dsa|ecdsa|ed25519)[^\\/]*|[^\\/]*credentials?[^\\/]*|[^\\/]*\.(pem|key|pfx|p12|kdbx|ppk)|login data|cookies|local state)([\\/]|$)", re.I)
FILES = ROOT / "uploads" / "files"       # what Claude saves from sites: <its session's name>/<file> (save_upload)
FILES_LOG = DATA / "files.jsonl"         # … and where everything went (op files)
MAX_SAVE = 4_000_000_000
SHOTS = ROOT / "uploads" / "shots"       # screenshots: <tab>-<YYYYmmdd-HHMMSS>.png
MAX_BODY = 5_000_000
MAX_SHOT = 80_000_000                    # /shot: base64 PNG of a full page can be tens of MB

# Autofill plans (kept for old flows): data/autofill.json = [{"match": "<url prefix>", "label", "vacancy",
#   "steps": [{"op": ..., "selector": ..., "value"|"text"|"path"|"ms"|"file": ...}]}]; "file" = value from that repo
#   file. GET /autofill?url= returns the plan; Claude runs its steps as ordinary commands.
AUTOFILL = DATA / "autofill.json"

# «События в консоль» (the console ⋮ menu, MCP user_events, tools/elitra_api.py events, docs/PARITY.md): ONE global switch, kept in
# data/user_events.json {"on": false} (no file = on), set through server.py (GET / POST /api/user_events). Off: /events hands the
# live followers (mcp/tab_events.py in elitra_link and inbox_watch.py, `watch`) no events, so no `#tab …` line reaches any Claude
# session or the console; the events are still recorded (deque + log) and /events?all=1 (the `events` MCP tool / CLI: an explicit
# request) returns them. The followers' `since` moves on meanwhile: switched on again, they get only what happens from then on.
# Per tab (the console's 🔔 button next to the tab's binding, MCP user_events(on, tab), CLI `events on|off <tab>`): the same file
# lists the tabs switched off, {"on": true, "off_tabs": ["t…"]} (the newest 200): such a tab is treated as if the global switch
# were off for it alone (no receivers, nothing of it in /events without all=1).
USER_EVENTS = DATA / "user_events.json"
_user_events = {"key": None, "on": True, "off": (), "lock": threading.Lock()}


def _user_events_state():
    """{"on", "off": tuple of tabs}; the file is re-read only when it changes (every /events asks)."""
    try:
        st = USER_EVENTS.stat()
    except OSError:
        return {"on": True, "off": ()}
    key = (str(USER_EVENTS), st.st_mtime_ns, st.st_size)
    if key != _user_events["key"]:
        try:
            d = json.loads(USER_EVENTS.read_text(encoding="utf-8"))
            on = d.get("on") is not False
            off = tuple(t for t in d.get("off_tabs") or () if isinstance(t, str))
        except (OSError, ValueError, AttributeError, TypeError):
            on, off = True, ()
        _user_events.update(key=key, on=on, off=off)
    return {"on": _user_events["on"], "off": _user_events["off"]}


def user_events_on():
    """Are the user's tab events pushed to the sessions (the global switch)?"""
    return _user_events_state()["on"]


def tab_events_on(tab):
    """Are this tab's events pushed: the global switch is on and the tab is not switched off?"""
    d = _user_events_state()
    return d["on"] and tab not in d["off"]


def _write_user_events(on, off):
    USER_EVENTS.parent.mkdir(parents=True, exist_ok=True)
    tmp = USER_EVENTS.with_suffix(".tmp")
    tmp.write_text(json.dumps(dict({"on": bool(on)}, **({"off_tabs": list(off)[-200:]} if off else {}))), encoding="utf-8")
    os.replace(tmp, USER_EVENTS)
    _user_events["key"] = None


def set_user_events(on):
    """Switch it (persisted; the tabs switched off stay so); -> the state now."""
    with _user_events["lock"]:
        _write_user_events(on, _user_events_state()["off"])
    return user_events_on()


def set_tab_events(tab, on):
    """Switch one tab (persisted); -> whether its events are pushed now (False also while the global switch is off)."""
    with _user_events["lock"]:
        d = _user_events_state()
        off = [t for t in d["off"] if t != tab] + ([] if on else [tab])
        _write_user_events(d["on"], off)
    return tab_events_on(tab)


def find_plan(url):
    try:
        plans = json.loads(AUTOFILL.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    best = None
    for p in plans:
        if p.get("done") or not p.get("match"):
            continue
        if url.split("#")[0].startswith(p["match"]) and (best is None or len(p["match"]) > len(best["match"])):
            best = p
    if best:
        best = json.loads(json.dumps(best))
        for s in best.get("steps", []):
            if s.get("file") and "value" not in s:
                f = (DATA / s["file"]).resolve()
                if DATA.resolve() in f.parents and f.is_file():
                    s["value"] = f.read_text(encoding="utf-8").strip()
    return best


# Page scripts: JavaScript Claude saves for a site; the badge shows a button for each script of the current site
# («▶ name» runs it, «авто» runs it on every load). data/page-scripts/index.json = [{"id", "name",
# "match": [hosts], "auto", "updated", "scene"?}], the code in data/page-scripts/<id>.js (the body of an async function;
# it may return a function that stops it). "scene": true marks a scene (one per tab, switched seamlessly, see
# docs/SCENES.md). The extension keeps a copy (GET /scripts) and learns of changes from the `srev` of every /next
# answer and of /ping (on every page load), so a re-saved script hot-swaps in the open pages.
PAGE_SCRIPTS = DATA / "page-scripts"
SCRIPT_ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,40}$")
HOST_RE = re.compile(r"^(\*|[a-z0-9-]+(\.[a-z0-9-]+)*)$")
MAX_SCRIPT = 1_000_000
scripts_lock = threading.Lock()
_scripts_cache = {"key": None, "rev": ""}
_srev = ""  # the newest scripts_rev() the polls know of (see scripts_changed)


def _scripts_index():
    try:
        data = json.loads((PAGE_SCRIPTS / "index.json").read_text(encoding="utf-8"))
        return [d for d in data if isinstance(d, dict) and SCRIPT_ID_RE.match(str(d.get("id", "")))]
    except (OSError, ValueError):
        return []


def _save_scripts_index(items):
    PAGE_SCRIPTS.mkdir(parents=True, exist_ok=True)
    tmp = PAGE_SCRIPTS / "index.json.tmp"
    tmp.write_text(json.dumps(items, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(PAGE_SCRIPTS / "index.json")


def norm_match(match):
    """Hosts a script is for: a list or a comma / space separated string. 'example.com' also covers its subdomains,
    '*' every site. URLs are cut down to their host."""
    items = match if isinstance(match, list) else re.split(r"[\s,]+", str(match or ""))
    out = []
    for m in items:
        m = str(m).strip().lower()
        if not m:
            continue
        if "://" in m:
            m = urllib.parse.urlparse(m).hostname or ""
        m = m.split("/")[0].split(":")[0]
        if m.startswith("www."):
            m = m[4:]
        if not HOST_RE.match(m):
            raise ValueError(f"bad host: {m!r} (use example.com, which covers its subdomains, or *)")
        if m not in out:
            out.append(m)
    if not out:
        raise ValueError("match: at least one host, e.g. github.com")
    return out


def host_matches(pattern, host):
    host = (host or "").lower()
    return pattern == "*" or host == pattern or host.endswith("." + pattern)


def load_scripts(with_code=False, host=None):
    out = []
    for d in _scripts_index():
        if host and not any(host_matches(p, host) for p in d.get("match", [])):
            continue
        d = dict(d)
        f = PAGE_SCRIPTS / f"{d['id']}.js"
        try:
            code = f.read_text(encoding="utf-8")
        except OSError:
            continue
        try:
            css = (PAGE_SCRIPTS / f"{d['id']}.css").read_text(encoding="utf-8")
        except OSError:
            css = ""
        if with_code:
            d["code"] = code
            if css:
                d["css"] = css  # static CSS: the extension injects it before the first paint while the script is «авто»
        else:
            if css:
                d["css_bytes"] = len(css.encode())
        if not with_code:
            d["lines"] = code.count("\n") + 1
            d["file"] = str(f)
        out.append(d)
    return out


def scripts_rev():
    """Changes whenever a script or the index changes (also when a .js file is edited by hand)."""
    try:
        key = tuple(sorted((p.name, p.stat().st_mtime_ns, p.stat().st_size) for p in PAGE_SCRIPTS.iterdir()))
    except OSError:
        key = ()
    if key != _scripts_cache["key"]:
        blob = json.dumps(load_scripts(with_code=True), ensure_ascii=False, sort_keys=True)
        _scripts_cache.update(key=key, rev=hashlib.sha1(blob.encode()).hexdigest()[:10] if key else "")
    return _scripts_cache["rev"]


def scripts_changed():
    """Wakes the extension's polls when the scripts are not what they were (after a save; the reaper looks for hand edits)."""
    global _srev
    rev = scripts_rev()  # reads files: never inside cv
    with cv:
        if rev != _srev:
            _srev = rev
            cv.notify_all()


def check_js(code):
    """Syntax check with node, if it is installed: the code becomes the body of an async function, as in the page.
    None if fine (or no node), else the error."""
    node = shutil.which("node")
    if not node:
        return None
    PAGE_SCRIPTS.mkdir(parents=True, exist_ok=True)
    tmp = PAGE_SCRIPTS / f".check-{secrets.token_hex(4)}.js"
    try:
        tmp.write_text("(async function (panel) {\n" + code + "\n});\n", encoding="utf-8")
        r = subprocess.run([node, "--check", str(tmp)], capture_output=True, text=True, timeout=20,
                           encoding="utf-8", errors="replace",
                           creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))  # the server is pythonw (no console): without this node.exe flashes a console window on every script_save
        if r.returncode == 0:
            return None
        err = r.stderr.replace(str(tmp), "<script>")
        m = re.search(r"<script>:(\d+)", err)  # line numbers in the wrapper are one more than in the code
        if m:
            err = err.replace(f"<script>:{m.group(1)}", f"line {int(m.group(1)) - 1}", 1)
        return clip(err.strip(), 1500)
    except (OSError, subprocess.SubprocessError) as e:
        log("node --check failed to run:", e)
        return None
    finally:
        try:
            tmp.unlink()
        except OSError:
            pass


# The script's controls on the badge, like Explorer Panels' widgets. Left to right; without `widgets` a script
# gets [{"type": "run"}, {"type": "auto"}]. `value` names a setting the extension keeps per script and
# handed to the running script (panel.get / panel.on); `do` is run | stop | toggle | auto or an action of the
# script (panel.on(name, fn)). See BRIDGE.md «Page scripts».
WIDGET_KEYS = {
    "run": {"label"},
    "auto": {"label"},
    "button": {"label", "do"},
    "toggle": {"label", "value", "default"},
    "slider": {"label", "value", "min", "max", "step", "default", "width", "unit"},
    "select": {"label", "value", "options", "default"},
    "text": {"text"},
    "status": {"value", "label"},
    "slot": {"name"},
    "separator": set(),
}
WIDGET_COMMON = {"type", "tooltip", "when"}
WIDGET_NAME_RE = re.compile(r"^[a-zA-Z][a-zA-Z0-9_]{0,30}$")


def norm_widgets(widgets):
    """Validate a widget list (a list or its JSON). Raises ValueError with what to fix."""
    if isinstance(widgets, str):
        try:
            widgets = json.loads(widgets)
        except ValueError as e:
            raise ValueError(f"widgets: not JSON ({e})")
    if not isinstance(widgets, list):
        raise ValueError("widgets: a list of {type, ...}")
    if len(widgets) > 30:
        raise ValueError("widgets: at most 30")
    out = []
    for i, w in enumerate(widgets):
        where = f"widgets[{i}]"
        if not isinstance(w, dict) or w.get("type") not in WIDGET_KEYS:
            raise ValueError(f"{where}: type is one of {', '.join(WIDGET_KEYS)}")
        t = w["type"]
        extra = set(w) - WIDGET_KEYS[t] - WIDGET_COMMON
        if extra:
            raise ValueError(f"{where} ({t}): unknown keys {sorted(extra)}; allowed: {sorted(WIDGET_KEYS[t] | WIDGET_COMMON)}")
        need = {"button": ["do"], "toggle": ["value"], "slider": ["value"], "select": ["value", "options"],
                "text": ["text"], "status": ["value"], "slot": ["name"]}.get(t, [])
        for k in need:
            if k not in w:
                raise ValueError(f"{where} ({t}): needs {k!r}")
        for k in ("value", "name", "do"):
            if k in w and not WIDGET_NAME_RE.match(str(w[k])):
                raise ValueError(f"{where}: {k} {w[k]!r}: a name of letters, digits and _")
        if w.get("when") not in (None, "running", "stopped"):
            raise ValueError(f"{where}: when is running or stopped")
        if t == "slider":
            for k in ("min", "max", "step", "default", "width"):
                if k in w and not isinstance(w[k], (int, float)):
                    raise ValueError(f"{where}: {k} is a number")
        if t == "select":
            opts = w["options"]
            if not isinstance(opts, list) or not opts or not all(
                    isinstance(o, (str, int, float)) or (isinstance(o, dict) and "value" in o) for o in opts):
                raise ValueError(f"{where}: options: a list of values or {{label, value}}")
        out.append(w)
    return out


def slug(name):
    s = re.sub(r"[^a-z0-9]+", "-", str(name or "").lower()).strip("-")[:40]
    return s or "script-" + secrets.token_hex(3)


HEADER_KEYS = {"name", "match", "auto", "id", "scene", "widgets"}
HEADER_LINE_RE = re.compile(r"^\s*//\s*@([a-z]+)\b[ \t]*(.*?)\s*$")
CSS_BLOCK_RE = re.compile(r"/\*[ \t]*@css\b[ \t]*\r?\n?(.*?)\*/", re.S)


def parse_header(code):
    """The header of a cheap page script (docs/CHEAP_SCRIPTS.md): `// @key value` lines at the top of the code
    (name, match, auto, id, scene, widgets as one line of JSON) and a `/* @css ... */` block anywhere in it (the
    script's CSS; no /* */ comments inside it). Returns only what is there: {name, match, auto, id, scene, widgets,
    css}. The lines and the block stay in the code (comments), so the file is saved as it is."""
    out = {}
    for line in str(code or "").splitlines():
        if not line.strip():
            continue
        if not line.lstrip().startswith("//"):
            break  # the header ends at the first line of code (or a /* block)
        m = HEADER_LINE_RE.match(line)
        if not m or m.group(1) not in HEADER_KEYS or m.group(1) in out:
            continue
        k, v = m.group(1), m.group(2)
        if k in ("auto", "scene"):
            out[k] = v == "" or as_bool(v)
        elif k == "widgets":
            out[k] = v
        elif v:
            out[k] = v
    m = CSS_BLOCK_RE.search(str(code or ""))
    if m:
        out["css"] = m.group(1).strip("\r\n") + ("\n" if m.group(1).strip() else "")
    return out


def save_script(name="", match="", code="", auto=None, id=None, widgets=None, css=None, scene=None):
    """Add or replace a page script. auto: None keeps the current value (False for a new script); widgets: None
    keeps the current ones, [] or "" goes back to the default ▶ / авто. css: static stylesheet of the script, stored as
    <id>.css and injected by the extension before the first paint while the script is «авто»; None keeps it,
    "" removes it. scene: True marks a scene (one per tab, a new one replaces the old seamlessly); None keeps it.
    A header in the code (parse_header) fills what is not given here; its @auto only counts for a new script (later
    the badge's «авто» decides)."""
    head = parse_header(code) if isinstance(code, str) else {}
    name = str(name or head.get("name") or "").strip()
    match = match or head.get("match") or ""
    id = id or head.get("id")
    if widgets is None and "widgets" in head:
        widgets = head["widgets"]
    if css is None and "css" in head:
        css = head["css"]
    if scene is None and "scene" in head:
        scene = head["scene"]
    sid = str(id or "").strip().lower() or slug(name)
    if not SCRIPT_ID_RE.match(sid):
        return {"ok": False, "error": f"bad id {sid!r}: a-z, 0-9, - and _ only"}
    if not isinstance(code, str) or not code.strip():
        return {"ok": False, "error": "code: the script's JavaScript (the body of an async function)"}
    if len(code.encode()) > MAX_SCRIPT:
        return {"ok": False, "error": "code: too large"}
    if css is not None and not isinstance(css, str):
        return {"ok": False, "error": "css: a string of CSS"}
    if css and len(css.encode()) > MAX_SCRIPT:
        return {"ok": False, "error": "css: too large"}
    if css and "</style" in css.lower():
        return {"ok": False, "error": "css: plain CSS only, no markup"}
    with scripts_lock:
        items = _scripts_index()
        old = next((d for d in items if d["id"] == sid), None)
        try:
            hosts = norm_match(match) if match or not old else old["match"]
        except ValueError as e:
            return {"ok": False, "error": str(e)}
        try:
            wl = (old or {}).get("widgets") if widgets is None else norm_widgets(widgets) if widgets != "" else []
        except ValueError as e:
            return {"ok": False, "error": str(e)}
        err = check_js(code)
        if err:
            return {"ok": False, "error": "syntax error: " + err}
        if auto is None and old is None and "auto" in head:
            auto = head["auto"]
        entry = {"id": sid, "name": clip(name or (old or {}).get("name") or sid, 40), "match": hosts,
                 "auto": bool((old or {}).get("auto")) if auto is None else as_bool(auto), "updated": now_iso()}
        if wl:
            entry["widgets"] = wl
        if (bool((old or {}).get("scene")) if scene is None else as_bool(scene)):
            entry["scene"] = True
        PAGE_SCRIPTS.mkdir(parents=True, exist_ok=True)
        (PAGE_SCRIPTS / f"{sid}.js").write_text(code, encoding="utf-8")
        if css is not None:
            if css.strip():
                (PAGE_SCRIPTS / f"{sid}.css").write_text(css, encoding="utf-8")
            else:
                (PAGE_SCRIPTS / f"{sid}.css").unlink(missing_ok=True)
        items = [d for d in items if d["id"] != sid] + [entry]
        _save_scripts_index(items)
    return {"ok": True, "script": entry, "rev": scripts_rev()}


def as_bool(v):
    return v if isinstance(v, bool) else str(v).strip().lower() in ("1", "true", "yes", "on", "да")


def set_script_auto(sid, auto):
    with scripts_lock:
        items = _scripts_index()
        entry = next((d for d in items if d["id"] == sid), None)
        if not entry:
            return {"ok": False, "error": f"no script {sid}"}
        entry["auto"] = as_bool(auto)
        _save_scripts_index(items)
    return {"ok": True, "script": entry, "rev": scripts_rev()}


def remove_script(sid):
    with scripts_lock:
        items = _scripts_index()
        keep = [d for d in items if d["id"] != sid]
        if len(keep) == len(items):
            return {"ok": False, "error": f"no script {sid}"}
        _save_scripts_index(keep)
        try:
            (PAGE_SCRIPTS / f"{sid}.js").unlink()
        except OSError:
            pass
        (PAGE_SCRIPTS / f"{sid}.css").unlink(missing_ok=True)
    return {"ok": True, "removed": sid, "rev": scripts_rev()}


LAUNCHERS = DATA / "launchers.json"
TAB_RE = re.compile(r"^t[a-z0-9]{1,16}$")
# Variables of the Claude Code session that may have started the bridge: a new console must not look nested.
SESSION_ENV = ("CLAUDECODE", "CLAUDE_PID", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_EXECPATH", "CLAUDE_CODE_SSE_PORT",
               "CLAUDE_CODE_SESSION", "CLAUDE_CODE_CHILD", "CLAUDE_CODE_MESSAGING")
# Never handed to a launched Claude: the bridge may run under an MCP server, whose environment has NO_COLOR=1 and
# FORCE_COLOR=0 (Claude then draws everything white), or under a shell / agent session.
NOT_INHERITED = {"NO_COLOR", "FORCE_COLOR", "AI_AGENT", "TRACEPARENT", "CLAUDE_EFFORT", "GIT_EDITOR", "SHELL", "SHLVL",
                 "MSYSTEM", "TERM", "PWD", "OLDPWD", "EXEPATH"}
launch_lock = threading.Lock()


def user_environment():
    """A fresh environment of the logged-in user (what a program started from the Start menu gets), not the bridge's
    own. Windows: CreateEnvironmentBlock. Elsewhere, or if that fails: the bridge's environment, cleaned."""
    if os.name == "nt":
        try:
            import ctypes
            from ctypes import wintypes
            userenv, advapi, kernel = ctypes.WinDLL("userenv"), ctypes.WinDLL("advapi32"), ctypes.WinDLL("kernel32")
            kernel.GetCurrentProcess.restype = wintypes.HANDLE
            advapi.OpenProcessToken.argtypes = [wintypes.HANDLE, wintypes.DWORD, ctypes.POINTER(wintypes.HANDLE)]
            userenv.CreateEnvironmentBlock.argtypes = [ctypes.POINTER(ctypes.c_void_p), wintypes.HANDLE, wintypes.BOOL]
            userenv.DestroyEnvironmentBlock.argtypes = [ctypes.c_void_p]
            kernel.CloseHandle.argtypes = [wintypes.HANDLE]
            token, block = wintypes.HANDLE(), ctypes.c_void_p()
            if not advapi.OpenProcessToken(kernel.GetCurrentProcess(), 0x0008 | 0x0002, ctypes.byref(token)):  # QUERY|DUPLICATE
                raise OSError("OpenProcessToken failed")
            try:
                if not userenv.CreateEnvironmentBlock(ctypes.byref(block), token, False):
                    raise OSError("CreateEnvironmentBlock failed")
                env, ptr = {}, block.value
                while True:  # NAME=value strings, each ending in a NUL, then one more NUL (UTF-16)
                    item = ctypes.wstring_at(ptr)
                    if not item:
                        break
                    k, _, v = item.partition("=")
                    if k:
                        env[k] = v
                    ptr += (len(item) + 1) * 2
                userenv.DestroyEnvironmentBlock(block)
            finally:
                kernel.CloseHandle(token)
            if env.get("PATH") or env.get("Path"):
                return {k: v for k, v in env.items() if k.upper() not in NOT_INHERITED}
        except (OSError, AttributeError) as e:
            log("user environment not available, using the bridge's:", e)
    return {k: v for k, v in os.environ.items()
            if k.upper() not in NOT_INHERITED and not k.upper().startswith(SESSION_ENV)}


def load_launchers():
    try:
        data = json.loads(LAUNCHERS.read_text(encoding="utf-8"))
        return [d for d in data if isinstance(d, dict) and d.get("id") and d.get("folder")]
    except (OSError, ValueError):
        return []


def save_launchers(items):
    LAUNCHERS.parent.mkdir(parents=True, exist_ok=True)
    tmp = LAUNCHERS.with_suffix(".tmp")
    tmp.write_text(json.dumps(items, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(LAUNCHERS)


def bind_folder(folder, label=None):
    f = pathlib.Path(str(folder or "").strip().strip('"')).expanduser()
    if not f.is_absolute() or not f.is_dir():
        return {"ok": False, "error": f"not an existing absolute folder: {folder}"}
    f = f.resolve()
    lid = hashlib.sha1(str(f).lower().encode()).hexdigest()[:6]
    with launch_lock:
        items = [d for d in load_launchers() if d["id"] != lid]
        entry = {"id": lid, "folder": str(f), "label": clip(str(label or f.name or str(f)), 40)}
        items.append(entry)
        save_launchers(items)
    return {"ok": True, "launcher": entry, "launchers": items}


def unbind_folder(key):
    with launch_lock:
        items = load_launchers()
        keep = [d for d in items if key not in (d["id"], d["folder"])]
        save_launchers(keep)
    return {"ok": len(keep) < len(items), "launchers": keep, **({} if len(keep) < len(items) else {"error": f"no launcher {key}"})}


def claude_project_dir(folder):
    """~/.claude/projects/<folder with every non-alphanumeric char as '-'>, matched case-insensitively."""
    root = pathlib.Path.home() / ".claude" / "projects"
    name = re.sub(r"[^A-Za-z0-9]", "-", folder)
    if (root / name).is_dir():
        return root / name
    try:
        return next((d for d in root.iterdir() if d.name.lower() == name.lower()), None)
    except OSError:
        return None


# ---------------------------------------------------------------------------------------------- turn state
# GET /agents?ids=<session ids>: is each Claude session still working on its turn? The agent cursor in the page asks
# while it shows a session's «думает» particle: busy → the particle stays (with a live counter), done → «готово ✓», then
# it goes away. Read from the tail of the session transcript (~/.claude/projects/*/<id>.jsonl, the one Claude Code
# appends to): the last assistant / user entry decides — assistant with stop_reason end_turn / stop_sequence /
# max_tokens / refusal: done; assistant tool_use or none (a tool runs / more is coming), a tool_result or a prompt:
# busy; «[Request interrupted…»: done. Sidechain and meta entries are skipped. Busy but the file untouched for 15 min:
# unknown (the session died mid-turn). Done, but one of its background agents (<id>/subagents/*.jsonl) wrote after that
# within the last 2 min: busy (a background agent drives the page under the session's id). Cached by file size + mtime.
# Also: task = the session's latest request (its last real user prompt, shortened), label = its console tab name
# (data/tab_labels.json), for the cursor's card.
SESSION_ID_RE = re.compile(r"^[0-9a-fA-F][0-9a-fA-F-]{7,63}$")
TURN_DONE = {"end_turn", "stop_sequence", "max_tokens", "refusal"}
TURN_STALE_S = 900
_turn_paths, _turn_cache = {}, {}


def transcript_of(sid):
    p = _turn_paths.get(sid)
    if p and p.exists():
        return p
    root = pathlib.Path.home() / ".claude" / "projects"
    try:
        p = next(root.glob(f"*/{sid}.jsonl"), None)
    except OSError:
        p = None
    if p:
        _turn_paths[sid] = p
    return p


def iso_ts(t):
    """A transcript timestamp (ISO, UTC: 2026-12-10T17:48:37.123Z) -> unix s, or None."""
    try:
        import calendar
        return calendar.timegm(time.strptime(str(t)[:19], "%Y-%m-%dT%H:%M:%S")) + float("0" + str(t)[19:23].rstrip("Z") if str(t)[19:20] == "." else 0)
    except (ValueError, OverflowError):
        return None


REMINDER_RE = re.compile(r"<(system-reminder|command-[a-z]+|local-command-[a-z]+)[^>]*>.*?</\1>", re.S)


def task_of_lines(lines):
    """The latest real request in a transcript (a user prompt, not a tool result / meta / interrupt), one line, ≤ 240 chars."""
    for line in reversed(lines):
        if '"type":"user"' not in line.replace(" ", ""):
            continue
        try:
            d = json.loads(line)
        except ValueError:
            continue
        if d.get("isSidechain") or d.get("isMeta"):
            continue
        c = (d.get("message") or {}).get("content")
        texts = [c] if isinstance(c, str) else [b.get("text", "") for b in c or [] if isinstance(b, dict) and b.get("type") == "text"]
        t = " ".join(REMINDER_RE.sub(" ", str(x)) for x in texts)
        t = re.sub(r"<channel[^>]*>|</channel>", " ", t)
        t = " ".join(t.split())
        if t and not t.startswith("[Request interrupted") and "<teammate-message" not in t and "<task-notification" not in t:
            return t[:239] + "…" if len(t) > 240 else t
    return ""


def turn_of_lines(lines):
    """Transcript lines (oldest first) -> {"turn": busy|done|unknown, "at": unix s of the deciding entry}."""
    for line in reversed(lines):
        try:
            d = json.loads(line)
        except ValueError:
            continue
        if not isinstance(d, dict) or d.get("isSidechain") or d.get("isMeta") or d.get("type") not in ("assistant", "user"):
            continue
        m = d.get("message") or {}
        at = iso_ts(d.get("timestamp"))
        if d["type"] == "assistant":
            return {"turn": "done" if m.get("stop_reason") in TURN_DONE else "busy", "at": at}
        c = m.get("content")
        texts = [c] if isinstance(c, str) else [b.get("text", "") for b in c or [] if isinstance(b, dict) and b.get("type") == "text"]
        if any(str(t).startswith("[Request interrupted") for t in texts):
            return {"turn": "done", "at": at}
        return {"turn": "busy", "at": at}
    return {"turn": "unknown"}


def tab_label(sid):
    """The console tab name Yarik gave the session (data/tab_labels.json, written by server.py), or ""."""
    try:
        return str((json.loads((DATA / "tab_labels.json").read_text(encoding="utf-8")) or {}).get("o:" + sid) or "")
    except (OSError, ValueError, AttributeError):
        return ""


def turn_state(sid):
    if not SESSION_ID_RE.match(str(sid or "")):
        return {"turn": "unknown"}
    p = transcript_of(sid)
    if not p:
        return {"turn": "unknown"}
    try:
        st = p.stat()
        key = (st.st_size, st.st_mtime)
        hit = _turn_cache.get(sid)
        if not hit or hit[0] != key:
            with open(p, "rb") as f:
                f.seek(max(0, st.st_size - 262144))
                tail = f.read().decode("utf-8", "replace").splitlines()
            lines = tail[1:] if st.st_size > 262144 else tail
            hit = (key, dict(turn_of_lines(lines), task=task_of_lines(lines)))
            _turn_cache[sid] = hit
        res = dict(hit[1])
        if res["turn"] == "busy" and time.time() - st.st_mtime > TURN_STALE_S:
            res["turn"] = "unknown"
        if res["turn"] == "done":  # a background agent of this session may still be working
            try:
                sub = max((e.stat().st_mtime for e in os.scandir(p.with_suffix("") / "subagents") if e.name.endswith(".jsonl")), default=0)
            except OSError:
                sub = 0
            if sub > (res.get("at") or 0) + 1 and time.time() - sub < 120:
                res.update(turn="busy", at=sub)
        res["label"] = tab_label(sid)
        return res
    except OSError:
        return {"turn": "unknown"}


# Same text as server.CHANNEL_FLAG (the bridge runs standalone, cannot import it; tests/test_one_channel.py compares them).
CHANNEL_FLAG = ["--dangerously-load-development-channels", "server:browser-elitra"]


def launch_claude(lid, tab="", window=False):
    """Claude in a bound folder: claude [--continue] "check the shared tab", as a session of the terminal host (termhost/:
    a hidden terminal the Elitra console shows, no window). window=True: a terminal window instead, the explicit choice the
    badge offers when the host is unavailable (never taken by itself). -> {ok, launched, continue, tab, term?, window?} |
    {ok: False, error, can_window?}"""
    entry = next((d for d in load_launchers() if d["id"] == lid), None)
    if not entry:
        return {"ok": False, "error": f"no launcher {lid}; bind a folder first"}
    tab = str(tab or "")
    if tab and not TAB_RE.match(tab):
        return {"ok": False, "error": "bad tab id"}
    folder = entry["folder"]
    if not pathlib.Path(folder).is_dir():
        return {"ok": False, "error": f"folder is gone: {folder}"}
    proj = claude_project_dir(folder)
    cont = bool(proj and any(proj.glob("*.jsonl")))
    # Only fixed text and the validated tab id go into the prompt (never the page's url or title).
    prompt = (f"Чекни вкладку браузера{' ' + tab if tab else ''}, которой со мной поделились: MCP browser-elitra "
              f"(tabs, snapshot, text). Посмотри, что там открыто, и скажи, что видишь. Потом вызови инструмент "
              f"watch_tab{'(' + tab + ')' if tab else ''}: события этой вкладки (переходы, клики, диалоги, новые вкладки) "
              f"придут сюда как channel-события «#tab ...» - реагируй на то, что я там делаю.")
    if window:
        res = launch_window(folder, cont, prompt)
        if not res.get("ok"):
            return res
        out = {"ok": True, "launched": entry, "continue": cont, "tab": tab, "window": True}
    else:
        mod = termhost_mod()
        r = mod.launch(folder, mode="continue" if cont else "new", prompt=prompt, title=entry["label"]) if mod else \
            {"ok": False, "can_window": True, "error": "нет termhost/ (хоста терминальных сессий)"}
        if not r.get("ok"):
            return {"ok": False, "error": r.get("error") or "не запустилось", "can_window": bool(r.get("can_window"))}
        out = {"ok": True, "launched": entry, "continue": cont, "tab": tab, "term": r.get("session") or {}}
    with cv:
        emit({"type": "launch", "tab": tab, "folder": folder, "label": entry["label"], "continue": cont,
              **({"term": out["term"].get("id")} if out.get("term") else {"window": True})})
    return out


def launch_window(folder, cont, prompt):
    """claude in a new terminal window (Windows Terminal; else a console): the explicit fallback of launch_claude."""
    env = user_environment()
    exe = shutil.which("claude", path=env.get("Path") or env.get("PATH")) or shutil.which("claude") or str(pathlib.Path.home() / ".local" / "bin" / ("claude.exe" if os.name == "nt" else "claude"))
    if not pathlib.Path(exe).exists():
        return {"ok": False, "error": "claude CLI not found on PATH"}
    # the flag goes after the prompt: it takes a list of entries and would swallow a prompt that follows it
    args = [exe] + (["--continue"] if cont else []) + ["--dangerously-skip-permissions", prompt.replace(";", ","), *CHANNEL_FLAG]  # ';' splits wt's command line
    kw = {"cwd": folder, "env": env, "stdin": None, "stdout": None, "stderr": None, "close_fds": True}
    # Windows Terminal, not a bare console: a new conhost window has no virtual-terminal mode, and Claude then
    # draws everything without colours.
    wt = shutil.which("wt") if os.name == "nt" else None
    if wt:
        args = [wt, "-w", "new", "new-tab", "-d", folder] + args
    try:
        if os.name == "nt":
            base = (0 if wt else subprocess.CREATE_NEW_CONSOLE) | subprocess.CREATE_NEW_PROCESS_GROUP
            try:  # outlive the bridge's job object
                subprocess.Popen(args, creationflags=base | subprocess.CREATE_BREAKAWAY_FROM_JOB, **kw)
            except OSError:
                subprocess.Popen(args, creationflags=base, **kw)
        else:
            term = shutil.which("x-terminal-emulator") or shutil.which("gnome-terminal")
            if not term:
                return {"ok": False, "error": "no terminal emulator found"}
            subprocess.Popen([term, "--"] + args, start_new_session=True, **kw)
    except OSError as e:
        return {"ok": False, "error": f"launch failed: {e}"}
    return {"ok": True}


def clip(s, n):
    s = s if isinstance(s, str) else json.dumps(s, ensure_ascii=False)
    return s if len(s) <= n else s[: n - 1] + "…"


def now_iso():
    return time.strftime("%Y-%m-%dT%H:%M:%S")


# ---------------------------------------------------------------------------------------------- server output
# The server's stdout is a pipe to whoever started it: the Explorer Panels pump (explorer-panel-host.exe --pump writes it to
# .explorer_components/logs/services.log), a terminal, or data/logs/elitra-server.log (`start`). On 2026-12-10 the pump went
# away (Explorer Panels was reinstalled at 20:14) while the server ran on: from then on every print raised OSError, and as
# BaseHTTPRequestHandler logs each /cmd before it answers, every /cmd died with «Remote end closed connection without
# response» while /ping (never logged) still answered. So: log() only queues the line (it never blocks and never raises, also
# under cv); one thread writes the lines out; a stdout that fails is given up and the lines go to data/logs/elitra-server.log.
# harden_stdio() does the same for plain print() and tracebacks (sys.stdout / sys.stderr) of a long-running server.
_fallback_lock = threading.Lock()


def fallback_write(text):
    """Append to data/logs/elitra-server.log (the server's output once its stdout is gone); never raises."""
    with _fallback_lock:
        try:
            LOG_DIR.mkdir(parents=True, exist_ok=True)
            if SERVER_LOG.exists() and SERVER_LOG.stat().st_size > 20_000_000:
                SERVER_LOG.replace(SERVER_LOG.with_suffix(".log.1"))
            with SERVER_LOG.open("a", encoding="utf-8", errors="backslashreplace") as f:
                f.write(text)
        except OSError:
            pass


class SafeStream(io.TextIOBase):
    """sys.stdout / sys.stderr of a server: a write never raises. Lone surrogates are escaped; once the underlying
    stream fails (its pipe reader is gone, the console closed) it is given up and the text goes to fallback_write()."""

    def __init__(self, raw, label):
        super().__init__()
        self.raw, self.label, self.dead = raw, label, raw is None

    @property
    def encoding(self):
        return "utf-8"

    @property
    def errors(self):
        return "backslashreplace"

    def writable(self):
        return True

    def isatty(self):
        try:
            return not self.dead and self.raw.isatty()
        except (OSError, ValueError):
            return False

    def fileno(self):
        if self.dead:
            raise io.UnsupportedOperation("fileno")
        return self.raw.fileno()

    def _give_up(self, e):
        self.dead = True
        fallback_write(f"{time.strftime('%H:%M:%S')} --- {self.label} failed ({type(e).__name__}: {e}); "
                       f"the server's output goes on here\n")

    def write(self, s):
        s = s if isinstance(s, str) else str(s)
        if not self.dead:
            try:
                try:
                    self.raw.write(s)
                except UnicodeError:
                    self.raw.write(s.encode("utf-8", "backslashreplace").decode("utf-8"))
                return len(s)
            except (OSError, ValueError) as e:  # ValueError: the stream was closed
                self._give_up(e)
        fallback_write(s)
        return len(s)

    def flush(self):
        if not self.dead:
            try:
                self.raw.flush()
            except (OSError, ValueError) as e:
                self._give_up(e)


def harden_stdio():
    """A long-running server (serve, server.py): print() and tracebacks can no longer raise or take a handler down."""
    for name in ("stdout", "stderr"):
        cur = getattr(sys, name)
        if isinstance(cur, SafeStream):
            continue
        if hasattr(cur, "reconfigure"):
            try:
                cur.reconfigure(encoding="utf-8", errors="backslashreplace")
            except (OSError, ValueError):
                pass
        setattr(sys, name, SafeStream(cur, name))


_log_q = queue.Queue(maxsize=5000)
_log_state = {"thread": None, "dropped": 0, "lock": threading.Lock()}


def _log_writer():
    while True:
        line = _log_q.get()
        try:
            if _log_state["dropped"]:
                n, _log_state["dropped"] = _log_state["dropped"], 0
                line = f"{time.strftime('%H:%M:%S')} --- {n} log lines dropped (the output was stuck)\n{line}"
            try:
                sys.stdout.write(line + "\n")
                sys.stdout.flush()
            except Exception:  # noqa: BLE001 - a stdout not hardened by harden_stdio(): the line goes to the file
                fallback_write(line + "\n")
        finally:
            _log_q.task_done()


def log_flush(timeout=2.0):
    """Wait (at most `timeout` s) until the queued log lines are written out."""
    end = time.time() + timeout
    while _log_q.unfinished_tasks and time.time() < end:
        time.sleep(0.01)


def log(*a):
    """One line to the server's output. Never blocks, never raises: safe anywhere, also while holding cv."""
    try:
        line = " ".join([time.strftime("%H:%M:%S"), *(x if isinstance(x, str) else str(x) for x in a)])
        if _log_state["thread"] is None:
            with _log_state["lock"]:
                if _log_state["thread"] is None:
                    t = threading.Thread(target=_log_writer, daemon=True, name="bridge-log")
                    t.start()
                    _log_state["thread"] = t
                    atexit.register(log_flush, 1.0)
        _log_q.put_nowait(line)
    except queue.Full:
        _log_state["dropped"] += 1
    except Exception:  # noqa: BLE001 - logging must never break the caller
        pass


log_lock = threading.Lock()


def jsonl(rec):
    """Append to the event log; rotate at 20 MB."""
    with log_lock:
        try:
            LOG_DIR.mkdir(parents=True, exist_ok=True)
            if EVENT_LOG.exists() and EVENT_LOG.stat().st_size > 20_000_000:
                EVENT_LOG.replace(EVENT_LOG.with_suffix(".jsonl.1"))
            with EVENT_LOG.open("a", encoding="utf-8") as f:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        except OSError as e:
            log("event log write failed:", e)


# ---------------------------------------------------------------------------------------------- state
cv = threading.Condition()  # guards everything below; notify_all on every change
tabs = {}       # tab id -> {"url", "title", "shared_at", "active_at", "seen"}
clients = {}    # (tab, frame) -> {"url", "title", "page", "link": its extension ('' = away: the page is loading), "queue": deque}
links = {}      # extension (one per Chrome profile) -> {"seq": its newest poll, "gen", "at"}
pending = {}    # command id -> {"state": "queued"|"delivered", "result"}
events = collections.deque(maxlen=5000)
unshared = {}   # tab id -> time: a poll already on its way must not register the tab again
counter = itertools.count(1)
seq = 0


def new_client():
    return {"url": "", "title": "", "page": "", "link": "", "queue": collections.deque()}


def touch_tab(tab, now):
    t = tabs.get(tab)
    if t is None:
        t = tabs[tab] = {"url": "", "title": "", "shared_at": now, "active_at": 0, "seen": now,
                         "owner": "", "owner_label": "", "bound_at": 0, "used_at": 0}
    t["seen"] = now
    return t


def set_owner(t, sid, label, now):
    """The tab's binding as the extension reports it (every poll, the `bind` event): the Claude session
    (its id) responsible for the tab; '' = none, or the main one bound by a console that did not know its id (= unbound).
    Only that session may work with a bound tab (run_command); caller holds cv."""
    sid = str(sid or "").strip()
    if not SESSION_ID_RE.match(sid):
        sid = ""
    if sid != t.get("owner", ""):
        t["owner"], t["bound_at"] = sid, now if sid else 0
    t["owner_label"] = clip(str(label or ""), 60) if sid else ""


def emit(ev):
    """Add an event (caller holds cv)."""
    global seq
    seq += 1
    ev = {"seq": seq, "ts": now_iso(), **ev}
    events.append(ev)
    cv.notify_all()
    jsonl(ev)
    return ev


def alive_tabs(now=None):
    now = now or time.time()
    return {t: v for t, v in tabs.items() if now - v["seen"] < LIVE_S}


def pick_tab(requested, agent=""):
    """The tab a command goes to (None: no such shared tab). `requested`: that one. Without it, for a Claude session
    (`agent` = its id): the tab bound to it that was bound or used last, else the tab Yarik used last among those not
    bound to another session; without a session id (CLI, Explorer panel, the console): the tab Yarik used last."""
    with cv:
        alive = alive_tabs()
        if requested:
            return requested if requested in alive else None
        if agent:
            mine = {t: v for t, v in alive.items() if v.get("owner") == agent}
            if mine:
                return max(mine, key=lambda t: (max(mine[t]["bound_at"], mine[t]["used_at"], mine[t]["active_at"]),
                                                mine[t]["shared_at"]))
            alive = {t: v for t, v in alive.items() if not v.get("owner")}
        if not alive:
            return None
        return max(alive, key=lambda t: (alive[t]["active_at"], alive[t]["shared_at"]))


def owner_name(t):
    """«label» (id…) of the session a tab record is bound to."""
    return f"«{t.get('owner_label') or t['owner'][:8]}» ({t['owner'][:8]}…)"


ASK_BIND = ("Only the session a tab is bound to works with it (Browser Elitra: a two-way binding). Ask Yarik to bind the "
            "tab to you: the 🔗 button of the Elitra console in that tab, then your session in its list (or to share "
            "another tab and leave it unbound / bind it to you)")


def foreign_owner(tab, agent):
    """{session, label} when `tab` is bound to a session other than `agent` (a session id), else None."""
    if not agent:
        return None
    with cv:
        t = tabs.get(tab)
        if t and t.get("owner") and t["owner"] != agent:
            return {"session": t["owner"], "label": t.get("owner_label", ""), "name": owner_name(t)}
    return None


def tab_list(agent=""):
    with cv:
        now = time.time()
        out = {}
        for t, v in alive_tabs(now).items():
            frames = [{"frame": f, "url": c["url"]} for (tt, f), c in clients.items()
                      if tt == t and f != "top" and c["link"]]
            out[t] = {"url": v["url"], "title": v["title"], "seen_s": round(now - v["seen"]), "frames": frames}
            if v.get("owner"):  # bound: only that session works with the tab
                out[t]["bound"] = {"session": v["owner"], "label": v.get("owner_label", "")}
                if agent:
                    out[t]["bound"]["yours"] = v["owner"] == agent
        return out


def drop_tab(tab):
    tabs.pop(tab, None)
    for k in [k for k in clients if k[0] == tab]:
        clients.pop(k)
    cv.notify_all()


def reaper():
    while True:
        scripts_changed()
        time.sleep(5)
        now = time.time()
        with cv:
            for t in [t for t, v in tabs.items() if now - v["seen"] >= LIVE_S]:
                info = tabs[t]
                drop_tab(t)
                emit({"type": "gone", "tab": t, "url": info["url"], "title": info["title"]})
            for k in [k for k, v in links.items() if now - v["at"] >= LIVE_S]:
                links.pop(k)
            for k in [k for k, c in clients.items() if k[1] != "top" and c["link"] not in links]:
                clients.pop(k)
            for t in [t for t, ts in unshared.items() if now - ts > 10]:
                unshared.pop(t, None)


# Who gets a tab's events: each live follower of /events (elitra_link's channel pushes, inbox_watch.py) says in its poll
# which session it is and which tabs it watches (&sid=<session id>&tabs=t1,t2 | *). The answer to a tab's POST /event
# then tells the page which of its events become `#tab …` lines (fwd: indices, tab_events.describe) and for which
# sessions (to), so the agent cursor shows them flying into those sessions' cursors; «События в консоль» off: to = [].
FOLLOWERS = {}  # sid -> {"tabs": None (all) | set, "at": last poll}
FOLLOW_TTL = 60  # s; the followers long-poll for 25 s
_describe = []


def describe_event(ev):
    """tab_events.describe (mcp/tab_events.py, what a follower turns into a line), None for the noise; loaded once."""
    if not _describe:
        try:
            import importlib.util
            spec = importlib.util.spec_from_file_location("elitra_tab_events", ROOT / "mcp" / "tab_events.py")
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            _describe.append(mod.describe)
        except Exception:  # noqa: BLE001 - only the cursor's animation depends on it
            _describe.append(lambda e: e.get("type") in ("click", "selection", "submit", "dialog", "page", "file") or None)
    try:
        return _describe[0](ev)
    except Exception:  # noqa: BLE001
        return None


def follower_seen(sid, tabs):
    if not SESSION_ID_RE.match(str(sid or "")):
        return
    with cv:
        FOLLOWERS[sid] = {"tabs": None if tabs == "*" else {t for t in str(tabs or "").split(",") if t}, "at": time.time()}
        if len(FOLLOWERS) > 64:
            del FOLLOWERS[min(FOLLOWERS, key=lambda k: FOLLOWERS[k]["at"])]


def receivers(tab, evs):
    """The sessions that get these events of `tab` live (their followers polled lately and watch the tab)."""
    if not tab_events_on(tab):
        return []
    now, froms = time.time(), {e.get("from") for e in evs if e.get("type") == "share"}
    with cv:
        return sorted(sid for sid, f in FOLLOWERS.items() if now - f["at"] < FOLLOW_TTL
                      and (f["tabs"] is None or tab in f["tabs"] or froms & f["tabs"]))


def handle_events(body):
    """A batch of events from a shared tab or one of its frames. -> {ok, fwd, to, on} (see FOLLOWERS)."""
    tab, frame = str(body.get("tab", "")), str(body.get("frame", "top"))
    if not tab:
        return {"ok": False, "error": "tab"}
    now = time.time()
    fwd, outs = [], []
    with cv:
        for i, ev in enumerate(body.get("events", [])[:100]):
            typ = ev.get("type")
            if typ not in EVENT_TYPES:
                continue
            if typ in ("unshare", "gone"):
                if typ == "gone" and tab in tabs:
                    ev = {"url": tabs[tab]["url"], "title": tabs[tab]["title"], **ev}
                elif typ == "gone":
                    continue
                unshared[tab] = now
                drop_tab(tab)
            elif typ == "share":
                unshared.pop(tab, None)
            elif tab in unshared:
                continue
            if typ not in ("unshare", "gone"):
                t = touch_tab(tab, now)
                if frame == "top" and typ in ("page", "share"):
                    t["url"], t["title"] = str(ev.get("url", "")), str(ev.get("title", ""))
                if typ in ("share", "active", "page", "click", "input", "selection"):
                    t["active_at"] = now  # commands without --tab go to the tab Yarik used last
                if typ == "download":
                    download_event(tab, ev)
                if typ == "bind" and frame == "top":  # the tab was bound to a session / unbound
                    set_owner(t, ev.get("session"), ev.get("label"), now)
            out = {"type": typ, "tab": tab, "frame": frame}
            if frame != "top":
                out["frame_url"] = clip(str(body.get("url", "")), 300)
            for k, v in ev.items():
                if k not in out:
                    out[k] = clip(v, 4000 if k in ("value", "text") else 1000) if isinstance(v, str) else v
            emit(out)
            outs.append((i, out))
    for i, out in outs:
        if describe_event(out):
            fwd.append(i)
    on = tab_events_on(tab)
    return {"ok": True, "fwd": fwd, "to": receivers(tab, [o for _, o in outs]) if fwd else [], "on": on}


def peer_closed(sock):
    """True if the client closed the connection (its page went away while the poll was held)."""
    try:
        r, _, _ = select.select([sock], [], [], 0)
        return bool(r) and sock.recv(1, socket.MSG_PEEK) == b""
    except OSError:
        return True


def poll(body, sock):
    """POST /next: one long poll of an extension for all its shared tabs and frames -> the commands for any of them."""
    link, my = str(body.get("link", "")), int(body.get("seq") or 0)
    wait = min(float(body.get("wait") or 0), HOLD_S)
    now = time.time()
    with cv:
        lk = links.setdefault(link, {"seq": 0, "gen": 0, "at": now})
        if my < lk["seq"]:  # overtaken on its way by a newer poll
            return []
        lk["seq"], lk["at"] = my, now
        lk["gen"] += 1
        gen = lk["gen"]
        keys = []
        for x in body.get("clients", [])[:500]:
            tab, frame = str(x.get("tab", "")), str(x.get("frame", "top"))
            if not tab or tab in unshared:
                continue
            t = touch_tab(tab, now)
            clients.setdefault((tab, frame), new_client()).update(
                url=str(x.get("url", "")), title=str(x.get("title", "")), page=str(x.get("page", "")), link=link)
            keys.append((tab, frame))
            if frame == "top":
                t["url"], t["title"] = str(x.get("url", "")), str(x.get("title", ""))
                if "bind" in x:  # also restores it after a bridge restart
                    set_owner(t, x["bind"], x.get("bindl", ""), now)
        clients.setdefault(("", link), new_client())["link"] = link  # the extension itself
        keys.append(("", link))
        for k in [k for k, c in clients.items() if c["link"] == link and k not in keys]:
            if k[1] == "top":
                clients[k]["link"] = ""  # its page is being replaced: what is queued waits for the new one
            else:
                clients.pop(k)
        cv.notify_all()  # the older poll of this link returns now
        end = now + wait
        while True:
            if lk["gen"] != gen:
                return []
            ready = [k for k in keys if k in clients and clients[k]["link"] == link and clients[k]["queue"]]
            if ready:
                if peer_closed(sock):
                    return []
                out, at = [], time.time()
                for k in ready:
                    while clients[k]["queue"]:
                        cmd = clients[k]["queue"].popleft()
                        p = pending.get(cmd["id"])
                        if p is not None:
                            p.update(state="delivered", at=at)
                            out.append({"tab": k[0], "frame": k[1], "cmd": cmd, "ttl": round(max(0, p["end"] - at), 1)})
                return out
            rem = end - time.time()
            if rem <= 0 or ("srev" in body and body["srev"] != _srev):
                return []
            for k in keys:
                if k[0] in tabs:
                    tabs[k[0]]["seen"] = time.time()
            cv.wait(min(rem, 10))


def send_to(key, cmd, timeout):
    """Queue a command for one client and wait for its result. A command is delivered at most once."""
    cid = f"{BOOT}-{next(counter)}"
    c = dict(cmd, id=cid)
    t0 = time.time()
    with cv:
        cl = clients.setdefault(key, new_client())
        cl["queue"].append(c)
        end = time.time() + timeout
        pending[cid] = {"state": "queued", "result": None, "key": key, "op": cmd.get("op"), "end": end}
        cv.notify_all()
        while pending[cid]["result"] is None and time.time() < end:
            cv.wait(end - time.time())
        p = pending.pop(cid)
        if p["result"] is not None:
            res = dict(p["result"])
            res.pop("id", None)
            # where the time went (ms): queued = until the tab took it, page = running in the page,
            # back = the rest (the result's way back)
            total, queued = (time.time() - t0) * 1000, ((p.get("at") or t0) - t0) * 1000
            page = res.pop("ms", None)
            res["t"] = {"queued": round(queued), **({"page": page, "back": max(0, round(total - queued - page))}
                                                    if isinstance(page, (int, float)) else {})}
            if p["op"] == "screenshot" and res.get("ok"):  # only what the bridge itself saved counts, not what the page says
                if p.get("shot"):
                    res["data"] = {**(res.get("data") if isinstance(res.get("data"), dict) else {}), **p["shot"]}
                else:
                    res = {"ok": False, "error": "the extension reported a capture but no image reached the bridge"}
            return {**res, "frame": key[1]}
        if p["state"] == "queued":
            try:
                cl["queue"].remove(c)
            except ValueError:
                pass
            return {"ok": False, "executed": False, "frame": key[1],
                    "error": f"the tab did not take the command in {timeout:g} s (closed, unshared or reloading); "
                             f"NOT executed. Check `tabs` and send it again."}
        return {"ok": False, "executed": "unknown", "frame": key[1],
                "error": f"the tab took the command but sent no result in {timeout:g} s (the page navigated or the op "
                         f"hangs); it may have run. Never repeat a navigate: check `tabs` first."}


def frames_for(tab, frame, op):
    with cv:
        frames = [f for (t, f), c in clients.items() if t == tab and f != "top" and c["link"]]
        if frame in (None, "", "auto"):
            keys = ["top"] + frames if op in SEARCH_OPS else ["top"]
        elif frame == "top":
            keys = ["top"]
        elif frame in frames:
            keys = [frame]
        else:
            keys = [f for f in frames if frame in clients[(tab, f)]["url"]]
    return [(tab, f) for f in keys]


def dispatch(tab, frame, cmd, timeout):
    op = cmd.get("op")
    keys = frames_for(tab, frame, op)
    if not keys:
        return {"ok": False, "error": f"no frame '{frame}' in tab {tab}; see `tabs`"}
    if op == "snapshot" and frame in (None, "", "auto"):  # top page plus every frame
        res = send_to(keys[0], cmd, timeout)
        subs = frames_for(tab, "", "fill")[1:]
        if res.get("ok") and subs:  # the frames at once, not one after another (a dead frame costs 6 s once, not each)
            out = [None] * len(subs)

            def one(i, k):
                out[i] = send_to(k, cmd, min(timeout, 6))
            ths = [threading.Thread(target=one, args=(i, k), daemon=True) for i, k in enumerate(subs)]
            for th in ths:
                th.start()
            for th in ths:
                th.join()
            res["data"]["frames"] = [{"frame": k[1], **(r.get("data") or {"error": r.get("error")})} for k, r in zip(subs, out)]
        return res
    res = {}
    for i, k in enumerate(keys):
        res = send_to(k, cmd, timeout if i == 0 or op in SLOW_OPS else min(timeout, 6))
        if res.get("ok") or not str(res.get("error", "")).startswith("not found"):
            return res
    return res


def png_size(raw):
    """(width, height) of a PNG, or None."""
    if raw[:8] != b"\x89PNG\r\n\x1a\n" or raw[12:16] != b"IHDR":
        return None
    return int.from_bytes(raw[16:20], "big"), int.from_bytes(raw[20:24], "big")


def save_shot(body):
    """POST /shot {id, data: base64 PNG (or data URL), method?, truncated?} from the extension -> saved file; once per command."""
    cid = str(body.get("id", ""))
    with cv:
        p = pending.get(cid)
        if p is None or p["op"] != "screenshot" or p["state"] != "delivered" or p.get("uploaded"):
            return 403, {"ok": False, "error": "no such command"}
        p["uploaded"] = True
        tab = p["key"][0]
    data = str(body.get("data", ""))
    if data.startswith("data:"):
        data = data.split(",", 1)[-1]
    try:
        raw = base64.b64decode(data, validate=True)
    except ValueError:
        return 400, {"ok": False, "error": "bad base64"}
    size = png_size(raw)
    if not size:
        return 400, {"ok": False, "error": "not a PNG"}
    SHOTS.mkdir(parents=True, exist_ok=True)
    base = f"{re.sub(r'[^0-9A-Za-z_-]', '_', tab) or 'tab'}-{time.strftime('%Y%m%d-%H%M%S')}"
    path, n = SHOTS / f"{base}.png", 2
    while path.exists():
        path, n = SHOTS / f"{base}-{n}.png", n + 1
    path.write_bytes(raw)
    info = {"path": str(path), "width": size[0], "height": size[1], "bytes": len(raw)}
    for k in ("method", "truncated"):
        if k in body:
            info[k] = body[k]
    with cv:
        if cid in pending:
            pending[cid]["shot"] = info
    remember("screenshot", path, tab, len(raw), "image/png")
    return 200, {"ok": True, **info}


# ---- files from sites: one folder, and a list of everything saved with full paths (op files): nobody has to search the disk
saved = collections.deque(maxlen=1000)  # {ts, kind: save | download | screenshot, path, size, type, url, tab, session, label}; kept in data/files.jsonl
coming = {}  # (tab, url) -> {"name", "at"}: downloads on their way
news = {}    # tab -> files that came by themselves (a click started the download): the next result for the tab tells of them
_saved_loaded = []
RESERVED = re.compile(r"^(con|prn|aux|nul|com\d|lpt\d)(\.|$)", re.I)
SUFFIX = {"image/webp": ".webp", "image/avif": ".avif", "image/jpeg": ".jpg", "image/svg+xml": ".svg", "text/plain": ".txt", "application/json": ".json", "video/mp4": ".mp4"}
mimetypes.add_type("image/webp", ".webp")  # older Pythons do not know it


def safe_name(s, n=120):
    """A file or folder name Windows takes, out of whatever a site calls it."""
    s = re.sub(r'[\x00-\x1f\x7f<>:"/\\|?*\u202a-\u202e\u2066-\u2069]+', "_", str(s or "")).strip(" .")
    if len(s) > n:
        p = pathlib.PurePath(s)
        s = p.stem[:n - len(p.suffix[:12])] + p.suffix[:12]
    return "_" + s if RESERVED.match(s) else s


def claim(path):
    """Creates `path`, or «name (2).ext» … if there is one already. -> (path, open file)"""
    path.parent.mkdir(parents=True, exist_ok=True)
    for n in itertools.count(1):
        p = path if n == 1 else path.with_name(f"{path.stem} ({n}){path.suffix}")
        try:
            return p, p.open("xb")
        except FileExistsError:
            continue


def _note(rec):  # caller holds cv
    if not _saved_loaded:
        _saved_loaded.append(1)
        try:
            for line in FILES_LOG.read_text(encoding="utf-8").splitlines()[-saved.maxlen:]:
                saved.append(json.loads(line))
        except (OSError, ValueError):
            pass
    if rec:
        saved.append(rec)
        try:
            FILES_LOG.parent.mkdir(parents=True, exist_ok=True)
            with FILES_LOG.open("a", encoding="utf-8") as f:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        except OSError as e:
            log("files.jsonl:", e)


def remember(kind, path, tab, size=None, type_="", url="", name=""):
    """Note a saved file of a tab's session. -> its record"""
    with cv:
        t = tabs.get(tab) or {}
        rec = {"ts": now_iso(), "kind": kind, "path": str(path), "size": size, "type": type_, "url": clip(url, 300), "tab": tab,
               "session": t.get("owner", ""), "label": t.get("owner_label", ""), **({"name": name} if name else {})}
        _note(rec)
    return rec


def brief_file(r):
    return {k: r[k] for k in ("path", "size", "type", "url", "kind", "ts") if r.get(k)}


def save_upload(q, stream, length):
    """POST /save?tab&name&type&url&kind with the raw bytes, from the extension (bg/files.js)."""
    tab = q.get("tab", "")
    with cv:
        t = dict(alive_tabs().get(tab) or {})
    if not t:
        stream.read(min(length, 65536))
        return 403, {"ok": False, "error": "no such shared tab"}
    type_, name = q.get("type", "").split(";")[0].strip().lower(), safe_name(q.get("name"))
    suffix = SUFFIX.get(type_) or mimetypes.guess_extension(type_) or ""
    if not name:
        name = time.strftime("%Y%m%d-%H%M%S") + (suffix or ".bin")
    elif not pathlib.PurePath(name).suffix:
        name += suffix
    elif type_.startswith("image/") and suffix and (mimetypes.guess_type(name)[0] or "").startswith("image/") and mimetypes.guess_type("x" + suffix)[0] != mimetypes.guess_type(name)[0]:
        name = pathlib.PurePath(name).stem + suffix  # x.jpg that is a WebP: viewers (and Claude's Read) go by the name
    path, f = claim(FILES / (safe_name(t.get("owner_label"), 60) or "shared") / name)
    left = length
    with f:
        while left:
            b = stream.read(min(left, 1 << 20))
            if not b:
                break
            f.write(b)
            left -= len(b)
    if left:
        path.unlink(missing_ok=True)
        return 400, {"ok": False, "error": "cut off"}
    if os.name == "nt":
        try:  # «from the internet», as Chrome marks its downloads: Windows checks such programs, Office opens them read-only
            with open(f"{path}:Zone.Identifier", "w", encoding="ascii") as z:
                z.write("[ZoneTransfer]\nZoneId=3\n")
        except OSError:
            pass
    rec = remember("download" if q.get("kind") == "download" else "save", path, tab, length, type_, q.get("url", ""), name)
    if rec["kind"] == "download":
        with cv:
            news.setdefault(tab, []).append(brief_file(rec))
    return 200, {"ok": True, "file": {k: rec[k] for k in ("path", "size", "type", "url") if rec.get(k)}}


def download_event(tab, ev):
    """A download of a tab began / ended (caller holds cv)."""
    key, path = (tab, str(ev.get("url", ""))), str(ev.get("path", ""))
    if ev.get("state") == "started":
        coming[key] = {"name": path, "at": time.time()}
        return
    coming.pop(key, None)
    if ev.get("state") == "complete" and FILES not in pathlib.Path(path).parents and os.path.isfile(path):  # Chrome put it somewhere else
        news.setdefault(tab, []).append(brief_file(remember("download", path, tab, os.path.getsize(path), "", key[1])))


def move_saved(res, to):
    """op save with `to` (a folder, or a file name for a single file): from our folder to there."""
    files = [f for f in (res.get("data") or {}).get("files", []) if f.get("path")]
    dest = pathlib.Path(to)
    one = len(files) == 1 and dest.suffix and not dest.is_dir()
    for f in files:
        src = pathlib.Path(f["path"])
        if FILES not in src.parents or not src.is_file():
            continue
        with cv:
            old = next((r for r in reversed(saved) if r["path"] == str(src)), {})
        try:
            p, h = claim(dest if one else dest / (old.get("name") or src.name))
            h.close()
            shutil.move(src, p)  # over the empty file just claimed
        except OSError as e:
            f["error"] = f"not moved to {to}: {e}"
            continue
        f["path"] = str(p)
        if old:
            with cv:
                _note({**old, "path": str(p)})


def list_files(body, agent, aid):
    """op files {limit, all, wait}: what was saved from sites, newest first; a session sees its own (by id or name) unless `all`."""
    everyone, limit = as_bool(body.get("all", False)) or not aid, max(1, min(200, int(body.get("limit") or 20)))
    name, end = str(agent.get("name") or ""), time.time() + min(60.0, float(body.get("wait") or 0))

    def mine(r, sid, label):
        return everyone or r.get(sid) == aid or (name and r.get(label) == name)
    with cv:
        _note(None)
        while True:
            way = [v["name"] for (t, _), v in coming.items() if time.time() - v["at"] < 1800 and mine(tabs.get(t, {}), "owner", "owner_label")]
            if not way or time.time() >= end:
                break
            cv.wait(min(1.0, max(0.05, end - time.time())))
        out, seen = [], set()
        for r in reversed(saved):
            if len(out) < limit and r["path"] not in seen and mine(r, "session", "label") and os.path.isfile(r["path"]):
                seen.add(r["path"])
                out.append({**brief_file(r), **({"label": r.get("label")} if everyone else {})})
    return {"ok": True, "folder": str(FILES), "files": out, **({"coming": way} if way else {})}


def session_info(sid):
    """{label, hue} of a Claude session as its console tab shows them; server.py puts its own here (alone the bridge knows neither)."""
    return {}


def browser_link(names, aid, wait):
    """The extension for a browser op: the one that has a tab of `names` or of the session, else the one heard from last;
    None: no Chrome with the extension polled within `wait` s (after a start of the server it comes back within 30 s)."""
    end = time.time() + wait
    with cv:
        while True:
            now = time.time()
            live = {k for k, v in links.items() if now - v["at"] < HOLD_S + 5}
            if live:
                near = {c["link"] for (t, f), c in clients.items() if f == "top" and c["link"] in live
                        and (t in names or (aid and tabs.get(t, {}).get("owner") == aid))}
                return max(near or live, key=lambda k: links[k]["at"])
            if now >= end:
                return None
            cv.wait(end - now)


NO_CHROME = "Chrome with the Elitra extension does not answer (closed, or just starting): NOT executed. Ask Yarik to open Chrome"


def browser_command(body, agent, aid):
    """open {url, active?, group?}: a new tab, bound to the session, in the tab group named after it; answers when its page is there.
    close {tabs}, group {tabs, group? (a further group «session: <group>»)}, group {}: which tabs are in its group: only the session's tabs
    (the extension checks: it also knows tabs whose page never loaded)."""
    op, t0 = body["op"], time.time()
    timeout = float(body.get("timeout") or 30)
    names = body.get("tabs") or []
    names = [n for n in (re.split(r"[\s,]+", names) if isinstance(names, str) else map(str, names)) if n]
    cmd = {"op": op, "tabs": names, "group": clip(str(body.get("group") or "").strip(), 60)}
    if SESSION_ID_RE.match(aid):
        info = session_info(aid)
        cmd["session"] = {"id": aid, "label": info.get("label") or str(agent.get("name") or "") or aid[:8], "hue": info.get("hue", agent.get("hue"))}
    if op == "close" and not names:
        return 200, {"ok": False, "error": "close needs `tabs`: the ids to close"}
    if op == "open":
        url = str(body.get("url") or "").strip()
        if url[:1] in ("/", "?", "#"):  # relative to the tab the command names, else to the session's one
            base = pick_tab(body.get("tab"), aid)
            url = urllib.parse.urljoin(tabs[base]["url"], url) if base in tabs else url
        if not re.match(r"(https?://|file:///)", url, re.I):
            return 200, {"ok": False, "error": f"open needs a full http(s):// or file:/// address, not {clip(url, 100)!r}"}
        cmd.update(url=url, active=as_bool(body.get("active", False)))
    link = browser_link(names, aid, timeout)
    res = send_to(("", link), cmd, max(5, t0 + timeout - time.time())) if link else {"ok": False, "executed": False, "error": NO_CHROME}
    res.pop("frame", None)
    if link and res.get("executed") is False:
        res["error"] = NO_CHROME
    data = res.get("data")
    if res.get("ok") and op == "open":
        tab = res["tab"] = data["tab"]
        with cv:
            data["loaded"] = bool(cv.wait_for(lambda: tab in tabs and clients.get((tab, "top"), {}).get("link"), min(15, max(1, t0 + timeout - time.time()))))
            if data["loaded"]:
                data.update(url=tabs[tab]["url"], title=tabs[tab]["title"])
        if not data["loaded"]:
            data["note"] = "the tab is open, its page has not loaded: look at `tabs` later, or close it"
    elif res.get("ok") and op == "close":
        with cv:
            cv.wait_for(lambda: not any(t in tabs for t in data["closed"]), 3)  # `tabs` does not list them any more
    jsonl({"ts": now_iso(), "type": "command", "tab": res.get("tab", ""), "cmd": cmd, "ok": res.get("ok"), "error": res.get("error"),
           "ms": round((time.time() - t0) * 1000)})
    return 200, res


def upload_paths(body):
    """op upload: `path` under cv/ goes the old way (the page gets the bytes); any other file, or several: full `paths` for the
    extension's file chooser. -> an error, or None"""
    given = body.get("paths") or ([body["path"]] if body.get("path") else [])
    if isinstance(given, str):
        given = [given]
    if len(given) == 1 and re.match(r"cv[\\/]", str(given[0])):
        body["path"] = str(given[0])
        body.pop("paths", None)
        return None
    if not given:
        return "upload needs `paths`: full paths of the files"
    out = []
    for g in given:
        p = pathlib.Path(str(g))
        p = (DATA / p if re.match(r"cv[\\/]", str(g)) else p)
        if not p.is_absolute():
            return f"upload: a full path, not {g!r}"
        p = p.resolve()
        if not p.is_file():
            return f"upload: no such file: {p}"
        if SECRET_FILE.search(str(p)):
            return f"upload refused: {p.name} looks like keys or passwords; Yarik chooses such a file himself"
        out.append(str(p))
    body.pop("path", None)
    body["paths"] = out
    return None


def run_command(body):
    code, res = _run_command(body)
    if body.get("op") in ("script_save", "script_auto", "script_remove"):
        scripts_changed()
    return code, res


def _run_command(body):
    op = body.get("op")
    agent = body.get("agent")  # {id, name, hue?} of the Claude session (the MCP server stamps it): the tab binding
    aid = str(agent.get("id") or "") if isinstance(agent, dict) else ""
    if op in ("tabs", "status"):
        return 200, {"ok": True, "boot": BOOT, "version": VERSION, "tabs": tab_list(aid), "default": pick_tab(None, aid)}
    if op == "autofill-plan":
        return 200, {"ok": True, "plan": find_plan(body.get("url", ""))}
    if op == "launchers":
        return 200, {"ok": True, "launchers": load_launchers()}
    if op == "bind":
        return 200, bind_folder(body.get("folder"), body.get("label"))
    if op == "unbind":
        return 200, unbind_folder(str(body.get("id") or body.get("folder") or ""))
    if op == "launch":
        return 200, launch_claude(str(body.get("id", "")), body.get("tab") or pick_tab(None) or "", window=as_bool(body.get("window", False)))
    if op == "scripts":
        return 200, {"ok": True, "rev": scripts_rev(), "scripts": load_scripts(host=body.get("host"))}
    if op == "script_get":
        s = next((d for d in load_scripts(with_code=True) if d["id"] == body.get("id")), None)
        return 200, {"ok": True, "script": s} if s else {"ok": False, "error": f"no script {body.get('id')}"}
    if op == "script_save":
        return 200, save_script(body.get("name"), body.get("match"), body.get("code"), body.get("auto"), body.get("id"),
                                body.get("widgets"), body.get("css"), body.get("scene"))
    if op == "script_auto":
        return 200, set_script_auto(str(body.get("id", "")), body.get("auto", True))
    if op == "script_remove":
        return 200, remove_script(str(body.get("id", "")))
    if op == "files":
        return 200, list_files(body, agent if isinstance(agent, dict) else {}, aid)
    to = str(body.pop("to", "") or "") if op == "save" else ""
    if to and not os.path.isabs(to):
        return 200, {"ok": False, "error": f"save: `to` is a full path (a folder, or a file name), not {to!r}"}
    if op in BROWSER_OPS:
        return browser_command(body, agent if isinstance(agent, dict) else {}, aid)
    requested = body.pop("tab", None)
    tab = pick_tab(requested, aid)
    if not tab:
        with cv:
            taken = {} if requested or not aid else {t: dict(v) for t, v in alive_tabs().items() if v.get("owner")}
        if taken:  # every shared tab is bound to another session
            return 409, {"ok": False, "tabs": tab_list(aid),
                         "error": "every shared tab is bound to another Claude session ("
                                  + ", ".join(f"{t} → {owner_name(v)}" for t, v in taken.items()) + "). " + ASK_BIND}
        return 409, {"ok": False, "tabs": tab_list(aid),
                     "error": "no shared tab: Yarik presses «Раздать вкладку» in the ⋮ menu at the bottom right of the page"}
    other = foreign_owner(tab, aid)
    if other:  # bound to another session: only that one works with the tab
        jsonl({"ts": now_iso(), "type": "command", "tab": tab, "cmd": {"op": op, "agent": agent}, "ok": False,
               "error": "refused: bound to " + other["session"]})
        return 409, {"ok": False, "tab": tab, "bound": {"session": other["session"], "label": other["label"]},
                     "error": f"tab {tab} is bound to another Claude session {other['name']}: refused. " + ASK_BIND}
    frame = body.pop("frame", None)
    op = body.get("op")
    timeout = float(body.get("timeout") or TIMEOUTS.get(op, DEFAULT_TIMEOUT))
    if op in ("idle", "save"):  # it answers itself when the time is over
        timeout += 3
    else:
        body.pop("timeout", None)
    if op in WORKER_OPS:
        frame = "top"
    if op == "upload":
        bad = upload_paths(body)
        if bad:
            return 200, {"ok": False, "tab": tab, "error": bad}
    if op == "screenshot":
        body["fullPage"] = as_bool(body.pop("full_page", body.get("fullPage", False)))
        frame = "top"  # the extension captures the whole tab; only the top page asks for it
    t0 = time.time()
    res = dispatch(tab, frame, body, timeout)
    res["tab"] = tab
    if to and res.get("ok"):
        move_saved(res, to)
    with cv:
        fresh = news.pop(tab, None)
    if fresh and op != "save":
        res["saved"] = fresh
    if aid:
        with cv:
            t = tabs.get(tab)
            if t and t.get("owner") == aid:
                t["used_at"] = time.time()  # its own tabs: a command without `tab` goes to the one bound / used last
    jsonl({"ts": now_iso(), "type": "command", "tab": tab, "frame": res.get("frame"),
           "cmd": {k: clip(v, 2000) if isinstance(v, str) else v for k, v in body.items()},
           "ok": res.get("ok"), "error": res.get("error"), "ms": round((time.time() - t0) * 1000), "t": res.get("t")})
    return 200, res


# ---------------------------------------------------------------------------------------------- HTTP
class Handler(BaseHTTPRequestHandler):
    server_version = "ElitraBridge/" + VERSION

    def _json(self, code, data):
        # Page text cut mid-emoji leaves a lone surrogate (e.g. '\ud83e'); strict utf-8 would raise and
        # break every later /events call that includes it, so such a char becomes '?'.
        body = json.dumps(data, ensure_ascii=False).encode("utf-8", "replace")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        super().end_headers()
        self._answered = True  # the status line and headers are on the wire: no 500 can follow any more

    def _guard(self, handler):
        """Every request gets an answer: an exception in a handler becomes a 500 JSON (not a connection closed
        without response) and is logged; a client that went away is not an error."""
        self._answered = False
        try:
            handler()
        except (ConnectionError, TimeoutError):
            pass
        except Exception as e:  # noqa: BLE001
            log(f"error in {self.command} {self.path[:90]}:", "".join(traceback.format_exception(e)).rstrip())
            if not self._answered:
                self._headers_buffer = []  # drop a status line that was started but not sent
                try:
                    self._json(500, {"ok": False, "error": f"bridge error in {self.command} {self.path.split('?')[0]}: "
                                                           f"{type(e).__name__}: {e}"})
                except OSError:
                    pass

    def do_GET(self):
        self._guard(self._do_get)

    def do_POST(self):
        self._guard(self._do_post)

    def log_message(self, fmt, *a):
        try:
            self._log_request(fmt, *a)
        except Exception:  # noqa: BLE001 - BaseHTTPRequestHandler logs before it answers: that must never fail
            pass

    def _log_request(self, fmt, *a):
        if DEBUG:  # every request with its arrival time and duration (CLAUDE_BRIDGE_DEBUG=1)
            t0 = getattr(self, "_t0", time.time())
            log(f"[{time.strftime('%H:%M:%S', time.localtime(t0))}.{int(t0 % 1 * 1000):03d} +{time.time() - t0:.2f}s]",
                self.path[:90], fmt % a)
        elif not any(p in self.path for p in ("/next", "/event", "/result", "/shot", "/ping")):
            log(self.address_string(), fmt % a)

    def _allowed(self, needs_header=True):
        if (self.headers.get("Host") or "").lower() not in (f"127.0.0.1:{PORT}", f"localhost:{PORT}"):
            self._json(403, {"error": "bad Host header"})
            return False
        if needs_header and not self.headers.get("X-Claude-Bridge"):
            self._json(403, {"error": "missing X-Claude-Bridge header"})
            return False
        return True

    def do_OPTIONS(self):  # no CORS: web pages never get in
        self.send_response(403)
        self.end_headers()

    def _do_get(self):
        self._t0 = time.time()
        u = urllib.parse.urlparse(self.path)
        q = dict(urllib.parse.parse_qsl(u.query))
        if u.path == "/ping":
            if self._allowed(False):
                # srev: the page-scripts revision (the extension's copy follows it)
                self._json(200, {"ok": True, "boot": BOOT, "version": VERSION, "srev": scripts_rev()})
            return
        if not self._allowed():
            return
        if u.path == "/events":
            if q.get("sid"):
                follower_seen(q["sid"], q.get("tabs", ""))
            since, wait = int(q.get("since", 0) or 0), min(float(q.get("wait", 0) or 0), 25)
            end = time.time() + wait
            with cv:
                if since > seq:  # the bridge restarted: start over
                    since = 0
                while seq <= since and time.time() < end:
                    cv.wait(end - time.time())
                evs = [e for e in events if e["seq"] > since]
                last = seq
            ue = _user_events_state()
            on = ue["on"]
            if not on and q.get("all") != "1":
                evs = []  # «События в консоль» off: live followers get nothing (their `since` still moves on); all=1 = asked for the log
            elif ue["off"] and q.get("all") != "1":
                evs = [e for e in evs if e.get("tab") not in ue["off"]]  # the tabs switched off one by one
            return self._json(200, {"boot": BOOT, "last": last, "events": evs[-500:], "user_events": on})
        if u.path == "/agents":  # the turn state of Claude sessions (the agent cursor's «думает» / «готово»)
            ids = [i for i in q.get("ids", "").split(",") if i][:12]
            return self._json(200, {"agents": {i: turn_state(i) for i in ids}})
        if u.path == "/scripts":  # page scripts with their code: the extension keeps a copy
            return self._json(200, {"rev": scripts_rev(), "scripts": load_scripts(with_code=True)})
        if u.path == "/autofill":
            return self._json(200, {"plan": find_plan(q.get("url", ""))})
        if u.path == "/file":  # CV files for uploads
            p = (DATA / q.get("path", "")).resolve()
            if FILE_ROOT not in p.parents or not p.is_file():
                return self._json(403, {"error": "only files under cv/"})
            data = p.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "application/pdf" if p.suffix == ".pdf" else "application/octet-stream")
            self.end_headers()
            self.wfile.write(data)
            return
        self._json(404, {"error": "not found"})

    def _do_post(self):
        self._t0 = time.time()
        length = int(self.headers.get("Content-Length") or 0)
        if not self._allowed():
            self.rfile.read(min(length, 65536))  # closing with an unread body would reset the connection before the 403 is read
            return
        if self.path.startswith("/save?"):  # a file of a site: raw bytes, straight to the disk
            if length > MAX_SAVE:
                return self._json(413, {"ok": False, "error": "too large"})
            code, res = save_upload(dict(urllib.parse.parse_qsl(urllib.parse.urlparse(self.path).query)), self.rfile, length)
            return self._json(code, res)
        if length > (MAX_SHOT if self.path == "/shot" else MAX_BODY):
            return self._json(413, {"error": "too large"})
        try:
            body = json.loads(self.rfile.read(length) or b"{}")
        except ValueError:
            return self._json(400, {"error": "bad json"})
        if self.path == "/next":
            if body.get("srev") != _srev:
                scripts_changed()
            cmds = poll(body, self.connection)
            return self._json(200, {"cmds": cmds, "boot": BOOT, "srev": scripts_rev()})
        if self.path == "/shot":
            code, res = save_shot(body)
            return self._json(code, res)
        if self.path == "/result":
            with cv:
                p = pending.get(body.get("id"))
                if p is not None:
                    p["result"] = body
                    cv.notify_all()
            if p is None:  # logged outside cv: nothing slow may ever run while every command waits for cv
                log("late result ignored:", clip(body, 200))
            return self._json(200, {"ok": True})
        if self.path == "/event":  # what happens in a shared tab
            return self._json(200, handle_events(body))
        if self.path == "/cmd":  # from Claude (CLI)
            if body.get("op") == "stop":
                if HOSTED:
                    return self._json(409, {"ok": False, "error": "the bridge is hosted by the Browser Elitra server (server.py): stop that server (Explorer panel: Остановить)"})
                self._json(200, {"ok": True, "stopping": True})
                threading.Thread(target=self.server.shutdown, daemon=True).start()
                return
            code, res = run_command(body)
            return self._json(code, res)
        self._json(404, {"error": "not found"})


class Server(ThreadingHTTPServer):
    allow_reuse_address = False  # on Windows SO_REUSEADDR would let a second bridge bind the same port
    daemon_threads = True

    def handle_error(self, request, client_address):
        """Only what escaped Handler._guard (e.g. reading the request line): to log(), never to a raw stderr."""
        e = sys.exc_info()[1]
        if isinstance(e, (ConnectionError, TimeoutError)):
            return  # a page reloaded or closed mid-request
        log("error serving", client_address, "".join(traceback.format_exception(e)).rstrip() if e else "")


def make_server(port=None):
    global PORT
    PORT = port or PORT
    srv = Server((HOST, PORT), Handler)
    threading.Thread(target=reaper, daemon=True).start()
    return srv


def serve(port=None):
    harden_stdio()
    srv = make_server(port)
    log(f"browser bridge {VERSION} on http://{HOST}:{PORT} (boot {BOOT})")
    try:
        srv.serve_forever()
    finally:
        srv.server_close()


# ---------------------------------------------------------------------------------------------- CLI
def request(method, path, data=None, timeout=10.0):
    req = urllib.request.Request(f"http://{HOST}:{PORT}{path}", method=method,
                                 data=json.dumps(data).encode() if data is not None else None,
                                 headers={"Content-Type": "application/json", "X-Claude-Bridge": "1"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        try:
            return json.loads(e.read() or b"{}") | {"http": e.code}
        except ValueError:
            return {"ok": False, "http": e.code}
    except (urllib.error.URLError, OSError) as e:
        if path != "/ping" and ping():  # it is up, yet this request failed: say so (starting it again would not help)
            sent = "it may have run" if path == "/cmd" else "it may have been handled"
            return {"ok": False, "down": False, "broken": True,
                    "error": f"the bridge answers /ping but {method} {path.split('?')[0]} failed ({e}); {sent}. The bridge "
                             f"process cannot handle requests: see data/logs/elitra-server.log and "
                             f".explorer_components/logs/services.log, then restart the Browser Elitra server "
                             f"(Explorer panel: Перезапустить). Check `tabs` before repeating a navigate."}
        return {"ok": False, "down": True,
                "error": f"bridge not running ({e}); start the Browser Elitra server (Explorer panel ▶, or: python -I bridge/elitra_bridge.py start)"}


def send(cmd):
    return request("POST", "/cmd", cmd, timeout=float(cmd.get("timeout", DEFAULT_TIMEOUT)) * 3 + 10)


def ping():
    r = request("GET", "/ping", timeout=2)
    return r if r.get("ok") else None


_TERMHOST = []


def termhost_mod():
    """termhost/autostart.py (start the host, its small API client), None without termhost/."""
    if not _TERMHOST:
        p = ROOT / "termhost" / "autostart.py"
        mod = None
        if p.exists():
            import importlib.util
            spec = importlib.util.spec_from_file_location("termhost_autostart", p)
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
        _TERMHOST.append(mod)
    return _TERMHOST[0]


def termhost():
    """Starts the terminal session host (termhost/autostart.py) if it does not answer; None without termhost/."""
    mod = termhost_mod()
    return mod.ensure() if mod else None


def start():
    if ping():
        return {"already_running": True, **send({"op": "status"}), "termhost": termhost()}
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    logf = open(SERVER_LOG, "a", encoding="utf-8")
    args = [sys.executable, "-u", str(SERVER_PY)]  # the one merged server: Elitra console + this bridge
    kw = {"stdin": subprocess.DEVNULL, "stdout": logf, "stderr": subprocess.STDOUT, "cwd": str(ROOT), "close_fds": True}
    if os.name == "nt":
        # CREATE_NO_WINDOW, not DETACHED_PROCESS: a venv's python.exe is a launcher that starts the real
        # interpreter as a child; under DETACHED_PROCESS that child has no console to inherit and opens its own
        # visible window (bpo-41619). A hidden console is inherited, so nothing shows.
        base = subprocess.CREATE_NO_WINDOW | subprocess.CREATE_NEW_PROCESS_GROUP
        try:  # leave the caller's job object, so closing the terminal or the tool does not kill the bridge
            subprocess.Popen(args, creationflags=base | subprocess.CREATE_BREAKAWAY_FROM_JOB, **kw)
        except OSError:
            subprocess.Popen(args, creationflags=base, **kw)
    else:
        subprocess.Popen(args, start_new_session=True, **kw)
    for _ in range(50):
        time.sleep(0.1)
        if ping():
            return {"started": True, "log": str(SERVER_LOG), **send({"op": "status"}), "termhost": termhost()}
    return {"ok": False, "error": f"did not come up in 5 s; see {SERVER_LOG}"}


def follow(watched, e):
    """watch --tab: True if event e belongs to a watched tab. A tab opened from a watched tab (its `share` event has
    reason child and from = a watched tab) is watched from then on, and so are the tabs opened from it.
    watched: the set of watched tab ids (changed in place), or None for every tab."""
    if watched is None:
        return True
    if e.get("type") == "share" and e.get("from") in watched:
        watched.add(e.get("tab"))
    return e.get("tab") in watched


def watch(level="all", since=None, tab=None):
    """Endless: one JSON line per event, flushed at once (run it under Monitor). tab: only that tab's events, plus
    the tabs opened from it (followed automatically, see follow())."""
    types = KEY_TYPES if level == "key" else EVENT_TYPES
    watched = {tab} if tab else None
    boot, down = None, False
    if since is None:  # only new events; the recent ones only teach follow() which tabs were opened from the tab
        r = request("GET", "/events?since=0&wait=0")
        for e in r.get("events", []):
            follow(watched, e)
        since, boot = r.get("last", 0), r.get("boot")
        if watched and len(watched) > 1:
            print(json.dumps({"type": "bridge", "state": "following", "tabs": sorted(watched), "ts": now_iso()}), flush=True)
    while True:
        r = request("GET", f"/events?since={since}&wait=25", timeout=35)
        if "events" not in r:
            if not down:
                print(json.dumps({"type": "bridge", "state": "down", "ts": now_iso()}), flush=True)
                down = True
            time.sleep(3)
            continue
        if boot and r["boot"] != boot:  # restarted: its event numbers start again from 1
            print(json.dumps({"type": "bridge", "state": "restarted", "ts": now_iso()}), flush=True)
            boot, since, down = r["boot"], 0, False
            continue
        if down:
            print(json.dumps({"type": "bridge", "state": "up", "ts": now_iso()}), flush=True)
            down = False
        boot = r["boot"]
        for e in r["events"]:
            if follow(watched, e) and e["type"] in types:  # follow() first: it must see every share event
                print(json.dumps(e, ensure_ascii=False), flush=True)
        since = max(since, r["last"])


ARGS = {"navigate": ["url"], "open": ["url"], "close": ["tabs"], "text": ["selector"], "fill": ["selector", "value"],
        "type": ["selector", "value"], "click": ["selector"], "hover": ["selector", "note"], "select": ["selector", "text"],
        "check": ["selector"], "upload": ["selector", "path"], "scroll": ["selector"], "wait": ["ms"],
        "eval": ["js"], "radio": ["name", "text"], "autofill-plan": ["url"], "bind": ["folder", "label"],
        "press": ["key", "selector"], "keys": ["selector", "text"], "drag": ["from", "to"], "history": ["go"], "save": ["selector"], "files": ["limit"], "dialog": ["accept", "text"],
        "unbind": ["id"], "launch": ["id"], "script_save": ["name", "match"], "script_get": ["id"],
        "script_auto": ["id", "auto"], "script_remove": ["id"], "script": ["script", "action"]}


def parse(argv):
    opts, pos, i = {}, [], 0
    while i < len(argv):
        if argv[i].startswith("--") and len(argv[i]) > 2:
            opts[argv[i][2:].replace("-", "_")] = argv[i + 1] if i + 1 < len(argv) else ""
            i += 2
        else:
            pos.append(argv[i])
            i += 1
    return opts, pos


def cli(argv):
    opts, pos = parse(argv)
    op, args = (pos[0] if pos else "status"), pos[1:]
    for k in [k for k in opts if k.endswith("_file")]:  # --value-file / --js-file: read the value from a file
        opts[k[:-5]] = pathlib.Path(opts.pop(k)).read_text(encoding="utf-8-sig")  # PowerShell may add a BOM
    if op == "serve":
        return serve(int(opts["port"]) if "port" in opts else None)
    if op == "watch":
        return watch(opts.get("level", "all"), int(opts["since"]) if "since" in opts else None, opts.get("tab"))
    if op == "start":
        out = start()
    elif op == "ping":
        out = ping() or {"ok": False, "error": "bridge not running"}
    elif op == "summary":  # one short line (Explorer Panels value)
        r = request("POST", "/cmd", {"op": "tabs"}, timeout=3)
        print("мост выключен" if r.get("down") else "мост не отвечает на команды" if r.get("broken")
              else f"вкладок: {len(r.get('tabs') or {})}")
        return
    elif op == "events":
        out = request("GET", f"/events?since={int(opts.get('since', 0))}&wait={float(opts.get('wait', 0))}&all=1", timeout=40)
        if opts.get("level") == "key" and "events" in out:
            out["events"] = [e for e in out["events"] if e["type"] in KEY_TYPES]
    else:
        cmd = dict(opts)
        if op == "cmd":
            cmd.update(json.loads(args[0]))
        else:
            cmd["op"] = op
            if op == "close":  # close t1 t2 = close t1,t2
                args = [",".join(args)]
            cmd.update({k: v for k, v in zip(ARGS.get(op, []), args) if k not in cmd})
        if "timeout" in cmd:
            cmd["timeout"] = float(cmd["timeout"])
        out = send(cmd)
    print(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    cli(sys.argv[1:]) if len(sys.argv) > 1 else serve()
