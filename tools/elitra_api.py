"""CLI over the Elitra HTTP API (127.0.0.1:8790) for Explorer Panels and humans. Same functions as the browser ⋮ menu
and the MCP tools (docs/INFRA.md, «Parity table»). stdlib only.

  route "<prompt>" [--tab tXXXX] | route --clipboard
  infra list [--status new] | infra request "<task>" [--priority urgent] | infra update <id> <status> [note...]
  cron list | cron add "<text>" | cron run|remove|enable|disable <id>
  agent status|line|stop|start | agent send "<text>" | agent restart [continue|fresh]     (infra agent, INFRA.md §5)
  agents list|line | agents message <key> "<text>" | agents stop <key>   (background agents of the infra agent; key/text may be --clipboard: «<key> [text]»)
  prompt get | prompt set "<text>" | prompt history                                  (infra base prompt)
  settings get | settings set key=value ...   (model, permission_mode, autostart, review_every_min)
  project list | project add "<path>" [--name N] [--dry-run] | project remove <id>
  task list [--project id] | task stop|restart <id> [--project id]                   (background tasks of a session)
  pin list | pin add "<url>" [label...] | pin remove "<url>"   (links in the ⋮ menu)
  summary            one line for the panel: open infra requests, cron jobs
Any text argument may be replaced by --clipboard (text taken from the Windows clipboard; for `infra update`,
`project remove`, `task stop|restart` and `cron run|remove|enable|disable` the clipboard holds «<id> [status] [note]»). Env: ELITRA_PORT."""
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
    ag = api("GET", "/api/infra/agent", timeout=5)
    agt = "" if ag.get("ok") is False and "error" in ag else (" · агент " + ("работает" if ag.get("alive") else "остановлен"))
    print(f"запросов {openn} · cron {len([j for j in (jobs or []) if j.get('enabled', True)])}{agt}")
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
    if cmd == "agent":
        sub = a.pop(0) if a else "status"
        if sub == "status":
            return out(api("GET", "/api/infra/agent"))
        if sub == "line":  # one line for the panel value
            r = api("GET", "/api/infra/agent", timeout=5)
            if r.get("ok") is False and "error" in r:
                print("сервер ещё не обновлён" if "endpoint missing" in r["error"] else "нет связи")
            else:
                print(("работает · pid %s · %s" % (r.get("pid"), r.get("model") or "?")) if r.get("alive") else "остановлен")
            return 0
        if sub == "send":
            text = text_arg(a)
            return out(api("POST", "/api/infra/agent/send", {"text": text}) if text else {"ok": False, "error": "empty text"})
        if sub == "restart":
            mode = a[0] if a else "continue"
            if mode not in ("continue", "fresh"):
                return out({"ok": False, "error": "mode: continue | fresh"})
            return out(api("POST", "/api/infra/agent/restart", {"mode": mode}))
        if sub == "stop":
            return out(api("POST", "/api/infra/agent/stop", {}))
        if sub == "start":  # start = restart in continue mode (the server starts it when it is not running)
            return out(api("POST", "/api/infra/agent/restart", {"mode": "continue"}))
    if cmd == "agents":
        sub = a.pop(0) if a else "list"
        if sub in ("list", "line"):
            r = api("GET", "/api/infra/agents", timeout=5)
            if sub == "list":
                return out(r)
            if not isinstance(r.get("agents"), list):
                print("сервер ещё не обновлён" if "endpoint missing" in str(r.get("error")) or "404" in str(r.get("error")) else "нет связи")
                return 0
            act = [x for x in r["agents"] if x.get("status") in ("running", "stuck")]
            stuck = len([x for x in act if x.get("status") == "stuck"])
            print(f"агенты: {len(act)} работают" + (f", {stuck} завис" if stuck else "") if act else "агентов нет")
            return 0
        if sub in ("message", "stop"):
            words = (clipboard() if "--clipboard" in a else " ".join(a)).split(None, 1 if sub == "stop" else 1)
            if "--clipboard" in a and not words:
                words = []
            if not words or (sub == "message" and len(words) < 2):
                return out({"ok": False, "error": "need: <key>" + (" <text>" if sub == "message" else "")})
            body = {"key": words[0]}
            if sub == "message":
                body["text"] = words[1]
            return out(api("POST", "/api/infra/agents/" + sub, body))
    if cmd == "prompt":
        sub = a.pop(0) if a else "get"
        if sub == "get":
            r = api("GET", "/api/infra/prompt")
            if isinstance(r, dict) and isinstance(r.get("text"), str):
                print(r["text"])
                return 0
            return out(r)
        if sub == "set":
            text = text_arg(a)
            return out(api("POST", "/api/infra/prompt", {"text": text}) if text else {"ok": False, "error": "empty text"})
        if sub == "history":
            return out(api("GET", "/api/infra/prompt/history"))
    if cmd == "settings":
        sub = a.pop(0) if a else "get"
        if sub == "get":
            return out(api("GET", "/api/infra/settings"))
        if sub == "set":
            body = {}
            for kv in a:
                k, _, v = kv.partition("=")
                if not k or not _:
                    return out({"ok": False, "error": f"bad argument {kv!r}, need key=value"})
                lv = v.lower()
                body[k] = True if lv == "true" else False if lv == "false" else int(v) if v.lstrip("-").isdigit() else v
            return out(api("POST", "/api/infra/settings", body) if body else {"ok": False, "error": "need key=value"})
    if cmd == "project":
        sub = a.pop(0) if a else "list"
        if sub == "list":
            return out(api("GET", "/api/projects"))
        if sub == "add":
            name = opt(a, "--name")
            dry = "--dry-run" in a
            if dry:
                a.remove("--dry-run")
            path = text_arg(a).strip('"')
            body = {"path": path, **({"name": name} if name else {}), **({"dry_run": True} if dry else {})}
            return out(api("POST", "/api/projects/add", body) if path else {"ok": False, "error": "need folder path"})
        if sub == "remove":
            pid = text_arg(a).split()[:1]
            return out(api("POST", "/api/projects/remove", {"id": pid[0]}) if pid else {"ok": False, "error": "need project id"})
    if cmd == "task":
        sub = a.pop(0) if a else "list"
        proj = opt(a, "--project", "elitra")
        if sub == "list":
            r = api("GET", "/api/console?project=" + proj, timeout=30)
            return out({"ok": True, "tasks": r.get("tasks", [])} if "tasks" in r else r)
        if sub in ("stop", "restart"):
            words = text_arg(a).split()
            if not words:
                return out({"ok": False, "error": "need task id"})
            return out(api("POST", "/api/task", {"id": words[0], "action": sub, "project": proj}))
    if cmd == "pin":
        sub = a.pop(0) if a else "list"
        if sub == "list":
            r = api("GET", "/api/console?project=elitra", timeout=30)
            return out({"ok": True, "pinned": (r.get("ui") or {}).get("pinned", [])} if "ui" in r else r)
        if sub in ("add", "remove"):
            words = text_arg(a).split()
            if not words:
                return out({"ok": False, "error": "need url"})
            if sub == "add":
                return out(api("POST", "/api/pin", {"href": words[0], "label": " ".join(words[1:]), "project": "elitra"}))
            return out(api("POST", "/api/unpin", {"href": words[0], "project": "elitra"}))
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
