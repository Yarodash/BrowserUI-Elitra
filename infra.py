"""Elitra infra (see docs/INFRA.md): prompt router, infra requests, cron. Imported by server.py, which calls
`init(server_module)`; the HTTP glue is `handle_post` / `handle_get`.

POST /api/route {prompt, tab?, url?, title?} -> {ok, decision, delivered_to | spawned_pid, fallback?}
POST /api/infra/request {from_origin?, from_folder, task, priority?} -> {ok, id, request, delivered}
GET  /api/infra/requests?status= -> {requests}
POST /api/infra/update {id, status, note?, agent?} -> {ok, request, echoed}
POST /api/cron/add {text} -> {ok, job}; GET /api/cron -> {jobs}; POST /api/cron/update {id, ...} -> {ok, job};
POST /api/cron/remove {id} -> {ok}; POST /api/cron/run {id} -> {ok, result, job}

Env ELITRA_FAKE_LLM=1: canned answers instead of `claude -p` (see fake_llm); ELITRA_FAKE_SPAWN=1: no terminal is
opened. Both are for tests/test_infra.py.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

from croniter import croniter

import infra_agent  # noqa: E402  (circular on purpose: only attributes used at call time)

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
INFRA_ROOT = str(ROOT)
S = None  # the server module (origins, inbox, projects), set by init()
LOCK = threading.RLock()
CNW = getattr(subprocess, "CREATE_NO_WINDOW", 0) if sys.platform == "win32" else 0
STATUSES = ("new", "accepted", "in_progress", "done", "rejected")
UPDATE_STATUSES = STATUSES[1:]
ACTIONS = ("send", "continue", "new", "infra")
CRON_LATE_S = 600
CRON_TICK_S = 20
LLM_TIMEOUT = 60
# The ONE flag that gives a Claude session the claude/channel link (mcp/elitra_link.py): messages and tab events arrive as channel events.
# It takes a list of entries, so it goes AFTER the prompt. Copies that cannot import this module (a standalone bridge, a .json panel,
# the Explorer Panels host in D:\explorer_buttons) must carry the same text; tests/test_one_channel.py checks the bridge's copy.
CHANNEL_FLAG = ["--dangerously-load-development-channels", "server:browser-elitra"]


def terminal_cmd(folder, label, claude_args):
    """Command line that opens `claude <claude_args> <CHANNEL_FLAG>` in a new terminal window in `folder` (wt, else cmd /k)."""
    if shutil.which("wt"):
        return ["wt.exe", "-w", "new", "-d", folder, "claude", *claude_args, *CHANNEL_FLAG]
    return ["cmd", "/c", "start", f"Claude: {label}", "/D", folder, "cmd", "/k", "claude", *claude_args, *CHANNEL_FLAG]

ROUTE_SCHEMA = {
    "type": "object",
    "properties": {
        "action": {"type": "string", "enum": list(ACTIONS)},
        "origin": {"type": ["string", "null"]},
        "folder": {"type": ["string", "null"]},
        "reason": {"type": "string"},
    },
    "required": ["action", "reason"],
}
CRON_SCHEMA = {
    "type": "object",
    "properties": {
        "cron": {"type": "string"},
        "title": {"type": "string"},
        "prompt": {"type": "string"},
        "target": {
            "type": "object",
            "properties": {"kind": {"type": "string", "enum": ["origin", "folder", "infra"]},
                           "origin": {"type": ["string", "null"]}, "folder": {"type": ["string", "null"]}},
            "required": ["kind"],
        },
        "summary_ru": {"type": "string"},
    },
    "required": ["cron", "title", "prompt", "target", "summary_ru"],
}


def init(server_module):
    global S
    S = server_module
    DATA.mkdir(exist_ok=True)


def now_iso():
    n = datetime.now(timezone.utc)
    return n.strftime("%Y-%m-%dT%H:%M:%S.") + f"{n.microsecond // 1000:03d}Z"


# ------------------------------------------------------------------ headless claude
def clean_env():
    """Environment for a child claude: no variables of the session that may have started the server."""
    try:
        sys.path.insert(0, str(ROOT / "bridge"))
        import elitra_bridge
        return elitra_bridge.user_environment()
    except Exception:
        skip = ("CLAUDECODE", "CLAUDE_PID", "CLAUDE_CODE", "NO_COLOR", "FORCE_COLOR", "AI_AGENT")
        return {k: v for k, v in os.environ.items() if not k.upper().startswith(skip)}


def fake_llm(kind, prompt=""):
    """ELITRA_FAKE_LLM=1 (tests): canned answers; markers in the prompt steer them: FAKE:fail, FAKE:send:<origin id>,
    FAKE:continue:<folder>, FAKE:new:<folder>."""
    m = re.search(r"FAKE:(\w+)(?::(\S+))?", prompt)
    mode, arg = (m.group(1), m.group(2)) if m else ("", None)
    if mode == "fail" or os.environ.get("ELITRA_FAKE_LLM") == "fail":
        raise RuntimeError("fake llm failure")
    if kind == "route":
        if mode == "send":
            return {"action": "send", "origin": arg, "folder": None, "reason": "fake send"}
        if mode in ("continue", "new"):
            return {"action": mode, "origin": None, "folder": arg, "reason": "fake " + mode}
        return {"action": "infra", "origin": None, "folder": None, "reason": "fake"}
    return {"cron": "0 9 * * 1-5", "title": "fake job", "prompt": "fake prompt", "summary_ru": "по будням в 9:00",
            "target": {"kind": "origin", "origin": arg, "folder": None} if mode == "send" else {"kind": "infra", "origin": None, "folder": None}}


def llm_json(kind, model, prompt, schema, timeout=LLM_TIMEOUT):
    """One headless `claude -p` call without tools; returns the structured answer (result envelope `structured_output`)."""
    if os.environ.get("ELITRA_FAKE_LLM"):
        return fake_llm(kind, prompt)
    exe = shutil.which("claude")
    if not exe:
        raise RuntimeError("claude not found")
    cmd = [exe, "-p", "--model", model, "--output-format", "json", "--json-schema", json.dumps(schema),
           "--tools", "", "--disable-slash-commands", "--no-session-persistence", "--setting-sources", ""]
    with tempfile.TemporaryDirectory(prefix="elitra-llm-") as tmp:
        r = subprocess.run(cmd, input=prompt, cwd=tmp, env=clean_env(), capture_output=True, text=True,
                           encoding="utf-8", errors="replace", timeout=timeout, creationflags=CNW)
    try:
        env = json.loads(r.stdout)
    except ValueError:
        raise RuntimeError(f"bad output (rc {r.returncode}): {(r.stdout or r.stderr)[-300:]}")
    if env.get("is_error"):
        raise RuntimeError(f"claude error: {str(env.get('result'))[:300]}")
    out = env.get("structured_output")
    if out is None and isinstance(env.get("result"), str):
        try:
            out = json.loads(env["result"])
        except ValueError:
            out = None
    if not isinstance(out, dict):
        raise RuntimeError("no structured output")
    return out


# ------------------------------------------------------------------ delivering to sessions
def infra_proj():
    return S.PROJS.get(S.DEFAULT_PROJECT)


def infra_sid():
    return S.default_session()


def is_live(sid):
    if not sid:
        return False
    if infra_agent.alive() and sid == infra_agent.session_id():  # the managed infra agent (stdin)
        return True
    if S.origin_live(sid):
        return True
    dp = infra_proj()
    return bool(dp) and sid == infra_sid() and time.time() - dp.state["watcher_seen"] < 6


def sanitize_prompt(text):
    """The prompt crosses wt / cmd command lines: no ; & | < > ^ % quotes or newlines."""
    t = re.sub(r"[;&|<>^%]", ",", str(text).replace('"', "'"))
    return " ".join(t.split())[:1500]


def spawn_claude(folder, prompt, cont, label="elitra"):
    """Open Claude Code in a new terminal in `folder` (like /api/projects/add), optionally with --continue."""
    prompt = sanitize_prompt(prompt)
    extra = ["--continue"] if cont else []
    if os.environ.get("ELITRA_FAKE_SPAWN"):
        return {"pid": 0, "cmd": ["fake", folder, *extra, prompt]}
    cmd = terminal_cmd(folder, label, [*extra, prompt])
    proc = subprocess.Popen(cmd, cwd=folder, env=clean_env())
    return {"pid": proc.pid, "cmd": cmd}


def deliver(target, text, page="", title=""):
    """target {"kind": "origin"|"folder"|"infra"|"new", origin?, folder?, continue?: bool}.
    Returns {"delivered_to": sid} or {"spawned_pid": pid}. Raises ValueError when nothing can be done."""
    kind = target.get("kind")
    if kind == "origin":
        sid = str(target.get("origin") or "")
        if S.SID.match(sid) and is_live(sid):
            p = S.resolve_proj("elitra", sid)
            if p:
                S.inbox_add(p, text, page, title)
                return {"delivered_to": sid}
        o = S.ORIGINS.get(sid) or {}
        folder = o.get("cwd")
        if folder and os.path.isdir(folder):  # not live: continue its folder
            return {"spawned_pid": spawn_claude(folder, text, True)["pid"]}
        raise ValueError("origin is not live and its folder is unknown")
    if kind == "folder":
        folder = str(target.get("folder") or "")
        if not os.path.isdir(folder):
            raise ValueError("no such folder")
        live = next((o for o in S.origins_info() if o["live"] and S.norm_path(o["cwd"]) == S.norm_path(folder)), None)
        if live and not target.get("force_spawn"):
            return deliver({"kind": "origin", "origin": live["id"]}, text, page, title)
        return {"spawned_pid": spawn_claude(folder, text, target.get("continue", True))["pid"]}
    if kind == "new":
        folder = str(target.get("folder") or "")
        if not os.path.isdir(folder):
            raise ValueError("no such folder")
        return {"spawned_pid": spawn_claude(folder, text, False)["pid"]}
    if kind == "infra":
        sid = infra_sid()
        if infra_agent.alive() and infra_proj():  # managed agent: inbox_add feeds its stdin
            S.inbox_add(infra_proj(), text, page, title)
            return {"delivered_to": sid or "infra-agent"}
        if sid and is_live(sid) and infra_proj():
            S.inbox_add(infra_proj(), text, page, title)
            return {"delivered_to": sid}
        return {"spawned_pid": spawn_claude(INFRA_ROOT, text, True)["pid"]}
    raise ValueError("bad target")


# ------------------------------------------------------------------ router
def candidates():
    origins = [{"id": o["id"], "folder": o["cwd"], "title": o["title"], "live": o["live"],
                "last_activity": o["last_activity_iso"], "default_infra": o["default"]} for o in S.origins_info()]
    folders = []
    try:
        for d in json.loads((DATA / "launchers.json").read_text(encoding="utf-8")):
            if isinstance(d, dict) and d.get("folder"):
                folders.append({"folder": d["folder"], "label": d.get("label") or ""})
    except (OSError, ValueError):
        pass
    projects = [{"name": p["name"], "folder": p["path"]} for p in S.projects_info()]
    return origins, folders, projects


def route_prompt(prompt, tab, url, title, cands):
    origins, folders, projects = cands
    return (
        "You route a user's request to the right Claude Code session. Pick exactly one action.\n"
        "- send: deliver to a LIVE session (origin = its id) that already works on this topic/project.\n"
        "- continue: no live session fits but a known folder does (folder = its path): reopen it with --continue.\n"
        "- new: start a fresh session in a known folder (folder = its path).\n"
        "- infra: the request is about Elitra itself (browser console, bridge, MCP, Explorer panels, cron, this router) "
        "or nothing fits. Never invent ids or paths: use only the ones listed below.\n"
        "Answer with the JSON object only; reason = one short line.\n\n"
        f"USER REQUEST:\n{prompt}\n\nPAGE: {url or '-'} | {title or '-'}\n\n"
        f"LIVE/KNOWN SESSIONS (origins):\n{json.dumps(origins, ensure_ascii=False)}\n\n"
        f"BOUND FOLDERS:\n{json.dumps(folders, ensure_ascii=False)}\n\nREGISTERED PROJECTS:\n{json.dumps(projects, ensure_ascii=False)}\n")


def validate_decision(d, cands):
    """Anything the model made up (unknown origin, missing folder) becomes infra."""
    origins, folders, projects = cands
    action = d.get("action") if isinstance(d, dict) else None
    reason = str((d or {}).get("reason") or "")[:300] if isinstance(d, dict) else ""
    if action not in ACTIONS:
        return {"action": "infra", "origin": None, "folder": None, "reason": "bad action; " + reason}
    origin, folder = d.get("origin"), d.get("folder")
    known = {S.norm_path(x["folder"]) for x in origins + folders + projects if x.get("folder")}
    if action == "send":
        o = next((x for x in origins if x["id"] == origin), None)
        if not o:
            return {"action": "infra", "origin": None, "folder": None, "reason": "unknown origin; " + reason}
        return {"action": "send", "origin": origin, "folder": o["folder"], "reason": reason}
    if action in ("continue", "new"):
        if not folder or not os.path.isdir(str(folder)) or S.norm_path(folder) not in known:
            return {"action": "infra", "origin": None, "folder": None, "reason": "unknown folder; " + reason}
        return {"action": action, "origin": None, "folder": str(folder), "reason": reason}
    return {"action": "infra", "origin": None, "folder": None, "reason": reason}


def route_log(row):
    try:
        with LOCK, open(DATA / "route.jsonl", "a", encoding="utf-8") as f:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
    except OSError:
        pass


def route(data):
    prompt = str(data.get("prompt") or "").strip()
    if not prompt or len(prompt) > 6000:
        return {"error": "empty or too long prompt"}, 400
    tab, url, title = (str(data.get(k) or "")[:400] for k in ("tab", "url", "title"))
    text = prompt + (f" (вкладка {tab}: {url})" if tab else "")
    page = url if url.startswith(("http://", "https://", "file://")) else ""
    cands = candidates()
    fallback = None
    try:
        decision = validate_decision(llm_json("route", "sonnet", route_prompt(prompt, tab, url, title, cands), ROUTE_SCHEMA), cands)
    except Exception as e:  # claude missing, timeout, bad JSON: the infra session takes it
        fallback = f"{type(e).__name__}: {e}"[:300]
        decision = {"action": "infra", "origin": None, "folder": None, "reason": "router failed"}
    a = decision["action"]
    target = ({"kind": "origin", "origin": decision["origin"]} if a == "send" else
              {"kind": "folder", "folder": decision["folder"], "continue": True, "force_spawn": True} if a == "continue" else
              {"kind": "new", "folder": decision["folder"]} if a == "new" else {"kind": "infra"})
    row = {"ts": now_iso(), "prompt": prompt[:500], "tab": tab, "url": url, "decision": decision}
    try:
        res = deliver(target, text, page, title[:120] if page else "")
    except (ValueError, OSError) as e:
        if a != "infra":  # the chosen target failed: infra
            decision = {"action": "infra", "origin": None, "folder": None, "reason": f"{a} failed: {e}"}
            try:
                res = deliver({"kind": "infra"}, text, page, title[:120] if page else "")
            except (ValueError, OSError) as e2:
                route_log(dict(row, error=str(e2)))
                return {"ok": False, "decision": decision, "error": str(e2)}, 500
        else:
            route_log(dict(row, error=str(e)))
            return {"ok": False, "decision": decision, "error": str(e)}, 500
    out = {"ok": True, "decision": decision, **res}
    if fallback:
        out["fallback"] = fallback
    route_log(dict(row, decision=decision, result=res, fallback=fallback))
    return out, 200


# ------------------------------------------------------------------ infra requests
def req_file():
    return DATA / "infra_requests.jsonl"


def req_load():
    rows = []
    try:
        for line in req_file().read_text(encoding="utf-8").splitlines():
            try:
                d = json.loads(line)
            except ValueError:
                continue
            if isinstance(d, dict) and "id" in d:
                rows.append(d)
    except OSError:
        pass
    return rows


def req_save(rows):
    DATA.mkdir(exist_ok=True)
    tmp = req_file().with_suffix(".tmp")
    tmp.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")
    os.replace(tmp, req_file())


def infra_request(data):
    task = str(data.get("task") or "").strip()
    folder = str(data.get("from_folder") or "").strip()[:400]
    origin = str(data.get("from_origin") or "").strip() or None
    prio = data.get("priority") or "normal"
    if not task or len(task) > 6000:
        return {"error": "empty or too long task"}, 400
    if prio not in ("normal", "urgent"):
        return {"error": "bad priority"}, 400
    if origin and not S.SID.match(origin):
        return {"error": "bad from_origin"}, 400
    with LOCK:
        rows = req_load()
        r = {"id": max([x["id"] for x in rows if isinstance(x["id"], int)] or [0]) + 1, "ts": now_iso(),
             "from_origin": origin, "from_folder": folder, "task": task, "priority": prio, "status": "new"}
        req_save(rows + [r])
    text = f"[запрос из {folder or '?'} #{r['id']}] {'(СРОЧНО) ' if prio == 'urgent' else ''}{task}"
    p = infra_proj()
    if p:
        S.inbox_add(p, text)
    return {"ok": True, "id": r["id"], "request": r, "delivered": bool(p)}, 200


def infra_update(data):
    status = data.get("status")
    if status not in UPDATE_STATUSES:
        return {"error": "bad status"}, 400
    note = str(data.get("note") or "")[:2000]
    with LOCK:
        rows = req_load()
        r = next((x for x in rows if str(x["id"]) == str(data.get("id"))), None)
        if not r:
            return {"error": "no such request"}, 404
        r.update(status=status, updated=now_iso())
        if note:
            r["note"] = note
        if data.get("agent"):
            r["agent"] = str(data["agent"])[:200]
        req_save(rows)
    echoed = False
    sid = r.get("from_origin")
    if sid and S.SID.match(sid) and is_live(sid):
        p = S.resolve_proj("elitra", sid)
        if p:
            S.inbox_add(p, f"[infra #{r['id']}] {status}: {note}".rstrip(": ").rstrip())
            echoed = True
    return {"ok": True, "request": r, "echoed": echoed}, 200


def infra_list(status):
    rows = req_load()
    if status:
        rows = [r for r in rows if r.get("status") == status]
    return {"requests": rows}, 200


# ------------------------------------------------------------------ cron
def cron_file():
    return DATA / "cron.json"


def cron_load():
    try:
        d = json.loads(cron_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return [j for j in d if isinstance(j, dict) and j.get("id")] if isinstance(d, list) else []


def cron_save(jobs):
    DATA.mkdir(exist_ok=True)
    tmp = cron_file().with_suffix(".tmp")
    tmp.write_text(json.dumps(jobs, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, cron_file())


def cron_valid(expr):
    return isinstance(expr, str) and len(expr.split()) == 5 and croniter.is_valid(expr)


def next_run(expr, after_ts):
    """Unix time of the first match of the 5-field cron `expr` (local time) strictly after `after_ts`."""
    base = datetime.fromtimestamp(after_ts).astimezone()
    return croniter(expr, base).get_next(datetime).timestamp()


def show(job):
    j = dict(job)
    for k in ("last_run", "next_run"):
        j[k + "_iso"] = datetime.fromtimestamp(j[k]).astimezone().isoformat(timespec="seconds") if j.get(k) else None
    return j


def clean_target(t):
    t = t if isinstance(t, dict) else {}
    kind = t.get("kind")
    if kind == "origin" and S.SID.match(str(t.get("origin") or "")):
        return {"kind": "origin", "origin": t["origin"]}
    if kind == "folder" and t.get("folder") and os.path.isdir(str(t["folder"])):
        return {"kind": "folder", "folder": str(t["folder"])}
    return {"kind": "infra"}


def cron_prompt(text):
    origins, folders, _ = candidates()
    return (
        "Turn the user's text into one recurring job. Answer with the JSON object only.\n"
        "cron = a standard 5-field cron expression (minute hour day-of-month month day-of-week), LOCAL time.\n"
        "title = a short title (max 40 chars), same language as the text. prompt = exactly what to send to the session "
        "each time, written as an instruction to Claude. summary_ru = the schedule in plain Russian.\n"
        "target: kind origin (origin = id of a session below) when the text names a session, kind folder "
        "(folder = a path below) when it names a project folder, otherwise kind infra. Use only ids/paths listed.\n"
        f"Now: {datetime.now().astimezone().strftime('%Y-%m-%d %H:%M %A %z')}\n"
        f"SESSIONS: {json.dumps([{'id': o['id'], 'folder': o['folder'], 'title': o['title']} for o in origins], ensure_ascii=False)}\n"
        f"FOLDERS: {json.dumps(folders, ensure_ascii=False)}\n\nTEXT: {text}\n")


def cron_add(data):
    text = str(data.get("text") or "").strip()
    if not text or len(text) > 2000:
        return {"error": "empty or too long text"}, 400
    try:
        d = llm_json("cron", "haiku", cron_prompt(text), CRON_SCHEMA)
    except Exception as e:
        return {"error": f"не удалось разобрать расписание: {e}"[:400]}, 502
    expr = str(d.get("cron") or "").strip()
    if not cron_valid(expr):
        return {"error": f"model gave a bad cron: {expr!r}"}, 502
    now = time.time()
    with LOCK:
        jobs = cron_load()
        job = {"id": max([int(j["id"]) for j in jobs if str(j["id"]).isdigit()] or [0]) + 1, "created": now_iso(),
               "source_text": text, "cron": expr, "title": str(d.get("title") or text)[:80],
               "prompt": str(d.get("prompt") or text)[:4000], "target": clean_target(d.get("target")),
               "summary_ru": str(d.get("summary_ru") or "")[:200], "enabled": True, "last_run": None,
               "next_run": next_run(expr, now), "last_result": None}
        cron_save(jobs + [job])
    return {"ok": True, "job": show(job)}, 200


def cron_update(data):
    with LOCK:
        jobs = cron_load()
        j = next((x for x in jobs if str(x["id"]) == str(data.get("id"))), None)
        if not j:
            return {"error": "no such job"}, 404
        if "cron" in data:
            if not cron_valid(data["cron"]):
                return {"error": "bad cron"}, 400
            j["cron"] = data["cron"].strip()
        if "enabled" in data:
            j["enabled"] = bool(data["enabled"])
        if "prompt" in data:
            j["prompt"] = str(data["prompt"])[:4000]
        if "title" in data:
            j["title"] = str(data["title"])[:80]
        if "target" in data:
            j["target"] = clean_target(data["target"])
        j["next_run"] = next_run(j["cron"], time.time())
        cron_save(jobs)
    return {"ok": True, "job": show(j)}, 200


def cron_remove(data):
    with LOCK:
        jobs = cron_load()
        keep = [j for j in jobs if str(j["id"]) != str(data.get("id"))]
        if len(keep) == len(jobs):
            return {"error": "no such job"}, 404
        cron_save(keep)
    return {"ok": True}, 200


def fire(job):
    """Deliver the job's prompt; returns a short result string (never raises)."""
    try:
        res = deliver(job.get("target") or {"kind": "infra"}, f"[cron «{job['title']}»] {job['prompt']}")
        return ("доставлено " + res["delivered_to"][:8]) if "delivered_to" in res else f"запущен claude (pid {res['spawned_pid']})"
    except (ValueError, OSError) as e:
        return f"ошибка: {e}"[:300]


def cron_run(data):
    with LOCK:
        jobs = cron_load()
        j = next((x for x in jobs if str(x["id"]) == str(data.get("id"))), None)
        if not j:
            return {"error": "no such job"}, 404
    result = fire(j)
    with LOCK:
        jobs = cron_load()
        j = next((x for x in jobs if str(x["id"]) == str(data.get("id"))), None)
        if j:
            j.update(last_run=time.time(), last_result=result)
            cron_save(jobs)
    return {"ok": True, "result": result, "job": show(j) if j else None}, 200


def cron_tick(now=None):
    """One scheduler pass. A job whose next_run has passed runs once if it is < 10 min late (the server was down at
    that minute), else it is skipped; either way next_run moves to the first match after `now`."""
    now = time.time() if now is None else now
    due = []
    with LOCK:
        jobs = cron_load()
        changed = False
        for j in jobs:
            if not cron_valid(j.get("cron")):
                continue
            if not j.get("next_run"):
                j["next_run"], changed = next_run(j["cron"], now), True
            if j.get("enabled", True) and j["next_run"] <= now:
                if now - j["next_run"] < CRON_LATE_S:
                    due.append(j["id"])
                j["next_run"], changed = next_run(j["cron"], now), True
        if changed:
            cron_save(jobs)
    for jid in due:
        with LOCK:
            j = next((x for x in cron_load() if x["id"] == jid), None)
        if not j:
            continue
        result = fire(j)
        with LOCK:
            jobs = cron_load()
            j = next((x for x in jobs if x["id"] == jid), None)
            if j:
                j.update(last_run=now, last_result=result)
                cron_save(jobs)
    return due


def cron_loop():
    while True:
        try:
            cron_tick()
        except Exception as e:  # the scheduler must survive anything
            print("cron:", e, flush=True)
        time.sleep(CRON_TICK_S)


def start_cron():
    threading.Thread(target=cron_loop, daemon=True, name="cron").start()


# ------------------------------------------------------------------ HTTP glue
POST_ROUTES = {"/api/route": route, "/api/infra/request": infra_request, "/api/infra/update": infra_update,
               "/api/cron/add": cron_add, "/api/cron/update": cron_update, "/api/cron/remove": cron_remove,
               "/api/cron/run": cron_run}


def handle_post(path, data):
    """-> (body, code), or None if the path is not an infra one."""
    fn = POST_ROUTES.get(path)
    return fn(data) if fn else None


def handle_get(path, query):
    if path == "/api/infra/requests":
        return infra_list((query.get("status") or [""])[0])
    if path == "/api/cron":
        return {"jobs": [show(j) for j in cron_load()]}, 200
    return None
