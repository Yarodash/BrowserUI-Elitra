"""CLI over the Elitra HTTP API (127.0.0.1:8790) for Explorer Panels and humans. Same functions as the browser ⋮ menu
and the MCP tools (docs/INFRA.md, «Parity table»). stdlib only.

  route "<prompt>" [--tab tXXXX] | route --clipboard
  infra list [--status new] | infra request "<task>" [--priority urgent] | infra update <id> <status> [note...]
  cron list | cron add "<text>" | cron run|remove|enable|disable <id>
  summary            one line for the panel: open infra requests, cron jobs
Any text argument may be replaced by --clipboard (text taken from the Windows clipboard; for `infra update` and
`cron run|remove|enable|disable` the clipboard holds «<id> [status] [note]»). Env: ELITRA_PORT."""
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request

BASE = "http://127.0.0.1:" + os.environ.get("ELITRA_PORT", "8790")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def api(method, path, body=None, timeout=90):
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method,
                                 headers={"Content-Type": "application/json", "X-Claude-Page-Script": "elitra-panel"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        return {"ok": False, "error": f"HTTP {e.code} {path} (endpoint missing: restart the server?)" if e.code == 404 else f"HTTP {e.code} {path}"}
    except (OSError, ValueError) as e:
        return {"ok": False, "error": f"Elitra server not reachable ({BASE}): {e}"}


def clipboard():
    r = subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", "Get-Clipboard -Raw"],
                       capture_output=True, text=True, encoding="utf-8", timeout=15)
    return (r.stdout or "").strip()


def out(obj):
    print(json.dumps(obj, ensure_ascii=False, indent=1))
    return 0 if not isinstance(obj, dict) or obj.get("ok", True) is not False else 1


def opt(args, name, default=None):
    if name in args:
        i = args.index(name)
        v = args[i + 1] if i + 1 < len(args) else default
        del args[i:i + 2]
        return v
    return default


def text_arg(args):
    if "--clipboard" in args:
        args.remove("--clipboard")
        return clipboard()
    return " ".join(args).strip()


def summary():
    inf = api("GET", "/api/infra/requests", timeout=5)
    cr = api("GET", "/api/cron", timeout=5)
    if inf.get("ok") is False and cr.get("ok") is False:
        print("нет связи")
        return 0
    rows = inf.get("requests") if isinstance(inf, dict) else inf
    openn = len([r for r in (rows or []) if r.get("status") in ("new", "accepted", "in_progress")])
    jobs = cr.get("jobs") if isinstance(cr, dict) else cr
    print(f"запросов {openn} · cron {len([j for j in (jobs or []) if j.get('enabled', True)])}")
    return 0


def main(argv):
    a = list(argv)
    if not a:
        print(__doc__)
        return 2
    cmd = a.pop(0)
    if cmd == "summary":
        return summary()
    if cmd == "route":
        tab = opt(a, "--tab")
        prompt = text_arg(a)
        if not prompt:
            return out({"ok": False, "error": "empty prompt"})
        return out(api("POST", "/api/route", {"prompt": prompt, **({"tab": tab} if tab else {})}))
    if cmd == "infra":
        sub = a.pop(0) if a else "list"
        if sub == "list":
            st = opt(a, "--status") or ""
            return out(api("GET", "/api/infra/requests" + (f"?status={st}" if st else "")))
        if sub == "request":
            pr = opt(a, "--priority", "normal")
            task = text_arg(a)
            return out(api("POST", "/api/infra/request", {"from_folder": os.environ.get("ELITRA_FROM_FOLDER") or os.getcwd(),
                                                           "task": task, "priority": pr}))
        if sub == "update":
            agent = opt(a, "--agent")
            words = (clipboard() if "--clipboard" in a else " ".join(a)).split()
            if "--clipboard" in a:
                words = [w for w in words if w != "--clipboard"]
            if len(words) < 2:
                return out({"ok": False, "error": "need: <id> <status> [note]"})
            body = {"id": words[0], "status": words[1], "note": " ".join(words[2:])}
            if agent:
                body["agent"] = agent
            return out(api("POST", "/api/infra/update", body))
    if cmd == "cron":
        sub = a.pop(0) if a else "list"
        if sub == "list":
            return out(api("GET", "/api/cron"))
        if sub == "add":
            return out(api("POST", "/api/cron/add", {"text": text_arg(a)}, timeout=120))
        if sub in ("run", "remove", "enable", "disable"):
            words = text_arg(a).split()
            cid = words[0] if words else ""
            if not cid:
                return out({"ok": False, "error": "need job id"})
            if sub in ("enable", "disable"):
                return out(api("POST", "/api/cron/update", {"id": cid, "enabled": sub == "enable"}))
            return out(api("POST", f"/api/cron/{sub}", {"id": cid}))
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main(sys.argv[1:]))
