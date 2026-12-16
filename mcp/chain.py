"""Chains of page ops in one MCP call, and queued jobs (MCP tools `chain` / `jobs`; docs/CHEAP_SCRIPTS.md «Chains»).

A chain is a list of steps run one after another by the MCP server, without a model round trip per step. Every page
step is an ordinary bridge command (`call(cmd)` = the MCP's `_call`: it stamps this session as `agent`), so the bridge's
rules hold for each step: a tab bound to another session refuses it, passwords stay ***. On top of them a chain never
clicks a send / submit button (clicks go with `nosend`, the extension refuses such a button; button text that
reads like one is refused here already) and stops at a refusal whatever `on_error` says.

`Jobs` runs chains in the background: one lane (thread) per tab, so the jobs of a tab run in order and different tabs
run in parallel. It lives in this MCP server process (one Claude session): jobs end with the session.
"""
import collections
import itertools
import json
import re
import threading
import time

PAGE_OPS = {"snapshot", "text", "fill", "type", "click", "hover", "select", "check", "radio", "upload", "scroll",
            "navigate", "open", "close", "group", "eval", "css", "screenshot", "script", "wait", "probe",
            "press", "keys", "drag", "dialog", "console", "network", "idle", "history", "tree", "save", "files"}
LOCAL_OPS = {"wait_for", "sleep", "look", "mod", "script_save"}
ALIASES = {"eval_js": "eval", "open_tab": "open", "close_tabs": "close", "group_tabs": "group", "script_run": "script", "js": "eval", "press_key": "press",
           "type_text": "keys", "page_console": "console", "save_file": "save"}
MAX_STEPS = 60
# the content script's looksLikeSend() texts: a chain never presses these (Yarik sends himself)
SEND_RE = re.compile(r"^\s*(send|submit|wyślij|надіслати|відправити|отправить|відгукнутися|откликнуться|aplikuj|"
                     r"apply now|submit application|send application|send message)\b", re.I)
# errors after which no later step may run, whatever on_error says (do not retry a refusal)
FATAL_RE = re.compile(r"bound to another|refused|no shared tab|every shared tab is bound|bridge not running|"
                      r"cannot handle requests|unknown op", re.I)
REF_RE = re.compile(r"\{\{\s*(\d+)((?:\.[\w-]+)*)\s*\}\}")
STEP_KEYS = {"op", "timeout", "tab", "frame", "optional", "max", "full"}


def clip(s, n):
    s = str(s)
    return s if len(s) <= n else s[:max(0, n - 1)] + "…"


def squash(s):
    return re.sub(r"\s+", " ", str(s)).strip().lower()


def _lookup(data, path):
    cur = data
    for k in path:
        if isinstance(cur, list) and k.lstrip("-").isdigit():
            cur = cur[int(k)]
        elif isinstance(cur, dict) and k in cur:
            cur = cur[k]
        else:
            raise KeyError(k)
    return cur


def resolve(value, outs):
    """{{N.path}} in a string -> step N's result data at that path (N from 1). A string that is only the reference
    takes the value as is (a number, a list…); inside text it is put in as text. Only lookups: nothing is evaluated."""
    if isinstance(value, dict):
        return {k: resolve(v, outs) for k, v in value.items()}
    if isinstance(value, list):
        return [resolve(v, outs) for v in value]
    if not isinstance(value, str) or "{{" not in value:
        return value

    def get(m):
        n = int(m.group(1))
        if not 1 <= n <= len(outs) or outs[n - 1] is None:
            raise KeyError(f"{{{{{n}…}}}}: step {n} has no result (yet)")
        try:
            return _lookup(outs[n - 1], [p for p in m.group(2).split(".") if p])
        except (KeyError, IndexError, ValueError):
            raise KeyError(f"{m.group(0)}: no such field in step {n}'s result") from None
    whole = REF_RE.fullmatch(value.strip())
    if whole:
        return get(whole)
    return REF_RE.sub(lambda m: v if isinstance(v := get(m), str) else json.dumps(v, ensure_ascii=False), value)


def snapshot_lines(d, n):
    """A snapshot as short text: `ref tag[type] «text» label=… =value ☑`, dialogs first."""
    out = [f"{clip(d.get('title', ''), 80)} {clip(d.get('url', ''), 120)}"]
    out += [f"dialog: {clip(x, 200)}" for x in d.get("dialogs") or []]
    for e in d.get("elements") or []:
        s = f"{e.get('ref')} {e.get('tag')}" + (f"[{e['type']}]" if e.get("type") else "")
        if e.get("text"):
            s += f" «{clip(e['text'], 60)}»"
        if e.get("label"):
            s += f" label={clip(e['label'], 50)}"
        if e.get("name"):
            s += f" name={e['name']}"
        if "checked" in e:
            s += " ☑" if e["checked"] else " ☐"
        elif e.get("value"):
            s += f" ={clip(e['value'], 40)}"
        if e.get("options"):
            s += " options=" + "|".join(clip(o, 30) for o in e["options"][:12])
        if e.get("required"):
            s += " *"
        out.append(s)
    for f in d.get("frames") or []:
        if isinstance(f, dict):
            out.append(f"frame {f.get('frame')}: " + (f.get("error") or f"{len(f.get('elements') or [])} elements"))
    return clip("\n".join(out), n)


def brief(op, data, n):
    """A step's result as one short value."""
    if not isinstance(data, dict):
        return clip(json.dumps(data, ensure_ascii=False), n)
    if op == "snapshot":
        return snapshot_lines(data, max(n, 1500))
    if op == "text":
        return clip(re.sub(r"\s+", " ", data.get("text", "")), n)
    if op == "eval":
        return clip(json.dumps(data.get("value"), ensure_ascii=False), n)
    if "dialog" in data:
        return f"the page asks ({data['dialog'].get('kind')}): «{clip(data['dialog'].get('text', ''), 200)}»: op dialog"
    if op == "click":
        return f"«{clip(data.get('clicked', ''), 60)}»"
    if op == "console":
        return clip(" | ".join(f"{e['level']}: {e['text']}" for e in data.get("entries") or []) or "empty", max(n, 1500))
    if op == "network" and "requests" in data:
        return clip(" | ".join(f"#{e['id']} {e['method']} {e.get('failure') or e.get('status')} {e['url']}" for e in data["requests"]) or "none", max(n, 1500))
    if op == "save":
        return " | ".join(str(f.get("path") or f.get("note")) for f in data.get("files") or []) + (f" ({data['failed']} not saved)" if data.get("failed") else "")
    if op == "tree":
        return clip(data.get("tree", ""), max(n, 4000))
    if op == "screenshot":
        return f"{data.get('path')} ({data.get('width')}×{data.get('height')})"
    if op == "script":
        return f"{data.get('state', '')} {data.get('ms', '')}ms".strip()
    if op in ("navigate", "open"):
        return str(data.get("navigating") or data.get("opened") or "")
    if op == "wait":
        return f"{data.get('waited')} ms"
    for k in ("value", "selected", "checked", "files"):
        if k in data:
            return clip(f"{k}={json.dumps(data[k], ensure_ascii=False)}", n)
    return clip(json.dumps(data, ensure_ascii=False), n)


class Runner:
    """Runs one chain. call(cmd) -> bridge answer; local = {"look": fn(step) -> (lines, png), "mod": ..., "script_save":
    fn(step) -> (lines, ok)} for the steps the MCP server does itself."""

    def __init__(self, call, local=None, sleep=time.sleep, clock=time.monotonic):
        self.call, self.local, self.sleep, self.clock = call, local or {}, sleep, clock

    def run(self, steps, tab="", on_error="stop", cancelled=lambda: False, progress=None):
        """-> (lines, images, ok). lines: one per step (`#n ok|ERR|skip op … (ms)`) and a closing one."""
        if not isinstance(steps, list) or not steps:
            return ["steps: a non-empty list of {op, ...}"], [], False
        if len(steps) > MAX_STEPS:
            return [f"steps: at most {MAX_STEPS} in one chain"], [], False
        outs, lines, images, ok_all = [], [], [], True
        t_start = self.clock()
        for i, raw in enumerate(steps, 1):
            if cancelled():
                lines.append(f"cancelled before #{i}")
                return lines, images, False
            if progress:
                progress(i - 1)
            t0 = self.clock()
            try:
                step = self.prepare(raw, outs, tab)
                op = step["op"]
                ok, value, data, pngs = self.step(step)
            except (KeyError, ValueError, TypeError) as e:
                op, ok, value, data, pngs = (raw.get("op") if isinstance(raw, dict) else "?"), False, str(e).strip("'\""), None, []
            ms = round((self.clock() - t0) * 1000)
            outs.append(data if ok else None)
            images += pngs
            label = f"#{i} {'ok ' if ok else 'ERR'} {op}"
            lines.append(f"{label}: {value} ({ms} ms)" if value != "" else f"{label} ({ms} ms)")
            if not ok:
                optional = isinstance(raw, dict) and raw.get("optional")
                if FATAL_RE.search(str(value)) or not (optional or on_error == "continue"):
                    ok_all = False
                    rest = len(steps) - i
                    lines.append(f"stopped at #{i}" + (f" ({rest} not run)" if rest else ""))
                    return lines, images, False
                ok_all = ok_all and bool(optional)
        lines.append(f"done {len(steps)} steps in {self.clock() - t_start:.1f} s")
        return lines, images, ok_all

    def prepare(self, raw, outs, tab):
        if not isinstance(raw, dict) or not raw.get("op"):
            raise ValueError("a step is {op, ...}")
        step = resolve(dict(raw), outs)
        step["op"] = ALIASES.get(step["op"], step["op"])
        if step["op"] not in PAGE_OPS | LOCAL_OPS:
            raise ValueError(f"op {step['op']!r} is not allowed in a chain")
        if tab and not step.get("tab"):
            step["tab"] = tab
        return step

    def step(self, s):
        """-> (ok, short value, data for {{refs}}, [png])"""
        op, n = s["op"], int(s.get("max") or 200)
        if op == "sleep":
            ms = min(float(s.get("ms", 500)), 30000)
            self.sleep(ms / 1000)
            return True, f"{ms:g} ms", {"ms": ms}, []
        if op == "wait_for":
            return self.wait_for(s)
        if op in ("look", "mod", "script_save"):
            fn = self.local.get(op)
            if not fn:
                return False, f"{op}: not available here", None, []
            lines, png = fn(s)
            bad = next((x for x in lines if re.search(r"ERROR|^save |^file:", x)), None) if op != "look" else None
            return (bad is None), clip(" | ".join(lines), max(n, 600)), {"lines": lines}, ([png] if png else [])
        cmd = {k: v for k, v in s.items() if k not in ("optional", "max", "full")}
        if op == "click":
            sel = cmd.pop("selector_or_text", None) or cmd.get("selector") or cmd.get("text") or ""
            if SEND_RE.search(str(sel)):
                return False, f"refused: «{clip(sel, 40)}» reads like a send / submit button: a chain never sends; `click` it only when Yarik explicitly asked to send", None, []
            cmd["selector"] = sel
            cmd["nosend"] = True
        elif op in ("press", "keys"):
            cmd["nosend"] = True
        elif op == "save" and "what" in cmd:
            what = cmd.pop("what")
            cmd["url" if re.match(r"(https?|data|blob):", str(what), re.I) else "selector"] = what
        elif op == "drag":
            cmd = {{"source": "from", "target_selector": "to"}.get(k, k): v for k, v in cmd.items()}
        elif op == "eval" and "js" not in cmd and "code" in cmd:
            cmd["js"] = cmd.pop("code")
        elif op == "script":
            cmd["script"] = cmd.pop("id", None) or cmd.get("script")
            cmd.setdefault("action", "run")
            cmd.setdefault("frame", "top")
        elif op == "screenshot" and "full_page" in cmd:
            cmd["fullPage"] = bool(cmd.pop("full_page"))
        res = self.call(cmd)
        if not res.get("ok"):
            return False, clip(res.get("error") or "failed", 400), None, []
        data = res.get("data")
        if isinstance(data, dict) and res.get("tab"):
            data = {**data, "tab": res["tab"]}
        value = clip(json.dumps(data, ensure_ascii=False), 4000) if s.get("full") else brief(op, data, n)
        return True, value, data, []

    def wait_for(self, s):
        """Until `selector` is on the page (with `text` in it, if given), `text` is on the page, or (gone=true) the
        selector is not: polls the `text` op every 0.3 s."""
        sel, text, gone = s.get("selector") or "", s.get("text") or "", bool(s.get("gone"))
        if not sel and not text:
            return False, "wait_for: selector and / or text", None, []
        limit = min(float(s.get("timeout") or 10), 60)
        end = self.clock() + limit
        cmd = {"op": "text", "selector": sel, "max": 50000 if text else 100, "timeout": 5}
        for k in ("tab", "frame"):
            if s.get(k):
                cmd[k] = s[k]
        while True:
            r = self.call(cmd)
            err = str(r.get("error") or "")
            if r.get("ok"):
                found = not text or squash(text) in squash((r.get("data") or {}).get("text", ""))
            elif err.startswith("not found"):
                found = False
            else:
                return False, clip(err, 300), None, []
            if found != gone:
                waited = round(limit - (end - self.clock()), 1)
                return True, f"{'gone' if gone else 'there'} after {waited} s", {"waited": waited}, []
            if self.clock() >= end:
                return False, f"timeout {limit:g} s: {sel or text!r} " + ("still there" if gone else "not there"), None, []
            self.sleep(0.3)


class Jobs:
    """Background chains: submit -> job id at once; one lane per tab (jobs of a tab in order, tabs in parallel)."""
    KEEP = 40

    def __init__(self, runner):
        self.runner = runner
        self.cv = threading.Condition()
        self.jobs = collections.OrderedDict()
        self.lanes = {}
        self.ids = itertools.count(1)

    def submit(self, steps, tab="", on_error="stop"):
        with self.cv:
            jid = f"j{next(self.ids)}"
            self.jobs[jid] = {"id": jid, "tab": tab, "steps": steps, "on_error": on_error, "state": "queued", "done": 0,
                              "lines": [], "images": [], "reported": False, "cancel": False, "t": time.time()}
            while len(self.jobs) > self.KEEP:  # forget the oldest finished ones
                old = next((k for k, j in self.jobs.items() if j["state"] in ("done", "failed", "cancelled")), None)
                if not old:
                    break
                self.jobs.pop(old)
            lane = self.lanes.get(tab)
            if lane is None:
                lane = self.lanes[tab] = collections.deque()
                threading.Thread(target=self._lane, args=(tab,), daemon=True, name=f"chain-lane-{tab or 'default'}").start()
            lane.append(jid)
            ahead = len(lane) - 1
            self.cv.notify_all()
        return jid, ahead

    def _lane(self, tab):
        while True:
            with self.cv:
                lane = self.lanes[tab]
                while not lane:
                    if not self.cv.wait(300):
                        if not lane:  # idle for 5 min: the lane ends (a new job starts it again)
                            del self.lanes[tab]
                            return
                jid = lane[0]
                job = self.jobs.get(jid)
                if job is None or job["cancel"]:
                    lane.popleft()
                    if job:
                        job.update(state="cancelled", lines=["cancelled before it started"])
                        self.cv.notify_all()
                    continue
                job["state"] = "running"

            def progress(k, job=job):
                job["done"] = k
            try:
                lines, images, ok = self.runner.run(job["steps"], job["tab"], job["on_error"], lambda: job["cancel"], progress)
            except Exception as e:  # noqa: BLE001  a bug must not kill the lane
                lines, images, ok = [f"chain crashed: {e!r}"], [], False
            with self.cv:
                lane.popleft()
                job.update(lines=lines, images=images, done=len(job["steps"]),
                           state="cancelled" if job["cancel"] else "done" if ok else "failed")
                self.cv.notify_all()

    def cancel(self, jid):
        with self.cv:
            job = self.jobs.get(jid)
            if not job:
                return False
            job["cancel"] = True
            self.cv.notify_all()
            return True

    def collect(self, jid="", wait=0.0):
        """-> (text lines, images). jid: that job; else every finished job not reported yet plus a line per job still
        queued / running. wait: up to that many seconds for it (any job, without jid) to finish."""
        final = ("done", "failed", "cancelled")
        end = time.time() + min(max(float(wait or 0), 0), 120)
        with self.cv:
            def ready():
                if jid:
                    return jid not in self.jobs or self.jobs[jid]["state"] in final
                return any(j["state"] in final and not j["reported"] for j in self.jobs.values()) or \
                    not any(j["state"] not in final for j in self.jobs.values())
            while not ready() and time.time() < end:
                self.cv.wait(end - time.time())
            if jid and jid not in self.jobs:
                return [f"no job {jid}"], []
            pick = [self.jobs[jid]] if jid else list(self.jobs.values())
            out, images = [], []
            for j in pick:
                if j["state"] in final:
                    if j["reported"] and not jid:
                        continue
                    j["reported"] = True
                    out.append(f"{j['id']} {j['state']}" + (f" (tab {j['tab']})" if j["tab"] else "") + ":")
                    out += ["  " + x for x in j["lines"]]
                    images += j["images"]
                else:
                    out.append(f"{j['id']} {j['state']} {j['done']}/{len(j['steps'])}")
            return out or ["no jobs"], images
