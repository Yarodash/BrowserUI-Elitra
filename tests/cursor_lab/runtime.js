// Cursor lab runtime: runs the REAL agent cursor of bridge/browser-elitra.user.js in a lab page, without Tampermonkey.
// Served by tests/cursor_lab/run.py as /lab/runtime.js; every lab page loads it. It fetches the userscript, cuts out the
// «agent cursor» block (from its banner to `async function run(cmd)`, like bridge/tests/agent_cursor_demo.html) plus the
// real execute() / run() and the helpers they use (found by name, see PIECES), stubs the GM_* API and the bridge
// transport, and plays ops exactly the way a shared tab does: execute(cmd) → acBegin → run(cmd) → acEnd.
// It also measures (window.lab.dump()): rAF frame times, long tasks, the cursor's visible parts every 100 ms,
// head positions, op checks (frame on the target, pointer-events, typed values).
(function () {
  'use strict';
  const Q = new URLSearchParams(location.search);
  const SC = Q.get('sc') || (window.parent !== window && (() => { try { return new URLSearchParams(window.parent.location.search).get('sc'); } catch (e) { return ''; } })()) || '';
  const T = () => performance.timeOrigin + performance.now();  // epoch ms, sub-ms, comparable across pages
  const lab = window.lab = { ready: false, sc: SC, ops: [], checks: [], samples: [], heads: [], frames: [], longtasks: [], marks: [], errors: [], typed: [] };

  // ---- the parts of the userscript the lab runs (top-level names inside its boot(); 2-space indented)
  const PIECES = ['sleep', 'clip', 'squash', 'labelOf', 'cssPath', 'describe', 'SECRET', 'valueOf', 'NOTICE', 'visible', 'ref',
    'find', 'setValue', 'setEditable', 'as_bool', 'norm', 'comboOptions', 'bestOption', 'waitOptions', 'press', 'pickCombo',
    'looksLikeSend', 'findTarget', 'snapshot', 'run', 'execute'];
  function grab(src, name) {
    const re = new RegExp('\\n  (?:async )?function ' + name + '\\(|\\n  const ' + name + ' = ');
    const m = re.exec(src);
    if (!m) throw new Error('lab: `' + name + '` not found in the userscript');
    const start = m.index + 1, eol = src.indexOf('\n', start), line = src.slice(start, eol);
    if (/^  const /.test(line) && /;\s*(\/\/.*)?$/.test(line)) return line;  // a one-liner
    const end = /\n  \}[;)]*\n/g;
    end.lastIndex = start;
    const e = end.exec(src);
    return src.slice(start, e.index + e[0].length);
  }
  function extract(src) {
    const a = src.indexOf('  // ------------------------------------------------------------------------------------------ agent cursor');
    const b = src.indexOf('  async function run(cmd) {');
    if (a < 0 || b < a) throw new Error('lab: agent cursor block not found');
    const cursor = src.slice(a, b);
    // the cursor block may define some pieces itself (then they are not taken twice)
    const extra = PIECES.filter((n) => !new RegExp('\\n  (?:async )?function ' + n + '\\(|\\n  const ' + n + ' = ').test(cursor)).map((n) => grab(src, n));
    return cursor + '\n' + extra.join('\n');
  }

  // ---- stubs: GM_*, the bridge transport, the badge
  const store = { cbGlow: true };
  const GM = {
    GM_getValue: (k, d) => (k in store ? store[k] : d),
    GM_setValue: (k, v) => { store[k] = v; },
    GM_addElement: undefined,  // the cursor falls back to a plain <style>
    GM_addStyle: (css) => { const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); return s; },
    GM_openInTab: () => null,
  };
  // api(): the bridge. /result and /event are swallowed; /agents (the turn state of sessions) asks the lab server,
  // which plays what the real bridge reads from the session transcripts.
  function api(method, path) {
    const p = (async () => {
      if (/^\/agents\b/.test(path)) {
        try {
          const r = await fetch('/lab/agents' + path.slice('/agents'.length) + (path.includes('?') ? '&' : '?') + 'sc=' + encodeURIComponent(SC));
          return { status: r.status, responseText: await r.text() };
        } catch (e) { return null; }
      }
      return { status: 200, responseText: '{}' };
    })();
    p.abort = () => {};
    return p;
  }
  const preamble = `
    const IS_TOP = window.top === window; const S = { tab: 'tlab', frame: IS_TOP ? 'top' : 'flab', page: 'p', done: [], busy: false, leaving: false, shared: true };
    const setStatus = () => {}; let refCounter = 0; const refPrefix = 'r'; const host = null, sHost = null;
    const armChild = () => {}; const upload = async () => ({ files: 0 }); const extAsk = async () => ({});
    const evalViaScript = async () => null; const syncScripts = async () => true; const myScripts = () => []; const scriptAction = async () => ({ state: 'off' });
  `;

  async function boot() {
    const src = (await (await fetch('/lab/userscript', { cache: 'no-store' })).text()).replace(/\r\n/g, '\n');
    const code = extract(src);
    const names = ['actionGlow', 'acBegin', 'acEnd', 'glowHide', 'acCursors', 'hvEnter', 'hvAway', 'execute', 'run', 'AC', 'acFed', 'acFeedLog'];
    const fn = new Function('GM_getValue', 'GM_setValue', 'GM_addElement', 'GM_addStyle', 'GM_openInTab', 'api', '__labT',  // eslint-disable-line no-new-func
      preamble + code + `\nreturn { ${names.join(', ')}, get root() { return typeof acRoot === 'undefined' ? null : acRoot; }, get host() { return typeof acHost === 'undefined' ? null : acHost; } };`);
    const C = lab.C = fn(GM.GM_getValue, GM.GM_setValue, GM.GM_addElement, GM.GM_addStyle, GM.GM_openInTab, api, T);
    lab.store = store;
    if (!Q.get('noprobe')) startProbes(C);
    lab.ready = true;
    document.documentElement.setAttribute('data-lab-ready', '1');
  }

  // ---- ops: one at a time, like the userscript's poll loop (`await execute(cmd)`)
  const queue = [];
  let running = false;
  async function pump() {
    if (running) return;
    running = true;
    while (queue.length) {
      const { cmd, rec } = queue.shift();
      rec.t0 = T();
      let target = null;
      try { target = cmd.selector ? document.querySelector(cmd.selector) : null; } catch (e) { target = null; }
      rec.hadTarget = !!target;
      const r0 = target ? visRect(target) : null;
      rec.startRect = r0;
      try { await lab.C.execute(cmd); } catch (e) { rec.error = String(e && e.message || e); }
      rec.t1 = T();
      afterOp(cmd, rec, target);
    }
    running = false;
  }
  let seq = 0;
  lab.exec = function (cmd) {  // cmd: a bridge command {op, selector, value, ..., agent: {id, name, hue?}}
    cmd = Object.assign({ id: 'lab' + (++seq) + '-' + Math.random().toString(36).slice(2, 6) }, cmd);
    const rec = { id: cmd.id, op: cmd.op, sel: cmd.selector || '', agent: (cmd.agent && cmd.agent.id) || '', q: T(), expect: cmd.expect || null };
    delete cmd.expect;
    lab.ops.push(rec);
    queue.push({ cmd, rec });
    pump();
    return cmd.id;
  };
  lab.idle = () => !running && !queue.length;
  lab.mark = (name, v) => lab.marks.push({ t: T(), name, v });

  // ---- geometry: the visible part of an element (viewport ∩ every clipping ancestor), viewport px
  function visRect(el) {
    if (!el || !el.isConnected) return null;
    const b = el.getBoundingClientRect();
    if (!b.width && !b.height) return null;
    let l = b.left, t = b.top, r = b.right, bo = b.bottom, box = null;
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
        const pb = p.getBoundingClientRect();
        if (cs.overflowX !== 'visible') { l = Math.max(l, pb.left); r = Math.min(r, pb.right); }
        if (cs.overflowY !== 'visible') { t = Math.max(t, pb.top); bo = Math.min(bo, pb.bottom); }
        if (!box && (r - l < 1 || bo - t < 1)) box = { l: pb.left, t: pb.top, w: pb.width, h: pb.height };  // scrolled out of this box
      }
      if (cs.position === 'fixed') break;
    }
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    l = Math.max(l, 0); t = Math.max(t, 0); r = Math.min(r, vw); bo = Math.min(bo, vh);
    return r - l >= 1 && bo - t >= 1 ? { l, t, w: r - l, h: bo - t } : { off: true, l: b.left, t: b.top, w: b.width, h: b.height, box };
  }
  const iou = (a, b) => {
    const w = Math.min(a.l + a.w, b.l + b.w) - Math.max(a.l, b.l), h = Math.min(a.t + a.h, b.t + b.h) - Math.max(a.t, b.t);
    if (w <= 0 || h <= 0) return 0;
    const i = w * h;
    return i / (a.w * a.h + b.w * b.h - i);
  };
  // opacity of a shadow element times its ancestors' (inside the cursor's root)
  function opa(el) {
    let o = 1;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden') return 0;
      o *= Number(cs.opacity);
      if (o < 0.05) return 0;
    }
    return o;
  }
  const rectOf = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, w: b.width, h: b.height }; };
  const onScreen = (r) => r.w >= 2 && r.h >= 2 && r.l + r.w > 0 && r.t + r.h > 0 && r.l < innerWidth && r.t < innerHeight;
  // the visible parts of one agent's cursor: [{k: kind, r: rect, o: opacity, txt}]
  function parts(c) {
    const out = [];
    const host = lab.C.host;
    if (!host || !host.isConnected || host.style.visibility === 'hidden' || !c.root || !c.root.isConnected) return out;
    for (const e of c.root.querySelectorAll('.fr, .hd .pt, .sc, .sat')) {
      const r = rectOf(e);
      if (!onScreen(r)) continue;
      const o = opa(e);
      if (o < 0.3) continue;
      out.push({ k: e.classList[0], r, o });
    }
    return out;
  }
  function tags(c) {  // the name tag / caption boxes shown for this agent (for collisions between agents)
    const out = [];
    if (!c.root || !c.root.isConnected) return out;
    for (const e of c.root.querySelectorAll('.lb, .nm')) {
      if (!e.textContent) continue;
      const r = rectOf(e);
      if (!onScreen(r) || opa(e) < 0.3) continue;
      out.push(r);
    }
    return out;
  }
  // a modal dialog / fullscreen element in the top layer covers everything that is not in the top layer above it
  let topOpen = 0, hostTop = 0;
  function covered() {
    const host = lab.C.host;
    const modal = document.querySelector(':modal') || document.fullscreenElement;
    if (!modal) return false;
    const inTop = host && (() => { try { return host.matches(':popover-open'); } catch (e) { return false; } })();
    return !(inTop && hostTop >= topOpen);
  }

  // ---- probes
  function startProbes(C) {
    // frames
    const fr = lab.frames;
    const loop = (t) => { fr.push(performance.timeOrigin + t); if (fr.length < 400000) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    // long tasks
    try {
      new PerformanceObserver((l) => { for (const e of l.getEntries()) lab.longtasks.push({ t: performance.timeOrigin + e.startTime, d: e.duration }); })
        .observe({ type: 'longtask', buffered: true });
    } catch (e) { /* not supported */ }
    // the top layer: when a modal opened, when our host was (re)raised
    new MutationObserver((recs) => { for (const m of recs) if (m.target.open) topOpen = performance.now(); })
      .observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['open'] });
    document.addEventListener('fullscreenchange', () => { topOpen = performance.now(); });
    document.documentElement.addEventListener('toggle', (e) => { if (e.target === C.host && e.newState === 'open') hostTop = performance.now(); }, true);
    // samples every 100 ms: per agent the visible parts, captions, whether anything of it moved / changed / animates
    const last = new Map();
    setInterval(() => {
      const t = T(), row = { t, a: {} };
      for (const [id, c] of C.acCursors) {
        const ps = parts(c);
        const anims = c.root && c.root.isConnected ? c.root.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length : 0;
        const txt = c.root ? [...c.root.querySelectorAll('.lb, .nm')].map((e) => e.textContent).join('|') : '';
        const sig = ps.map((p) => p.k + Math.round(p.r.l) + ',' + Math.round(p.r.t) + ',' + Math.round(p.r.w) + ',' + Math.round(p.o * 10)).join(';') + '#' + txt;
        const L = last.get(id) || { sig: '', at: 0 };
        if (sig !== L.sig) { L.sig = sig; L.at = t; last.set(id, L); }
        const cov = covered();
        row.a[id] = { v: ps.length > 0 && !cov ? 1 : 0, cov: cov ? 1 : 0, an: anims, ch: t - L.at < 1000 ? 1 : 0, st: c.state, lb: c.label || '', txt: txt.slice(0, 120),
          k: ps.map((p) => p.k).join(','), tags: tags(c), hue: c.hue,
          dock: c.docked ? 1 : 0, q: Date.now() - Math.max(c.endAt || 0, c.changeAt || 0),
          pt: (ps.find((p) => p.k === 'pt') || {}).r || null, vw: document.documentElement.clientWidth,
          sats: ps.filter((p) => p.k === 'sat').length, threads: c.root ? [...c.root.querySelectorAll('.tt path')].filter((e) => (e.getAttribute('d') || '').length > 4).length : 0 };
      }
      lab.samples.push(row);
    }, 100);
    // head positions every frame (teleports: a visible head that jumps without flying)
    const hp = new Map();
    const heads = (t) => {
      for (const [id, c] of C.acCursors) {
        const mode = c.hd ? c.hd.className.replace('hd', '').trim() : '';
        const p = c.pos || { x: -1, y: -1 };
        const k = mode + Math.round(p.x) + ',' + Math.round(p.y);
        if (hp.get(id) !== k) { hp.set(id, k); lab.heads.push([performance.timeOrigin + t, id, Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, mode]); }
      }
      if (lab.heads.length < 300000) requestAnimationFrame(heads);
    };
    requestAnimationFrame(heads);
    // real (trusted) clicks reach the page: nothing of the cursor takes them. Each one is also «reported» the way the
    // userscript's emit / flush do: the lab server answers like the bridge's POST /event ({fwd, to, on}, per scenario)
    lab.clicks = [];
    document.addEventListener('click', (e) => {
      if (!e.isTrusted) return;
      lab.clicks.push((e.target && e.target.id) || e.target.tagName);
      const at = { x: e.clientX, y: e.clientY };
      fetch('/lab/event?sc=' + encodeURIComponent(SC), { method: 'POST', body: JSON.stringify({ events: [{ type: 'click', el: { tag: e.target.tagName.toLowerCase(), text: e.target.textContent || '' } }] }) })
        .then((r) => r.json()).then((r) => { if (lab.C && lab.C.acFed) lab.C.acFed([at], r); }).catch(() => {});
    }, true);
    // page errors
    window.addEventListener('error', (e) => lab.errors.push(String(e.message)));
    window.addEventListener('unhandledrejection', (e) => lab.errors.push('rejection: ' + String(e.reason && e.reason.message || e.reason)));
    // the probe data of this page goes to the lab server when the page goes away (navigation / reload)
    // (the bulky per-frame series go up every 2 s, so the last beacon stays far below its 64 KB limit)
    setInterval(() => {
      const part = lab.part();
      if (part.samples.length || part.heads.length || part.frames.length) {
        fetch('/lab/probe?sc=' + encodeURIComponent(SC), { method: 'POST', body: JSON.stringify(part) }).catch(() => {});
      }
    }, 2000);
    window.addEventListener('pagehide', () => { try { navigator.sendBeacon('/lab/probe?sc=' + encodeURIComponent(SC), JSON.stringify(lab.dump())); } catch (e) { /* ignore */ } });
  }

  // ---- checks after an op: the frame lands on the target, does not block clicks, the typed value is right
  function frameCheck(cmd, rec, target, when) {
    const c = lab.C.acCursors.get(String((cmd.agent && cmd.agent.id) || ''));
    const out = { id: rec.id, op: cmd.op, when, agent: rec.agent, t: T() };
    if (!c) { out.err = 'no cursor'; return out; }
    if (c.target !== target && !(Array.isArray(c.target) && c.target.includes(target))) { out.skip = 'moved on'; return out; }
    if (lab.ops.some((o) => o.agent === rec.agent && o.t0 > rec.t0)) { out.skip = 'next op started'; return out; }  // (maybe on the same element)
    if (/изменилось/.test(c.label || '')) { out.skip = 'showing a change'; return out; }  // moved on to the page's answer
    const fr = c.root.querySelector('.fr'), vr = visRect(target);
    const fo = fr ? opa(fr) : 0, frr = fr ? rectOf(fr) : null;
    out.frameOpacity = Math.round(fo * 100) / 100;
    out.covered = covered();
    if (!vr) { out.skip = 'target gone'; out.frameShown = fo > 0.3; return out; }
    if (vr.off) {  // off screen: a marker at the nearest edge with an arrow
      // the nearest edge of the viewport, or of the scroll box the element is scrolled out of (when that box is on screen)
      const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
      const bx = vr.box && vr.box.t < vh && vr.box.t + vr.box.h > 0 && vr.box.l < vw && vr.box.l + vr.box.w > 0
        ? { l: Math.max(0, vr.box.l), t: Math.max(0, vr.box.t), r: Math.min(vw, vr.box.l + vr.box.w), b: Math.min(vh, vr.box.t + vr.box.h) }
        : { l: 0, t: 0, r: vw, b: vh };
      const dir = vr.t + vr.h <= bx.t ? 'up' : vr.t >= bx.b ? 'down' : vr.l >= bx.r ? 'right' : 'left';
      const edge = !frr ? false : dir === 'up' ? frr.t < bx.t + 60 : dir === 'down' ? frr.t + frr.h > bx.b - 60 : dir === 'right' ? frr.l + frr.w > bx.r - 60 : frr.l < bx.l + 60;
      const arrow = /[↑↓←→]/.test(c.lb ? c.lb.textContent : '');
      out.off = dir; out.ok = fo > 0.5 && edge && arrow;
      if (!out.ok) out.why = `marker: shown ${fo > 0.5} edge ${edge} arrow ${arrow}`;
      return out;
    }
    // the frame is drawn 3 px outside the element: compare with the visible part grown by 3 px
    const g = { l: vr.l - 3, t: vr.t - 3, w: vr.w + 6, h: vr.h + 6 };
    out.iou = frr ? Math.round(iou(g, frr) * 100) / 100 : 0;
    out.ok = fo > 0.5 && out.iou >= 0.6 && !out.covered;
    if (!out.ok) out.why = `frame opacity ${out.frameOpacity} iou ${out.iou} covered ${out.covered}`;
    // nothing of ours takes the pointer: the element under the target's centre is the page's
    const x = vr.l + vr.w / 2, y = vr.t + vr.h / 2, hit = document.elementFromPoint(x, y);
    out.pointer = !(hit && hit.closest && hit.closest('[data-cb-glow]'));
    if (!out.pointer) { out.ok = false; out.why = (out.why || '') + ' pointer blocked'; }
    return out;
  }
  function afterOp(cmd, rec, target) {
    if (cmd.op === 'fill' || cmd.op === 'type') {
      const el = target;
      if (el) {
        const got = el.isContentEditable ? el.innerText.replace(/\s+/g, ' ').trim() : el.value;
        const want = el.isContentEditable ? String(cmd.value).replace(/\s+/g, ' ').trim() : String(cmd.value);
        lab.typed.push({ id: rec.id, sel: rec.sel, ms: Math.round(rec.t1 - rec.t0), len: String(cmd.value).length, ok: got === want,
          password: el.type === 'password', got: el.type === 'password' ? '***' : String(got).slice(0, 60) });
      }
    }
    if (!target || !/^(fill|type|click|select|check|hover|scroll|text|radio)$/.test(cmd.op)) return;
    // one check right after the op returned (+150 ms) and one when its flight has surely landed (≥ 1 s after the start)
    const later = Math.max(150, 1000 - (rec.t1 - rec.t0));
    setTimeout(() => lab.checks.push(frameCheck(cmd, rec, target, 'land')), later);
  }

  lab.setGlow = (on) => { store.cbGlow = !!on; lab.mark('glow', !!on); };
  // the series not sent yet (lab.part takes them: a later dump has only the rest)
  const sent = { samples: 0, heads: 0, frames: 0 };
  const take = (k) => { const a = lab[k].slice(sent[k]); sent[k] = lab[k].length; return a; };
  lab.part = () => ({ part: true, sc: SC, url: location.href, top: window.top === window, frame: window.top !== window,
    ops: [], checks: [], samples: take('samples'), heads: take('heads'), frames: take('frames') });
  lab.dump = () => {
    const C = lab.C;
    const root = C && C.root;
    return {
      feed: lab.C && lab.C.acFeedLog ? lab.C.acFeedLog.slice() : [],
      sc: SC, url: location.href, top: window.top === window, ops: lab.ops, checks: lab.checks, samples: take('samples'), heads: take('heads'),
      frames: take('frames'), longtasks: lab.longtasks, marks: lab.marks, errors: lab.errors, typed: lab.typed,
      shadowNodes: root ? root.querySelectorAll('*').length : 0,
      shadowAnims: root ? root.getAnimations ? 0 : 0 : 0,
      cursors: C ? [...C.acCursors.values()].map((c) => ({ id: c.id, name: c.name, hue: c.hue, state: c.state })) : [],
      dpr: devicePixelRatio, vw: innerWidth, vh: innerHeight,
    };
  };
  boot().catch((e) => { lab.errors.push('lab boot: ' + (e && e.stack || e)); lab.bootError = String(e && e.message || e); });
})();
