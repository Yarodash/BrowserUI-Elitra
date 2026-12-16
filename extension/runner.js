// The runner of the page scripts. It runs in the PAGE's own world (the worker injects it before the first script, bg/scripts.js load) and
// talks to the content script (src/scripts.js) with CustomEvents whose detail is a JSON string. The worker then puts each script in with
// window.__cbRunner.define(id, async function (panel) {...}); the content script starts and stops them.
//   panel.get(name) / panel.values   settings of its widgets (slider, toggle, select), saved per script
//   panel.on(name, fn)               fn(value) when that setting changes, fn() when a button with do: name is pressed
//   panel.set(name, value)           show a value (text / status widgets; moves a slider / toggle and saves it)
//   panel.slot(name)                 an element shown in the badge where a {type: 'slot', name} widget stands
//   panel.flash(text)                a short note next to the badge
//   panel.fetch(url, {method, body}) GET / POST http://127.0.0.1:<port>/... past the page's CSP -> {status, text, json()}
//   panel.frame(sel, op, arg)        drives the media player in an iframe of the page (src/media.js)
//   panel.scene / panel.keep(...)    scenes and hot-swap state, docs/SCENES.md; the rest of `panel` is the kit, docs/CHEAP_SCRIPTS.md
(() => {
  if (window.__cbRunner) return;
  // scene-host:begin ------------------------------------------------------------------------------------------------
  // Scenes of page scripts (docs/SCENES.md): one scene per tab, swapped seamlessly, hot-updated in place.
  // The same idea as a 3D scene host (setup -> {update, dispose}, the old frame stays until the new one is drawn,
  // expensive objects survive swaps in a cache): a long-lived host in the page owns the scene slot, the shared state,
  // the kept objects (panel.keep), a shared overlay root / canvases and one rAF loop.
  // A swap A -> B: A's dispose runs while a MutationObserver notes what it removes from the page; A's own fixed layers
  // (stage, glass, gates...) are put back, frozen (their animated look written into inline styles, their canvases keep
  // their pixels), in a «ghost» layer just under the scenes, so the page under A never shows; B is set up (told
  // panel.scene.from = A, so it can skip its intro), draws its first frame, fades in over the ghost; then the ghost
  // goes and the callbacks A deferred (panel.scene.defer: e.g. freeing a WebGL context) run. A hot update (the same
  // scene re-saved) is the same swap from a scene to its new code; its panel.keep objects are reused.
  // This function runs in the PAGE: it must not use the content script's names.
  function cbSceneHost(say) {
    const now = () => performance.now();
    const ms = (x) => Math.round(x * 10) / 10;
    const frame = () => new Promise((r) => { let done = false; const f = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 500); });
    const sleep = (t) => new Promise((r) => setTimeout(r, t));
    const H = {
      slot: null,           // the active scene: {id, stop(info), via: 'run' | 'enter'}
      resume: null,         // id of an enter() scene that is being hot-updated: its next enter() is a swap from itself
      shared: {},           // panel.scene.shared: one object for all scenes of the tab (e.g. shared.screen)
      keeps: {},            // script id -> Map(name -> {version, value, hits})
      swaps: [],            // timings of the last 30 swaps (newest last); H.lastSwap = the newest
      lastSwap: null,
      ghosts: new Set(),    // ghost layers on screen
      loops: new Map(),     // script id -> update(dt, t): one rAF loop for all of them
      canvases: new Map(),  // host.canvas(name): kept canvases (a WebGL context survives swaps with its canvas)
      root: null,
      crossfadeMs: 450,     // the new scene fades in over the ghost this long, then the ghost fades out
      fadeMs: 250,
    };
    let collecting = null;  // panel.scene.defer() callbacks of the dispose that is running
    const runAll = (fns) => { for (const fn of fns) { try { fn(); } catch (e) { console.warn('[scene] deferred cleanup failed', e); } } };
    // the animated look of every element now (WAAPI keyframe properties), to freeze the ghost of a scene after its
    // dispose cancelled its animations
    function snapshotAnims() {
      const snap = new Map();
      let list = [];
      try { list = document.getAnimations(); } catch (e) { return snap; }
      const cs = new Map();
      for (const a of list) {
        const t = a.effect && a.effect.target;
        if (!t || t.nodeType !== 1 || a.playState === 'idle' || typeof a.effect.getKeyframes !== 'function') continue;
        if (!t.isConnected || t.closest('[data-cb-ghost]')) continue;
        let props = null;
        try { props = a.effect.getKeyframes().flatMap((k) => Object.keys(k)); } catch (e) { continue; }
        let style = cs.get(t);
        if (!style) { style = getComputedStyle(t); cs.set(t, style); }
        const o = snap.get(t) || {};
        for (const p of props) {
          if (p === 'offset' || p === 'computedOffset' || p === 'easing' || p === 'composite') continue;
          const k = p === 'cssFloat' ? 'float' : p.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
          if (!(k in o)) o[k] = style.getPropertyValue(k);
        }
        snap.set(t, o);
      }
      return snap;
    }
    // what a dispose removed from the page: the fixed layers among it become the ghost (never media, styles or
    // scripts: putting those back would replay or re-apply them)
    function makeGhost(recs, snap, id) {
      const roots = [];
      for (const r of recs) {
        for (const n of r.removedNodes) {
          if (n.nodeType !== 1 || n.isConnected || roots.includes(n) || !r.target.isConnected) continue;
          if (/^(STYLE|SCRIPT|LINK|META|IFRAME|VIDEO|AUDIO|SLOT|OBJECT|EMBED)$/.test(n.tagName)) continue;
          if (!n.style || n.style.position !== 'fixed' || n.querySelector('iframe,video,audio,object,embed')) continue;
          roots.push(n);
        }
      }
      if (!roots.length) return null;
      for (const [el, props] of snap) {
        if (!roots.some((r) => r === el || r.contains(el))) continue;
        for (const [k, v] of Object.entries(props)) if (v !== '') el.style.setProperty(k, v, 'important');
      }
      const g = document.createElement('div');
      g.setAttribute('data-cb-ghost', id);
      g.inert = true;
      g.style.cssText = 'position:fixed;inset:0;z-index:2147482998;pointer-events:none;';
      for (const n of roots) g.appendChild(n);
      document.documentElement.appendChild(g);
      H.ghosts.add(g);
      return g;
    }
    // dispose a scene, keep its look as a ghost; resolves to {ghost, defers, snapMs, disposeMs}
    async function retire(stop, info, id) {
      const t0 = now();
      const snap = snapshotAnims();
      const t1 = now();
      const recs = [];  // the callback runs at every await of the dispose: keep its records too
      const mo = new MutationObserver((list) => { recs.push(...list); });
      mo.observe(document.documentElement, { childList: true, subtree: true });
      const defers = collecting = [];
      try { await stop(info); } catch (e) { console.warn('[scene] dispose of ' + id + ' failed', e); }
      if (collecting === defers) collecting = null;
      recs.push(...mo.takeRecords());
      mo.disconnect();
      const t2 = now();
      let ghost = null;
      try { ghost = makeGhost(recs, snap, id); } catch (e) { console.warn('[scene] ghost failed', e); }
      return { ghost, defers, snapMs: t1 - t0, disposeMs: t2 - t1, ghostMs: now() - t2, ghostEls: ghost ? ghost.children.length : 0 };
    }
    // the new scene is set up (ready resolved): wait for its first frame, let it fade in over the ghost, drop the ghost
    async function settle(sw, ready) {
      try { await ready; } catch (e) { /* the error is reported by the runner */ }
      sw.setupMs = now() - sw.t0 - sw.disposeMs - sw.snapMs - sw.ghostMs;
      await frame(); await frame();
      sw.firstFrameMs = now() - sw.t0;
      if (sw.ghost) {
        await sleep(H.crossfadeMs);
        try { await sw.ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: H.fadeMs, fill: 'forwards' }).finished; } catch (e) { /* removed meanwhile */ }
        sw.ghost.remove();
        H.ghosts.delete(sw.ghost);
      }
      runAll(sw.defers || []);
      sw.doneMs = now() - sw.t0;
      const rec = { from: sw.from, to: sw.to, hot: sw.hot };
      for (const k of ['snapMs', 'disposeMs', 'ghostMs', 'setupMs', 'firstFrameMs', 'doneMs']) rec[k] = ms(sw[k] || 0);
      rec.ghostEls = sw.ghostEls || 0;
      H.lastSwap = rec;
      H.swaps.push(rec);
      if (H.swaps.length > 30) H.swaps.shift();
      console.log(`[scene] ${rec.hot ? 'hot ' + rec.to : rec.from + ' → ' + rec.to}: dispose=${rec.disposeMs}ms (snapshot ${rec.snapMs}) setup=${rec.setupMs}ms first frame at ${rec.firstFrameMs}ms, ghost ${rec.ghostEls} layers gone at ${rec.doneMs}ms`);
    }
    // take the scene slot for `id` (stop: how to dispose it when another scene comes); the scene that held it is
    // retired. Resolves to the swap record (null when the slot was free).
    async function claim(id, stop, via, hot) {
      const prev = H.slot;
      H.slot = { id, stop, via };
      if (!prev || (prev.id === id && !hot)) return null;
      const sw = { from: prev.id, to: id, hot: !!hot, t0: now() };
      Object.assign(sw, await retire(prev.stop, { swap: id, hot: !!hot }, prev.id));
      return sw;
    }
    function release(id) { if (H.slot && H.slot.id === id) H.slot = null; }
    // a hot update of the script that holds the slot: retire it (ghost) and free the slot; an enter() scene gets
    // H.resume, so its new code enters again as a swap from itself (and must not wait for a click)
    async function retireOwner(id, stop) {
      const was = H.slot;
      if (!was || was.id !== id) return null;
      const sw = { from: id, to: id, hot: true, t0: now() };
      H.slot = null;
      if (was.via === 'enter') { H.resume = id; setTimeout(() => { if (H.resume === id) H.resume = null; }, 5000); }
      Object.assign(sw, await retire(stop, { swap: id, hot: true }, id));
      return sw;
    }
    // one rAF loop for every update(dt, t) a script returned
    let looping = false, last = 0;
    const broken = new Set();
    function loop(t) {
      if (!H.loops.size) { looping = false; return; }
      const dt = Math.min(0.1, last ? (t - last) / 1000 : 0);
      last = t;
      for (const [id, fn] of H.loops) {
        try { fn(dt, t / 1000); } catch (e) {
          H.loops.delete(id);
          if (!broken.has(id)) { broken.add(id); say({ id, flash: 'update(): ' + String((e && e.message) || e) }); }
          console.error('[scene] update of ' + id + ' failed', e);
        }
      }
      requestAnimationFrame(loop);
    }
    function addLoop(id, fn) { broken.delete(id); H.loops.set(id, fn); if (!looping) { looping = true; last = 0; requestAnimationFrame(loop); } }
    function dropKeeps(id) {
      const m = H.keeps[id];
      if (!m) return;
      delete H.keeps[id];
      for (const e of m.values()) disposeValue(e.value);
    }
    function disposeValue(v) { try { if (v && typeof v.dispose === 'function') v.dispose(); } catch (e) { console.warn('[scene] keep dispose failed', e); } }
    function root() {
      if (!H.root || !H.root.isConnected) {
        H.root = H.root || document.createElement('div');
        H.root.setAttribute('data-cb-scene-root', '');
        H.root.style.cssText = 'position:fixed;inset:0;z-index:2147482999;pointer-events:none;';
        document.documentElement.appendChild(H.root);
      }
      return H.root;
    }
    // panel.scene and panel.keep of one run of a script; info: {from, hot} of this run
    function api(id, info, L) {
      const scene = {
        get id() { return id; },
        from: info.from || null,              // the scene this one replaces (its own id on a hot update), else null
        hot: !!info.hot,                      // a hot update: the same scene with new code
        get quick() { return !!this.from; },  // swapped in: build straight into the final look, no intro
        get resume() { return H.resume === id; },  // held the slot before a hot update: enter() again
        shared: H.shared,
        get active() { return H.slot ? H.slot.id : null; },
        get lastSwap() { return H.lastSwap; },
        // for a script whose scene is only a part of it (an idle button, then the hall): claim the tab's scene slot.
        // stop(info) is how the host takes the scene down when another scene comes. Resolves to {from, quick, hot}.
        async enter(stop) {
          if (typeof stop !== 'function') throw new Error('panel.scene.enter(stop): stop is a function');
          if (H.resume === id) { H.resume = null; H.slot = { id, stop, via: 'enter' }; return { from: id, quick: true, hot: true }; }
          const sw = await claim(id, stop, 'enter', false);
          if (sw) settle(sw, Promise.resolve());
          return { from: sw ? sw.from : null, quick: !!sw, hot: false };
        },
        leave() { release(id); },
        // run fn once the next scene is on screen (right away when nothing replaces this one): free GPU memory,
        // contexts etc. that the frozen look still shows
        defer(fn) { if (collecting) collecting.push(fn); else runAll([fn]); },
        host: {
          root,                                // shared overlay root (fixed, under the player's z-index), kept
          layer(css) {                         // a fixed full-page layer of this run in the root: removed (ghosted) on stop
            const d = document.createElement('div');
            d.style.cssText = 'position:fixed;inset:0;pointer-events:none;' + (css || '');
            root().appendChild(d);
            L.layers.push(d);
            return d;
          },
          canvas(name, attrs) {                // a kept canvas: the same element (and WebGL context) for every run
            const key = id + ':' + (name || 'main');
            let c = H.canvases.get(key);
            if (!c) { c = document.createElement('canvas'); H.canvases.set(key, c); }
            if (attrs) for (const [k, v] of Object.entries(attrs)) { if (k === 'style') c.style.cssText = v; else c[k] = v; }
            return c;
          },
        },
      };
      // panel.keep(name, factory, version): factory() once; later runs (hot updates, swaps back) get the same value
      // while `version` (default: the factory's source) stays the same; a changed one is rebuilt, the old value's
      // dispose() runs after the swap. Dropped (dispose) when the script is stopped for good.
      const keep = (name, factory, version) => {
        const m = H.keeps[id] || (H.keeps[id] = new Map());
        const v = version === undefined ? String(factory) : String(version);
        const e = m.get(name);
        if (e && e.version === v) { e.hits++; return e.value; }
        if (e) scene.defer(() => disposeValue(e.value));
        const value = factory();
        m.set(name, { version: v, value, hits: 0 });
        return value;
      };
      return { scene, keep };
    }
    return { H, claim, release, retireOwner, settle, addLoop, dropLoop: (id) => H.loops.delete(id), dropKeeps, api };
  }
  // scene-host:end --------------------------------------------------------------------------------------------------
  // kit:begin -------------------------------------------------------------------------------------------------------
  // Helpers for cheap page scripts (docs/CHEAP_SCRIPTS.md), spread onto `panel`. Everything a script makes through
  // them (elements, CSS, listeners, timers, loops, observers, patched styles, moved elements) is undone by itself when
  // the script stops or is hot-swapped, so the script needs no undo function; one that registered anything counts as
  // running. One MutationObserver per script (rAF-throttled; also ticks in a background tab) keeps mounts in place on
  // SPA re-renders (GitHub, Gmail) and feeds watch() / wait(). A callback that throws is reported once (badge note,
  // console) and does not stop the rest. Runs in the PAGE (the runner gets its source), so no names of the extension here.
  function cbKit(id, say) {
    const undo = [];
    let dead = false;
    const add = (fn) => { if (dead) { try { fn(); } catch (e) { /* already gone */ } } else undo.push(fn); return fn; };
    const told = new Set();
    const report = (what, e) => {
      const t = what + ': ' + String((e && e.message) || e);
      console.error('[' + id + '] ' + t, e);
      if (!told.has(what)) { told.add(what); say({ id, flash: t }); }
    };
    const guard = (what, fn) => function () { try { return fn.apply(this, arguments); } catch (e) { report(what, e); } };
    const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
    // DOM ticks: fns run once per frame (or 150 ms in a hidden tab) after the page changed; what the fns themselves
    // change is not fed back to them (takeRecords), so an idempotent fn settles at once
    const ticks = new Set();
    let mo = null, raf = 0, tmo = 0;
    const tick = () => {
      cancelAnimationFrame(raf); clearTimeout(tmo); raf = tmo = 0;
      for (const f of [...ticks]) f();
      if (mo) mo.takeRecords();
    };
    const schedule = () => { if (!raf && !tmo) { raf = requestAnimationFrame(tick); tmo = setTimeout(tick, 150); } };
    const onDom = (fn) => {
      ticks.add(fn);
      if (!mo && !dead) {
        mo = new MutationObserver(schedule);
        mo.observe(document.documentElement, { childList: true, subtree: true });
        add(() => { if (mo) mo.disconnect(); mo = null; cancelAnimationFrame(raf); clearTimeout(tmo); ticks.clear(); });
      }
      return () => { ticks.delete(fn); };
    };
    const $ = (s, root) => (root || document).querySelector(s);
    const $$ = (s, root) => [...(root || document).querySelectorAll(s)];
    const resolve = (a) => (typeof a === 'function' ? a() : typeof a === 'string' ? document.querySelector(a) : a || null);
    // the element whose trimmed text is `text` (or matches a RegExp): among `sel` the innermost one, else the parent
    // of the first such text node
    const find = (text, sel) => {
      const ok = text instanceof RegExp ? (s) => { text.lastIndex = 0; return text.test(s); } : (s) => s === String(text);
      if (sel) {
        let best = null;
        for (const e of document.querySelectorAll(sel)) { const t = (e.textContent || '').trim(); if (t && ok(t) && (!best || best.contains(e))) best = e; }
        return best;
      }
      const w = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.nodeValue.trim(); if (t && ok(t)) return n.parentElement; }
      return null;
    };
    // HTML strings: through a Trusted Types policy where the page enforces them (Gmail, YouTube)
    const trusted = (h) => {
      if (!window.trustedTypes || !trustedTypes.createPolicy) return h;
      try { window.__cbKitTT = window.__cbKitTT || trustedTypes.createPolicy('elitra-kit', { createHTML: (s) => s }); } catch (e) { return h; }
      return window.__cbKitTT.createHTML(h);
    };
    const el = (h, props) => {
      let e;
      if (typeof h === 'string' && /^\s*</.test(h)) {
        const t = document.createElement('template');
        t.innerHTML = trusted(h.trim());
        e = t.content.firstElementChild;
        if (!e) throw new Error('panel.el: no element in ' + h.slice(0, 40));
        e = document.importNode(e, true);
      } else e = document.createElement(h || 'div');
      for (const [k, v] of Object.entries(props || {})) {
        if (k === 'style' && typeof v === 'string') e.style.cssText = v;
        else if (k === 'text') e.textContent = v;
        else if (k === 'html') e.innerHTML = trusted(v);
        else if (/^on[a-z]/.test(k) && typeof v === 'function') e.addEventListener(k.slice(2), guard(k, v));
        else if (typeof v === 'string' || typeof v === 'number') e.setAttribute(k, v);
        else e[k] = v;
      }
      return e;
    };
    // CSS: a constructed stylesheet (the page's CSP style-src does not apply to it); returns it: sheet.replaceSync(css)
    const css = (s, ...vals) => {
      const text = Array.isArray(s) && s.raw ? String.raw({ raw: s.raw }, ...vals) : String(s);
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(text);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      add(() => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== sheet); });
      return sheet;
    };
    // el (or HTML) kept at anchor (selector | element | () => element; none: <body>), where: append | prepend | before |
    // after; put back whenever the page re-renders it away; removed on stop
    const mount = (node, anchor, where) => {
      const e = typeof node === 'string' ? el(node) : node;
      const w = where || 'append';
      let a = null;
      const there = () => {
        if (!e.isConnected || !a || !a.isConnected) return false;
        if (w === 'append' || w === 'prepend') return e.parentNode === a;
        if (e.parentNode !== a.parentNode) return false;
        const p = a.compareDocumentPosition(e);
        return w === 'after' ? !!(p & Node.DOCUMENT_POSITION_FOLLOWING) : !!(p & Node.DOCUMENT_POSITION_PRECEDING);
      };
      const place = () => {
        if (there()) return;
        a = anchor == null ? document.body : resolve(anchor);
        if (!a || there()) return;
        if (w === 'after') a.after(e); else if (w === 'before') a.before(e); else if (w === 'prepend') a.prepend(e); else a.append(e);
      };
      place();
      const off = onDom(guard('mount', place));
      add(() => { off(); e.remove(); });
      return e;
    };
    // watch(sel, fn): fn(el) once for every element matching sel, now and whenever one appears (fn may return its own
    // undo); watch(fn): fn() now and after every change of the page (make it idempotent). Returns a stop function.
    const watch = (sel, fn) => {
      if (typeof sel === 'function') { const f = guard('watch', sel); f(); return onDom(f); }
      const seen = new WeakSet();
      const f = guard('watch ' + sel, () => {
        for (const e of document.querySelectorAll(sel)) {
          if (seen.has(e)) continue;
          seen.add(e);
          let r;
          try { r = fn(e); } catch (err) { report('watch ' + sel, err); continue; }  // one bad element stops only itself
          if (typeof r === 'function') add(r);
        }
      });
      f();
      return onDom(f);
    };
    const wait = (sel, ms) => new Promise((res, rej) => {
      let off = null;
      const t = setTimeout(() => { if (off) off(); rej(new Error('panel.wait: no ' + sel + ' in ' + (ms || 10000) + ' ms')); }, ms || 10000);
      const f = () => { const e = resolve(sel); if (e) { clearTimeout(t); if (off) off(); res(e); return true; } return false; };
      if (!f()) off = onDom(f);
    });
    const listen = (target, type, fn, opt) => {
      const t = resolve(target);
      if (!t) throw new Error('panel.listen: no ' + target);
      const f = guard(type, fn);
      t.addEventListener(type, f, opt);
      return add(() => t.removeEventListener(type, f, opt));
    };
    const every = (ms, fn) => { const h = setInterval(guard('every', fn), ms); return add(() => clearInterval(h)); };
    const after = (ms, fn) => { const h = setTimeout(guard('after', fn), ms); return add(() => clearTimeout(h)); };
    // fn(dt, t) every frame (seconds), only while the page is visible and `target` (if given) is on screen;
    // reduced motion: one still frame fn(0, 0). Returns a stop function.
    const loop = (fn, target) => {
      let rq = 0, last = 0, seen = true, on = true;
      const go = () => on && seen && !document.hidden && document.documentElement.getAttribute('data-cb-away') !== 'hidden' && !reduced();
      const frame = (t) => {
        rq = 0;
        const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
        last = t;
        try { fn(dt, t / 1000); } catch (e) { report('loop', e); return; }
        if (go()) rq = requestAnimationFrame(frame);
      };
      const kick = () => {
        if (go()) { if (!rq) { last = 0; rq = requestAnimationFrame(frame); } } else { cancelAnimationFrame(rq); rq = 0; }
      };
      if (reduced()) { try { fn(0, 0); } catch (e) { report('loop', e); } }
      const io = target ? new IntersectionObserver((es) => { seen = es.some((x) => x.isIntersecting); kick(); }) : null;
      if (io) io.observe(resolve(target));
      document.addEventListener('visibilitychange', kick);
      window.addEventListener('cb-away', kick);  // a bound tab is kept awake, for the page it is always visible (bg/awake.js)
      kick();
      return add(() => { on = false; cancelAnimationFrame(rq); rq = 0; if (io) io.disconnect(); document.removeEventListener('visibilitychange', kick); window.removeEventListener('cb-away', kick); });
    };
    // a canvas w x h (CSS px) with a DPR-sized backing store: c.g = its context (2d: already scaled), c.w, c.h, c.dpr
    const canvas = (w, h, opt) => {
      const c = document.createElement('canvas');
      const d = Math.min(2, window.devicePixelRatio || 1);
      c.width = Math.round(w * d); c.height = Math.round(h * d);
      c.style.width = w + 'px'; c.style.height = h + 'px';
      const type = (opt && opt.ctx) || '2d';
      c.g = c.getContext(type, opt && opt.attrs);
      if (type === '2d' && c.g) c.g.scale(d, d);
      Object.assign(c, { w, h, dpr: d });
      return c;
    };
    // patch(el | sel, {style: {prop: value}, attr: {name: value | null}, class: '+a -b', text}): restored on stop
    const patch = (e, p) => {
      if (typeof e === 'string') { for (const x of document.querySelectorAll(e)) patch(x, p); return null; }
      if (!e) return null;
      if (p.style) {
        const old = [];
        for (const [k, v] of Object.entries(p.style)) {
          const prop = k.startsWith('--') || k.includes('-') ? k : k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
          old.push([prop, e.style.getPropertyValue(prop), e.style.getPropertyPriority(prop)]);
          const s = String(v);
          e.style.setProperty(prop, s.replace(/\s*!important\s*$/, ''), /!important\s*$/.test(s) ? 'important' : '');
        }
        add(() => { for (const [k, v, pr] of old.reverse()) { if (v) e.style.setProperty(k, v, pr); else e.style.removeProperty(k); } });
      }
      if (p.attr) {
        const old = [];
        for (const [k, v] of Object.entries(p.attr)) {
          old.push([k, e.getAttribute(k)]);
          if (v === null || v === false) e.removeAttribute(k); else e.setAttribute(k, v === true ? '' : v);
        }
        add(() => { for (const [k, v] of old.reverse()) { if (v === null) e.removeAttribute(k); else e.setAttribute(k, v); } });
      }
      if (p.class) {
        for (const c of String(p.class).split(/\s+/).filter(Boolean)) {
          const off = c[0] === '-', name = c.replace(/^[+-]/, '');
          if (e.classList.contains(name) === !off) continue;
          e.classList.toggle(name, !off);
          add(() => e.classList.toggle(name, off));
        }
      }
      if ('text' in p) { const t = e.textContent; e.textContent = p.text; add(() => { e.textContent = t; }); }
      return e;
    };
    // move(el, ref, where = after | before | append | prepend): moves an element of the page; put back on stop
    const homes = new Map();
    const move = (e, ref, where) => {
      const r = resolve(ref), w = where || 'after';
      if (!e || !r || e === r) return false;
      const already = w === 'after' ? r.nextElementSibling === e : w === 'before' ? e.nextElementSibling === r
        : w === 'append' ? r.lastElementChild === e : r.firstElementChild === e;
      if (already) return false;
      if (!homes.has(e)) {
        homes.set(e, [e.parentNode, e.nextSibling]);
        add(() => {
          const [p, next] = homes.get(e); homes.delete(e);
          if (e.isConnected && p && p.isConnected) p.insertBefore(e, next && next.parentNode === p ? next : null);  // not one the page re-rendered away
        });
      }
      if (w === 'after') r.after(e); else if (w === 'before') r.before(e); else if (w === 'append') r.append(e); else r.prepend(e);
      return true;
    };
    const api = {
      $, $$, find, el, css, mount, watch, wait, listen, every, after, loop, canvas, patch, move,
      hide: (sel) => css(sel + '{display:none!important}'),
      cleanup: (fn) => add(fn),
      get motion() { return !reduced(); },
    };
    const dispose = () => {
      dead = true;
      for (const f of undo.splice(0).reverse()) { try { f(); } catch (e) { console.warn('[' + id + '] cleanup failed', e); } }
    };
    return { api, dispose, get size() { return undo.length; } };
  }
  // kit:end ---------------------------------------------------------------------------------------------------------
  const say = (o) => document.dispatchEvent(new CustomEvent('cb-script-state', { detail: JSON.stringify(o) }));
  const SH = cbSceneHost(say);
  window.__cbScenes = SH.H;  // debugging: __cbScenes.lastSwap, .swaps, .slot, .keeps
// Every script runs on its own: a run / stop / hot update of one never waits for another. gen[id] counts the
// runs and stops of a script; a setup that finishes after its script was stopped or restarted is undone at once.
const defs = {}, vers = {}, live = {}, gen = {};
const errText = (err) => String((err && err.message) || err);
const makePanel = (id, values, info) => {
  const L = { handlers: {}, values: Object.assign({}, values), slots: [], layers: [], stop: null, kit: cbKit(id, say) };
  const S = SH.api(id, info, L);
  const panel = {
    id,
    scene: S.scene,
    keep: S.keep,
    get values() { return Object.assign({}, L.values); },
    get: (n) => L.values[n],
    set: (n, v) => { L.values[n] = v; say({ id, set: { [n]: v } }); },
    on: (n, fn) => { (L.handlers[n] = L.handlers[n] || []).push(fn); return () => { L.handlers[n] = L.handlers[n].filter((f) => f !== fn); }; },
    slot: (n) => {
      const name = 'cb-' + id + '-' + n;
      const host = (id !== 'elitra-console' && document.querySelector('[data-cb-scripts]')) || document.querySelector('[data-cb-badge]');  // the scripts dock's host, else the badge (the Elitra console's own switch always sits on the badge)
      if (!host) return null;
      let e = L.slots.find((x) => x.getAttribute('slot') === name);
      if (!e) { e = document.createElement('span'); e.setAttribute('slot', name); e.style.cssText = 'display:inline-flex;align-items:center;gap:4px;'; L.slots.push(e); }
      if (!e.isConnected) host.appendChild(e);
      return e;
    },
    flash: (t) => say({ id, flash: String(t) }),
    fetch: (url, opt) => new Promise((resolve, reject) => {
      const rid = Math.random().toString(36).slice(2);
      const on = (e) => {
        let m; try { m = JSON.parse(e.detail); } catch (_) { return; }
        if (m.rid !== rid) return;
        document.removeEventListener('cb-script-fetch-result', on);
        if (m.error) return reject(new Error(m.error));
        resolve({ status: m.status, text: m.text, json: () => JSON.parse(m.text) });
      };
      document.addEventListener('cb-script-fetch-result', on);
      const method = String((opt && opt.method) || 'GET').toUpperCase();
      const body = opt && opt.body != null ? (typeof opt.body === 'string' ? opt.body : JSON.stringify(opt.body)) : undefined;
      document.dispatchEvent(new CustomEvent('cb-script-fetch', { detail: JSON.stringify({ id, rid, url: String(url), method, body }) }));
    }),
    // panel.frame(iframe selector, op, arg): drive a media player inside a (cross-origin) iframe of this page
    //   op: state | play | pause | seek(sec) | volume(0..1) | rate(x) | color (mean frame colour) | list(css or {sel, group})
    //       | click({sel, i | text, group?, g?}) | ui(true/false: hide the player's own controls) | subs(null: list, n: pick)
    //   (only frames that hold a <video>); resolves to the frame's answer, rejects after 4 s
    frame: (sel, op, arg) => new Promise((resolve, reject) => {
      const rid = Math.random().toString(36).slice(2);
      const done = (m) => { clearTimeout(tm); document.removeEventListener('cb-script-frame-result', on); m.error ? reject(new Error(m.error)) : resolve(m.r); };
      const on = (e) => { let m; try { m = JSON.parse(e.detail); } catch (_) { return; } if (m.rid === rid) done(m); };
      const tm = setTimeout(() => done({ error: 'panel.frame: no answer' }), 4000);
      document.addEventListener('cb-script-frame-result', on);
      document.dispatchEvent(new CustomEvent('cb-script-frame', { detail: JSON.stringify({ id, rid, sel: String(sel), op: String(op), arg: arg === undefined ? null : arg }) }));
    }),
  };
  for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(L.kit.api))) if (!(k in panel)) Object.defineProperty(panel, k, d);
  return [panel, L];
};
// what a script returned -> how to stop it: a function, {stop}, or {dispose} (scenes; info = {swap, hot})
const stopOf = (r) => (typeof r === 'function' ? r : r && typeof r.dispose === 'function' ? (info) => r.dispose(info)
  : r && typeof r.stop === 'function' ? (info) => r.stop(info) : null);
// stop one run of a script; info: {swap: next scene id, hot} when it is replaced (else a plain stop)
const end = async (id, info) => {
  const L = live[id];
  if (!L) return;
  delete live[id];
  SH.dropLoop(id);
  if (!info || !info.swap) SH.release(id);
  try { if (L.stop) await L.stop(info || { swap: null, hot: false }); } finally {
    L.kit.dispose();
    L.slots.forEach((s) => s.remove());
    L.layers.forEach((s) => s.remove());
  }
};
// start a script (mode run) or restart it with new code (mode hot); m.scene: the script is a scene (one per tab)
const start = async (id, m, mode) => {
  const g = gen[id] = (gen[id] || 0) + 1;
  let sw = null;
  const t0 = performance.now();
  if (mode === 'hot') sw = await SH.retireOwner(id, (info) => end(id, info));  // it holds the scene slot: keep its look
  if (live[id]) await end(id, mode === 'hot' ? { swap: id, hot: true } : null);
  if (gen[id] !== g) return;
  if (!defs[id]) return say({ id, state: 'error', error: 'this script is not on this page' });
  const [panel, L] = makePanel(id, m.values || {}, { from: sw ? sw.from : null, hot: mode === 'hot' });
  live[id] = L;
  if (m.scene) {
    // the scene before it is retired; later, when another scene comes, this one is stopped the same way
    const claimed = await SH.claim(id, async (info) => { await end(id, info); say({ id, state: 'stopped' }); }, 'run', false);
    sw = sw || claimed;
    panel.scene.from = sw ? sw.from : null;
    if (gen[id] !== g || live[id] !== L) { if (sw) SH.settle(sw, null); return; }
  }
  say({ id, state: 'starting' });
  let ready;
  const setup = (async () => defs[id](panel))();
  if (sw) { ready = setup; SH.settle(sw, ready); }
  try {
    const r = await setup;
    if (gen[id] !== g || live[id] !== L) {  // stopped or restarted while it was starting: undo what it did
      const f = stopOf(r);
      if (f) try { await f({ swap: null, hot: false }); } catch (_) { /* nothing to report */ }
      L.kit.dispose();
      L.slots.forEach((s) => s.remove()); L.layers.forEach((s) => s.remove());
      return;
    }
    L.stop = stopOf(r);
    if (r && typeof r.update === 'function') SH.addLoop(id, (dt, t) => r.update(dt, t));
    // m.keep: the script has CSS (on while it runs); L.kit.size: it made things through the kit (undone on stop)
    if (L.stop || L.slots.length || L.layers.length || Object.keys(L.handlers).length || L.kit.size || m.keep) {
      return say({ id, state: 'running', ms: Math.round(performance.now() - t0) });
    }
    delete live[id];
    SH.release(id);
    say({ id, state: 'done' });
  } catch (err) {
    if (live[id] === L) { try { await end(id); } catch (_) { /* already reported */ } }
    SH.release(id);
    say({ id, state: 'error', error: errText(err) });
  }
};
document.addEventListener('cb-script-run', async (e) => {
  let m; try { m = JSON.parse(e.detail); } catch (_) { return; }
  const id = m.id;
    if (m.action === 'report') { for (const k of Object.keys(live)) say({ id: k, state: 'running', ver: vers[k] }); return; }
  if (m.action === 'value' || m.action === 'do') {  // a widget changed a setting / a button of the script
    const L = live[id];
    if (!L) return;
    if (m.action === 'value') L.values[m.name] = m.value;
    for (const fn of (L.handlers[m.name] || []).slice()) {
      try { await fn(m.action === 'value' ? m.value : undefined); } catch (err) { say({ id, flash: m.name + ': ' + errText(err) }); }
    }
    return;
  }
  if (m.action === 'stop') {
    gen[id] = (gen[id] || 0) + 1;
    try { await end(id); } catch (err) { say({ id, flash: 'stop: ' + errText(err) }); }
    SH.dropKeeps(id);
    return say({ id, state: 'stopped' });
  }
  vers[id] = m.ver;
    try { await start(id, m, m.action === 'hot' && live[id] ? 'hot' : 'run'); }
  catch (err) { say({ id, state: 'error', error: errText(err) }); }
});
  window.__cbRunner = { define: (id, fn) => { defs[id] = fn; return 'ok'; } };
})();
