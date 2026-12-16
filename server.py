"""BrowserUI-Elitra: shows the live Claude Code console (the newest session transcript) over HTTP.

GET /api/console?after=N[&tail=K] -> {"session", "next", "items": [{"i", "kind", "text"}]}  kinds: user, assistant,
                                     tool, result; tail: only the last K items
  also "subs": [{"agent", "kind": "text"|"tool", "text", "ts", "n"}] + "subagents": {agent: {desc, model, running}}: what the
  subagents of the session wrote (<session>/subagents/agent-*.jsonl); &sa=<ISO ts> only items with ts >= sa (else the last 300)
  &tools=1: "items" also has kind "tool" (the session's own tool calls: one short line, no results)
Run: python server.py [--session ID]   (without --session: the newest transcript of any project)
GET /health               -> ok
GET /                     -> a standalone page with the same console
POST /api/send {"text", "files"?: [names]} -> {"id"}   a message (files: uploads/ names, added as "[фото: path]" lines) for the Claude session (inbox; also appended to inbox.jsonl)
GET /api/inbox?after=N    -> {"items": [{"id", "ts", "text"}]}   for inbox_watch.py (marks them delivered)
Watches ui/*.jsx, browser/entry.jsx, browser/store.js and browser/mount.js: a change runs
`build.py --deploy` (esbuild + save into the bridge, which this process hosts); /api/console reports "build" (open pages reload when
it changes) and "build_error".
POST /api/voice/start {language, owner?}, /api/voice/stop {owner?}; GET /api/voice?after=N&owner=ID -> {on, status, wait, next, owner, phrases}:
  the right-click menu's microphone (D:/claude_voice_record/dictate.py, only while a page polls).
"read" in /api/console: newest item index the user has read (POST /api/read {session, upto}; persisted in read.json); other tabs
  use it to drop toasts.
"tasks" in /api/console: the session's running background commands and monitors; POST /api/task {id, action:
  stop|restart} asks Claude (inbox) to do it.
GET /api/style?host= -> {"hash", "css", "draft"}: the base CSS (the `const CSS = /* css */ ` block of ui/App.jsx,
  else web/console.css) + the theme (ui.json "theme" -> ui/themes/<theme>.css) + sites/<host>.css and its draft
  (looks: applied live, no reload).
GET /api/theme -> {"theme", "themes": [names of ui/themes/*.css]}; POST /api/theme {theme} ("" = the base Claude look)
  -> {ok, theme, themes, hash}: writes "theme" into ui.json (other keys kept); open pages swap the CSS by the hash.
GET /api/user_events -> {on}; POST /api/user_events {on: true|false} -> {ok, on}: «События в консоль», one global switch
  (data/user_events.json, applied by the bridge's /events): off = no `#tab …` line of the user's shared tabs reaches any session
  or the console; the bridge still records them and /events?all=1 (the `events` MCP tool) returns them.
  Per tab: GET /api/user_events?tab=tX -> {on, tab, tab_on}; POST {on, tab} -> {ok, on (global), tab, tab_on}: the console's 🔔
  button of a tab (tab_on = this tab's events are pushed: its own switch and the global one are both on).
UI state (ui.json, made from shelf.json on first start): {"title", "pinned": [{href, label}], "task": {"title",
"links": [...]}, "questions": [{id, text, options}], "thread": {"topic", "people": [{name, about}]}}; /api/console
reports it as "ui" (items also carry "ts"); POST /api/pin {href, label} and /api/unpin {href} change "pinned" and
return the ui (Claude edits the rest). POST /api/answer {id, option}: removes that question and puts
"Ответ на вопрос «…»: option" into the inbox -> {ok, id}; 400 for an unknown id.
GET /api/project -> {root, status, error, panel, files}: Explorer Panels status of this folder (`explorer-panel
  status`, cached 3 s), its .explorer_components/panel.json and the top-level files with a git code (M, ??, A, D).
POST /api/project/do {do} -> {ok, output}: an action from panel.json "actions" or start|stop|restart|logs.
POST /api/upload {name, type, data(base64)} -> {ok, file, path}: png/jpeg/webp/gif, magic bytes checked, <=10 MB
  (413), saved in uploads/; GET /api/upload?file=<name> -> {type, data(base64)}  (both need the trust header).
GET /api/agent?key=K&after=N -> {key, name, model, task, percent, note, updated_s, lines: [{n, ts, from, ...}], next}:
  the chat of agents/K.json (agents/K.chat.jsonl: user / agent / progress lines); POST /api/agent/send {key, text,
  files?} -> {ok, id}: logs the user line and forwards it through the inbox. Tasks of kind "agent" carry "key".
GET /api/console?...&ia=N also returns "inbox": [{id, ts (ISO UTC, like transcript timestamps), text}] with id > N
  (the user's own messages, which are not in the transcript) and "inbox_next" (newest id, or N). ia=-1 (first poll):
  only messages not older than the oldest returned feed item (the last 50 if there are none), at most 200.
Projects (projects.json, gitignored; seeded with "elitra" = the --session one): every project has its own Claude session,
  inbox (inbox.jsonl / inbox-<id>.jsonl), ui file (ui.json / ui-<id>.json), tasks; the param `project` (query, or body
  of a POST; default "elitra"; unknown -> 404) selects it in /api/console, /api/send, /api/answer, /api/inbox,
  /api/agent*, /api/pin|unpin, /api/task. /api/console also has "project" and "projects": [{id, name, path,
  has_session, listening}]; ui has "epics": [{id, title, status: active|done, agents: [keys]}]. Agent files
  agents/K.json may carry "project" (default elitra) and "epic"; tasks of kind agent carry "epic".
GET /api/projects -> {projects}; POST /api/projects/add {path, name?, dry_run?, window?} -> {ok, project, existing?, term?}:
  registers a folder and starts Claude Code there with the Elitra protocol prompt as a session of the terminal host
  (termhost/: no window, the console shows it; {ok: false, error, can_window} when the host is unavailable; window:
  true = the explicit choice of a terminal window, wt.exe else cmd start); a thread then finds the new transcript and
  stores the session uuid; POST /api/projects/launch {id, window?}: the same for a registered project; POST
  /api/projects/pick -> {path|null}: native folder dialog; POST /api/projects/remove {id} (not elitra). inbox_watch.py
  [after] [--project id].
Terminal sessions (termhost/, see docs/superpowers/specs/2026-12-10-browser-terminal-sessions-design.md): /api/console and
  /api/origins also return "terms" (the host's sessions: id, folder, title, state starting|busy|idle|waiting|dead,
  waitingFor, startPrompt, claudeSessionId, pid, lost, ..., "origin" = the origin of the same claude) and "termhost" {ok,
  error, port}; an origin row run by the host carries "term" {id, state, waitingFor, startPrompt, lost}.
Env: ELITRA_PORT (default 8790), ELITRA_NO_WATCH=1 (no build watcher), ELITRA_BRIDGE_PORT (the hosted bridge, default 8766),
  ELITRA_NO_BRIDGE=1 (do not host it).
The browser bridge (bridge/elitra_bridge.py: tab sharing, page scripts, commands for the MCP) runs in a thread of this process, see start_bridge().
Origins (running Claude sessions with the elitra MCP, see mcp/elitra_link.py): GET /api/origins -> {origins: [{id, cwd, folder,
  name, title, last_activity (unix s), last_activity_iso, live (heartbeat < 30 s), channel (true only when the hello of a new elitra_link said proto>=2 + channel_active), channel_mode
  yes|no|unknown (unknown = old link: delivered both to the channel queue and the inbox file), pid, version, hue (the session's
  colour 0..359, the same as its page cursor; see agent_hue), task (its latest request)}]}, live first;
  GET /api/inbox for an origin with channel_mode yes returns {items: [], channel: true} (inbox_watch.py then exits);
  `origin=<session id>` (query or body) instead of `project` on /api/console, /api/send, /api/inbox, ... (404 if unknown);
  /api/console also returns "origin" and "origins". POST /api/origins/hello|bye, GET /api/origins/next?session=&wait=: the MCP side.
Tab names (data/tab_labels.json, see tab_rename()): POST /api/tabs/rename {kind, id | target, label} -> {ok, kind, id, label,
  origins, projects}; GET /api/tabs -> {tabs}; origin and project rows carry "label" ("" = the folder name); origin rows also
  "hue", "color" (hsl, = its page cursor) and "task". POST /api/origins/hello answers {ok, hue}.
GET /api/shared_tabs -> {ok, bridge, tabs: [{id, url, host, title, seen_s, bound: {session, label} | null}]}: the Chrome tabs shared
  with Claude (the bridge's tab list), behind the console's «Вкладки N» button.
POST and /api/inbox need the header X-Claude-Page-Script: web pages cannot send it to 127.0.0.1 without a CORS
preflight, which this server never answers, so no other site can post into the Claude session.

Listens on 127.0.0.1 only and answers only to Host 127.0.0.1/localhost (no DNS rebinding). No CORS headers:
other web pages cannot read it; the extension's service worker reads it.
"""
import argparse
import base64
import secrets
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
from datetime import datetime, timezone
import pdf_viewer
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

PORT = int(os.environ.get("ELITRA_PORT", "8790"))
ROOT = Path(__file__).resolve().parent
PROJECTS = Path.home() / ".claude" / "projects"
MAX_TEXT = 4000
REMINDER = re.compile(r"<(system-reminder|task-notification|local-command-[a-z]+|command-[a-z]+)>.*?</\1>", re.S)


SESSION = None       # --session argument (the Claude session of the "elitra" project)
INBOX_LOCK = threading.Lock()
MAX_MESSAGE = 8000
BUILD = {"error": None}
UPLOADS = ROOT / "uploads"
MAX_UPLOAD = 10 * 1024 * 1024
IMAGE_SIGS = ((b"\x89PNG\r\n\x1a\n", "png"), (b"\xff\xd8\xff", "jpg"), (b"RIFF", "webp"), (b"GIF87a", "gif"), (b"GIF89a", "gif"))
UPLOAD_NAME = re.compile(r"^[0-9]{8}-[0-9]{6}-[0-9a-f]{6}\.(png|jpg|webp|gif)$")


def upload_ok(name):
    return bool(UPLOAD_NAME.match(name)) and (UPLOADS / name).is_file()


UI_LOCK = threading.Lock()
CNW = getattr(subprocess, "CREATE_NO_WINDOW", 0) if sys.platform == "win32" else 0


def migrate_ui():
    UI = ROOT / "ui.json"
    if not UI.exists() and (ROOT / "shelf.json").exists():
        shutil.copyfile(ROOT / "shelf.json", UI)


def raw_ui(p):
    try:
        d = json.loads(p.ui_file.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        d = {}
    return d if isinstance(d, dict) else {}


def read_ui(p):
    d = raw_ui(p)
    s = lambda v, n=500: v.strip()[:n] if isinstance(v, str) else ""
    pinned = [p for p in d.get("pinned") or [] if isinstance(p, dict) and isinstance(p.get("href"), str)]
    task = d.get("task") if isinstance(d.get("task"), dict) else None
    questions = []
    for q in d.get("questions") or []:
        if isinstance(q, dict) and q.get("id") is not None and s(q.get("text")):
            opts = [s(o, 200) for o in q.get("options") or [] if isinstance(o, str) and o.strip()]
            questions.append({"id": q["id"], "text": s(q["text"], 1000), "options": opts})
    thread = d.get("thread")
    if isinstance(thread, dict) and (s(thread.get("topic")) or thread.get("people")):
        people = [{"name": s(p.get("name"), 100), "about": s(p.get("about"), 300)}
                  for p in thread.get("people") or [] if isinstance(p, dict) and s(p.get("name"), 100)]
        thread = {"topic": s(thread.get("topic")), "people": people}
    else:
        thread = None
    epics = []
    for e in d.get("epics") or []:
        if isinstance(e, dict) and s(e.get("title"), 200):
            epics.append({"id": s(str(e.get("id", "")), 60) or s(e.get("title"), 60), "title": s(e.get("title"), 200),
                          "status": "done" if e.get("status") == "done" else "active",
                          "agents": [k for k in e.get("agents") or [] if isinstance(k, str) and AGENT_KEY.match(k)]})
    default_title = "/cc/ — Claude Code" if p.id == "elitra" else p.name
    return {"title": s(d.get("title"), 200) or default_title, "pinned": pinned, "task": task,
            "questions": questions, "thread": thread, "epics": epics}


def change_ui(p, fn):
    """fn(raw dict) edits it in place; the other keys of the project's ui file stay as they are."""
    with UI_LOCK:
        d = raw_ui(p)
        fn(d)
        p.ui_file.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding="utf-8")
    return read_ui(p)


WATCHED = ("ui/*.jsx", "ui/*.js", "browser/entry.jsx", "browser/store.js", "browser/mount.js", "browser/term.js")
HOLD = ROOT / "browser" / ".deploy-hold"   # while it exists nothing is built or deployed; removing it deploys once (PROTOCOL.md)
HOLD_MAX = 30 * 60                          # a forgotten hold file stops counting after 30 min (its mtime): never block deploys for good


def deploy_held():
    try:
        return time.time() - HOLD.stat().st_mtime < HOLD_MAX
    except OSError:
        return False


SITES = ROOT / "sites"
HOST = re.compile(r"^[a-z0-9.-]{1,100}$")


def site_files(host):
    return SITES / f"{host}.css", SITES / f"{host}.draft.css"


def style(host=""):
    """the base CSS (ui/App.jsx, else web/console.css) + the site's own sites/<host>.css and its draft, with a short hash: open pages swap their
    stylesheet when the hash changes (no reload). Also says whether a draft is waiting to be saved."""
    parts, draft = [], False
    base = None
    try:
        m = re.search(r"const CSS = /\* css \*/ `([\s\S]*?)`;", (ROOT / "ui" / "App.jsx").read_text(encoding="utf-8"))
        base = m.group(1) if m else None
    except OSError:
        pass
    if base is None:
        try:
            base = (ROOT / "web" / "console.css").read_text(encoding="utf-8")
        except OSError:
            base = ""
    parts.append(base)
    theme = theme_current()  # a theme on top of the base look: ui.json "theme" -> ui/themes/<theme>.css (live, like the base CSS)
    if theme:
        try:
            parts.append(f"/* theme {theme} */\n" + (THEMES / f"{theme}.css").read_text(encoding="utf-8"))
        except OSError:
            pass
    if HOST.match(host or ""):
        for f in site_files(host):
            try:
                text = f.read_text(encoding="utf-8")
            except OSError:
                continue
            parts.append(f"/* {f.name} */\n" + text)
            draft = draft or (f.name.endswith(".draft.css") and bool(text.strip()))
    css = "\n".join(parts)
    return hashlib.sha1((css + str(draft)).encode("utf-8")).hexdigest()[:10], css, draft


THEMES = ROOT / "ui" / "themes"
THEME_NAME = re.compile(r"[a-z0-9-]{1,40}")


def theme_current():
    """the "theme" of ui.json if it is a valid name, else "" (the base Claude look)"""
    try:
        theme = json.loads((ROOT / "ui.json").read_text(encoding="utf-8")).get("theme") or ""
    except (OSError, ValueError, AttributeError):
        return ""
    return theme if isinstance(theme, str) and THEME_NAME.fullmatch(theme) else ""


def theme_info():
    try:
        names = sorted(f.stem for f in THEMES.glob("*.css") if THEME_NAME.fullmatch(f.stem))
    except OSError:
        names = []
    return {"theme": theme_current(), "themes": names}


def theme_set(name):
    """name "" = no theme (the base look); else ui/themes/<name>.css must exist. Other keys of ui.json stay."""
    if not isinstance(name, str) or (name and (not THEME_NAME.fullmatch(name) or not (THEMES / f"{name}.css").is_file())):
        return None
    f = ROOT / "ui.json"
    with UI_LOCK:
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            d = {}
        if not isinstance(d, dict):
            d = {}
        if name:
            d["theme"] = name
        else:
            d.pop("theme", None)
        f.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding="utf-8")
    return dict(theme_info(), ok=True, hash=style()[0])


def user_events(on=None, tab=None):
    """«События в консоль» (one global switch + one per tab, docs/PARITY.md): get it, or set it and get it -> {on[, tab, tab_on]}.
    The bridge module owns the file (data/user_events.json) and applies it in /events; imported here also when this process
    does not host the bridge."""
    if str(ROOT / "bridge") not in sys.path:
        sys.path.insert(0, str(ROOT / "bridge"))
    import elitra_bridge as bb
    if not tab:
        return {"on": bb.user_events_on() if on is None else bb.set_user_events(on)}
    tab_on = bb.tab_events_on(tab) if on is None else bb.set_tab_events(tab, on)
    return {"on": bb.user_events_on(), "tab": tab, "tab_on": tab_on}


def site_save(host, keep):
    """keep=True: the draft goes into sites/<host>.css for good; False: the draft is thrown away."""
    perm, draft = site_files(host)
    try:
        text = draft.read_text(encoding="utf-8").strip()
    except OSError:
        return False
    if keep and text:
        with open(perm, "a", encoding="utf-8") as f:
            f.write(f"\n/* {datetime.now():%Y-%m-%d %H:%M} сохранено из меню */\n{text}\n")
    draft.unlink()
    return True


def build_id():
    try:
        return json.loads((ROOT / "browser" / "build.json").read_text(encoding="utf-8")).get("id")
    except (OSError, ValueError):
        return None


def watch_and_build():
    """Rebuild and deploy when a source file changes (polls mtimes twice a second), as one whole chunk: only after the sources
    were quiet for 4 s and browser/.deploy-hold is gone; a failed build deploys nothing (the last good bundle stays live)."""
    def stamp():
        return sorted((str(p), p.stat().st_mtime) for pat in WATCHED for p in ROOT.glob(pat))
    last = stamp()
    while True:
        time.sleep(0.5)
        try:
            now = stamp()
        except OSError:
            continue
        if now == last:
            continue
        quiet = time.time()  # an agent saves a file several times in a row: build once, after 4 s without changes
        while time.time() - quiet < 4 or deploy_held():  # (each build reloads every open page); held: wait for the editor
            time.sleep(0.5)
            try:
                again = stamp()
            except OSError:
                continue
            if again != now:
                now, quiet = again, time.time()
        last = now
        r = subprocess.run([sys.executable, "-I", str(ROOT / "build.py"), "--deploy"], cwd=ROOT,
                           capture_output=True, text=True, encoding="utf-8", errors="replace", creationflags=CNW)
        BUILD["error"] = (r.stderr or r.stdout).strip() if r.returncode else None
        print(time.strftime("%H:%M:%S"), (r.stdout or r.stderr).strip(), flush=True)


def newest_transcript(p):
    if p.session:
        files = list(PROJECTS.glob(f"*/{p.session}*.jsonl"))
        return files[0] if files else None
    if p.id != "elitra":
        return None  # its Claude session has not been found yet
    files = list(PROJECTS.glob("*/*.jsonl"))
    return max(files, key=lambda p: p.stat().st_mtime) if files else None


def clip(text, n=MAX_TEXT):
    text = text.strip()
    return text if len(text) <= n else text[:n] + f"\n… (+{len(text) - n} симв.)"


def tool_summary(block):
    inp = block.get("input") or {}
    name = str(block.get("name") or "").replace("mcp__", "").replace("__", ":")  # mcp__browser-elitra__click -> browser-elitra:click
    for key in ("description", "command", "file_path", "pattern", "query", "url", "skill", "prompt",
                "selector", "path", "id", "tab", "name", "to", "text", "code"):
        if isinstance(inp.get(key), str) and inp[key].strip():
            return f"{name}({clip(inp[key].strip().splitlines()[0], 160)})"
    return f"{name}()"


def result_text(block):
    c = block.get("content")
    if isinstance(c, list):
        c = "\n".join(x.get("text", "") for x in c if isinstance(x, dict) and x.get("type") == "text")
    lines = str(c or "").strip().splitlines()
    head = "\n".join(lines[:6])
    return clip(head + (f"\n… (+{len(lines) - 6} строк)" if len(lines) > 6 else ""), 1200)


# The feed of a transcript, read incrementally: a transcript only grows (Claude Code appends JSON lines), so each
# poll parses just the bytes added since the last one instead of the whole file (a long session is tens of MB).
# A file that got shorter (rewritten) is read again from the start. Callers must not change the returned items.
RENDER_CACHE = {}  # path -> {"pos": bytes read, "rest": an unfinished last line, "items": [...]}
RENDER_LOCK = threading.Lock()


def render_line(line, items):
    try:
        d = json.loads(line)
    except ValueError:
        return
    if d.get("type") not in ("user", "assistant") or d.get("isMeta"):
        return
    content = (d.get("message") or {}).get("content")
    if isinstance(content, str):
        content = [{"type": "text", "text": content}]
    for b in content or []:
        if not isinstance(b, dict):
            continue
        t = b.get("type")
        if t == "text":
            if d["type"] == "user" and "<teammate-message" in b.get("text", ""):
                continue  # agents' reports to Claude: not the user's posts (agents have their own tabs)
            text = REMINDER.sub("", b.get("text", "")).strip()
            if text:
                items.append({"kind": d["type"], "text": clip(text), "ts": d.get("timestamp"), "i": len(items)})
        elif t == "tool_use":
            items.append({"kind": "tool", "text": tool_summary(b), "ts": d.get("timestamp"), "i": len(items)})
        elif t == "tool_result":
            items.append({"kind": "result", "text": result_text(b), "error": bool(b.get("is_error")),
                          "ts": d.get("timestamp"), "i": len(items)})


READ_FILE = ROOT / "read.json"
READ_LOCK = threading.Lock()
try:
    READ = json.loads(READ_FILE.read_text(encoding="utf-8"))
    if not isinstance(READ, dict):
        READ = {}
except (OSError, ValueError):
    READ = {}


def read_key(p):
    return p.d.get("origin") or p.id


def read_get(p, session):
    """The newest item index the user has read in this session (-1 = none / another session)."""
    with READ_LOCK:
        r = READ.get(read_key(p))
    return r["upto"] if r and session and r.get("session") == session else -1


def read_mark(p, session, upto):
    if not session:
        return -1
    with READ_LOCK:
        r = READ.get(read_key(p))
        if not r or r.get("session") != session or upto > r.get("upto", -1):
            READ[read_key(p)] = r = {"session": session, "upto": upto}
            try:
                READ_FILE.write_text(json.dumps(READ, ensure_ascii=False), encoding="utf-8")
            except OSError:
                pass
        return r["upto"]


def sub_line(line, items):
    """One line of a subagent transcript (<session>/subagents/agent-<id>.jsonl): its texts and a short line per tool call."""
    try:
        d = json.loads(line)
    except ValueError:
        return
    if d.get("type") != "assistant" or d.get("isMeta"):
        return
    content = (d.get("message") or {}).get("content")
    for b in content if isinstance(content, list) else []:
        if not isinstance(b, dict):
            continue
        if b.get("type") == "text" and (b.get("text") or "").strip():
            items.append({"kind": "text", "text": clip(b["text"]), "ts": d.get("timestamp"), "n": len(items)})
        elif b.get("type") == "tool_use":
            items.append({"kind": "tool", "text": tool_summary(b), "ts": d.get("timestamp"), "n": len(items)})


SUB_MAX = 300  # the newest items of all subagents sent on the first poll


def subagents(path, since=""):
    """What the subagents of this session wrote: ({agent id: {desc, model, running}}, [{agent, kind: text|tool, text, ts, n}]),
    items with ts >= since (ISO; the client dedupes by agent+n), oldest first. Claude Code keeps them in
    <session>/subagents/agent-<id>.jsonl (+ .meta.json: description, model, finished)."""
    meta, out = {}, []
    folder = path.parent / path.stem / "subagents"
    try:
        files = sorted(folder.glob("agent-*.jsonl"))
    except OSError:
        return meta, out
    for f in files:
        aid = f.stem[len("agent-"):]
        try:
            m = json.loads(f.with_suffix(".meta.json").read_text(encoding="utf-8"))
            if not isinstance(m, dict):
                m = {}
        except (OSError, ValueError):
            m = {}
        items = render(f, sub_line)
        try:
            fresh = time.time() - f.stat().st_mtime < 180
        except OSError:
            fresh = False
        meta[aid] = {"desc": str(m.get("description") or m.get("agentType") or "агент")[:120], "model": str(m.get("model") or ""),
                     "running": bool(fresh and not m.get("finished"))}
        out += [{"agent": aid, **it} for it in items if (it.get("ts") or "") >= since]
    out.sort(key=lambda it: it.get("ts") or "")
    return meta, out[-SUB_MAX:] if not since else out


def render(path, line_fn=None):
    line_fn = line_fn or render_line
    key = str(path)
    with RENDER_LOCK:
        try:
            size = os.path.getsize(path)
        except OSError:
            return []
        c = RENDER_CACHE.get(key)
        if c is None or size < c["pos"]:
            c = {"pos": 0, "rest": b"", "items": []}
            RENDER_CACHE[key] = c
            while len(RENDER_CACHE) > 64:  # (main transcripts + subagent files) the oldest cached transcript goes first
                RENDER_CACHE.pop(next(iter(RENDER_CACHE)))
        if size > c["pos"]:
            with open(path, "rb") as f:
                f.seek(c["pos"])
                chunk = f.read(size - c["pos"])
            c["pos"] += len(chunk)
            lines = (c["rest"] + chunk).split(b"\n")
            c["rest"] = lines.pop()  # no newline yet: Claude Code is still writing it
            for raw in lines:
                if raw.strip():
                    line_fn(raw.decode("utf-8", "replace"), c["items"])
        return c["items"]


class Handler(BaseHTTPRequestHandler):
    def send(self, code, body, ctype):
        data = body.encode("utf-8") if isinstance(body, str) else body
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def send_file(self, path, ctype, extra=()):
        """Streams a file (a PDF can be big): Content-Length, no whole-file read into memory."""
        size = path.stat().st_size
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        for k, v in extra:
            self.send_header(k, v)
        self.send_header("Content-Length", str(size))
        self.end_headers()
        with path.open("rb") as f:
            shutil.copyfileobj(f, self.wfile, 256 * 1024)

    def do_pdf(self, url):
        """Local PDFs: /pdf/file?path=<abs .pdf> and the pdf.js viewer files /pdf/web/..., /pdf/build/... (see pdf_viewer.py)."""
        if url.path == "/pdf/ready":  # the extension asks before it redirects a file:// PDF here
            return self.send(200 if pdf_viewer.installed() else 503, "ok" if pdf_viewer.installed()
                             else "pdf.js не установлен: python -I tools/install_pdfjs.py", "text/plain; charset=utf-8")
        if url.path == "/pdf/file":
            if not pdf_viewer.fetch_site_ok(self.headers.get("Sec-Fetch-Site")):
                return self.send(403, "forbidden", "text/plain")
            f, err = pdf_viewer.pdf_file((parse_qs(url.query).get("path") or [""])[0])
            if err:
                return self.send(err[0], err[1], "text/plain; charset=utf-8")
            return self.send_file(f, "application/pdf", (("Content-Disposition", "inline"),))
        hit = pdf_viewer.static_file(unquote(url.path[len("/pdf/"):]))
        if not hit:
            return self.send(404, "not found" if pdf_viewer.installed() else "pdf.js не установлен: python -I tools/install_pdfjs.py", "text/plain; charset=utf-8")
        return self.send_file(hit[0], hit[1])

    def host_ok(self):
        return (self.headers.get("Host") or "").lower() in (f"127.0.0.1:{PORT}", f"localhost:{PORT}")

    def trusted(self):
        return bool(self.headers.get("X-Claude-Page-Script"))

    def site_script_refusal(self, origin=""):
        """A site's page script (panel.fetch, X-Claude-Page-Script: <its id>; not the Elitra console itself) may reach Elitra /
        Claude only from a tab bound to a console (🔗): the extension then adds X-Claude-Bind (the bound session,
        'main' = the main one) and X-Claude-Tab. Unbound tab: refused, nothing reaches any session.
        A message goes only to the bound session. -> error text, or '' when allowed."""
        sid = self.headers.get("X-Claude-Page-Script") or ""
        if sid == "elitra-console" or sid not in site_script_ids():
            return ""  # the console, local tools (inbox-watch, elitra-mcp, …)
        bind = (self.headers.get("X-Claude-Bind") or "").strip()
        if not bind:
            return "вкладка не подвязана к консоли (🔗): скрипт сайта не может обращаться к Elitra / Claude"
        target = default_session() if bind == "main" else bind
        if bind != "main":
            bb = sys.modules.get("elitra_bridge")
            tab = self.headers.get("X-Claude-Tab") or ""
            if bb is not None:
                with bb.cv:
                    t = bb.tabs.get(tab)
                    if not t or t.get("owner") != bind:
                        return "вкладка не подвязана к этой сессии"
        if origin and origin != target:
            return "скрипт сайта пишет только в сессию, к которой подвязана вкладка"
        return ""

    def send_json(self, obj, code=200):
        self.send(code, json.dumps(obj, ensure_ascii=False), "application/json; charset=utf-8")

    def do_POST(self):
        if not self.host_ok() or not self.trusted():
            return self.send(403, "forbidden", "text/plain")
        path = urlparse(self.path).path
        try:
            n = int(self.headers.get("Content-Length") or 0)
            limit = 15 * 1024 * 1024 if urlparse(self.path).path == "/api/upload" else 64 * 1024
            if n > limit:
                return self.send_json({"error": "слишком большой запрос"}, 413)
            data = json.loads(self.rfile.read(n).decode("utf-8"))
            if not isinstance(data, dict):
                raise ValueError
        except ValueError:
            return self.send_json({"error": "bad json"}, 400)
        why = self.site_script_refusal(str(data.get("origin") or (parse_qs(urlparse(self.path).query).get("origin") or [""])[0]))
        if why:
            return self.send_json({"error": why}, 403)
        if (self.headers.get("X-Claude-Page-Script") or "") in site_script_ids() and not data.get("origin") and path == "/api/send":
            bind = self.headers.get("X-Claude-Bind") or ""
            if bind and bind != "main":
                data["origin"] = bind  # no origin: to the session the tab is bound to
        if path.startswith("/api/projects/"):
            return self.projects_post(path, data)
        if path.startswith("/api/origins/"):
            return self.origins_post(path, data)
        if path == "/api/tabs/rename":
            res, code = tab_rename(data)
            return self.send_json(res, code)
        if path == "/api/user_events":
            tab = str(data.get("tab") or "")
            if not isinstance(data.get("on"), bool) or (tab and not re.fullmatch(r"t[0-9a-z]{4,12}", tab)):
                return self.send_json({"ok": False, "error": "on: true | false, tab: tXXXX (optional)"}, 400)
            return self.send_json(dict(user_events(data["on"], tab), ok=True))
        qs = parse_qs(urlparse(self.path).query)
        p = resolve_proj(str(data.get("project") or qs.get("project", ["elitra"])[0]), str(data.get("origin") or (qs.get("origin") or [""])[0]))
        if p is None:
            return self.send_json({"error": "нет такого проекта или origin"}, 404)
        if path in ("/api/pin", "/api/unpin"):
            href = str(data.get("href") or "")
            if not re.match(r"^https?://", href) or len(href) > 2000:
                return self.send_json({"error": "bad href"}, 400)
            if path == "/api/pin":
                label = str(data.get("label") or "")[:120]
                def add(d):
                    p = [x for x in d.get("pinned") or [] if isinstance(x, dict)]
                    d["pinned"] = p if any(x.get("href") == href for x in p) else p + [{"href": href, "label": label}]
                return self.send_json(change_ui(p, add))
            return self.send_json(change_ui(p, lambda d: d.update(
                pinned=[x for x in d.get("pinned") or [] if isinstance(x, dict) and x.get("href") != href])))
        if path == "/api/answer":
            option = data.get("option")
            q = next((q for q in read_ui(p)["questions"] if q["id"] == data.get("id")), None)
            if not q or not isinstance(option, str) or not option.strip() or len(option) > 200:
                return self.send_json({"error": "нет такого вопроса"}, 400)
            change_ui(p, lambda d: d.update(questions=[x for x in d.get("questions") or []
                                                    if not (isinstance(x, dict) and x.get("id") == q["id"])]))
            msg = inbox_add(p, f"Ответ на вопрос «{q['text']}»: {option.strip()}")
            return self.send_json({"ok": True, "id": msg["id"]})
        if path == "/api/project/do":
            name = data.get("do")
            panel = read_panel() or {}
            actions = panel.get("actions") if isinstance(panel.get("actions"), dict) else {}
            if not isinstance(name, str) or name not in (*actions, "start", "stop", "restart", "logs"):
                return self.send_json({"error": "нет такого действия"}, 400)
            cmd = ["explorer-panel", name] if name in ("start", "stop", "restart") else ["explorer-panel", "do", name]
            try:
                r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace",
                                   timeout=30, creationflags=CNW)
                return self.send_json({"ok": r.returncode == 0, "output": ((r.stdout or "") + (r.stderr or ""))[-2000:]})
            except (OSError, subprocess.SubprocessError) as e:
                return self.send_json({"ok": False, "output": str(e)[-2000:]})
        if path == "/api/theme":
            r = theme_set(data.get("theme"))
            return self.send_json(r if r else {"ok": False, "error": "нет такой темы"}, 200 if r else 400)
        if path in ("/api/site/save", "/api/site/discard"):
            host = str(data.get("host") or "")
            if not HOST.match(host):
                return self.send_json({"error": "bad host"}, 400)
            return self.send_json({"ok": site_save(host, path == "/api/site/save")})
        if path == "/api/read":  # the user has seen the messages up to item `upto` (any tab, any site): other tabs stop toasting them
            try:
                upto = int(data.get("upto"))
            except (TypeError, ValueError):
                return self.send_json({"error": "bad upto"}, 400)
            return self.send_json({"ok": True, "read": read_mark(p, str(data.get("session") or "")[:80], upto)})
        if path == "/api/voice/start":
            lang = data.get("language") if data.get("language") in ("ru", "uk", "en") else "ru"
            return self.send_json(voice_start(lang, str(data.get("owner") or "")[:64], data.get("partials") is True))
        if path == "/api/voice/stop":
            return self.send_json(voice_stop(owner=str(data.get("owner") or "")[:64]))
        if path == "/api/task":
            task = next((t for t in running_tasks(p) if t["id"] == data.get("id") and t["kind"] != "agent"), None)
            if not task or data.get("action") not in ("stop", "restart"):
                return self.send_json({"error": "нет такой работающей задачи"}, 400)
            what = "монитор" if task["kind"] == "monitor" else "фоновую команду"
            text = (f"⚙ [кнопка в консоли] Останови {what} {task['id']} ({task['title']})." if data["action"] == "stop" else
                    f"⚙ [кнопка в консоли] Перезапусти {what} {task['id']} ({task['title']}): TaskStop и та же команда заново.")
            return self.send_json({"id": inbox_add(p, text)["id"]})
        if path == "/api/upload":
            try:
                raw = base64.b64decode(str(data.get("data") or ""), validate=True)
            except ValueError:
                return self.send_json({"error": "bad base64"}, 400)
            if len(raw) > MAX_UPLOAD:
                return self.send_json({"error": "файл больше 10 МБ"}, 413)
            ext = next((e for sig, e in IMAGE_SIGS if raw.startswith(sig)), None)
            if ext == "webp" and raw[8:12] != b"WEBP":
                ext = None
            if not ext:
                return self.send_json({"error": "только png, jpeg, webp, gif"}, 400)
            UPLOADS.mkdir(exist_ok=True)
            file = f"{datetime.now():%Y%m%d-%H%M%S}-{secrets.token_hex(3)}.{ext}"
            (UPLOADS / file).write_bytes(raw)
            return self.send_json({"ok": True, "file": file, "path": str(UPLOADS / file)})
        if path == "/api/draw/shot":  # the drawing overlay (ui/Draw.jsx): PNG of this tab via the in-process bridge screenshot op, as base64
            return self.send_json(draw_shot(str(data.get("tab") or "")))
        if path not in ("/api/send", "/api/agent/send"):
            return self.send(404, "not found", "text/plain")
        text = str(data.get("text") or "").strip()
        if len(text) > MAX_MESSAGE or not (text or data.get("files")):
            return self.send_json({"error": "empty or too long"}, 400)
        files = data.get("files") or []
        if not isinstance(files, list) or len(files) > 20 or not all(isinstance(f, str) and upload_ok(f) for f in files):
            return self.send_json({"error": "нет такого файла"}, 400)
        text = "\n".join([text] + [f"[фото: {UPLOADS / f}]" for f in files])
        if path == "/api/send":
            page = str(data.get("page") or "")[:400]
            page = page if page.startswith(("http://", "https://", "file://")) else ""
            return self.send_json({"id": inbox_add(p, text, page, str(data.get("title") or "")[:120] if page else "")["id"]})
        key = str(data.get("key") or "")
        info = agent_info(key)
        if not info or info["project"] != p.id:
            return self.send_json({"error": "нет такого агента"}, 400)
        agent_log(key, {"ts": time.time(), "from": "user", "text": text})
        return self.send_json({"ok": True, "id": inbox_add(p, f"[агенту «{info['name']}» ({key})] {text}")["id"]})

    def origins_post(self, path, data):
        if not self.trusted():
            return self.send(403, "forbidden", "text/plain")
        sid = str(data.get("session_id") or "")
        if not SID.match(sid):
            return self.send_json({"error": "bad session_id"}, 400)
        if path == "/api/origins/hello":
            return self.send_json({"ok": True, "hue": origin_hello(sid, data)})
        if path == "/api/origins/chat":
            with ORIGIN_COND:
                if sid not in ORIGINS:
                    return self.send_json({"error": "origin not registered"}, 404)
                ORIGINS[sid]["chat"] = bool(data.get("on"))
            return self.send_json({"ok": True, "chat": bool(data.get("on"))})
        if path == "/api/origins/bye":
            origin_bye(sid)
            return self.send_json({"ok": True})
        if path == "/api/origins/stop":  # the console tab's ✕: stop that Claude session and drop its tab
            return self.send_json(origin_stop(sid))  # 200 also with ok: false (the page's api keeps only the status of a non-200)
        return self.send(404, "not found", "text/plain")

    def projects_post(self, path, data):
        if path == "/api/projects/pick":
            try:
                return self.send_json({"path": pick_folder()})
            except (OSError, subprocess.SubprocessError):
                return self.send_json({"path": None})
        if path == "/api/projects/add":
            raw = str(data.get("path") or "").strip().strip('"')
            if not raw or len(raw) > 500 or not os.path.isdir(raw):
                return self.send_json({"error": "это не папка"}, 400)
            folder = os.path.abspath(raw)
            with REG_LOCK:
                same = next((x for x in PROJS.values() if norm_path(x.path) == norm_path(folder)), None)
            if same:
                # a folder already registered (e.g. Elitra's own, the default project): when no Claude of it listens any more
                # (no live session link, no inbox watcher), adding it again starts one, else «+» did nothing at all
                live = time.time() - same.state["watcher_seen"] < 6 or bool(same.session and origin_live(same.session))
                if live or data.get("dry_run"):
                    return self.send_json({"ok": True, "existing": True, "project": same.d})
                r = launch_project(same, window=bool(data.get("window")))
                return self.send_json({**r, "existing": True, "project": same.d})
            with REG_LOCK:
                name = str(data.get("name") or "").strip()[:60] or os.path.basename(folder.rstrip("\\/")) or folder
                base = slugify(os.path.basename(folder.rstrip("\\/")) or name)
                pid, n = base, 2
                while pid in PROJS:
                    pid, n = f"{base}-{n}", n + 1
                p = Proj({"id": pid, "name": name, "path": folder, "session": None, "added": iso_now()})
                PROJS[pid] = p
                reg_save()
            if data.get("dry_run"):
                return self.send_json({"ok": True, "project": p.d})
            r = launch_project(p, window=bool(data.get("window")))
            return self.send_json({**r, "project": p.d})  # ok: false + error (+ can_window) when it did not start
        if path == "/api/projects/launch":  # Claude for a registered project again; window: the explicit terminal-window way
            p = PROJS.get(str(data.get("id") or ""))
            if p is None:
                return self.send_json({"error": "нет такого проекта"}, 404)
            r = launch_project(p, window=bool(data.get("window")))
            return self.send_json({**r, "project": p.d})  # ok: false + error (+ can_window) when it did not start
        if path == "/api/projects/remove":
            pid = str(data.get("id") or "")
            with REG_LOCK:
                if pid == DEFAULT_PROJECT or pid not in PROJS:
                    return self.send_json({"error": "нельзя убрать этот проект"}, 400)
                del PROJS[pid]
                reg_save()
            return self.send_json({"ok": True})
        return self.send(404, "not found", "text/plain")

    def do_GET(self):
        if not self.host_ok():
            return self.send(403, "forbidden", "text/plain")
        url = urlparse(self.path)
        why = self.site_script_refusal((parse_qs(url.query).get("origin") or [""])[0])
        if why:
            return self.send_json({"error": why}, 403)
        p = resolve_proj((parse_qs(url.query).get("project") or ["elitra"])[0], (parse_qs(url.query).get("origin") or [""])[0])
        if p is None and url.path in ("/api/inbox", "/api/agent", "/api/console"):
            return self.send_json({"error": "нет такого проекта или origin"}, 404)
        if url.path.startswith("/pdf/"):
            return self.do_pdf(url)
        if url.path == "/api/origins":
            origins = origins_info()
            return self.send_json({"origins": origins, "terms": term_link(origins), "termhost": termhost_state()})
        if url.path == "/api/origins/next":
            if not self.trusted():
                return self.send(403, "forbidden", "text/plain")
            q = parse_qs(url.query)
            try:
                wait = min(60.0, max(0.0, float((q.get("wait") or ["0"])[0])))
            except ValueError:
                wait = 0.0
            return self.send_json({"items": origin_next((q.get("session") or [""])[0], wait)})
        if url.path == "/api/projects":
            return self.send_json({"projects": projects_info()})
        if url.path == "/api/tabs":
            return self.send_json({"tabs": tabs_info()})
        if url.path == "/api/shared_tabs":
            return self.send_json(shared_tabs_info())
        if url.path == "/api/inbox":
            if not self.trusted():
                return self.send(403, "forbidden", "text/plain")
            after = int((parse_qs(url.query).get("after") or ["0"])[0])
            if p.d.get("origin") and origin_channel_mode(p.d["origin"]) == "yes":
                # the session gets everything through its claude/channel: a Monitor on inbox_watch.py would only print duplicates
                return self.send_json({"items": [], "channel": True})
            with INBOX_LOCK:
                items = [m for m in p.inbox if m["id"] > after]
                p.state["watcher_seen"] = time.time()
                if items:
                    p.state["delivered"] = max(p.state["delivered"], items[-1]["id"])
            return self.send_json({"items": items})
        if url.path == "/api/voice":
            if not self.trusted():
                return self.send(403, "forbidden", "text/plain")
            q = parse_qs(url.query)
            after = int((q.get("after") or ["0"])[0])
            owner = (q.get("owner") or [""])[0][:64]
            with VOICE_LOCK:
                if not (owner and VOICE["owner"] and owner != VOICE["owner"]):
                    VOICE["seen"] = time.time()  # a tab that is not the owner does not keep the microphone alive
                return self.send_json(voice_state(after))
        if url.path == "/health":
            return self.send(200, "ok", "text/plain")
        if url.path == "/":
            return self.send(200, (ROOT / "web" / "index.html").read_bytes(), "text/html; charset=utf-8")
        if url.path == "/api/theme":
            return self.send_json(theme_info())
        if url.path == "/api/user_events":
            tab = (parse_qs(url.query).get("tab") or [""])[0]
            if tab and not re.fullmatch(r"t[0-9a-z]{4,12}", tab):
                return self.send_json({"error": "tab: tXXXX"}, 400)
            return self.send_json(user_events(None, tab))
        if url.path == "/api/style":
            h, css, draft = style((parse_qs(url.query).get("host") or [""])[0])
            return self.send_json({"hash": h, "css": css, "draft": draft})
        if url.path == "/ui.js":
            return self.send(200, (ROOT / "browser" / "dist" / "ui.js").read_bytes(), "text/javascript; charset=utf-8")
        if url.path == "/api/agent":
            if not self.trusted():
                return self.send(403, "forbidden", "text/plain")
            q = parse_qs(url.query)
            key = (q.get("key") or [""])[0]
            try:
                after = int((q.get("after") or ["-1"])[0])
            except ValueError:
                after = -1
            info = agent_info(key)
            if not info or info["project"] != p.id:
                return self.send_json({"error": "нет такого агента"}, 404)
            agent_track(key)
            lines, total = agent_lines(key, after)
            return self.send_json(dict(info, key=key, lines=lines, next=total))
        if url.path == "/api/upload":
            if not self.trusted():
                return self.send(403, "forbidden", "text/plain")
            name = (parse_qs(url.query).get("file") or [""])[0]
            if not upload_ok(name):
                return self.send_json({"error": "нет такого файла"}, 404)
            mime = {"png": "image/png", "jpg": "image/jpeg", "webp": "image/webp", "gif": "image/gif"}[name.rsplit(".", 1)[1]]
            return self.send_json({"type": mime, "data": base64.b64encode((UPLOADS / name).read_bytes()).decode()})
        if url.path == "/api/project":
            return self.send_json(project_info())
        if url.path == "/api/console":
            q = parse_qs(url.query)
            after = int((q.get("after") or ["-1"])[0])
            tail = int((q.get("tail") or ["0"])[0])
            path = newest_transcript(p)
            items = render(path) if path else []
            shown = [it for it in items if it["i"] > after and (q.get("full") or it["kind"] in ("user", "assistant"))
                     ][-tail if tail > 0 else 0:]
            if q.get("tools") and not q.get("full"):  # &tools=1: the session's own tool calls too (one short line each, no results)
                lo = shown[0]["i"] if shown and tail > 0 else after
                shown = sorted(shown + [it for it in items if it["kind"] == "tool" and it["i"] > max(after, lo)][-300:], key=lambda it: it["i"])
            try:
                ia = int((q.get("ia") or ["-1"])[0])
            except ValueError:
                ia = -1
            with INBOX_LOCK:
                inbox = [m for m in p.inbox if m["id"] > ia]
                inbox_next = max(ia, p.inbox[-1]["id"] if p.inbox else 0)
            if ia < 0:  # first poll: only what fits the time span of the returned feed (else the last 50)
                oldest = next((it["ts"] for it in shown if it.get("ts")), None)
                inbox = [m for m in inbox if m.get("iso") and m["iso"] >= oldest] if oldest else inbox[-50:]
            inbox = [{"id": m["id"], "ts": m.get("iso"), "text": m["text"]} for m in inbox[-200:]]
            origins = origins_info()
            terms = term_link(origins)  # the terminal sessions (termhost), paired with their origins
            sub_meta, subs = subagents(path, (q.get("sa") or [""])[0][:40]) if path else ({}, [])
            body = {"session": path.stem if path else None, "next": len(items) - 1, "subagents": sub_meta, "subs": subs,
                    "listening": origin_live(p.d["origin"]) if p.d.get("origin") else time.time() - p.state["watcher_seen"] < 6,
                    "delivered": p.state["delivered"], "project": p.id, "origin": p.d.get("origin"), "origins": origins,
                    "terms": terms, "termhost": termhost_state(),
                    "projects": projects_info(), "read": read_get(p, path.stem if path else None),
                    "build": build_id(), "build_error": BUILD["error"], "ui": read_ui(p), "inbox": inbox, "inbox_next": inbox_next, "style": style((q.get("host") or [""])[0])[0], "tasks": running_tasks(p),
                    # only the conversation by default (no tool calls, no tool output); ?full=1 shows everything
                    "items": shown}
            return self.send(200, json.dumps(body, ensure_ascii=False), "application/json; charset=utf-8")
        self.send(404, "not found", "text/plain")

    def log_message(self, *args):
        pass


# ------------------------------------------------------------------ project: Explorer Panels + git
CACHE = {}


def cached(key, fn, ttl=3):
    c = CACHE.get(key)
    if c and time.time() - c[0] < ttl:
        return c[1]
    val = fn()
    CACHE[key] = (time.time(), val)
    return val


def run_cmd(cmd, timeout):
    return subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace",
                          timeout=timeout, creationflags=CNW)


def panel_status():
    try:
        r = run_cmd(["explorer-panel", "status"], 6)
    except (OSError, subprocess.SubprocessError) as e:
        return None, f"{type(e).__name__}: {e}"[:200]
    try:
        return json.loads(r.stdout), None
    except ValueError:
        return None, ((r.stderr or r.stdout).strip() or f"код {r.returncode}")[:200]


def read_panel():
    try:
        d = json.loads((ROOT / ".explorer_components" / "panel.json").read_text(encoding="utf-8"))
        return d if isinstance(d, dict) else None
    except (OSError, ValueError):
        return None


def git_codes():
    try:
        r = run_cmd(["git", "status", "--porcelain"], 6)
    except (OSError, subprocess.SubprocessError):
        return {}
    out = {}
    for line in r.stdout.splitlines():
        if len(line) < 4:
            continue
        xy, name = line[:2], line[3:].split(" -> ")[-1].strip('"').replace("\\", "/")
        code = "??" if xy == "??" else "D" if "D" in xy else "A" if "A" in xy else "M"
        first = name.split("/")[0]
        out.setdefault(first, code)
    return out


def project_info():
    status, error = cached("status", panel_status)
    codes = cached("git", git_codes)
    files = []
    try:
        for p in ROOT.iterdir():
            if p.name in (".git", "node_modules", "__pycache__"):
                continue
            files.append({"name": p.name, "dir": p.is_dir(), "git": codes.get(p.name, "")})
    except OSError:
        pass
    files.sort(key=lambda f: (not f["dir"], f["name"].lower()))
    return {"root": str(ROOT), "status": status, "error": error, "panel": read_panel(), "files": files}


# ------------------------------------------------------------------ projects: each has its own Claude session
# projects.json: [{"id", "name", "path", "session": full uuid | null, "added": ISO}]. A project owns its transcript,
# inbox (inbox.jsonl for "elitra", inbox-<id>.jsonl), ui file (ui.json / ui-<id>.json), watcher state and tasks.
REG_FILE = ROOT / "projects.json"
REG_LOCK = threading.Lock()
PROJS = {}  # id -> Proj, in registration order
DEFAULT_PROJECT = "elitra"


class Proj:
    def __init__(self, d):
        self.d = d
        self.state = {"delivered": 0, "watcher_seen": 0.0}
        self.tasks = {"path": None, "pos": 0, "uses": {}, "tasks": {}}
        self.inbox = []
        try:  # keep numbering after a restart, so inbox_watch.py (which remembers the last id) misses nothing
            for line in self.inbox_file.read_text(encoding="utf-8").splitlines():
                self.inbox.append(json.loads(line))
        except (OSError, ValueError):
            pass
        self.state["delivered"] = self.inbox[-1]["id"] if self.inbox else 0

    id = property(lambda self: self.d["id"])
    name = property(lambda self: self.d["name"])
    path = property(lambda self: self.d["path"])
    session = property(lambda self: self.d.get("session"))
    inbox_file = property(lambda self: ROOT / ("inbox.jsonl" if self.id == DEFAULT_PROJECT else f"inbox-{self.id}.jsonl"))
    ui_file = property(lambda self: ROOT / ("ui.json" if self.id == DEFAULT_PROJECT else f"ui-{self.id}.json"))


def reg_save():
    REG_FILE.write_text(json.dumps([p.d for p in PROJS.values()], ensure_ascii=False, indent=2), encoding="utf-8")


def iso_now():
    n = datetime.now(timezone.utc)
    return n.strftime("%Y-%m-%dT%H:%M:%S.") + f"{n.microsecond // 1000:03d}Z"


def resolve_session(prefix):
    files = list(PROJECTS.glob(f"*/{prefix}*.jsonl")) if prefix else []
    return files[0].stem if files else None


def reg_load():
    try:
        rows = json.loads(REG_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        rows = []
    for d in rows if isinstance(rows, list) else []:
        if isinstance(d, dict) and re.match(r"^[a-z0-9-]{1,40}$", str(d.get("id", ""))) and d.get("path"):
            PROJS[d["id"]] = Proj({"id": d["id"], "name": str(d.get("name") or d["id"]), "path": str(d["path"]),
                                   "session": d.get("session") or None, "added": d.get("added") or iso_now()})
    if DEFAULT_PROJECT not in PROJS:  # first start: seed it, and keep it first
        rest = dict(PROJS)
        PROJS.clear()
        PROJS[DEFAULT_PROJECT] = Proj({"id": DEFAULT_PROJECT, "name": "BrowserUI-Elitra", "path": "D:\\BrowserUI-Elitra",
                                       "session": None, "added": iso_now()})
        PROJS.update(rest)
    full = resolve_session(SESSION)
    if full:
        PROJS[DEFAULT_PROJECT].d["session"] = full
    reg_save()


def projects_info():
    return [{"id": p.id, "name": p.name, "path": p.path, "has_session": bool(p.session),
             "listening": time.time() - p.state["watcher_seen"] < 6, "label": project_label(p.id, p.path)} for p in PROJS.values()]


def encode_cwd(path):
    """How Claude Code names a project's transcript folder: every char outside [A-Za-z0-9] becomes '-'."""
    return re.sub(r"[^A-Za-z0-9]", "-", str(path))


def norm_path(path):
    return os.path.normcase(os.path.abspath(str(path)))


def slugify(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:30].strip("-") or "project"


def launch_prompt(name, pid):
    name = re.sub(r"[^\w .-]", "", name) or pid  # no ; & ^ % quotes: the prompt crosses wt / cmd command lines
    return (f"Ты Claude Code проекта «{name}». Пользователь общается с тобой только через браузерную консоль Elitra. "
            f"Прочитай D:\\BrowserUI-Elitra\\PROTOCOL.md и сразу запусти, как там сказано, монитор входящих: "
            f"python -u -I D:/BrowserUI-Elitra/inbox_watch.py --project {pid}")


# The ONE flag that gives a Claude session the claude/channel link (mcp/elitra_link.py): messages and tab events arrive as channel
# events. It takes a list of entries, so it goes AFTER the prompt (it would swallow a prompt that follows it). Copies that cannot
# import this module (the standalone bridge, the .json panel, the Explorer Panels host in D:\explorer_buttons) carry the same text;
# tests/test_one_channel.py checks the bridge's and the panel's copy.
CHANNEL_FLAG = ["--dangerously-load-development-channels", "server:browser-elitra"]


def launch_project(p, window=False):
    """Claude Code for a project with the Elitra protocol prompt: a session of the terminal host (the console shows it, no
    window), or with window=True a terminal window, the explicit choice offered when the host is unavailable (never taken by
    itself). A thread then finds the new transcript (watch_session). -> {ok, term?, window?} | {ok: False, error, can_window}"""
    name = p.d.get("name") or p.id
    prompt = launch_prompt(name, p.id)
    since = time.time() - 1
    if window:
        try:
            subprocess.Popen(launch_cmd(p.path, name, prompt), cwd=p.path)
        except OSError as e:
            return {"ok": False, "error": f"не удалось открыть окно терминала: {e}"}
        res = {"ok": True, "window": True}
    else:
        r = termhost_launch(p.path, "new", prompt, title=name)
        if not r.get("ok"):
            return {"ok": False, "error": r.get("error") or "не запустилось", "can_window": bool(r.get("can_window"))}
        res = {"ok": True, "term": r.get("session") or {}}
    threading.Thread(target=watch_session, args=(p, since), daemon=True).start()
    return res


def launch_cmd(path, name, prompt):
    """Command line that opens `claude <prompt> <CHANNEL_FLAG>` in a new terminal window in `path` (wt, else cmd /k): only
    for the explicit «open in a terminal window» choice (launch_project window=True)."""
    if shutil.which("wt"):
        return ["wt.exe", "-w", "new", "-d", path, "claude", "--dangerously-skip-permissions", prompt, *CHANNEL_FLAG]
    return ["cmd", "/c", "start", f"Claude: {name}", "/D", path, "cmd", "/k", "claude", "--dangerously-skip-permissions", prompt, *CHANNEL_FLAG]


def watch_session(p, since):
    """The new Claude Code window creates <uuid>.jsonl in the project's transcript folder: remember that uuid."""
    folder = PROJECTS / encode_cwd(p.path)
    for _ in range(90):
        time.sleep(2)
        try:
            new = [f for f in folder.glob("*.jsonl") if f.stat().st_mtime >= since]
        except OSError:
            continue
        if new:
            with REG_LOCK:
                if p.id in PROJS:
                    p.d["session"] = min(new, key=lambda f: f.stat().st_ctime).stem
                    reg_save()
            return


PICK_SCRIPT = (
    "[Console]::OutputEncoding=[Text.Encoding]::UTF8;"
    "Add-Type -AssemblyName System.Windows.Forms;"
    "$o=New-Object System.Windows.Forms.Form;$o.TopMost=$true;$o.ShowInTaskbar=$false;$o.Opacity=0;"
    "$o.StartPosition='CenterScreen';$o.Show();$o.Activate();"  # a topmost owner makes the dialog open in front
    "$d=New-Object System.Windows.Forms.FolderBrowserDialog;$d.Description='Папка проекта';$d.ShowNewFolderButton=$true;"
    "if($d.ShowDialog($o) -eq 'OK'){Write-Output $d.SelectedPath};$o.Dispose()")


def pick_folder():
    r = subprocess.run(["powershell.exe", "-NoProfile", "-STA", "-NonInteractive", "-Command", PICK_SCRIPT],
                       capture_output=True, timeout=300, creationflags=CNW)
    out = r.stdout.decode("utf-8", "replace").strip().splitlines()
    return out[-1].strip() if out and Path(out[-1].strip()).is_dir() else None


def inbox_add(p, text, page="", title=""):  # page/title: the site the user wrote from
    with INBOX_LOCK:
        INBOX = p.inbox
        now = datetime.now(timezone.utc)
        msg = {"id": (INBOX[-1]["id"] if INBOX else 0) + 1, "ts": datetime.now().strftime("%H:%M:%S"), "text": text,
               "iso": now.strftime("%Y-%m-%dT%H:%M:%S.") + f"{now.microsecond // 1000:03d}Z"}
        if page:
            msg["page"], msg["title"] = page, title
        INBOX.append(msg)
        with open(p.inbox_file, "a", encoding="utf-8") as f:
            f.write(json.dumps(msg, ensure_ascii=False) + "\n")
    if p.d.get("origin"):
        origin_queue(p, msg)
    return msg


# ------------------------------------------------------------------ origins: running Claude sessions with the elitra MCP
# A session's MCP (mcp/elitra_link.py) registers (hello), heartbeats every ~10 s and long-polls /api/origins/next for the messages
# the browser sent to it. An origin has a Proj of its own (id "o-<8 chars of the session id>"): transcript = the session's,
# inbox file inbox-o-<8>.jsonl (so a session with an inbox_watch.py Monitor and no channel gets the message too).
SID = re.compile(r"^[0-9a-fA-F-]{8,64}$")
ORIGIN_LIVE_S = 30
ORIGIN_KEEP_S = 1800
ORIGIN_COND = threading.Condition()
ORIGINS = {}        # session id -> {"cwd", "pid", "claude_pid", "version", "channel_mode", "name", "seen", "queue": [msg]}
ORIGIN_PROJS = {}   # session id -> Proj
ORIGIN_TITLES = {}  # session id -> first user message (cached once found)


def origin_live(sid):
    o = ORIGINS.get(sid)
    return bool(o) and time.time() - o["seen"] < ORIGIN_LIVE_S


def channel_mode_of(d):
    """Does the session's MCP link push to a claude/channel? "yes" / "no" only from a new elitra_link (hello has proto >= 2 and
    channel_active); a hello without them (an old link always sent channel: true) is "unknown" - the old field is NOT trusted:
    unknown is delivered both ways (channel queue and inbox file), a possible duplicate beats a lost message."""
    try:
        proto = int(d.get("proto") or 0)
    except (TypeError, ValueError):
        proto = 0
    if proto >= 2 and isinstance(d.get("channel_active"), bool):
        return "yes" if d["channel_active"] else "no"
    return "unknown"


def origin_channel_mode(sid):
    return (ORIGINS.get(sid) or {}).get("channel_mode") or "unknown"


# Each session's colour (a hue 0..359), one source for the page cursor (the MCP's agent field carries it), the console tab
# and the badge: the FNV-1a hash of the session id (the agent cursor's acHue), turned by the golden angle while within 40°
# of the hue of another live session (acPickHue); kept while the origin is known.
def agent_hue(sid):
    h = 2166136261
    for ch in str(sid or ""):
        h ^= ord(ch)
        h = (h * 16777619) & 0xFFFFFFFF
    return h % 360 if sid else 214


def pick_hue(sid, used):
    h = agent_hue(sid)
    for _ in range(8):
        if not any(min(abs(u - h), 360 - abs(u - h)) < 40 for u in used):
            break
        h = round(h + 137.508) % 360
    return h


def origin_task(sid):
    """The session's latest request (its last real prompt, shortened; the bridge's turn_state reads the transcript)."""
    try:
        bb = sys.modules.get("elitra_bridge")
        if bb is None:
            if str(ROOT / "bridge") not in sys.path:
                sys.path.insert(0, str(ROOT / "bridge"))
            import elitra_bridge as bb
        return bb.turn_state(sid).get("task", "")
    except Exception:  # noqa: BLE001 - only a hint for the cursor's card / the tab tooltip
        return ""


def origin_hello(sid, d):
    """Register / refresh a session; -> its hue."""
    with ORIGIN_COND:
        o = ORIGINS.setdefault(sid, {"queue": []})
        o.update(cwd=str(d.get("cwd") or ""), pid=d.get("pid"), claude_pid=d.get("claude_pid"),
                 version=str(d.get("version") or ""), channel_mode=channel_mode_of(d), name=str(d.get("name") or "")[:200],
                 seen=time.time(), gone=False)
        if "hue" not in o:
            now = time.time()
            o["hue"] = pick_hue(sid, [x["hue"] for k, x in ORIGINS.items() if k != sid and "hue" in x and now - x.get("seen", 0) < ORIGIN_LIVE_S])
        return o["hue"]


def origin_bye(sid):
    with ORIGIN_COND:
        o = ORIGINS.get(sid)
        if o:
            o["gone"] = True
            o["seen"] = 0.0  # no longer live; stays in the list for a while (its transcript is still readable)
            ORIGIN_COND.notify_all()


def origin_stop(sid):
    """The console tab's ✕ (POST /api/origins/stop): ends the Claude session. Run by the terminal host: its terminal is killed
    and dropped from the host's list; else (a terminal window of its own) the claude process tree of the registered pid. Then
    the origin is gone (not live, not a chat): its tab goes away. -> {ok, how} | {ok: False, error}"""
    with ORIGIN_COND:
        o = dict(ORIGINS.get(sid) or {})
    how = "нечего останавливать"
    term = next((s for s in term_link(origins_info()) if s.get("origin") == sid), None)
    mod = termhost_mod()
    if term and mod and hasattr(mod, "call"):
        if term.get("state") != "dead":
            code, r = mod.call("POST", f"/api/sessions/{term['id']}/kill", {})
            if code != 200:
                return {"ok": False, "error": "терминал не остановился: " + str(r.get("error") or f"HTTP {code}")}
        for _ in range(20):  # remove takes only an ended session: wait for the kill to land
            code, r = mod.call("POST", f"/api/sessions/{term['id']}/remove", {})
            if code == 200:
                break
            time.sleep(0.25)
        how = "терминал остановлен"
    elif o.get("claude_pid") and time.time() - o.get("seen", 0) < ORIGIN_LIVE_S:
        pid = int(o["claude_pid"])
        try:  # only a claude / node process: a stale pid may belong to something else by now
            out = subprocess.run(["tasklist", "/FI", f"PID eq {pid}", "/FO", "CSV", "/NH"], capture_output=True, text=True, timeout=10, creationflags=CNW).stdout
        except (OSError, subprocess.SubprocessError) as e:
            return {"ok": False, "error": f"tasklist: {e}"}
        if not re.search(r'^"(claude|node)[^"]*"', out.strip(), re.I):
            return {"ok": False, "error": f"процесс {pid} не claude: не трогаю"}
        r = subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True, text=True, timeout=15, creationflags=CNW)
        if r.returncode != 0:
            return {"ok": False, "error": "taskkill: " + (r.stderr or r.stdout).strip()[:200]}
        how = "процесс claude остановлен"
    origin_bye(sid)
    with ORIGIN_COND:
        if sid in ORIGINS:
            ORIGINS[sid]["chat"] = False
    return {"ok": True, "how": how}


def origin_proj(sid):
    """The Proj of a session: known (registered) or with a transcript. None for an unknown id."""
    p = ORIGIN_PROJS.get(sid)
    if p is None:
        o = ORIGINS.get(sid)
        files = list(PROJECTS.glob(f"*/{sid}.jsonl"))
        if not o and not files:
            return None
        cwd = (o or {}).get("cwd") or ""
        p = ORIGIN_PROJS[sid] = Proj({"id": "o-" + sid[:8], "name": Path(cwd).name or sid[:8], "path": cwd,
                                      "session": sid, "origin": sid})
    return p


_SITE_IDS = {"at": 0.0, "ids": frozenset()}


def site_script_ids():
    """The ids of the saved page scripts (data/page-scripts/index.json), re-read at most every 5 s."""
    now = time.time()
    if now - _SITE_IDS["at"] > 5:
        try:
            lst = json.loads((ROOT / "data" / "page-scripts" / "index.json").read_text(encoding="utf-8"))
            _SITE_IDS["ids"] = frozenset(str(x.get("id")) for x in lst if isinstance(x, dict) and x.get("id"))
        except (OSError, ValueError, AttributeError):
            pass
        _SITE_IDS["at"] = now
    return _SITE_IDS["ids"]


def default_session():
    """Session id of the main (default) project: --session / projects.json, else its newest transcript."""
    p = PROJS.get(DEFAULT_PROJECT)
    f = newest_transcript(p) if p else None
    return f.stem if f else None


def resolve_proj(project, origin):
    if origin and origin == default_session():
        return PROJS.get(DEFAULT_PROJECT)  # the main session is the plain default project
    if origin:
        return origin_proj(origin) if SID.match(origin) else None
    return PROJS.get(project)


def origin_queue(p, msg):
    with ORIGIN_COND:
        o = ORIGINS.setdefault(p.d["origin"], {"queue": [], "seen": 0.0})
        if o.get("channel_mode") == "no":
            return  # no channel: the inbox file (inbox_watch.py) is the only path
        o["queue"].append({"id": msg["id"], "text": msg["text"], "ts": msg["iso"]})
        del o["queue"][:-100]
        ORIGIN_COND.notify_all()


def origin_next(sid, wait):
    """Long poll of mcp/elitra_link.py: the queued messages (also counts as a heartbeat)."""
    deadline = time.time() + wait
    with ORIGIN_COND:
        o = ORIGINS.get(sid)
        if o and not o.get("gone"):
            o["seen"] = time.time()  # only on entry: a killed client must not stay "live" through its dangling poll
        while True:
            o = ORIGINS.get(sid)
            if o and not o.get("gone") and o.get("channel_mode") != "no":
                fresh = [m for m in o["queue"] if time.time() - (parse_iso(m["ts"]) or 0) < 600]
                o["queue"].clear()
                if fresh:
                    p = ORIGIN_PROJS.get(sid)
                    if p:
                        p.state["delivered"] = max(p.state["delivered"], fresh[-1]["id"])
                    return fresh
            left = deadline - time.time()
            if left <= 0:
                return []
            ORIGIN_COND.wait(min(left, 5))


def parse_iso(s):
    try:
        return datetime.fromisoformat(str(s).replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


def origin_title(sid):
    if sid in ORIGIN_TITLES:
        return ORIGIN_TITLES[sid]
    files = list(PROJECTS.glob(f"*/{sid}.jsonl"))
    if not files:
        return ""
    try:
        with open(files[0], encoding="utf-8", errors="replace") as f:
            for line in f:
                try:
                    d = json.loads(line)
                except ValueError:
                    continue
                if d.get("type") != "user" or d.get("isMeta"):
                    continue
                c = (d.get("message") or {}).get("content")
                texts = [c] if isinstance(c, str) else [b.get("text", "") for b in c or [] if isinstance(b, dict) and b.get("type") == "text"]
                for t in texts:
                    t = REMINDER.sub("", t).strip()
                    if t and "<teammate-message" not in t:
                        ORIGIN_TITLES[sid] = " ".join(t.split())[:80]
                        return ORIGIN_TITLES[sid]
    except OSError:
        pass
    return ""


def origins_info():
    now = time.time()
    out = []
    with ORIGIN_COND:
        for sid in [s for s, o in ORIGINS.items() if now - o["seen"] > ORIGIN_KEEP_S and not o["queue"]]:
            del ORIGINS[sid]
        rows = [(sid, dict(o)) for sid, o in ORIGINS.items() if o.get("cwd")]
    for sid, o in rows:
        files = list(PROJECTS.glob(f"*/{sid}.jsonl"))
        try:
            act = files[0].stat().st_mtime if files else 0
        except OSError:
            act = 0
        act = max(act, o["seen"] if o["seen"] else 0) if not files else act
        out.append({"id": sid, "cwd": o["cwd"], "folder": Path(o["cwd"]).name or o["cwd"], "name": o.get("name") or "",
                    "title": origin_title(sid) or o.get("name") or "", "last_activity": act or None,
                    "last_activity_iso": datetime.fromtimestamp(act, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if act else None,
                    "live": now - o["seen"] < ORIGIN_LIVE_S, "channel": o.get("channel_mode") == "yes",
                    "channel_mode": o.get("channel_mode") or "unknown", "pid": o.get("claude_pid"), "version": o.get("version"),
                    "hue": o["hue"] if "hue" in o else agent_hue(sid), "task": origin_task(sid)})
    for r in out:
        r["chat"] = bool(ORIGINS.get(r["id"], {}).get("chat"))
        r["default"] = False
    dp, dsid = PROJS.get(DEFAULT_PROJECT), default_session()
    listening = bool(dp) and time.time() - dp.state["watcher_seen"] < 6
    if dsid and dp and (listening or origin_live(dsid)):  # no «main chat» of its own: only while that session really runs (asked)
        row = next((r for r in out if r["id"] == dsid), None)
        if row is None:
            row = {"id": dsid, "cwd": dp.path, "folder": Path(dp.path).name, "name": "", "title": origin_title(dsid),
                   "last_activity": None, "last_activity_iso": None, "channel": False, "pid": None, "version": "", "hue": agent_hue(dsid)}
            out.append(row)
            files = list(PROJECTS.glob(f"*/{dsid}.jsonl"))
            if files:
                act = files[0].stat().st_mtime
                row.update(last_activity=act, last_activity_iso=datetime.fromtimestamp(act, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))
        row.update(default=True, chat=True, live=listening or row.get("live", False))
    out.sort(key=lambda r: (not r["default"], not (r["chat"] and r["live"]), not r["live"], -(r["last_activity"] or 0)))
    origin_labels(out)
    return out


# ------------------------------------------------------------------ tab labels: names the user gave to the console's session tabs
# data/tab_labels.json {key: label}, keys: "o:<session id>" (an origin), "p:<project id>", "f:<normcased folder path>". A rename
# writes the tab's own key AND its folder's key: a session id changes when Claude restarts or /clear-s, so the folder key carries
# the name to the next session in that folder (and to the project tab of that folder). An origin without a name of its own takes
# its folder's name unless another LIVE session in that folder has its own name (two sessions side by side: the other one keeps
# the folder name). "label" in /api/origins, /api/projects, /api/console rows ("" = none: the UI shows the folder name).
# POST /api/tabs/rename {kind: origin|project, id, label} or {target: session id / prefix / o-xxxxxxxx / project id / folder
# path / folder name / current label, label}; label "" resets. GET /api/tabs -> {tabs: [{kind, id, folder, path, title, label, live}]}.
LABELS_FILE = ROOT / "data" / "tab_labels.json"
LABELS_LOCK = threading.Lock()
MAX_LABEL = 40
MAX_LABELS = 500
try:
    LABELS = json.loads(LABELS_FILE.read_text(encoding="utf-8"))
    LABELS = {str(k): str(v) for k, v in LABELS.items() if isinstance(v, str) and v} if isinstance(LABELS, dict) else {}
except (OSError, ValueError, AttributeError):
    LABELS = {}


def folder_key(path):
    return "f:" + norm_path(path) if str(path or "").strip() else ""


def project_label(pid, path):
    with LABELS_LOCK:
        return LABELS.get("p:" + pid) or LABELS.get(folder_key(path)) or ""


def origin_labels(rows):
    with LABELS_LOCK:
        named = {folder_key(r["cwd"]) for r in rows if r.get("live") and ("o:" + r["id"]) in LABELS}
        for r in rows:
            f = folder_key(r.get("cwd"))
            r["label"] = LABELS.get("o:" + r["id"]) or (LABELS.get(f, "") if f and f not in named else "")


def clean_label(label):
    return " ".join("".join(c for c in str(label or "") if c.isprintable() or c.isspace()).split())[:MAX_LABEL].strip()


def tab_set_label(kind, tid, path, label):
    keys = [("o:" if kind == "origin" else "p:") + tid] + [k for k in [folder_key(path)] if k]
    if not label and keys[1:]:  # a reset brings the whole folder back to its name, also the project tab of that folder
        keys += ["p:" + p.id for p in list(PROJS.values()) if folder_key(p.path) == keys[-1]]
    with LABELS_LOCK:
        for k in keys:
            LABELS.pop(k, None)
            if label:
                LABELS[k] = label  # (re)inserted last: the oldest names go first when the file is full
        while len(LABELS) > MAX_LABELS:
            del LABELS[next(iter(LABELS))]
        LABELS_FILE.parent.mkdir(exist_ok=True)
        tmp = LABELS_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(LABELS, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(tmp, LABELS_FILE)


def tabs_info():
    rows = [{"kind": "origin", "id": o["id"], "folder": o["folder"], "path": o["cwd"], "title": o["title"], "label": o["label"],
             "live": bool(o["live"]), "default": o["default"], "hue": o.get("hue"),
             "color": f"hsl({o['hue']} 92% 58%)" if o.get("hue") is not None else None, "task": o.get("task", "")} for o in origins_info()]
    rows += [{"kind": "project", "id": p["id"], "folder": Path(p["path"]).name or p["path"], "path": p["path"], "title": p["name"],
              "label": p["label"], "live": p["listening"], "default": False} for p in projects_info()]
    return rows


def tab_find(target):
    """A tab by session id (or 8+ char prefix, or o-<8>), project id, folder path, folder name or current label.
    -> (row, None) | (None, error). A folder with several live sessions is ambiguous: name one by its id."""
    t = str(target or "").strip().strip('"').strip()
    if not t:
        return None, "нужен id или папка"
    rows = tabs_info()
    origins = [r for r in rows if r["kind"] == "origin"]
    sid = t[2:] if t.startswith("o-") else t
    if len(sid) >= 8 and SID.match(sid):
        hit = [r for r in origins if r["id"].lower().startswith(sid.lower())]
        if len(hit) == 1:
            return hit[0], None
        if hit:
            return None, "несколько сессий с таким началом id: " + ", ".join(r["id"] for r in hit)
    main = next((r for r in origins if r["default"]), None)
    pick = lambda r: main if main and r["kind"] == "project" and r["id"] == DEFAULT_PROJECT else r  # the main project's tab IS the main session's
    proj = next((r for r in rows if r["kind"] == "project" and r["id"] == t), None)
    if proj:
        return pick(proj), None
    for test in (lambda r: os.path.isabs(t) and r["path"] and norm_path(r["path"]) == norm_path(t),
                 lambda r: r["folder"].lower() == t.lower(),
                 lambda r: r["label"] and r["label"].lower() == t.lower()):
        live = [r for r in origins if test(r) and r["live"]]
        if len(live) > 1:
            return None, "в этой папке несколько сессий, укажите id: " + ", ".join(r["id"] for r in live)
        hit = live or [r for r in rows if r["kind"] == "project" and test(r)] or [r for r in origins if test(r)]
        if hit:
            return pick(hit[0]), None
    return None, "нет такой вкладки: " + t


def tab_rename(data):
    label = clean_label(data.get("label"))
    if data.get("kind") in ("origin", "project"):
        tid = str(data.get("id") or "")
        row = next((r for r in tabs_info() if r["kind"] == data["kind"] and r["id"] == tid), None)
        err = None if row else "нет такой вкладки"
    else:
        row, err = tab_find(data.get("target") or data.get("id"))
    if not row:
        return {"ok": False, "error": err}, 400
    if label and label.lower() == (row["folder"] or "").lower():
        label = ""  # the folder name itself: back to the default label
    tab_set_label(row["kind"], row["id"], row["path"], label)
    return {"ok": True, "kind": row["kind"], "id": row["id"], "folder": row["folder"], "path": row["path"], "label": label,
            "origins": origins_info(), "projects": projects_info()}, 200


# ------------------------------------------------------------------ background tasks of the session
# Read from the transcript, incrementally: a Bash run_in_background or a Monitor whose result gave a task id is
# running until TaskStop names it, its notification says it ended, or (a monitor) its timeout has passed.
# Stop / restart buttons do not kill anything themselves: they ask Claude (inbox), so Claude Code keeps owning
# its tasks and a restarted monitor still reports to Claude.
TASKS_LOCK = threading.Lock()
STARTED = re.compile(r"Monitor started \(task (\w+)|running in background with ID: (\w+)")
ENDED = re.compile(r"<task-id>(\w+)</task-id>(?:(?!</task-notification>).){0,4000}?"
                   r"(?:<status>(?:completed|failed|killed|stopped|error)</status>|<event>\[Monitor (?:expired|ended|stopped))", re.S)


def flat(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return " ".join(flat(c.get("text") if isinstance(c, dict) else c) for c in content)
    return ""


def scan_task_line(TASKS, line):
    try:
        e = json.loads(line)
    except ValueError:
        return
    content = (e.get("message") or {}).get("content")
    for b in content if isinstance(content, list) else []:
        if not isinstance(b, dict):
            continue
        if b.get("type") == "tool_use":
            name, inp = b.get("name"), b.get("input") or {}
            if name == "Monitor" or (name == "Bash" and inp.get("run_in_background")):
                old = TASKS["uses"].get(b.get("id"))  # the same call is logged more than once, not always with a time
                TASKS["uses"][b.get("id")] = (name, inp, e.get("timestamp") or (old[2] if old else None))
            elif name == "TaskStop":
                t = TASKS["tasks"].get(inp.get("task_id") or inp.get("shell_id"))
                if t:
                    t["state"] = "stopped"
        elif b.get("type") == "tool_result":
            use = TASKS["uses"].get(b.get("tool_use_id"))
            m = use and STARTED.search(flat(b.get("content")))
            if not m:
                continue
            name, inp, ts = use
            known = TASKS["tasks"].get(m.group(1) or m.group(2))
            if known:
                known["started"] = known["started"] or ts or e.get("timestamp")
            else:
                cmd = str(inp.get("command") or "")
                TASKS["tasks"][m.group(1) or m.group(2)] = {
                    "id": m.group(1) or m.group(2), "kind": "monitor" if name == "Monitor" else "bash",
                    "title": str(inp.get("description") or cmd)[:90], "command": cmd[:400], "started": ts or e.get("timestamp"),
                    "timeout_ms": inp.get("timeout_ms") if name == "Monitor" else None, "state": "running"}
    if e.get("type") != "assistant" and '"tool_result"' not in line:
        for m in ENDED.finditer(line.replace("\\n", "\n")):
            t = TASKS["tasks"].get(m.group(1))
            if t and t["state"] == "running":
                t["state"] = "ended"


def running_tasks(p):
    path = newest_transcript(p)
    TASKS = p.tasks
    with TASKS_LOCK:
        if path != TASKS["path"]:
            TASKS.update(path=path, pos=0, uses={}, tasks={})
        if path:
            with open(path, "rb") as f:
                f.seek(TASKS["pos"])
                chunk = f.read()
            end = chunk.rfind(b"\n") + 1  # whole lines only; the rest waits for the next call
            for line in chunk[:end].decode("utf-8", "replace").splitlines():
                scan_task_line(TASKS, line)
            TASKS["pos"] += end
        now = time.time()
        out = []
        for t in TASKS["tasks"].values():
            if t["state"] != "running":
                continue
            try:
                started = datetime.fromisoformat(str(t["started"]).replace("Z", "+00:00")).timestamp()
            except ValueError:
                started = now
            if t["timeout_ms"] and now > started + t["timeout_ms"] / 1000 + 60:
                continue  # its expiry notice may not be in the transcript yet; it is over anyway
            out.append(dict(t, started_s=started))
        return out + agent_tasks(p)


# ------------------------------------------------------------------ agents Claude handed work to
# Each agent writes agents/<name>.json {"name", "model", "task", "percent", "note", "ts"} itself after every step, with
# no monitor or timer loop; the note changes with each write, even inside one stage (what it is doing right now). Shown with the tasks; a finished one (100 %) stays 5 minutes, a silent one 15 minutes.
# Optional page fields (the progress pill at the top right of a shared tab): "tab" (bridge tab id, e.g. "t13v9tl"), "host" (e.g.
# "www.wikiwand.com"; used when no tab is given), "done": true (the pill says «готово» for ~3 s and goes). The agent updates percent/note
# after every visible change; the console shows the pill for agents of its tab that are not done and were updated within 10 minutes.
# agents/<key>.chat.jsonl: {"ts", "from": "user"|"agent"|"progress", "text"| "percent","note"}; the server adds the
# progress lines itself (when agent_tasks() or /api/agent sees a changed percent/note), agents append their replies.
AGENTS = ROOT / "agents"
AGENT_KEY = re.compile(r"^[a-z0-9_-]{1,40}$")
AGENT_LOCK = threading.Lock()
PAGE_TAB = re.compile(r"^[A-Za-z0-9_-]{1,24}$")
PAGE_HOST = re.compile(r"^[A-Za-z0-9.-]{1,80}$")
AGENT_SEEN = {}  # key -> (percent, note) last written to the chat file


def agent_page(a):
    """tab / host / done of an agents/<key>.json, validated and short."""
    tab, host = str(a.get("tab") or ""), str(a.get("host") or "")
    return {"tab": tab if PAGE_TAB.match(tab) else "", "host": host if PAGE_HOST.match(host) else "", "done": a.get("done") is True}


def agent_info(key):
    if not AGENT_KEY.match(key):
        return None
    try:
        f = AGENTS / f"{key}.json"
        a = json.loads(f.read_text(encoding="utf-8"))
        return {"name": str(a.get("name") or key)[:40], "model": str(a.get("model") or ""), "task": str(a.get("task") or "")[:300],
                "percent": max(0, min(100, int(a.get("percent", 0)))), "note": str(a.get("note") or "")[:120],
                "updated_s": float(a.get("ts") or f.stat().st_mtime),
                "project": str(a.get("project") or "elitra"), "epic": str(a.get("epic") or "")[:60], **agent_page(a)}
    except (OSError, ValueError, TypeError, AttributeError):
        return None


def agent_log(key, line):
    with AGENT_LOCK:
        with open(AGENTS / f"{key}.chat.jsonl", "a", encoding="utf-8") as f:
            f.write(json.dumps(line, ensure_ascii=False) + "\n")


def agent_lines(key, after=-1):
    out, n = [], -1
    try:
        with open(AGENTS / f"{key}.chat.jsonl", encoding="utf-8", errors="replace") as f:
            for n, raw in enumerate(f):
                try:
                    d = json.loads(raw)
                except ValueError:
                    continue
                if n > after and isinstance(d, dict):
                    out.append(dict(d, n=n))
    except OSError:
        pass
    return out, n + 1


def agent_track(key, info=None):
    """Append a progress line when (percent, note) differs from the last progress line (also after a restart)."""
    info = info or agent_info(key)
    if not info:
        return
    cur = (info["percent"], info["note"])
    with AGENT_LOCK:
        if key not in AGENT_SEEN:
            last = None
            for d in agent_lines_unlocked(key):
                if d.get("from") == "progress":
                    last = (d.get("percent"), d.get("note"))
            AGENT_SEEN[key] = last
        if AGENT_SEEN[key] == cur:
            return
        AGENT_SEEN[key] = cur
        with open(AGENTS / f"{key}.chat.jsonl", "a", encoding="utf-8") as f:
            f.write(json.dumps({"ts": info["updated_s"], "from": "progress", "percent": cur[0], "note": cur[1]},
                               ensure_ascii=False) + "\n")


def agent_lines_unlocked(key):
    try:
        with open(AGENTS / f"{key}.chat.jsonl", encoding="utf-8", errors="replace") as f:
            return [d for d in (json.loads(l) if l.strip().startswith("{") else None for l in f) if isinstance(d, dict)]
    except (OSError, ValueError):
        return []


def agent_tasks(p):
    out, now = [], time.time()
    for f in sorted(AGENTS.glob("*.json")) if AGENTS.is_dir() else []:
        try:
            a = json.loads(f.read_text(encoding="utf-8"))
            pct, ts = max(0, min(100, int(a.get("percent", 0)))), float(a.get("ts") or f.stat().st_mtime)
        except (OSError, ValueError, TypeError):
            continue
        agent_track(f.stem)
        if str(a.get("project") or "elitra") != p.id:
            continue
        pg = agent_page(a)
        if now - ts > (300 if pct >= 100 or pg["done"] else 900):
            continue
        name, note = str(a.get("name") or f.stem)[:40], str(a.get("note") or "")[:120]
        out.append({"id": "agent:" + f.stem, "key": f.stem, "epic": str(a.get("epic") or "")[:60], "kind": "agent", "name": name, "model": str(a.get("model") or ""),
                    "percent": pct, "note": note, "updated_s": ts, "started_s": ts, "timeout_ms": None,
                    "title": f"🤖 {name} · {pct}%" + (f" · {note}" if note else ""), "command": str(a.get("task") or "")[:300], **pg})
    return out


# ------------------------------------------------------------------ voice: D:/claude_voice_record/dictate.py
# The right-click menu's microphone. dictate.py runs only while a menu asks for it (it polls /api/voice): with no
# poll for VOICE_IDLE_S the microphone is switched off, so a closed or reloaded page never leaves it on. A Windows
# job object with KILL_ON_JOB_CLOSE ends dictate.py together with this server, however the server ends.
VOICE_DIR = Path("D:/claude_voice_record")
VOICE_IDLE_S = 5
VOICE = {"proc": None, "status": "", "wait": False, "next": 0, "phrases": [], "seen": 0.0, "owner": "",
         "partials": False, "cur": []}
# partials: dictate.py --partials also prints "#partial: <unix_ms> <text>" for every interim frame (the service sends no word
# timestamps, so a word's time = when it first appeared in the growing text). "cur" = the words of the phrase being spoken
# [{"w", "t"}]; a finished phrase carries them as phrases[].words. Only with partials=true; other clients see nothing new.
# owner = a random per-tab id: /api/voice/start {owner} makes that tab the owner (a newer start takes over), /api/voice/stop {owner}
# only stops while that tab is still the owner, /api/voice returns the owner so a tab that lost it stops polling. No owner = the old behaviour.
VOICE_LOCK = threading.Lock()
PHRASE = re.compile(r"^\[\d\d:\d\d:\d\d\] (.*)$")
PARTIAL = re.compile(r"^#partial: (\d+) (.*)$")


def _wkey(w):
    return re.sub(r"[^\w]+", "", w.lower())


def partial_words(cur, t, text):
    """Words of the growing text: the common prefix with the previous words keeps its times, new / revised words get t."""
    new = text.split()
    out = []
    for i, w in enumerate(new):
        if i < len(cur) and _wkey(cur[i]["w"]) == _wkey(w):
            out.append({"w": w, "t": cur[i]["t"]})
        else:
            out.append({"w": w, "t": t})
    return out


def phrase_words(cur, text, now_ms):
    """Words of a finished phrase with times taken from the partials (missing ones: the last known time, else now)."""
    out = []
    last = cur[-1]["t"] if cur else now_ms
    for i, w in enumerate(text.split()):
        out.append({"w": w, "t": cur[i]["t"] if i < len(cur) else last})
    return out
_JOB = None


def kill_with_server(proc):
    global _JOB
    if sys.platform != "win32":
        return
    import ctypes
    from ctypes import wintypes as wt
    k32 = ctypes.WinDLL("kernel32", use_last_error=True)
    if _JOB is None:
        class Basic(ctypes.Structure):
            _fields_ = [("PerProcessUserTimeLimit", ctypes.c_int64), ("PerJobUserTimeLimit", ctypes.c_int64),
                        ("LimitFlags", wt.DWORD), ("MinimumWorkingSetSize", ctypes.c_size_t),
                        ("MaximumWorkingSetSize", ctypes.c_size_t), ("ActiveProcessLimit", wt.DWORD),
                        ("Affinity", ctypes.c_size_t), ("PriorityClass", wt.DWORD), ("SchedulingClass", wt.DWORD)]

        class Io(ctypes.Structure):
            _fields_ = [(n, ctypes.c_uint64) for n in ("r", "w", "o", "rb", "wb", "ob")]

        class Extended(ctypes.Structure):
            _fields_ = [("Basic", Basic), ("Io", Io), ("ProcessMemoryLimit", ctypes.c_size_t),
                        ("JobMemoryLimit", ctypes.c_size_t), ("PeakProcessMemoryUsed", ctypes.c_size_t),
                        ("PeakJobMemoryUsed", ctypes.c_size_t)]

        k32.CreateJobObjectW.restype = wt.HANDLE
        k32.CreateJobObjectW.argtypes = (ctypes.c_void_p, wt.LPCWSTR)
        k32.SetInformationJobObject.argtypes = (wt.HANDLE, ctypes.c_int, ctypes.c_void_p, wt.DWORD)
        job = k32.CreateJobObjectW(None, None)
        info = Extended()
        info.Basic.LimitFlags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        if not job or not k32.SetInformationJobObject(job, 9, ctypes.byref(info), ctypes.sizeof(info)):
            return
        _JOB = job  # never closed: it closes when this process ends, and takes dictate.py with it
    k32.AssignProcessToJobObject.argtypes = (wt.HANDLE, wt.HANDLE)
    k32.AssignProcessToJobObject(_JOB, int(proc._handle))


def voice_state(after=None):
    d = {"on": VOICE["proc"] is not None and VOICE["proc"].poll() is None, "status": VOICE["status"],
         "wait": VOICE["wait"], "next": VOICE["next"], "owner": VOICE["owner"]}
    if VOICE["partials"]:
        d["partial"] = VOICE["cur"]
    if after is not None:
        d["phrases"] = [p for p in VOICE["phrases"] if p["id"] > after]
    return d


def voice_read(proc):
    for raw in proc.stdout:
        line = raw.decode("utf-8", "replace").strip()
        with VOICE_LOCK:
            if VOICE["proc"] is not proc:
                continue
            m = PHRASE.match(line)
            mp = PARTIAL.match(line)
            if mp:
                VOICE["cur"] = partial_words(VOICE["cur"], int(mp.group(1)), mp.group(2))
            elif line.startswith("#status:"):
                VOICE["status"] = line[len("#status:"):].strip()
            elif line in ("#wait", "#go"):
                VOICE["wait"] = line == "#wait"
            elif m:
                VOICE["next"] += 1
                ph = {"id": VOICE["next"], "text": m.group(1)}
                if VOICE["partials"]:
                    ph["words"] = phrase_words(VOICE["cur"], m.group(1), int(time.time() * 1000))
                VOICE["cur"] = []
                VOICE["phrases"] = (VOICE["phrases"] + [ph])[-50:]
                VOICE["wait"] = False
    proc.wait()
    with VOICE_LOCK:
        if VOICE["proc"] is proc:
            VOICE.update(proc=None, wait=False, status="диктовка завершилась" + (": " + VOICE["status"] if VOICE["status"] else ""))


def voice_start(language, owner="", partials=False):
    old = None
    with VOICE_LOCK:
        VOICE["seen"] = time.time()
        VOICE["owner"] = owner  # a newer start takes the microphone over (also when it is already running)
        if VOICE["proc"] is not None and VOICE["proc"].poll() is None:
            if not partials or VOICE["partials"]:
                return voice_state()
            old = VOICE["proc"]  # running without --partials: restart it with them
            VOICE["proc"] = None
    if old is not None:
        old.terminate()
        try:
            old.wait(3)
        except subprocess.TimeoutExpired:
            pass
    with VOICE_LOCK:
        if VOICE["proc"] is not None and VOICE["proc"].poll() is None:
            return voice_state()
        VOICE.update(status="включаю микрофон…", wait=False, partials=bool(partials), cur=[])
        cmd = [sys.executable, "-u", "dictate.py", "--language", language] + (["--partials"] if partials else [])
        proc = subprocess.Popen(cmd, cwd=VOICE_DIR,
                                stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        try:
            kill_with_server(proc)
        except OSError:
            pass
        VOICE["proc"] = proc
        threading.Thread(target=voice_read, args=(proc,), daemon=True).start()
        return voice_state()


def voice_stop(status="микрофон выключен", owner=""):
    with VOICE_LOCK:
        if owner and VOICE["owner"] and owner != VOICE["owner"]:
            return voice_state()  # another tab owns the microphone now: leave it on
        proc = VOICE["proc"]
        VOICE.update(proc=None, wait=False, status=status, owner="", partials=False, cur=[])
        d = voice_state()
    if proc is not None and proc.poll() is None:
        proc.terminate()
    return d


def voice_watchdog():
    while True:
        time.sleep(1)
        if VOICE["proc"] is not None and time.time() - VOICE["seen"] > VOICE_IDLE_S:
            voice_stop("микрофон выключен: меню закрылось")


def shared_tabs_info():
    """The Chrome tabs shared with Claude right now (the bridge's tab list, what the MCP `tabs` returns) -> {ok, bridge, tabs: [{id, url,
    host, title, seen_s, bound: {session, label} | None}]}. Behind the console's «Вкладки N» button; GET /api/shared_tabs."""
    bb = sys.modules.get("elitra_bridge")
    if bb is None:
        return {"ok": True, "bridge": False, "tabs": []}
    try:
        rows = []
        for tid, v in bb.tab_list().items():
            url = str(v.get("url") or "")
            try:
                host = urlparse(url).hostname or ""
            except ValueError:
                host = ""
            b = v.get("bound")
            rows.append({"id": tid, "url": url, "host": host, "title": str(v.get("title") or ""), "seen_s": v.get("seen_s"),
                         "bound": {"session": str(b.get("session") or ""), "label": str(b.get("label") or "")} if b else None})
        return {"ok": True, "bridge": True, "tabs": rows}
    except Exception as e:  # noqa: BLE001 - a hint list, never breaks the console
        return {"ok": False, "bridge": True, "tabs": [], "error": str(e)[:200]}


def draw_shot(tab):
    """Screenshot of the shared tab `tab` (default: the one used last) for the drawing overlay -> {ok, data: base64 PNG, width, height} | {ok: False, error}."""
    bb = sys.modules.get("elitra_bridge")
    if bb is None:
        return {"ok": False, "error": "мост не запущен в этом процессе"}
    body = {"op": "screenshot"}
    if re.fullmatch(r"[0-9A-Za-z_-]{1,40}", tab):
        body["tab"] = tab
    try:
        _, res = bb.run_command(body)
        info = res.get("data") if isinstance(res.get("data"), dict) else res
        path = Path(str(info.get("path") or "")).resolve()
        if not res.get("ok") or not path.is_file() or bb.SHOTS.resolve() not in path.parents:
            return {"ok": False, "error": str(res.get("error") or "скриншот не получился (нужно расширение Chrome и расшаренная вкладка)")[:200]}
        return {"ok": True, "data": base64.b64encode(path.read_bytes()).decode(), "width": info.get("width"), "height": info.get("height")}
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "error": str(e)[:200]}


SERVER_START = time.time()


def session_info(sid):
    """Name and colour of a session as its console tab shows them: the bridge names the session's tab group in Chrome with them.
    A server that has just started does not know the sessions yet (each says hello every 10 s): it waits for this one."""
    while True:
        o = next((o for o in origins_info() if o["id"] == sid), None)
        if o or time.time() > SERVER_START + 15:
            return {"label": o["label"] or o["folder"], "hue": o["hue"]} if o else {}
        time.sleep(0.3)


def start_bridge():
    """Browser bridge (tab sharing, page scripts, MCP commands) in a thread of THIS process: 127.0.0.1:8766
    (ELITRA_BRIDGE_PORT; ELITRA_NO_BRIDGE=1 skips it). Same code as `python bridge/elitra_bridge.py serve`."""
    if os.environ.get("ELITRA_NO_BRIDGE"):
        return
    sys.path.insert(0, str(ROOT / "bridge"))
    import elitra_bridge as bb
    bb.HOSTED = True
    bb.session_info = session_info
    try:
        srv = bb.make_server()
    except OSError as e:
        print(f"bridge: cannot listen on 127.0.0.1:{bb.PORT}: {e}", flush=True)
        return
    threading.Thread(target=srv.serve_forever, daemon=True, name="bridge").start()
    bb.log(f"browser bridge {bb.VERSION} on http://{bb.HOST}:{bb.PORT} (boot {bb.BOOT}), hosted by the Elitra server")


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


def start_termhost():
    """The terminal session host (termhost/: Claude Code in hidden ConPTY terminals, page http://127.0.0.1:8791/) is a
    process of its own that outlives this server: start it if it does not answer (ELITRA_NO_TERMHOST=1 skips it), then
    follow its session list (term_follow)."""
    mod = termhost_mod()
    if not mod:
        return
    print(f"termhost: {json.dumps(mod.ensure(), ensure_ascii=False)}", flush=True)
    why = mod.off_reason() if hasattr(mod, "off_reason") and hasattr(mod, "call") else "termhost/autostart.py without its API client"
    if why:  # (a test server never follows the live host)
        with TERM_LOCK:
            TERM.update(ok=False, error=why)
        return
    term_follow(mod)


# ---------------------------------------------------------------------------------------------- terminal sessions
# Claude Code sessions in the hidden terminals of the termhost process: the console shows each as a session tab with a terminal
# view (it talks to the host itself through panel.fetch: output, input, resize). Their state comes with /api/console, so every
# browser tab sees it with its usual poll: "terms" (every session of the host, with "origin" = the Elitra origin of the same
# claude, matched by its pid or its Claude session id: that origin then has ONE tab with chat and terminal) and "term" on that
# origin's row. "termhost": {ok, error, port}.
TERM = {"ok": False, "error": "", "rev": 0, "sessions": [], "port": None}
TERM_LOCK = threading.Lock()
TERM_KEYS = ("id", "folder", "title", "termTitle", "state", "waitingFor", "startPrompt", "claudeSessionId", "pid", "lost",
             "exitCode", "exitedAt", "created", "mode", "cols", "rows")


def term_follow(mod):
    """Follows the host's session list (long poll on its rev) into TERM; forever (the termhost thread)."""
    rev = 0
    while True:
        code, r = mod.call("GET", f"/api/sessions?rev={rev}&wait=25", timeout=35)
        if code == 200 and isinstance(r.get("sessions"), list):
            with TERM_LOCK:
                TERM.update(ok=True, error="", rev=r.get("rev", 0), port=mod.port(),
                            sessions=[{k: s.get(k) for k in TERM_KEYS} for s in r["sessions"] if isinstance(s, dict)])
            rev = r.get("rev", 0)
            continue
        with TERM_LOCK:  # the host is down (its sessions died with it) or answers nonsense
            TERM.update(ok=False, error=str(r.get("error") or f"HTTP {code}"), rev=0, sessions=[], port=mod.port())
        rev = 0
        time.sleep(3)


def term_link(origins):
    """Pairs the host's sessions with the origins (the same claude: pid, else Claude session id; a live session first):
    sets row["term"] = {id, state, waitingFor, startPrompt} on the origin rows and returns the sessions with "origin"."""
    with TERM_LOCK:
        terms = [dict(s) for s in TERM["sessions"]]
    by_id = {r["id"]: r for r in origins}
    taken = set()
    for s in sorted(terms, key=lambda s: s.get("state") == "dead"):
        o = next((r for r in origins if r["id"] not in taken and s.get("state") != "dead" and s.get("pid") and r.get("pid") == s["pid"]), None)
        c = by_id.get(s.get("claudeSessionId"))
        if o is None and c and c["id"] not in taken and (s.get("state") != "dead" or not c.get("live")):
            o = c  # (an ended session never covers a live origin: that claude runs elsewhere now)
        s["origin"] = o["id"] if o else None
        if o:
            taken.add(o["id"])
            o["term"] = {k: s.get(k) for k in ("id", "state", "waitingFor", "startPrompt", "lost")}
    return terms


def termhost_state():
    with TERM_LOCK:
        return {"ok": TERM["ok"], "error": TERM["error"], "port": TERM["port"]}


def termhost_launch(folder, mode="new", prompt="", title="", resume=None):
    """A Claude session in the termhost (no window). -> {ok, session} | {ok: False, error, can_window}."""
    mod = termhost_mod()
    if not mod or not hasattr(mod, "launch"):
        return {"ok": False, "can_window": True, "error": "нет termhost/ (хоста терминальных сессий)"}
    return mod.launch(folder, mode=mode, prompt=prompt, title=title, resume=resume)


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):
        if isinstance(sys.exc_info()[1], (ConnectionAbortedError, ConnectionResetError, BrokenPipeError)):
            return  # a page reloaded or closed mid-request: nothing to report
        super().handle_error(request, client_address)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--session", help="session id (or its start) to show instead of the newest one")
    SESSION = ap.parse_args().session
    # stdout / stderr are a pipe to the Explorer Panels pump: if it goes away, print() must not raise (a raising print
    # killed every bridge /cmd on 2026-12-10, see bridge/elitra_bridge.py log()); the output then goes to data/logs/elitra-server.log
    sys.path.insert(0, str(ROOT / "bridge"))
    try:
        import elitra_bridge
        elitra_bridge.harden_stdio()
    except ImportError:  # a copy of server.py without bridge/ (tests)
        pass
    print(f"BrowserUI-Elitra console: http://127.0.0.1:{PORT}/", flush=True)
    migrate_ui()
    reg_load()
    start_bridge()
    threading.Thread(target=start_termhost, daemon=True, name="termhost").start()
    if not os.environ.get("ELITRA_NO_WATCH"):
        threading.Thread(target=watch_and_build, daemon=True).start()
    threading.Thread(target=voice_watchdog, daemon=True).start()
    try:
        Server(("127.0.0.1", PORT), Handler).serve_forever()
    except KeyboardInterrupt:
        sys.exit(0)
