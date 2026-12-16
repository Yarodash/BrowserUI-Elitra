import { ELITRA_ID, IS_TOP, S, clip, onStop, stopped } from './core.js';
import { bg, kvGet, kvSet } from './rpc.js';
import { openConsole, publishConsole } from './console.js';
import { CORNER_CSS, corner, paintCorner } from './corner.js';
import { glowOn } from './cursor.js';
import { PS, doAction, isActive, modeOf, myScripts, scriptValues, setMode, setSetting, syncCss, widgetsOf } from './scripts.js';
import { closeMenu, fetchMenuData, flash, menuOpen, openMenu, toggleShare } from './share.js';

// What the extension itself shows at the bottom right (top page only): the corner buttons and, above them, notes.
let host = null, sHost = null, box = null, shadow = null;
onStop(() => { for (const h of [host, sHost]) if (h) h.remove(); host = sHost = null; });
const COLORS = { off: '#57606a', online: '#1a7f37', busy: '#9a6700', offline: '#cf222e', connecting: '#57606a' };
const TEXTS = { online: 'Elitra: вкладка подключена', busy: 'Elitra: выполняю', offline: 'Elitra: сервер выключен', connecting: 'Elitra: подключаюсь…' };
export function setStatus(state, extra) {
  S.status = state; S.extra = extra || '';
  render();
}
export function el(tag, css, text) { const e = document.createElement(tag); e.style.cssText = css; if (text) e.textContent = text; return e; }
const STATUS_COLORS = { running: '#2da44e', ok: '#2da44e', on: '#2da44e', up: '#2da44e', starting: '#d4a72c', busy: '#d4a72c',
  stopped: '#8c959f', off: '#8c959f', idle: '#8c959f', failed: '#cf222e', error: '#cf222e', down: '#cf222e' };
const fill = (text, vals) => String(text).replace(/\{(\w+)\}/g, (_, k) => (vals[k] === undefined ? '' : (typeof vals[k] === 'number' ? Math.round(vals[k] * 100) / 100 : vals[k])));
// themed: the group sits in a page's own panel (data-cb-scripts-dock): it takes the panel's text colour and draws
// its borders with currentColor, on a transparent background; else it is white on the badge's dark buttons.
let themed = false;
const LINE = () => (themed ? 'currentColor' : 'rgba(255,255,255,.5)');
const clickOn = (e, fn) => e.addEventListener('click', (ev) => { ev.stopPropagation(); if (ev.isTrusted) fn(); });
const shownNow = (w, running) => !((w.when === 'running' && !running) || (w.when === 'stopped' && running));
function widgetEl(s, w, vals, running, css) {  // one widget of a page script (the badge look; inline styles), null = unknown type
  let e = null;
  const click = clickOn;
  const label = w.label === undefined ? '' : fill(w.label, vals);
  switch (w.type) {
    case 'mode': {  // segmented: name | выкл | вкл | авто
      const mode = modeOf(s);
      e = el('span', 'display:inline-flex;align-items:center;border:1px solid ' + LINE() + ';border-radius:5px;overflow:hidden;');
      e.appendChild(el('span', 'padding:1px 7px;white-space:nowrap;' + (themed ? '' : 'background:rgba(0,0,0,.25);'), clip(label || s.name, 22)));
      for (const [m, text, tip, on] of [
        ['off', 'выкл', 'Остановить и не запускать при загрузке', '#57606a'],
        ['on', 'вкл', 'Запустить только на этой странице', '#0969da'],
        ['auto', 'авто', 'Запускать при каждой загрузке: ' + (s.match || []).join(', '), '#1a7f37'],
      ]) {
        const b = el('button', 'font:inherit;border:0;border-left:1px solid ' + LINE() + ';padding:1px 7px;cursor:pointer;' +
          (mode === m ? 'color:#fff;background:' + on + ';font-weight:600;' : (themed ? 'color:inherit;background:transparent;' : 'color:#fff;background:rgba(0,0,0,.15);opacity:.8;')), text);
        b.title = tip;
        click(b, () => { if (modeOf(s) !== m) setMode(s, m); });
        e.appendChild(b);
      }
      break;
    }
    case 'run':
      e = el('button', css, (running ? '■ ' : '▶ ') + clip(label || s.name, 22));
      e.title = running ? `Остановить «${s.name}»` : `Запустить «${s.name}» на этой странице`;
      click(e, () => doAction(s, 'toggle'));
      break;
    case 'auto':
      e = el('button', css + (s.auto ? 'background:#1a7f37;color:#fff;' : ''), (label || 'авто') + (s.auto ? ' ✓' : ''));
      e.title = (s.auto ? 'Запускается сам при каждой загрузке: ' : 'Запускать сам при каждой загрузке: ') + (s.match || []).join(', ') + '. Клик: ' + (s.auto ? 'выключить' : 'включить');
      click(e, () => doAction(s, 'auto'));
      break;
    case 'button':
      e = el('button', css, label || w.do);
      click(e, () => doAction(s, w.do));
      break;
    case 'toggle': {
      const on = !!vals[w.value];
      e = el('button', css + (on ? 'background:#1a7f37;color:#fff;' : ''), (label || w.value) + (on ? ' ✓' : ''));
      click(e, () => setSetting(s, w.value, !on));
      break;
    }
    case 'slider': {
      e = el('label', 'display:inline-flex;align-items:center;gap:4px;cursor:pointer;');
      const out = el('span', 'min-width:2.2em;text-align:right;font-variant-numeric:tabular-nums;');
      const r = document.createElement('input');
      r.type = 'range';
      r.min = w.min ?? 0; r.max = w.max ?? 100; r.step = w.step ?? 1;
      r.value = vals[w.value] ?? w.min ?? 0;
      r.style.cssText = `width:${w.width || 80}px;margin:0;accent-color:${themed ? 'currentColor' : '#fff'};cursor:pointer;`;
      const show = () => { out.textContent = r.value + (w.unit || ''); };
      show();
      r.addEventListener('pointerdown', () => { S.holdRender = true; });
      const release = () => { if (S.holdRender) { S.holdRender = false; if (S.renderPending) { S.renderPending = false; render(); } } };
      r.addEventListener('pointerup', release);
      r.addEventListener('change', release);
      r.addEventListener('input', (ev) => { if (!ev.isTrusted) return; show(); setSetting(s, w.value, Number(r.value), true); });
      if (label) e.appendChild(el('span', '', label));
      e.append(r, out);
      break;
    }
    case 'select': {
      e = el('label', 'display:inline-flex;align-items:center;gap:4px;');
      const sel = el('select', 'font:inherit;border-radius:5px;padding:0 3px;border:1px solid ' + LINE() + ';' + (themed ? 'color:inherit;background:transparent;' : 'color:#fff;background:rgba(0,0,0,.35);'));
      for (const o of w.options) {
        const opt = document.createElement('option');
        const v = typeof o === 'object' ? o.value : o;
        opt.value = JSON.stringify(v); opt.textContent = typeof o === 'object' ? (o.label ?? String(v)) : String(v);
        opt.style.cssText = 'color:#000;';
        if (JSON.stringify(vals[w.value]) === opt.value) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.addEventListener('change', (ev) => { if (ev.isTrusted) setSetting(s, w.value, JSON.parse(sel.value)); });
      if (label) e.appendChild(el('span', '', label));
      e.appendChild(sel);
      break;
    }
    case 'text':
      e = el('span', 'white-space:nowrap;', clip(fill(w.text, vals), 80));
      break;
    case 'status': {
      const st = String(vals[w.value] ?? '');
      e = el('span', 'display:inline-flex;align-items:center;gap:4px;white-space:nowrap;');
      e.append(el('span', `width:8px;height:8px;border-radius:50%;background:${STATUS_COLORS[st.toLowerCase()] || '#8c959f'};box-shadow:0 0 0 1px ${themed ? 'currentColor' : 'rgba(255,255,255,.6)'};`));
      if (label || st) e.append(el('span', '', label || st));
      if (!w.tooltip) e.title = st;
      break;
    }
    case 'slot':
      e = document.createElement('slot');
      e.name = 'cb-' + s.id + '-' + w.name;
      break;
    case 'separator':
      e = el('span', 'width:1px;align-self:stretch;background:' + LINE() + ';margin:1px 2px;');
      break;
    default:
      return null;
  }
  if (e && w.tooltip) e.title = fill(w.tooltip, vals);
  return e;
}
// a script's own state next to its widgets: a spinner while its setup runs, a red dot (the error as tooltip) after a failure
function stateMark(s) {
  const st = PS.state[s.id];
  if (st !== 'starting' && st !== 'error') return null;
  const e = el('span', 'display:inline-block;flex:none;width:9px;height:9px;border-radius:50%;box-sizing:border-box;' + (st === 'starting'
    ? 'border:2px solid currentColor;border-right-color:transparent;' : 'background:#cf222e;box-shadow:0 0 0 1px rgba(255,255,255,.6);'));
  e.setAttribute('data-cb-state', st);
  e.title = st === 'starting' ? `«${s.name}» запускается…` : `«${s.name}»: ошибка — ${PS.err[s.id] || ''}`;
  if (st === 'starting') try { e.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }], { duration: 800, iterations: Infinity }); } catch (err) { /* static */ }
  return e;
}
function scriptGroup(s, css) {  // the widgets of one page script, left to right (see widgetsOf)
  const running = isActive(s.id);
  const vals = Object.assign(scriptValues(s), PS.live[s.id] || {}, { name: s.name });
  const g = el('span', 'display:inline-flex;align-items:center;gap:4px;');
  g.title = s.name;
  const mark = stateMark(s);
  if (mark) g.appendChild(mark);
  for (const w of widgetsOf(s)) {
    if (!shownNow(w, running)) continue;
    const e = widgetEl(s, w, vals, running, css);
    if (e) g.appendChild(e);
  }
  return g;
}
// The dock look (the console's ⋮ menu): real buttons, on/off switches and a segmented «выкл | вкл | авто», drawn by a
// stylesheet in the dock's shadow root. Colours come from --cbd-* custom properties that the console's look sets on
// .ec-dock (they inherit into the shadow tree), so every console theme restyles the dock; the fallbacks fit a dark panel.
const DOCK_CSS = `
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
function dEl(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function dBtn(cls, text, tip, fn) { const b = dEl('button', 'cbd-btn' + (cls ? ' ' + cls : ''), text); b.type = 'button'; if (tip) b.title = tip; clickOn(b, fn); return b; }
function dSwitch(label, on, tip, fn) {  // an on/off switch: track + label + «вкл» / «выкл»
  const b = dEl('button', 'cbd-sw'); b.type = 'button';
  b.setAttribute('aria-pressed', on ? 'true' : 'false');
  b.append(dEl('span', 'cbd-tr'), dEl('span', '', label), dEl('span', 'cbd-st', on ? 'вкл' : 'выкл'));
  if (tip) b.title = tip;
  clickOn(b, fn);
  return b;
}
function dockGroup(s) {  // one page script in the dock: «name» + segmented mode, or its widgets as buttons / switches
  const running = isActive(s.id);
  const vals = Object.assign(scriptValues(s), PS.live[s.id] || {}, { name: s.name });
  const g = dEl('div', 'cbd-script');
  g.title = s.name;
  let row = null;
  const put = (e) => { if (!row) { row = dEl('div', 'cbd-row'); g.appendChild(row); } row.appendChild(e); };
  const mark = stateMark(s);
  if (mark) put(mark);
  for (const w of widgetsOf(s)) {
    if (!shownNow(w, running)) continue;
    const label = w.label === undefined ? '' : fill(w.label, vals);
    let e = null;
    if (w.type === 'mode') {
      g.appendChild(dEl('div', 'cbd-name', label || s.name));
      const seg = dEl('div', 'cbd-seg');
      seg.setAttribute('role', 'group');
      seg.setAttribute('aria-label', label || s.name);
      const mode = modeOf(s);
      for (const [m, text, tip] of [['off', 'выкл', 'Остановить и не запускать при загрузке'], ['on', 'вкл', 'Запустить только на этой странице'],
        ['auto', 'авто', 'Запускать при каждой загрузке: ' + (s.match || []).join(', ')]]) {
        const b = dEl('button', mode === m ? 'on' : '', text); b.type = 'button'; b.title = tip;
        b.setAttribute('aria-pressed', mode === m ? 'true' : 'false');
        clickOn(b, () => { if (modeOf(s) !== m) setMode(s, m); });
        seg.appendChild(b);
      }
      g.appendChild(seg);
      row = null;
      continue;
    }
    if (w.type === 'separator') continue;  // the dock lays rows out itself: no stray bars
    if (w.type === 'run') {
      e = dBtn(running ? 'on' : '', (running ? '■ ' : '▶ ') + (label || s.name), running ? `Остановить «${s.name}»` : `Запустить «${s.name}» на этой странице`, () => doAction(s, 'toggle'));
    } else if (w.type === 'auto') {
      e = dSwitch(label || 'авто', !!s.auto, (s.auto ? 'Запускается сам при каждой загрузке: ' : 'Запускать сам при каждой загрузке: ') + (s.match || []).join(', ') + '. Клик: ' + (s.auto ? 'выключить' : 'включить'), () => doAction(s, 'auto'));
    } else if (w.type === 'button') {
      e = dBtn('', label || w.do, '', () => doAction(s, w.do));
    } else if (w.type === 'toggle') {
      const on = !!vals[w.value];
      e = dSwitch(label || w.value, on, '', () => setSetting(s, w.value, !on));
    } else {
      themed = true;
      e = widgetEl(s, w, vals, running, '');
      themed = false;
      if (!e) continue;
    }
    if (w.tooltip) e.title = fill(w.tooltip, vals);
    put(e);
  }
  return g;
}
// One dock for everything. The Elitra console (on every site) renders an element [data-cb-badge-dock] in its ⋮ menu
// ([data-cb-scripts-dock] is the same, kept for compatibility). While it exists, everything the badge has goes into
// it (share / «Забрать», the tab id, notes, the controls of the other page scripts) and the
// badge is hidden. Without a dock (the console is not loaded in this tab, or failed) the badge shows the corner buttons; when the
// console cannot run (S.plain) also its own plain controls: the user is never locked out.
const FLOAT_CSS = 'all:initial;position:fixed;right:12px;bottom:12px;z-index:2147483647;pointer-events:none;';
let sBox = null, lastDock = null, badgeOn = null;
const scriptsDock = () => { const d = document.querySelector('[data-cb-badge-dock],[data-cb-scripts-dock]'); return d && d.isConnected ? d : null; };
export function syncDock() {  // re-render when the dock appears, goes or is replaced
  if (!host) return;
  const d = scriptsDock();
  if (host.parentNode !== document.documentElement) document.documentElement.appendChild(host);
  if (d !== lastDock || (sHost && !sHost.isConnected)) render();
}
function ensureScriptsHost(dock) {
  if (!dock) { if (sHost) { for (const c of [...sHost.children]) host.appendChild(c); sHost.remove(); sHost = null; sBox = null; } return null; }
  if (!sHost) {
    sHost = document.createElement('div');
    sHost.setAttribute('data-cb-scripts', '');  // page scripts put their panel.slot() elements here when it exists
    sHost.style.cssText = 'all:initial;display:block;color:inherit;font:inherit;';
    const root = sHost.attachShadow({ mode: 'closed' });
    const st = document.createElement('style'); st.textContent = DOCK_CSS; root.appendChild(st);
    sBox = dEl('div', 'cbd');
    root.appendChild(sBox);
  }
  if (sHost.parentNode !== dock) dock.appendChild(sHost);
  return sHost;
}
const BADGE_STYLE = '@keyframes cbpulse{0%,100%{opacity:1}50%{opacity:.45}}.cbdot{animation:cbpulse 2s ease-in-out infinite}@media (prefers-reduced-motion:reduce){.cbdot{animation:none}}';
export function publishState() {  // the console shows the tab id and the share state: live attributes on <html>
  if (!S.tab) return;  // not known yet (booted)
  const de = document.documentElement;
  const t = S.tab, sh = S.shared ? '1' : '0';
  if (de.getAttribute('data-cb-tab') !== t) de.setAttribute('data-cb-tab', t);
  if (de.getAttribute('data-cb-shared') !== sh) de.setAttribute('data-cb-shared', sh);
  const b = S.bind ? JSON.stringify(S.bind) : null;
  if (b === null) { if (de.hasAttribute('data-cb-bind')) de.removeAttribute('data-cb-bind'); } else if (de.getAttribute('data-cb-bind') !== b) de.setAttribute('data-cb-bind', b);
  publishConsole();
}
export function render() {
  if (!IS_TOP || !document.documentElement || stopped()) return;
  syncCss();  // the scripts' styles follow «авто» / running
  publishState();
  if (S.holdRender) { S.renderPending = true; return; }  // a slider is being dragged: do not rebuild under it
  if (!host) {
    host = document.createElement('div');
    host.setAttribute('data-cb-badge', '');  // page scripts put their panel.slot() elements here (shown in <slot>s)
    host.style.cssText = FLOAT_CSS;
    const root = host.attachShadow({ mode: 'closed' });
    const st = document.createElement('style'); st.textContent = BADGE_STYLE + CORNER_CSS; root.appendChild(st);
    shadow = el('div', 'position:relative;display:flex;flex-direction:column;align-items:flex-end;gap:8px;');
    box = el('div', 'display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:4px;pointer-events:auto;font:11px/1.3 system-ui,-apple-system,Segoe UI,sans-serif;color:#fff;');
    shadow.append(box, corner());
    root.appendChild(shadow);
  }
  if (host.parentNode !== document.documentElement) document.documentElement.appendChild(host);
  lastDock = scriptsDock();
  ensureScriptsHost(lastDock);
  badgeOn = !lastDock;
  const css0 = FLOAT_CSS + (badgeOn ? '' : 'display:none;');
  if (host.getAttribute('data-cb-css') !== css0) { host.style.cssText = css0; host.setAttribute('data-cb-css', css0); }
  if (!badgeOn && menuOpen()) closeMenu();
  // slotted elements of page scripts follow whichever host shows their group
  const slotTarget = (c) => ((c.getAttribute('slot') || '').startsWith('cb-' + ELITRA_ID + '-') ? host : (sHost || host));
  for (const h of [host, sHost]) {
    if (h) for (const c of [...h.children]) if ((c.getAttribute('slot') || '').startsWith('cb-') && slotTarget(c) !== h) slotTarget(c).appendChild(c);
  }
  box.replaceChildren();
  const btnCss = 'white-space:nowrap;font:inherit;color:#fff;background:rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.5);border-radius:4px;padding:0 5px;cursor:pointer;';
  const consoleBtns = (css) => {  // «Консоль» opens it here (loaded with the first use in this tab), «▾» binds the tab to a live session
    const b = el('button', css, 'Консоль');
    b.title = 'Открыть консоль Elitra на этой вкладке (правый Ctrl)';
    clickOn(b, openConsole);
    const last = kvGet('launcher');
    const m = el('button', css, '▾');
    m.title = 'Подключить вкладку к открытой консоли Claude' + (last ? '\nAlt+Shift+C: новый Claude в папке «' + last.label + '»' : '');
    m.addEventListener('click', openMenu);
    m.addEventListener('mouseenter', fetchMenuData);
    return [b, m];
  };
  // page scripts of this site: one group per script, its widgets (default: «▶ name» / «■ name» and «авто»);
  // the Elitra console has none (it is always on)
  const scriptBtns = (css) => { themed = false; return myScripts().filter((s) => s.id !== ELITRA_ID).map((s) => scriptGroup(s, css)); };
  const glowBtn = (css) => {
    const on = glowOn();
    const b = el('button', css + (on ? '' : 'opacity:.55;text-decoration:line-through;'), 'подсветка');
    b.title = 'Курсор Claude на странице (рамка у элемента, полёт к следующему, частица, пока он думает; у каждой сессии свой цвет): ' + (on ? 'включена' : 'выключена') + '. Клик: ' + (on ? 'выключить' : 'включить');
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (!ev.isTrusted) return;
      kvSet('glow', !on); render();
    });
    return b;
  };
  const note = S.note ? el('span', 'background:#24292f;color:#fff;padding:1px 5px;border-radius:4px;', S.note) : null;
  const noteAct = S.note && S.noteAction;  // e.g. «открыть в окне терминала» after a failed «▸ Claude»
  if (note && noteAct) {
    const a = el('button', 'margin-left:6px;font:inherit;color:#fff;background:#57606a;border:1px solid rgba(255,255,255,.5);border-radius:4px;padding:0 5px;cursor:pointer;', noteAct.label);
    a.title = noteAct.tip || '';
    a.addEventListener('click', (ev) => { ev.stopPropagation(); if (ev.isTrusted) noteAct.fn(); });
    note.appendChild(a);
  }
  const noScripts = [];  // Chrome's own switch, once per installation
  if (S.noScripts) {
    const a = el('button', btnCss + 'background:#9a6700;opacity:1;', '⚠ Разреши пользовательские скрипты');
    a.title = 'Без этого переключателя у расширения Elitra не работают консоль и скрипты сайтов.\nКлик: открыть настройки расширения. Включи «Разрешить пользовательские скрипты» и обнови страницу';
    clickOn(a, () => bg('settings'));
    noScripts.push(a);
  }
  const state = `${TEXTS[S.status] || S.status}${S.extra ? ' · ' + S.extra : ''}`;
  const copyId = (ev) => {
    ev.stopPropagation();
    if (!ev.isTrusted) return;
    const done = () => flash('скопировано: ' + S.tab);
    try { navigator.clipboard.writeText(S.tab).then(done, () => flash('ID: ' + S.tab)); } catch (e) { flash('ID: ' + S.tab); }
  };
  if (sBox) {  // everything goes into the page's dock (the console's ⋮ menu), in the console's look (--cbd-* variables)
    sBox.replaceChildren();
    const row = dEl('div', 'cbd-row');
    if (!S.shared) {
      row.appendChild(dBtn('primary', 'Раздать вкладку', 'Claude увидит эту вкладку (переходы, клики, ввод; пароли скрыты) и сможет заполнять поля. Отправляешь всегда ты.', toggleShare));
    } else {
      const dot = dEl('span', 'cbd-dot');
      dot.style.background = COLORS[S.status] || '#57606a';
      dot.title = state;
      row.appendChild(dot);
      if (S.tab) {
        const id = dEl('span', 'cbd-chip', S.tab);
        id.title = state + '\nID этой вкладки для Claude. Клик: скопировать';
        id.addEventListener('click', copyId);
        row.appendChild(id);
      }
      row.appendChild(dBtn('', 'Забрать', 'Забрать доступ: Claude больше не видит эту вкладку', toggleShare));
      const on = glowOn();
      row.appendChild(dSwitch('подсветка', on, 'Курсор Claude на странице (рамка у элемента, полёт к следующему, частица, пока он думает; у каждой сессии свой цвет): ' + (on ? 'включена' : 'выключена') + '. Клик: ' + (on ? 'выключить' : 'включить'),
        () => { kvSet('glow', !on); render(); }));
    }
    if (S.note) row.appendChild(dEl('span', 'cbd-note', S.note));
    if (noteAct) row.appendChild(dBtn('', noteAct.label, noteAct.tip, noteAct.fn));
    sBox.appendChild(row);
    sBox.append(...myScripts().filter((s) => s.id !== ELITRA_ID).map((s) => dockGroup(s)));
  }
  if (sHost) return;  // the badge stays empty (and hidden) while the dock exists
  paintCorner();
  if (!S.plain) { box.append(...noScripts); if (note) box.appendChild(note); return; }
  if (!S.shared) {
    const dim = btnCss + 'background:#57606a;opacity:.6;box-shadow:0 1px 3px rgba(0,0,0,.3);';
    const b = el('button', dim, 'Раздать вкладку');
    b.title = 'Claude увидит эту вкладку (переходы, клики, ввод; пароли скрыты) и сможет заполнять поля. Отправляешь всегда ты.';
    b.addEventListener('click', toggleShare);
    const groups = scriptBtns(btnCss + 'background:#57606a;box-shadow:0 1px 3px rgba(0,0,0,.3);');
    for (const g of groups) g.style.opacity = '.6';  // the group dims as a whole (sliders, slots too)
    const all = [b, ...consoleBtns(dim), ...groups];
    for (const x of all) {
      x.addEventListener('mouseenter', () => { for (const y of all) y.style.opacity = '1'; });
      x.addEventListener('mouseleave', () => { for (const y of all) y.style.opacity = '.6'; });
    }
    box.append(...all);
    box.append(...noScripts);
    if (note) box.appendChild(note);
    return;
  }
  const pill = el('div', `display:flex;flex-wrap:wrap;align-items:center;gap:4px;background:${COLORS[S.status] || '#57606a'};padding:2px 4px 2px 6px;border-radius:5px;box-shadow:0 1px 4px rgba(0,0,0,.35);`);
  const dot = el('span', 'flex:none;width:7px;height:7px;border-radius:50%;background:#fff;opacity:' + (S.status === 'online' ? '1' : '.55') + ';');
  dot.title = state;
  pill.appendChild(dot);
  if (S.tab) {  // the tab id Claude knows this tab by («чекни вкладку t…»); click copies it
    const id = el('span', 'font-family:ui-monospace,Consolas,monospace;background:rgba(0,0,0,.22);padding:0 4px;border-radius:3px;cursor:copy;', S.tab);
    id.title = state + '\nID этой вкладки для Claude. Клик: скопировать';
    id.addEventListener('click', copyId);
    pill.appendChild(id);
  }
  const b = el('button', btnCss, 'Забрать');
  b.title = 'Забрать доступ: Claude больше не видит эту вкладку';
  b.addEventListener('click', toggleShare);
  pill.append(b, ...consoleBtns(btnCss), glowBtn(btnCss), ...scriptBtns(btnCss));
  box.appendChild(pill);
  box.append(...noScripts);
  if (note) box.appendChild(note);
}

export { host, sHost, shadow };
