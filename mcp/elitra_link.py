"""Link between the Browser Elitra MCP server and the Elitra browser console (server.py, 127.0.0.1:8790; same project).

Best effort and silent: everything here is stdlib only, runs in daemon threads and gives up quietly while the console
server is down, so the MCP tools never depend on the console being up. What it does:
* registers this Claude Code session with Elitra (hello), heartbeats every ~10 s, unregisters on exit (bye);
* long-polls /api/origins/next and hands each message typed in the browser to `push(item)` (browser_elitra_mcp turns it into a
  notifications/claude/channel event);
* connect_browser / disconnect_browser / status helpers (flag `chat` on the origin).
Session id: CLAUDE_CODE_SESSION_ID, corrected by ~/.claude/sessions/<claude pid>.json (follows /clear and --continue).
Env: ELITRA_PORT (8790), ELITRA_SESSION_ID (override, tests)."""
import json
import os
import subprocess
import sys
import threading
import urllib.parse
import urllib.request
from pathlib import Path

PORT = os.environ.get("ELITRA_PORT", "8790")
BASE = f"http://127.0.0.1:{PORT}"
HEADERS = {"X-Claude-Page-Script": "elitra-mcp", "Content-Type": "application/json"}
HEARTBEAT = 10
WAIT = 25
SESSIONS = Path.home() / ".claude" / "sessions"

STOP = threading.Event()
READY = threading.Event()  # set once the MCP client finished initialization (channel pushes are safe)
STATE = {"session": None, "claude_pid": None, "registered_as": None, "server_up": None, "push": None, "started": False}


def log(*a):
    print("[elitra-link]", *a, file=sys.stderr, flush=True)


def http(method, path, body=None, timeout=10):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, headers=HEADERS, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def parent_chain():
    """Pids of our ancestors, nearest first (Windows toolhelp snapshot; elsewhere only the direct parent)."""
    if sys.platform != "win32":
        return [os.getppid()]
    import ctypes
    from ctypes import wintypes

    class PE(ctypes.Structure):
        _fields_ = [("dwSize", wintypes.DWORD), ("cntUsage", wintypes.DWORD), ("th32ProcessID", wintypes.DWORD),
                    ("th32DefaultHeapID", ctypes.c_size_t), ("th32ModuleID", wintypes.DWORD),
                    ("cntThreads", wintypes.DWORD), ("th32ParentProcessID", wintypes.DWORD),
                    ("pcPriClassBase", ctypes.c_long), ("dwFlags", wintypes.DWORD), ("szExeFile", ctypes.c_wchar * 260)]
    k = ctypes.windll.kernel32
    k.CreateToolhelp32Snapshot.restype = wintypes.HANDLE
    snap = k.CreateToolhelp32Snapshot(2, 0)
    parents = {}
    try:
        e = PE()
        e.dwSize = ctypes.sizeof(PE)
        ok = k.Process32FirstW(snap, ctypes.byref(e))
        while ok:
            parents[e.th32ProcessID] = e.th32ParentProcessID
            ok = k.Process32NextW(snap, ctypes.byref(e))
    finally:
        k.CloseHandle(snap)
    chain, pid = [], os.getpid()
    while pid in parents and parents[pid] not in chain and len(chain) < 12:
        pid = parents[pid]
        chain.append(pid)
    return chain


def identity():
    """-> (session id, claude pid, info from sessions/<pid>.json)."""
    if os.environ.get("ELITRA_SESSION_ID"):
        return os.environ["ELITRA_SESSION_ID"], os.getppid(), {"cwd": os.getcwd()}
    pid, info = os.getppid(), {}
    try:
        for p in parent_chain():
            f = SESSIONS / f"{p}.json"
            if f.is_file():
                pid, info = p, json.loads(f.read_text(encoding="utf-8"))
                break
    except Exception:
        pass
    return info.get("sessionId") or os.environ.get("CLAUDE_CODE_SESSION_ID") or "", pid, info


def hello():
    sid, pid, info = identity()
    if not sid:
        raise ValueError("no session id")
    old = STATE["registered_as"]
    if old and old != sid:
        try:
            http("POST", "/api/origins/bye", {"session_id": old}, 5)
        except (OSError, ValueError):
            pass
    http("POST", "/api/origins/hello", {
        "session_id": sid, "cwd": info.get("cwd") or os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd(),
        "pid": os.getpid(), "claude_pid": pid, "version": info.get("version") or "", "channel": True,
        "name": info.get("name") or ""}, 5)
    STATE.update(session=sid, claude_pid=pid, registered_as=sid)
    STATE["server_up"] = True


def heartbeat_loop():
    while not STOP.is_set():
        try:
            hello()
        except (OSError, ValueError):
            STATE["server_up"] = False
            STATE["registered_as"] = None
        STOP.wait(HEARTBEAT)


def poll_loop():
    while not STOP.is_set():
        sid = STATE["session"]
        if not sid or not READY.is_set() or not STATE["server_up"]:
            STOP.wait(1)
            continue
        try:
            r = http("GET", f"/api/origins/next?session={urllib.parse.quote(sid)}&wait={WAIT}", timeout=WAIT + 10)
            for item in r.get("items", []):
                STATE["push"](item)
        except (OSError, ValueError):
            STOP.wait(2)


def start(push):
    """Start the daemon threads (once). push(item) is called from a thread with {id, text, ts}."""
    if STATE["started"]:
        return
    STATE.update(started=True, push=push)
    threading.Thread(target=heartbeat_loop, daemon=True).start()
    threading.Thread(target=poll_loop, daemon=True).start()


def shutdown():
    STOP.set()
    if STATE["registered_as"]:
        try:
            http("POST", "/api/origins/bye", {"session_id": STATE["registered_as"]}, 3)
        except (OSError, ValueError):
            pass


def channel_active():
    """True if the claude process was started with --dangerously-load-development-channels for this server."""
    pid = STATE["claude_pid"]
    if not pid or sys.platform != "win32":
        return False
    try:
        r = subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
                            f"(Get-CimInstance Win32_Process -Filter 'ProcessId={int(pid)}').CommandLine"],
                           capture_output=True, text=True, timeout=10, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        cmd = r.stdout
        return "--dangerously-load-development-channels" in cmd and "server:browser-elitra" in cmd
    except (OSError, subprocess.SubprocessError):
        return False


def status():
    return {"console": BASE, "reachable": STATE["server_up"], "session_id": STATE["session"], "claude_pid": STATE["claude_pid"]}


def set_chat(on):
    """Text for Claude after connect_browser (on=True) / disconnect_browser."""
    try:
        hello()
        http("POST", "/api/origins/chat", {"session_id": STATE["session"], "on": on}, 5)
    except (OSError, ValueError) as e:
        return f"The Elitra console server is not reachable ({BASE}): {e}. Tell the user; try again later."
    if not on:
        return "Disconnected: this session is no longer offered in the browser console."
    sid = STATE["session"]
    rules = ("Console rules: the user now reads ONLY the browser console, so everything you write as plain text appears "
             "there. Reply to each message as one short plain post (1-4 lines) in Russian. Images arrive as "
             "'[фото: path]' lines: read them with Read. Buttons or UI you propose need readable text labels. "
             "Do not post just to acknowledge: `#tab` lines (clicks, page loads, typing in shared tabs) and other "
             "background events are not messages, so end the turn with no text at all (no «Жду», «Слежу») unless "
             "the event shows a real problem you must act on. While a task the user gave you runs on its own, post "
             "no progress notes: write only the result, a question that blocks you, or an error.")
    if channel_active():
        return ("Done: this session is connected to the browser console. Messages typed there arrive as "
                "<channel source=\"browser-elitra\"> events. " + rules + " Tell the user (one short line) that the connection works.")
    return ("Connected to the browser console, but this session was started without the channel flag, so messages are "
            "not pushed. Run this under the Monitor tool now (persistent, maximum timeout; when it expires, start it again):\n"
            f"python -u -I D:/BrowserUI-Elitra/inbox_watch.py --origin {sid}\n"
            "Each output line `[HH:MM:SS] text` is a message from the user in the browser: answer it as their message. "
            "A `#status:` line is service text. " + rules + " Tell the user (one short line) that the connection works.")
