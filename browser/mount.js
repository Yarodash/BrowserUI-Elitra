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
const MINI = 80, MINI_MIN = 48, MINI_MAX = 240;  // default / min / max side of the minimized button (free width and height)
const getMin = () => (prefs.on() ? prefs.get('min') === true : localStorage.getItem(MIN_KEY) === '1');
const setMin = (v) => {
  if (prefs.on()) { if ((prefs.get('min') === true) !== !!v) prefs.set({ min: v ? true : null }); } else if (v) localStorage.setItem(MIN_KEY, '1'); else localStorage.removeItem(MIN_KEY);
};
// autohide: a primary click on the page outside the console collapses it into the button (prefs `autohide` = true / null; the listener is below)
const AUTOHIDE_KEY = 'elitra-autohide:' + location.host;
const getAutohideOld = () => (prefs.on() ? prefs.get('autohide') === true : localStorage.getItem(AUTOHIDE_KEY) === '1');
// a click outside the console closes it (asked), unless it is pinned: the 📌 button of the console's header (prefs `pinned` = true / null)
const PIN_KEY = 'elitra-pin:' + location.host;
const getPinned = () => (prefs.on() ? prefs.get('pinned') === true : localStorage.getItem(PIN_KEY) === '1');
const getAutohide = () => !getPinned();
const setAutohide = (v) => {
  const p = !v;
  if (prefs.on()) { if (getPinned() !== p) prefs.set({ pinned: p ? true : null }); } else if (p) localStorage.setItem(PIN_KEY, '1'); else localStorage.removeItem(PIN_KEY);
};
// quake mode: the floating console is a full-width drop-down from the top edge (Quake 3), ` (ё) slides it down / up; the controls sit in a
// column on its right (ui/App.jsx .ec-quake). prefs `quake` = true / null; its height is `qh` (px) in the saved geometry
const QUAKE_KEY = 'elitra-quake:' + location.host;
const getQuake = () => (prefs.on() ? prefs.get('quake') === true : localStorage.getItem(QUAKE_KEY) === '1');
const setQuake = (v) => {
  if (prefs.on()) { if ((prefs.get('quake') === true) !== !!v) prefs.set({ quake: v ? true : null }); } else if (v) localStorage.setItem(QUAKE_KEY, '1'); else localStorage.removeItem(QUAKE_KEY);
};
const QUAKE_MIN = 120;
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
// a theme that is a picture (ui/Relight.jsx, --fx-design) asks for a fixed aspect: `--fx-aspect: w/h` on its .ec root; 0 = free (every other theme)
function fxAspect(win) {
  try {
    const e = win.querySelector('.ec');
    const a = e ? parseFloat(getComputedStyle(e).getPropertyValue('--fx-aspect')) : 0;
    return a > 0.2 && a < 5 ? a : 0;
  } catch (e) { return 0; }
}
// keeps width / height = aspect: the width drives (a resize by a side or corner, the saved width), the height when only the bottom edge moves
function lockAspect(g, a, byHeight) {
  if (!a) return g;
  const hMax = innerHeight - 40;
  let w = g.width > 0 ? g.width : 760, h = g.height > 0 ? g.height : 0;
  if (byHeight && h) w = h * a;
  w = clamp(w, MIN_W, innerWidth - 8);
  h = w / a;
  if (h > hMax) { h = hMax; w = h * a; }
  return Object.assign({}, g, { width: Math.round(w), height: Math.round(h) });
}
function applyGeo(win, g) {
  if (getQuake()) {  // the drop-down: the whole width, from the top edge, its own height
    const h = clamp(g.qh > 0 ? g.qh : Math.round(innerHeight * 0.5), QUAKE_MIN, innerHeight - 20);
    win.classList.add('elitra-quake');
    Object.assign(win.style, { left: '0px', right: '0px', top: '0px', width: innerWidth + 'px', height: h + 'px' });
    return;
  }
  if (win.classList.contains('elitra-quake')) { win.classList.remove('elitra-quake'); win.style.left = ''; }
  g = lockAspect(g, fxAspect(win));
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
      '#elitra-root .elitra-win > #elitra-console .ec-grip{border-top-left-radius:0!important;border-top-right-radius:0!important}' +
      '#elitra-root{max-width:100%}' +
      '#elitra-root .elitra-win.elitra-quake{border-radius:0 0 10px 10px!important;border-top:0!important;box-shadow:0 10px 30px rgba(0,0,0,.55)!important}' +
      '#elitra-root .elitra-win.elitra-quake>.elitra-h:not([data-mode=b]){display:none!important}' +
      '#elitra-root .elitra-win.elitra-quake>.elitra-h[data-mode=b]{left:0!important;right:0!important}');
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

// the right-click radial menu / prompt window / drawing window (ui/App.jsx: .ecr, .ecm, [data-ec-draw]) is open: a reload would lose
// the region, the strokes and the half-written text, so the new build waits until it is closed
const uiBusyNow = () => {
  const docs = [document]; if (float && float.win && float.win.ownerDocument !== document) docs.push(float.win.ownerDocument);
  return docs.some((d) => !!d.querySelector('.ecr, .ecm, [data-ec-draw]'));
};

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
    if (typingNow() || uiBusyNow()) { reloadTimer = setTimeout(tryReload, 1000); return; }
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
    autohide: { get: getAutohide, set: setAutohide },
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
  const miniIco = mk('span', 'font-size:30px;line-height:30px;', '\u2733'), miniTxt = mk('span', '', 'Claude');
  // resize grip at the bottom-left corner (the button is anchored by its right / top, so left+down grows it)
  const miniGrip = mk('span', 'position:absolute;left:0;bottom:0;width:16px;height:16px;cursor:nesw-resize;touch-action:none;border-bottom-left-radius:16px;' +
    'background:linear-gradient(45deg,transparent 0,transparent 40%,rgba(255,255,255,.55) 40%,rgba(255,255,255,.55) 50%,transparent 50%,transparent 62%,rgba(255,255,255,.55) 62%,rgba(255,255,255,.55) 72%,transparent 72%);');
  miniGrip.title = 'Потяни, чтобы изменить размер';
  btn.append(dot, miniIco, miniTxt, miniGrip);
  const win = mk('div', 'all:initial;position:fixed;right:12px;top:15vh;width:420px;z-index:' + Z +
    ';display:none;flex-direction:column;background:#0f1216;color:#d7dce2;border:0;outline:0;margin:0;padding:0;box-sizing:border-box;' +
    'border:1px solid #2b3441;border-radius:10px;box-shadow:0 6px 28px rgba(0,0,0,.45);overflow:hidden;');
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
  const miniSize = (g) => ({ w: Math.round(clamp(+g.w || MINI, MINI_MIN, MINI_MAX)), h: Math.round(clamp(+g.h || MINI, MINI_MIN, MINI_MAX)) });
  const sizeMini = (w, h) => {  // the ✳ and the text scale with the smaller side
    const m = Math.min(w, h);
    btn.style.width = w + 'px'; btn.style.height = h + 'px';
    miniIco.style.fontSize = Math.round(m * 0.375) + 'px'; miniIco.style.lineHeight = Math.round(m * 0.375) + 'px';
    miniTxt.style.fontSize = Math.max(8, Math.round(m * 0.16)) + 'px';
    btn.style.gap = Math.round(m * 0.075) + 'px';
    miniTxt.style.display = h < 56 ? 'none' : '';
  };
  const paintMini = () => {
    const g = loadMini(), sz = miniSize(g), mw = Math.min(sz.w, innerWidth), mh = Math.min(sz.h, innerHeight);
    sizeMini(sz.w, sz.h);
    btn.style.right = clamp(g.right != null ? g.right : 12, 0, innerWidth - mw) + 'px';
    btn.style.top = clamp(g.top != null ? g.top : 120, 0, innerHeight - mh) + 'px';
  };
  const showBtn = () => { const v = false; /* no collapse-to-button (asked) */ btn.style.display = v ? 'flex' : 'none'; if (v) paintMini(); };
  // quake mode: the window slides down from the top edge / back up (Web Animations; none with reduced motion)
  let sliding = null;
  const slide = (open) => {
    if (sliding) { sliding.cancel(); sliding = null; }
    if (!getQuake() || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
    sliding = win.animate(open ? [{ transform: 'translateY(-100%)' }, { transform: 'none' }] : [{ transform: 'none' }, { transform: 'translateY(-100%)' }],
      { duration: open ? 260 : 200, easing: 'linear' });
    return sliding;
  };
  const show = (open) => {
    if (open) { minimized = false; setMin(false); }  // opened (✳ / ⋮ / the button): no longer minimized
    if (open && windowMode()) { popOut(); return; }
    const wasOpen = win.style.display !== 'none';
    setOpen(open);
    if (open) {
      win.style.display = 'flex';
      if (!wasOpen) slide(true);
    } else if (wasOpen && getQuake()) {
      const a = slide(false);
      if (a) a.onfinish = () => { sliding = null; if (!isOpen()) win.style.display = 'none'; };
      else win.style.display = 'none';
    } else win.style.display = 'none';
    showBtn();
    if (document.fullscreenElement) fsLayer();  // opened / minimized during fullscreen: up into the top layer / hidden
  };
  float.show = show;
  float.minimize = () => { minimized = true; setMin(true); show(false); };
  // drag the button (pointer events, 4px threshold so a drag is not a click); a click opens the console where it was
  const bg = { on: false, moved: false };
  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const r = btn.getBoundingClientRect();
    Object.assign(bg, { on: true, moved: false, rs: e.target === miniGrip, w: r.width, h: r.height, x: e.clientX, y: e.clientY, right: innerWidth - r.right, top: r.top });
    try { btn.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
  });
  btn.addEventListener('pointermove', (e) => {
    if (!bg.on) return;
    const dx = e.clientX - bg.x, dy = e.clientY - bg.y;
    if (!bg.moved && Math.hypot(dx, dy) < 4) return;
    bg.moved = true;
    if (bg.rs) {  // grip: resize (right / top stay), min 48, max 240, free width and height
      const w = Math.round(clamp(bg.w - dx, MINI_MIN, Math.min(MINI_MAX, innerWidth - bg.right))), h = Math.round(clamp(bg.h + dy, MINI_MIN, Math.min(MINI_MAX, innerHeight - bg.top)));
      bg.pos = { right: Math.round(bg.right), top: Math.round(bg.top), w, h };
      sizeMini(w, h);
      return;
    }
    const cur = miniSize(loadMini());
    bg.pos = { right: Math.round(clamp(bg.right - dx, 0, innerWidth - cur.w)), top: Math.round(clamp(bg.top + dy, 0, innerHeight - cur.h)), w: cur.w, h: cur.h };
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
    refit: () => applyGeo(win, loadGeo()),  // a theme with a fixed aspect was switched on / off (ui/Relight.jsx)
    quake: { get: getQuake, set: (v) => { setQuake(v); applyGeo(win, loadGeo()); if (v && win.style.display !== 'none') slide(true); } },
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
    if (!mode || (getQuake() && mode !== 'b')) return;   // the drop-down does not move; its bottom edge sets the height
    const r = win.getBoundingClientRect();
    Object.assign(gesture, { mode, moved: false, x: e.clientX, y: e.clientY, r, el: e.target });
    try { e.target.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
  };
  const move = (e) => {
    if (!gesture.mode) return;
    const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y, r = gesture.r, m = gesture.mode;
    if (!gesture.moved && Math.hypot(dx, dy) < 3) return;
    gesture.moved = true;
    if (getQuake()) {
      const q = loadGeo();
      q.qh = Math.round(clamp(r.height + dy, QUAKE_MIN, innerHeight - 20));
      gesture.geo = q;
      applyGeo(win, q);
      return;
    }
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
    const asp = fxAspect(win);
    if (asp && m !== 'move') {
      const l = lockAspect(g, asp, !/[lr]/.test(m));
      g.width = l.width; g.height = l.height;
      if (m.includes('r')) g.right = Math.round(innerWidth - r.left - g.width);
    }
    gesture.geo = g;
    applyGeo(win, g);
    win.style.height = g.height + 'px';
  };
  const up = () => {
    if (gesture.mode && gesture.moved && gesture.geo) saveGeo(gesture.geo);
    gesture.mode = null;
  };
  float.busy = () => !!gesture.mode || bg.on;  // a drag / resize of the console or of the button is in progress
  float.isOpen = () => win.style.display !== 'none';
  win.addEventListener('dblclick', (e) => {  // double click on the top strip: the window goes back to its default place
    const hd = e.target.closest && e.target.closest('.ec-grip');
    if (hd && !e.target.closest('button') && !getQuake()) { saveGeo({}); applyGeo(win, {}); }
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
    if ((win.style.display !== 'none') !== open && !sliding) { win.style.display = open ? 'flex' : 'none'; }
    minimized = getMin() && !open;
    showBtn();
  };
  float.stop = stopUI;
  paintDot();
}
function unmountFloat() {
  if (!float) return;
  lowerTop(); unhostIn();  // never leave the full-window fullscreen dialog behind (it would block the page)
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
  fsLayer();
}
// Fullscreen (a video, a player iframe, …) lives in the browser's top layer, above any z-index, and Chrome makes the rest of
// the page INERT (seen, not clickable: whatwg/fullscreen#197). So the OPEN console (asked 2026-12-11: «консоль открытая всегда
// поверх всего, выше фулскрин видео даже … должна быть кликабельна») moves into a transparent full-window <dialog> opened with
// showModal() AFTER the fullscreen: the topmost modal of the top layer is the one that stays interactive. Its page-level popups
// (.ec-pagehost: menus, toasts, viewer) move in with it. While it is up the film is inert: a click anywhere outside the console
// (= on the dialog itself) minimizes the console, the dialog goes away and the player takes clicks again. Minimized: hidden in
// fullscreen as before (no ✳ over the film). Outside fullscreen nothing changes (z-index, under <html>).
const CAN_TOP = typeof HTMLDialogElement !== 'undefined' && 'showModal' in HTMLDialogElement.prototype;
let fsDlg = null;  // {dlg, fs: the fullscreen element it was opened over}
const phOf = () => document.documentElement.querySelector(':scope > .ec-pagehost');
function raiseTop(fs) {
  lowerTop();
  const dlg = document.createElement('dialog');
  dlg.id = 'elitra-fsdlg';
  dlg.style.cssText = 'all:initial;display:block;position:fixed;left:0;top:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;' +
    'border:0;background:transparent;overflow:visible;pointer-events:auto;';
  const st = document.createElement('style');
  st.textContent = '#elitra-fsdlg::backdrop{background:transparent!important}';
  dlg.append(st, float.root);
  const ph = phOf();
  if (ph) dlg.append(ph);
  dlg.addEventListener('cancel', (e) => e.preventDefault());  // Esc: the browser leaves fullscreen itself (then this goes away)
  dlg.addEventListener('pointerdown', (e) => { if (e.target === dlg && float && float.minimize) float.minimize(); });
  document.documentElement.appendChild(dlg);
  try { dlg.showModal(); } catch (e) { /* refused: the console stays visible but the film keeps the clicks */ }
  fsDlg = { dlg, fs };
}
function lowerTop() {
  if (!fsDlg) return;
  const { dlg } = fsDlg;
  fsDlg = null;
  const ph = dlg.querySelector(':scope > .ec-pagehost');
  if (float && float.root.parentNode === dlg) document.documentElement.appendChild(float.root);
  if (ph) document.documentElement.appendChild(ph);
  try { dlg.close(); } catch (e) { /* ignore */ }
  dlg.remove();
}
// A fullscreen element that can hold children (a page scene like the YouTube «магия» cinema, YouTube's own player box, …):
// the console and its page-level popups (.ec-pagehost: the right-click radial menu, region / drawing overlays, prompt) simply
// move INTO it, so they are part of the fullscreen subtree and stay interactive without making the page inert (asked 2026-12-12:
// «пкм в кинотеатре работает как на обычном сайте: меню, выделить регион, нарисовать, вписать промпт»). They go back under
// <html> when fullscreen ends. Replaced elements (video, iframe, …) can't hold children: the <dialog> way above.
const FS_REPLACED = /^(VIDEO|IFRAME|IMG|CANVAS|EMBED|OBJECT|AUDIO|INPUT|TEXTAREA|SELECT|svg)$/i;
let fsIn = null;  // the fullscreen element the console was moved into
function unhostIn() {
  if (!fsIn) return;
  const fs = fsIn;
  fsIn = null;
  if (float && float.root.parentNode === fs) document.documentElement.appendChild(float.root);
  const ph = fs.querySelector(':scope > .ec-pagehost');
  if (ph) document.documentElement.appendChild(ph);
}
// moving the console's root (into / out of a fullscreen element or the dialog) resets its scroll boxes to the top without any
// resize: tell the feed (ui/App.jsx Feed listens) so a stuck-to-bottom / «автоскролл» feed goes back to the bottom
let rootParent = null;  // where the console root was the last time (a page scene removed with the console inside → re-appended by ensure)
function fsLayer() {
  fsLayer0();
  const now = float && float.root.parentNode;
  const was = rootParent;
  rootParent = now;
  if (float && now !== was) {
    const fire = () => document.dispatchEvent(new CustomEvent('elitra-console-moved'));
    fire(); requestAnimationFrame(fire);
  }
}
function fsLayer0() {
  if (!float) { lowerTop(); unhostIn(); return; }
  const fs = document.fullscreenElement;
  if (fs && !pip && fs !== document.documentElement && !FS_REPLACED.test(fs.tagName)) {
    lowerTop();
    if (fsIn !== fs || float.root.parentNode !== fs) { unhostIn(); fs.appendChild(float.root); fsIn = fs; }
    const ph = phOf(); if (ph) fs.appendChild(ph);  // made (or re-attached under <html>) after the move
    float.root.style.display = float.isOpen && float.isOpen() ? '' : 'none';
    return;
  }
  unhostIn();
  const open = !!fs && CAN_TOP && !pip && !!float.isOpen && float.isOpen();
  float.root.style.display = fs && !open ? 'none' : '';
  if (open) {
    if (!fsDlg || fsDlg.fs !== fs || !fsDlg.dlg.open || float.root.parentNode !== fsDlg.dlg) raiseTop(fs);
    else { const ph = phOf(); if (ph) fsDlg.dlg.append(ph); }  // a popup host made after the raise
  } else lowerTop();
}
ensure();
watcher = setInterval(ensure, 1500);
const prefsObs = new MutationObserver(() => { if (float && float.sync) float.sync(); });
prefsObs.observe(document.documentElement, { attributes: true, attributeFilter: [PREFS_ATTR] });
listeners.push(() => prefsObs.disconnect());
// click outside the floating console with autohide on: it collapses into the button. Inside = the console root (window, resize handles,
// the minimized button) or the console's page-level popups / menus / toasts / viewer (all under .ec-pagehost). Only the primary button.
on(document, 'pointerdown', (e) => {
  if (!float || !e.isPrimary || e.button !== 0 || pip || !float.isOpen || !float.isOpen() || float.busy() || isFull() || !getAutohide()) return;
  const path = e.composedPath ? e.composedPath() : [];
  if (path.some((n) => n === float.root || (n.classList && n.classList.contains('ec-pagehost')))) return;
  float.minimize();
}, true);
// hotkey ` (physical Backquote: ё on ru, ' on uk): show / hide the floating console; never while typing
const deepActive = () => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a; };
const NOT_TEXT = new Set(['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'color', 'file', 'image']);
const isTyping = (el) => {
  if (!el || el.nodeType !== 1) return false;
  const t = el.tagName;
  if (t === 'TEXTAREA' || t === 'SELECT' || el.isContentEditable) return true;
  if (t === 'INPUT') return !NOT_TEXT.has((el.type || 'text').toLowerCase());
  return !!(el.closest && el.closest('.ec-term, .xterm'));
};
on(document, 'keydown', (e) => {
  if (e.code !== 'Backquote' || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.repeat || e.isComposing || e.defaultPrevented) return;
  if (!float || pip || !float.isOpen) return;
  const tgt = e.composedPath ? e.composedPath()[0] : e.target;
  if (isTyping(tgt) || isTyping(deepActive())) return;
  e.preventDefault();
  if (float.isOpen()) float.minimize(); else float.show(true);
}, true);
// quake mode: Esc slides the open console back up (not while typing in its terminal / a field: there Esc is Claude's «interrupt»)
on(document, 'keydown', (e) => {
  if (e.key !== 'Escape' || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.repeat || e.isComposing || e.defaultPrevented) return;
  if (!float || pip || !float.isOpen || !float.isOpen() || !getQuake()) return;
  const tgt = e.composedPath ? e.composedPath()[0] : e.target;
  if (isTyping(tgt) || isTyping(deepActive())) return;
  if (document.querySelector('.ec-dotsmenu:not([hidden]), .ec-themefly')) return;   // a menu is open: Esc closes the menu first
  e.preventDefault();
  float.minimize();
}, true);
// right Ctrl pressed and released ALONE: show / hide the console too (works while typing: alone it types nothing).
// A key pressed in between (Ctrl+C, ...) or a mouse button cancels it, so the usual shortcuts keep working.
// (right Alt alone is the pen-drawing overlay: ui/App.jsx)
// Always, whatever has the focus (asked 2026-12-11): listened on window in the capture phase (before any site handler can stop
// it), also inside same-origin iframes (hooked below: players without the userscript, e.g. kinogo's datavex) and, through the
// userscript (3.36+: kind 'console-key' to the top page -> the elitra-console-toggle event), inside cross-origin iframes.
let soloKey = '', toggledAt = 0;
const toggleConsole = () => {
  const now = Date.now();
  if (now - toggledAt < 250) return;  // one press seen twice (a same-origin frame hooked here AND running the userscript)
  toggledAt = now;
  if (!float || pip || !float.isOpen) return;
  if (float.isOpen()) { float.minimize(); return; }
  float.show(true);
  // opened: the message field gets the focus at once, caret at the end (asked 2026-12-11); a terminal tab: its xterm input
  setTimeout(() => {
    if (!float || !float.isOpen()) return;
    const ta = float.win.querySelector('textarea.ec-input') || float.win.querySelector('.xterm-helper-textarea');
    if (!ta) return;
    try { ta.focus({ preventScroll: true }); if (ta.classList.contains('ec-input')) { const n = ta.value.length; ta.setSelectionRange(n, n); } } catch (e) { /* ignore */ }
  }, 60);
};
const keyHooks = (w) => {
  on(w, 'keydown', (e) => {
    if (e.code === 'ControlRight' && !e.repeat) { soloKey = e.shiftKey || e.metaKey || e.altKey ? '' : e.code; return; }
    if (!e.repeat) soloKey = '';
  }, true);
  on(w, 'pointerdown', () => { soloKey = ''; }, true);
  on(w, 'keyup', (e) => {
    if (e.code !== soloKey) { soloKey = ''; return; }
    soloKey = '';
    toggleConsole();
  }, true);
};
keyHooks(window);
on(window, 'blur', () => { soloKey = ''; });
const hookedDocs = new WeakSet();
const hookFrames = (doc, depth) => {  // same-origin iframes (any depth up to 3): the key listeners above; cross-origin: skipped
  if (depth > 3) return;
  for (const f of doc.querySelectorAll('iframe, frame')) {
    let w, d;
    try { w = f.contentWindow; d = w && w.document; if (!d || !d.documentElement) continue; } catch (e) { continue; }
    if (!hookedDocs.has(d)) { hookedDocs.add(d); keyHooks(w); }
    hookFrames(d, depth + 1);
  }
};
const hookTimer = setInterval(() => { try { hookFrames(document, 0); } catch (e) { /* ignore */ } }, 1500);
listeners.push(() => clearInterval(hookTimer));
// the right-click radial menu's «Консоль» petal (ui/App.jsx Radial) and right Ctrl inside a cross-origin frame (the userscript):
// show / hide the console like right Ctrl
on(document, 'elitra-console-toggle', toggleConsole);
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
