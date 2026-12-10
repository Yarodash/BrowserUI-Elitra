"""Background agents of the infra agent (docs/INFRA.md section 5): one list for /admin, the ⋮ menu, MCP and Explorer Panels.
Sources: agents/<key>.json (progress the agent writes itself) and the infra agent's stream (data/infra/transcript.jsonl:
roles agent_start / agent_event written by infra_agent.normalize). Hooked from infra_agent.handle_get / handle_post.

GET  /api/infra/agents -> {agents: [{key, name, model, task, percent, note, updated_ago_s, request, status, source}], active, now}
POST /api/infra/agents/message {key, text} / /api/infra/agents/stop {key} -> {ok}: the processes are NOT touched here; the infra
agent gets "[агенту key] text" / "[остановить агента key]" on stdin and does SendMessage / TaskStop itself.
status: running | stuck (live run, no update > 5 min) | done | stopped | interrupted (launched before the last start of the infra
agent process, not finished: the restart killed it) | stale (file only, unfinished, silent > 1 h). Stream entries are glued to
agents/<key>.json by key from the prompt, run_id (agentId) in the json, description words, then time; finish comes from the
task-notification (task-id -> agentId from the launch result) or percent 100; SendMessage to the agentId revives a stopped one.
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
ORDER = {"running": 0, "stuck": 1, "interrupted": 2, "done": 3, "stopped": 4, "stale": 5}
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
        out[f.stem] = {"j": j, "upd": max(ts, mt) if ts else mt, "ts": ts or mt}
    return out


def _json(text):
    try:
        d = json.loads(text)
        return d if isinstance(d, dict) else None
    except ValueError:
        return None


def _state_of(text):
    low = text.lower()
    if re.search(r"status>\s*(stopped|killed|cancel|fail|error)|\bstopped\b|\bkilled\b", low):
        return "stopped"
    if re.search(r"status>\s*completed|\bcompleted\b", low):
        return "completed"
    return None


def read_stream(items):
    """-> (entries in launch order, boundary ts). entry: {key, name, model, ts, id, tool_id, state: None|completed|stopped,
    text, last_ts}. boundary = last moment the infra agent process (and with it all its background agents) started or died."""
    started, boundary = [], 0
    structured = {it.get("ts") for it in items if it.get("role") == "agent_start"}  # their launch ts is ~1 ms after the tool entry
    for it in items:
        role, text, ts = it.get("role"), str(it.get("text") or ""), it.get("ts") or 0
        if role == "system" and re.match(r"(запущен pid|остановлен pid|процесс агента завершился|agent process started)", text):
            boundary = max(boundary, ts)
        elif role == "agent_start":
            d = _json(text)
            if d is None:
                continue
            started.append({"key": d.get("key"), "name": d.get("description") or "", "model": d.get("model") or "", "ts": ts,
                            "state": None, "tool_id": d.get("id"), "id": None, "text": "", "last_ts": ts})
        elif role == "tool" and text.startswith("Agent {") and not any(0 <= t - ts < 0.5 for t in structured):
            # legacy (truncated) entry written before agent_start existed
            m = re.search(r'"description":\s*"((?:[^"\\]|\\.)*)"', text)
            mm = re.search(r'"model":\s*"([^"]*)"', text)
            started.append({"key": key_of_prompt(text), "name": m.group(1) if m else "", "model": mm.group(1) if mm else "",
                            "ts": ts, "state": None, "tool_id": None, "id": None, "text": "", "last_ts": ts})
        elif role == "tool" and text.startswith("→ Async agent launched"):
            m = re.search(r"agentId:\s*([A-Za-z0-9]+)", text)  # legacy: no agent_launch record, the launch is the latest unbound start
            if m and not any(s["id"] == m.group(1) for s in started):
                for s in reversed(started):
                    if s["id"] is None and abs(s["ts"] - ts) < 5:
                        s["id"] = m.group(1)
                        break
        elif role == "agent_launch":
            d = _json(text) or {}
            for s in reversed(started):
                if s["tool_id"] and s["tool_id"] == d.get("id"):
                    s["id"] = d.get("agent_id")
                    break
        elif role == "agent_resume":
            d = _json(text) or {}
            for s in reversed(started):
                if s["id"] and s["id"] == d.get("to"):
                    s["state"], s["text"], s["last_ts"] = None, "", ts  # resumed: live again, the final event decides
                    break
        elif role == "agent_event" or (role == "user" and "<task-notification>" in text):
            d = _json(text) if role == "agent_event" else None
            if d is not None:
                raw = str(d.get("raw") or "")
                state = _state_of("status>" + str(d.get("status") or "")) or _state_of(raw)
                tid, summary = d.get("task_id"), str(d.get("summary") or "")
            else:
                raw = text
                state = _state_of(text)
                m = re.search(r"<task-id>\s*([^<\s]+)", text)
                tid = m.group(1) if m else None
                m = re.search(r"<summary>(.*?)</summary>", text, re.S)
                summary = m.group(1).strip() if m else ""
            if "didn't finish before the previous session ended" in raw.lower() or "didn't finish" in summary.lower():
                state = "stopped"
            if not state:
                continue
            for s in reversed(started):
                hit = (tid and s["id"] == tid) or (not tid and ((s["key"] and s["key"] in raw) or (s["name"] and s["name"] in raw)))
                if hit and (s["state"] is None or tid):
                    s["state"], s["text"], s["last_ts"] = state, summary, ts
                    break
    return started, boundary


def _tokens(s):
    return {t for t in re.split(r"[^a-z0-9]+", str(s or "").lower()) if len(t) > 2}


def glue(stream, files):
    """Pairs stream entries with agents/<key>.json: key from the prompt > run_id (agentId) > description words > nearest in time.
    -> {id(entry): file key}"""
    pair, used = {}, set()
    for s in stream:  # a later launch of the same key wins the file
        if s["key"] and s["key"] in files:
            for o in stream:
                if pair.get(id(o)) == s["key"]:
                    del pair[id(o)]
            pair[id(s)] = s["key"]
            used.add(s["key"])
    for k, f in files.items():
        rid = f["j"].get("run_id")
        if k in used or not rid:
            continue
        for s in stream:
            if id(s) not in pair and not s["key"] and rid in (s["id"], s["tool_id"]):
                pair[id(s)] = k
                used.add(k)
                break
    left = sorted((k for k in files if k not in used), key=lambda k: files[k]["ts"])
    for fuzzy in (True, False):  # description words first, then time only
        for k in list(left):
            f = files[k]
            cand = [s for s in stream if id(s) not in pair and not s["key"] and s["ts"] - 60 <= f["ts"] <= s["ts"] + 1800
                    and (not s["model"] or not f["j"].get("model") or s["model"] == f["j"].get("model"))]
            if fuzzy:
                ft = _tokens(k) | _tokens(f["j"].get("name"))
                cand = [(len(_tokens(s["name"]) & ft), s) for s in cand]
                cand = [c for c in cand if c[0] > 0]
                best = max(cand, key=lambda c: (c[0], c[1]["ts"]), default=None)
                best = best[1] if best else None
            else:
                best = max(cand, key=lambda s: s["ts"]) if len(cand) == 1 else None
            if best:
                pair[id(best)] = k
                left.remove(k)
    return pair


def build(items, d=None, now=None):
    now = now or time.time()
    files = read_files(d or agents_dir(), now)
    stream, boundary = read_stream(items)
    pair = glue(stream, files)
    rows = {}
    for s in stream:  # later launches of the same key win
        k = pair.get(id(s)) or s["key"] or "run:" + re.sub(r"[^A-Za-z0-9_.-]+", "-", s["name"]).strip("-")[:60].lower()
        rows[k] = s
    for k in files:
        rows.setdefault(k, None)
    out = []
    for k, s in rows.items():
        f = files.get(k)
        j = f["j"] if f else {}
        upd = max([x for x in (f["upd"] if f else None, s["last_ts"] if s else None) if x], default=now)
        age = max(0, now - upd)
        pct = j.get("percent")
        pct = int(pct) if isinstance(pct, (int, float)) and not isinstance(pct, bool) else None
        if s and s["state"] == "stopped":
            st = "stopped"
        elif (s and s["state"] == "completed") or (pct is not None and pct >= 100):
            st = "done"
        elif s and upd < boundary:
            st = "interrupted"  # launched before the last start of the infra agent process: the restart killed it
        elif age > STALE_S and not s:
            st = "stale"
        elif age > STUCK_S:
            st = "stuck"
        else:
            st = "running"
        if st in ("done", "stopped", "stale", "interrupted") and age > KEEP_DONE_S:
            continue
        req = j.get("request")
        out.append({"key": k, "name": j.get("name") or (s["name"] if s else "") or k,
                    "model": j.get("model") or (s["model"] if s else "") or "",
                    "task": j.get("task") or (s["name"] if s else "") or "",
                    "percent": pct, "note": j.get("note") or (s["text"] if s and st == "stopped" else "") or "",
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
