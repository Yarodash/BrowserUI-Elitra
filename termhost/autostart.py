"""Makes sure the terminal session host (termhost/host.mjs, Node) runs: server.py calls ensure() when it starts and
`python bridge/elitra_bridge.py start` calls it too. Standard library only.

The host is a process of its own (hidden console, own process group, out of the caller's job object), so a restart of
server.py leaves the browser's Claude sessions alone; it is never stopped from here.

    python termhost/autostart.py        start it if it does not answer, print the result as JSON

Skips (nothing started) when ELITRA_NO_TERMHOST is set, when termhost/node_modules is missing (run `npm install` in
termhost/ once), when node is not on PATH, and for a server on another port than 8790 (tests, a second copy) unless
ELITRA_TERMHOST_PORT names the host's port. Log: data/logs/termhost.log (ELITRA_TERMHOST_LOG).

call() / launch() are the small API client server.py and the bridge use: every Claude they start (a new project, the badge's
«▸ Claude») is a session of this host, not a terminal window.
"""
import json
import os
import pathlib
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request

HERE = pathlib.Path(__file__).resolve().parent      # termhost/
ROOT = HERE.parent                                   # the Elitra folder
APP = "elitra-termhost"                              # what GET /health of the host answers in "app"


def port():
    return int(os.environ.get("ELITRA_TERMHOST_PORT") or 8791)


def health(p=None, timeout=1.5):
    """The host's /health as a dict; {} when nothing answers; {"app": other} when another program holds the port."""
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{p or port()}/health", timeout=timeout) as r:
            return json.loads(r.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as e:
        return {"app": f"http {e.code}"}
    except (OSError, ValueError):
        return {}


def off_reason():
    """Why this process must not use a host at all (None: it may): ELITRA_NO_TERMHOST, or a server on a test port without
    ELITRA_TERMHOST_PORT (it must never start a Claude in the live host on 8791)."""
    if os.environ.get("ELITRA_NO_TERMHOST"):
        return "ELITRA_NO_TERMHOST"
    if (os.environ.get("ELITRA_PORT") or "8790") != "8790" and not os.environ.get("ELITRA_TERMHOST_PORT"):
        return "a server on a test port starts no host (set ELITRA_TERMHOST_PORT to have one)"
    return None


def skip_reason():
    why = off_reason()
    if why:
        return why
    if not (HERE / "host.mjs").exists():
        return "no termhost/host.mjs"
    if not (HERE / "node_modules" / "node-pty").exists():
        return "termhost/node_modules is missing: run `npm install` in termhost/"
    if not shutil.which("node"):
        return "node is not on PATH"
    return None


def ensure(wait=5.0):
    """Starts the host unless it answers already. Returns {"running": True, pid, port} / {"started": True, pid, port,
    log} / {"skipped": reason} / {"ok": False, "error": ...}. Never raises."""
    try:
        why = skip_reason()
        if why:
            return {"skipped": why}
        p = port()
        h = health(p)
        if h.get("app") == APP:
            return {"running": True, "pid": h.get("pid"), "port": p}
        if h:
            return {"ok": False, "error": f"127.0.0.1:{p} is taken by another program ({h.get('app') or 'unknown'})"}
        log = pathlib.Path(os.environ.get("ELITRA_TERMHOST_LOG") or ROOT / "data" / "logs" / "termhost.log")
        log.parent.mkdir(parents=True, exist_ok=True)
        env = dict(os.environ, ELITRA_ROOT=str(ROOT), ELITRA_TERMHOST_PORT=str(p))
        with open(log, "a", encoding="utf-8") as logf:
            kw = {"stdin": subprocess.DEVNULL, "stdout": logf, "stderr": subprocess.STDOUT, "cwd": str(HERE), "env": env,
                  "close_fds": True}
            args = [shutil.which("node"), str(HERE / "host.mjs")]
            if os.name == "nt":
                # as elitra_bridge.start() does for server.py: a hidden console the host's children inherit (claude's own
                # consoles are pseudo consoles), its own process group, and out of the caller's job object
                base = subprocess.CREATE_NO_WINDOW | subprocess.CREATE_NEW_PROCESS_GROUP
                try:
                    proc = subprocess.Popen(args, creationflags=base | subprocess.CREATE_BREAKAWAY_FROM_JOB, **kw)
                except OSError:
                    proc = subprocess.Popen(args, creationflags=base, **kw)
            else:
                proc = subprocess.Popen(args, start_new_session=True, **kw)
        end = time.monotonic() + wait
        while time.monotonic() < end:
            time.sleep(0.15)
            h = health(p, timeout=1)
            if h.get("app") == APP:
                return {"started": True, "pid": h.get("pid"), "port": p, "log": str(log)}
            if proc.poll() is not None:
                # exit code 3: the port was taken meanwhile (another ensure() won the race); its host answers then
                h = health(p)
                if h.get("app") == APP:
                    return {"running": True, "pid": h.get("pid"), "port": p}
                return {"ok": False, "error": f"the host exited with code {proc.returncode}; see {log}"}
        return {"ok": False, "error": f"the host did not answer in {wait:g} s; see {log}"}
    except Exception as e:  # noqa: BLE001 - the server must start even if this fails
        return {"ok": False, "error": f"{type(e).__name__}: {e}"}


def call(method, path, body=None, timeout=10.0, p=None):
    """One request to the host's API -> (http code, dict); (0, {"ok": False, "error"}) when nothing answers. POSTs carry
    X-Claude-Page-Script (the host refuses a POST without it)."""
    req = urllib.request.Request(f"http://127.0.0.1:{p or port()}{path}", method=method,
                                 data=json.dumps(body).encode("utf-8") if body is not None else None,
                                 headers={"Content-Type": "application/json", "X-Claude-Page-Script": "elitra-server"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode("utf-8") or "{}")
        except ValueError:
            return e.code, {"ok": False, "error": f"HTTP {e.code}"}
    except (OSError, ValueError) as e:
        return 0, {"ok": False, "error": str(getattr(e, "reason", None) or e)}


def launch(folder, mode="new", prompt="", title="", resume=None, cols=120, rows=32):
    """A new Claude Code session in the host: a hidden terminal the Elitra console shows (no window). Starts the host
    first when it does not answer. -> {"ok": True, "session": info} | {"ok": False, "error", "can_window"}: can_window
    = a terminal window might still work (the host is unavailable or could not start claude), offered to the user as an
    explicit choice, never taken by itself."""
    body = {"folder": str(folder), "mode": mode, "prompt": prompt or "", "title": (title or "")[:80], "cols": cols, "rows": rows}
    if resume:
        body["resume"] = resume
    why = off_reason()
    if why:
        return {"ok": False, "can_window": True, "error": f"хост терминальных сессий выключен: {why}"}
    if health().get("app") != APP:
        started = ensure()
        if not (started.get("running") or started.get("started")):
            why = started.get("skipped") or started.get("error") or "не отвечает"
            return {"ok": False, "can_window": True,
                    "error": f"хост терминальных сессий (termhost, 127.0.0.1:{port()}) недоступен: {why}"}
    code, r = call("POST", "/api/sessions", body, timeout=15)
    if code == 200 and r.get("ok"):
        return {"ok": True, "session": r.get("session") or {}}
    if code == 0:
        return {"ok": False, "can_window": True, "error": f"хост терминальных сессий не ответил: {r.get('error')}"}
    return {"ok": False, "can_window": code != 400, "error": f"хост терминальных сессий: {r.get('error') or 'HTTP ' + str(code)}"}


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps(ensure(), ensure_ascii=False))
