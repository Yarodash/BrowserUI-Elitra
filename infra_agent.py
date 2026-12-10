"""Managed infra agent (docs/INFRA.md section 5): a `claude -p --input-format stream-json` process owned by the server.
Imported by server.py, which calls `init(server_module)` and `start_background()`; the HTTP glue is
`handle_post` / `handle_get` (the admin page web/admin.html talks to it).

GET  /api/infra/agent -> status {pid, alive, started, mode, model, permission_mode, session_id, last_output_ts, busy, ...}
POST /api/infra/agent/send {text} -> {ok}            POST /api/infra/agent/start {mode?} -> {ok, ...}
GET  /api/infra/agent/transcript?since=N&tail=K -> {items: [{n, ts, role, text}], next, status}
POST /api/infra/agent/restart {mode: continue|fresh} -> {ok, restarting} (the kill happens ~2 s after the reply)
POST /api/infra/agent/stop -> {ok}
GET/POST /api/infra/prompt {text} · GET /api/infra/prompt/history[?file=] · POST /api/infra/prompt/revert {file}
GET /api/infra/agents · POST /api/infra/agents/message|stop {key[, text]} -> infra_agents.py (background agents list / relay to the agent)
GET/POST /api/infra/settings {model, permission_mode, autostart, review_every_min}

Env ELITRA_FAKE_CLAUDE=<script.py> runs that script (with the real claude arguments) instead of claude (tests).
ELITRA_INFRA_IDLE_S / ELITRA_INFRA_TICK_S shorten the idle threshold / the timer period (tests).
"""
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
from datetime import datetime
from pathlib import Path

import infra

ROOT = Path(__file__).resolve().parent
S = None  # the server module
LOCK = threading.RLock()       # process state
SEND_LOCK = threading.Lock()   # stdin writes
TLOCK = threading.Lock()       # transcript
CNW = getattr(subprocess, "CREATE_NO_WINDOW", 0) if sys.platform == "win32" else 0
PERMISSION_MODES = ("acceptEdits", "auto", "bypassPermissions", "manual", "dontAsk", "plan")
DEFAULTS = {"model": "opus", "permission_mode": "auto", "autostart": True, "review_every_min": 30}
MODEL_RE = re.compile(r"^[A-Za-z0-9._\[\]-]{1,60}$")
HIST_RE = re.compile(r"^[0-9]{8}-[0-9]{6}-[0-9]{3}\.md$")
TICK_TEXT = "[тик] плановая проверка: git log чужих коммитов, cron, здоровье"
RESTART_DELAY_S = 2.0
MAX_PROMPT = 50000
MAX_KEEP = 2000
ADMIN_PREFIXES = ("/api/infra/agent", "/api/infra/prompt", "/api/infra/settings")

A = {"proc": None, "pid": None, "started": None, "mode": None, "session_id": None, "last_output_ts": None,
     "busy": False, "wanted": False, "exited": None, "restarts": 0, "gen": 0, "last_tick": 0.0, "crashes": 0,
     "exit_code": None, "model": None, "permission_mode": None}
TR = {"items": [], "n": 0, "loaded": False}


def init(server_module):
    global S
    S = server_module


def idle_s():
    return float(os.environ.get("ELITRA_INFRA_IDLE_S", "120"))


def tick_s():
    return float(os.environ.get("ELITRA_INFRA_TICK_S", "30"))


def d_infra():
    p = infra.DATA / "infra"
    p.mkdir(parents=True, exist_ok=True)
    return p


def prompt_file():
    return ROOT / "infra" / "BASE_PROMPT.md"


# ------------------------------------------------------------------ settings / state files
def settings():
    s = dict(DEFAULTS)
    try:
        d = json.loads((d_infra() / "settings.json").read_text(encoding="utf-8"))
        if isinstance(d, dict):
            s.update({k: d[k] for k in DEFAULTS if k in d})
    except (OSError, ValueError):
        pass
    return s


def settings_set(data):
    new = settings()
    if "model" in data:
        m = str(data["model"]).strip()
        if not MODEL_RE.match(m):
            return {"error": "bad model"}, 400
        new["model"] = m
    if "permission_mode" in data:
        if data["permission_mode"] not in PERMISSION_MODES:
            return {"error": f"permission_mode: one of {', '.join(PERMISSION_MODES)}"}, 400
        new["permission_mode"] = data["permission_mode"]
    if "autostart" in data:
        if not isinstance(data["autostart"], bool):
            return {"error": "autostart must be true or false"}, 400
        new["autostart"] = data["autostart"]
    if "review_every_min" in data:
        v = data["review_every_min"]
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not (0 <= v <= 1440):
            return {"error": "review_every_min: number 0..1440 (0 = off)"}, 400
        new["review_every_min"] = v
    (d_infra() / "settings.json").write_text(json.dumps(new, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"ok": True, "settings": new, "note": "model / mode apply at the next (re)start"}, 200


def state_load():
    try:
        d = json.loads((d_infra() / "state.json").read_text(encoding="utf-8"))
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def state_save(**kw):
    d = state_load()
    d.update(kw)
    try:
        (d_infra() / "state.json").write_text(json.dumps(d), encoding="utf-8")
    except OSError:
        pass


# ------------------------------------------------------------------ transcript
def tr_load():
    with TLOCK:
        if TR["loaded"]:
            return
        TR["loaded"] = True
        try:
            lines = (d_infra() / "transcript.jsonl").read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            return
        for line in lines[-MAX_KEEP:]:
            try:
                TR["items"].append(json.loads(line))
            except ValueError:
                pass
        TR["n"] = TR["items"][-1]["n"] if TR["items"] else 0


def tr_add(role, text):
    tr_load()
    text = str(text)
    if len(text) > 6000:
        text = text[:6000] + "…"
    with TLOCK:
        TR["n"] += 1
        item = {"n": TR["n"], "ts": round(time.time(), 3), "role": role, "text": text}
        TR["items"].append(item)
        del TR["items"][:-MAX_KEEP]
        try:
            with open(d_infra() / "transcript.jsonl", "a", encoding="utf-8") as f:
                f.write(json.dumps(item, ensure_ascii=False) + "\n")
        except OSError:
            pass
    return item


def tr_get(since, tail):
    tr_load()
    with TLOCK:
        items = list(TR["items"])
        nxt = TR["n"]
    if since is not None:
        items = [i for i in items if i["n"] > since] if isinstance(since, int) else [i for i in items if i["ts"] > since]
    elif tail:
        items = items[-tail:]
    return items, nxt


def flat(content):
    if isinstance(content, str):
        return content
    return " ".join(b.get("text", "") if isinstance(b, dict) and b.get("type") == "text" else
                    flat(b.get("content")) if isinstance(b, dict) and b.get("type") == "tool_result" else "" for b in content or [])


def _strings(o, depth=0):
    if isinstance(o, str):
        yield o
    elif depth < 6 and isinstance(o, dict):
        for v in o.values():
            yield from _strings(v, depth + 1)
    elif depth < 6 and isinstance(o, list):
        for v in o:
            yield from _strings(v, depth + 1)


def agent_events(d):
    """task-notification / hand-back (<agent-message from="agentId">) texts anywhere in a stream-json object -> [("agent_event", json)].
    Claude Code delivers them as user text, attachment(queued_command), queue-operation ... depending on the version."""
    out = []
    for c in _strings(d):
        if "<task-notification>" in c:
            def tag(n, c=c):
                m = re.search(rf"<{n}>(.*?)</{n}>", c, re.S)
                return m.group(1).strip() if m else None
            out.append(("agent_event", json.dumps({"task_id": tag("task-id"), "status": tag("status"), "summary": (tag("summary") or "")[:600],
                                                   "raw": c[:3000]}, ensure_ascii=False)))
        elif "<agent-message" in c and "[Subagent hand-back]" in c:
            m = re.search(r'<agent-message\s+from="([^"]+)"', c)
            if m:
                out.append(("agent_event", json.dumps({"task_id": m.group(1), "status": "completed", "summary": "hand-back", "raw": c[:1500]},
                                                      ensure_ascii=False)))
    return out


def log_unknown(d):
    """Optional raw log of stream-json objects normalize does not know (data/infra/stream-unknown.jsonl, capped at 1 MB)."""
    try:
        f = d_infra() / "stream-unknown.jsonl"
        if f.exists() and f.stat().st_size > 1_000_000:
            return
        with open(f, "a", encoding="utf-8") as h:
            h.write(json.dumps({"ts": round(time.time(), 3), "d": d}, ensure_ascii=False)[:8000] + "\n")
    except (OSError, TypeError, ValueError):
        pass


def normalize(d):
    """One stream-json object -> [(role, text)]."""
    t = d.get("type")
    if t == "system":
        if d.get("subtype") == "init":
            return [("system", f"init: сессия {d.get('session_id')}, модель {d.get('model') or '?'}")]
        ev = agent_events(d)
        if not ev:
            log_unknown(d)
        return ev
    if t == "assistant":
        out = []
        for b in (d.get("message") or {}).get("content") or []:
            if not isinstance(b, dict):
                continue
            if b.get("type") == "text" and (b.get("text") or "").strip():
                out.append(("assistant", b["text"]))
            elif b.get("type") == "tool_use":
                inp = b.get("input") if isinstance(b.get("input"), dict) else {}
                out.append(("tool", f"{b.get('name')} {json.dumps(b.get('input'), ensure_ascii=False)[:500]}"))
                if b.get("name") == "SendMessage" and isinstance(inp.get("to"), str):  # resumes a background agent (infra_agents.py)
                    out.append(("agent_resume", json.dumps({"to": inp["to"]}, ensure_ascii=False)))
                if b.get("name") == "Agent":  # structured launch record for infra_agents.py
                    m = re.search(r"agents[\\/]+([A-Za-z0-9_.-]+?)\.json", str(inp.get("prompt") or ""))
                    out.append(("agent_start", json.dumps({"id": b.get("id"), "description": inp.get("description"), "model": inp.get("model"),
                                                           "key": m.group(1) if m else None}, ensure_ascii=False)))
        return out
    if t == "user":
        c = (d.get("message") or {}).get("content")
        ev = agent_events(c)
        if ev:
            return ev
        if isinstance(c, list):
            out = []
            for b in c:
                if not isinstance(b, dict) or b.get("type") != "tool_result":
                    continue
                txt = flat(b.get("content")) or ""
                out.append(("tool", "→ " + txt[:800]))
                m = re.search(r"Async agent launched.*?agentId:\s*([A-Za-z0-9]+)", txt, re.S)
                if m:  # tool_use id -> agentId, for infra_agents.py
                    out.append(("agent_launch", json.dumps({"id": b.get("tool_use_id"), "agent_id": m.group(1)})))
            return out + agent_events([b for b in c if isinstance(b, dict) and b.get("type") != "tool_result"])
        return []
    if t == "result":
        txt = d.get("result") if isinstance(d.get("result"), str) else ""
        return [("result", (("ОШИБКА: " if d.get("is_error") else "") + txt).strip() or str(d.get("subtype") or "result"))]
    ev = agent_events(d)
    if not ev and t not in ("stream_event", "rate_limit_event"):
        log_unknown(d)
    return ev


# ------------------------------------------------------------------ process
def alive():
    p = A["proc"]
    return p is not None and p.poll() is None


def session_id():
    return A["session_id"] if alive() else None


def status():
    s = settings()
    al = alive()
    now = time.time()
    lo = A["last_output_ts"]
    return {"pid": A["pid"] if al else None, "alive": al, "started": A["started"], "mode": A["mode"],
            "model": A["model"] if al else s["model"], "permission_mode": A["permission_mode"] if al else s["permission_mode"],
            "configured_model": s["model"], "configured_permission_mode": s["permission_mode"],
            "session_id": A["session_id"] or state_load().get("session_id"), "last_output_ts": lo,
            "idle_s": round(now - lo, 1) if lo and al else None, "busy": bool(A["busy"] and al), "wanted": A["wanted"],
            "restarts": A["restarts"], "exit_code": A["exit_code"], "title": "Инфра-агент", "cwd": str(ROOT)}


def build_cmd(mode):
    s = settings()
    fake = os.environ.get("ELITRA_FAKE_CLAUDE")
    exe = [sys.executable, "-u", fake] if fake else [shutil.which("claude") or "claude"]
    args = ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
            "--permission-mode", s["permission_mode"], "--model", s["model"]]
    if prompt_file().is_file():
        args += ["--append-system-prompt-file", str(prompt_file())]
    args += ["-n", "Elitra infra"]
    if mode == "continue":
        sid = A["session_id"] or state_load().get("session_id")
        # a stored session id is safer than --continue (which takes the newest conversation of the folder, maybe a human's)
        args += ["--resume", sid] if sid else ["--continue"]
    return exe + args, s


def start(mode="continue"):
    if mode not in ("continue", "fresh"):
        return {"error": "mode: continue | fresh"}, 400
    with LOCK:
        if alive():
            return {"ok": True, "already": True, "status": status()}, 200
        if mode == "fresh":
            A["session_id"] = None
            state_save(session_id=None)
        cmd, s = build_cmd(mode)
        tr_load()
        try:
            err = open(d_infra() / "agent.stderr.log", "ab")
            proc = subprocess.Popen(cmd, cwd=str(ROOT), env=infra.clean_env(), stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                    stderr=err, creationflags=CNW)
        except OSError as e:
            tr_add("system", f"не удалось запустить агента: {e}")
            return {"error": f"cannot start: {e}"}, 500
        try:
            S.kill_with_server(proc)  # dies with the server (Windows job object)
        except Exception:
            pass
        A.update(proc=proc, pid=proc.pid, started=time.time(), mode=mode, last_output_ts=time.time(), busy=False, wanted=True,
                 gen=A["gen"] + 1, last_tick=time.time(), exit_code=None, model=s["model"], permission_mode=s["permission_mode"])
        tr_add("system", f"запущен pid {proc.pid}, режим {mode}, модель {s['model']}, permission {s['permission_mode']}")
        threading.Thread(target=reader, args=(proc, A["gen"]), daemon=True, name="infra-agent-reader").start()
        return {"ok": True, "status": status()}, 200


def reader(proc, gen):
    try:
        for raw in proc.stdout:
            line = raw.decode("utf-8", "replace").strip()
            if not line:
                continue
            try:
                d = json.loads(line)
            except ValueError:
                tr_add("system", line[:500])
                continue
            if not isinstance(d, dict):
                continue
            if A["gen"] == gen:
                A["last_output_ts"] = time.time()
                sid = d.get("session_id")
                if isinstance(sid, str) and sid and sid != A["session_id"]:
                    A["session_id"] = sid
                    state_save(session_id=sid)
                if d.get("type") == "result":
                    A["busy"] = False
            for role, text in normalize(d):
                tr_add(role, text)
    except (OSError, ValueError):
        pass
    code = proc.wait()
    with LOCK:
        if A["gen"] == gen:
            A["exited"] = time.time()
            A["exit_code"] = code
            A["busy"] = False
            tr_add("system", f"процесс агента завершился (код {code})")


def send(text):
    """Write one user turn to the agent's stdin. False when the agent is not running."""
    text = str(text)
    with SEND_LOCK:
        p = A["proc"]
        if p is None or p.poll() is not None or p.stdin is None:
            return False
        line = json.dumps({"type": "user", "message": {"role": "user", "content": text}}, ensure_ascii=False)
        try:
            p.stdin.write((line + "\n").encode("utf-8"))
            p.stdin.flush()
        except (OSError, ValueError):
            return False
        A["busy"] = True
    tr_add("user", text)
    return True


def kill_pid(pid, proc):
    """Terminate exactly this PID and its children (never by name)."""
    if sys.platform == "win32":
        try:
            subprocess.run(["taskkill", "/PID", str(int(pid)), "/T", "/F"], capture_output=True, timeout=20, creationflags=CNW)
        except (OSError, subprocess.SubprocessError):
            pass
    else:
        try:
            proc.kill()
        except OSError:
            pass
    try:
        proc.wait(10)
    except subprocess.TimeoutExpired:
        pass


def stop(manual=True):
    with LOCK:
        proc, pid = A["proc"], A["pid"]
        if manual:
            A["wanted"] = False
        if proc is None or proc.poll() is not None:
            return False
        kill_pid(pid, proc)
        tr_add("system", f"остановлен pid {pid}")
        return True


def restart(mode):
    if mode not in ("continue", "fresh"):
        return {"error": "mode: continue | fresh"}, 400

    def later():
        time.sleep(RESTART_DELAY_S)
        stop(manual=False)
        A["restarts"] += 1
        r = start(mode)
        if r[1] != 200:
            tr_add("system", f"перезапуск не удался: {r[0].get('error')}")
    threading.Thread(target=later, daemon=True, name="infra-agent-restart").start()
    return {"ok": True, "restarting": True, "mode": mode, "delay_s": RESTART_DELAY_S}, 200


# ------------------------------------------------------------------ background: autostart, timer, crash watchdog
def loop_once(now=None):
    now = now or time.time()
    s = settings()
    if alive():
        A["crashes"] = A["crashes"] if now - (A["started"] or now) < 300 else 0
        every = float(s["review_every_min"]) * 60
        if every > 0 and now - A["last_tick"] >= every and now - (A["last_output_ts"] or 0) >= idle_s() and not A["busy"]:
            A["last_tick"] = now
            send(TICK_TEXT)
    elif A["wanted"] and A["exited"] and now - A["exited"] >= 30 and A["crashes"] < 5:  # crashed: restart with history
        A["crashes"] += 1
        A["exited"] = None
        start("continue")


def loop():
    while True:
        time.sleep(tick_s())
        try:
            loop_once()
        except Exception as e:
            print("infra agent loop:", e, flush=True)


def start_background():
    d_infra()
    if settings()["autostart"] and not os.environ.get("ELITRA_NO_INFRA_AGENT"):
        start("continue")
    threading.Thread(target=loop, daemon=True, name="infra-agent-loop").start()


# ------------------------------------------------------------------ prompt
def prompt_get():
    try:
        return prompt_file().read_text(encoding="utf-8")
    except OSError:
        return ""


def prompt_set(text):
    if not isinstance(text, str) or not text.strip() or len(text) > MAX_PROMPT:
        return {"error": "text: non-empty string up to 50000 chars"}, 400
    text = text.replace("\r\n", "\n")
    with LOCK:
        old = prompt_get()
        if old == text:
            return {"ok": True, "changed": False}, 200
        hist = d_infra() / "prompt_history"
        hist.mkdir(exist_ok=True)
        n = datetime.now()
        name = f"{n:%Y%m%d-%H%M%S}-{n.microsecond // 1000:03d}.md"
        if old:
            (hist / name).write_text(old, encoding="utf-8")
        prompt_file().parent.mkdir(exist_ok=True)
        prompt_file().write_text(text, encoding="utf-8")
    return {"ok": True, "changed": True, "history": name if old else None, "note": "applies at the next (re)start of the agent"}, 200


def history():
    d = d_infra() / "prompt_history"
    out = []
    for f in sorted(d.glob("*.md"), reverse=True) if d.is_dir() else []:
        if HIST_RE.match(f.name):
            t = f.read_text(encoding="utf-8", errors="replace")
            out.append({"file": f.name, "ts": f.stat().st_mtime, "size": len(t), "preview": " ".join(t.split())[:120]})
    return out[:200]


def history_text(name):
    if not HIST_RE.match(name or ""):
        return None
    f = d_infra() / "prompt_history" / name
    return f.read_text(encoding="utf-8", errors="replace") if f.is_file() else None


# ------------------------------------------------------------------ HTTP glue
def protected(path):
    return path.startswith(ADMIN_PREFIXES)


def handle_post(path, data):
    if path.startswith("/api/infra/agents/"):
        import infra_agents
        return infra_agents.handle_post(path, data)
    if path == "/api/infra/agent/send":
        text = str(data.get("text") or "").strip()
        if not text or len(text) > 8000:
            return {"error": "empty or too long text"}, 400
        if not send(text):
            return {"error": "агент не запущен"}, 409
        return {"ok": True}, 200
    if path == "/api/infra/agent/start":
        return start(str(data.get("mode") or "continue"))
    if path == "/api/infra/agent/restart":
        return restart(str(data.get("mode") or "continue"))
    if path == "/api/infra/agent/stop":
        return {"ok": True, "stopped": stop()}, 200
    if path == "/api/infra/prompt":
        return prompt_set(data.get("text"))
    if path == "/api/infra/prompt/revert":
        t = history_text(str(data.get("file") or ""))
        if t is None:
            return {"error": "нет такой версии"}, 404
        return prompt_set(t)
    if path == "/api/infra/settings":
        return settings_set(data)
    return None


def handle_get(path, query):
    q = lambda k: (query.get(k) or [""])[0]  # noqa: E731
    if path == "/api/infra/agents":
        import infra_agents
        return infra_agents.handle_get(path, query)
    if path == "/api/infra/agent":
        return status(), 200
    if path == "/api/infra/agent/transcript":
        raw = q("since")
        since = None
        if raw:
            try:
                since = float(raw) if "." in raw else int(raw)
            except ValueError:
                return {"error": "bad since"}, 400
        try:
            tail = min(1000, max(0, int(q("tail") or 200)))
        except ValueError:
            tail = 200
        items, nxt = tr_get(since, tail)
        return {"items": items, "next": nxt, "status": status()}, 200
    if path == "/api/infra/prompt":
        return {"text": prompt_get(), "file": "infra/BASE_PROMPT.md"}, 200
    if path == "/api/infra/prompt/history":
        if q("file"):
            t = history_text(q("file"))
            return ({"file": q("file"), "text": t}, 200) if t is not None else ({"error": "нет такой версии"}, 404)
        return {"history": history()}, 200
    if path == "/api/infra/settings":
        return {"settings": settings(), "defaults": DEFAULTS, "permission_modes": list(PERMISSION_MODES)}, 200
    return None
