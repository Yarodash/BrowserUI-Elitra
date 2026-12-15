"""Cursor lab: plays the extension's agent cursor (extension/src/cursor.js) on 50+ lab pages in headless Chromium and measures it.

  python tests/cursor_lab/run.py                 all scenarios, realistic «thinking» gaps (~10 min with -j 4)
  python tests/cursor_lab/run.py --quick         the quick subset (gaps scaled down; also run by tests/test_cursor_lab.py)
  python tests/cursor_lab/run.py -k job,modal    scenarios whose slug contains one of these
  options: -j N (parallel pages, default 4), --scale F (multiply the gaps), --label NAME (results-NAME.json),
           --baseline NAME (compare with results-NAME.json in the report), --no-frames, --port P (default: a free one)

Output (local only, agents/ is gitignored): agents/cursor-lab/<NN-slug>/frames/*.jpg + index.html (a flip-book),
agents/cursor-lab/results-<label>.json, agents/cursor-lab/report.html. Exit code 1 if a scenario failed.
Needs Python Playwright; Chromium is taken from Playwright's cache (any installed revision, see browser_exe()).
"""
import argparse
import asyncio
import base64
import glob
import html
import json
import os
import re
import statistics
import subprocess
import sys
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = ROOT / "agents" / "cursor-lab"
sys.path.insert(0, str(HERE))
import lab_pages as LP  # noqa: E402

# ------------------------------------------------------------------------------------------ the lab server
STATE = {"agent": b"", "turn": {}, "probes": {}, "scn": {}, "react": b"", "feed": {}}
LOCK = threading.Lock()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, code, body, ctype="text/html; charset=utf-8"):
        if isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        q = dict(urllib.parse.parse_qsl(u.query))
        if u.path == "/lab/runtime.js":
            return self._send(200, (HERE / "runtime.js").read_bytes(), "text/javascript; charset=utf-8")
        if u.path == "/lab/agent.js":
            return self._send(200, STATE["agent"], "text/javascript; charset=utf-8")
        if u.path == "/lab/react_form.js":
            return self._send(200, STATE["react"], "text/javascript; charset=utf-8")
        if u.path == "/lab/agents":  # what the bridge's /agents answers: the turn state of each session
            ids = [i for i in q.get("ids", "").split(",") if i]
            with LOCK:
                t = STATE["turn"].get(q.get("sc", ""), {})
                scn = STATE["scn"].get(int(q["sc"])) if q.get("sc", "").isdigit() else None
                out = {i: dict(t.get(i, {"turn": "unknown"}), task=scn["title"] if scn else "", label="") for i in ids}
            return self._send(200, json.dumps({"agents": out}), "application/json")
        m = re.match(r"^/p/(\d+)(?:/(\w+))?$", u.path)
        if m:
            s = STATE["scn"].get(int(m.group(1)))
            pages = LP.build_pages(s) if s else {}
            body = pages.get(m.group(2) or "")
            return self._send(200, body) if body else self._send(404, "no such page")
        if u.path == "/favicon.ico":
            return self._send(204, b"")
        return self._send(404, "not found")

    def do_POST(self):
        u = urllib.parse.urlparse(self.path)
        q = dict(urllib.parse.parse_qsl(u.query))
        n = int(self.headers.get("Content-Length") or 0)
        data = self.rfile.read(n)
        if u.path == "/lab/event":  # what the bridge answers a tab's POST /event: forwarded to which sessions (see FOLLOWERS)
            with LOCK:
                f = STATE["feed"].get(q.get("sc", ""), {"to": [], "on": True})
            to = [LP.AGENTS[a]["id"] for a in f["to"]] if f["on"] else []
            return self._send(200, json.dumps({"ok": True, "fwd": [0], "to": to, "on": f["on"]}), "application/json")
        if u.path == "/lab/probe":
            try:
                d = json.loads(data)
                with LOCK:
                    STATE["probes"].setdefault(q.get("sc", ""), []).append(d)
            except ValueError:
                pass
            return self._send(204, b"")
        return self._send(404, "")


def serve(port):
    srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def build_react():
    out = OUT / "_build" / "react_form.js"
    src = HERE / "react_form.jsx"
    if not out.exists() or out.stat().st_mtime < src.stat().st_mtime:
        out.parent.mkdir(parents=True, exist_ok=True)
        esb = ROOT / "node_modules" / "esbuild" / "bin" / "esbuild"
        subprocess.run(["node", str(esb), str(src), "--bundle", "--minify", "--format=iife", "--jsx=automatic",
                        "--define:process.env.NODE_ENV=\"production\"", "--outfile=" + str(out)], check=True, cwd=ROOT)
    return out.read_bytes()


def build_agent():
    """agent.js with the extension's modules; the badge is left out (what it exports reads as undefined)."""
    js = """import('esbuild').then(({ build }) => build({ entryPoints: [process.argv[1]], bundle: true, format: 'iife', target: 'chrome135', charset: 'utf8',
        logLevel: 'error', write: false, plugins: [{ name: 'no-badge', setup: (b) => b.onLoad({ filter: /[\\\\/]src[\\\\/]badge\\.js$/ },
          () => ({ contents: 'module.exports = { host: null, sHost: null, setStatus() {}, render() {} };', loader: 'js' })) }] }))
        .then((r) => process.stdout.write(r.outputFiles[0].contents)).catch((e) => { console.error(e); process.exit(1); });"""
    return subprocess.run(["node", "-e", js, str(HERE / "agent.js")], cwd=ROOT, capture_output=True, check=True).stdout


def browser_exe():
    """Playwright's own Chromium if present, else the newest one in its cache (Python Playwright may be newer than
    the downloaded browser; the CDP of a nearby revision works)."""
    base = Path(os.environ.get("PLAYWRIGHT_BROWSERS_PATH") or Path.home() / "AppData/Local/ms-playwright")
    cands = sorted(glob.glob(str(base / "chromium-*" / "chrome-*" / "chrome.exe")) + glob.glob(str(base / "chromium-*" / "chrome-*" / "chrome")),
                   key=lambda p: int(re.search(r"chromium-(\d+)", p).group(1)), reverse=True)
    return cands[0] if cands else None


# ------------------------------------------------------------------------------------------ playing one scenario
def sub(obj, sid):
    return json.loads(json.dumps(obj).replace("{id}", str(sid)))


async def ready(page, timeout=15000):
    await page.wait_for_function("window.lab && (lab.ready || lab.bootError)", timeout=timeout)
    err = await page.evaluate("lab.bootError || ''")
    if err:
        raise RuntimeError("lab boot: " + err)
    return await page.evaluate("performance.timeOrigin")


async def play(browser, s, base, args):
    sid, slug = s["id"], s["slug"]
    d = OUT / f"{sid:02d}-{slug}"
    fdir = d / "frames"
    fdir.mkdir(parents=True, exist_ok=True)
    for f in fdir.glob("*.jpg"):
        f.unlink()
    ctx = await browser.new_context(viewport={"width": s["vp"][0], "height": s["vp"][1]}, device_scale_factor=s["dsf"],
                                    reduced_motion="reduce" if s["reduced"] else "no-preference")
    page = await ctx.new_page()
    errors, frames, metrics, asserts = [], [], [], []
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    page.on("console", lambda m: errors.append("console: " + m.text) if m.type == "error" and "favicon" not in m.text else None)
    cdp = await ctx.new_cdp_session(page)
    await cdp.send("Performance.enable")
    trace = []
    if os.environ.get("LAB_TRACE"):  # debugging: a devtools timeline trace, agents/cursor-lab/trace-<slug>.json
        cdp.on("Tracing.dataCollected", lambda ev: trace.extend(ev["value"]))
        await cdp.send("Tracing.start", {"categories": "devtools.timeline,disabled-by-default-devtools.timeline", "transferMode": "ReportEvents"})
    last_shot = [0.0]

    async def on_frame(ev):
        try:
            await cdp.send("Page.screencastFrameAck", {"sessionId": ev["sessionId"]})
        except Exception:
            return
        t = ev["metadata"].get("timestamp", time.time()) * 1000
        if t - last_shot[0] < 1000 / args.fps:
            return
        last_shot[0] = t
        name = f"{len(frames):05d}.jpg"
        (fdir / name).write_bytes(base64.b64decode(ev["data"]))
        frames.append([round(t), name])

    if not args.no_frames:
        cdp.on("Page.screencastFrame", lambda ev: asyncio.ensure_future(on_frame(ev)))
    with LOCK:
        STATE["turn"][str(sid)] = {}
        STATE["probes"][str(sid)] = []
    url = f"{base}/p/{sid}?sc={sid}"
    await page.goto(url)
    origin = await ready(page)
    stop = asyncio.Event()

    async def sample_metrics():
        while not stop.is_set():
            try:
                m = await cdp.send("Performance.getMetrics")
                metrics.append({"t": time.time() * 1000, **{x["name"]: x["value"] for x in m["metrics"]}})
            except Exception:
                pass
            try:
                await asyncio.wait_for(stop.wait(), 1.0)
            except asyncio.TimeoutError:
                pass

    mtask = asyncio.ensure_future(sample_metrics())
    if not args.no_frames:
        await cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 55, "maxWidth": 560, "maxHeight": 420, "everyNthFrame": 2})
    t_start = time.time() * 1000
    await asyncio.sleep(2.5 * min(1, args.scale * 2))  # pre-roll: the page alone (its own CPU / layout rate)
    t_first = None
    seen_agents = set()
    for st in sub(s["steps"], sid):
        kind, gap = st[0], st[1]
        await asyncio.sleep(gap * args.scale if gap >= 0.25 else gap)
        try:
            if kind in ("op", "fop"):
                ag = LP.AGENTS[st[2]]
                cmd = dict(st[3] if kind == "op" else st[4])
                cmd["agent"] = dict(ag)
                if ag["id"] not in seen_agents:
                    seen_agents.add(ag["id"])
                    with LOCK:
                        STATE["turn"][str(sid)][ag["id"]] = {"turn": "busy", "at": time.time()}
                if t_first is None:
                    t_first = time.time() * 1000
                if kind == "op":
                    await page.evaluate("c => lab.exec(c)", cmd)
                else:
                    fr = await (await page.query_selector(st[3])).content_frame()
                    await fr.wait_for_function("window.lab && lab.ready", timeout=10000)
                    await fr.evaluate("c => lab.exec(c)", cmd)
            elif kind == "js":
                await page.evaluate(st[2])
            elif kind == "reload":
                await page.reload()
            elif kind == "wait_load":
                for _ in range(150):
                    try:
                        o = await page.evaluate("window.lab && lab.ready ? performance.timeOrigin : 0")
                        if o and o != origin:
                            origin = o
                            break
                    except Exception:
                        pass
                    await asyncio.sleep(0.1)
            elif kind == "turn":
                # the turn ends after the last op is done (the agent writes its answer): wait for the queue first
                await page.wait_for_function("window.lab && lab.ready && lab.idle()", timeout=30000)
                with LOCK:
                    STATE["turn"][str(sid)][LP.AGENTS[st[2]]["id"]] = {"turn": "done", "at": time.time()}
            elif kind == "tip":  # the mouse rests on the agent's particle: its card shows (the task in it)
                ag = LP.AGENTS[st[2]]
                pos = await page.evaluate("id => { const c = lab.C.acCursors.get(id); return c && c.pos ? [c.pos.x, c.pos.y] : null }", ag["id"])
                ok = False
                if pos:
                    await page.mouse.move(pos[0] + 40, pos[1] + 40)
                    await page.mouse.move(pos[0], pos[1], steps=5)
                    await asyncio.sleep(0.5)
                    ok = await page.evaluate("id => { const c = lab.C.acCursors.get(id); return !!(c && c.tip && c.tip.classList.contains('on') "
                                             "&& getComputedStyle(c.tip).opacity > 0.5 && c.tip.textContent.includes('Задача')) }", ag["id"])
                    await page.mouse.move(2, s["vp"][1] - 2, steps=3)
                asserts.append({"label": "hover card on the particle (with the task)", "ok": ok})
            elif kind == "feedcfg":  # who «watches» this tab and whether «События в консоль» is on
                with LOCK:
                    STATE["feed"][str(sid)] = {"to": st[2].get("to", []), "on": st[2].get("on", True)}
            elif kind == "uclicks":  # the user clicks (real mouse) n times, `every` s apart
                box = await page.evaluate("s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }", st[2])
                for i in range(st[3]):
                    await page.mouse.click(box[0] + (i % 3) * 4, box[1])
                    await asyncio.sleep(st[4])
            elif kind == "realclick":  # a real mouse click on an element the cursor frames: the page gets it
                box = await page.evaluate("s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }", st[2])
                n0 = await page.evaluate("lab.clicks.length")
                await page.mouse.click(box[0], box[1])
                await asyncio.sleep(0.1)
                got = await page.evaluate("n => lab.clicks.slice(n)", n0)
                asserts.append({"label": f"real click reaches {st[2]} under the cursor", "ok": st[2].lstrip("#") in got})
            elif kind == "assert":
                await page.wait_for_function("window.lab && lab.ready && lab.idle()", timeout=30000)
                ok = await page.evaluate(f"(() => {{ try {{ return !!({st[2]}); }} catch (e) {{ return false; }} }})()")
                asserts.append({"label": st[3], "ok": ok})
        except Exception as e:  # noqa: BLE001
            errors.append(f"step {kind}: {e}")
    t_done = time.time() * 1000
    await asyncio.sleep(args.tail)  # after the turn: «готово», then the cursor goes away
    stop.set()
    await mtask
    if not args.no_frames:
        try:
            await cdp.send("Page.stopScreencast")
        except Exception:
            pass
    dumps = []
    try:
        dumps.append(await page.evaluate("lab.dump()"))
        for fr in page.frames[1:]:
            try:
                if await fr.evaluate("!!(window.lab && lab.ready)"):
                    dd = await fr.evaluate("lab.dump()")
                    dd["frame"] = True
                    dumps.append(dd)
            except Exception:
                pass
    except Exception as e:  # noqa: BLE001
        errors.append("dump: " + str(e))
    if trace is not None and os.environ.get("LAB_TRACE"):
        done_ev = asyncio.Event()
        cdp.on("Tracing.tracingComplete", lambda ev: done_ev.set())
        await cdp.send("Tracing.end")
        await asyncio.wait_for(done_ev.wait(), 60)
        (OUT / f"trace-{slug}.json").write_text(json.dumps(trace), encoding="utf-8")
    with LOCK:
        early = list(STATE["probes"].get(str(sid), []))
        turn = dict(STATE["turn"].get(str(sid), {}))
    await ctx.close()
    raw = {"id": sid, "slug": slug, "title": s["title"], "vp": s["vp"], "dsf": s["dsf"], "reduced": s["reduced"], "note": s["note"],
           "t_start": t_start, "t_first": t_first, "t_done": t_done, "turn": turn, "dumps": early + dumps, "errors": errors,
           "frames": frames, "metrics": metrics, "asserts": asserts}
    if os.environ.get("LAB_DEBUG"):
        print("dumps", [(d.get("url"), len(d.get("ops", [])), d.get("frame")) for d in raw["dumps"]], flush=True)
        (OUT / f"raw-{raw['slug']}.json").write_text(json.dumps(raw, ensure_ascii=False, default=str), encoding="utf-8")
    res = analyse(raw)
    write_flipbook(d, raw, res)
    return res


# ------------------------------------------------------------------------------------------ analysis
HEAVY = {"snapshot", "text", "eval", "script"}


def pct(xs, p):
    if not xs:
        return 0
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(round(p / 100 * (len(xs) - 1))))]


def analyse(raw):
    dumps = [d for d in raw["dumps"] if d]
    tops = [d for d in dumps if not d.get("frame")]
    ops = sorted([o for d in dumps for o in d.get("ops", []) if o.get("t0")], key=lambda o: o["t0"])
    samples = sorted([s for d in dumps for s in d.get("samples", [])], key=lambda s: s["t"])
    frames = sorted(t for d in tops for t in d.get("frames", []))
    longtasks = [x for d in tops for x in d.get("longtasks", [])]
    agents = sorted({o["agent"] for o in ops})
    done_at = {a: v["at"] * 1000 for a, v in raw["turn"].items() if v.get("turn") == "done"}
    r = {"id": raw["id"], "slug": raw["slug"], "title": raw["title"], "vp": raw["vp"], "dsf": raw["dsf"], "note": raw["note"],
         "ops": len(ops), "agents": len(agents), "frames": raw["frames"], "fail": []}

    # ---- smoothness: frame intervals while the cursor animates (≤1.5 s after an op starts, ≤2.5 s after it ends)
    iv = [(b - a, b) for a, b in zip(frames, frames[1:])]
    refresh = statistics.median([x for x, _ in iv]) if iv else 16.7
    for o in ops:
        o.setdefault("t1", o["t0"] + 400)  # the page left during the op (navigation)
    heavy = [(o["t0"] - 20, o["t1"] + 20) for o in ops if o["op"] in HEAVY]
    win = []
    for o in ops:
        win.append((o["t0"], o["t0"] + 1500))
        win.append((o["t1"], o["t1"] + 2500))
    win.sort()
    merged = []
    for a, b in win:
        if merged and a <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], b)
        else:
            merged.append([a, b])

    def in_win(t):
        return any(a <= t <= b for a, b in merged) and not any(a <= t <= b for a, b in heavy)
    act = [dt for dt, t in iv if in_win(t)]
    missed = sum(max(0, round(dt / refresh) - 1) for dt in act)
    expected = sum(max(1, round(dt / refresh)) for dt in act) or 1
    r["refresh_ms"] = round(refresh, 2)
    r["p95_ms"] = round(pct(act, 95), 1)
    r["max_ms"] = round(max(act) if act else 0, 1)
    r["drop_pct"] = round(100 * missed / expected, 1)
    lt = [x for x in longtasks if in_win(x["t"])]
    r["longtasks"] = len(lt)
    r["longtask_ms"] = round(sum(x["d"] for x in lt))

    # ---- CPU / layout from the CDP metrics: pre-roll (page alone) vs quiet stretches between ops (the idle particle)
    M = raw["metrics"]

    def rate(a, b, key):
        pts = [m for m in M if a <= m["t"] <= b and key in m]
        if len(pts) < 2:
            return None
        dv = pts[-1][key] - pts[0][key]
        dt = (pts[-1]["t"] - pts[0]["t"]) / 1000
        return dv / dt if dt > 0 and dv >= 0 else None
    pre = (raw["t_start"] + 300, raw["t_first"] or raw["t_start"] + 2400)
    quiet = []
    for a, b in zip(ops, ops[1:]):
        if b["q"] - a["t1"] > 6000:
            quiet.append((a["t1"] + 3000, b["q"] - 500))
    if ops and raw["t_done"] - ops[-1]["t1"] > 6000:
        quiet.append((ops[-1]["t1"] + 3000, raw["t_done"] - 200))

    def wavg(spans, key):
        vals = [(rate(a, b, key), b - a) for a, b in spans]
        vals = [(v, w) for v, w in vals if v is not None]
        return sum(v * w for v, w in vals) / sum(w for _, w in vals) if vals else None
    cpu_pre, cpu_idle = rate(*pre, "TaskDuration"), wavg(quiet, "TaskDuration")
    r["cpu_pre_pct"] = round(100 * cpu_pre, 1) if cpu_pre is not None else None
    r["cpu_idle_pct"] = round(100 * cpu_idle, 1) if cpu_idle is not None else None
    r["cpu_idle_extra_pct"] = round(100 * (cpu_idle - cpu_pre), 1) if cpu_idle is not None and cpu_pre is not None else None
    lay_pre, lay_idle = rate(*pre, "LayoutCount"), wavg(quiet, "LayoutCount")
    r["layouts_idle_per_s"] = round(lay_idle, 1) if lay_idle is not None else None
    r["layouts_pre_per_s"] = round(lay_pre, 1) if lay_pre is not None else None
    act_lay = wavg([(a, b) for a, b in merged], "LayoutCount")
    r["layouts_active_per_frame"] = round(act_lay / (1000 / refresh), 2) if act_lay is not None else None
    if M:
        r["nodes_end"] = M[-1].get("Nodes")
        r["listeners_growth"] = (M[-1].get("JSEventListeners", 0) - M[min(len(M) - 1, 3)].get("JSEventListeners", 0)) if len(M) > 4 else 0
    r["shadow_nodes_end"] = max([d.get("shadowNodes", 0) for d in [t for t in tops if not t.get("part")][-1:]] or [0])

    # ---- «is it visibly doing something»: per agent from its first op to its turn's end
    gaps, covs, alive_gaps, done_ms = [], [], [], []
    glow_off = min([m["t"] for d in dumps for m in d.get("marks", []) if m["name"] == "glow" and not m["v"]] or [None]) if any(
        m["name"] == "glow" for d in dumps for m in d.get("marks", [])) else None
    for a in agents:
        t0 = min(o["t0"] for o in ops if o["agent"] == a)
        t1 = glow_off or done_at.get(a, raw["t_done"])
        ts = [s["t"] for s in samples if t0 <= s["t"] <= t1]
        vis = [s["t"] for s in samples if t0 <= s["t"] <= t1 and s["a"].get(a, {}).get("v")]
        alive = [s["t"] for s in samples if t0 <= s["t"] <= t1 and s["a"].get(a, {}).get("v") and (s["a"][a].get("an") or s["a"][a].get("ch"))]
        pts = [t0] + vis + [t1]
        gaps.append(max(b - x for x, b in zip(pts, pts[1:])))
        # by 100 ms slots: an agent seen in any of the tab's documents (the page or a frame) at that time is visible
        covs.append(len({int(t // 100) for t in vis}) / max(1, len({int(t // 100) for t in ts})))
        pts = [t0] + alive + [t1]
        alive_gaps.append(max(b - x for x, b in zip(pts, pts[1:])))
        if a in done_at and not glow_off:  # after the turn ended: how long it still looked busy (visible and not saying «готово»)
            busy = [s["t"] for s in samples if s["t"] > done_at[a] and s["a"].get(a, {}).get("v") and "готово" not in s["a"][a].get("txt", "")]
            done_ms.append((max(busy) - done_at[a]) if busy else 0)
    r["gap_ms"] = round(max(gaps)) if gaps else None
    r["coverage"] = round(min(covs), 3) if covs else None
    r["alive_gap_ms"] = round(max(alive_gaps)) if alive_gaps else None
    r["done_ms"] = round(max(done_ms)) if done_ms else None

    # ---- correctness
    checks = [c for d in dumps for c in d.get("checks", [])]
    bad = [c for c in checks if not c.get("skip") and c.get("ok") is False]
    r["checks"] = len([c for c in checks if not c.get("skip")])
    r["checks_bad"] = len(bad)
    r["checks_bad_list"] = [f'{c["op"]} {c.get("why", "")}' for c in bad][:8]
    false_ch, missed_ch = 0, 0
    for i, o in enumerate(ops):
        exp = (o.get("expect") or {}).get("change")
        if exp is None:
            continue
        nxt = next((p["q"] for p in ops[i + 1:] if p["agent"] == o["agent"]), o["t1"] + 3000)
        hit = any("изменилось" in s["a"].get(o["agent"], {}).get("lb", "") for s in samples if o["t1"] <= s["t"] <= min(nxt, o["t1"] + 3000))
        if exp is False and hit:
            false_ch += 1
            r.setdefault("false_change_ops", []).append(f'{o["op"]} {o["sel"]}')
        if exp is True and not hit:
            missed_ch += 1
    r["false_changes"], r["missed_changes"] = false_ch, missed_ch
    coll = 0
    for s in samples:
        ids = [k for k, v in s["a"].items() if v.get("tags")]
        hit = False
        for i in range(len(ids)):
            for j in range(i + 1, len(ids)):
                for p in s["a"][ids[i]]["tags"]:
                    for q in s["a"][ids[j]]["tags"]:
                        w = min(p["l"] + p["w"], q["l"] + q["w"]) - max(p["l"], q["l"])
                        h = min(p["t"] + p["h"], q["t"] + q["h"]) - max(p["t"], q["t"])
                        if w > 0 and h > 0 and w * h > 0.25 * min(p["w"] * p["h"], q["w"] * q["h"]):
                            hit = True
        coll += hit
    r["tag_collisions"] = coll
    # long thinking: the particle parks in the top-right dock (out of the page's way)
    dk = [(s, a) for s in samples for a, v in s["a"].items() if v.get("st") == "idle" and v.get("q", 0) > 6500 and v.get("pt")]
    away = [1 for s, a in dk if not (s["a"][a]["pt"]["l"] > s["a"][a].get("vw", 9999) - 70 and s["a"][a]["pt"]["t"] < 140)]
    r["dock_samples"], r["dock_bad"] = len(dk), len(away)
    # the cursor's colour is the agent's (the server's hue = the console tab's colour)
    bad_hue = set()
    for s in samples:
        for a, v in s["a"].items():
            want = next((x.get("hue") for x in LP.AGENTS.values() if x["id"] == a), None)
            if want is not None and v.get("hue") != want:
                bad_hue.add(a[:8])
    r["hue_bad"] = sorted(bad_hue)
    # the user's forwarded events fly into the receiving agent's cursor
    feed = [f for d in dumps for f in d.get("feed", [])]
    r["feed"] = len(feed)
    r["feed_ghost"] = sum(1 for f in feed if f.get("ghost"))
    heads = sorted([h for d in tops for h in d.get("heads", [])], key=lambda h: h[0])
    tele, last = 0, {}
    for t, a, x, y, mode in heads:
        p = last.get(a)
        if p and mode and p[3] and mode != "fly" and p[3] != "fly" and t - p[0] < 40 and ((x - p[1]) ** 2 + (y - p[2]) ** 2) ** 0.5 > 120:
            tele += 1
        last[a] = (t, x, y, mode)
    r["teleports"] = tele
    typed = [x for d in dumps for x in d.get("typed", [])]
    r["typed"] = len(typed)
    r["typed_bad"] = [x["sel"] for x in typed if not x["ok"]]
    r["typed_ms_max"] = max([x["ms"] for x in typed] or [0])
    r["typed_ms_avg"] = round(statistics.mean([x["ms"] for x in typed])) if typed else 0
    r["asserts_bad"] = [a["label"] for a in raw["asserts"] if not a["ok"]]
    r["errors"] = (raw["errors"] + [e for d in dumps for e in d.get("errors", [])])[:10]
    r["op_errors"] = [f'{o["op"]} {o["sel"]}: {o["error"]}' for o in ops if o.get("error")][:6]

    # ---- verdict
    nav = raw["slug"] in ("navigation", "reload-restore")
    if r["drop_pct"] > 10 or r["p95_ms"] > max(2.5 * refresh, 20):
        r["fail"].append("smooth")
    if r["gap_ms"] is None or r["gap_ms"] > (2500 if nav else 1000) or (r["coverage"] or 0) < (0.9 if nav else 0.95):
        r["fail"].append("visible")
    if r["alive_gap_ms"] is not None and r["alive_gap_ms"] > (3000 if nav else 2500):
        r["fail"].append("alive")
    if r["done_ms"] is not None and r["done_ms"] > 3000:
        r["fail"].append("done")
    if r["checks_bad"]:
        r["fail"].append("checks")
    if r["false_changes"]:
        r["fail"].append("false-change")
    if r["tag_collisions"] > 3:
        r["fail"].append("tags")
    if r["errors"] or r["op_errors"]:
        r["fail"].append("errors")
    if r["dock_bad"] > 0.05 * max(1, r["dock_samples"]):
        r["fail"].append("dock")
    if r["hue_bad"]:
        r["fail"].append("colour")
    if r["typed_bad"] or r["asserts_bad"]:
        r["fail"].append("values")
    # (listeners across documents: a navigation's old page is counted until it is collected, so not for nav scenarios)
    if r["shadow_nodes_end"] > 150 or (not nav and (r.get("listeners_growth") or 0) > 40):
        r["fail"].append("leak")
    r["pass"] = not r["fail"]
    return r


# ------------------------------------------------------------------------------------------ report
def write_flipbook(d, raw, r):
    fr = [f for _, f in raw["frames"]]
    ops = sorted([o for x in raw["dumps"] if x for o in x.get("ops", []) if o.get("t0")], key=lambda o: o["t0"])
    t0 = raw["frames"][0][0] if raw["frames"] else 0
    marks = [{"t": round((o["t0"] - t0) / 1000, 2), "op": o["op"], "sel": o["sel"], "agent": o["agent"][:4]} for o in ops]
    times = [round((t - t0) / 1000, 2) for t, _ in raw["frames"]]
    (d / "index.html").write_text(f"""<!doctype html><meta charset="utf-8"><title>{html.escape(raw['slug'])}</title>
<style>body{{font:13px system-ui;margin:16px;background:#111;color:#ddd}}img{{max-width:100%;border:1px solid #333;display:block}}
#bar{{display:flex;gap:8px;align-items:center;margin:8px 0}}input{{flex:1}}pre{{white-space:pre-wrap;color:#9a9}}</style>
<h2>{raw['id']:02d} {html.escape(raw['title'])}</h2><div id="bar"><button id="pp">▶</button><input type="range" id="sl" min="0" max="{max(0, len(fr) - 1)}" value="0"><span id="tt"></span></div>
<img id="im"><pre>{html.escape(json.dumps({k: v for k, v in r.items() if k != 'frames'}, ensure_ascii=False, indent=1))}</pre>
<script>const F={json.dumps(fr)},T={json.dumps(times)},M={json.dumps(marks, ensure_ascii=False)};let i=0,play=false;
const im=document.getElementById('im'),sl=document.getElementById('sl'),tt=document.getElementById('tt');
function show(){{if(!F.length)return;im.src='frames/'+F[i];sl.value=i;const t=T[i];const m=M.filter(x=>x.t<=t).pop();tt.textContent=t.toFixed(1)+' s '+(m?'· last op: '+m.agent+' '+m.op+' '+m.sel:'')}}
sl.oninput=()=>{{i=+sl.value;show()}};document.getElementById('pp').onclick=e=>{{play=!play;e.target.textContent=play?'❚❚':'▶'}};
setInterval(()=>{{if(play&&F.length){{i=(i+1)%F.length;show()}}}},1000/{RUN_ARGS.fps if RUN_ARGS else 5});show();</script>""", encoding="utf-8")


def fmt(v, unit=""):
    return "–" if v is None else f"{v}{unit}"


def write_report(results, label, baseline):
    base, bbench = {}, []
    bp = OUT / f"results-{baseline}.json" if baseline else None
    if bp and bp.exists():
        bj = json.loads(bp.read_text(encoding="utf-8"))
        base, bbench = {r["slug"]: r for r in bj["results"]}, bj.get("bench") or []
    cols = [("p95_ms", "p95 frame ms"), ("drop_pct", "dropped %"), ("gap_ms", "longest invisible ms"), ("coverage", "coverage"),
            ("alive_gap_ms", "longest static ms"), ("done_ms", "busy after done ms"), ("cpu_idle_extra_pct", "idle CPU +%"),
            ("checks_bad", "bad checks"), ("false_changes", "false «изменилось»"), ("tag_collisions", "tag collisions"), ("typed_ms_max", "max typing ms")]
    rows = []
    for r in results:
        b = base.get(r["slug"])
        thumbs = ""
        if r["frames"]:
            n = len(r["frames"])
            for k in (n // 5, n // 2, (4 * n) // 5):
                thumbs += f'<img loading="lazy" src="{r["id"]:02d}-{r["slug"]}/frames/{r["frames"][k][1]}">'
        cells = ""
        for k, _ in cols:
            v = fmt(r.get(k))
            if b is not None and b.get(k) != r.get(k):
                v = f'<s>{fmt(b.get(k))}</s> {v}'
            cells += f"<td>{v}</td>"
        st = "pass" if r["pass"] else "FAIL " + ", ".join(r["fail"])
        if b is not None:
            st += f'<div class="was">before: {"pass" if b["pass"] else "FAIL " + ", ".join(b["fail"])}</div>'
        det = html.escape("; ".join(r.get("checks_bad_list", []) + r.get("errors", []) + r.get("op_errors", []) + [f"typed wrong: {x}" for x in r.get("typed_bad", [])] + [f"assert: {x}" for x in r.get("asserts_bad", [])]))
        rows.append(f'<tr class="{"ok" if r["pass"] else "bad"}"><td>{r["id"]}</td><td><a href="{r["id"]:02d}-{r["slug"]}/index.html"><b>{html.escape(r["slug"])}</b></a>'
                    f'<div class="t">{html.escape(r["title"])}</div><div class="t">{r["vp"][0]}×{r["vp"][1]}@{r["dsf"]} · {r["ops"]} ops · {r["agents"]} agent(s)</div>'
                    f'<div class="d">{det}</div></td>{cells}<td>{st}</td><td class="th">{thumbs}</td></tr>')
    npass = sum(r["pass"] for r in results)
    agg = summary(results)
    aggb = summary(list(base.values())) if base else None
    head = "".join(f"<th>{h}</th>" for _, h in cols)
    bb = {x["slug"]: x for x in bbench}
    bench_rows = "".join(f'<tr><td>{x["slug"]} {x["vp"][0]}×{x["vp"][1]}</td><td>{x["page_pct"]}</td><td>{x["idle_pct"]}</td><td>{x["extra_pct"]}</td>'
                         f'<td>{bb.get(x["slug"], {}).get("extra_pct", "")}</td></tr>' for x in BENCH)
    sm = "".join(f"<tr><td>{k}</td><td>{fmt(aggb.get(k)) if aggb else ''}</td><td>{fmt(v)}</td></tr>" for k, v in agg.items())
    (OUT / "report.html").write_text(f"""<!doctype html><meta charset="utf-8"><title>Cursor lab report</title>
<style>body{{font:13px system-ui;margin:20px;color:#1f2328}}table{{border-collapse:collapse}}td,th{{border-bottom:1px solid #ddd;padding:5px 7px;vertical-align:top;text-align:left}}
th{{position:sticky;top:0;background:#f6f8fa;font-size:12px}}tr.bad td:nth-last-child(2){{color:#cf222e;font-weight:600}}tr.ok td:nth-last-child(2){{color:#1a7f37}}
.t{{color:#57606a;font-size:12px}}.d{{color:#cf222e;font-size:11px;max-width:420px}}.th img{{height:90px;margin-right:4px;border:1px solid #ccc}}s{{color:#999}}.was{{color:#999;font-weight:400;font-size:11px}}</style>
<h1>Agent cursor lab — {html.escape(label)}</h1><p>{npass} / {len(results)} scenarios pass. Generated {time.strftime('%Y-%m-%d %H:%M')}.
{'Compared with <b>' + html.escape(baseline) + '</b> (struck-through = before).' if base else ''} Click a scenario for its flip-book.</p>
<table><tr><th>metric (all scenarios)</th><th>before</th><th>now</th></tr>{sm}</table><br>
<table><tr><th>idle CPU bench (no probes, 6 s)</th><th>page alone %</th><th>with the thinking particle %</th><th>extra %</th><th>before: extra %</th></tr>{bench_rows}</table><br>
<table><tr><th>#</th><th>scenario</th>{head}<th>verdict</th><th>frames</th></tr>{''.join(rows)}</table>""", encoding="utf-8")


def summary(results):
    def vals(k):
        return [r[k] for r in results if r.get(k) is not None]
    out = {"pass": f'{sum(r["pass"] for r in results)}/{len(results)}'}
    for k, f in (("p95_ms", max), ("drop_pct", max), ("gap_ms", max), ("coverage", min), ("alive_gap_ms", max), ("done_ms", max),
                 ("cpu_idle_extra_pct", max), ("teleports", sum), ("checks_bad", sum), ("false_changes", sum), ("tag_collisions", sum), ("typed_ms_max", max)):
        v = vals(k)
        out[f"{k} ({f.__name__})"] = round(f(v), 3) if v else None
    for k in ("p95_ms", "drop_pct", "gap_ms", "coverage"):
        v = vals(k)
        out[f"{k} (median)"] = round(statistics.median(v), 3) if v else None
    return out


RUN_ARGS = None
BENCH = []


async def cpu_bench(browser, base, sids=(7, 37, 39)):
    """Idle CPU of the thinking particle, without the lab's probes: renderer main-thread time over 6 s with no
    cursor, then over 6 s with the particle up (after one op), on a quiet, a dense and a 4K page."""
    out = []
    for sid in sids:
        s = LP.SCENARIOS[sid - 1]
        ctx = await browser.new_context(viewport={"width": s["vp"][0], "height": s["vp"][1]}, device_scale_factor=s["dsf"])
        page = await ctx.new_page()
        cdp = await ctx.new_cdp_session(page)
        await cdp.send("Performance.enable")
        await page.goto(f"{base}/p/{sid}?sc=bench{sid}&noprobe=1")
        await ready(page)

        async def task_ms():
            m = await cdp.send("Performance.getMetrics")
            return {x["name"]: x["value"] for x in m["metrics"]}["TaskDuration"] * 1000
        await asyncio.sleep(1.5)
        a = await task_ms()
        await asyncio.sleep(6)
        b = await task_ms()
        await page.evaluate("c => lab.exec(c)", {"op": "text", "selector": "h1, h2, input, td, button", "agent": LP.AGENTS["A"]})
        await asyncio.sleep(3.5)
        c = await task_ms()
        await asyncio.sleep(6)
        d = await task_ms()
        st = await page.evaluate("[...lab.C.acCursors.values()].map(c => c.state).join(',')")
        out.append({"slug": s["slug"], "vp": s["vp"], "page_pct": round((b - a) / 60, 2), "idle_pct": round((d - c) / 60, 2),
                    "extra_pct": round((d - c - (b - a)) / 60, 2), "state": st})
        print("idle cpu", out[-1], flush=True)
        await ctx.close()
    return out


async def main_async(args):
    from playwright.async_api import async_playwright
    scns = LP.SCENARIOS
    if args.quick:
        scns = [s for s in scns if s["quick"]]
    if args.k:
        keys = args.k.split(",")
        scns = [s for s in scns if any(k in s["slug"] for k in keys)]
    STATE["scn"] = {s["id"]: s for s in LP.SCENARIOS}
    srv = serve(args.port)
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    results = []
    async with async_playwright() as p:
        kw = {}
        try:
            browser = await p.chromium.launch()
        except Exception:
            kw["executable_path"] = browser_exe()
            browser = await p.chromium.launch(**kw)
        sem = asyncio.Semaphore(args.j)

        async def one(s):
            async with sem:
                t = time.time()
                try:
                    r = await play(browser, s, base, args)
                except Exception as e:  # noqa: BLE001
                    r = {"id": s["id"], "slug": s["slug"], "title": s["title"], "vp": s["vp"], "dsf": s["dsf"], "frames": [], "ops": 0, "agents": 0,
                         "pass": False, "fail": ["crash"], "errors": [repr(e)]}
                print(f'{r["id"]:2} {r["slug"]:24} {"pass" if r["pass"] else "FAIL " + ",".join(r["fail"]):34} '
                      f'p95 {fmt(r.get("p95_ms"))} drop {fmt(r.get("drop_pct"))}% gap {fmt(r.get("gap_ms"))} cov {fmt(r.get("coverage"))} '
                      f'static {fmt(r.get("alive_gap_ms"))} done {fmt(r.get("done_ms"))} ({time.time() - t:.0f} s)', flush=True)
                results.append(r)
        await asyncio.gather(*(one(s) for s in scns))
        if not args.no_bench:
            BENCH.extend(await cpu_bench(browser, base))
        await browser.close()
    srv.shutdown()
    results.sort(key=lambda r: r["id"])
    return results


def main():
    global RUN_ARGS
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser()
    ap.add_argument("--quick", action="store_true")
    ap.add_argument("-k", default="")
    ap.add_argument("-j", type=int, default=4)
    ap.add_argument("--scale", type=float, default=None)
    ap.add_argument("--tail", type=float, default=7.0)
    ap.add_argument("--label", default="")
    ap.add_argument("--baseline", default="baseline")
    ap.add_argument("--no-frames", action="store_true")
    ap.add_argument("--no-bench", action="store_true")
    ap.add_argument("--fps", type=float, default=5)
    ap.add_argument("--port", type=int, default=0)
    args = RUN_ARGS = ap.parse_args()
    if args.scale is None:
        args.scale = 0.3 if args.quick else 1.0
    args.label = args.label or ("quick" if args.quick else "current")
    OUT.mkdir(parents=True, exist_ok=True)
    STATE["agent"] = build_agent()
    STATE["react"] = build_react()
    t = time.time()
    results = asyncio.run(main_async(args))
    (OUT / f"results-{args.label}.json").write_text(json.dumps({"label": args.label, "at": time.strftime("%Y-%m-%d %H:%M"), "scale": args.scale, "bench": BENCH,
                                                                "results": [{k: v for k, v in r.items()} for r in results]}, ensure_ascii=False, indent=1), encoding="utf-8")
    write_report(results, args.label, args.baseline if args.baseline != args.label else "")
    n = sum(r["pass"] for r in results)
    print(f"{n}/{len(results)} pass in {time.time() - t:.0f} s · report: {OUT / 'report.html'}")
    print(json.dumps(summary(results), ensure_ascii=False))
    sys.exit(0 if n == len(results) else 1)


if __name__ == "__main__":
    main()
