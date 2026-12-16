// Built from extension/src/ by `npm run build:ext`: edit the sources, not this file.
(() => {
  // extension/src/core.js
  var IS_TOP = (() => {
    try {
      return window.top === window.self;
    } catch (e) {
      return false;
    }
  })();
  var IS_FILE = location.protocol === "file:";
  var ELITRA_ID = "elitra-console";
  var rand = () => Math.random().toString(36).slice(2, 8);
  var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  var clip = (s, n) => {
    s = String(s == null ? "" : s);
    return s.length > n ? s.slice(0, n - 1) + "…" : s;
  };
  var squash = (s) => String(s || "").replace(/\s+/g, " ").trim();
  var S = {
    tab: "",
    shared: false,
    busy: false,
    leaving: false,
    frame: IS_TOP ? "top" : "f" + rand(),
    page: rand(),
    done: [],
    wasDown: false,
    status: "off",
    extra: "",
    note: "",
    noteTimer: null,
    console: false,
    // the console was opened in this browser tab (bg keeps it): only then a page loads it
    plain: false,
    // the console could not be loaded: the badge shows its own controls
    noScripts: false,
    // «Разрешить пользовательские скрипты» is off: page scripts (and the console) cannot run
    view: {},
    // this tab's own console view (every console key but sharedKeys(): place, open, view)
    away: "",
    // away.js
    bind: null
    // the Claude session this tab is bound to: {id, label} (id '' = the main one), null = none
  };
  var booted = {};
  booted.ready = new Promise((r) => {
    booted.done = r;
  });
  var life = new AbortController();
  var timers = [];
  var enders = [];
  var alive = () => {
    try {
      return !!chrome.runtime.id;
    } catch (e) {
      return false;
    }
  };
  var on = (target, type, fn, opt) => target.addEventListener(type, fn, Object.assign({}, typeof opt === "object" ? opt : { capture: !!opt }, { signal: life.signal }));
  var every = (ms, fn) => {
    timers.push(setInterval(fn, ms));
  };
  var onStop = (fn) => {
    enders.push(fn);
  };
  var stopped = () => life.signal.aborted;
  function stop() {
    if (stopped()) return;
    life.abort();
    timers.forEach(clearInterval);
    for (const fn of enders) try {
      fn();
    } catch (e) {
    }
  }

  // extension/src/away.js
  var hidden = () => document.visibilityState === "hidden" || S.away === "hidden";
  var fns = [];
  var onHidden = (fn) => {
    fns.push(fn);
    on(document, "visibilitychange", fn);
  };
  function setAway(v) {
    if (v === S.away) return;
    S.away = v;
    if (IS_TOP) {
      const root = document.documentElement;
      if (v) root.setAttribute("data-cb-away", v);
      else root.removeAttribute("data-cb-away");
      window.dispatchEvent(new CustomEvent("cb-away"));
    }
    for (const fn of fns) fn();
  }
  for (const t of ["pointerdown", "pointermove", "keydown"]) on(window, t, (e) => {
    if (S.away === "hidden" && e.isTrusted) setAway("blurred");
  }, { capture: true, passive: true });

  // extension/src/rpc.js
  async function bg(cmd, args) {
    if (!alive()) throw new Error("расширение перезагружено: обнови страницу");
    const r = await chrome.runtime.sendMessage(Object.assign({ cmd }, args));
    if (!r) throw new Error("расширение не ответило");
    if (!r.ok) throw new Error(r.error);
    return r.data;
  }
  var api = (method, path, data, timeout = 15e3) => bg("bridge", { method, path, data, timeout }).catch(() => null);
  var DEFAULTS = { scripts: { rev: "", list: [] }, css: {}, values: {}, console: {}, glow: true, launcher: null, menu: null };
  var kv = Object.assign({}, DEFAULTS);
  var watchers = [];
  var loadKv = async () => {
    Object.assign(kv, await chrome.storage.local.get(DEFAULTS));
  };
  var kvGet = (k) => kv[k];
  var kvSet = (k, v) => {
    kv[k] = v;
    return chrome.storage.local.set({ [k]: v }).catch(() => {
    });
  };
  var onKv = (k, fn) => {
    watchers.push([k, fn]);
  };
  var kvChanged = (changes, area) => {
    if (area !== "local") return;
    for (const [k, c] of Object.entries(changes)) {
      if (!(k in DEFAULTS)) continue;
      const v = c.newValue === void 0 ? DEFAULTS[k] : c.newValue;
      if (JSON.stringify(v) === JSON.stringify(kv[k])) continue;
      kv[k] = v;
      for (const [key, fn] of watchers) if (key === k) fn(v);
    }
  };

  // extension/src/cursor.js
  var AC = {
    FLY_MIN: 350,
    FLY_MAX: 600,
    FLY_PX: 0.3,
    // flight: 350 ms + 0.3 ms per px, at most 600 ms
    BEND: 0.22,
    BEND_MAX: 120,
    // the curve bulges sideways by 22% of the distance, at most 120 px
    IDLE_MS: 400,
    FADE_MS: 75e3,
    // no op for 0.4 s: particle; for 75 s (no turn signal): gone
    BUSY_MAX: 15 * 6e4,
    DONE_MS: 2600,
    // the session's turn still going: kept up to 15 min; turn over: «готово» 2.6 s
    TURN_POLL: 1500,
    // ask the bridge for the sessions' turn state every 1.5 s (while a cursor is up)
    WATCH_MS: 1800,
    FLY_GAP: 400,
    // page changes are watched 1.8 s after an op; one flight per 400 ms
    SCAN_MS: 950,
    TRAIL: 9,
    TRAIL_LEN: 0.32,
    // the read sweep; the comet trail: points, length (share of the path)
    MIN_AREA: 64,
    NEAR: 24,
    BIG: 0.6,
    // changes: smaller ignored, closer merged, bigger share of the screen = sweep
    NOISE_MS: 2e4,
    // an element that changed by itself twice within 20 s is the page's noise
    HUE: 214,
    // no agent id: the old blue
    HOLD: 4,
    HOLD_MAX: 30,
    HOVER_WAIT: 1e3,
    // hover: the frame stays `hold` s (default / max); changes watched 1 s
    MORPH_PX: 380,
    MORPH_MIN: 170,
    MORPH_MAX: 320,
    // the frame slides to a place at most 380 px away, in 170-320 ms
    BURST_MS: 700,
    SAT_MAX: 4,
    // ops of one session < 0.7 s apart: one burst; at most 4 satellites
    TYPE_CPS: 60,
    TYPE_MAX: 1500,
    TYPE_VISIBLE: 54,
    TYPE_TAIL: 10,
    // typing: ~60 chars/s, ≤1.5 s a field; long texts:
    TYPE_TAIL_MS: 45,
    //   the first 54 chars one by one, the rest in 10 growing chunks 45 ms apart
    DOCK_MS: 400,
    FLOAT_MS: 900,
    // 0.4 s after the op (was 5 s): the particle floats (0.9 s) to the top-right dock
    TIP_MS: 150
    // the mouse rests on a particle / caption: its card after 150 ms
  };
  function acHue(id) {
    if (!id) return AC.HUE;
    let h = 2166136261;
    for (const ch of String(id)) {
      h ^= ch.codePointAt(0);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h % 360;
  }
  function acPickHue(id, used) {
    let h = acHue(id);
    const close = (u) => Math.min(Math.abs(u - h), 360 - Math.abs(u - h)) < 40;
    for (let i = 0; i < 8 && (used || []).some(close); i++) h = Math.round(h + 137.508) % 360;
    return h;
  }
  function acAgentHue(agent, used) {
    const h = agent && agent.hue !== void 0 && agent.hue !== null && agent.hue !== "" ? Number(agent.hue) : NaN;
    return Number.isInteger(h) && h >= 0 && h < 360 ? h : acPickHue(agent && agent.id, used);
  }
  function acEase(t) {
    t = Math.min(1, Math.max(0, t));
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
  function acEaseOut(t) {
    t = Math.min(1, Math.max(0, t));
    return 1 - Math.pow(1 - t, 3);
  }
  function acDist(a, b) {
    return Math.hypot(b.x - a.x, b.y - a.y);
  }
  function acFlightMs(a, b) {
    return Math.round(Math.min(AC.FLY_MAX, AC.FLY_MIN + acDist(a, b) * AC.FLY_PX));
  }
  function acControl(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
    const off = Math.min(AC.BEND_MAX, d * AC.BEND) * (dx >= 0 ? -1 : 1);
    return { x: (a.x + b.x) / 2 - dy / d * off, y: (a.y + b.y) / 2 + dx / d * off };
  }
  function acControlV(a, b, v, ms) {
    if (!v || !(Math.hypot(v.x, v.y) > 0.05)) return acControl(a, b);
    let x = v.x * ms / 6, y = v.y * ms / 6;
    const len = Math.hypot(x, y), max = 0.8 * acDist(a, b);
    if (len > max) {
      x *= max / len;
      y *= max / len;
    }
    return { x: a.x + x, y: a.y + y };
  }
  function acPoint(a, c, b, t) {
    const u = 1 - t;
    return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
  }
  function acTrail(a, c, b, p) {
    const out = [];
    for (let i = 0; i < AC.TRAIL; i++) out.push(acPoint(a, c, b, Math.max(0, p - AC.TRAIL_LEN * i / (AC.TRAIL - 1))));
    return out;
  }
  function acMorphMs(a, b) {
    return Math.round(Math.min(AC.MORPH_MAX, Math.max(AC.MORPH_MIN, 140 + acDist(a, b) * 0.45)));
  }
  function acLerpRect(a, b, p) {
    return { l: a.l + (b.l - a.l) * p, t: a.t + (b.t - a.t) * p, w: a.w + (b.w - a.w) * p, h: a.h + (b.h - a.h) * p, out: b.out };
  }
  function acPhase(now, s) {
    if (s.busy || now < (s.holdUntil || 0)) return "active";
    const quiet = now - Math.max(s.endAt || 0, s.changeAt || 0);
    if (quiet < AC.IDLE_MS) return "active";
    if (s.turn === "done") return now - (s.doneAt || now) < AC.DONE_MS ? "done" : "gone";
    return quiet < (s.turn === "busy" ? AC.BUSY_MAX : AC.FADE_MS) ? "idle" : "gone";
  }
  function acAgo(ms) {
    const s = Math.max(0, Math.floor(ms / 1e3));
    return s < 60 ? s + " с" : Math.floor(s / 60) + " мин " + String(s % 60).padStart(2, "0") + " с";
  }
  var AC_GLYPH = {
    fill: "✎",
    type: "✎",
    click: "◉",
    select: "▾",
    check: "☑",
    radio: "◉",
    hover: "☞",
    snapshot: "◎",
    text: "◎",
    scroll: "↕",
    eval: "⚙",
    script: "⚙",
    upload: "⇪",
    navigate: "➜"
  };
  function acIdleTag(name, phase, quietMs, glyphs) {
    const who = name ? name + " · " : "", g = (glyphs || []).slice(-5).join("");
    if (phase === "done") return who + "готово ✓";
    return who + "думает " + acAgo(quietMs) + (g ? " · " + g : "");
  }
  function acBurst(now, s) {
    return !!s.endAt && now - s.endAt < AC.BURST_MS;
  }
  function acTypePlan(n, rnd) {
    const r = typeof rnd === "function" ? rnd : Math.random, steps = [];
    if (!(n > 0)) return steps;
    const vis = n > AC.TYPE_VISIBLE + AC.TYPE_TAIL ? AC.TYPE_VISIBLE : n;
    for (let k = 1; k <= vis; k++) steps.push({ k, d: k === 1 ? 0 : 1e3 / AC.TYPE_CPS * (0.7 + 0.6 * r()) });
    for (let i = 1, rest = n - vis; rest > 0 && i <= AC.TYPE_TAIL; i++) steps.push({ k: vis + Math.round(rest * (i / AC.TYPE_TAIL) ** 1.6), d: AC.TYPE_TAIL_MS });
    const tot = steps.reduce((a, x) => a + x.d, 0);
    if (tot > AC.TYPE_MAX) for (const x of steps) x.d *= AC.TYPE_MAX / tot;
    return steps.filter((x, i) => i === 0 || x.k > steps[i - 1].k);
  }
  function acCanFly(now, last) {
    return now - (last || 0) >= AC.FLY_GAP;
  }
  function acCenter(r) {
    return { x: r.l + r.w / 2, y: r.t + r.h / 2 };
  }
  function acArea(r) {
    return r ? Math.max(0, r.w) * Math.max(0, r.h) : 0;
  }
  function acClip(r, vw, vh) {
    const l = Math.max(0, r.l), t = Math.max(0, r.t), rr = Math.min(vw, r.l + r.w), b = Math.min(vh, r.t + r.h);
    return rr > l && b > t ? { l, t, w: rr - l, h: b - t } : null;
  }
  function acMeet(a, b) {
    const l = Math.max(a.l, b.l), t = Math.max(a.t, b.t), r = Math.min(a.l + a.w, b.l + b.w), bo = Math.min(a.t + a.h, b.t + b.h);
    return r > l && bo > t ? { l, t, w: r - l, h: bo - t } : null;
  }
  function acUnion(a, b) {
    const l = Math.min(a.l, b.l), t = Math.min(a.t, b.t);
    return { l, t, w: Math.max(a.l + a.w, b.l + b.w) - l, h: Math.max(a.t + a.h, b.t + b.h) - t };
  }
  function acOverlap(a, b) {
    const w = Math.min(a.l + a.w, b.l + b.w) - Math.max(a.l, b.l), h = Math.min(a.t + a.h, b.t + b.h) - Math.max(a.t, b.t);
    return w > 0 && h > 0 ? w * h : 0;
  }
  function acNear(a, b, g) {
    return a.l - g < b.l + b.w && b.l - g < a.l + a.w && a.t - g < b.t + b.h && b.t - g < a.t + a.h;
  }
  function acCluster(rects, vw, vh) {
    const groups = [];
    rects.forEach((r0, i) => {
      const r = r0 && acClip(r0, vw, vh);
      if (!r || r.w < 4 || r.h < 4 || acArea(r) < AC.MIN_AREA) return;
      let g = { rect: r, idx: [i] }, k;
      while ((k = groups.findIndex((o) => acNear(o.rect, g.rect, AC.NEAR))) >= 0) {
        g = { rect: acUnion(groups[k].rect, g.rect), idx: groups[k].idx.concat(g.idx) };
        groups.splice(k, 1);
      }
      groups.push(g);
    });
    return groups.reduce((best, g) => !best || acArea(g.rect) > acArea(best.rect) ? g : best, null);
  }
  function acEcho(r, places) {
    const n = AC.NEAR;
    return (places || []).some((p) => p && acOverlap(r, { l: p.l - n, t: p.t - n, w: p.w + 2 * n, h: p.h + 2 * n }) >= 0.8 * acArea(r));
  }
  function acNoiseNext(rec, now) {
    if (!rec) return { n: 1, at: now };
    if (now - rec.at < 250) return rec;
    return { n: now - rec.at < AC.NOISE_MS ? rec.n + 1 : 1, at: now };
  }
  function acIsNoise(rec, now) {
    return !!rec && rec.n >= 2 && now - rec.at < AC.NOISE_MS;
  }
  function acDockPos(vw, vh, slot, obs) {
    const k = slot || 0;
    let x = vw - 18, y = 20 + k * 26;
    for (let i = 0; i < 6; i++) {
      const box2 = { l: x - 230, t: y - 12, w: 244, h: 24 }, o = (obs || []).find((r) => r && acOverlap(box2, r) > 0);
      if (!o) break;
      if (o.t + o.h < vh * 0.6) y = o.t + o.h + 16 + k * 26;
      else x = o.l - 16;
    }
    return { x: Math.min(vw - 12, Math.max(12, x)), y: Math.min(vh - 12, Math.max(12, y)) };
  }
  function acRest(r, vw, vh, slot) {
    return { x: Math.min(vw - 12, Math.max(12, r.l + r.w + 8 + (slot || 0) * 16)), y: Math.min(vh - 12, Math.max(12, r.t - 8)) };
  }
  function acShown(r, vw, vh, box2) {
    const B = box2 && acClip(box2, vw, vh) || { l: 0, t: 0, w: vw, h: vh }, bl = B.l, bt = B.t, br = B.l + B.w, bb = B.t + B.h;
    if (r.l + r.w < bl || r.t + r.h < bt || r.l > br || r.t > bb) {
      const out = r.t + r.h < bt ? "up" : r.t > bb ? "down" : r.l > br ? "right" : "left";
      return { l: Math.max(bl, Math.min(Math.max(r.l, bl + 6), br - 46)), t: Math.max(bt, Math.min(Math.max(r.t, bt + 6), bb - 26)), w: 40, h: 20, out };
    }
    if (r.w < 8 || r.h < 8) return { l: r.l - 2, t: r.t - 2, w: Math.max(r.w, 8) + 4, h: Math.max(r.h, 8) + 4, out: "" };
    const l = Math.max(r.l, bl + 3), t = Math.max(r.t, bt + 3);
    return { l, t, w: Math.max(8, Math.min(r.l + r.w, br - 3) - l), h: Math.max(8, Math.min(r.t + r.h, bb - 3) - t), out: "" };
  }
  function acHoldMs(hold) {
    const s = hold === void 0 || hold === null || hold === "" ? NaN : Number(hold);
    return Math.round(1e3 * (Number.isFinite(s) ? Math.min(AC.HOLD_MAX, Math.max(0, s)) : AC.HOLD));
  }
  function acAim(r, vw, vh) {
    return acCenter(acClip(r, vw, vh) || r);
  }
  function acHoverChains(aPath, bPath) {
    const a = aPath || [], b = bPath || [], inA = new Set(a), inB = new Set(b);
    return { leave: a.filter((e) => !inB.has(e)), enter: b.filter((e) => !inA.has(e)).reverse() };
  }
  var AC_FONT = "system-ui,-apple-system,Segoe UI,sans-serif";
  var AC_CSS = [
    ".c{--h:214;--c:hsl(var(--h) 92% 58%);--g:hsl(var(--h) 92% 58% / .5);position:fixed;left:0;top:0;width:0;height:0;pointer-events:none}",
    ".fr,.sat{position:fixed;left:0;top:0;box-sizing:border-box;border:2px solid var(--c);border-radius:7px;opacity:0;",
    "box-shadow:0 0 0 3px hsl(var(--h) 92% 58% / .22),0 0 18px 3px var(--g);will-change:transform,translate,opacity}",
    ".sat{border-width:1.5px;border-style:dashed;box-shadow:0 0 0 2px hsl(var(--h) 92% 58% / .16),0 0 10px 1px var(--g);opacity:.85}",
    ".sat i{position:absolute;right:-7px;top:-7px;min-width:14px;height:14px;border-radius:7px;background:var(--c);color:#fff;",
    "font:700 9px/14px " + AC_FONT + ";font-style:normal;text-align:center;box-shadow:0 0 0 1.5px #fff}",
    ".lb{position:absolute;left:-2px;bottom:100%;margin-bottom:4px;white-space:nowrap;font:600 11px/1.35 " + AC_FONT + ";color:#fff;",
    "background:hsl(var(--h) 80% 34%);padding:1px 6px;border-radius:4px;box-shadow:0 0 0 1px rgba(255,255,255,.55),0 1px 4px rgba(0,0,0,.35)}",
    ".lb.u{bottom:auto;top:100%;margin:4px 0 0}",
    ".lb b{font-weight:500;opacity:.85;margin-right:5px}.lb i{font-style:normal;font-weight:500;opacity:.7;margin-left:5px}",
    ".pu{position:absolute;inset:-2px;border:2px solid var(--c);border-radius:8px;opacity:0}",
    ".hd{position:fixed;left:0;top:0;width:0;height:0;opacity:0;transition:opacity .25s ease;will-change:transform,opacity}",
    ".hd.fly,.hd.dot,.hd.done{opacity:1}.hd.idle{opacity:.9}",
    ".pt{position:absolute;left:-6px;top:-6px;width:12px;height:12px;border-radius:50%;",
    "background:radial-gradient(circle,#fff 0 22%,var(--c) 52%,hsl(var(--h) 92% 58% / 0) 74%);box-shadow:0 0 0 1px rgba(255,255,255,.35),0 0 14px 4px var(--g)}",
    ".hd.idle .pt{animation:acf 3.4s ease-in-out infinite}",
    ".ob{position:absolute;left:-11px;top:-11px;width:22px;height:22px;box-sizing:border-box;border-radius:50%;opacity:0;",
    "border:1.5px solid hsl(var(--h) 92% 62% / .9);border-right-color:transparent;border-bottom-color:transparent;transition:opacity .3s ease}",
    ".hd.idle .ob{opacity:1;animation:acr 1.4s linear infinite}",
    ".rp{position:absolute;left:-9px;top:-9px;width:18px;height:18px;box-sizing:border-box;border:2px solid var(--c);border-radius:50%;opacity:0}",
    ".nm{position:absolute;left:15px;top:-8px;white-space:nowrap;font:600 10px/1.3 " + AC_FONT + ";color:#fff;",
    "background:hsl(var(--h) 70% 26%);padding:0 5px;border-radius:3px;opacity:0;transition:opacity .25s ease;box-shadow:0 0 0 1px rgba(255,255,255,.5)}",
    ".nm.l{left:auto;right:15px}.hd.dot .nm,.hd.idle .nm,.hd.done .nm{opacity:1}.nm:empty{display:none}",
    ".tr,.tt{position:fixed;left:0;top:0;width:100vw;height:100vh;overflow:visible;opacity:0}",
    ".tr line{stroke:var(--c);stroke-linecap:round}",
    ".tt{opacity:1}.tt path{fill:none;stroke:var(--c);stroke-width:1.5;stroke-opacity:.75;stroke-dasharray:5 5;stroke-linecap:round;animation:acd .6s linear infinite}",
    ".sc{position:fixed;left:0;top:0;width:100vw;height:84px;opacity:0;",
    "background:linear-gradient(hsl(var(--h) 92% 60% / 0),hsl(var(--h) 92% 60% / .16));",
    "border-bottom:2px solid hsl(var(--h) 92% 60% / .75);box-shadow:0 6px 16px -6px var(--g)}",
    ".sc.rm{left:3px;top:3px;width:calc(100vw - 6px);height:calc(100vh - 6px);box-sizing:border-box;background:none;",
    "border:2px solid hsl(var(--h) 92% 60% / .6);border-radius:8px;box-shadow:none}",
    ".fr.hv{border-radius:9px}",
    '.fr.hv::before{content:"";position:absolute;inset:-2px;border-radius:9px;animation:acpu 1.8s ease-out infinite}',
    ".ar{position:absolute;left:50%;top:50%;width:16px;height:22px;display:none;overflow:visible;filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))}",
    ".fr.hv .ar{display:block}.ar path{fill:var(--c);stroke:#fff;stroke-width:1.4;stroke-linejoin:round}",
    "@keyframes acpu{0%{box-shadow:0 0 0 0 hsl(var(--h) 92% 58% / .55)}100%{box-shadow:0 0 0 12px hsl(var(--h) 92% 58% / 0)}}",
    "@keyframes acf{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(0,-4px) scale(1.22)}}",
    "@keyframes acr{to{transform:rotate(360deg)}}@keyframes acd{to{stroke-dashoffset:-10}}",
    ".uf{position:fixed;left:-4px;top:-4px;width:8px;height:8px;border-radius:50%;background:#fff;opacity:0;will-change:transform,opacity;",
    "box-shadow:0 0 0 1.5px rgba(40,44,52,.45),0 0 8px 2px rgba(255,255,255,.85)}",
    ".gh{position:fixed;left:-8px;top:-8px;width:16px;height:16px;box-sizing:border-box;border-radius:50%;border:2px solid var(--c);opacity:0;",
    "box-shadow:0 0 10px 2px var(--g)}",
    ".tip{position:fixed;left:0;top:0;max-width:340px;padding:7px 10px 8px;border-radius:9px;background:rgba(22,24,30,.95);color:#eef1f6;",
    "font:12px/1.4 " + AC_FONT + ";border:1px solid hsl(var(--h) 92% 58% / .85);box-shadow:0 8px 24px rgba(0,0,0,.35);opacity:0;",
    "transition:opacity .15s ease;white-space:normal;overflow-wrap:anywhere}",
    ".tip.on{opacity:1}.tip b{display:flex;align-items:center;gap:6px;font-weight:600;color:#fff}",
    '.tip b::before{content:"";flex:none;width:9px;height:9px;border-radius:50%;background:var(--c);box-shadow:0 0 6px var(--g)}',
    ".tip div{color:#c9d1dc;margin-top:3px}.tip .tk{color:#fff;margin-top:5px}",
    "@media (prefers-reduced-motion:reduce){.hd.idle .pt,.hd.idle .ob,.tt path{animation:none}.hd,.nm,.ob{transition:none}.fr.hv::before{animation:none}}"
  ].join("");
  var AC_KEY = "cbCursor";
  var AC_SKIP = "[data-cb-glow],[data-cb-badge],[data-cb-scripts]";
  var AC_TAGS = /^(SCRIPT|STYLE|LINK|META|NOSCRIPT|TEMPLATE|BR)$/;
  var AC_CHANGE_OPS = /^(click|fill|type|select|check|radio|eval|script)$/;
  var AC_ARROWS = { up: "↑ ", down: "↓ ", left: "← ", right: "→ " };
  var SVGNS = "http://www.w3.org/2000/svg";
  var acCursors = /* @__PURE__ */ new Map();
  var acHost = null;
  var acRoot = null;
  var acCur = null;
  var acRaf = 0;
  var acTimer = 0;
  var acDirty = false;
  var glowHidden = false;
  var acObs = null;
  var acObsOn = false;
  var acW = null;
  var acOp = null;
  var acNoise = /* @__PURE__ */ new WeakMap();
  var acTopSig = "";
  var acTurnAt = 0;
  var acTurnBusy = false;
  var acTurnOff = false;
  var glowOn = () => {
    return kvGet("glow") !== false;
  };
  var acReduced = () => {
    try {
      return matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (e) {
      return false;
    }
  };
  var acVw = () => document.documentElement.clientWidth;
  var acVh = () => document.documentElement.clientHeight;
  function acEnsureHost() {
    const de = document.documentElement;
    if (!de) return false;
    if (!acHost) {
      acHost = document.createElement("div");
      acHost.setAttribute("data-cb-glow", "");
      acHost.setAttribute("popover", "manual");
      acHost.style.cssText = "all:initial;position:fixed;left:0;top:0;width:0;height:0;margin:0;padding:0;border:0;overflow:visible;background:transparent;z-index:2147483646;pointer-events:none;will-change:transform;";
      acRoot = acHost.attachShadow({ mode: "closed" });
      const st = document.createElement("style");
      st.textContent = AC_CSS;
      acRoot.appendChild(st);
      const moved = () => {
        acDirty = true;
        acLoop();
      };
      on(window, "scroll", moved, { capture: true, passive: true });
      on(window, "resize", moved, { passive: true });
      on(document, "toggle", () => acTop(), { capture: true, passive: true });
      on(document, "fullscreenchange", () => acTop(), { passive: true });
      on(document, "pointermove", acOnPtr, { capture: true, passive: true });
      on(document, "pointerout", (e) => {
        if (!e.relatedTarget) {
          acPtr = null;
          acTipFor(null);
        }
      }, { capture: true, passive: true });
    }
    if (acHost.parentNode !== de) {
      de.appendChild(acHost);
      acTopSig = "";
    }
    acHost.style.visibility = glowHidden ? "hidden" : "";
    acTop();
    return true;
  }
  function acTop() {
    if (!acHost || typeof acHost.showPopover !== "function" || !acHost.isConnected) return;
    let sig = "";
    try {
      const o = [...document.querySelectorAll(":modal, :popover-open")].filter((e) => e !== acHost);
      sig = o.length + ":" + (o.length ? o[o.length - 1].tagName + (o[o.length - 1].id || "") : "") + (document.fullscreenElement ? ":f" : "");
      const open = acHost.matches(":popover-open");
      if (open && sig === acTopSig) return;
      acTopSig = sig;
      if (open && (o.length || document.fullscreenElement)) acHost.hidePopover();
      if (!acHost.matches(":popover-open")) acHost.showPopover();
    } catch (e) {
    }
  }
  function acMake(id, name, hue) {
    const mk = (cls, parent, tag) => {
      const e = document.createElement(tag || "div");
      e.className = cls;
      parent.appendChild(e);
      return e;
    };
    const root = document.createElement("div");
    root.className = "c";
    root.style.setProperty("--h", String(hue));
    const tr = document.createElementNS(SVGNS, "svg"), tt = document.createElementNS(SVGNS, "svg");
    tr.setAttribute("class", "tr");
    tt.setAttribute("class", "tt");
    const lines = [];
    for (let i = 0; i < AC.TRAIL - 1; i++) {
      const l = document.createElementNS(SVGNS, "line"), k = 1 - i / (AC.TRAIL - 1);
      l.setAttribute("stroke-width", String(1 + 4 * k));
      l.setAttribute("stroke-opacity", String(0.08 + 0.7 * k));
      tr.appendChild(l);
      lines.push(l);
    }
    root.appendChild(tt);
    root.appendChild(tr);
    const fr = mk("fr", root), lb = mk("lb", fr), pu = mk("pu", fr), hd = mk("hd", root), rp = mk("rp", hd), ob = mk("ob", hd), pt = mk("pt", hd), nm = mk("nm", hd);
    const ar = document.createElementNS(SVGNS, "svg"), ap = document.createElementNS(SVGNS, "path");
    ar.setAttribute("class", "ar");
    ar.setAttribute("viewBox", "0 0 16 22");
    ap.setAttribute("d", "M1 1V17.5L5.2 13.6L8.1 20.4L11 19.2L8.2 12.6H14Z");
    ar.style.margin = "-1px 0 0 -1px";
    ar.appendChild(ap);
    fr.appendChild(ar);
    acRoot.appendChild(root);
    return {
      id,
      name,
      hue,
      root,
      tr,
      tt,
      lines,
      fr,
      lb,
      pu,
      hd,
      rp,
      ob,
      pt,
      nm,
      state: "off",
      target: null,
      rect: null,
      shown: null,
      acts: [],
      label: "",
      pos: null,
      vel: null,
      posAt: 0,
      busy: false,
      endAt: 0,
      changeAt: 0,
      holdUntil: 0,
      lastFlyAt: 0,
      fl: null,
      mv: null,
      slot: 0,
      lbKey: "",
      frKey: "",
      clips: null,
      sats: [],
      steps: 0,
      glyphs: [],
      turn: "",
      doneAt: 0,
      tagAt: -1,
      docked: false,
      task: "",
      title: "",
      tip: null
    };
  }
  function acSlots() {
    let i = 0;
    for (const c of acCursors.values()) {
      c.slot = i++;
      c.nm.style.top = (c.docked ? -8 : c.slot * 15 - 8) + "px";
      c.lbKey = "";
    }
  }
  function acFor(agent) {
    const id = String(agent && agent.id || ""), name = String(agent && agent.name || "").slice(0, 40);
    let c = acCursors.get(id);
    if (!c) {
      c = acMake(id, name, acAgentHue(agent, [...acCursors.values()].map((o) => o.hue)));
      acCursors.set(id, c);
      acSlots();
    } else {
      if (name && name !== c.name) {
        c.name = name;
        c.lbKey = "";
      }
      const h = agent && Number.isInteger(Number(agent.hue)) && agent.hue !== "" && agent.hue !== null ? Number(agent.hue) : null;
      if (h !== null && h >= 0 && h < 360 && h !== c.hue) {
        c.hue = h;
        c.root.style.setProperty("--h", String(h));
      }
      if (!c.root.isConnected) acRoot.appendChild(c.root);
    }
    if (!acTimer) acTimer = setInterval(acTick, 250);
    acObserve();
    return c;
  }
  function acClipsOf(el2) {
    const out = [];
    if (!el2 || Array.isArray(el2) || el2.nodeType !== 1) return out;
    for (let p = el2.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowX !== "visible" || cs.overflowY !== "visible") out.push(p);
      if (cs.position === "fixed") break;
      if (out.length >= 6) break;
    }
    return out;
  }
  function acBoxOf(clips) {
    let box2 = null;
    for (const p of clips || []) {
      if (!p.isConnected) continue;
      const b = p.getBoundingClientRect(), r = { l: b.left, t: b.top, w: b.width, h: b.height };
      box2 = box2 ? acMeet(box2, r) || { l: r.l, t: r.t, w: 0, h: 0 } : r;
    }
    return box2;
  }
  function acRectOf(t) {
    if (!t) return null;
    let r = null;
    for (const e of Array.isArray(t) ? t : [t]) {
      if (!e || !e.isConnected) continue;
      const b = e.getBoundingClientRect();
      if (!b.width && !b.height) continue;
      const x = { l: b.left, t: b.top, w: b.width, h: b.height };
      r = r ? acUnion(r, x) : x;
    }
    return r;
  }
  var acSame = (a, b) => a === b || Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((e, i) => e === b[i]);
  function acLabel(c) {
    const s = c.shown, arrow = s && AC_ARROWS[s.out] || "";
    const under = !s || s.t < 26 + c.slot * 18;
    const key = [arrow, c.name, c.label, under, c.slot, c.steps].join("|");
    if (key === c.lbKey) return;
    c.lbKey = key;
    c.lb.className = under ? "lb u" : "lb";
    c.lb.style.marginBottom = under ? "" : 4 + c.slot * 18 + "px";
    c.lb.style.marginTop = under ? 4 + c.slot * 18 + "px" : "";
    c.lb.replaceChildren();
    if (c.name) {
      const b = document.createElement("b");
      b.textContent = c.name + " ·";
      c.lb.appendChild(b);
    }
    c.lb.append(arrow + c.label);
    if (c.steps > 1) {
      const i = document.createElement("i");
      i.textContent = "#" + c.steps;
      c.lb.appendChild(i);
    }
  }
  function acDraw(el2, s, key0) {
    const key = Math.round(s.l * 2) + "," + Math.round(s.t * 2) + "," + Math.round(s.w * 2) + "," + Math.round(s.h * 2);
    if (key === key0) return key;
    const st = el2.style;
    st.translate = (s.l - 3).toFixed(1) + "px " + (s.t - 3).toFixed(1) + "px";
    st.width = (s.w + 6).toFixed(1) + "px";
    st.height = (s.h + 6).toFixed(1) + "px";
    return key;
  }
  function acMeasure(c, vw, vh) {
    const r = acRectOf(c.target);
    if (r) c.rect = r;
    c.box = c.clips && c.clips.length ? acBoxOf(c.clips) : null;
    for (const s of c.sats) {
      const sr = acRectOf(s.el);
      if (sr) s.rect = sr;
      s.box = s.clips.length ? acBoxOf(s.clips) : null;
    }
    return !!c.rect;
  }
  function acPlace(c, now, vw, vh) {
    if (!c.rect) return;
    let s = acShown(c.rect, vw, vh, c.box);
    if (c.mv) {
      const p = acEaseOut((now - c.mv.t0) / c.mv.ms);
      if (p >= 1) c.mv = null;
      else s = acLerpRect(c.mv.from, s, p);
    }
    c.shown = s;
    c.frKey = acDraw(c.fr, s, c.frKey);
    acLabel(c);
  }
  function acSatsPlace(c, vw, vh) {
    if (!c.sats.length) return;
    const h = c.state === "frame" && c.shown ? acCenter(c.shown) : c.pos;
    for (const s of c.sats) {
      if (!s.rect) continue;
      s.shown = acShown(s.rect, vw, vh, s.box);
      s.key = acDraw(s.fr, s.shown, s.key);
      if (!h) continue;
      const b = acCenter(s.shown), k = acControl(h, b);
      const d = `M${h.x.toFixed(1)} ${h.y.toFixed(1)}Q${k.x.toFixed(1)} ${k.y.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
      if (d !== s.d) {
        s.d = d;
        s.path.setAttribute("d", d);
      }
    }
  }
  function acHeadAt(c, p) {
    const now = performance.now();
    if (c.pos && now - c.posAt > 1 && now - c.posAt < 80) c.vel = { x: (p.x - c.pos.x) / (now - c.posAt), y: (p.y - c.pos.y) / (now - c.posAt) };
    else c.vel = null;
    c.pos = p;
    c.posAt = now;
    c.hd.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`;
  }
  function acHeadMode(c, mode, tag) {
    const cls = "hd" + (mode ? " " + mode : "");
    if (c.hd.className !== cls) c.hd.className = cls;
    const t = tag || "";
    if (c.nm.textContent !== t) c.nm.textContent = t;
    const nc = c.pos && c.pos.x > acVw() - 200 ? "nm l" : "nm";
    if (c.nm.className !== nc) c.nm.className = nc;
  }
  function acShrink(el2, s, to, ms) {
    const g = el2.cloneNode(true);
    g.style.opacity = "0";
    g.style.transformOrigin = to ? `${to.x - (s.l - 3)}px ${to.y - (s.t - 3)}px` : "50% 50%";
    el2.parentNode.appendChild(g);
    const a = acReduced() ? g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 }) : g.animate([{ transform: "scale(1)", opacity: 1 }, { transform: "scale(.04)", opacity: 0 }], { duration: ms || 200, easing: "cubic-bezier(.5,0,.75,0)" });
    const rm = () => g.remove();
    a.onfinish = rm;
    a.oncancel = rm;
  }
  function acCollapse(c, to) {
    if (c.fr.style.opacity !== "1" || !c.shown) return;
    c.fr.style.opacity = "0";
    c.mv = null;
    acShrink(c.fr, c.shown, to);
  }
  function acOpen(c) {
    c.fr.style.opacity = "1";
    c.fr.style.transformOrigin = "50% 50%";
    c.fr.getAnimations().forEach((a) => a.cancel());
    if (acReduced()) c.fr.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
    else c.fr.animate([{ transform: "scale(.06)", opacity: 0.4 }, { transform: "scale(1)", opacity: 1 }], { duration: 240, easing: "cubic-bezier(.2,.9,.25,1.15)" });
  }
  function acPulse(c) {
    if (acReduced() || c.fr.style.opacity !== "1") return;
    c.pu.animate([{ transform: "scale(1)", opacity: 0.9 }, { transform: "scale(1.08, 1.25)", opacity: 0 }], { duration: 480, easing: "ease-out" });
  }
  function acLand(c) {
    acHeadMode(c, "");
    acMeasure(c);
    acPlace(c, performance.now(), acVw(), acVh());
    acOpen(c);
    c.state = "frame";
    acLoop();
  }
  function acTrailOff(c) {
    if (c.tr.style.opacity !== "1") return;
    c.tr.style.opacity = "0";
    c.tr.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280, easing: "ease-out" });
  }
  function acFly(c, from, v) {
    const ms = acFlightMs(from, acCenter(c.shown));
    c.fl = { a: from, t0: performance.now(), ms, v: v || null };
    acHeadAt(c, from);
    acHeadMode(c, "fly", "");
    c.tr.getAnimations().forEach((a) => a.cancel());
    c.tr.style.opacity = "1";
    c.state = "fly";
    acLoop();
  }
  function acFlyStep(c, now, vw, vh) {
    const f = c.fl;
    if (f.float) {
      const raw2 = (now - f.t0) / f.ms;
      acHeadAt(c, raw2 >= 1 ? f.to : acPoint(f.a, acControl(f.a, f.to), f.to, acEase(raw2)));
      if (raw2 >= 1) c.fl = null;
      return;
    }
    const b = acCenter(acShown(c.rect, vw, vh, c.box)), raw = (now - f.t0) / f.ms;
    const ctl = f.v ? acControlV(f.a, b, f.v, f.ms) : acControl(f.a, b), p = f.v ? acEaseOut(raw) : acEase(raw);
    acHeadAt(c, acPoint(f.a, ctl, b, p));
    const pts = acTrail(f.a, ctl, b, p);
    c.lines.forEach((l, i) => {
      l.setAttribute("x1", pts[i].x.toFixed(1));
      l.setAttribute("y1", pts[i].y.toFixed(1));
      l.setAttribute("x2", pts[i + 1].x.toFixed(1));
      l.setAttribute("y2", pts[i + 1].y.toFixed(1));
    });
    if (raw >= 1) {
      c.fl = null;
      acTrailOff(c);
      acLand(c);
    }
  }
  function acSatellite(c) {
    if (c.state !== "frame" || !c.target || !c.shown || c.shown.out || c.fr.style.opacity !== "1") return false;
    if (c.sats.length >= AC.SAT_MAX) acMerge(c, c.sats.shift());
    const fr = document.createElement("div"), n = document.createElement("i"), path = document.createElementNS(SVGNS, "path");
    fr.className = "sat";
    n.textContent = String(c.sats.length + 1);
    fr.appendChild(n);
    c.root.insertBefore(fr, c.fr);
    c.tt.appendChild(path);
    const s = { el: c.target, clips: c.clips || [], rect: c.rect, box: c.box, fr, path, key: "", d: "", shown: null };
    c.sats.push(s);
    acSatsPlace(c, acVw(), acVh());
    return true;
  }
  function acMerge(c, s) {
    if (!s) return;
    const to = c.state === "frame" && c.shown ? acCenter(c.shown) : c.pos;
    if (s.shown) acShrink(s.fr, s.shown, to, 260);
    s.fr.remove();
    s.path.remove();
  }
  function acMergeAll(c) {
    while (c.sats.length) acMerge(c, c.sats.shift());
  }
  function acUndock(c) {
    if (c.fl && c.fl.float) c.fl = null;
    if (c.docked) {
      c.docked = false;
      c.nm.style.top = c.slot * 15 - 8 + "px";
    }
  }
  function acGo(c, target, label2, mode, op) {
    const r = acRectOf(target);
    if (!r) return acPing(c, label2);
    acUndock(c);
    const now = Date.now(), prev = c.state, same2 = prev === "frame" && acSame(c.target, target);
    const burst = op && !same2 && acBurst(now, c) && acSatellite(c);
    if (op && !burst && !same2) acMergeAll(c);
    const from = prev === "frame" && c.shown ? acCenter(c.shown) : prev !== "off" ? c.pos : null;
    const old = prev === "frame" && c.shown && !c.shown.out && !burst ? Object.assign({}, c.shown) : null;
    c.target = target;
    c.rect = r;
    c.label = String(label2 || "");
    c.lastFlyAt = now;
    c.lbKey = "";
    c.clips = acClipsOf(target);
    c.box = acBoxOf(c.clips);
    if (same2) {
      c.fr.classList.toggle("hv", mode === "hover");
      acPlace(c, performance.now(), acVw(), acVh());
      c.fr.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 220 });
      return;
    }
    const vw = acVw(), vh = acVh(), to = acShown(r, vw, vh, c.box);
    if (old && !to.out && !acReduced() && acDist(acCenter(old), acCenter(to)) <= AC.MORPH_PX) {
      c.fr.classList.toggle("hv", mode === "hover");
      c.mv = { from: old, t0: performance.now(), ms: acMorphMs(acCenter(old), acCenter(to)) };
      c.fl = null;
      acTrailOff(c);
      acLoop();
      return;
    }
    if (prev === "frame" && !burst) acCollapse(c, from);
    else if (burst) c.fr.style.opacity = "0";
    c.fr.classList.toggle("hv", mode === "hover");
    c.mv = null;
    const v = prev === "fly" && c.fl ? c.vel : null;
    c.fl = null;
    c.shown = to;
    if (!from || acReduced() || acDist(from, acCenter(c.shown)) < 6) {
      acTrailOff(c);
      acLand(c);
      return;
    }
    acFly(c, from, v);
  }
  function acPing(c, label2) {
    const vw = acVw(), vh = acVh();
    acUndock(c);
    let p = c.state === "frame" && c.shown ? acRest(c.shown, vw, vh, c.slot) : c.pos;
    if (c.state === "frame") acCollapse(c, p);
    if (!p) p = { x: vw - 40 - c.slot * 16, y: 40 };
    c.fl = null;
    acTrailOff(c);
    c.label = String(label2 || "");
    c.state = "dot";
    acHeadAt(c, { x: Math.min(vw - 12, Math.max(12, p.x)), y: Math.min(vh - 12, Math.max(12, p.y)) });
    acHeadMode(c, "dot", (c.name ? c.name + " · " : "") + c.label);
    if (!acReduced()) c.rp.animate([{ transform: "scale(.5)", opacity: 0.9 }, { transform: "scale(2.6)", opacity: 0 }], { duration: 700, easing: "ease-out" });
    acLoop();
  }
  function acScan(c, label2) {
    acPing(c, label2);
    for (const old of c.root.querySelectorAll(".sc")) old.remove();
    const sc = document.createElement("div"), still = acReduced();
    sc.className = still ? "sc rm" : "sc";
    c.root.appendChild(sc);
    const a = still ? sc.animate([{ opacity: 0 }, { opacity: 1 }, { opacity: 0 }], { duration: 700 }) : sc.animate([
      { transform: "translateY(-84px)", opacity: 0 },
      { opacity: 1, offset: 0.15 },
      { opacity: 1, offset: 0.8 },
      { transform: `translateY(${acVh()}px)`, opacity: 0 }
    ], { duration: AC.SCAN_MS, easing: "cubic-bezier(.45,0,.55,1)" });
    const rm = () => sc.remove();
    a.onfinish = rm;
    a.oncancel = rm;
  }
  function acIdlePos(c) {
    const vw = acVw(), vh = acVh(), r = acRectOf(c.target) || (c.state === "frame" ? c.rect : null);
    return r ? acRest(acShown(r, vw, vh, c.box), vw, vh, c.slot) : c.pos || { x: vw - 40 - c.slot * 16, y: 40 };
  }
  function acIdle(c) {
    const p = acIdlePos(c);
    acUndock(c);
    acMergeAll(c);
    if (c.state === "frame") acCollapse(c, p);
    c.fl = null;
    c.mv = null;
    acTrailOff(c);
    c.state = "idle";
    acHeadAt(c, p);
    c.tagAt = -1;
    acIdleTagNow(c, Date.now(), "idle");
  }
  function acIdleTagNow(c, now, phase) {
    const q = now - Math.max(c.endAt || 0, c.changeAt || 0), sec = phase === "done" ? -2 : Math.floor(q / 1e3);
    if (sec === c.tagAt) return;
    c.tagAt = sec;
    acHeadMode(c, phase === "done" ? "done" : "idle", acIdleTag(c.name, phase, q, c.glyphs));
  }
  function acDone(c) {
    if (c.state === "frame") acCollapse(c, acIdlePos(c));
    acMergeAll(c);
    c.fl = null;
    c.mv = null;
    acTrailOff(c);
    if (c.state !== "idle") acHeadAt(c, acIdlePos(c));
    c.state = "done";
    acIdleTagNow(c, Date.now(), "done");
    if (!acReduced()) c.rp.animate([{ transform: "scale(.6)", opacity: 0.9 }, { transform: "scale(2.2)", opacity: 0 }], { duration: 650, easing: "ease-out" });
  }
  var AC_OBST = "[data-cb-badge],[data-cb-scripts],#elitra-root,#elitra-console";
  function acObstacles() {
    const out = [];
    try {
      for (const e of document.querySelectorAll(AC_OBST)) {
        const b = e.getBoundingClientRect();
        if (b.width > 0 && b.height > 0) out.push({ l: b.left, t: b.top, w: b.width, h: b.height });
      }
    } catch (e) {
    }
    return out;
  }
  function acDock(c) {
    const to = acDockPos(acVw(), acVh(), c.slot, acObstacles());
    c.docked = true;
    c.nm.style.top = "-8px";
    if (!c.pos || acReduced()) {
      acHeadAt(c, to);
      c.hd.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
      return;
    }
    c.fl = { a: c.pos, to, t0: performance.now(), ms: AC.FLOAT_MS, float: true };
    acLoop();
  }
  function acPlaceIdle(c) {
    if (c.fl) return;
    const vw = acVw(), vh = acVh();
    if (c.docked) {
      const to = acDockPos(vw, vh, c.slot, acObstacles());
      if (!c.pos || acDist(c.pos, to) > 1) acHeadAt(c, to);
      return;
    }
    const r = acRectOf(c.target);
    if (!r) return;
    acHeadAt(c, acRest(acShown(r, vw, vh, c.clips && c.clips.length ? acBoxOf(c.clips) : null), vw, vh, c.slot));
  }
  function acGone(c) {
    if (acTipC === c) acTipFor(null);
    c.state = "off";
    acMergeAll(c);
    acHeadMode(c, "");
    c.fr.style.opacity = "0";
    acCursors.delete(c.id);
    acSlots();
    setTimeout(() => c.root.remove(), 400);
  }
  function acFrame(now) {
    acRaf = 0;
    if (glowHidden) return;
    let more = false;
    const vw = acVw(), vh = acVh(), list = [...acCursors.values()];
    for (const c of list) {
      c.live = c.state === "fly" && c.fl || c.state === "frame" || c.sats.length > 0;
      if (c.live) acMeasure(c, vw, vh);
    }
    for (const c of list) {
      if (c.fl && c.fl.float) {
        acFlyStep(c, now, vw, vh);
        more = true;
      } else if (c.state === "fly" && c.fl) {
        if (c.rect) acFlyStep(c, now, vw, vh);
        more = true;
      } else if (c.state === "frame") {
        acPlace(c, now, vw, vh);
        more = true;
      } else if ((c.state === "idle" || c.state === "done") && acDirty) acPlaceIdle(c);
      if (c.sats.length) {
        acSatsPlace(c, vw, vh);
        more = true;
      }
    }
    acDirty = false;
    if (more) acRaf = requestAnimationFrame(acFrame);
  }
  function acLoop() {
    if (!acRaf && acCursors.size && !glowHidden) acRaf = requestAnimationFrame(acFrame);
  }
  function acTick() {
    if (!glowOn()) {
      acClear();
      return;
    }
    const now = Date.now();
    for (const c of [...acCursors.values()]) {
      const ph = acPhase(now, c);
      if (ph === "gone") acGone(c);
      else if (ph === "done" && c.state !== "done") acDone(c);
      else if (ph === "idle" && (c.state === "frame" || c.state === "dot" || c.state === "done")) acIdle(c);
      else if (c.state === "idle") {
        if (!c.docked && !c.fl && now - Math.max(c.endAt || 0, c.changeAt || 0) >= AC.DOCK_MS) acDock(c);
        else acPlaceIdle(c);
        acIdleTagNow(c, now, "idle");
      }
      if (c === acTipC && c.tip) acTipFill(c);
    }
    if (acCursors.size) {
      acTop();
      acTurnPoll(now);
    } else {
      clearInterval(acTimer);
      acTimer = 0;
      acObsOff();
    }
  }
  function acTurnPoll(now) {
    if (acTurnOff || acTurnBusy || now - acTurnAt < AC.TURN_POLL || typeof api !== "function") return;
    const list = [...acCursors.values()].filter((c) => c.id && c.state !== "off");
    if (!list.length) return;
    acTurnAt = now;
    acTurnBusy = true;
    api("GET", "/agents?ids=" + encodeURIComponent(list.map((c) => c.id).join(",")), null, 5e3).then((r) => {
      acTurnBusy = false;
      const all2 = r && r.agents || {};
      for (const c of list) {
        const t = all2[c.id];
        if (!t || acCursors.get(c.id) !== c) continue;
        if (typeof t.task === "string") c.task = t.task.slice(0, 300);
        if (typeof t.label === "string") c.title = t.label.slice(0, 60);
        if (t.turn === "done" && Number(t.at) * 1e3 >= Math.max(c.endAt, c.changeAt) - 2e3) {
          if (c.turn !== "done" && !c.busy) {
            c.turn = "done";
            c.doneAt = Date.now();
          }
        } else c.turn = t.turn === "busy" ? "busy" : "";
      }
    }, () => {
      acTurnBusy = false;
    });
  }
  onStop(() => {
    acClear();
    if (acHost) acHost.remove();
    acHost = null;
  });
  function acClear() {
    acUnwatch(false);
    for (const c of acCursors.values()) c.root.remove();
    acCursors.clear();
    clearInterval(acTimer);
    acTimer = 0;
    if (acRaf) cancelAnimationFrame(acRaf);
    acRaf = 0;
    acObsOff();
  }
  var AC_MUT = {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["class", "style", "hidden", "open", "aria-expanded", "aria-hidden", "aria-selected", "aria-busy", "disabled"]
  };
  function acObserve() {
    if (acObsOn || !document.body || typeof MutationObserver !== "function") return;
    acObs = acObs || new MutationObserver(acOnMut);
    acObs.observe(document.body, AC_MUT);
    acObsOn = true;
  }
  function acObsOff() {
    if (acObs && acObsOn) {
      acObs.disconnect();
      acObsOn = false;
    }
  }
  function acWatch(c, pre) {
    if (!document.body || typeof MutationObserver !== "function") return;
    acUnwatch(false);
    const w = acW = { c, els: pre && pre.els || /* @__PURE__ */ new Set(), flushT: 0, stopT: 0, dead: false };
    w.stopT = setTimeout(() => acUnwatch(true), AC.WATCH_MS);
    acObserve();
    if (w.els.size) w.flushT = setTimeout(() => {
      w.flushT = 0;
      acFlush(w);
    }, 250);
  }
  function acUnwatch(flush2) {
    const w = acW;
    if (!w) return;
    if (acObs && acObsOn && flush2) acOnMut(acObs.takeRecords());
    acW = null;
    clearTimeout(w.stopT);
    if (!flush2) {
      w.dead = true;
      clearTimeout(w.flushT);
    } else if (w.els.size && !w.flushT) acFlush(w);
  }
  function acKeep(w, el2) {
    if (el2 && el2.nodeType === 1 && el2 !== document.body && el2 !== document.documentElement && !AC_TAGS.test(el2.tagName) && !el2.closest(AC_SKIP)) w.els.add(el2);
  }
  function acCollect(w, recs) {
    for (const m of recs) {
      if (w.els.size > 400) break;
      if (m.type === "childList") {
        for (const n of m.addedNodes) acKeep(w, n.nodeType === 1 ? n : n.parentElement);
        if (m.removedNodes.length) acKeep(w, m.target);
      } else acKeep(w, m.type === "characterData" ? m.target.parentElement : m.target);
    }
  }
  function acOnMut(recs) {
    if (recs.some((r) => r.attributeName === "open")) acTop();
    const w = acW;
    if (w) {
      acCollect(w, recs);
      if (w.els.size && !w.flushT) w.flushT = setTimeout(() => {
        w.flushT = 0;
        acFlush(w);
      }, 250);
    } else if (acOp) acCollect(acOp, recs);
    else {
      const n = { els: /* @__PURE__ */ new Set() }, now = Date.now();
      acCollect(n, recs);
      for (const e of n.els) acNoise.set(e, acNoiseNext(acNoise.get(e), now));
    }
  }
  function acNoisy(el2, now) {
    for (let e = el2, i = 0; e && i < 6 && e !== document.body; e = e.parentElement, i++) if (acIsNoise(acNoise.get(e), now)) return true;
    return false;
  }
  function acFlush(w) {
    const c = w.c;
    if (w.dead || acCursors.get(c.id) !== c || !glowOn() || hidden()) return;
    const now = Date.now();
    if (!acCanFly(now, c.lastFlyAt)) {
      w.flushT = setTimeout(() => {
        w.flushT = 0;
        acFlush(w);
      }, AC.FLY_GAP - (now - c.lastFlyAt) + 10);
      return;
    }
    const els = [...w.els].filter((e) => e.isConnected && !acNoisy(e, now));
    w.els.clear();
    const vw = acVw(), vh = acVh();
    const g = acCluster(els.map((e) => {
      const b = e.getBoundingClientRect();
      return { l: b.left, t: b.top, w: b.width, h: b.height };
    }), vw, vh);
    if (!g || acEcho(g.rect, c.acts)) return;
    c.changeAt = now;
    c.acts.push(g.rect);
    if (acArea(g.rect) > AC.BIG * vw * vh) {
      c.lastFlyAt = now;
      acScan(c, "изменилось");
      return;
    }
    const tgt = g.idx.map((i) => els[i]).slice(0, 40);
    acGo(c, tgt.length === 1 ? tgt[0] : tgt, "изменилось");
  }
  function acTypeable(el2) {
    return !!el2 && (el2.isContentEditable || el2.tagName === "TEXTAREA" || el2.tagName === "INPUT" && /^(text|search|email|url|tel|password)$/.test(el2.type));
  }
  function acTypes(cmd, el2) {
    const v = cmd.instant;
    const instant = v === true || v === 1 || /^(1|true|yes)$/i.test(String(v ?? ""));
    return acTypeable(el2) && !instant && glowOn() && !glowHidden && !acReduced() && !hidden() && String(cmd.value ?? "").length > 0;
  }
  async function acIntoView(el2, block) {
    const b = el2.getBoundingClientRect(), box2 = acBoxOf(acClipsOf(el2)), vw = acVw(), vh = acVh();
    const vis = acMeet({ l: b.left, t: b.top, w: b.width, h: b.height }, box2 ? acMeet(box2, { l: 0, t: 0, w: vw, h: vh }) || { l: 0, t: 0, w: 0, h: 0 } : { l: 0, t: 0, w: vw, h: vh });
    if (vis && vis.w >= b.width - 1 && vis.h >= Math.min(b.height, vh) - 1) return false;
    el2.scrollIntoView({ behavior: acReduced() ? "auto" : "smooth", block: block || "center", inline: "nearest" });
    let last = "", still = 0;
    for (let i = 0; i < 24 && still < 2; i++) {
      await sleep(50);
      const r = el2.getBoundingClientRect(), k = Math.round(r.left) + "," + Math.round(r.top);
      still = k === last ? still + 1 : 0;
      last = k;
    }
    return true;
  }
  async function acType(el2, value) {
    const steps = acTypePlan(value.length);
    if (!steps.length) return;
    const c = acCursors.get(String(acCur && acCur.id || ""));
    const label2 = (t) => {
      if (c) {
        c.label = t;
        c.lbKey = "";
      }
    };
    label2("ввод…");
    let at2 = 0;
    if (el2.isContentEditable) {
      el2.focus();
      const sel = window.getSelection(), range = document.createRange();
      range.selectNodeContents(el2);
      sel.removeAllRanges();
      sel.addRange(range);
      for (const s of steps) {
        if (s.d) await sleep(s.d);
        if (hidden() || !el2.isConnected) break;
        let ok = false;
        try {
          ok = document.execCommand("insertText", false, value.slice(at2, s.k));
        } catch (e) {
          ok = false;
        }
        if (!ok) break;
        at2 = s.k;
      }
    } else {
      const proto = el2.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const set = Object.getOwnPropertyDescriptor(proto, "value").set;
      const key = (type) => el2.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, key: "Unidentified" }));
      el2.focus();
      for (const s of steps) {
        if (s.d) await sleep(s.d);
        if (hidden() || !el2.isConnected) break;
        key("keydown");
        set.call(el2, value.slice(0, s.k));
        el2.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value.slice(at2, s.k) }));
        key("keyup");
        at2 = s.k;
      }
    }
    label2("ввод");
  }
  function acNote(text) {
    try {
      const c = acCursors.get(String(acCur && acCur.id || ""));
      if (!c || c.state === "off") return;
      c.label = clip(String(text || ""), 60);
      c.lbKey = "";
      acPulse(c);
    } catch (e) {
    }
  }
  var acPtr = null;
  var acPtrRaf = 0;
  var acTipC = null;
  var acTipT = 0;
  function acOnPtr(e) {
    acPtr = { x: e.clientX, y: e.clientY };
    if (!acPtrRaf && acCursors.size && !glowHidden) acPtrRaf = requestAnimationFrame(acHit);
  }
  var acIn = (p, b, m) => p.x >= b.left - m && p.x <= b.right + m && p.y >= b.top - m && p.y <= b.bottom + m;
  function acHit() {
    acPtrRaf = 0;
    let hit = null;
    if (acPtr) {
      for (const c of acCursors.values()) {
        const head = /^(idle|done|dot)$/.test(c.state) && c.pos;
        if (head && Math.hypot(acPtr.x - c.pos.x, acPtr.y - c.pos.y) < 16 || head && c.nm.textContent && acIn(acPtr, c.nm.getBoundingClientRect(), 3) || c.state === "frame" && c.fr.style.opacity === "1" && c.lb.textContent && acIn(acPtr, c.lb.getBoundingClientRect(), 3)) {
          hit = c;
          break;
        }
      }
    }
    acTipFor(hit);
  }
  function acTipFor(c) {
    if (c === acTipC) {
      if (c && c.tip && c.tip.classList.contains("on")) acTipPlace(c);
      return;
    }
    clearTimeout(acTipT);
    if (acTipC && acTipC.tip) acTipC.tip.classList.remove("on");
    acTipC = c;
    if (c) acTipT = setTimeout(() => {
      if (acTipC === c && c.state !== "off") {
        acTipFill(c);
        acTipPlace(c);
        c.tip.classList.add("on");
      }
    }, AC.TIP_MS);
  }
  function acTipFill(c) {
    if (!c.tip) {
      c.tip = document.createElement("div");
      c.tip.className = "tip";
      c.root.appendChild(c.tip);
    }
    const now = Date.now(), q = now - Math.max(c.endAt || 0, c.changeAt || 0);
    const doing = c.state === "done" ? "готово ✓" : c.state === "idle" ? "думает " + acAgo(q) : c.label || "…";
    const parts = [c.title || c.name || "Claude", doing + (c.steps ? " · шаг " + c.steps : ""), c.task ? "Задача: " + c.task : ""];
    const key = parts.join("|");
    if (c.tip.dataset.k === key) return;
    c.tip.dataset.k = key;
    const b = document.createElement("b"), d = document.createElement("div");
    b.textContent = parts[0];
    d.textContent = parts[1];
    c.tip.replaceChildren(b, d);
    if (parts[2]) {
      const t = document.createElement("div");
      t.className = "tk";
      t.textContent = clip(parts[2], 220);
      c.tip.appendChild(t);
    }
  }
  function acTipPlace(c) {
    if (!c.tip || !acPtr) return;
    const vw = acVw(), vh = acVh(), w = c.tip.offsetWidth || 240, h = c.tip.offsetHeight || 60;
    const x = Math.min(vw - w - 8, Math.max(8, acPtr.x + 14)), y = acPtr.y + 18 + h > vh - 8 ? Math.max(8, acPtr.y - 14 - h) : acPtr.y + 18;
    c.tip.style.translate = Math.round(x) + "px " + Math.round(y) + "px";
  }
  var AC_FEED_MS = 900;
  var acFeedAt = /* @__PURE__ */ new Map();
  var acFeedLog = [];
  function acFed(ats, r) {
    if (!r || !Array.isArray(r.fwd) || !Array.isArray(r.to) || !r.to.length || r.on === false) return;
    if (!glowOn() || glowHidden || hidden()) return;
    const vw = acVw(), vh = acVh();
    const idx = r.fwd.filter((i) => Number.isInteger(i) && i >= 0 && i < (ats || []).length);
    if (!idx.length) return;
    const at2 = ats[idx[idx.length - 1]] || { x: vw / 2, y: 6 };
    const now = Date.now();
    for (const id of r.to.slice(0, 4).map(String)) {
      if (now - (acFeedAt.get(id) || 0) < AC_FEED_MS) continue;
      acFeedAt.set(id, now);
      acFeed({ x: Math.min(vw - 4, Math.max(4, at2.x)), y: Math.min(vh - 4, Math.max(4, at2.y)) }, id);
    }
  }
  function acFeedDest(id) {
    const c = acCursors.get(id);
    if (c && c.state !== "off") {
      if (c.state === "frame" && c.shown) return { p: acCenter(c.shown), c, hue: c.hue };
      if (c.pos) return { p: c.pos, c, hue: c.hue };
    }
    const used = [...acCursors.values()].map((x) => x.hue);
    return { p: acDockPos(acVw(), acVh(), acCursors.size, acObstacles()), c: null, hue: acAgentHue({ id }, used) };
  }
  function acFeed(from, id) {
    if (!acEnsureHost()) return;
    const d = acFeedDest(id), to = d.p;
    acFeedLog.push({ t: Date.now(), id, from, to, ghost: !d.c });
    if (acFeedLog.length > 50) acFeedLog.shift();
    const done = () => acAbsorb(d, id);
    if (acReduced()) {
      done();
      return;
    }
    const u = document.createElement("div");
    u.className = "uf";
    acRoot.appendChild(u);
    const dist = acDist(from, to), ms = Math.round(Math.min(700, Math.max(380, 300 + dist * 0.35)));
    const k = acControl(from, to), frames = [];
    for (let i = 0; i <= 10; i++) {
      const q = acPoint(from, k, to, i / 10);
      frames.push({
        transform: `translate(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px) scale(${(1 - 0.45 * (i / 10)).toFixed(2)})`,
        opacity: i === 0 ? 0 : i === 10 ? 0.2 : 1
      });
    }
    const a = u.animate(frames, { duration: ms, easing: "cubic-bezier(.4,0,.6,1)" });
    a.onfinish = () => {
      u.remove();
      done();
    };
    a.oncancel = () => u.remove();
  }
  function acAbsorb(d, id) {
    const c = d.c && acCursors.get(id) === d.c ? d.c : null;
    if (c && c.state === "frame") {
      if (c.fr.style.opacity === "1") c.pu.animate([{ transform: "scale(1)", opacity: 0.9 }, { transform: "scale(1.06, 1.18)", opacity: 0 }], { duration: 420, easing: "ease-out" });
      return;
    }
    if (c && c.pt) {
      c.pt.animate([{ scale: "1" }, { scale: "1.7" }, { scale: "1" }], { duration: 420, easing: "ease-out" });
      return;
    }
    const g = document.createElement("div");
    g.className = "gh";
    g.style.setProperty("--c", `hsl(${d.hue} 92% 58%)`);
    g.style.setProperty("--g", `hsl(${d.hue} 92% 58% / .45)`);
    acRoot.appendChild(g);
    const t = `translate(${d.p.x.toFixed(1)}px,${d.p.y.toFixed(1)}px)`;
    const a = g.animate([
      { transform: t + " scale(.4)", opacity: 0 },
      { transform: t + " scale(1.2)", opacity: 0.9, offset: 0.35 },
      { transform: t + " scale(1)", opacity: 0 }
    ], { duration: 900, easing: "ease-out" });
    a.onfinish = () => g.remove();
    a.oncancel = () => g.remove();
  }
  function acBegin(cmd) {
    try {
      acCur = cmd && cmd.agent && typeof cmd.agent === "object" ? cmd.agent : null;
      acUnwatch(false);
      if (acObsOn) acOnMut(acObs.takeRecords());
      acOp = { els: /* @__PURE__ */ new Set() };
      const c = acCursors.get(String(acCur && acCur.id || ""));
      if (c) {
        c.busy = true;
        c.holdUntil = 0;
        c.turn = "";
        c.doneAt = 0;
      }
      if (cmd && cmd.op === "navigate") actionGlow(null, "переход", void 0, "navigate");
    } catch (e) {
    }
  }
  function acEnd(cmd, ok) {
    try {
      if (acObsOn) acOnMut(acObs.takeRecords());
      const pre = acOp;
      acOp = null;
      const c = acCursors.get(String(acCur && acCur.id || ""));
      if (!c) return;
      c.busy = false;
      c.endAt = Date.now();
      c.holdUntil = ok && cmd && cmd.op === "hover" && c.state !== "dot" ? c.endAt + acHoldMs(cmd.hold) : 0;
      if (ok && cmd && AC_CHANGE_OPS.test(cmd.op) && glowOn()) {
        c.acts = c.state !== "dot" && c.rect ? [c.rect].concat(c.sats.map((s) => s.rect)) : [];
        acWatch(c, pre);
      }
    } catch (e) {
    }
  }
  function actionGlow(target, label2, mode, op) {
    try {
      if (!glowOn() || hidden() || !acEnsureHost()) return;
      const c = acFor(acCur);
      if (c.state === "done" || c.state === "idle") c.tagAt = -1;
      c.busy = true;
      c.turn = "";
      c.doneAt = 0;
      c.steps++;
      const g = AC_GLYPH[op || { "ввод": "fill", "ввод…": "fill", "клик": "click", "выбор": "select", "читаю страницу": "snapshot", "читаю": "text", "прокрутка": "scroll", "скрипт": "eval", "загружаю файл": "upload", "переход": "navigate" }[label2] || (mode === "hover" ? "hover" : "")];
      if (g) {
        c.glyphs.push(g);
        if (c.glyphs.length > 12) c.glyphs.shift();
      }
      if (target) acGo(c, target, label2, mode, true);
      else if (label2 === "читаю страницу") acScan(c, label2);
      else acPing(c, label2);
    } catch (e) {
    }
  }
  function glowHide(on2) {
    glowHidden = on2;
    if (acHost) acHost.style.visibility = on2 ? "hidden" : "";
    if (!on2) acLoop();
  }
  on(window, "pagehide", () => {
    try {
      const vw = acVw(), vh = acVh();
      const list = [...acCursors.values()].filter((c) => c.state !== "off").map((c) => {
        const p = c.state === "frame" && c.shown ? acRest(c.shown, vw, vh, c.slot) : c.pos || { x: vw - 40, y: 40 };
        return {
          id: c.id,
          name: c.name,
          hue: c.hue,
          x: Math.round(p.x),
          y: Math.round(p.y),
          at: Math.max(c.endAt, c.changeAt) || Date.now(),
          steps: c.steps,
          glyphs: c.glyphs.slice(-5),
          turn: c.turn
        };
      });
      if (list.length) sessionStorage.setItem(AC_KEY, JSON.stringify(list));
    } catch (e) {
    }
    acUnwatch(false);
    if (acRaf) cancelAnimationFrame(acRaf);
    acRaf = 0;
  });
  setTimeout(() => {
    let list = null;
    try {
      list = JSON.parse(sessionStorage.getItem(AC_KEY) || "null");
      sessionStorage.removeItem(AC_KEY);
    } catch (e) {
      return;
    }
    if (!Array.isArray(list) || !list.length || !glowOn() || !acEnsureHost()) return;
    const vw = acVw(), vh = acVh(), now = Date.now();
    for (const s of list) {
      if (!s || !(now - Number(s.at) < (s.turn === "busy" ? AC.BUSY_MAX : AC.FADE_MS) - 1e3)) continue;
      const c = acFor({ id: s.id, name: s.name, hue: s.hue });
      if (c.state !== "off") continue;
      c.endAt = Number(s.at);
      c.steps = Number(s.steps) || 0;
      c.glyphs = Array.isArray(s.glyphs) ? s.glyphs.map(String).slice(-5) : [];
      c.turn = s.turn === "busy" ? "busy" : "";
      c.pos = { x: Math.min(vw - 12, Math.max(12, Number(s.x) || vw - 40)), y: Math.min(vh - 12, Math.max(12, Number(s.y) || 40)) };
      acIdle(c);
    }
  }, 60);

  // extension/src/dom.js
  var refCounter = 0;
  var refPrefix = IS_TOP ? "r" : S.frame + "r";
  var visible = (el2) => !!(el2 && (el2.offsetParent !== null || el2.getClientRects().length));
  function ref(el2) {
    if (!el2.dataset.cbRef) el2.dataset.cbRef = refPrefix + ++refCounter;
    return el2.dataset.cbRef;
  }
  function* shadows(root) {
    for (const el2 of root.querySelectorAll("*")) if (el2.shadowRoot && !el2.matches("[data-elitra-menu-host]")) {
      yield el2.shadowRoot;
      yield* shadows(el2.shadowRoot);
    }
  }
  function query(selector) {
    const el2 = document.querySelector(selector);
    if (!el2) for (const s of shadows(document)) {
      const x = s.querySelector(selector);
      if (x) return x;
    }
    return el2;
  }
  var all = (selector) => [...document.querySelectorAll(selector), ...[...shadows(document)].flatMap((s) => [...s.querySelectorAll(selector)])];
  function find(selector) {
    const el2 = query(selector);
    if (!el2) throw new Error("not found: " + selector);
    return el2;
  }
  function setValue(el2, value, keepFocus) {
    const proto = el2.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : el2.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const key = (type) => el2.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, key: "Unidentified" }));
    el2.focus();
    if (el2.tagName !== "SELECT") key("keydown");
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el2, value);
    el2.dispatchEvent(el2.tagName === "SELECT" ? new Event("input", { bubbles: true }) : new InputEvent("input", { bubbles: true, inputType: "insertReplacementText", data: value }));
    if (el2.tagName !== "SELECT") key("keyup");
    if (keepFocus) return;
    el2.dispatchEvent(new Event("change", { bubbles: true }));
    el2.dispatchEvent(new FocusEvent("blur"));
    el2.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  }
  function setEditable(el2, value) {
    el2.focus();
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(el2);
    sel.removeAllRanges();
    sel.addRange(range);
    const probe2 = squash(value).slice(0, 30);
    let ok = false;
    try {
      ok = document.execCommand("insertText", false, value);
    } catch (e) {
      ok = false;
    }
    if (!ok || !squash(el2.innerText).includes(probe2)) {
      const dt = new DataTransfer();
      dt.setData("text/plain", value);
      el2.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    }
    if (!squash(el2.innerText).includes(probe2)) {
      el2.textContent = value;
      el2.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
    }
    return el2.innerText;
  }
  var as_bool = (v) => v === true || v === 1 || /^(1|true|yes)$/i.test(String(v ?? ""));
  var norm = (s) => squash(s).toLowerCase();
  function comboOptions(input) {
    const opts = [];
    const ids = [input.getAttribute("aria-controls"), input.getAttribute("aria-owns")].filter(Boolean).join(" ").split(/\s+/).filter(Boolean);
    for (const id of ids) {
      const box2 = document.getElementById(id);
      if (box2) opts.push(...box2.querySelectorAll("[role=option]"));
    }
    if (input.id) {
      opts.push(...document.querySelectorAll(`[id^="${CSS.escape(input.id)}-listitem"]`));
      if (/-input$/.test(input.id)) opts.push(...document.querySelectorAll(`[id^="${CSS.escape(input.id.slice(0, -6))}-option"]`));
    }
    if (!opts.length) opts.push(...document.querySelectorAll("[role=listbox] [role=option],[role=option]"));
    return [...new Set(opts)].filter((o) => visible(o) && !(host && host.contains(o)));
  }
  function bestOption(opts, want, exact) {
    const w = norm(want);
    return opts.find((o) => norm(o.innerText) === w) || (exact ? null : opts.find((o) => norm(o.innerText).startsWith(w)) || opts.find((o) => norm(o.innerText).includes(w)));
  }
  async function waitOptions(input, want, ms, exact) {
    let last = "", still = 0;
    for (let t = 0; t < ms; t += 200) {
      const opts = comboOptions(input);
      const o = want ? bestOption(opts, want, exact) : opts[0];
      if (o) return { opts, o };
      const sig = opts.map((x) => x.innerText).join("|");
      still = sig && sig === last ? still + 1 : 0;
      last = sig;
      if (still >= 5) break;
      await sleep(200);
    }
    return { opts: comboOptions(input), o: null };
  }
  function press(o) {
    o.scrollIntoView({ block: "nearest" });
    for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup"]) o.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window }));
    o.click();
  }
  async function pickCombo(el2, want, free) {
    const input = el2.matches("input,textarea") ? el2 : el2.querySelector("input:not([type=hidden]),textarea");
    if (!input) {
      press(el2);
      const { opts: opts2, o: o2 } = await waitOptions(el2, want, 4e3);
      if (!o2) throw new Error("option not found: " + want + (opts2.length ? "; options: " + opts2.slice(0, 10).map((x) => squash(x.innerText)).join(" | ") : ""));
      const text = squash(o2.innerText);
      press(o2);
      await sleep(300);
      return { selected: text };
    }
    input.scrollIntoView({ block: "center" });
    press(input);
    setValue(input, want, true);
    let { opts, o } = await waitOptions(input, want, 4e3, free);
    if (!o && !opts.length && input.id) {
      const toggle2 = document.getElementById(input.id + "-toggle-button");
      if (toggle2) {
        toggle2.click();
        ({ opts, o } = await waitOptions(input, want, 3e3, free));
      }
    }
    const key = (k) => input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: k, keyCode: k === "Escape" ? 27 : 0 }));
    if (o) {
      const text = squash(o.innerText);
      press(o);
      await sleep(400);
      return { selected: text, value: clip(input.value, 80) };
    }
    if (!free) {
      key("Escape");
      throw new Error("option not found: " + want + (opts.length ? "; options: " + opts.slice(0, 10).map((x) => squash(x.innerText)).join(" | ") : "; no options shown") + " (free=true keeps the typed text)");
    }
    key("Escape");
    await sleep(200);
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.dispatchEvent(new FocusEvent("blur"));
    input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    await sleep(300);
    return { free: true, value: clip(input.value, 80) };
  }
  function looksLikeSend(el2) {
    const t = squash(el2.innerText || el2.value || el2.getAttribute("aria-label") || "").toLowerCase();
    if (/^(send|submit|wyślij|надіслати|відправити|отправить|відгукнутися|откликнуться|aplikuj|apply now|submit application|send application|send message)\b/.test(t)) return true;
    if (/^\+?\s*(add|додати|добавить|dodaj)\b/.test(t) && !/\b(application|cart|to basket|do koszyka)\b/.test(t)) return false;
    const submit = el2.tagName === "BUTTON" && (el2.getAttribute("type") || "submit").toLowerCase() === "submit" && el2.form || el2.tagName === "INPUT" && /^(submit|image)$/i.test(el2.type);
    return !!submit && !/(next|continue|далі|далее|dalej|продовжити|продолжить|dalej)/.test(t);
  }
  function findTarget(selector, text) {
    let el2 = null;
    try {
      el2 = selector ? query(selector) : null;
    } catch (e) {
      el2 = null;
    }
    if (!el2 && (text || selector)) {
      const t = String(text || selector).toLowerCase();
      const cands = all("button, a, [role=button], [role=tab], [role=option], label, input[type=submit], input[type=button], summary").filter(visible);
      const txt = (e) => squash(e.innerText || e.value || e.getAttribute("aria-label")).toLowerCase();
      el2 = cands.find((e) => txt(e) === t) || cands.find((e) => txt(e).includes(t));
    }
    if (!el2) throw new Error("not found: " + (selector || text));
    return el2;
  }
  function snapshot() {
    const items = [];
    for (const el2 of all('input, textarea, select, button, a[href], [contenteditable=""], [contenteditable=true], [role=textbox], [role=button], [role=checkbox], [role=combobox], [role=option], label[for]')) {
      if (!visible(el2) && !(el2.type === "file" || el2.type === "checkbox" || el2.type === "radio")) continue;
      if (el2.type === "hidden") continue;
      const tag = el2.tagName.toLowerCase();
      const it = { ref: ref(el2), tag };
      if (el2.type && tag !== "button") it.type = el2.type;
      if (el2.name) it.name = el2.name;
      if (el2.id) it.id = el2.id;
      if (el2.required) it.required = true;
      const text = tag === "a" || tag === "button" || tag === "label" || el2.getAttribute("role") ? clip(squash(el2.innerText), 100) : "";
      if (text) it.text = text;
      if (["input", "textarea", "select"].includes(tag) || el2.isContentEditable) {
        it.label = labelOf(el2);
        if (el2.type === "checkbox" || el2.type === "radio") it.checked = el2.checked;
        else if (el2.type === "file") it.files = el2.files ? el2.files.length : 0;
        else it.value = clip(valueOf(el2), 80);
        if (tag === "select") it.options = [...el2.options].slice(0, 40).map((o) => o.text.trim());
        if (el2.isContentEditable) it.editable = true;
      }
      if (tag === "a") it.href = clip(el2.href, 160);
      items.push(it);
      if (items.length >= 250) break;
    }
    const dialogs = [...document.querySelectorAll(NOTICE)].filter(visible).map((d) => clip(squash(d.innerText), 300));
    const frames = [...document.querySelectorAll("iframe")].filter(visible).map((f) => clip(f.src, 150));
    return { url: location.href, title: document.title, dialogs, frames, elements: items, text: document.body.innerText.replace(/\n{2,}/g, "\n").slice(0, 3e3) };
  }
  function fileField(selector) {
    if (selector) return findTarget(selector);
    const list = all("input[type=file]"), el2 = list.find((e) => /cv|resume|résumé|резюме|curriculum/i.test([e.name, e.id, e.accept, labelOf(e)].join(" "))) || list[0];
    if (!el2) throw new Error("not found: input[type=file]");
    return el2;
  }
  async function upload(selector, path) {
    if (!/^cv[\\/]/.test(path || "")) throw new Error("upload: path must be under cv/");
    const el2 = fileField(selector);
    const data = Uint8Array.from(atob(await bg("file", { path })), (c) => c.charCodeAt(0));
    const name = path.split(/[\\/]/).pop();
    const dt = new DataTransfer();
    dt.items.add(new File([data], name, { type: name.endsWith(".pdf") ? "application/pdf" : "application/octet-stream" }));
    el2.files = dt.files;
    el2.dispatchEvent(new Event("input", { bubbles: true }));
    el2.dispatchEvent(new Event("change", { bubbles: true }));
    return { files: el2.files.length, name, field: labelOf(el2) };
  }

  // extension/src/events.js
  var outbox = [];
  var outAt = [];
  var flushTimer = null;
  var lastSig = "";
  var lastSigAt = 0;
  function emit(ev, at2) {
    if (!S.shared || !S.tab) return;
    const sig = JSON.stringify(ev);
    if (sig === lastSig && Date.now() - lastSigAt < 2e3) return;
    lastSig = sig;
    lastSigAt = Date.now();
    outbox.push(ev);
    outAt.push(at2 || null);
    if (outbox.length > 100) {
      outbox = outbox.slice(-100);
      outAt = outAt.slice(-100);
    }
    if (!flushTimer) flushTimer = setTimeout(flush, 300);
  }
  function flush() {
    clearTimeout(flushTimer);
    flushTimer = null;
    if (!outbox.length || !S.tab) return Promise.resolve();
    const batch = outbox, ats = outAt;
    outbox = [];
    outAt = [];
    const p = api("POST", "/event", { tab: S.tab, frame: S.frame, url: location.href, title: document.title, events: batch }, 1e4);
    p.then((r) => {
      if (IS_TOP && r) acFed(ats, r);
    });
    return p;
  }
  function labelOf(el2) {
    if (!el2 || el2.nodeType !== 1) return "";
    const l = el2.labels && el2.labels[0] ? el2.labels[0].innerText : "";
    const by = (el2.getAttribute("aria-labelledby") || "").split(" ").map((id) => id && document.getElementById(id)?.innerText || "").join(" ");
    const near = el2.closest("label")?.innerText || "";
    return clip(squash(l || el2.getAttribute("aria-label") || by || el2.placeholder || el2.title || near || el2.name || ""), 100);
  }
  function cssPath(el2) {
    const parts = [];
    for (let e = el2, i = 0; e && e.nodeType === 1 && i < 4; e = e.parentElement, i++) {
      let s = e.tagName.toLowerCase();
      if (e.id) {
        parts.unshift(s + "#" + CSS.escape(e.id));
        break;
      }
      const cls = [...e.classList].filter((c) => !/\d{3,}|^ember|^_/.test(c)).slice(0, 2);
      if (cls.length) s += "." + cls.map((c) => CSS.escape(c)).join(".");
      parts.unshift(s);
    }
    return parts.join(">");
  }
  function describe(el2) {
    const d = { tag: el2.tagName.toLowerCase() };
    const isBox = el2.tagName === "INPUT" && /^(checkbox|radio)$/i.test(el2.type);
    const text = squash(isBox ? labelOf(el2) : el2.innerText || el2.value || el2.getAttribute("aria-label") || el2.title || el2.alt || "");
    if (text) d.text = clip(text, 80);
    if (el2.name) d.name = el2.name;
    if (el2.type && el2.tagName !== "BUTTON") d.type = el2.type;
    if (el2.href) d.href = clip(el2.href, 150);
    d.path = cssPath(el2);
    return d;
  }
  var SECRET = /pass|pwd|card.?(num|no)|cc-|cvc|cvv|ccv|iban|\bpin\b|secret|otp|token|security.?code|ssn|pesel/i;
  function fieldOf(el2) {
    return { label: labelOf(el2), name: el2.name || el2.id || "", tag: el2.tagName.toLowerCase(), path: cssPath(el2) };
  }
  function valueOf(el2) {
    const secret = el2.type === "password" || SECRET.test([el2.name, el2.id, el2.autocomplete, el2.placeholder, el2.getAttribute("aria-label"), labelOf(el2)].join(" "));
    if (secret) return "***";
    return clip(el2.isContentEditable ? el2.innerText.trim() : el2.value, 4e3);
  }
  var isText = (el2) => el2 && (el2.isContentEditable || el2.tagName === "TEXTAREA" || el2.tagName === "INPUT" && !/^(checkbox|radio|file|submit|button|image|reset|hidden|range|color)$/i.test(el2.type));
  var ours = (e) => {
    const p = e.composedPath();
    return host && p.includes(host) || sHost && p.includes(sHost);
  };
  var origin = (e) => {
    const p = e.composedPath();
    return p[0] && p[0].nodeType === 1 ? p[0] : e.target;
  };
  var typing = /* @__PURE__ */ new Map();
  var reported = /* @__PURE__ */ new WeakMap();
  function reportInput(el2) {
    clearTimeout(typing.get(el2));
    typing.delete(el2);
    if (!el2.isConnected) return;
    const v = valueOf(el2);
    if (reported.get(el2) === v) return;
    reported.set(el2, v);
    emit({ type: "input", field: fieldOf(el2), value: v });
  }
  function flushTyping() {
    for (const el2 of [...typing.keys()]) reportInput(el2);
  }
  on(document, "input", (e) => {
    if (!S.shared || S.busy || !e.isTrusted || ours(e)) return;
    const el2 = origin(e).closest ? origin(e).closest('[contenteditable=""],[contenteditable=true]') || origin(e) : origin(e);
    if (!isText(el2)) return;
    clearTimeout(typing.get(el2));
    typing.set(el2, setTimeout(() => reportInput(el2), 1500));
  }, true);
  on(document, "focusout", (e) => {
    if (S.shared && typing.has(origin(e))) reportInput(origin(e));
  }, true);
  on(document, "change", (e) => {
    if (!S.shared || S.busy || !e.isTrusted || ours(e)) return;
    const el2 = origin(e);
    if (el2.tagName === "SELECT") emit({ type: "change", field: fieldOf(el2), value: [...el2.selectedOptions].map((o) => o.text.trim()).join(", ") });
    else if (el2.type === "checkbox" || el2.type === "radio") emit({ type: "change", field: fieldOf(el2), checked: el2.checked, value: clip(el2.value, 100) });
    else if (el2.type === "file") emit({ type: "file", field: fieldOf(el2), files: [...el2.files || []].map((f) => f.name) });
    else if (isText(el2)) reportInput(el2);
  }, true);
  on(document, "click", (e) => {
    if (!S.shared || S.busy || !e.isTrusted || ours(e)) return;
    const t = origin(e);
    if (!t.closest) return;
    const el2 = t.closest("a,button,select,label,summary,input,[role=button],[role=link],[role=tab],[role=menuitem],[role=option],[role=checkbox],[role=radio],[role=switch],[onclick]") || (getComputedStyle(t).cursor === "pointer" ? t : null);
    if (!el2 || isText(el2)) return;
    emit({ type: "click", el: describe(el2) }, { x: e.clientX, y: e.clientY });
  }, true);
  var listening = [];
  function listen(cfg) {
    for (const [t, fn] of listening) document.removeEventListener(t, fn, true);
    listening = (cfg && cfg.events || []).map((t) => {
      const fn = (e) => {
        const el2 = origin(e);
        if (!S.shared || ours(e) || !el2 || !el2.closest) return;
        const hit = cfg.selector ? el2.closest(cfg.selector) : el2;
        if (!hit) return;
        const key = e.key === void 0 ? {} : { key: [...e.key].length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && isText(el2.closest('[contenteditable=""],[contenteditable=true]') || el2) ? "•" : e.key };
        emit({ type: "dom", event: t, trusted: e.isTrusted, at: Math.round(e.timeStamp), el: { ...describe(hit), ..."value" in hit && hit.tagName !== "BUTTON" ? { text: valueOf(hit) } : {} }, ...key });
      };
      document.addEventListener(t, fn, true);
      return [t, fn];
    });
  }
  onStop(listen);
  on(document, "submit", (e) => {
    if (!S.shared || !e.isTrusted) return;
    flushTyping();
    const f = e.target;
    const sb = (e.submitter || f).getBoundingClientRect();
    emit(
      { type: "submit", form: { action: clip(f.action || "", 150), name: f.name || f.id || "", path: cssPath(f) }, button: e.submitter ? describe(e.submitter) : null },
      { x: sb.left + sb.width / 2, y: sb.top + Math.min(sb.height / 2, 40) }
    );
  }, true);
  var selTimer = null;
  var lastSel = "";
  function readSelection() {
    const a = document.activeElement;
    if (a && (a.tagName === "TEXTAREA" || a.tagName === "INPUT" && isText(a)) && a.selectionStart !== a.selectionEnd) {
      if (valueOf(a) === "***") return null;
      return { text: String(a.value || "").slice(a.selectionStart, a.selectionEnd), field: fieldOf(a) };
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return { text: "" };
    const box2 = sel.getRangeAt(0).commonAncestorContainer;
    const el2 = box2.nodeType === 1 ? box2 : box2.parentElement;
    if (el2 && el2.closest && el2.closest('input,textarea,[contenteditable=""],[contenteditable=true]') && valueOf(el2.closest('input,textarea,[contenteditable=""],[contenteditable=true]')) === "***") return null;
    const block = el2 && el2.closest ? el2.closest("p,li,td,th,pre,blockquote,h1,h2,h3,h4,h5,h6,article,section,div") : null;
    return { text: sel.toString(), path: el2 ? cssPath(el2) : "", context: block ? clip(squash(block.innerText), 300) : "" };
  }
  function reportSelection() {
    selTimer = null;
    if (!S.shared || S.busy) return;
    const r = readSelection();
    if (!r) return;
    const text = r.text.trim();
    if (text.length < 2) {
      lastSel = "";
      return;
    }
    if (text === lastSel) return;
    lastSel = text;
    const ev = { type: "selection", text: clip(text, 4e3), url: location.href };
    if (r.field) ev.field = r.field;
    if (r.path) ev.path = r.path;
    if (r.context && r.context !== squash(text)) ev.context = r.context;
    let at2 = null;
    try {
      const a = document.activeElement, sel = window.getSelection();
      const b = r.field && a ? a.getBoundingClientRect() : sel && sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
      if (b && (b.width || b.height)) at2 = { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    } catch (e) {
    }
    emit(ev, at2);
  }
  on(document, "selectionchange", () => {
    if (!S.shared || S.busy) return;
    clearTimeout(selTimer);
    selTimer = setTimeout(reportSelection, 700);
  });
  var NOTICE = "[role=dialog],[role=alertdialog],dialog[open],[aria-modal=true]";
  var ALERT = "[role=alert],[role=status],[aria-live=assertive],[aria-live=polite],[class*=toast],[class*=error],[class*=alert],[class*=snackbar],[class*=notification]";
  var MESSAGES = "[role=log],[class*=message],[class*=chat],[class*=conversation],[class*=thread]";
  var changed = /* @__PURE__ */ new Map();
  var moTimer = null;
  var lastMo = 0;
  var recent = /* @__PURE__ */ new Map();
  var PLAYER = "video-js,.video-js,[class*=vjs-],[class*=media-player],[class*=video-player]";
  var ALERT_MAX = 500;
  function alertBox(el2) {
    for (let b = el2.closest(ALERT); b; b = b.parentElement && b.parentElement.closest(ALERT)) {
      if (b.querySelector("main,nav,header,[role=main],[role=navigation]")) return null;
      if (squash(b.innerText || b.textContent).length <= ALERT_MAX) return b;
    }
    return null;
  }
  function considerNode(n, textOnly) {
    const el2 = n.nodeType === 1 ? n : n.parentElement;
    if (!el2 || el2 === host || !el2.closest || el2.closest("script,style,noscript")) return;
    if (el2.closest(PLAYER)) return;
    let kind = null, box2 = el2;
    const dlg = el2.closest(NOTICE);
    if (dlg) {
      kind = "dialog";
      box2 = dlg;
    } else if (el2.closest(ALERT)) {
      kind = "alert";
      box2 = alertBox(el2);
      if (!box2) return;
    } else if (el2.closest(MESSAGES)) kind = "messages";
    if (!kind) return;
    if (kind === "messages" && (textOnly || n.nodeType !== 1 || squash(n.textContent).length < 10)) return;
    if (!changed.has(box2)) changed.set(box2, kind);
    if (!moTimer) moTimer = setTimeout(flushChanges, Math.max(300, 3e3 - (Date.now() - lastMo)));
  }
  function flushChanges() {
    moTimer = null;
    lastMo = Date.now();
    const items = [...changed.entries()].slice(0, 20);
    changed = /* @__PURE__ */ new Map();
    const now = Date.now();
    for (const [k, t] of recent) if (now - t > 3e4) recent.delete(k);
    const byKind = {};
    for (const [box2, kind] of items) {
      if (!box2.isConnected) continue;
      if (kind === "dialog" && (!visible(box2) || box2.checkVisibility && !box2.checkVisibility({ visibilityProperty: true }))) continue;
      const text = clip(squash(box2.innerText || box2.textContent), kind === "messages" ? 300 : 400);
      if (text.length < 3 || recent.has(text)) continue;
      recent.set(text, now);
      (byKind[kind] = byKind[kind] || []).push(text);
    }
    for (const kind of Object.keys(byKind)) {
      const text = clip(byKind[kind].join(" | "), 600);
      emit(kind === "messages" ? { type: "mutation", kind, text } : { type: "dialog", kind, text });
    }
  }
  var observer = new MutationObserver((muts) => {
    if (!S.shared) return;
    for (const m of muts) {
      if (m.type === "characterData") considerNode(m.target, true);
      else for (const n of m.addedNodes) considerNode(n);
      if (m.type === "attributes") considerNode(m.target, true);
    }
  });
  onStop(() => observer.disconnect());
  function summary() {
    const h1 = squash(document.querySelector("h1")?.innerText);
    const main = document.querySelector("main,[role=main],article") || document.body;
    const body = squash(main ? main.innerText : "");
    return clip((h1 ? h1 + " — " : "") + body.slice(0, 600), 500);
  }
  var lastUrl = location.href;
  var urlTimer = null;
  function urlMaybeChanged(reason) {
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    flushTyping();
    clearTimeout(urlTimer);
    urlTimer = setTimeout(() => emit({ type: "page", reason, url: location.href, title: document.title, summary: summary() }), 900);
  }
  if (IS_TOP) {
    on(window, "popstate", () => urlMaybeChanged("spa"));
    on(window, "hashchange", () => urlMaybeChanged("spa"));
    every(1e3, () => urlMaybeChanged("spa"));
    let hiddenAt = 0;
    onHidden(() => {
      if (hidden()) {
        hiddenAt = hiddenAt || Date.now();
        return;
      }
      if (hiddenAt && Date.now() - hiddenAt >= 6e4) emit({ type: "active", url: location.href, title: document.title, away_s: Math.round((Date.now() - hiddenAt) / 1e3) });
      hiddenAt = 0;
    });
  }

  // extension/src/hover.js
  var hvCur = null;
  function hvPath(el2) {
    const p = [];
    for (let e = el2; e && e !== document.body && e !== document.documentElement; e = e.parentElement) p.push(e);
    return p;
  }
  function hvFire(el2, type, x, y, related) {
    const quiet = /enter|leave/.test(type);
    const init2 = {
      bubbles: !quiet,
      cancelable: !quiet,
      composed: !quiet,
      view: window,
      clientX: x,
      clientY: y,
      button: 0,
      buttons: 0,
      relatedTarget: related || null
    };
    const ev = type.startsWith("pointer") && typeof PointerEvent === "function" ? new PointerEvent(type, Object.assign(init2, { pointerId: 1, pointerType: "mouse", isPrimary: true, width: 1, height: 1, pressure: 0 })) : new MouseEvent(type, init2);
    el2.dispatchEvent(ev);
  }
  function hvLeave(next) {
    const h = hvCur;
    hvCur = null;
    if (!h || !h.el.isConnected) return;
    const { leave } = acHoverChains(hvPath(h.el), next ? hvPath(next) : []), rel = next || null;
    hvFire(h.el, "pointerout", h.x, h.y, rel);
    for (const e of leave) hvFire(e, "pointerleave", h.x, h.y, rel);
    hvFire(h.el, "mouseout", h.x, h.y, rel);
    for (const e of leave) hvFire(e, "mouseleave", h.x, h.y, rel);
  }
  function hvEnter(el2, x, y) {
    const prev = hvCur && hvCur.el.isConnected ? hvCur.el : null;
    if (prev !== el2) {
      hvLeave(el2);
      const { enter } = acHoverChains(prev ? hvPath(prev) : [], hvPath(el2));
      hvFire(el2, "pointerover", x, y, prev);
      for (const e of enter) hvFire(e, "pointerenter", x, y, prev);
      hvFire(el2, "mouseover", x, y, prev);
      for (const e of enter) hvFire(e, "mouseenter", x, y, prev);
    }
    hvFire(el2, "pointermove", x, y, null);
    hvFire(el2, "mousemove", x, y, null);
    hvCur = { el: el2, x, y };
  }
  function hvAway(el2) {
    try {
      if (hvCur && !(el2 && (el2 === hvCur.el || hvCur.el.contains(el2)))) hvLeave(el2 || null);
    } catch (e) {
    }
  }
  async function hvIntoView(el2) {
    const r = el2.getBoundingClientRect(), p = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    if (p.x >= 0 && p.y >= 0 && p.x <= acVw() && p.y <= acVh()) return false;
    el2.scrollIntoView({ behavior: acReduced() ? "auto" : "smooth", block: "nearest", inline: "nearest" });
    let last = "", still = 0;
    for (let i = 0; i < 25 && still < 2; i++) {
      await sleep(60);
      const b = el2.getBoundingClientRect(), k = Math.round(b.left) + "," + Math.round(b.top);
      still = k === last ? still + 1 : 0;
      last = k;
    }
    return true;
  }
  function hvDescribe(el2) {
    const b = el2.getBoundingClientRect(), tag = el2.tagName.toLowerCase();
    const field = /^(input|textarea|select)$/.test(tag);
    const text = field ? labelOf(el2) || el2.getAttribute("placeholder") || "" : el2.innerText || el2.getAttribute("aria-label") || el2.getAttribute("alt") || "";
    const d = { tag, text: clip(squash(text), 100), rect: { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) } };
    if (field && el2.type) d.type = el2.type;
    if (el2.getAttribute("title")) d.title = clip(squash(el2.getAttribute("title")), 100);
    return d;
  }
  function hvWatch(target) {
    const w = { els: /* @__PURE__ */ new Set() }, lines = (s) => new Set(String(s || "").split("\n").map(squash).filter(Boolean));
    const before = document.body ? lines(document.body.innerText) : /* @__PURE__ */ new Set();
    let obs = null;
    if (document.body && typeof MutationObserver === "function") {
      obs = new MutationObserver((recs) => acCollect(w, recs));
      obs.observe(document.body, AC_MUT);
    }
    return () => {
      if (obs) {
        acCollect(w, obs.takeRecords());
        obs.disconnect();
      }
      const fresh = document.body ? [...lines(document.body.innerText)].filter((l) => !before.has(l)) : [];
      const els = [...w.els].filter((e) => e !== target && e.isConnected);
      const tr = acRectOf(target), vw = acVw(), vh = acVh();
      const g = acCluster(els.map((e) => {
        const b = e.getBoundingClientRect();
        return { l: b.left, t: b.top, w: b.width, h: b.height };
      }), vw, vh);
      const out = { changed: !!fresh.length || !!(g && !(tr && acEcho(g.rect, [tr]))) };
      if (fresh.length) out.appeared = clip(fresh.join(" | "), 400);
      return out;
    };
  }
  async function hoverOp(cmd) {
    const el2 = findTarget(cmd.selector, cmd.text);
    if (!visible(el2)) throw new Error("not visible: " + (cmd.selector || cmd.text) + " (a hidden element cannot be hovered)");
    const scrolled = await hvIntoView(el2);
    actionGlow(el2, clip(squash(cmd.note), 60) || "наведение", "hover");
    const events = cmd.events === void 0 || cmd.events === null || cmd.events === "" || as_bool(cmd.events);
    const stop2 = hvWatch(el2);
    let at2 = null;
    if (events) {
      const b = el2.getBoundingClientRect();
      at2 = acAim({ l: b.left, t: b.top, w: b.width, h: b.height }, acVw(), acVh());
      at2 = { x: Math.round(at2.x), y: Math.round(at2.y) };
      hvEnter(el2, at2.x, at2.y);
    }
    await sleep(AC.HOVER_WAIT);
    return Object.assign({ hovered: hvDescribe(el2), events, scrolled }, at2 ? { at: at2 } : {}, stop2());
  }

  // extension/src/real.js
  var same = (a, b) => {
    for (let e = a; e; e = e.parentNode || e.host) if (e === b) return true;
    return false;
  };
  function topAt(x, y) {
    let e = document.elementFromPoint(x, y);
    while (e && e.shadowRoot) {
      const i = e.shadowRoot.elementFromPoint(x, y);
      if (!i || i === e) break;
      e = i;
    }
    return e;
  }
  var nameOf = (e) => `<${e.tagName.toLowerCase()}${e.id ? "#" + e.id : ""}${typeof e.className === "string" && e.className.trim() ? "." + e.className.trim().split(/\s+/)[0] : ""}>`;
  async function pointOf(el2) {
    await acIntoView(el2, "center");
    if (!inView(el2)) el2.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    let over = null, last = "";
    for (const end = Date.now() + 2500; Date.now() < end; await sleep(60)) {
      const r = [...el2.getClientRects()].find((q) => q.width > 0 && q.height > 0) || el2.getBoundingClientRect();
      const l = Math.max(r.left, 0), t = Math.max(r.top, 0), x = (l + Math.min(r.right, innerWidth)) / 2, y = (t + Math.min(r.bottom, innerHeight)) / 2, k = Math.round(x) + "," + Math.round(y);
      if (!r.width || !r.height) {
        over = null;
        last = "";
        continue;
      }
      const hit = topAt(x, y);
      over = hit && (same(hit, el2) || el2.labels && [...el2.labels].some((q) => same(hit, q))) ? null : hit;
      if (hit && !over && k === last) return { x, y };
      last = k;
    }
    throw new Error(over ? `covered: ${nameOf(over)} lies over ${nameOf(el2)}` : `no place to point at: ${nameOf(el2)} has no size or is out of the window`);
  }
  var inView = (el2) => {
    const r = el2.getBoundingClientRect();
    return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  };
  var refuse = (el2) => {
    throw new Error("refused: a send / submit button («" + clip(squash(el2.innerText || el2.value || el2.getAttribute("aria-label") || ""), 60) + "»): a chain never sends; click it only when Yarik explicitly asked to send");
  };
  async function realClick(cmd) {
    const el2 = cmd.selector || cmd.text ? findTarget(cmd.selector, cmd.text) : topAt(Number(cmd.x), Number(cmd.y));
    const button2 = el2 && el2.closest("button,input,[role=button]");
    if (cmd.nosend && button2 && looksLikeSend(button2)) refuse(button2);
    actionGlow(el2, "клик");
    hvAway(el2);
    const p = cmd.selector || cmd.text ? await pointOf(el2) : { x: Number(cmd.x), y: Number(cmd.y) };
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new Error("click: selector, or x and y");
    const clicked = el2 ? clip(squash(el2.innerText || el2.value || el2.tagName), 80) : "";
    await bg("mouse", { ...p, button: cmd.button, double: as_bool(cmd.double), modifiers: [].concat(cmd.modifiers || []) });
    return { clicked, x: Math.round(p.x), y: Math.round(p.y), real: true };
  }
  var focused = () => {
    let e = document.activeElement;
    while (e && e.shadowRoot && e.shadowRoot.activeElement) e = e.shadowRoot.activeElement;
    return e;
  };
  function sends(el2) {
    if (!el2) return null;
    if (el2.isContentEditable) return el2;
    const form = el2.form || el2.closest("form"), b = form && [...form.querySelectorAll("button,input[type=submit],input[type=image]")].find(looksLikeSend);
    return b && el2.type !== "search" && form.getAttribute("role") !== "search" ? b : null;
  }
  async function pressOp(cmd) {
    const el2 = cmd.selector ? find(cmd.selector) : focused(), key = String(cmd.key || "");
    if (!key) throw new Error("press: key");
    const b = cmd.nosend && /(^|\+)(enter|return)$/i.test(key) && sends(el2);
    if (b) refuse(b);
    if (cmd.selector) {
      await acIntoView(el2, "center");
      el2.focus();
    }
    actionGlow(el2 && el2 !== document.body ? el2 : null, "клавиша " + key);
    await bg("keys", { key });
    return { pressed: key, in: el2 ? nameOf(el2) : "" };
  }
  async function keysOp(cmd) {
    const el2 = cmd.selector ? find(cmd.selector) : focused(), submit = as_bool(cmd.submit), text = String(cmd.text ?? "");
    const b = cmd.nosend && submit && sends(el2);
    if (b) refuse(b);
    actionGlow(el2, "ввод");
    if (cmd.selector) {
      if (focused() !== el2) await bg("mouse", await pointOf(el2));
      if (focused() !== el2 && !same(focused(), el2)) el2.focus();
      try {
        el2.setSelectionRange(el2.value.length, el2.value.length);
      } catch (e) {
        if (el2.isContentEditable) {
          const s = getSelection();
          s.selectAllChildren(el2);
          s.collapseToEnd();
        }
      }
    }
    await bg("keys", { text, slowly: as_bool(cmd.slowly), submit });
    return { typed: text.length, ...el2 && "value" in el2 && el2.type !== "password" ? { value: clip(el2.value, 80) } : {}, ...submit ? { pressed: "Enter" } : {} };
  }
  async function dragOp(cmd) {
    const a = findTarget(cmd.from);
    const b = cmd.to ? findTarget(cmd.to) : null;
    actionGlow(a, "тащу");
    const from = await pointOf(a);
    let to = { x: from.x + (Number(cmd.dx) || 0), y: from.y + (Number(cmd.dy) || 0) };
    if (b) {
      const r2 = b.getBoundingClientRect();
      to = { x: r2.left + r2.width / 2, y: r2.top + r2.height / 2 };
      if (to.x < 0 || to.y < 0 || to.x > innerWidth || to.y > innerHeight) throw new Error("drag: both ends must fit in the window at once");
    }
    const r = await bg("drag", { from, to });
    if (b) actionGlow(b, "сюда");
    return { dragged: clip(squash(a.innerText || a.tagName), 60), to: b ? clip(squash(b.innerText || b.tagName), 60) : to, ...r };
  }
  async function uploadFiles(cmd) {
    const el2 = fileField(cmd.selector);
    await bg("filesArm");
    if (el2.matches("input[type=file]")) el2.click();
    else await bg("mouse", await pointOf(el2));
    const r = await bg("filesSet", { paths: cmd.paths });
    return { ...r, names: cmd.paths.map((p) => p.split(/[\\/]/).pop()) };
  }
  async function videoOp(cmd) {
    const seen = (v) => {
      const r = v.getBoundingClientRect();
      return Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    };
    const pick = () => cmd.selector ? find(cmd.selector) : all("video").filter((v) => seen(v) > 0).sort((a, b) => a.paused - b.paused || seen(b) - seen(a))[0];
    let el2 = pick();
    if (!el2 && !IS_TOP) throw new Error("not found: video");
    const n = Math.min(30, Math.max(1, Number(cmd.frames) || 10)), pause = Math.min(1e4, Math.max(0, cmd.interval === void 0 ? 500 : Number(cmd.interval) || 0)), out = [];
    if (cmd.selector) el2.scrollIntoView({ block: "nearest" });
    for (let i = 0; i < n; i++) {
      const t0 = performance.now();
      if (el2 && !el2.isConnected) el2 = pick();
      const r = el2 ? el2.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
      const time = el2 && el2.tagName === "VIDEO" ? `${el2.currentTime.toFixed(1)}/${Number.isFinite(el2.duration) ? el2.duration.toFixed(1) : "live"} s${el2.paused ? " paused" : ""}` : "";
      out.push({ time, jpeg: await bg("frame", { x: r.left, y: r.top, w: r.width, h: r.height }) });
      if (i < n - 1) await sleep(Math.max(0, pause - (performance.now() - t0)));
    }
    return { source: el2 ? nameOf(el2) : "window (no video on the page)", frames: out };
  }

  // extension/src/save.js
  var PIECE = 3 << 20;
  var asUrl = (blob) => new Promise((ok, bad) => {
    const f = new FileReader();
    f.onload = () => ok(f.result);
    f.onerror = () => bad(f.error);
    f.readAsDataURL(blob);
  });
  async function grab(url, key) {
    if (!url.startsWith("blob:" + location.origin + "/")) return;
    try {
      const blob = await (await fetch(url)).blob();
      for (let i = 0; i === 0 || i < blob.size; i += PIECE) {
        await bg("part", { key, data: (await asUrl(blob.slice(i, i + PIECE))).split(",")[1] || "", type: blob.type, last: i + PIECE >= blob.size });
      }
    } catch (e) {
      bg("part", { key, error: "the page has thrown the file away already" }).catch(() => {
      });
    }
  }
  async function sourceOf(el2) {
    const tag = el2.tagName.toLowerCase();
    if (tag === "picture" && el2.querySelector("img")) return sourceOf(el2.querySelector("img"));
    if (tag === "img" || tag === "input" && el2.type === "image") return { url: el2.currentSrc || el2.src, image: true };
    if (tag === "video" || tag === "audio") {
      const url = el2.currentSrc || el2.src;
      if (!url || /^blob:/.test(url)) throw new Error("this player gets its video as a stream, there is no file to save; its pictures: op video");
      return { url };
    }
    if (tag === "canvas") {
      let b = null;
      try {
        b = await new Promise((r) => el2.toBlob(r));
      } catch (e) {
      }
      if (!b) throw new Error("the site does not let this canvas be read: take a screenshot");
      return { url: await asUrl(b), name: (el2.id || "canvas") + ".png" };
    }
    if (tag === "svg") {
      const c = el2.cloneNode(true);
      c.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      return { url: await asUrl(new Blob([new XMLSerializer().serializeToString(c)], { type: "image/svg+xml" })), name: (el2.id || "drawing") + ".svg" };
    }
    if (tag === "a" && /^(https?|blob|data):/.test(el2.href) && el2.href.split("#")[0] !== location.href.split("#")[0]) return { url: el2.href, link: !el2.hasAttribute("download"), name: el2.download };
    if (/^(iframe|embed|object)$/.test(tag)) return { url: el2.src || el2.data };
    if (/^(a|button|input|label|summary)$/.test(tag) || el2.closest("button,[role=button],a")) return null;
    const inner = el2.querySelectorAll("img,video,canvas"), back2 = /url\(["']?(.*?)["']?\)/.exec(getComputedStyle(el2).backgroundImage);
    return inner.length === 1 ? sourceOf(inner[0]) : back2 ? { url: back2[1], image: true } : null;
  }
  async function press2(el2, cmd) {
    const text = squash(el2.innerText || el2.value || el2.getAttribute("aria-label") || el2.title || ""), b = el2.closest("button,input,[role=button]");
    if (b && looksLikeSend(b) && !/download|export|save|print|скач|загруз|завантаж|експорт|экспорт|сохран|збере|pobierz|pdf|csv|xlsx?|docx?|zip/i.test(text)) throw new Error("refused: a send / submit button («" + clip(text, 60) + "»): saving never sends");
    const since = await bg("expect");
    await realClick({ selector: cmd.selector, real: true });
    return bg("caught", { since, ms: Math.max(5, (Number(cmd.timeout) || 120) - 15) * 1e3 });
  }
  async function saveOp(cmd) {
    if (cmd.url) return { files: [await bg("save", { url: new URL(cmd.url, location.href).href, name: cmd.name })] };
    const many = as_bool(cmd.all), els = many ? all(cmd.selector) : [findTarget(cmd.selector)], files = [], errors = [], seen = /* @__PURE__ */ new Set();
    if (!els.length) throw new Error("not found: " + cmd.selector);
    actionGlow(els[0], "сохраняю файл");
    for (const el2 of els.slice(0, 100)) {
      try {
        const s = await sourceOf(el2);
        if (s && seen.has(s.url)) continue;
        if (s && !s.url) throw new Error("an empty address in <" + el2.tagName.toLowerCase() + ">");
        if (!s && many) throw new Error("no file in <" + el2.tagName.toLowerCase() + ">");
        if (s) seen.add(s.url);
        let f = s && await bg("save", { ...s, name: cmd.name || s.name });
        if (!f || f.page) {
          if (many) throw new Error("a page, not a file: " + clip(s.url, 120));
          f = await press2(el2, cmd);
        }
        files.push(f);
      } catch (e) {
        if (!many) throw e;
        errors.push(clip(e.message, 200));
      }
    }
    if (!files.length) throw new Error("nothing saved: " + errors.slice(0, 3).join("; "));
    return { files, ...errors.length ? { failed: errors.length, errors: errors.slice(0, 10) } : {}, ...els.length > 100 ? { left: els.length - 100 } : {} };
  }

  // extension/src/ops.js
  async function probe(cmd) {
    if (!IS_TOP) throw new Error("probe: top page only");
    if (cmd.into) {
      let e = null;
      try {
        e = document.querySelector(cmd.into);
      } catch (_) {
      }
      const r = e && e.getBoundingClientRect();
      if (r && (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth)) {
        e.scrollIntoView({ block: "center", inline: "nearest" });
        await sleep(150);
      }
    }
    const out = { url: location.href, view: [innerWidth, innerHeight], scroll: [Math.round(scrollX), Math.round(scrollY)], dpr: devicePixelRatio };
    out.items = [].concat(cmd.selectors || cmd.selector || []).map((sel) => {
      let list;
      try {
        list = document.querySelectorAll(sel);
      } catch (_) {
        return { sel, error: "bad selector" };
      }
      const o = { sel, n: list.length }, e = list[0];
      if (!e) return o;
      const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
      o.rect = [r.left, r.top, r.width, r.height].map(Math.round);
      o.doc = [Math.round(r.left + scrollX), Math.round(r.top + scrollY)];
      o.shown = r.width > 0 && r.height > 0 && cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0;
      o.inView = r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
      const t = squash(e.innerText || e.textContent || "");
      if (t) o.text = clip(t, 80);
      if (Array.isArray(cmd.props) && cmd.props.length) o.css = Object.fromEntries(cmd.props.map((k) => [k, cs.getPropertyValue(k)]));
      return o;
    });
    if (cmd.script) {
      const id = String(cmd.script);
      out.script = { id, state: PS.state[id] || "idle" };
      if (PS.err[id]) out.script.error = PS.err[id];
      if (PS.notes[id] && PS.notes[id].length) out.script.notes = PS.notes[id].slice();
    }
    return out;
  }
  async function run(cmd) {
    switch (cmd.op) {
      case "snapshot":
        actionGlow(null, "читаю страницу");
        return snapshot();
      case "text": {
        const tel = cmd.selector ? find(cmd.selector) : document.body;
        actionGlow(cmd.selector ? tel : null, cmd.selector ? "читаю" : "читаю страницу");
        return { url: location.href, title: document.title, text: tel.innerText.slice(0, Number(cmd.max) || 2e4) };
      }
      case "navigate":
        return { navigating: cmd.url };
      // done after the result is sent, see execute()
      case "fill":
      case "type": {
        const el2 = find(cmd.selector);
        const typing2 = acTypes(cmd, el2);
        actionGlow(el2, typing2 ? "ввод…" : "ввод");
        hvAway(el2);
        if (typing2) {
          await acIntoView(el2, "center");
          await acType(el2, String(cmd.value ?? ""));
        }
        if (el2.isContentEditable) {
          if (typing2 && squash(el2.innerText) === squash(cmd.value ?? "")) return { value: clip(el2.innerText, 80) };
          return { value: clip(setEditable(el2, cmd.value ?? ""), 80) };
        }
        setValue(el2, cmd.value ?? "");
        return { value: clip(el2.value, 80) };
      }
      case "radio": {
        const opts = [...document.querySelectorAll(`input[name="${CSS.escape(cmd.name)}"]`)];
        if (!opts.length) throw new Error("not found: radio group " + cmd.name);
        const lab = (e) => ((e.labels && e.labels[0] ? e.labels[0].innerText : e.closest("label")?.innerText) || e.value || "").trim();
        const r = opts.find((e) => lab(e) === cmd.text) || opts.find((e) => lab(e).startsWith(cmd.text));
        if (!r) throw new Error("option not found: " + cmd.text);
        actionGlow(r.labels?.[0] || r, "выбор");
        hvAway(r.labels?.[0] || r);
        if (!r.checked) {
          (r.labels?.[0] || r).click();
          if (!r.checked) r.click();
        }
        acNote("выбор · " + lab(r));
        return { checked: r.checked };
      }
      case "click": {
        if (cmd.real !== void 0 || cmd.x !== void 0 || cmd.button || cmd.double || cmd.modifiers) return realClick(cmd);
        const el2 = findTarget(cmd.selector, cmd.text);
        if (cmd.nosend && looksLikeSend(el2)) throw new Error("refused: a send / submit button («" + clip(squash(el2.innerText || el2.value || el2.getAttribute("aria-label") || ""), 60) + "»): a chain never sends; click it only when Yarik explicitly asked to send");
        if (glowOn() && !acReduced() && !hidden()) {
          actionGlow(el2, "клик");
          await acIntoView(el2, "center");
        } else {
          el2.scrollIntoView({ block: "center" });
          actionGlow(el2, "клик");
        }
        hvAway(el2);
        el2.click();
        return { clicked: clip(squash(el2.innerText || el2.value || el2.tagName), 80) };
      }
      case "select": {
        const el2 = find(cmd.selector);
        actionGlow(el2, "выбор");
        hvAway(el2);
        if (Array.isArray(cmd.values)) {
          if (!el2.multiple) throw new Error("values: only for a <select multiple>, this one takes `text`");
          const want2 = cmd.values.map(String), miss = want2.filter((v) => ![...el2.options].some((o) => o.value === v || o.text.trim() === v));
          if (miss.length) throw new Error("option not found: " + miss.join(", "));
          for (const o of el2.options) o.selected = want2.includes(o.value) || want2.includes(o.text.trim());
          el2.dispatchEvent(new Event("input", { bubbles: true }));
          el2.dispatchEvent(new Event("change", { bubbles: true }));
          return { selected: [...el2.selectedOptions].map((o) => o.text.trim()) };
        }
        if (el2.tagName !== "SELECT") {
          const res = await pickCombo(el2, String(cmd.text ?? ""), as_bool(cmd.free));
          acNote("выбор · " + (res.selected || res.value || ""));
          return res;
        }
        const want = String(cmd.text ?? "").toLowerCase();
        const opt = [...el2.options].find((o) => cmd.value != null && o.value === cmd.value || want && o.text.trim().toLowerCase() === want) || [...el2.options].find((o) => want && o.text.toLowerCase().includes(want));
        if (!opt) throw new Error("option not found: " + (cmd.text ?? cmd.value));
        setValue(el2, opt.value);
        acNote("выбор · " + opt.text.trim());
        return { selected: opt.text.trim() };
      }
      case "check": {
        const el2 = find(cmd.selector);
        actionGlow(el2, "выбор");
        hvAway(el2);
        const want = cmd.checked === void 0 ? true : !!cmd.checked && cmd.checked !== "false";
        if (el2.checked !== want) {
          const l = el2.id && document.querySelector(`label[for="${CSS.escape(el2.id)}"]`);
          (l || el2).click();
          if (el2.checked !== want) el2.click();
        }
        acNote(el2.checked ? "отмечено ✓" : "снято");
        return { checked: el2.checked };
      }
      case "hover":
        return hoverOp(cmd);
      // point at an element without clicking, see «hover»
      case "press":
        return pressOp(cmd);
      case "keys":
        return keysOp(cmd);
      case "drag":
        return dragOp(cmd);
      case "video":
        return videoOp(cmd);
      case "save":
        return saveOp(cmd);
      case "upload":
        actionGlow(null, "загружаю файл");
        return cmd.paths ? uploadFiles(cmd) : upload(cmd.selector, cmd.path);
      case "screenshot":
        if (!IS_TOP) throw new Error("screenshot: top page only");
        glowHide(true);
        return bg("screenshot", { cid: cmd.id, fullPage: !!cmd.fullPage, clip: cmd.clip || null }).finally(() => glowHide(false));
      case "ext_reload":
        return bg("reload");
      // apply changed files of the extension without chrome://extensions
      case "scroll": {
        if (cmd.dx !== void 0 || cmd.dy !== void 0) {
          let box2 = cmd.selector ? find(cmd.selector) : document.scrollingElement || document.documentElement;
          if (cmd.selector) while (box2.parentElement && !(/(auto|scroll)/.test(getComputedStyle(box2).overflow) && (box2.scrollHeight > box2.clientHeight || box2.scrollWidth > box2.clientWidth))) box2 = box2.parentElement;
          actionGlow(null, "прокрутка");
          box2.scrollBy({ left: Number(cmd.dx) || 0, top: Number(cmd.dy) || 0, behavior: "instant" });
          await sleep(100);
          return { x: Math.round(box2.scrollLeft), y: Math.round(box2.scrollTop), bottom: box2.scrollTop + box2.clientHeight >= box2.scrollHeight - 2 };
        }
        const sel = cmd.selector ? find(cmd.selector) : document.body;
        sel.scrollIntoView({ block: "center" });
        actionGlow(cmd.selector ? sel : null, "прокрутка");
        return { ok: true };
      }
      case "wait":
        await sleep(Math.min(Number(cmd.ms || 1e3), 15e3));
        return { waited: Number(cmd.ms || 1e3) };
      case "eval":
        actionGlow(null, "скрипт");
        return { value: await bg("eval", { js: String(cmd.js) }) };
      // in the page's own world
      case "script": {
        if (!IS_TOP) throw new Error("page scripts run in the top page only");
        await syncScripts();
        const sc = myScripts().find((s) => s.id === cmd.script);
        if (!sc) throw new Error(`no script ${cmd.script} for ${location.hostname}`);
        actionGlow(null, "скрипт");
        const wait = cmd.wait === void 0 || cmd.wait === null ? 8 : Math.max(0, Math.min(60, Number(cmd.wait) || 0));
        const t0 = Date.now();
        const m = await scriptAction(cmd.script, cmd.action === "stop" ? "stop" : "run", { wait: wait * 1e3, early: !wait });
        if (m.state === "error") throw new Error(m.error);
        return { script: cmd.script, state: m.state, ms: Date.now() - t0 };
      }
      case "probe":
        return probe(cmd);
      // DOM facts as text, without eval (GitHub / Gmail), see probe()
      case "css": {
        const all2 = { ...kvGet("css") };
        if (cmd.persist) {
          if (cmd.css) all2[location.host] = cmd.css;
          else delete all2[location.host];
          await kvSet("css", all2);
        }
        if (cmd.css) addStyle(cmd.css);
        return { host: location.host, saved: !!all2[location.host] };
      }
      default:
        throw new Error("unknown op: " + cmd.op);
    }
  }

  // extension/src/client.js
  var port = null;
  var said = "";
  var unsent = [];
  var post = (m) => {
    try {
      port.postMessage(m);
      return true;
    } catch (e) {
      return false;
    }
  };
  var at = () => ({ url: location.href, title: document.title.slice(0, 150) });
  function connect() {
    if (port || !S.shared || !alive()) return;
    port = chrome.runtime.connect({ name: "client" });
    port.onMessage.addListener((m) => {
      if (m.cmd) return take(m.cmd);
      if (m.status === "offline") S.wasDown = true;
      else if (m.status === "online" && S.wasDown) {
        S.wasDown = false;
        if (IS_TOP) emit({ type: "page", reason: "reconnect", ...at(), summary: summary() });
      }
      if (!S.busy || m.status === "offline") setStatus(m.status);
    });
    port.onDisconnect.addListener(() => {
      port = null;
      if (S.shared) setTimeout(connect, 300);
    });
    const a = at();
    said = JSON.stringify(a);
    post({ hello: { frame: S.frame, page: S.page, ...a } });
    if (S.leaving) post({ leaving: true });
    for (const r of unsent.splice(0)) post({ result: r });
  }
  function disconnect() {
    const p = port;
    port = null;
    if (p) p.disconnect();
  }
  onStop(disconnect);
  var back = null;
  function leaving(ms) {
    S.leaving = true;
    post({ leaving: true });
    clearTimeout(back);
    back = setTimeout(() => {
      S.leaving = false;
      post({ leaving: false });
    }, ms);
  }
  var SIDE_OPS = /^(text|snapshot|probe|screenshot|script|wait|eval)$/;
  var chain = Promise.resolve();
  var running = 0;
  function take(cmd) {
    const p = chain.then(() => execute(cmd));
    if (!SIDE_OPS.test(cmd.op)) chain = p;
  }
  async function execute(cmd) {
    if (S.done.includes(cmd.id)) return;
    S.done.push(cmd.id);
    if (S.done.length > 200) S.done = S.done.slice(-100);
    const cursor = !running;
    running++;
    S.busy = true;
    setStatus("busy", cmd.op);
    if (cursor) acBegin(cmd);
    const t0 = performance.now();
    let res;
    try {
      res = { id: cmd.id, ok: true, data: await run(cmd) };
    } catch (e) {
      res = { id: cmd.id, ok: false, error: String(e && e.message || e) };
    }
    res.ms = Math.round(performance.now() - t0);
    if (--running === 0) S.busy = false;
    if (cursor) acEnd(cmd, res.ok);
    const go = cmd.op === "navigate" && res.ok;
    if (go) leaving(8e3);
    if (!post({ result: res })) unsent.push(res);
    if (!running) setStatus(S.wasDown ? "offline" : "online");
    if (go) {
      if (cmd.reload) location.reload();
      else location.href = cmd.url;
    } else if (cmd.op === "click" && res.ok) await sleep(150);
  }
  every(1e3, () => {
    if (port && JSON.stringify(at()) !== said) {
      const a = at();
      said = JSON.stringify(a);
      post({ at: a });
    }
  });
  on(window, "beforeunload", () => {
    if (S.shared) leaving(3e3);
  });
  on(window, "pagehide", () => {
    flushTyping();
    flush();
    S.leaving = true;
  });
  on(window, "pageshow", (e) => {
    if (!e.persisted) return;
    S.leaving = false;
    S.page = rand();
    if (!S.shared) return;
    disconnect();
    connect();
    if (IS_TOP) emit({ type: "page", reason: "bfcache", ...at(), summary: summary() });
  });

  // extension/src/share.js
  var menu = null;
  function startShared(reason, from) {
    S.shared = true;
    S.wasDown = false;
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["open", "aria-hidden"] });
    if (IS_TOP) emit(Object.assign({ type: /^(share|child)$/.test(reason) ? "share" : "page", reason, url: location.href, title: document.title, summary: summary() }, from ? { from } : {}));
    else emit({ type: "page", reason: "frame", url: location.href, title: document.title });
    setStatus("connecting");
    connect();
  }
  function stopShared() {
    S.shared = false;
    observer.disconnect();
    disconnect();
    setStatus("off");
  }
  async function toggleShare(e) {
    if (e && e.isTrusted === false) return;
    if (!S.shared) {
      await bg("share", { on: true });
      startShared("share");
      return;
    }
    const prev = S.bind;
    emit({ type: "unshare", url: location.href });
    await flush();
    await bg("share", { on: false });
    S.bind = null;
    stopShared();
    releaseTab(prev, "доступ к вкладке забран");
  }
  async function saveBind(b) {
    S.bind = b;
    await bg("bind", { bind: b });
    publishState();
    if (S.shared) {
      emit({ type: "bind", session: b ? b.id : "", label: b ? b.label : "", url: location.href });
      await flush();
    }
  }
  function releaseTab(prev, why) {
    if (prev && prev.id && S.tab) elitra("POST", "/api/send", { origin: prev.id, text: `отпусти вкладку ${S.tab} (${why})` }, 8e3);
  }
  async function bindTo(id, label2) {
    if (!S.shared) await toggleShare();
    await flush();
    if (id && !await elitra("POST", "/api/send", { origin: id, text: `чекни вкладку ${S.tab} (${location.href})` }, 8e3)) return false;
    const prev = S.bind;
    await saveBind({ id, label: label2 });
    if (prev && prev.id !== id) releaseTab(prev, "за неё теперь отвечает " + (label2 || "другая сессия"));
    return true;
  }
  async function connectOrigin(o) {
    closeMenu();
    const label2 = o.label || o.folder || o.name || o.id;
    try {
      sessionStorage.setItem("elitra-origin", o.id);
      sessionStorage.setItem("elitra-origin-label", label2);
    } catch (e) {
    }
    document.documentElement.setAttribute("data-cb-origin", o.id);
    window.dispatchEvent(new CustomEvent("cb-origin", { detail: JSON.stringify({ id: o.id }) }));
    flash("подключаю к " + clip(label2, 24) + "…");
    const ok = await bindTo(o.id, label2).catch(() => false);
    flash(ok ? "подключено к " + clip(label2, 24) : "Elitra не ответил");
  }
  if (IS_TOP) {
    let lastTrusted = 0;
    for (const t of ["pointerdown", "mousedown", "click", "keydown"]) on(window, t, (e) => {
      if (e.isTrusted) lastTrusted = Date.now();
    }, true);
    const asked = (name, fn) => on(window, name, async (e) => {
      const answer = (o) => window.dispatchEvent(new CustomEvent(name + "-result", { detail: JSON.stringify(o) }));
      if (Date.now() - lastTrusted > 5e3) return answer({ ok: false, error: "needs a click" });
      try {
        answer({ ok: await fn(e), tab: S.tab });
      } catch (err) {
        answer({ ok: false, error: String(err && err.message || err) });
      }
    });
    asked("cb-connect", (e) => {
      const d = JSON.parse(e.detail), id = d.id == null ? "" : String(d.id);
      return bindTo(id === "main" ? "" : id, clip(String(d.label || ""), 60));
    });
    asked("cb-unbind", async () => {
      if (S.shared) await toggleShare();
      return true;
    });
  }
  var cmdApi = async (body) => await api("POST", "/cmd", body) || { ok: false, error: "мост выключен" };
  var elitra = async (method, path, data, timeout = 4e3) => {
    try {
      const r = await bg("local", { method, url: "elitra:" + path, body: data && JSON.stringify(data), headers: { "X-Claude-Page-Script": "1" }, timeout });
      return r.status === 200 ? JSON.parse(r.text) : null;
    } catch (e) {
      return null;
    }
  };
  function flash(text, action, ms = action ? 3e4 : 7e3) {
    S.note = text;
    S.noteAction = action || null;
    render();
    clearTimeout(S.noteTimer);
    S.noteTimer = setTimeout(() => {
      S.note = "";
      S.noteAction = null;
      render();
    }, ms);
  }
  async function launch(item, inWindow = false) {
    closeMenu();
    if (!S.shared) await toggleShare();
    await flush();
    flash(inWindow ? "открываю окно терминала…" : "запускаю Claude…");
    const r = await cmdApi({ op: "launch", id: item.id, tab: S.tab, window: inWindow });
    if (!r.ok) {
      flash("не вышло: " + clip(r.error, 120), r.can_window && !inWindow ? { label: "открыть в окне терминала", tip: "Запустить Claude в отдельном окне Windows Terminal, без консоли Elitra", fn: () => launch(item, true) } : null);
      if (/no launcher/.test(r.error || "")) {
        kvSet("launcher", null);
        openMenu();
      }
      return;
    }
    kvSet("launcher", { id: item.id, label: item.label });
    flash("Claude запущен: " + item.label + (r.continue ? " (--continue)" : "") + (r.window ? ", в окне терминала" : ", в консоли Elitra"));
    if (r.term && r.term.id) {
      await openConsole();
      document.dispatchEvent(new CustomEvent("cb-term-open", { detail: JSON.stringify({ id: r.term.id }) }));
    }
    if (S.bind) {
      const prev = S.bind;
      await saveBind(null);
      releaseTab(prev, "её отдали новому Claude: ▸ Claude");
    }
  }
  function quickLaunch(e) {
    if (e && e.isTrusted === false) return;
    const last = kvGet("launcher");
    if (last) launch(last);
    else openMenu();
  }
  var menuOpen = () => !!menu;
  function closeMenu() {
    if (menu) {
      menu.remove();
      menu = null;
    }
  }
  var fetching = null;
  function fetchMenuData() {
    fetching = fetching || elitra("GET", "/api/origins").then((org) => {
      if (org) kvSet("menu", org);
    }).finally(() => {
      fetching = null;
    });
    return fetching;
  }
  async function openMenu(e) {
    if (e && e.isTrusted === false) return;
    if (menu) return closeMenu();
    const m = menu = el("div", "position:absolute;right:0;bottom:calc(100% + 6px);min-width:240px;max-width:420px;max-height:70vh;overflow:auto;background:#24292f;color:#fff;border-radius:7px;padding:6px;box-shadow:0 3px 12px rgba(0,0,0,.45);font:12px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;");
    shadow.appendChild(m);
    const fill2 = () => {
      if (menu !== m) return;
      const origins = (kvGet("menu") || {}).origins || [];
      m.replaceChildren(el("div", "opacity:.7;padding:2px 4px 4px;", origins.length ? "Подключить вкладку к открытой консоли:" : "Нет открытых консолей Claude"));
      for (const o of origins) {
        const row2 = el("div", "display:flex;align-items:center;gap:6px;padding:3px 4px;border-radius:4px;cursor:pointer;");
        row2.title = [o.cwd, o.channel && "канал: " + o.channel, o.live ? "активна" : "не активна"].filter(Boolean).join("\n");
        const dot = el("span", "flex:none;width:8px;height:8px;border-radius:50%;background:" + (o.live ? "#3fb950" : "#6e7681") + ";");
        if (o.live) {
          dot.className = "cbdot";
          dot.style.boxShadow = "0 0 6px 1px #3fb950";
        }
        row2.append(dot, el("span", "flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" + (o.live ? "" : "opacity:.6;"), clip(o.label || o.folder || o.name || o.id, 28) + (o.title ? " · " + clip(o.title, 44) : "")));
        row2.addEventListener("mouseenter", () => {
          row2.style.background = "rgba(255,255,255,.12)";
        });
        row2.addEventListener("mouseleave", () => {
          row2.style.background = "";
        });
        row2.addEventListener("click", (ev) => {
          if (ev.isTrusted) connectOrigin(o);
        });
        m.appendChild(row2);
      }
    };
    fill2();
    await fetchMenuData();
    fill2();
  }

  // extension/src/scripts.js
  var hostMatches = (p, h) => p === "*" || (p === "file" ? IS_FILE : !IS_FILE && (h === p || h.endsWith("." + p)));
  var myScripts = () => kvGet("scripts").list.map((s) => s.id === ELITRA_ID ? { ...s, match: ["*"], auto: S.console } : s).filter((s) => (s.match || []).some((p) => hostMatches(p, location.hostname.toLowerCase())));
  var byId = (id) => myScripts().find((s) => s.id === id);
  var PS = { ver: {}, state: {}, live: {}, err: {}, notes: {}, waiters: {}, loading: /* @__PURE__ */ new Set(), auto: null, reconciling: Promise.resolve() };
  var isActive = (id) => PS.state[id] === "running" || PS.state[id] === "starting";
  var EARLY = /* @__PURE__ */ new Map();
  onStop(() => {
    for (const st of EARLY.values()) st.remove();
  });
  function addStyle(css) {
    const st = document.createElement("style");
    st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
    return st;
  }
  function syncCss() {
    const want = new Map(myScripts().filter((s) => s.css && (s.auto || isActive(s.id))).map((s) => [s.id, s.css]));
    for (const [id, st] of EARLY) if (!want.has(id)) {
      st.remove();
      EARLY.delete(id);
    }
    for (const [id, css] of want) {
      const st = EARLY.get(id);
      if (st && st.isConnected) {
        if (st.textContent !== css) st.textContent = css;
      } else EARLY.set(id, addStyle(css));
    }
  }
  async function syncScripts() {
    await bg("sync").catch(() => {
    });
    kvChanged({ scripts: { newValue: (await chrome.storage.local.get({ scripts: kvGet("scripts") })).scripts } }, "local");
    await PS.reconciling;
  }
  async function reconcile() {
    const list = myScripts();
    render();
    for (const id of Object.keys(PS.ver)) if (isActive(id) && !list.some((s) => s.id === id)) scriptAction(id, "stop");
    await Promise.all(list.map(async (s) => {
      if (isActive(s.id) && PS.ver[s.id] !== s.ver) {
        const m = await scriptAction(s.id, "hot");
        if (m.state === "error") flash(`«${s.name}» (новый код): ` + clip(m.error, 100));
      } else if (s.auto && PS.auto && !PS.auto.has(s.id)) autoRun(s);
    }));
  }
  function autoRun(s) {
    PS.auto.add(s.id);
    scriptAction(s.id, "run").then((m) => {
      if (m.state === "error" && !S.noScripts && !/^скрипт:/.test(S.note)) flash(`«${s.name}»: ` + clip(m.error, 100));
    });
  }
  function startScripts() {
    PS.auto = /* @__PURE__ */ new Set();
    send({ action: "report" });
    for (const s of myScripts()) if (isActive(s.id)) PS.auto.add(s.id);
    else if (s.auto) autoRun(s);
  }
  var widgetsOf = (s) => Array.isArray(s.widgets) && s.widgets.length ? s.widgets : [{ type: "mode" }];
  function scriptValues(s) {
    const v = {};
    for (const w of widgetsOf(s)) if (w.value && w.default !== void 0) v[w.value] = w.default;
    return Object.assign(v, kvGet("values")[s.id]);
  }
  function saveValue(s, name, value) {
    if (!widgetsOf(s).some((w) => w.value === name && ["slider", "toggle", "select"].includes(w.type))) return;
    const all2 = kvGet("values");
    kvSet("values", { ...all2, [s.id]: { ...all2[s.id], [name]: value } });
  }
  function setSetting(s, name, value, quiet) {
    saveValue(s, name, value);
    if (PS.live[s.id]) delete PS.live[s.id][name];
    if (isActive(s.id)) send({ id: s.id, action: "value", name, value });
    if (!quiet) render();
  }
  async function setAuto(s, auto) {
    const r = await cmdApi({ op: "script_auto", id: s.id, auto });
    if (!r.ok) {
      flash("не вышло: " + clip(r.error, 80));
      return false;
    }
    if (PS.auto) PS.auto.add(s.id);
    await syncScripts();
    return true;
  }
  var modeOf = (s) => s.auto ? "auto" : isActive(s.id) ? "on" : "off";
  async function setMode(s, mode) {
    if (mode === "auto" !== !!s.auto && !await setAuto(s, mode === "auto")) return;
    if (mode !== "off" !== isActive(s.id)) await runOrStop(s, mode === "off" ? "stop" : "run");
    flash(`«${s.name}»: ` + { off: "выключен", on: "включён на этой странице", auto: "включён и запускается сам" }[mode]);
  }
  async function runOrStop(s, action) {
    const m = await scriptAction(s.id, action);
    if (m.state === "error" && !/^скрипт:/.test(S.note)) flash("не вышло: " + clip(m.error, 100));
    return m;
  }
  async function doAction(s, what) {
    const running2 = isActive(s.id);
    if (what === "toggle") what = running2 ? "stop" : "run";
    if (what === "stop" && s.auto) return setMode(s, "off");
    if (what === "run" || what === "stop") return runOrStop(s, what);
    if (what === "auto") {
      if (await setAuto(s, !s.auto)) flash(`«${s.name}»: автозапуск ${s.auto ? "выключен" : "включён"}`);
      return;
    }
    if (!running2) {
      const m = await scriptAction(s.id, "run");
      if (m.state !== "running") return m.state === "error" ? null : flash(`«${s.name}» не ждёт команд`);
    }
    send({ id: s.id, action: "do", name: what });
  }
  var send = (a) => document.dispatchEvent(new CustomEvent("cb-script-run", { detail: JSON.stringify(a) }));
  function scriptAction(id, action, { wait = 8e3, early = false } = {}) {
    return new Promise((resolve) => {
      const s = byId(id);
      const fail = (error) => {
        const m = { id, state: "error", error };
        onState(m);
        resolve(m);
      };
      if (!s && action !== "stop") return fail("нет такого скрипта для этого сайта");
      if (action === "stop" && !PS.ver[id]) return resolve({ id, state: "stopped" });
      const w = (m) => {
        if (m.state === "starting" && !early) return false;
        clearTimeout(timer);
        resolve(m);
        return true;
      };
      const timer = setTimeout(() => {
        PS.waiters[id] = (PS.waiters[id] || []).filter((x) => x !== w);
        resolve(PS.state[id] === "starting" ? { id, state: "starting" } : { id, state: "error", error: `скрипт не ответил за ${Math.round(wait / 1e3)} с` });
      }, Math.max(wait, early ? 3e3 : 0));
      (PS.waiters[id] = PS.waiters[id] || []).push(w);
      if (action === "run" && PS.loading.has(id)) return;
      (async () => {
        PS.loading.add(id);
        if (action !== "stop" && PS.ver[id] !== s.ver) {
          await bg("load", { id });
          PS.ver[id] = s.ver;
        }
        if (S.noScripts) {
          S.noScripts = false;
          render();
        }
        send({ id, action, ver: s && s.ver, values: s ? scriptValues(s) : {}, scene: !!(s && s.scene), keep: !!(s && s.css) });
      })().catch((e) => {
        if (/пользовательские скрипты/.test(e.message)) S.noScripts = true;
        onState({ id, state: "error", error: e.message });
      }).finally(() => PS.loading.delete(id));
    });
  }
  function onState(m) {
    if (!m.id) return;
    if (m.ver) PS.ver[m.id] = m.ver;
    if (m.flash) {
      const n = PS.notes[m.id] = PS.notes[m.id] || [];
      n.push(clip(m.flash, 300));
      if (n.length > 5) n.shift();
      return flash(clip(m.flash, 140));
    }
    if (m.set && typeof m.set === "object") {
      const s = byId(m.id);
      PS.live[m.id] = Object.assign(PS.live[m.id] || {}, m.set);
      if (s) for (const [k, v] of Object.entries(m.set)) saveValue(s, k, v);
      return render();
    }
    PS.state[m.id] = m.state;
    if (m.state === "error") PS.err[m.id] = String(m.error || "");
    else if (m.state !== "starting") delete PS.err[m.id];
    if (!isActive(m.id)) delete PS.live[m.id];
    if (PS.waiters[m.id]) PS.waiters[m.id] = PS.waiters[m.id].filter((w) => !w(m));
    if (m.id === ELITRA_ID && m.state !== "starting") bg("keep", { present: m.state === "running" }).catch(() => {
    });
    if (m.state === "error" && !S.noScripts) flash("скрипт: " + clip(m.error, 100));
    render();
  }
  if (IS_TOP) {
    onKv("scripts", () => {
      PS.reconciling = PS.reconciling.then(reconcile, reconcile);
    });
    onKv("values", render);
    const detail = (fn) => (e) => {
      let m;
      try {
        m = JSON.parse(e.detail);
      } catch (_) {
        return;
      }
      if (m) fn(m);
    };
    on(document, "cb-script-state", detail(onState));
    on(document, "cb-script-fetch", detail(async (m) => {
      const reply = (o) => document.dispatchEvent(new CustomEvent("cb-script-fetch-result", { detail: JSON.stringify({ rid: m.rid, ...o }) }));
      if (!isActive(m.id) || !byId(m.id)) return reply({ error: "panel.fetch: the script is not running on this page" });
      const own = m.id === ELITRA_ID;
      if (!own && !S.bind) return reply({ error: "panel.fetch: вкладка не подвязана к консоли (🔗): скрипт сайта не может обращаться к Elitra / Claude" });
      const headers = { "X-Claude-Page-Script": String(m.id), ...own ? {} : { "X-Claude-Tab": S.tab, "X-Claude-Bind": S.bind.id || "main" } };
      try {
        reply(await bg("local", { url: String(m.url), method: m.method, body: m.body, headers }));
      } catch (e) {
        reply({ error: "panel.fetch: " + e.message });
      }
    }));
  }

  // extension/src/console.js
  var SHARED = ["tchat", "order"];
  var consoleLoaded = () => isActive(ELITRA_ID);
  function initView(view) {
    S.view = view && typeof view === "object" ? view : Object.fromEntries(Object.entries(kvGet("console")).filter(([k]) => !SHARED.includes(k)));
  }
  function publishConsole() {
    const all2 = kvGet("console"), v = JSON.stringify({ ...Object.fromEntries(SHARED.filter((k) => k in all2).map((k) => [k, all2[k]])), ...S.view });
    const de = document.documentElement;
    if (de.getAttribute("data-cb-console") !== v) de.setAttribute("data-cb-console", v);
  }
  function setPrefs(p) {
    const all2 = { ...kvGet("console") };
    let own = false;
    for (const [k, v] of Object.entries(p)) {
      if (!/^[a-zA-Z]{1,24}$/.test(k)) continue;
      for (const o of SHARED.includes(k) ? [all2] : [all2, S.view]) if (v === null) delete o[k];
      else o[k] = v;
      own = own || !SHARED.includes(k);
    }
    if (JSON.stringify(all2).length > 4e3) return;
    kvSet("console", all2);
    if (own) bg("keep", { view: S.view }).catch(() => {
    });
    publishConsole();
  }
  async function openConsole(press3) {
    if (!consoleLoaded()) {
      flash("открываю…", null, 12e4);
      await booted.ready;
    }
    if (consoleLoaded()) {
      if (S.note === "открываю…") flash("");
      if (press3) pressIts(press3);
      else if (!S.view.open) {
        if (PS.state[ELITRA_ID] === "running") toggle();
        else setPrefs({ open: true });
      }
      return;
    }
    S.console = true;
    bg("keep", { console: true }).catch(() => {
    });
    setPrefs({ open: !press3 });
    if (!myScripts().some((s) => s.id === ELITRA_ID)) await syncScripts();
    const m = await scriptAction(ELITRA_ID, "run");
    S.plain = m.state === "error";
    if (!S.plain) {
      flash("");
      if (press3) pressIts(press3);
    } else if (S.noScripts) flash("");
    else flash("консоль не открылась: " + clip(m.error, 100));
  }
  async function pressIts(selector) {
    for (let i = 0; i < 100; i++) {
      const b = document.querySelector(selector);
      if (b) {
        if (b.getAttribute("aria-expanded") !== "true") b.click();
        return;
      }
      await sleep(50);
    }
  }
  var toggle = () => document.dispatchEvent(new Event("elitra-console-toggle"));
  if (IS_TOP) {
    on(window, "cb-console-set", (e) => {
      let p;
      try {
        p = JSON.parse(e.detail);
      } catch (_) {
        return;
      }
      if (p && typeof p === "object" && !Array.isArray(p)) setPrefs(p);
    });
    onKv("console", publishConsole);
    on(document, "keydown", (e) => {
      if (!e.isTrusted) return;
      if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === "KeyC") {
        e.preventDefault();
        e.stopPropagation();
        quickLaunch();
        return;
      }
      if (e.code !== "Backquote" || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.repeat || e.isComposing || e.defaultPrevented || consoleLoaded()) return;
      const t = e.composedPath()[0];
      if (t && t.nodeType === 1 && (t.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t.tagName) || t.tagName === "INPUT" && !/^(button|checkbox|radio|range|submit|reset|color|file|image)$/i.test(t.type))) return;
      e.preventDefault();
      openConsole();
    }, true);
    on(document, "mousedown", (e) => {
      if (menuOpen() && !ours(e)) closeMenu();
    }, true);
  }
  var solo = false;
  on(window, "keydown", (e) => {
    if (!e.repeat) solo = e.code === "ControlRight" && !(e.shiftKey || e.metaKey || e.altKey);
  }, true);
  on(window, "pointerdown", () => {
    solo = false;
  }, true);
  on(window, "blur", () => {
    solo = false;
  });
  on(window, "keyup", (e) => {
    if (e.code === "ControlRight" && solo && e.isTrusted) {
      if (!IS_TOP) window.top.postMessage({ cbBridge: 1, kind: "console-key" }, "*");
      else if (!consoleLoaded()) openConsole();
    }
    solo = false;
  }, true);
  var keyFromFrame = () => consoleLoaded() ? toggle() : openConsole();

  // extension/src/corner.js
  var CORNER_CSS = `.c{display:flex;gap:6px;pointer-events:none}
.c button{all:unset;box-sizing:border-box;position:relative;width:34px;height:34px;display:flex;align-items:center;justify-content:center;border-radius:50%;cursor:pointer;
  background:#161b22e6;border:1px solid #3d4654;color:#8b949e;box-shadow:0 2px 8px rgba(0,0,0,.35);font:700 20px/1 system-ui,-apple-system,Segoe UI,sans-serif;
  opacity:0;pointer-events:none;transition:opacity .15s,background .12s,color .12s,transform .12s}
.c button:first-child{font-size:18px}
.c.near button,.c:has(button:focus-visible) button{opacity:1;pointer-events:auto}
.c button:hover{background:#232b38;color:#f0f3f6;transform:scale(1.1)}
.c button:active{transform:scale(.96)}
.c button:focus-visible{outline:2px solid #7aa2f7;outline-offset:2px}
.c .bound{color:hsl(var(--bh) 92% 70%);border-color:hsl(var(--bh) 70% 55% / .6);background:hsl(var(--bh) 70% 30% / .9)}
.c .shared{border-color:#3fb950;color:#7ee787;box-shadow:0 0 0 1px #3fb950,0 0 10px 2px #3fb95099}
@media (prefers-reduced-motion:reduce){.c button{transition:none}}`;
  var row = null;
  var link = null;
  var dots = null;
  function button(text, fn) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      if (e.isTrusted) fn();
    });
    row.appendChild(b);
    return b;
  }
  var label = (b, text) => {
    b.title = text;
    b.setAttribute("aria-label", text.split("\n")[0]);
  };
  function corner() {
    row = document.createElement("div");
    row.className = "c";
    label(button("✳", () => openConsole()), "Открыть консоль Claude (правый Ctrl)");
    link = button("", () => openConsole(".ec-bindbtn .ec-bl"));
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), path = document.createElementNS(svg.namespaceURI, "path");
    for (const [k, v] of Object.entries({ width: 16, height: 16, viewBox: "0 0 12 12", fill: "none", stroke: "currentColor", "stroke-width": 1.5, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(k, v);
    path.setAttribute("d", "M4.6 7.4l2.8-2.8 M5.2 3.6l.9-.9a2.1 2.1 0 0 1 3 3l-.9.9 M6.8 8.4l-.9.9a2.1 2.1 0 0 1-3-3l.9-.9");
    svg.appendChild(path);
    link.appendChild(svg);
    dots = button("⋮", () => openConsole(".ec-dots"));
    if (matchMedia("(hover: none)").matches) row.classList.add("near");
    else watch();
    return row;
  }
  function paintCorner() {
    const b = S.bind, o = b && ((kvGet("menu") || {}).origins || []).find((x) => x.id === b.id);
    link.className = b ? "bound" : "";
    if (b) link.style.setProperty("--bh", o && Number.isInteger(o.hue) ? o.hue : acHue(b.id));
    label(link, b ? "Привязка вкладки: " + (b.label || "главная") : "Привязать вкладку к сессии");
    dots.className = S.shared ? "shared" : "";
    label(dots, "Claude и скрипты сайта" + (S.shared ? "\nВкладка раздана Claude" : ""));
  }
  function watch() {
    let raf = 0, timer = 0, x = -9999, y = -9999;
    const check = () => {
      raf = 0;
      const r = row.getBoundingClientRect();
      if (!r.width) return;
      if (Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)) <= 150) {
        clearTimeout(timer);
        timer = 0;
        row.classList.add("near");
      } else if (!timer && row.classList.contains("near")) timer = setTimeout(() => {
        timer = 0;
        row.classList.remove("near");
      }, 250);
    };
    const at2 = (px, py) => {
      x = px;
      y = py;
      raf = raf || requestAnimationFrame(check);
    };
    on(window, "pointermove", (e) => at2(e.clientX, e.clientY), { capture: true, passive: true });
    on(document.documentElement, "mouseleave", () => at2(-9999, -9999));
  }

  // extension/src/badge.js
  var host = null;
  var sHost = null;
  var box = null;
  var shadow = null;
  onStop(() => {
    for (const h of [host, sHost]) if (h) h.remove();
    host = sHost = null;
  });
  var COLORS = { off: "#57606a", online: "#1a7f37", busy: "#9a6700", offline: "#cf222e", connecting: "#57606a" };
  var TEXTS = { online: "Elitra: вкладка подключена", busy: "Elitra: выполняю", offline: "Elitra: сервер выключен", connecting: "Elitra: подключаюсь…" };
  function setStatus(state, extra) {
    S.status = state;
    S.extra = extra || "";
    render();
  }
  function el(tag, css, text) {
    const e = document.createElement(tag);
    e.style.cssText = css;
    if (text) e.textContent = text;
    return e;
  }
  var STATUS_COLORS = {
    running: "#2da44e",
    ok: "#2da44e",
    on: "#2da44e",
    up: "#2da44e",
    starting: "#d4a72c",
    busy: "#d4a72c",
    stopped: "#8c959f",
    off: "#8c959f",
    idle: "#8c959f",
    failed: "#cf222e",
    error: "#cf222e",
    down: "#cf222e"
  };
  var fill = (text, vals) => String(text).replace(/\{(\w+)\}/g, (_, k) => vals[k] === void 0 ? "" : typeof vals[k] === "number" ? Math.round(vals[k] * 100) / 100 : vals[k]);
  var themed = false;
  var LINE = () => themed ? "currentColor" : "rgba(255,255,255,.5)";
  var clickOn = (e, fn) => e.addEventListener("click", (ev) => {
    ev.stopPropagation();
    if (ev.isTrusted) fn();
  });
  var shownNow = (w, running2) => !(w.when === "running" && !running2 || w.when === "stopped" && running2);
  function widgetEl(s, w, vals, running2, css) {
    let e = null;
    const click = clickOn;
    const label2 = w.label === void 0 ? "" : fill(w.label, vals);
    switch (w.type) {
      case "mode": {
        const mode = modeOf(s);
        e = el("span", "display:inline-flex;align-items:center;border:1px solid " + LINE() + ";border-radius:5px;overflow:hidden;");
        e.appendChild(el("span", "padding:1px 7px;white-space:nowrap;" + (themed ? "" : "background:rgba(0,0,0,.25);"), clip(label2 || s.name, 22)));
        for (const [m, text, tip, on2] of [
          ["off", "выкл", "Остановить и не запускать при загрузке", "#57606a"],
          ["on", "вкл", "Запустить только на этой странице", "#0969da"],
          ["auto", "авто", "Запускать при каждой загрузке: " + (s.match || []).join(", "), "#1a7f37"]
        ]) {
          const b = el("button", "font:inherit;border:0;border-left:1px solid " + LINE() + ";padding:1px 7px;cursor:pointer;" + (mode === m ? "color:#fff;background:" + on2 + ";font-weight:600;" : themed ? "color:inherit;background:transparent;" : "color:#fff;background:rgba(0,0,0,.15);opacity:.8;"), text);
          b.title = tip;
          click(b, () => {
            if (modeOf(s) !== m) setMode(s, m);
          });
          e.appendChild(b);
        }
        break;
      }
      case "run":
        e = el("button", css, (running2 ? "■ " : "▶ ") + clip(label2 || s.name, 22));
        e.title = running2 ? `Остановить «${s.name}»` : `Запустить «${s.name}» на этой странице`;
        click(e, () => doAction(s, "toggle"));
        break;
      case "auto":
        e = el("button", css + (s.auto ? "background:#1a7f37;color:#fff;" : ""), (label2 || "авто") + (s.auto ? " ✓" : ""));
        e.title = (s.auto ? "Запускается сам при каждой загрузке: " : "Запускать сам при каждой загрузке: ") + (s.match || []).join(", ") + ". Клик: " + (s.auto ? "выключить" : "включить");
        click(e, () => doAction(s, "auto"));
        break;
      case "button":
        e = el("button", css, label2 || w.do);
        click(e, () => doAction(s, w.do));
        break;
      case "toggle": {
        const on2 = !!vals[w.value];
        e = el("button", css + (on2 ? "background:#1a7f37;color:#fff;" : ""), (label2 || w.value) + (on2 ? " ✓" : ""));
        click(e, () => setSetting(s, w.value, !on2));
        break;
      }
      case "slider": {
        e = el("label", "display:inline-flex;align-items:center;gap:4px;cursor:pointer;");
        const out = el("span", "min-width:2.2em;text-align:right;font-variant-numeric:tabular-nums;");
        const r = document.createElement("input");
        r.type = "range";
        r.min = w.min ?? 0;
        r.max = w.max ?? 100;
        r.step = w.step ?? 1;
        r.value = vals[w.value] ?? w.min ?? 0;
        r.style.cssText = `width:${w.width || 80}px;margin:0;accent-color:${themed ? "currentColor" : "#fff"};cursor:pointer;`;
        const show = () => {
          out.textContent = r.value + (w.unit || "");
        };
        show();
        r.addEventListener("pointerdown", () => {
          S.holdRender = true;
        });
        const release = () => {
          if (S.holdRender) {
            S.holdRender = false;
            if (S.renderPending) {
              S.renderPending = false;
              render();
            }
          }
        };
        r.addEventListener("pointerup", release);
        r.addEventListener("change", release);
        r.addEventListener("input", (ev) => {
          if (!ev.isTrusted) return;
          show();
          setSetting(s, w.value, Number(r.value), true);
        });
        if (label2) e.appendChild(el("span", "", label2));
        e.append(r, out);
        break;
      }
      case "select": {
        e = el("label", "display:inline-flex;align-items:center;gap:4px;");
        const sel = el("select", "font:inherit;border-radius:5px;padding:0 3px;border:1px solid " + LINE() + ";" + (themed ? "color:inherit;background:transparent;" : "color:#fff;background:rgba(0,0,0,.35);"));
        for (const o of w.options) {
          const opt = document.createElement("option");
          const v = typeof o === "object" ? o.value : o;
          opt.value = JSON.stringify(v);
          opt.textContent = typeof o === "object" ? o.label ?? String(v) : String(v);
          opt.style.cssText = "color:#000;";
          if (JSON.stringify(vals[w.value]) === opt.value) opt.selected = true;
          sel.appendChild(opt);
        }
        sel.addEventListener("change", (ev) => {
          if (ev.isTrusted) setSetting(s, w.value, JSON.parse(sel.value));
        });
        if (label2) e.appendChild(el("span", "", label2));
        e.appendChild(sel);
        break;
      }
      case "text":
        e = el("span", "white-space:nowrap;", clip(fill(w.text, vals), 80));
        break;
      case "status": {
        const st = String(vals[w.value] ?? "");
        e = el("span", "display:inline-flex;align-items:center;gap:4px;white-space:nowrap;");
        e.append(el("span", `width:8px;height:8px;border-radius:50%;background:${STATUS_COLORS[st.toLowerCase()] || "#8c959f"};box-shadow:0 0 0 1px ${themed ? "currentColor" : "rgba(255,255,255,.6)"};`));
        if (label2 || st) e.append(el("span", "", label2 || st));
        if (!w.tooltip) e.title = st;
        break;
      }
      case "slot":
        e = document.createElement("slot");
        e.name = "cb-" + s.id + "-" + w.name;
        break;
      case "separator":
        e = el("span", "width:1px;align-self:stretch;background:" + LINE() + ";margin:1px 2px;");
        break;
      default:
        return null;
    }
    if (e && w.tooltip) e.title = fill(w.tooltip, vals);
    return e;
  }
  function stateMark(s) {
    const st = PS.state[s.id];
    if (st !== "starting" && st !== "error") return null;
    const e = el("span", "display:inline-block;flex:none;width:9px;height:9px;border-radius:50%;box-sizing:border-box;" + (st === "starting" ? "border:2px solid currentColor;border-right-color:transparent;" : "background:#cf222e;box-shadow:0 0 0 1px rgba(255,255,255,.6);"));
    e.setAttribute("data-cb-state", st);
    e.title = st === "starting" ? `«${s.name}» запускается…` : `«${s.name}»: ошибка — ${PS.err[s.id] || ""}`;
    if (st === "starting") try {
      e.animate([{ transform: "rotate(0)" }, { transform: "rotate(360deg)" }], { duration: 800, iterations: Infinity });
    } catch (err) {
    }
    return e;
  }
  function scriptGroup(s, css) {
    const running2 = isActive(s.id);
    const vals = Object.assign(scriptValues(s), PS.live[s.id] || {}, { name: s.name });
    const g = el("span", "display:inline-flex;align-items:center;gap:4px;");
    g.title = s.name;
    const mark = stateMark(s);
    if (mark) g.appendChild(mark);
    for (const w of widgetsOf(s)) {
      if (!shownNow(w, running2)) continue;
      const e = widgetEl(s, w, vals, running2, css);
      if (e) g.appendChild(e);
    }
    return g;
  }
  var DOCK_CSS = `
.cbd{display:flex;flex-direction:column;gap:8px;font:var(--cbd-font,12px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif);color:inherit}
.cbd-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.cbd-script{display:flex;flex-direction:column;align-items:flex-start;gap:6px;padding-top:8px;border-top:var(--cbd-sep,1px solid rgba(255,255,255,.12))}
.cbd-name{font-weight:600;white-space:normal;overflow-wrap:anywhere}
.cbd-btn,.cbd-sw,.cbd-seg button{font:inherit;margin:0;min-height:30px;padding:5px 11px;display:inline-flex;align-items:center;gap:7px;line-height:1.2;white-space:nowrap;cursor:pointer;
 color:var(--cbd-btn-fg,inherit);background:var(--cbd-btn-bg,linear-gradient(180deg,rgba(255,255,255,.11),rgba(255,255,255,.05)));border:var(--cbd-btn-border,1px solid rgba(255,255,255,.24));
 border-radius:var(--cbd-radius,7px);box-shadow:var(--cbd-btn-shadow,0 1px 2px rgba(0,0,0,.35));transition:background-color .12s,border-color .12s,box-shadow .12s,transform .12s,color .12s}
.cbd-btn:hover:not(:disabled),.cbd-sw:hover:not(:disabled){background:var(--cbd-hover-bg,rgba(122,162,247,.2));border-color:var(--cbd-hover-line,#7aa2f7);box-shadow:var(--cbd-hover-shadow,0 3px 10px rgba(0,0,0,.4));transform:var(--cbd-lift,translateY(-1px))}
.cbd-btn:active:not(:disabled),.cbd-sw:active:not(:disabled){background:var(--cbd-active-bg,rgba(122,162,247,.1));box-shadow:var(--cbd-active-shadow,inset 0 2px 5px rgba(0,0,0,.5));transform:var(--cbd-press,translateY(1px))}
.cbd :focus-visible{outline:2px solid var(--cbd-focus,#7aa2f7);outline-offset:2px}
.cbd-btn.on,.cbd-btn.primary{background:var(--cbd-on-bg,#4c7bd9);color:var(--cbd-on-fg,#fff);border-color:var(--cbd-on-line,#9bb8fa);font-weight:600}
.cbd-btn.on:hover:not(:disabled),.cbd-btn.primary:hover:not(:disabled){background:var(--cbd-on-hover-bg,#5f8ae6);color:var(--cbd-on-fg,#fff)}

.cbd-tr{flex:none;position:relative;width:30px;height:17px;border-radius:var(--cbd-sw-radius,9px);background:var(--cbd-sw-off,rgba(255,255,255,.16));box-shadow:inset 0 0 0 1px var(--cbd-sw-line,rgba(255,255,255,.35));transition:background-color .12s}
.cbd-tr::after{content:"";position:absolute;top:2px;left:2px;width:13px;height:13px;border-radius:var(--cbd-knob-radius,50%);background:var(--cbd-knob,#fff);box-shadow:0 1px 2px rgba(0,0,0,.45);transition:transform .12s}
.cbd-sw[aria-pressed="true"] .cbd-tr{background:var(--cbd-sw-on,#2ea043)}
.cbd-sw[aria-pressed="true"] .cbd-tr::after{transform:translateX(13px)}
.cbd-st{font-size:.9em;font-weight:700;padding:0 7px;line-height:16px;border-radius:var(--cbd-pill-radius,999px);background:var(--cbd-chip-bg,rgba(255,255,255,.1))}
.cbd-sw[aria-pressed="true"] .cbd-st{background:var(--cbd-sw-on,#2ea043);color:#fff}
.cbd-seg{display:inline-flex;border:var(--cbd-btn-border,1px solid rgba(255,255,255,.24));border-radius:var(--cbd-radius,7px);overflow:hidden;box-shadow:var(--cbd-btn-shadow,0 1px 2px rgba(0,0,0,.35))}
.cbd-seg button{border:0;border-radius:0;box-shadow:var(--cbd-seg-shadow,none);min-width:58px;justify-content:center}
.cbd-seg button+button{border-left:var(--cbd-btn-border,1px solid rgba(255,255,255,.24))}
.cbd-seg button:hover:not(.on){background:var(--cbd-hover-bg,rgba(122,162,247,.2))}
.cbd-seg button:active:not(.on){background:var(--cbd-active-bg,rgba(122,162,247,.1));box-shadow:var(--cbd-active-shadow,inset 0 2px 5px rgba(0,0,0,.5))}
.cbd-seg button.on{background:var(--cbd-on-bg,#4c7bd9);color:var(--cbd-on-fg,#fff);font-weight:700;cursor:default;box-shadow:var(--cbd-seg-on-shadow,none)}
.cbd-dot{flex:none;width:10px;height:10px;border-radius:50%;box-shadow:0 0 0 2px var(--cbd-chip-bg,rgba(255,255,255,.1))}
.cbd-chip{font-family:ui-monospace,Consolas,monospace;padding:5px 9px;line-height:1.2;border-radius:var(--cbd-radius,7px);background:var(--cbd-chip-bg,rgba(255,255,255,.1));border:1px dashed var(--cbd-chip-line,rgba(255,255,255,.3));cursor:copy}
.cbd-chip:hover{border-style:solid}
.cbd-note{padding:4px 9px;border-radius:var(--cbd-radius,7px);background:var(--cbd-chip-bg,rgba(255,255,255,.1))}
@media (prefers-reduced-motion:reduce){.cbd *,.cbd *::after{transition:none!important}.cbd-btn,.cbd-sw{transform:none!important}}`;
  function dEl(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function dBtn(cls, text, tip, fn) {
    const b = dEl("button", "cbd-btn" + (cls ? " " + cls : ""), text);
    b.type = "button";
    if (tip) b.title = tip;
    clickOn(b, fn);
    return b;
  }
  function dSwitch(label2, on2, tip, fn) {
    const b = dEl("button", "cbd-sw");
    b.type = "button";
    b.setAttribute("aria-pressed", on2 ? "true" : "false");
    b.append(dEl("span", "cbd-tr"), dEl("span", "", label2), dEl("span", "cbd-st", on2 ? "вкл" : "выкл"));
    if (tip) b.title = tip;
    clickOn(b, fn);
    return b;
  }
  function dockGroup(s) {
    const running2 = isActive(s.id);
    const vals = Object.assign(scriptValues(s), PS.live[s.id] || {}, { name: s.name });
    const g = dEl("div", "cbd-script");
    g.title = s.name;
    let row2 = null;
    const put = (e) => {
      if (!row2) {
        row2 = dEl("div", "cbd-row");
        g.appendChild(row2);
      }
      row2.appendChild(e);
    };
    const mark = stateMark(s);
    if (mark) put(mark);
    for (const w of widgetsOf(s)) {
      if (!shownNow(w, running2)) continue;
      const label2 = w.label === void 0 ? "" : fill(w.label, vals);
      let e = null;
      if (w.type === "mode") {
        g.appendChild(dEl("div", "cbd-name", label2 || s.name));
        const seg = dEl("div", "cbd-seg");
        seg.setAttribute("role", "group");
        seg.setAttribute("aria-label", label2 || s.name);
        const mode = modeOf(s);
        for (const [m, text, tip] of [
          ["off", "выкл", "Остановить и не запускать при загрузке"],
          ["on", "вкл", "Запустить только на этой странице"],
          ["auto", "авто", "Запускать при каждой загрузке: " + (s.match || []).join(", ")]
        ]) {
          const b = dEl("button", mode === m ? "on" : "", text);
          b.type = "button";
          b.title = tip;
          b.setAttribute("aria-pressed", mode === m ? "true" : "false");
          clickOn(b, () => {
            if (modeOf(s) !== m) setMode(s, m);
          });
          seg.appendChild(b);
        }
        g.appendChild(seg);
        row2 = null;
        continue;
      }
      if (w.type === "separator") continue;
      if (w.type === "run") {
        e = dBtn(running2 ? "on" : "", (running2 ? "■ " : "▶ ") + (label2 || s.name), running2 ? `Остановить «${s.name}»` : `Запустить «${s.name}» на этой странице`, () => doAction(s, "toggle"));
      } else if (w.type === "auto") {
        e = dSwitch(label2 || "авто", !!s.auto, (s.auto ? "Запускается сам при каждой загрузке: " : "Запускать сам при каждой загрузке: ") + (s.match || []).join(", ") + ". Клик: " + (s.auto ? "выключить" : "включить"), () => doAction(s, "auto"));
      } else if (w.type === "button") {
        e = dBtn("", label2 || w.do, "", () => doAction(s, w.do));
      } else if (w.type === "toggle") {
        const on2 = !!vals[w.value];
        e = dSwitch(label2 || w.value, on2, "", () => setSetting(s, w.value, !on2));
      } else {
        themed = true;
        e = widgetEl(s, w, vals, running2, "");
        themed = false;
        if (!e) continue;
      }
      if (w.tooltip) e.title = fill(w.tooltip, vals);
      put(e);
    }
    return g;
  }
  var FLOAT_CSS = "all:initial;position:fixed;right:12px;bottom:12px;z-index:2147483647;pointer-events:none;";
  var sBox = null;
  var lastDock = null;
  var badgeOn = null;
  var scriptsDock = () => {
    const d = document.querySelector("[data-cb-badge-dock],[data-cb-scripts-dock]");
    return d && d.isConnected ? d : null;
  };
  function syncDock() {
    if (!host) return;
    const d = scriptsDock();
    if (host.parentNode !== document.documentElement) document.documentElement.appendChild(host);
    if (d !== lastDock || sHost && !sHost.isConnected) render();
  }
  function ensureScriptsHost(dock) {
    if (!dock) {
      if (sHost) {
        for (const c of [...sHost.children]) host.appendChild(c);
        sHost.remove();
        sHost = null;
        sBox = null;
      }
      return null;
    }
    if (!sHost) {
      sHost = document.createElement("div");
      sHost.setAttribute("data-cb-scripts", "");
      sHost.style.cssText = "all:initial;display:block;color:inherit;font:inherit;";
      const root = sHost.attachShadow({ mode: "closed" });
      const st = document.createElement("style");
      st.textContent = DOCK_CSS;
      root.appendChild(st);
      sBox = dEl("div", "cbd");
      root.appendChild(sBox);
    }
    if (sHost.parentNode !== dock) dock.appendChild(sHost);
    return sHost;
  }
  var BADGE_STYLE = "@keyframes cbpulse{0%,100%{opacity:1}50%{opacity:.45}}.cbdot{animation:cbpulse 2s ease-in-out infinite}@media (prefers-reduced-motion:reduce){.cbdot{animation:none}}";
  function publishState() {
    if (!S.tab) return;
    const de = document.documentElement;
    const t = S.tab, sh = S.shared ? "1" : "0";
    if (de.getAttribute("data-cb-tab") !== t) de.setAttribute("data-cb-tab", t);
    if (de.getAttribute("data-cb-shared") !== sh) de.setAttribute("data-cb-shared", sh);
    const b = S.bind ? JSON.stringify(S.bind) : null;
    if (b === null) {
      if (de.hasAttribute("data-cb-bind")) de.removeAttribute("data-cb-bind");
    } else if (de.getAttribute("data-cb-bind") !== b) de.setAttribute("data-cb-bind", b);
    publishConsole();
  }
  function render() {
    if (!IS_TOP || !document.documentElement || stopped()) return;
    syncCss();
    publishState();
    if (S.holdRender) {
      S.renderPending = true;
      return;
    }
    if (!host) {
      host = document.createElement("div");
      host.setAttribute("data-cb-badge", "");
      host.style.cssText = FLOAT_CSS;
      const root = host.attachShadow({ mode: "closed" });
      const st = document.createElement("style");
      st.textContent = BADGE_STYLE + CORNER_CSS;
      root.appendChild(st);
      shadow = el("div", "position:relative;display:flex;flex-direction:column;align-items:flex-end;gap:8px;");
      box = el("div", "display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:4px;pointer-events:auto;font:11px/1.3 system-ui,-apple-system,Segoe UI,sans-serif;color:#fff;");
      shadow.append(box, corner());
      root.appendChild(shadow);
    }
    if (host.parentNode !== document.documentElement) document.documentElement.appendChild(host);
    lastDock = scriptsDock();
    ensureScriptsHost(lastDock);
    badgeOn = !lastDock;
    const css0 = FLOAT_CSS + (badgeOn ? "" : "display:none;");
    if (host.getAttribute("data-cb-css") !== css0) {
      host.style.cssText = css0;
      host.setAttribute("data-cb-css", css0);
    }
    if (!badgeOn && menuOpen()) closeMenu();
    const slotTarget = (c) => (c.getAttribute("slot") || "").startsWith("cb-" + ELITRA_ID + "-") ? host : sHost || host;
    for (const h of [host, sHost]) {
      if (h) {
        for (const c of [...h.children]) if ((c.getAttribute("slot") || "").startsWith("cb-") && slotTarget(c) !== h) slotTarget(c).appendChild(c);
      }
    }
    box.replaceChildren();
    const btnCss = "white-space:nowrap;font:inherit;color:#fff;background:rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.5);border-radius:4px;padding:0 5px;cursor:pointer;";
    const consoleBtns = (css) => {
      const b2 = el("button", css, "Консоль");
      b2.title = "Открыть консоль Elitra на этой вкладке (правый Ctrl)";
      clickOn(b2, openConsole);
      const last = kvGet("launcher");
      const m = el("button", css, "▾");
      m.title = "Подключить вкладку к открытой консоли Claude" + (last ? "\nAlt+Shift+C: новый Claude в папке «" + last.label + "»" : "");
      m.addEventListener("click", openMenu);
      m.addEventListener("mouseenter", fetchMenuData);
      return [b2, m];
    };
    const scriptBtns = (css) => {
      themed = false;
      return myScripts().filter((s) => s.id !== ELITRA_ID).map((s) => scriptGroup(s, css));
    };
    const glowBtn = (css) => {
      const on2 = glowOn();
      const b2 = el("button", css + (on2 ? "" : "opacity:.55;text-decoration:line-through;"), "подсветка");
      b2.title = "Курсор Claude на странице (рамка у элемента, полёт к следующему, частица, пока он думает; у каждой сессии свой цвет): " + (on2 ? "включена" : "выключена") + ". Клик: " + (on2 ? "выключить" : "включить");
      b2.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (!ev.isTrusted) return;
        kvSet("glow", !on2);
        render();
      });
      return b2;
    };
    const note = S.note ? el("span", "background:#24292f;color:#fff;padding:1px 5px;border-radius:4px;", S.note) : null;
    const noteAct = S.note && S.noteAction;
    if (note && noteAct) {
      const a = el("button", "margin-left:6px;font:inherit;color:#fff;background:#57606a;border:1px solid rgba(255,255,255,.5);border-radius:4px;padding:0 5px;cursor:pointer;", noteAct.label);
      a.title = noteAct.tip || "";
      a.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (ev.isTrusted) noteAct.fn();
      });
      note.appendChild(a);
    }
    const noScripts = [];
    if (S.noScripts) {
      const a = el("button", btnCss + "background:#9a6700;opacity:1;", "⚠ Разреши пользовательские скрипты");
      a.title = "Без этого переключателя у расширения Elitra не работают консоль и скрипты сайтов.\nКлик: открыть настройки расширения. Включи «Разрешить пользовательские скрипты» и обнови страницу";
      clickOn(a, () => bg("settings"));
      noScripts.push(a);
    }
    const state = `${TEXTS[S.status] || S.status}${S.extra ? " · " + S.extra : ""}`;
    const copyId = (ev) => {
      ev.stopPropagation();
      if (!ev.isTrusted) return;
      const done = () => flash("скопировано: " + S.tab);
      try {
        navigator.clipboard.writeText(S.tab).then(done, () => flash("ID: " + S.tab));
      } catch (e) {
        flash("ID: " + S.tab);
      }
    };
    if (sBox) {
      sBox.replaceChildren();
      const row2 = dEl("div", "cbd-row");
      if (!S.shared) {
        row2.appendChild(dBtn("primary", "Раздать вкладку", "Claude увидит эту вкладку (переходы, клики, ввод; пароли скрыты) и сможет заполнять поля. Отправляешь всегда ты.", toggleShare));
      } else {
        const dot2 = dEl("span", "cbd-dot");
        dot2.style.background = COLORS[S.status] || "#57606a";
        dot2.title = state;
        row2.appendChild(dot2);
        if (S.tab) {
          const id = dEl("span", "cbd-chip", S.tab);
          id.title = state + "\nID этой вкладки для Claude. Клик: скопировать";
          id.addEventListener("click", copyId);
          row2.appendChild(id);
        }
        row2.appendChild(dBtn("", "Забрать", "Забрать доступ: Claude больше не видит эту вкладку", toggleShare));
        const on2 = glowOn();
        row2.appendChild(dSwitch(
          "подсветка",
          on2,
          "Курсор Claude на странице (рамка у элемента, полёт к следующему, частица, пока он думает; у каждой сессии свой цвет): " + (on2 ? "включена" : "выключена") + ". Клик: " + (on2 ? "выключить" : "включить"),
          () => {
            kvSet("glow", !on2);
            render();
          }
        ));
      }
      if (S.note) row2.appendChild(dEl("span", "cbd-note", S.note));
      if (noteAct) row2.appendChild(dBtn("", noteAct.label, noteAct.tip, noteAct.fn));
      sBox.appendChild(row2);
      sBox.append(...myScripts().filter((s) => s.id !== ELITRA_ID).map((s) => dockGroup(s)));
    }
    if (sHost) return;
    paintCorner();
    if (!S.plain) {
      box.append(...noScripts);
      if (note) box.appendChild(note);
      return;
    }
    if (!S.shared) {
      const dim = btnCss + "background:#57606a;opacity:.6;box-shadow:0 1px 3px rgba(0,0,0,.3);";
      const b2 = el("button", dim, "Раздать вкладку");
      b2.title = "Claude увидит эту вкладку (переходы, клики, ввод; пароли скрыты) и сможет заполнять поля. Отправляешь всегда ты.";
      b2.addEventListener("click", toggleShare);
      const groups = scriptBtns(btnCss + "background:#57606a;box-shadow:0 1px 3px rgba(0,0,0,.3);");
      for (const g of groups) g.style.opacity = ".6";
      const all2 = [b2, ...consoleBtns(dim), ...groups];
      for (const x of all2) {
        x.addEventListener("mouseenter", () => {
          for (const y of all2) y.style.opacity = "1";
        });
        x.addEventListener("mouseleave", () => {
          for (const y of all2) y.style.opacity = ".6";
        });
      }
      box.append(...all2);
      box.append(...noScripts);
      if (note) box.appendChild(note);
      return;
    }
    const pill = el("div", `display:flex;flex-wrap:wrap;align-items:center;gap:4px;background:${COLORS[S.status] || "#57606a"};padding:2px 4px 2px 6px;border-radius:5px;box-shadow:0 1px 4px rgba(0,0,0,.35);`);
    const dot = el("span", "flex:none;width:7px;height:7px;border-radius:50%;background:#fff;opacity:" + (S.status === "online" ? "1" : ".55") + ";");
    dot.title = state;
    pill.appendChild(dot);
    if (S.tab) {
      const id = el("span", "font-family:ui-monospace,Consolas,monospace;background:rgba(0,0,0,.22);padding:0 4px;border-radius:3px;cursor:copy;", S.tab);
      id.title = state + "\nID этой вкладки для Claude. Клик: скопировать";
      id.addEventListener("click", copyId);
      pill.appendChild(id);
    }
    const b = el("button", btnCss, "Забрать");
    b.title = "Забрать доступ: Claude больше не видит эту вкладку";
    b.addEventListener("click", toggleShare);
    pill.append(b, ...consoleBtns(btnCss), glowBtn(btnCss), ...scriptBtns(btnCss));
    box.appendChild(pill);
    box.append(...noScripts);
    if (note) box.appendChild(note);
  }

  // extension/src/media.js
  function mediaOp(d) {
    const answer = (o) => {
      try {
        window.parent.postMessage(Object.assign({ cbBridge: 1, kind: "media-r", key: d.key, rid: d.rid }, o), "*");
      } catch (_) {
      }
    };
    const vids = [...document.querySelectorAll("video")];
    if (!vids.length) return answer({ error: "no video in this frame" });
    const v = vids.map((x) => [x, x.getBoundingClientRect()]).sort((a, b) => b[1].width * b[1].height - a[1].width * a[1].height)[0][0];
    const vis = (x) => {
      const r = x.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const press3 = (x) => x.click();
    try {
      const a = d.arg;
      switch (d.op) {
        case "state":
          return answer({ r: { t: v.currentTime, d: isFinite(v.duration) ? v.duration : 0, paused: v.paused, vol: v.volume, muted: v.muted, rate: v.playbackRate } });
        case "play":
          v.play().then(() => answer({ r: true }), (err) => answer({ error: String(err && err.message || err) }));
          return;
        case "pause":
          v.pause();
          return answer({ r: true });
        case "seek":
          v.currentTime = Math.max(0, Number(a) || 0);
          return answer({ r: true });
        case "volume":
          v.volume = Math.min(1, Math.max(0, Number(a)));
          if (v.volume > 0) v.muted = false;
          return answer({ r: true });
        case "rate":
          v.playbackRate = Number(a) || 1;
          return answer({ r: true });
        case "ui": {
          let st = document.getElementById("cb-elx-ui");
          if (!a) {
            if (st) st.remove();
            clearInterval(mediaOp.keepT);
            return answer({ r: false });
          }
          if (!st) {
            st = document.createElement("style");
            st.id = "cb-elx-ui";
            (document.head || document.documentElement).appendChild(st);
          }
          st.textContent = "body *{visibility:hidden !important}video,[data-cb-keep],[data-cb-keep] *{visibility:visible !important}";
          const SUBS = /^(?:[\w-]*__)?(?:captions?|subtitles?|subs?)(?:[_-]?(?:text|line|cue|container|wrap|box|window)?)(?:_[\w]{2,8})?$/i;
          const keep = () => {
            for (const x of document.querySelectorAll("[class]")) {
              const cl = typeof x.className === "string" ? x.className : "";
              if (cl && cl.split(/\s+/).some((t) => SUBS.test(t) && !/--/.test(t))) x.setAttribute("data-cb-keep", "");
            }
            for (const x of document.querySelectorAll("button,a,[role=button],div,span")) {
              if (x.children.length > 3) continue;
              if (/пропуст|skip|продолжить|реклам|continue/i.test(x.textContent || "") && (x.textContent || "").length < 60) (x.closest("button,a,[role=button]") || x).setAttribute("data-cb-keep", "");
            }
          };
          keep();
          clearInterval(mediaOp.keepT);
          mediaOp.keepT = setInterval(keep, 1500);
          return answer({ r: true });
        }
        case "subs": {
          const off = [...document.querySelectorAll("button,[role=menuitemradio],[role=menuitem],li,div,span")].filter((x) => x.children.length <= 2 && /^(откл(ючить|ючены)?|выкл(ючить)?|off|нет|без субтитров)$/i.test((x.textContent || "").trim()));
          let items = [];
          for (const o of off) {
            const it = o.closest("button,[role=menuitemradio],[role=menuitem],li") || o;
            const sib = [...it.parentElement.children].filter((y2) => (y2.textContent || "").trim() && y2.tagName === it.tagName);
            if (sib.length > items.length) items = sib;
          }
          if (a === null || a === void 0) {
            return answer({ r: items.map((y2) => ({
              text: (y2.textContent || "").trim().replace(/\s+/g, " ").slice(0, 60),
              on: y2.getAttribute("aria-checked") === "true" || /(^|[\s_-])(active|selected|checked|current|is-active)/i.test(String(y2.className || ""))
            })) });
          }
          const y = items[Number(a)];
          if (!y) return answer({ error: "no such subtitle item" });
          y.click();
          return answer({ r: true });
        }
        case "color": {
          const c = mediaOp.cv || (mediaOp.cv = document.createElement("canvas"));
          c.width = 32;
          c.height = 18;
          const g = mediaOp.cg || (mediaOp.cg = c.getContext("2d", { willReadFrequently: true }));
          if (!v.videoWidth) return answer({ r: null });
          g.drawImage(v, 0, 0, 32, 18);
          const px = g.getImageData(0, 0, 32, 18).data;
          let r = 0, gg = 0, b = 0, hi = 0;
          for (let i = 0; i < px.length; i += 4) {
            r += px[i];
            gg += px[i + 1];
            b += px[i + 2];
            hi = Math.max(hi, px[i] + px[i + 1] + px[i + 2]);
          }
          const n = px.length / 4 * 255;
          let grid;
          if (a && a.grid) {
            grid = new Array(16 * 9 * 3);
            for (let y = 0; y < 9; y++) for (let x = 0; x < 16; x++) for (let k = 0; k < 3; k++) {
              const at2 = (yy, xx) => px[(yy * 32 + xx) * 4 + k];
              grid[(y * 16 + x) * 3 + k] = at2(2 * y, 2 * x) + at2(2 * y, 2 * x + 1) + at2(2 * y + 1, 2 * x) + at2(2 * y + 1, 2 * x + 1) >> 2;
            }
          }
          return answer({ r: { rgb: [r / n, gg / n, b / n], luma: (0.2126 * r + 0.7152 * gg + 0.0722 * b) / n, peak: hi / 765, grid } });
        }
        case "list": {
          const q = typeof a === "string" ? { sel: a } : a || {};
          const groups = q.group ? [...document.querySelectorAll(String(q.group))] : [];
          return answer({ r: [...document.querySelectorAll(String(q.sel))].slice(0, 400).map((x) => ({
            text: (x.textContent || "").trim().replace(/\s+/g, " ").slice(0, 80),
            cls: String(x.className && x.className.baseVal !== void 0 ? x.className.baseVal : x.className || ""),
            vis: vis(x),
            on: x.getAttribute("aria-checked") === "true" || x.getAttribute("aria-selected") === "true" || x.getAttribute("aria-pressed") === "true",
            g: q.group ? groups.indexOf(x.closest(String(q.group))) : -1
          })) });
        }
        case "click": {
          const q = a || {};
          const scope = q.group ? [...document.querySelectorAll(String(q.group))][Number(q.g) || 0] : document;
          if (!scope) return answer({ error: "no such group" });
          const all2 = [...scope.querySelectorAll(String(q.sel))];
          const x = q.text != null ? all2.find((y) => (y.textContent || "").trim().replace(/\s+/g, " ") === String(q.text)) : all2[Number(q.i) || 0];
          if (!x) return answer({ error: "nothing to click" });
          press3(x);
          return answer({ r: true });
        }
        default:
          return answer({ error: "unknown op " + d.op });
      }
    } catch (err) {
      answer({ error: String(err && err.message || err) });
    }
  }

  // extension/src/frames.js
  var wanted = false;
  var useful = () => window.innerWidth * window.innerHeight >= 3e4 && !!document.querySelector('input:not([type=hidden]),textarea,select,button,[contenteditable=""],[contenteditable=true]');
  async function frameState({ tab, shared }) {
    S.tab = tab;
    wanted = shared;
    if (!shared) {
      if (S.shared) stopShared();
      return;
    }
    while (wanted && !S.shared && !stopped()) {
      if (useful()) return startShared("frame");
      await sleep(2e3);
    }
  }
  function joinNow() {
    if (wanted && !S.shared && document.querySelector("[data-cb-ref]")) startShared("frame");
  }
  var KEY = IS_TOP ? crypto.randomUUID() : "";
  var parentKey = "";
  var replies = {};
  function ownFrame(w) {
    try {
      for (let i = 0; w && i < 12; i++) {
        if (w === window) return true;
        if (w === w.parent) return false;
        w = w.parent;
      }
    } catch (_) {
    }
    return false;
  }
  var frameAt = (token) => window.parent.postMessage({ cbBridge: 1, kind: "at", token }, "*");
  function tellAt(e) {
    const f = all("iframe,frame,object,embed").find((x) => x.contentWindow === e.source);
    if (!f) return;
    const r = f.getBoundingClientRect(), cs = getComputedStyle(f);
    bg("frameAt", { token: String(e.data.token), x: r.left + f.clientLeft + parseFloat(cs.paddingLeft), y: r.top + f.clientTop + parseFloat(cs.paddingTop) }).catch(() => {
    });
  }
  on(window, "message", (e) => {
    const d = e.data;
    if (!d || d.cbBridge !== 1) return;
    if (d.kind === "at" && e.source) return tellAt(e);
    if (!IS_TOP) {
      if (d.kind === "key" && (e.source === window.parent || e.source === window.top)) parentKey = d.key;
      if (d.kind === "media" && parentKey && d.key === parentKey && e.source === window.parent) mediaOp(d);
      return;
    }
    if (d.kind === "hello" && e.source) e.source.postMessage({ cbBridge: 1, kind: "key", key: KEY }, "*");
    if (d.kind === "console-key" && e.source !== window && ownFrame(e.source)) keyFromFrame();
    if (d.kind === "media-r" && d.key === KEY && replies[d.rid] && e.source === replies[d.rid].win) {
      const { reply } = replies[d.rid];
      delete replies[d.rid];
      reply(d.error ? { error: String(d.error) } : { r: d.r });
    }
  });
  if (!IS_TOP) window.top.postMessage({ cbBridge: 1, kind: "hello" }, "*");
  else on(document, "cb-script-frame", (e) => {
    let m;
    try {
      m = JSON.parse(e.detail);
    } catch (_) {
      return;
    }
    const reply = (o) => document.dispatchEvent(new CustomEvent("cb-script-frame-result", { detail: JSON.stringify({ rid: m.rid, ...o }) }));
    if (!isActive(m.id)) return reply({ error: "panel.frame: the script is not running on this page" });
    let f = null;
    try {
      f = document.querySelector(m.sel);
    } catch (_) {
    }
    if (!f || f.tagName !== "IFRAME" || !f.contentWindow) return reply({ error: "panel.frame: no such iframe" });
    replies[m.rid] = { win: f.contentWindow, reply };
    setTimeout(() => {
      delete replies[m.rid];
    }, 5e3);
    f.contentWindow.postMessage({ cbBridge: 1, kind: "media", key: KEY, rid: m.rid, op: m.op, arg: m.arg }, "*");
  });

  // extension/src/pagebus.js
  var ORIGIN = location.origin && location.origin !== "null" ? location.origin : "*";
  var post2 = (kind, m) => window.postMessage({ __elitra: kind, ...m }, ORIGIN);
  var NO = "нет консоли на странице";
  var terms = /* @__PURE__ */ new Map();
  var termEv = (cid, o) => post2("term-ev", { cid, ...o });
  var tabsChanged = () => post2("tabs-changed", {});
  function announce() {
    post2("res", { id: null, ok: true, data: { version: chrome.runtime.getManifest().version, announce: true } });
  }
  if (IS_TOP) on(window, "message", async (e) => {
    const d = e.data;
    if (e.source !== window || !d) return;
    if (d.__elitra === "req" && /^(hello|list|activate|reload)$/.test(d.cmd)) {
      try {
        if (d.cmd !== "hello" && !consoleLoaded()) throw new Error(NO);
        post2("res", { id: d.id, ok: true, data: await bg(d.cmd, d.cmd === "activate" ? { tabId: d.tabId } : {}) });
      } catch (err) {
        post2("res", { id: d.id, ok: false, error: err.message });
      }
    }
    if (d.__elitra !== "term" || typeof d.cid !== "string" || !d.cid || d.cid.length > 64) return;
    const port2 = terms.get(d.cid);
    if (d.op === "open" && !port2) {
      if (!consoleLoaded()) return termEv(d.cid, { ev: "close", reason: NO });
      const p = chrome.runtime.connect({ name: "term" });
      terms.set(d.cid, p);
      const end = (reason) => {
        if (terms.get(d.cid) === p) {
          terms.delete(d.cid);
          termEv(d.cid, { ev: "close", reason });
        }
      };
      p.onMessage.addListener((m) => {
        if (m.ev === "close") end(m.reason);
        else termEv(d.cid, m);
      });
      p.onDisconnect.addListener(() => end("расширение отключилось"));
      p.postMessage({ op: "open", port: d.port, session: d.session, scrollback: d.scrollback });
    } else if (d.op === "send" && port2 && typeof d.raw === "string") port2.postMessage({ op: "send", raw: d.raw });
    else if (d.op === "close" && port2) {
      terms.delete(d.cid);
      port2.disconnect();
    }
  });

  // extension/src/main.js
  async function init() {
    for (let i = 1; ; i++) try {
      return await bg("init");
    } catch (e) {
      if (!alive()) throw e;
      await sleep(Math.min(i * 300, 3e3));
    }
  }
  async function boot() {
    if (IS_TOP) {
      render();
      every(5e3, () => {
        if (!host || !host.isConnected) render();
      });
      every(1e3, syncDock);
    }
    const t = await init();
    S.tab = t.tab;
    setAway(t.away);
    listen(t.listen);
    if (!IS_TOP) return frameState(t);
    S.bind = t.bind;
    S.console = t.console;
    initView(t.view);
    if (!t.view) bg("keep", { view: S.view });
    if (t.shared) startShared(t.reason || "load", t.from);
    if (t.shared && t.reason && t.bind) emit({ type: "bind", session: t.bind.id, label: t.bind.label, url: location.href });
    render();
    announce();
    startScripts();
    booted.done();
  }
  async function start() {
    await loadKv();
    while (!document.documentElement) await new Promise((r) => setTimeout(r, 0));
    if (!(document.documentElement instanceof HTMLElement)) return;
    syncCss();
    const css = kvGet("css")[location.host];
    if (css) addStyle(css);
    if (document.readyState === "loading") await new Promise((r) => document.addEventListener("DOMContentLoaded", r, { once: true }));
    if (document.prerendering) await new Promise((r) => document.addEventListener("prerenderingchange", r, { once: true }));
    await boot();
  }
  var HAND_OVER = "cb-elitra-handover";
  if (!document.dispatchEvent(new Event(HAND_OVER, { cancelable: true }))) stop();
  else {
    on(document, HAND_OVER, (e) => {
      if (alive()) e.preventDefault();
      else stop();
    });
    chrome.storage.onChanged.addListener(kvChanged);
    chrome.runtime.onMessage.addListener((m) => {
      if (m.state && !IS_TOP) frameState(m.state);
      if ("away" in m) setAway(m.away);
      if ("listen" in m) listen(m.listen);
      if (m.frameAt && !IS_TOP) frameAt(m.frameAt);
      if (m.grab) grab(m.grab, m.key);
      if (m.join && !IS_TOP) joinNow();
      if (m.tabsChanged && IS_TOP) tabsChanged();
    });
    start().catch((e) => {
      if (alive()) console.error("[elitra]", e);
    });
  }
})();
