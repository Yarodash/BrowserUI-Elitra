"""Makes sure the terminal session host (termhost/host.mjs, Node) runs: server.py calls ensure() when it starts and
`python bridge/elitra_bridge.py start` calls it too. Standard library only.

The host is a process of its own (hidden console, own process group, out of the caller's job object), so a restart of
server.py leaves the browser's Claude sessions alone; it is never stopped from here.

    python termhost/autostart.py        start it if it does not answer, print the result as JSON

Skips (nothing started) when ELITRA_NO_TERMHOST is set, when termhost/node_modules is missing (run `npm install` in
termhost/ once), when node is not on PATH, and for a server on another port than 8790 (tests, a second copy) unless
ELITRA_TERMHOST_PORT names the host's port. Log: data/logs/termhost.log (ELITRA_TERMHOST_LOG).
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


def skip_reason():
    if os.environ.get("ELITRA_NO_TERMHOST"):
        return "ELITRA_NO_TERMHOST"
    if (os.environ.get("ELITRA_PORT") or "8790") != "8790" and not os.environ.get("ELITRA_TERMHOST_PORT"):
        return "a server on a test port starts no host (set ELITRA_TERMHOST_PORT to have one)"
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


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps(ensure(), ensure_ascii=False))
