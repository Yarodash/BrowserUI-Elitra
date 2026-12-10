"""CLI over the Elitra HTTP API (127.0.0.1:8790) for Explorer Panels and humans. Same functions as the browser ⋮ menu
and the MCP tools (docs/PARITY.md). stdlib only.

  project list | project add "<path>" [--name N] [--dry-run] | project remove <id>
  task list [--project id] | task stop|restart <id> [--project id]                   (background tasks of a session)
  pin list | pin add "<url>" [label...] | pin remove "<url>"   (links in the ⋮ menu)
  theme [list] | theme set <name>            (console look: claude = the base one, winxp, autumn98, ... = ui/themes/<name>.css)
  tab list | tab rename <id|folder> [name...]  (the console's session tabs; no name = back to the folder name; --clipboard:
                                               «id=name» or «folder=name»)
  events on | off | status | summary          («События в консоль»: the user's actions in shared tabs pushed to the Claude
                                               sessions / the console as `#tab …` lines, global; summary = one short line)
  events on | off | status <tab>              (the same for one tab, tXXXX: the console's 🔔 button next to the tab's binding)
  term list | term new "<folder>" [--mode new|continue|resume] [--resume <claude session id>] | term kill <id> [--remove]
                                              (Claude Code sessions in the console's own terminals: termhost, 127.0.0.1:8791,
                                               no windows; a new one waits for Enter at its start question in the console)
Any text argument may be replaced by --clipboard (text taken from the Windows clipboard; for `project remove` and
`task stop|restart` the clipboard holds «<id>»). Env: ELITRA_PORT."""
import json
import os
import subprocess
import sys
import urllib.error
import urllib.parse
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
        try:  # the server's own {error} (400: bad input) says more than the code
            body = json.loads(e.read().decode("utf-8"))
            if isinstance(body, dict) and body.get("error"):
                return {**body, "ok": False}
        except (OSError, ValueError):
            pass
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


def main(argv):
    a = list(argv)
    if not a:
        print(__doc__)
        return 2
    cmd = a.pop(0)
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
    if cmd == "theme":
        sub = a.pop(0) if a else "list"
        if sub == "list":
            return out(api("GET", "/api/theme", timeout=30))
        if sub == "set":
            name = text_arg(a).split()[:1]
            name = "" if not name or name[0].lower() in ("claude", "none") else name[0]
            return out(api("POST", "/api/theme", {"theme": name}, timeout=30))
    if cmd == "tab":
        sub = a.pop(0) if a else "list"
        if sub == "list":
            return out(api("GET", "/api/tabs", timeout=30))
        if sub == "rename":
            if "--clipboard" in a:
                target, _, label = text_arg(a).partition("=")
            else:
                target, label = (a[0] if a else ""), " ".join(a[1:])
            target = target.strip().strip('"')
            return out(api("POST", "/api/tabs/rename", {"target": target, "label": label.strip()}, timeout=30) if target
                       else {"ok": False, "error": "need session id / project id / folder"})
    if cmd == "events":
        sub = a.pop(0) if a else "status"
        from_clip = "--clipboard" in a
        tab = (text_arg(a) if from_clip else (a[0] if a else "")).strip()
        if from_clip and not (tab.startswith("t") and 5 <= len(tab) <= 13 and tab.isalnum()):  # never the global switch by mistake
            return out({"ok": False, "error": f"в буфере не id вкладки (tXXXX): {tab[:40]!r}"})
        if sub in ("on", "off"):
            return out(api("POST", "/api/user_events", dict({"on": sub == "on"}, **({"tab": tab} if tab else {})), timeout=30))
        if sub == "status":
            return out(api("GET", "/api/user_events" + ("?tab=" + urllib.parse.quote(tab) if tab else ""), timeout=30))
        if sub == "summary":  # Explorer Panels value
            r = api("GET", "/api/user_events", timeout=10)
            print("события: " + ("вкл" if r["on"] else "выкл") if isinstance(r.get("on"), bool) else "события: ?")
            return 0
    if cmd == "term":  # the terminal host (termhost/autostart.py: its API client; it starts the host when it does not answer)
        sys.path.insert(0, os.path.join(ROOT, "termhost"))
        import autostart as th
        sub = a.pop(0) if a else "list"
        if sub == "list":
            code, r = th.call("GET", "/api/sessions")
            keys = ("id", "folder", "title", "state", "waitingFor", "startPrompt", "claudeSessionId", "lost")
            return out({"ok": True, "sessions": [{k: x.get(k) for k in keys} for x in r["sessions"]]} if code == 200 else
                       {"ok": False, "error": r.get("error") or f"HTTP {code}"})
        if sub == "new":
            mode, resume = opt(a, "--mode", "new"), opt(a, "--resume")
            if resume and mode == "new":
                mode = "resume"
            folder = text_arg(a).strip('"')
            return out(th.launch(folder, mode=mode, resume=resume) if folder else {"ok": False, "error": "need folder path"})
        if sub == "kill":
            remove = "--remove" in a
            if remove:
                a.remove("--remove")
            sid = text_arg(a).split()[:1]
            if not sid:
                return out({"ok": False, "error": "need session id"})
            code, r = th.call("POST", f"/api/sessions/{urllib.parse.quote(sid[0])}/{'remove' if remove else 'kill'}", {})
            return out(r if code else {"ok": False, "error": r.get("error")})
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main(sys.argv[1:]))
