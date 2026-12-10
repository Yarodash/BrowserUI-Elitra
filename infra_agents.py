"""Background agents of the infra agent (docs/INFRA.md section 5): one list for /admin, the ⋮ menu, MCP and Explorer Panels.
Sources: agents/<key>.json (progress the agent writes itself) and the infra agent's stream (data/infra/transcript.jsonl:
roles agent_start / agent_event written by infra_agent.normalize). Hooked from infra_agent.handle_get / handle_post.

GET  /api/infra/agents -> {agents: [{key, name, model, task, percent, note, updated_ago_s, request, status, source}], active, now}
POST /api/infra/agents/message {key, text} / /api/infra/agents/stop {key} -> {ok}: the processes are NOT touched here; the infra
agent gets "[агенту key] text" / "[остановить агента key]" on stdin and does SendMessage / TaskStop itself.
status: running | stuck (no update > 5 min, not finished) | done | stopped | stale (unfinished, silent > 1 h).
"""
import json
import re
import time
from datetime import datetime
from pathlib import Path

import infra
import infra_agent

ROOT = Path(__file__).resolve().parent
STUCK_S = 300
STALE_S = 3600
KEEP_DONE_S = 24 * 3600
LIMIT = 30
KEY_RE = re.compile(r"^[A-Za-z0-9_.:-]{1,80}$")
PROMPT_KEY_RE = re.compile(r"agents[\\/]+([A-Za-z0-9_.-]+?)\.json")
ORDER = {"running": 0, "stuck": 1, "done": 2, "stopped": 3, "stale": 4}
ACTIVE = ("running", "stuck")


def agents_dir():
    return ROOT / "agents"


def key_of_prompt(text):
    m = PROMPT_KEY_RE.search(text or "")
    return m.group(1) if m else None


def parse_ts(v):
    if isinstance(v, (int, float)):
        return float(v)
    try:
        return datetime.fromisoformat(str(v).replace("Z", "+00:00")).timestamp()
    except (ValueError, TypeError):
        return None


def read_files(d, now):
    out = {}
    for f in sorted(d.glob("*.json")) if d.is_dir() else []:
        try:
            j = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if not isinstance(j, dict) or not KEY_RE.match(f.stem):
            continue
        try:
            mt = f.stat().st_mtime
        except OSError:
            continue
        ts = parse_ts(j.get("ts"))
        out[f.stem] = {"j": j, "upd": max(ts, mt) if ts else mt}
    return out


def read_stream(items):
    """-> list of {key, name, model, ts, state: None|completed|stopped} in launch order."""
    started = []
    for it in items:
        role, text, ts = it.get("role"), str(it.get("text") or ""), it.get("ts") or 0
        if role == "agent_start":
            try:
                d = json.loads(text)
            except ValueError:
                continue
            started.append({"key": d.get("key"), "name": d.get("description") or "", "model": d.get("model") or "", "ts": ts,
                            "state": None, "id": d.get("id")})
        elif role == "tool" and text.startswith("Agent {") and not any(s["ts"] == ts for s in started):
            # legacy (truncated) entry written before agent_start existed
            m = re.search(r'"description":\s*"((?:[^"\\]|\\.)*)"', text)
            mm = re.search(r'"model":\s*"([^"]*)"', text)
            started.append({"key": key_of_prompt(text), "name": m.group(1) if m else "", "model": mm.group(1) if mm else "",
                            "ts": ts, "state": None, "id": None})
        elif role == "agent_event" or (role == "user" and "<task-notification>" in text):
            low = text.lower()
            state = "stopped" if re.search(r"status>\s*(stopped|killed|cancel)|\bstopped\b|\bkilled\b", low) else \
                "completed" if re.search(r"status>\s*completed|\bcompleted\b", low) else None
            if not state:
                continue
            for s in reversed(started):
                if s["state"] is None and ((s["key"] and s["key"] in text) or (s["name"] and s["name"] in text)
                                           or (s["id"] and s["id"] in text)):
                    s["state"] = state
                    break
    return started


def build(items, d=None, now=None):
    now = now or time.time()
    files = read_files(d or agents_dir(), now)
    stream = read_stream(items)
    rows = {}
    for s in stream:  # later launches of the same key win
        k = s["key"] or "run:" + re.sub(r"[^A-Za-z0-9_.-]+", "-", s["name"]).strip("-")[:60].lower()
        rows[k] = s
    for k in files:
        rows.setdefault(k, None)
    out = []
    for k, s in rows.items():
        f = files.get(k)
        j = f["j"] if f else {}
        upd = max([x for x in (f["upd"] if f else None, s["ts"] if s else None) if x], default=now)
        age = max(0, now - upd)
        pct = j.get("percent")
        pct = int(pct) if isinstance(pct, (int, float)) and not isinstance(pct, bool) else None
        if s and s["state"] == "stopped":
            st = "stopped"
        elif (s and s["state"] == "completed") or (pct is not None and pct >= 100):
            st = "done"
        elif age > STALE_S and not s:
            st = "stale"
        elif age > STUCK_S:
            st = "stuck"
        else:
            st = "running"
        if st in ("done", "stopped", "stale") and age > KEEP_DONE_S:
            continue
        req = j.get("request")
        out.append({"key": k, "name": j.get("name") or (s["name"] if s else "") or k,
                    "model": j.get("model") or (s["model"] if s else "") or "",
                    "task": j.get("task") or (s["name"] if s else "") or "", "percent": pct, "note": j.get("note") or "",
                    "updated_ago_s": int(age), "request": req if isinstance(req, (int, str)) and not isinstance(req, bool) else None,
                    "status": st, "source": "stream+file" if s and f else "stream" if s else "file"})
    out.sort(key=lambda r: (ORDER[r["status"]], r["updated_ago_s"]))
    return out[:LIMIT]


def listing(now=None):
    items, _ = infra_agent.tr_get(None, 0)
    rows = build(items, now=now)
    return {"agents": rows, "active": sum(1 for r in rows if r["status"] in ACTIVE), "now": round(now or time.time(), 3)}


def act(kind, data):
    key = str(data.get("key") or "").strip()
    if not KEY_RE.match(key) or not any(r["key"] == key for r in listing()["agents"]):
        return {"error": "unknown agent key"}, 404
    if kind == "message":
        text = str(data.get("text") or "").strip()
        if not text or len(text) > 4000:
            return {"error": "empty or too long text"}, 400
        msg = f"[агенту {key}] {text}"
    else:
        msg = f"[остановить агента {key}]"
    if not infra_agent.send(msg):
        return {"error": "агент не запущен"}, 409
    return {"ok": True, "sent": msg}, 200


def handle_post(path, data):
    if path == "/api/infra/agents/message":
        return act("message", data)
    if path == "/api/infra/agents/stop":
        return act("stop", data)
    return None


def handle_get(path, query):
    if path == "/api/infra/agents":
        return listing(), 200
    return None
