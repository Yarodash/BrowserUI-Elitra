"""BrowserUI-Elitra: shows the live Claude Code console (the newest session transcript) over HTTP.

GET /api/console?after=N[&tail=K] -> {"session", "next", "items": [{"i", "kind", "text"}]}  kinds: user, assistant,
                                     tool, result; tail: only the last K items
Run: python server.py [--session ID]   (without --session: the newest transcript of any project)
GET /health               -> ok
GET /                     -> a standalone page with the same console
POST /api/send {"text"}   -> {"id"}   a message for the Claude session (inbox; also appended to inbox.jsonl)
GET /api/inbox?after=N    -> {"items": [{"id", "ts", "text"}]}   for inbox_watch.py (marks them delivered)
Watches components/*.jsx, web/console.js, browser/entry.jsx and browser/github-mount.js: a change runs
`build.py --deploy` (esbuild + save into the browser bridge); /api/console reports "build" (open pages reload when
it changes) and "build_error".
POST /api/voice/start {language}, /api/voice/stop; GET /api/voice?after=N -> {on, status, wait, next, phrases}:
  the right-click menu's microphone (D:/claude_voice_record/dictate.py, only while a page polls).
"tasks" in /api/console: the session's running background commands and monitors; POST /api/task {id, action:
  stop|restart} asks Claude (inbox) to do it.
GET /api/style -> {"hash", "css"} of web/console.css (looks: applied live, no reload).
Link shelf (shelf.json): {"pinned": [{href, label}], "task": {"title", "links": [{href, label}]}}; /api/console
reports it as "shelf"; POST /api/pin {href, label} and /api/unpin {href} change "pinned" (Claude edits "task").
POST and /api/inbox need the header X-Claude-Page-Script: web pages cannot send it to 127.0.0.1 without a CORS
preflight, which this server never answers, so no other site can post into the Claude session.

Listens on 127.0.0.1 only and answers only to Host 127.0.0.1/localhost (no DNS rebinding). No CORS headers:
other web pages cannot read it; the browser-bridge userscript reads it through GM_xmlhttpRequest.
"""
import argparse
import hashlib
import json
import re
import subprocess
import sys
import threading
import time
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

PORT = 8790
ROOT = Path(__file__).resolve().parent
PROJECTS = Path.home() / ".claude" / "projects"
MAX_TEXT = 4000
REMINDER = re.compile(r"<(system-reminder|task-notification|local-command-[a-z]+|command-[a-z]+)>.*?</\1>", re.S)


SESSION = None
INBOX = []           # [{"id", "ts", "text"}]
INBOX_LOCK = threading.Lock()
STATE = {"delivered": 0, "watcher_seen": 0.0}
MAX_MESSAGE = 8000
BUILD = {"error": None}
SHELF = ROOT / "shelf.json"
SHELF_LOCK = threading.Lock()


def read_shelf():
    try:
        d = json.loads(SHELF.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        d = {}
    questions = [q for q in d.get("questions") or [] if isinstance(q, dict) and q.get("text")]
    return {"pinned": d.get("pinned") or [], "task": d.get("task") or None, "feed": d.get("feed", True) is not False,
            "questions": questions}


def change_pinned(fn):
    with SHELF_LOCK:
        d = read_shelf()
        d["pinned"] = fn(d["pinned"])
        SHELF.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding="utf-8")
        return d
WATCHED = ("components/*.jsx", "web/console.js", "web/ctxmenu.js", "browser/entry.jsx", "browser/github-mount.js")


SITES = ROOT / "sites"
HOST = re.compile(r"^[a-z0-9.-]{1,100}$")


def site_files(host):
    return SITES / f"{host}.css", SITES / f"{host}.draft.css"


def style(host=""):
    """web/console.css + the site's own sites/<host>.css and its draft, with a short hash: open pages swap their
    stylesheet when the hash changes (no reload). Also says whether a draft is waiting to be saved."""
    parts, draft = [], False
    try:
        parts.append((ROOT / "web" / "console.css").read_text(encoding="utf-8"))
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
    """Rebuild and deploy when a source file changes (polls mtimes twice a second)."""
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
        last = now
        r = subprocess.run([sys.executable, "-I", str(ROOT / "build.py"), "--deploy"], cwd=ROOT,
                           capture_output=True, text=True, encoding="utf-8", errors="replace")
        BUILD["error"] = (r.stderr or r.stdout).strip() if r.returncode else None
        print(time.strftime("%H:%M:%S"), (r.stdout or r.stderr).strip(), flush=True)


def newest_transcript():
    if SESSION:
        files = list(PROJECTS.glob(f"*/{SESSION}*.jsonl"))
        return files[0] if files else None
    files = list(PROJECTS.glob("*/*.jsonl"))
    return max(files, key=lambda p: p.stat().st_mtime) if files else None


def clip(text, n=MAX_TEXT):
    text = text.strip()
    return text if len(text) <= n else text[:n] + f"\n… (+{len(text) - n} симв.)"


def tool_summary(block):
    inp = block.get("input") or {}
    for key in ("description", "command", "file_path", "pattern", "query", "url", "skill", "prompt"):
        if isinstance(inp.get(key), str) and inp[key]:
            return f"{block.get('name')}({clip(inp[key].splitlines()[0], 160)})"
    return f"{block.get('name')}()"


def result_text(block):
    c = block.get("content")
    if isinstance(c, list):
        c = "\n".join(x.get("text", "") for x in c if isinstance(x, dict) and x.get("type") == "text")
    lines = str(c or "").strip().splitlines()
    head = "\n".join(lines[:6])
    return clip(head + (f"\n… (+{len(lines) - 6} строк)" if len(lines) > 6 else ""), 1200)


def render(path):
    items = []
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            try:
                d = json.loads(line)
            except ValueError:
                continue
            if d.get("type") not in ("user", "assistant") or d.get("isMeta"):
                continue
            content = (d.get("message") or {}).get("content")
            if isinstance(content, str):
                content = [{"type": "text", "text": content}]
            for b in content or []:
                t = b.get("type")
                if t == "text":
                    text = REMINDER.sub("", b.get("text", "")).strip()
                    if text:
                        items.append({"kind": d["type"], "text": clip(text)})
                elif t == "tool_use":
                    items.append({"kind": "tool", "text": tool_summary(b)})
                elif t == "tool_result":
                    items.append({"kind": "result", "text": result_text(b), "error": bool(b.get("is_error"))})
    for i, it in enumerate(items):
        it["i"] = i
    return items


class Handler(BaseHTTPRequestHandler):
    def send(self, code, body, ctype):
        data = body.encode("utf-8") if isinstance(body, str) else body
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def host_ok(self):
        return (self.headers.get("Host") or "").lower() in (f"127.0.0.1:{PORT}", f"localhost:{PORT}")

    def trusted(self):
        return bool(self.headers.get("X-Claude-Page-Script"))

    def send_json(self, obj, code=200):
        self.send(code, json.dumps(obj, ensure_ascii=False), "application/json; charset=utf-8")

    def do_POST(self):
        if not self.host_ok() or not self.trusted():
            return self.send(403, "forbidden", "text/plain")
        path = urlparse(self.path).path
        try:
            n = int(self.headers.get("Content-Length") or 0)
            data = json.loads(self.rfile.read(min(n, 64 * 1024)).decode("utf-8"))
            if not isinstance(data, dict):
                raise ValueError
        except ValueError:
            return self.send_json({"error": "bad json"}, 400)
        if path in ("/api/pin", "/api/unpin"):
            href = str(data.get("href") or "")
            if not re.match(r"^https?://", href) or len(href) > 2000:
                return self.send_json({"error": "bad href"}, 400)
            if path == "/api/pin":
                label = str(data.get("label") or "")[:120]
                return self.send_json(change_pinned(
                    lambda p: p if any(x.get("href") == href for x in p) else p + [{"href": href, "label": label}]))
            return self.send_json(change_pinned(lambda p: [x for x in p if x.get("href") != href]))
        if path in ("/api/site/save", "/api/site/discard"):
            host = str(data.get("host") or "")
            if not HOST.match(host):
                return self.send_json({"error": "bad host"}, 400)
            return self.send_json({"ok": site_save(host, path == "/api/site/save")})
        if path == "/api/voice/start":
            lang = data.get("language") if data.get("language") in ("ru", "uk", "en") else "ru"
            return self.send_json(voice_start(lang))
        if path == "/api/voice/stop":
            return self.send_json(voice_stop())
        if path == "/api/task":
            task = next((t for t in running_tasks() if t["id"] == data.get("id")), None)
            if not task or data.get("action") not in ("stop", "restart"):
                return self.send_json({"error": "нет такой работающей задачи"}, 400)
            what = "монитор" if task["kind"] == "monitor" else "фоновую команду"
            text = (f"⚙ [кнопка в консоли] Останови {what} {task['id']} ({task['title']})." if data["action"] == "stop" else
                    f"⚙ [кнопка в консоли] Перезапусти {what} {task['id']} ({task['title']}): TaskStop и та же команда заново.")
            return self.send_json({"id": inbox_add(text)["id"]})
        if path != "/api/send":
            return self.send(404, "not found", "text/plain")
        text = str(data.get("text") or "").strip()
        if not text or len(text) > MAX_MESSAGE:
            return self.send_json({"error": "empty or too long"}, 400)
        return self.send_json({"id": inbox_add(text)["id"]})

    def do_GET(self):
        if not self.host_ok():
            return self.send(403, "forbidden", "text/plain")
        url = urlparse(self.path)
        if url.path == "/api/inbox":
            if not self.trusted():
                return self.send(403, "forbidden", "text/plain")
            after = int((parse_qs(url.query).get("after") or ["0"])[0])
            with INBOX_LOCK:
                items = [m for m in INBOX if m["id"] > after]
                STATE["watcher_seen"] = time.time()
                if items:
                    STATE["delivered"] = max(STATE["delivered"], items[-1]["id"])
            return self.send_json({"items": items})
        if url.path == "/api/voice":
            if not self.trusted():
                return self.send(403, "forbidden", "text/plain")
            after = int((parse_qs(url.query).get("after") or ["0"])[0])
            with VOICE_LOCK:
                VOICE["seen"] = time.time()
                return self.send_json(voice_state(after))
        if url.path == "/health":
            return self.send(200, "ok", "text/plain")
        if url.path == "/":
            return self.send(200, (ROOT / "web" / "index.html").read_bytes(), "text/html; charset=utf-8")
        if url.path == "/api/style":
            h, css, draft = style((parse_qs(url.query).get("host") or [""])[0])
            return self.send_json({"hash": h, "css": css, "draft": draft})
        if url.path == "/ui.js":
            return self.send(200, (ROOT / "browser" / "dist" / "ui.js").read_bytes(), "text/javascript; charset=utf-8")
        if url.path == "/console.js":
            return self.send(200, (ROOT / "web" / "console.js").read_bytes(), "text/javascript; charset=utf-8")
        if url.path == "/api/console":
            q = parse_qs(url.query)
            after = int((q.get("after") or ["-1"])[0])
            tail = int((q.get("tail") or ["0"])[0])
            path = newest_transcript()
            items = render(path) if path else []
            body = {"session": path.stem if path else None, "next": len(items) - 1,
                    "listening": time.time() - STATE["watcher_seen"] < 6, "delivered": STATE["delivered"],
                    "build": build_id(), "build_error": BUILD["error"], "shelf": read_shelf(), "style": style((q.get("host") or [""])[0])[0], "tasks": running_tasks(),
                    # only the conversation by default (no tool calls, no tool output); ?full=1 shows everything
                    "items": [it for it in items if it["i"] > after and (q.get("full") or it["kind"] in ("user", "assistant"))
                              ][-tail if tail > 0 else 0:]}
            return self.send(200, json.dumps(body, ensure_ascii=False), "application/json; charset=utf-8")
        self.send(404, "not found", "text/plain")

    def log_message(self, *args):
        pass


def inbox_add(text):
    with INBOX_LOCK:
        msg = {"id": (INBOX[-1]["id"] if INBOX else 0) + 1, "ts": datetime.now().strftime("%H:%M:%S"), "text": text}
        INBOX.append(msg)
        with open(ROOT / "inbox.jsonl", "a", encoding="utf-8") as f:
            f.write(json.dumps(msg, ensure_ascii=False) + "\n")
    return msg


# ------------------------------------------------------------------ background tasks of the session
# Read from the transcript, incrementally: a Bash run_in_background or a Monitor whose result gave a task id is
# running until TaskStop names it, its notification says it ended, or (a monitor) its timeout has passed.
# Stop / restart buttons do not kill anything themselves: they ask Claude (inbox), so Claude Code keeps owning
# its tasks and a restarted monitor still reports to Claude.
TASKS = {"path": None, "pos": 0, "uses": {}, "tasks": {}}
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


def scan_task_line(line):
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


def running_tasks():
    path = newest_transcript()
    with TASKS_LOCK:
        if path != TASKS["path"]:
            TASKS.update(path=path, pos=0, uses={}, tasks={})
        if path:
            with open(path, "rb") as f:
                f.seek(TASKS["pos"])
                chunk = f.read()
            end = chunk.rfind(b"\n") + 1  # whole lines only; the rest waits for the next call
            for line in chunk[:end].decode("utf-8", "replace").splitlines():
                scan_task_line(line)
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
        return out


# ------------------------------------------------------------------ voice: D:/claude_voice_record/dictate.py
# The right-click menu's microphone. dictate.py runs only while a menu asks for it (it polls /api/voice): with no
# poll for VOICE_IDLE_S the microphone is switched off, so a closed or reloaded page never leaves it on. A Windows
# job object with KILL_ON_JOB_CLOSE ends dictate.py together with this server, however the server ends.
VOICE_DIR = Path("D:/claude_voice_record")
VOICE_IDLE_S = 5
VOICE = {"proc": None, "status": "", "wait": False, "next": 0, "phrases": [], "seen": 0.0}
VOICE_LOCK = threading.Lock()
PHRASE = re.compile(r"^\[\d\d:\d\d:\d\d\] (.*)$")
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
         "wait": VOICE["wait"], "next": VOICE["next"]}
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
            if line.startswith("#status:"):
                VOICE["status"] = line[len("#status:"):].strip()
            elif line in ("#wait", "#go"):
                VOICE["wait"] = line == "#wait"
            elif m:
                VOICE["next"] += 1
                VOICE["phrases"] = (VOICE["phrases"] + [{"id": VOICE["next"], "text": m.group(1)}])[-50:]
                VOICE["wait"] = False
    proc.wait()
    with VOICE_LOCK:
        if VOICE["proc"] is proc:
            VOICE.update(proc=None, wait=False, status="диктовка завершилась" + (": " + VOICE["status"] if VOICE["status"] else ""))


def voice_start(language):
    with VOICE_LOCK:
        VOICE["seen"] = time.time()
        if VOICE["proc"] is not None and VOICE["proc"].poll() is None:
            return voice_state()
        VOICE.update(status="включаю микрофон…", wait=False)
        proc = subprocess.Popen([sys.executable, "-u", "dictate.py", "--language", language], cwd=VOICE_DIR,
                                stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        try:
            kill_with_server(proc)
        except OSError:
            pass
        VOICE["proc"] = proc
        threading.Thread(target=voice_read, args=(proc,), daemon=True).start()
        return voice_state()


def voice_stop(status="микрофон выключен"):
    with VOICE_LOCK:
        proc = VOICE["proc"]
        VOICE.update(proc=None, wait=False, status=status)
        d = voice_state()
    if proc is not None and proc.poll() is None:
        proc.terminate()
    return d


def voice_watchdog():
    while True:
        time.sleep(1)
        if VOICE["proc"] is not None and time.time() - VOICE["seen"] > VOICE_IDLE_S:
            voice_stop("микрофон выключен: меню закрылось")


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
    print(f"BrowserUI-Elitra console: http://127.0.0.1:{PORT}/", flush=True)
    try:  # keep numbering after a restart, so inbox_watch.py (which remembers the last id) misses nothing
        for line in (ROOT / "inbox.jsonl").read_text(encoding="utf-8").splitlines():
            INBOX.append(json.loads(line))
        STATE["delivered"] = INBOX[-1]["id"] if INBOX else 0
    except (OSError, ValueError):
        pass
    threading.Thread(target=watch_and_build, daemon=True).start()
    threading.Thread(target=voice_watchdog, daemon=True).start()
    try:
        Server(("127.0.0.1", PORT), Handler).serve_forever()
    except KeyboardInterrupt:
        sys.exit(0)
