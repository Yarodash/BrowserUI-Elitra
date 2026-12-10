// Page script for the browser bridge (glued after the React bundle browser/dist/ui.js by build.py), runs on every site
// the script is saved for (build.py SCRIPT["match"]).
//  - github.com dashboard: the React console (ui/App.jsx) at the top of the feed (#dashboard).
//  - every other page: a round «Claude» button fixed at the right edge; a click opens the console as a floating
//    window («Свернуть» turns it back into the button).
// ONE console for all tabs: the window's place and size, open / closed (and in the UI: full screen, the viewed session and
// project) are kept by the userscript (3.25+) in its GM storage, the same on every site (`prefs` below); each tab differs
// only by its own binding (which session is responsible for it, data-cb-bind). The console shows the chat in every tab,
// bound or not. An older userscript (no data-cb-console): per host in localStorage (elitra-open:<host>, elitra-win:<host>).
// A new build (server.py reports browser/build.json) reloads the page once, keeping the draft you were typing.
// Only DOM APIs that Trusted Types allow are used here (createElement / textContent / style), no innerHTML.
// Docking the console into page containers (GitHub #dashboard, drag-and-drop into any block) is switched off: the console is
// always the floating window (or hidden). All the docking code below stays intact; set true to bring it back.
// One instance per page: the bridge may start this script again (cached «авто» copy, then the server's newer one): stop the previous instance first.
if (window.__elitraConsoleStop) { try { window.__elitraConsoleStop(); } catch (_) { /* already gone */ } }
const DOCKING = false;
const URL_BASE = 'http://127.0.0.1:8790';
const call = async (p, opt) => {
  const r = await panel.fetch(URL_BASE + p, opt);
  if (r.status !== 200) throw new Error('HTTP ' + r.status + (r.status === 404 && opt ? ': обнови userscript моста до 2.14+' : ''));
  return r.json();
};
const api = { get: (p) => call(p), post: (p, obj) => call(p, { method: 'POST', body: obj }) };
const RELOADED_KEY = 'elitra-reloaded-for';
const OPEN_KEY = 'elitra-open:' + location.host;
// the console's settings shared by all tabs: <html data-cb-console="{json}"> (written by the userscript, also when another tab
// changes them), changed with the window event cb-console-set (detail: JSON patch, null removes a key)
const PREFS_ATTR = 'data-cb-console';
const prefs = {
  on: () => document.documentElement.hasAttribute(PREFS_ATTR),
  all: () => { try { const v = JSON.parse(document.documentElement.getAttribute(PREFS_ATTR) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } },
  get: (k) => prefs.all()[k],
  set: (patch) => { try { window.dispatchEvent(new CustomEvent('cb-console-set', { detail: JSON.stringify(patch) })); } catch (e) { /* ignore */ } },
  attr: PREFS_ATTR,
};
const getOpen = () => {
  const v = prefs.on() ? prefs.get('open') : undefined;
  return v !== undefined ? v === true : localStorage.getItem(OPEN_KEY) === '1';  // not shared yet: this site's old value
};
const setOpen = (v) => { if (prefs.on()) { if (prefs.get('open') !== !!v) prefs.set({ open: !!v }); } else localStorage.setItem(OPEN_KEY, v ? '1' : '0'); };
// minimized: the console is an 80x80 button (prefs `min` = true / null, its place `mini` = {right, top} px from the window's right / top)
const MIN_KEY = 'elitra-min:' + location.host, MINI_KEY = 'elitra-mini:' + location.host;
const MINI = 80;
const getMin = () => (prefs.on() ? prefs.get('min') === true : localStorage.getItem(MIN_KEY) === '1');
const setMin = (v) => {
  if (prefs.on()) { if ((prefs.get('min') === true) !== !!v) prefs.set({ min: v ? true : null }); } else if (v) localStorage.setItem(MIN_KEY, '1'); else localStorage.removeItem(MIN_KEY);
};
const loadMini = () => {
  let g = prefs.on() ? prefs.get('mini') : null;
  if (!g) { try { g = JSON.parse(localStorage.getItem(MINI_KEY) || 'null'); } catch (e) { g = null; } }
  return g && typeof g === 'object' ? g : {};
};
const saveMini = (g) => { if (prefs.on()) prefs.set({ mini: g }); else localStorage.setItem(MINI_KEY, JSON.stringify(g)); };
const Z = 2147483520;  // Elitra owns z-index 2147483000+ (always above the page and its page scripts, which stay below 2147483000); window 2147483520 < toasts 2147483540 < ✳/⋮ 2147483550 < menus
const IS_GITHUB = location.hostname === 'github.com' || location.hostname.endsWith('.github.com');
const isFull = () => !!document.querySelector('.ec.ec-full');  // full-window mode: position:fixed inside a transformed box would break
const state = { draft: false };  // shared with the UI: the site has a style draft to save
let dash = null;      // {box, stop}: console inside the GitHub dashboard
let float = null;     // {root, win, btn, dot, stop}: round button + floating window
let lastPoll = 0, reloadTimer = null, watcher = null;
const listeners = [];
const on = (target, type, fn, opt) => { target.addEventListener(type, fn, opt); listeners.push(() => target.removeEventListener(type, fn, opt)); };

const HEIGHT_KEY = 'elitra-height:' + location.host;
const WIN_KEY = 'elitra-win:' + location.host;
const MIN_W = 50, MIN_H = 50;  // the UI is responsive down to its XS level
const clamp = (v, lo, hi) => Math.max(lo, Math.min(Math.max(lo, hi), v));
const clampH = (px) => clamp(px, MIN_H, innerHeight - 40);
// saved window geometry {right, top, width, height} (any subset, px); the old height-only key is migrated
function loadGeo() {
  if (prefs.on()) {
    const g = prefs.get('geo');
    if (g && typeof g === 'object') return Object.assign({}, g);
    if (prefs.get('open') !== undefined) return {};  // the shared value exists: no geometry = the default place
  }  // else the first start with the new userscript: this site's old value seeds the shared one (saved with the next move)
  try {
    const g = JSON.parse(localStorage.getItem(WIN_KEY) || 'null');
    if (g && typeof g === 'object') return g;
  } catch (e) { /* ignore */ }
  const h = Number(localStorage.getItem(HEIGHT_KEY));
  return h > 0 ? { height: h } : {};
}
function saveGeo(g) {
  if (prefs.on()) { prefs.set({ geo: Object.keys(g).length ? g : null }); return; }
  if (Object.keys(g).length) localStorage.setItem(WIN_KEY, JSON.stringify(g)); else localStorage.removeItem(WIN_KEY);
  localStorage.removeItem(HEIGHT_KEY);
}
// the console is a ctx.height-sized block in a window: fill from the window height (header etc. ~120px)
const savedH = () => { const g = loadGeo(); return g.height > 0 ? clampH(g.height) : null; };
function applyGeo(win, g) {
  const w = clamp(g.width > 0 ? g.width : 420, MIN_W, innerWidth - 8);
  const h = g.height > 0 ? clampH(g.height) : null;
  const hh = h || Math.round(innerHeight * 0.7);
  win.style.width = w + 'px';
  win.style.height = h ? h + 'px' : '70vh';
  win.style.right = clamp(g.right != null ? g.right : 12, 0, innerWidth - w) + 'px';
  win.style.top = clamp(g.top != null ? g.top : Math.round(innerHeight * 0.15), 0, innerHeight - Math.min(hh, 60)) + 'px';
}
let btnSheet = null;  // constructable stylesheet: round button states + console fills the window, no light edges
function installSheet() {
  if (btnSheet || !('adoptedStyleSheets' in document) || typeof CSSStyleSheet !== 'function') return;
  try {
    btnSheet = new CSSStyleSheet();
    btnSheet.replaceSync(
      '.elitra-btn{transition:background .12s,filter .12s}' +
      '.elitra-btn:hover{background:#2f4663!important}' +
      '.elitra-btn:active{background:#162231!important;filter:brightness(.9)}' +
      '.elitra-btn:focus-visible{outline:2px solid #7aa2f7!important;outline-offset:-2px}' +
      '.elitra-win,.elitra-win *{scrollbar-width:thin}' +
      '.elitra-h[data-mode=l]:hover{box-shadow:inset 2px 0 0 #7aa2f7!important}' +
      '.elitra-h[data-mode=r]:hover{box-shadow:inset -2px 0 0 #7aa2f7!important}' +
      '.elitra-h[data-mode=b]:hover{box-shadow:inset 0 -2px 0 #7aa2f7!important}' +
      '.elitra-h[data-mode=lb]:hover{box-shadow:inset 2px 0 0 #7aa2f7,inset 0 -2px 0 #7aa2f7!important}' +
      '.elitra-h[data-mode=rb]:hover{box-shadow:inset -2px 0 0 #7aa2f7,inset 0 -2px 0 #7aa2f7!important}' +
      '#elitra-root .elitra-win > #elitra-console > .ec,#elitra-root.elitra-dock > #elitra-console > .ec{flex:1 1 auto;min-height:0;height:100%;border:0!important;border-radius:0!important;box-shadow:none!important}' +
      '#elitra-root{max-width:100%}');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, btnSheet];
  } catch (e) { btnSheet = null; }
}
const MODE_KEY = 'elitra-mode:' + location.host;  // 'window' = the console lives in the Document PiP window on this site, else in the page
const pipSupported = () => !!(window.documentPictureInPicture && window.documentPictureInPicture.requestWindow);
const windowMode = () => localStorage.getItem(MODE_KEY) === 'window' && pipSupported();
// the console is open in every tab when it is open (shared, bound to a session or not); window mode: the page copy is only the
// closed ✳ (a PiP window needs a click to open)
const isOpen = () => getOpen() && !windowMode();
const typingNow = () => Date.now() - (window.__elitraTyping || 0) < 3000 ||
  !!(float && isOpen() && float.win.contains(document.activeElement));

let sawPlayer = false;  // sticky: a page that showed a player once stays "a film page" (scenes animate / shrink the player)
const watchingNow = () => {
  if (!sawPlayer) sawPlayer = [...document.querySelectorAll('iframe, video')].some((f) => { const r = f.getBoundingClientRect(); return r.width >= 400 && r.height >= 220; });
  return sawPlayer || !!document.fullscreenElement || document.documentElement.hasAttribute('data-elitra-no-reload') ||
    [...document.querySelectorAll('video')].some((v) => !v.paused);
};
setTimeout(watchingNow, 3000); setTimeout(watchingNow, 10000);  // notice the player early, before any scene moves it

function onPoll(d) {
  lastPoll = Date.now();
  paintDot();
  if (!d.build || d.build === ELITRA_BUILD || reloadTimer) return;
  if (sessionStorage.getItem(RELOADED_KEY) === d.build) return;  // reloaded once already: the bridge lags, no loop
  reloadTimer = setTimeout(function tryReload() {
    if (typingNow()) { reloadTimer = setTimeout(tryReload, 1000); return; }
    // not in the middle of a film: a playing video, fullscreen, a page scene that asked (data-elitra-no-reload) or an
    // embedded player (a big iframe, e.g. a film site) — the new build then comes with the next page load
    if (watchingNow()) { reloadTimer = setTimeout(tryReload, 5000); return; }
    sessionStorage.setItem(RELOADED_KEY, d.build);
    location.reload();
  }, 1500);  // let the userscript pull the new script from the bridge first
}

function mk(tag, css, text) {
  const e = document.createElement(tag);
  if (css) e.style.cssText = css;
  if (text) e.textContent = text;
  return e;
}
function paintDot() {
  if (float) float.dot.style.background = Date.now() - lastPoll < 15000 ? '#2a9d4e' : '#cc6600';
}

function mkHandle(css, cursor, mode) {
  const h = mk('div', 'all:initial;position:absolute;z-index:3;touch-action:none;cursor:' + cursor + ';' + css);
  h.className = 'elitra-h';
  h.dataset.mode = mode;
  return h;
}

// ---------------------------------------------------------------- docking: the console lives inside any page container
// Saved per host and first path segment in localStorage `elitra-dock:<host>`: {"/watch": {sel, h}, "/": {off: true}}.
// {off:true} = the user chose floating window / round button here (no docking, not even the GitHub default).
const DOCK_KEY = 'elitra-dock:' + location.host;
const DOCK_PREF = '#dashboard,.Layout-sidebar,#secondary,#related,ytd-browse #contents,aside,[role=complementary]';
const DOCK_SKIP = /^(html|body|img|svg|video|audio|canvas|iframe|input|textarea|select|button|br|hr|ul|ol|table|tbody|thead|tr|td|th|a|span|p|h[1-6])$/;
const HIDE_KEY = 'elitra-hidden:' + location.host;  // the docked console is hidden (the ⋮ panel shows it again)
let navAt = Date.now(), expanded = false;
const pagePat = () => '/' + (location.pathname.split('/')[1] || '');
const loadDockMap = () => { try { return JSON.parse(localStorage.getItem(DOCK_KEY) || '{}') || {}; } catch (e) { return {}; } };
const loadDock = () => loadDockMap()[pagePat()] || null;
function saveDock(v) {
  const m = loadDockMap();
  if (v) m[pagePat()] = v; else delete m[pagePat()];
  if (Object.keys(m).length) localStorage.setItem(DOCK_KEY, JSON.stringify(m)); else localStorage.removeItem(DOCK_KEY);
}
const inOurRoot = (e) => !!(e.closest && e.closest('#elitra-root,#elitra-drag,.ec-dotsroot'));

// a short, verified-unique selector: #id, else tag.class path, else an :nth-child path from <body>
function selFor(el) {
  const uniq = (q) => { try { const l = document.querySelectorAll(q); return l.length === 1 && l[0] === el; } catch (e) { return false; } };
  const part = (e) => {
    if (e.id && !/\d{4,}|^:/.test(e.id)) return '#' + CSS.escape(e.id);
    const cls = [...e.classList].filter((c) => c.length < 30 && !/\d{3,}|^(css|sc|jsx)-|[:/]/.test(c)).slice(0, 2);
    return e.localName + cls.map((c) => '.' + CSS.escape(c)).join('');
  };
  const parts = [];
  for (let cur = el, d = 0; cur && cur !== document.body && cur !== document.documentElement && d < 6; cur = cur.parentElement, d++) {
    parts.unshift(part(cur));
    const q = parts.join(' > ');
    if (uniq(q)) return q;
    if (parts[0][0] === '#') break;
  }
  const path = [];
  for (let cur = el; cur && cur !== document.body; cur = cur.parentElement) {
    path.unshift(cur.localName + ':nth-child(' + (Array.prototype.indexOf.call(cur.parentElement.children, cur) + 1) + ')');
  }
  return 'body > ' + path.join(' > ');
}
function dockHeight(c) {
  const r = c.getBoundingClientRect();
  const vis = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
  if (vis < 160) return Math.max(40, Math.round(vis > 0 ? vis : 40));  // tiny container: a small widget (the UI picks its XS/S level)
  return Math.round(clamp(vis, 160, innerHeight * 0.7));
}
function dockTarget() {  // -> {el, h} | null (floating) | 'wait' (saved container not rendered yet)
  if (!DOCKING) return null;  // stored elitra-dock:* records stay untouched, just ignored
  const d = loadDock();
  if (d && d.off) return null;
  if (d && d.sel) {
    let el = null;
    try { el = document.querySelector(d.sel); } catch (e) { /* bad selector */ }
    if (el && !inOurRoot(el)) return { el, h: d.h || dockHeight(el), w: d.w };
    return Date.now() - navAt < 6000 ? 'wait' : null;  // retry while the page renders, then the default placement
  }
  const gh = IS_GITHUB && document.querySelector('#dashboard');
  return gh ? { el: gh, h: 360 } : null;
}

function mountDash(host, h, w) {
  const box = mk('div', 'all:initial;display:block;position:relative;width:' + (w ? w + 'px' : '100%') + ';max-width:100%;box-sizing:border-box;height:' + h +
    'px;margin:0 0 12px;background:#0f1216;border-radius:10px;overflow:hidden;');
  box.id = 'elitra-root';
  box.className = 'elitra-dock';
  const con = mk('div', 'all:initial;display:flex;flex-direction:column;height:100%;overflow:hidden;background:#0f1216;');
  con.id = 'elitra-console';
  box.append(con);
  installSheet();
  host.prepend(box);
  box.append(mkHandle('left:0;right:12px;bottom:0;height:8px;', 'ns-resize', 'b'),
    mkHandle('right:0;bottom:0;width:12px;height:12px;', 'nwse-resize', 'rb'));
  dockResizer(box, host);
  box.addEventListener('pointerdown', altDrag, true);
  box.addEventListener('pointerdown', gripDrag);
  box.addEventListener('dblclick', (e) => {  // double click on the top strip: back to the default placement for this site
    if (e.target.closest && e.target.closest('.ec-grip') && !e.target.closest('button')) resetDock();
  });
  for (const t of ['keydown', 'keypress', 'keyup']) box.addEventListener(t, (e) => e.stopPropagation());
  const stopUI = ElitraUI.mount(con, mkCtx(h + 'px', { docked: true, popOut: pipSupported() ? popOut : null, poppedOut: false }));
  if (localStorage.getItem(HIDE_KEY) === '1') box.style.display = 'none';
  dash = { box, host, stop: stopUI };
}
// bottom edge = height, bottom-right corner = width + height (width <= the container's), min 50x50; saved with the dock record
function dockResizer(box, host) {
  let g = null;
  box.addEventListener('pointerdown', (e) => {
    const mode = e.target.dataset && e.target.dataset.mode;
    if (e.button !== 0 || !mode || e.altKey) return;
    const r = box.getBoundingClientRect();
    g = { mode, x: e.clientX, y: e.clientY, w: r.width, h: r.height, moved: false };
    try { e.target.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
    e.preventDefault();
  });
  box.addEventListener('pointermove', (e) => {
    if (!g) return;
    g.moved = true;
    const maxW = Math.max(MIN_W, host.clientWidth || innerWidth);
    g.nh = Math.round(clamp(g.h + e.clientY - g.y, MIN_H, 4000));
    box.style.height = g.nh + 'px';
    if (g.mode === 'rb') { g.nw = Math.round(clamp(g.w + e.clientX - g.x, MIN_W, maxW)); box.style.width = g.nw + 'px'; }
  });
  const end = () => {
    if (g && g.moved) {
      const d = loadDock() || { sel: selFor(host) };
      d.h = g.nh; if (g.nw) d.w = g.nw;
      saveDock(d);
    }
    g = null;
  };
  box.addEventListener('pointerup', end);
  box.addEventListener('pointercancel', end);
}
function unmountDash() {
  if (!dash) return;
  dash.stop();
  dash.box.remove();
  dash = null;
}

// Alt+drag anywhere on the console, or ctx.startMove(event) from a «Перенести» grip
function altDrag(e) {
  if (!DOCKING) return;
  if (e.altKey && e.button === 0) { e.preventDefault(); e.stopPropagation(); startMove(e); }
}
// docked: press on the top strip and drag > 6px = pull the console out (the same move as Alt+drag)
function gripDrag(e) {
  if (!DOCKING) return;
  if (e.button !== 0 || e.altKey || window.__elitraMoving) return;
  const t = e.target;
  if (!t.closest || !t.closest('.ec-grip') || t.closest('button')) return;
  const x0 = e.clientX, y0 = e.clientY;
  const stop = () => { removeEventListener('pointermove', mv, true); removeEventListener('pointerup', stop, true); removeEventListener('pointercancel', stop, true); };
  const mv = (ev) => { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) >= 6) { stop(); startMove(ev); } };
  addEventListener('pointermove', mv, true);
  addEventListener('pointerup', stop, true);
  addEventListener('pointercancel', stop, true);
}
function startMove(e0) {
  if (window.__elitraMoving) return;
  const src = (dash && dash.box) || (float && float.win);
  if (!src) return;
  const sr = src.getBoundingClientRect();
  const gw = Math.min(180, Math.max(90, sr.width)), gh = Math.min(120, Math.max(60, sr.height));
  window.__elitraMoving = true;
  const ghost = mk('div', 'all:initial;position:fixed;left:0;top:0;width:' + gw + 'px;height:' + gh + 'px;z-index:' + (Z + 2) +
    ';pointer-events:none;background:#0f1216;color:#d7dce2;border:1px solid #7aa2f7;border-radius:8px;opacity:.6;' +
    'box-shadow:0 6px 20px rgba(0,0,0,.5);font:600 13px/1 arial,helvetica,sans-serif;display:flex;align-items:center;justify-content:center;', 'Claude');
  ghost.id = 'elitra-drag';
  const box = mk('div', 'all:initial;position:fixed;z-index:' + (Z + 1) + ';pointer-events:none;box-sizing:border-box;display:none;' +
    'outline:2px solid #7aa2f7;outline-offset:-2px;background:rgba(122,162,247,.14);');
  box.id = 'elitra-drag-box';
  const label = mk('div', 'all:initial;position:absolute;left:0;top:0;max-width:100%;box-sizing:border-box;padding:3px 8px;background:#7aa2f7;color:#0f1216;' +
    'font:600 12px/1.3 arial,helvetica,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;');
  box.append(label);
  document.documentElement.append(box, ghost);
  const prevSel = document.documentElement.style.userSelect;
  document.documentElement.style.userSelect = 'none';
  let drop = null;
  const pick = (x, y) => {
    if (x > innerWidth - 24) return { kind: 'button', text: 'Скрыть консоль (вернёт ⋮)' };
    const chain = document.elementsFromPoint(x, y).filter((el) => !inOurRoot(el));
    const ok = (el) => el && !DOCK_SKIP.test(el.localName) && el.getBoundingClientRect().width >= 120 &&
      !/^(inline|contents|none)/.test(getComputedStyle(el).display);
    let el = null;
    for (const c of chain) { const pf = c.closest(DOCK_PREF); if (pf && ok(pf)) { el = pf; break; } }
    if (!el) el = chain.find(ok) || null;
    if (!el) return { kind: 'float', text: 'Плавающее окно здесь' };
    return { kind: 'dock', el, h: dockHeight(el) };
  };
  const move = (e) => {
    lastX = e.clientX; lastY = e.clientY;
    ghost.style.transform = 'translate(' + Math.round(e.clientX + 12) + 'px,' + Math.round(e.clientY + 12) + 'px)';
    drop = pick(e.clientX, e.clientY);
    if (drop.kind === 'dock') {
      const r = drop.el.getBoundingClientRect();
      const l = Math.max(r.left, 0), t = Math.max(r.top, 0);
      Object.assign(box.style, { display: 'block', left: l + 'px', top: t + 'px', width: Math.min(r.right, innerWidth) - l + 'px', height: Math.min(r.bottom, innerHeight) - t + 'px' });
      label.textContent = 'Вставить сюда (' + Math.round(r.width) + '×' + drop.h + ')';
    } else {
      box.style.display = 'none';
      if (drop.kind === 'button') Object.assign(box.style, { display: 'block', left: innerWidth - 24 + 'px', top: '0', width: '24px', height: innerHeight + 'px' });
      label.textContent = drop.text || '';
      if (drop.kind === 'float') { box.style.display = 'block'; Object.assign(box.style, { left: '0', top: '0', width: '100%', height: '28px' }); label.textContent = drop.text + ' (отпусти)'; }
    }
  };
  const finish = (commit) => {
    removeEventListener('pointermove', move, true);
    removeEventListener('pointerup', up, true);
    removeEventListener('keydown', key, true);
    removeEventListener('pointercancel', cancel, true);
    ghost.remove(); box.remove();
    document.documentElement.style.userSelect = prevSel;
    window.__elitraMoving = false;
    if (commit && drop) applyDrop(drop, lastX, lastY);
  };
  let lastX = e0.clientX, lastY = e0.clientY;
  const up = (e) => { lastX = e.clientX; lastY = e.clientY; e.preventDefault(); finish(true); };
  const cancel = () => finish(false);
  const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); } };
  addEventListener('pointermove', move, true);
  addEventListener('pointerup', up, true);
  addEventListener('pointercancel', cancel, true);
  addEventListener('keydown', key, true);
  move(e0);
}
function applyDrop(drop, x, y) {
  expanded = false;
  if (drop.kind === 'dock') {
    saveDock({ sel: selFor(drop.el), h: drop.h });
  } else if (drop.kind === 'button') {
    saveDock({ off: true });
    setOpen(false);
  } else {
    saveDock({ off: true });
    setOpen(true);
    const g = loadGeo(), w = g.width > 0 ? g.width : 420;
    g.right = clamp(Math.round(innerWidth - x - w / 2), 0, innerWidth - w); g.top = clamp(Math.round(y - 14), 0, innerHeight - 60);
    saveGeo(g);
    if (float) applyGeo(float.win, g);
  }
  unmountDash(); unmountFloat();
  ensure();
}
// the ⋮ panel's «Скрыть / Показать консоль»: the docked box is hidden with display:none, the floating window with its open flag
const isShown = () => (dash ? localStorage.getItem(HIDE_KEY) !== '1' : float ? isOpen() : true);
function setShown(v) {
  if (v && !dash && windowMode()) { popOut(); return; }  // ✳ / a card clicked: this site's mode is «окно», and the click is the gesture the window needs
  if (dash) { localStorage.setItem(HIDE_KEY, v ? '0' : '1'); dash.box.style.display = v ? '' : 'none'; return; }
  if (!float) return;
  float.show(v);
  if (!v && expanded) { expanded = false; setTimeout(() => { unmountFloat(); ensure(); }, 0); }
}
const resetDock = () => { localStorage.removeItem(DOCK_KEY); localStorage.removeItem(HIDE_KEY); expanded = false; setTimeout(() => { unmountDash(); unmountFloat(); ensure(); }, 0); };
function expand() {
  setOpen(true);
  expanded = !!dash;
  setTimeout(() => { if (expanded) unmountDash(); ensure(); if (float) float.show(true); }, 0);
}
function mkCtx(height, extra) {
  // alwaysConnected: the chat works in every tab; the tab's share / binding is the store's `shared` / `watcher`
  // termFetch: the terminal sessions' host (termhost, 127.0.0.1:8791) through panel.fetch, like the server (browser/term.js)
  return Object.assign({ api, onPoll, height, sized: true, state, startMove, resetDock, expand, isShown, setShown, prefs, alwaysConnected: true,
    termFetch: (url, opt) => panel.fetch(url, opt) }, extra);
}

// ---------------------------------------------------------------- out of the browser: Document Picture-in-Picture
// popOut() must run synchronously from a click (requestWindow needs a user gesture). The console is NOT moved between
// documents: the page copy is unmounted and a fresh one is mounted into the PiP body (its own React root, its own
// stylesheet objects: a constructable sheet cannot be adopted by two documents). On close the page copy comes back.
let pip = null;
function popOut() {
  if (pip) return;
  const dpip = window.documentPictureInPicture;
  if (!dpip || !dpip.requestWindow) { window.open('http://127.0.0.1:8790/', 'elitra', 'popup,width=420,height=700'); return; }
  const mine = pip = { w: null, stop: null };  // claim now: a double click must not open two windows
  // disallowReturnToOpener: no browser «back to tab» button; our own icon docks the console back, the window's close button closes it
  dpip.requestWindow({ width: 420, height: 700, disallowReturnToOpener: true }).then((w) => {
    if (pip !== mine) { try { w.close(); } catch (e) { /* ignore */ } return; }
    localStorage.setItem(MODE_KEY, 'window');  // this site now remembers «окно»
    pip.w = w;
    const d = w.document;
    d.title = 'Claude';
    const st = d.createElement('style');
    st.textContent = 'html,body{margin:0;height:100%;background:#0f1216;color:#d7dce2;overflow:hidden}body{display:flex}#elitra-console{flex:1;min-width:0;height:100%}';
    d.head.append(st);
    if (btnSheet) {  // site CSS the console applies: re-created in the PiP window
      try { const s2 = new w.CSSStyleSheet(); s2.replaceSync([...btnSheet.cssRules].map((r) => r.cssText).join('\n')); d.adoptedStyleSheets = [s2]; } catch (e) { /* ignore */ }
    }
    const con = d.createElement('div');
    con.id = 'elitra-console';
    con.style.cssText = 'display:flex;flex-direction:column;overflow:hidden;background:#0f1216;';
    d.body.append(con);
    unmountDash(); unmountFloat();
    pip.stop = ElitraUI.mount(con, mkCtx('calc(100vh - 120px)', { doc: d, poppedOut: true, popBack, onCollapse: closePip, expand: null, startMove: null, resetDock: null, isShown: null, setShown: (v) => { if (!v) closePip(); } }));
    w.addEventListener('pagehide', closePip);
  }).catch(() => { if (pip === mine) pip = null; });  // no click / refused: the console stays closed, never silently in the page
}
function teardownPip() {  // the window goes away, nothing else changes; false if there was no window
  const p = pip;
  if (!p || !p.w) return false;
  pip = null;
  try { p.w.removeEventListener('pagehide', closePip); } catch (e) { /* ignore */ }
  try { if (p.stop) p.stop(); } catch (e) { /* ignore */ }
  try { p.w.close(); } catch (e) { /* ignore */ }
  return true;
}
function closePip() {  // ✕ or the window's own close: the console is closed; the site's mode stays «окно», ✳ reopens the window
  if (!teardownPip()) return;
  setOpen(false);
  ensure();
}
function popBack() {  // «вернуть на страницу»: the mode of this site becomes «на странице»
  if (!teardownPip()) return;
  localStorage.setItem(MODE_KEY, 'page');
  setOpen(true);
  ensure();
}

// ---------------------------------------------------------------- floating button + window
function mountFloat() {
  // `all: initial` cuts the site's inherited styles; the console's own CSS is scoped under .ec
  const root = mk('div', 'all:initial;position:fixed;z-index:' + Z + ';top:0;left:0;width:0;height:0;');
  root.id = 'elitra-root';
  installSheet();
  // minimized console: an 80x80 button (✳ + «Claude» + status dot), draggable, its place is prefs `mini` {right, top}
  const btn = mk('button', 'all:initial;position:fixed;right:12px;top:120px;width:' + MINI + 'px;height:' + MINI + 'px;box-sizing:border-box;z-index:' + Z +
    ';display:none;flex-direction:column;align-items:center;justify-content:center;gap:6px;border-radius:16px;touch-action:none;user-select:none;' +
    'background:#1f2d3d;color:#fff;font:600 13px/1 arial,helvetica,sans-serif;cursor:grab;box-shadow:0 4px 16px rgba(0,0,0,.45);');
  btn.className = 'elitra-btn';
  btn.title = 'Открыть консоль Claude';
  btn.setAttribute('aria-label', 'Открыть консоль Claude');
  const dot = mk('span', 'position:absolute;right:8px;top:8px;width:9px;height:9px;border-radius:50%;background:#cc6600;border:1px solid rgba(255,255,255,.6);');
  btn.append(dot, mk('span', 'font-size:30px;line-height:30px;', '\u2733'), mk('span', '', 'Claude'));
  const win = mk('div', 'all:initial;position:fixed;right:12px;top:15vh;width:420px;z-index:' + Z +
    ';display:none;flex-direction:column;background:#0f1216;color:#d7dce2;border:0;outline:0;margin:0;padding:0;box-sizing:border-box;' +
    'border-radius:10px;box-shadow:0 6px 28px rgba(0,0,0,.45);overflow:hidden;');
  win.className = 'elitra-win';
  const con = mk('div', 'all:initial;display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden;background:#0f1216;');
  con.id = 'elitra-console';
  applyGeo(win, loadGeo());
  win.append(con);
  win.append(mkHandle('left:0;top:0;bottom:12px;width:8px;', 'ew-resize', 'l'),
    mkHandle('right:0;top:0;bottom:12px;width:8px;', 'ew-resize', 'r'),
    mkHandle('left:12px;right:12px;bottom:0;height:8px;', 'ns-resize', 'b'),
    mkHandle('left:0;bottom:0;width:12px;height:12px;', 'nesw-resize', 'lb'),
    mkHandle('right:0;bottom:0;width:12px;height:12px;', 'nwse-resize', 'rb'));
  root.append(btn, win);
  // Typing in the console must not trigger site hotkeys (YouTube: space/k/j/l/f): stop the keys at the window, after
  // React (its listener sits on the container inside) has seen them.
  for (const t of ['keydown', 'keypress', 'keyup']) win.addEventListener(t, (e) => e.stopPropagation());
  float = { root, win, btn, dot, stop: null, show: null };
  let minimized = getMin();
  const paintMini = () => {
    const g = loadMini(), mw = Math.min(MINI, innerWidth), mh = Math.min(MINI, innerHeight);
    btn.style.right = clamp(g.right != null ? g.right : 12, 0, innerWidth - mw) + 'px';
    btn.style.top = clamp(g.top != null ? g.top : 120, 0, innerHeight - mh) + 'px';
  };
  const showBtn = () => { const v = minimized && win.style.display === 'none'; btn.style.display = v ? 'flex' : 'none'; if (v) paintMini(); };
  const show = (open) => {
    if (open) { minimized = false; setMin(false); }  // opened (✳ / ⋮ / the button): no longer minimized
    if (open && windowMode()) { popOut(); return; }
    setOpen(open);
    win.style.display = open ? 'flex' : 'none';
    showBtn();
  };
  float.show = show;
  float.minimize = () => { minimized = true; setMin(true); show(false); };
  // drag the button (pointer events, 4px threshold so a drag is not a click); a click opens the console where it was
  const bg = { on: false, moved: false };
  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const r = btn.getBoundingClientRect();
    Object.assign(bg, { on: true, moved: false, x: e.clientX, y: e.clientY, right: innerWidth - r.right, top: r.top });
    try { btn.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
  });
  btn.addEventListener('pointermove', (e) => {
    if (!bg.on) return;
    const dx = e.clientX - bg.x, dy = e.clientY - bg.y;
    if (!bg.moved && Math.hypot(dx, dy) < 4) return;
    bg.moved = true;
    bg.pos = { right: Math.round(clamp(bg.right - dx, 0, innerWidth - MINI)), top: Math.round(clamp(bg.top + dy, 0, innerHeight - MINI)) };
    btn.style.right = bg.pos.right + 'px'; btn.style.top = bg.pos.top + 'px';
  });
  const bgUp = () => { if (bg.on && bg.moved && bg.pos) saveMini(bg.pos); bg.on = false; };
  btn.addEventListener('pointerup', bgUp);
  btn.addEventListener('pointercancel', bgUp);
  btn.onclick = (e) => { if (bg.moved) { bg.moved = false; e.preventDefault(); return; } show(true); };
  float.showBtn = showBtn;
  root.addEventListener('pointerdown', altDrag, true);
  show(isOpen());
  document.documentElement.appendChild(root);
  const stopUI = ElitraUI.mount(con, mkCtx(savedH() ? (savedH() - 120) + 'px' : 'calc(70vh - 120px)', {
    popOut: pipSupported() ? popOut : null,
    minimize: () => float && float.minimize && float.minimize(),
    setWindowHeight: (px) => {
      const g = loadGeo();
      if (px == null) delete g.height; else g.height = Math.round(clampH(px));
      saveGeo(g); applyGeo(win, g);
      return g.height == null ? null : g.height;
    },
    onCollapse: () => { show(false); if (expanded) { expanded = false; setTimeout(() => { unmountFloat(); ensure(); }, 0); } } }));
  // move by the header, resize by the left / bottom edges; geometry persists per host
  const gesture = { mode: null, moved: false };
  const down = (e) => {
    gesture.moved = false;
    if (e.button !== 0 || isFull()) return;
    const hd = e.target.closest && e.target.closest('.ec-grip');
    const mode = e.target.dataset && e.target.dataset.mode || (hd && !e.target.closest('button') ? 'move' : null);
    if (!mode) return;
    const r = win.getBoundingClientRect();
    Object.assign(gesture, { mode, moved: false, x: e.clientX, y: e.clientY, r, el: e.target });
    try { e.target.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
  };
  const move = (e) => {
    if (!gesture.mode) return;
    const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y, r = gesture.r, m = gesture.mode;
    if (!gesture.moved && Math.hypot(dx, dy) < 3) return;
    gesture.moved = true;
    const g = loadGeo(), right0 = Math.round(innerWidth - r.right), g2 = {};
    if (m === 'move') {
      g2.right = clamp(right0 - dx, 0, innerWidth - r.width); g2.top = clamp(r.top + dy, 0, innerHeight - 40);
      Object.assign(g, g2, { width: Math.round(r.width) }); g.height = g.height || Math.round(r.height);
    } else {
      g.top = Math.round(r.top);
      let w = r.width;
      if (m.includes('l')) w = clamp(r.width - dx, MIN_W, innerWidth - right0);
      if (m.includes('r')) w = clamp(r.width + dx, MIN_W, innerWidth - r.left);
      g.width = Math.round(w);
      g.right = m.includes('r') ? Math.round(innerWidth - r.left - g.width) : right0;
      g.height = Math.round(m.includes('b') ? clamp(r.height + dy, MIN_H, innerHeight - r.top) : r.height);
    }
    gesture.geo = g;
    applyGeo(win, g);
    win.style.height = g.height + 'px';
  };
  const up = () => {
    if (gesture.mode && gesture.moved && gesture.geo) saveGeo(gesture.geo);
    gesture.mode = null;
  };
  win.addEventListener('dblclick', (e) => {  // double click on the top strip: the window goes back to its default place
    const hd = e.target.closest && e.target.closest('.ec-grip');
    if (hd && !e.target.closest('button')) { saveGeo({}); applyGeo(win, {}); }
  });
  win.addEventListener('pointerdown', down);
  win.addEventListener('pointermove', move);
  win.addEventListener('pointerup', up);
  win.addEventListener('pointercancel', up);
  // a drag that started on the header must not toggle «collapse» (the header handles click)
  win.addEventListener('click', (e) => { if (gesture.moved) { gesture.moved = false; e.stopPropagation(); e.preventDefault(); } }, true);

  on(window, 'resize', () => { applyGeo(win, loadGeo()); paintMini(); });
  // another tab moved / resized / opened / closed the console: this one follows (not in the middle of its own drag)
  float.sync = () => {
    if (gesture.mode) return;
    applyGeo(win, loadGeo());
    const open = isOpen();
    if ((win.style.display !== 'none') !== open) { win.style.display = open ? 'flex' : 'none'; }
    minimized = getMin() && !open;
    showBtn();
  };
  float.stop = stopUI;
  paintDot();
}
function unmountFloat() {
  if (!float) return;
  float.stop();
  float.root.remove();
  float = null;
}

// ---------------------------------------------------------------- keep it attached
function ensure() {
  if (window.__elitraMoving || pip) return;
  const t = expanded ? null : dockTarget();
  if (t === 'wait') {  // the saved container is not on the page yet: neither dock nor float, retry on the next tick
    unmountDash(); unmountFloat();
  } else if (t) {
    unmountFloat();
    if (dash && (!dash.box.isConnected || dash.host !== t.el)) unmountDash();  // page re-rendered / another container
    if (!dash) mountDash(t.el, t.h, t.w);
    else if (dash.box.parentElement === t.el && dash.box !== t.el.firstElementChild) t.el.prepend(dash.box);
  } else {
    unmountDash();
    if (!float) mountFloat();
    else if (!float.root.isConnected) document.documentElement.appendChild(float.root);  // the site dropped it: keep the React state
  }
  if (float) float.root.style.display = document.fullscreenElement ? 'none' : '';
}
ensure();
watcher = setInterval(ensure, 1500);
const prefsObs = new MutationObserver(() => { if (float && float.sync) float.sync(); });
prefsObs.observe(document.documentElement, { attributes: true, attributeFilter: [PREFS_ATTR] });
listeners.push(() => prefsObs.disconnect());
for (const t of ['yt-navigate-finish', 'turbo:render', 'turbo:load', 'popstate']) on(document, t, () => { navAt = Date.now(); ensure(); });
on(document, 'fullscreenchange', ensure);
let stopped = false;
const stopAll = () => {
  if (stopped) return;
  stopped = true;
  if (window.__elitraConsoleStop === stopAll) window.__elitraConsoleStop = null;
  clearInterval(watcher); clearTimeout(reloadTimer);
  teardownPip();
  if (btnSheet) { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== btnSheet); btnSheet = null; }
  listeners.forEach((off) => off());
  unmountDash();
  unmountFloat();
};
window.__elitraConsoleStop = stopAll;
return stopAll;
