// Elitra: ElitraMenu — контекстное меню для «объектов» страниц (ПКМ на объекте). Общий компонент для всех страничных скриптов.
// Скрипт ставит window.ElitraMenu (страничные скрипты одного сайта делят окно страницы) и событие 'elitra-menu-ready'.
// Использование (подробно: docs/AGENT_GUIDE.md «Меню объектов»):
//   const EM = window.ElitraMenu || await new Promise((r) => addEventListener('elitra-menu-ready', () => r(window.ElitraMenu), { once: true }));
//   const h = EM.attach(el, () => [ { label: 'Корм', icon: '🍤', hint: 'F', onClick() {} }, { separator: true },
//     { label: 'Тень', checked: true, onClick(on) {} }, { label: 'Размер', min: 0.5, max: 3, step: 0.1, value: 1, onChange(v) {} } ]);
//   return () => h.detach();
// Меню: ПКМ по объекту открывает, ПКМ ещё раз / Esc / клик мимо / выбор пункта закрывают; встаёт СБОКУ от объекта
// (где больше места, у точки клика по вертикали), не вылезает за экран (flip -> shift/clamp, max-height + прокрутка), следует за
// объектом при прокрутке / resize / движении (rAF), уходит с экрана вместе с объектом. Shadow DOM, тёмный стиль Elitra.
// Радиальное меню Elitra и родное меню браузера подавляются только на объекте (атрибут data-elitra-nomenu; Shift+ПКМ = родное меню).
const NOMENU = 'data-elitra-nomenu';
const G = window.__elitraMenuReg || (window.__elitraMenuReg = { map: new WeakMap(), refs: new Set() });  // переживает hot-swap этого скрипта
const reg = G.map;
const PAD = 8;

const CSS = `
:host { all: initial; }
.layer { position: fixed; inset: 0; pointer-events: none; z-index: 2147483647; font: 12px/1.25 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.menu { position: absolute; left: 0; top: 0; box-sizing: border-box; min-width: 150px; max-width: 260px; padding: 3px; overflow: auto; outline: none;
  pointer-events: auto; color: var(--em-fg, #d7dce2); background: var(--em-bg, #161b22); border: 1px solid var(--em-line, #ffffff26); border-radius: 8px;
  box-shadow: 0 10px 28px rgba(0,0,0,.55), 0 2px 6px rgba(0,0,0,.35); scrollbar-width: thin; scrollbar-color: #ffffff30 transparent;
  user-select: none; -webkit-user-select: none; color-scheme: dark;
  opacity: 0; transform: translateX(var(--tx, 0)) scale(.96); transform-origin: var(--to, left top);
  transition: opacity .14s ease, transform .17s cubic-bezier(.2,.8,.2,1); }
.menu.in { opacity: 1; transform: none; }
.menu.out { opacity: 0; transform: scale(.97); transition-duration: .1s; pointer-events: none; }
.menu[data-side="right"] { --tx: -6px; --to: left top; } .menu[data-side="left"] { --tx: 6px; --to: right top; }
.menu[data-side="bottom"] { --to: left top; } .menu[data-side="top"] { --to: left bottom; }
@media (prefers-reduced-motion: reduce) { .menu { transition: none; } }
.it { display: flex; align-items: center; gap: 6px; min-height: 24px; box-sizing: border-box; padding: 4px 8px; border-radius: 5px; cursor: default; outline: none; white-space: nowrap; }
.it:focus { background: var(--em-hover, #ffffff1a); }
.it[aria-disabled="true"] { opacity: .4; pointer-events: none; }
.it.danger { color: #ff8a80; }
.ck, .ic { flex: none; width: 14px; display: inline-flex; align-items: center; justify-content: center; color: var(--em-accent, #7aa2f7); }
.ic { color: inherit; font-size: 12px; } .ic svg, .ck svg { width: 12px; height: 12px; display: block; }
.lb { flex: 1 1 auto; overflow: hidden; text-overflow: ellipsis; }
.kb { flex: none; margin-left: 12px; color: var(--em-muted, #8b949e); font-size: 11px; }
.cv { flex: none; margin-left: 6px; color: var(--em-muted, #8b949e); }
.sep { height: 1px; margin: 3px 4px; background: var(--em-line, #ffffff1f); }
.hd { width: 0; min-width: 100%; box-sizing: border-box; padding: 3px 8px 2px;  /* a long caption wraps instead of widening the menu */ color: var(--em-muted, #8b949e); font-size: 10px; line-height: 1.3; letter-spacing: .03em; text-transform: uppercase; }
.it.ch { gap: 3px; padding: 2px; }  /* {type:'choices'}: one flat row of buttons with a preview */
.it.ch:focus { background: transparent; }
.cb { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 3px; margin: 0; padding: 4px 2px 3px; font: inherit; font-size: 10px; line-height: 1.1;
  color: var(--em-muted, #8b949e); background: transparent; border: 1px solid transparent; border-radius: 6px; cursor: pointer; outline: none; }
.cb .pv { display: flex; align-items: center; justify-content: center; width: 100%; height: 24px; font-size: 16px; overflow: hidden; border-radius: 4px; }
.cb .pv svg { width: 100%; height: 100%; display: block; }
.cb:hover, .ch:focus .cb.cur { background: var(--em-hover, #ffffff1a); }
.cb[aria-checked="true"] { color: var(--em-fg, #d7dce2); border-color: var(--em-accent, #7aa2f7); background: rgba(122,162,247,.16); }
.sl .top { display: contents; }  /* one row: [icon] label ---range--- value */
.sl .lb { flex: none; } .sl .ic { order: 0; } .sl .lb { order: 1; } .sl input { order: 2; } .sl .val { order: 3; }
.sl .val { flex: none; min-width: 30px; text-align: right; color: var(--em-muted, #8b949e); font-variant-numeric: tabular-nums; }
.sl input { flex: 1 1 72px; width: 72px; min-width: 72px; margin: 0; height: 16px; accent-color: var(--em-accent, #7aa2f7); cursor: pointer; }
`;

const CHECK = '<svg viewBox="0 0 16 16"><path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const DOT = '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="3" fill="currentColor"/></svg>';
const CHEV = '<svg viewBox="0 0 16 16" width="12" height="12"><path d="M6 3.5L10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

let host = null, layer = null;
let S = null;  // the open menu: {el, entry, anchor, off, levels:[{panel,row}], cur, prevFocus, raf, key}
const offs = [];
const on = (t, ty, fn, o) => { t.addEventListener(ty, fn, o); offs.push(() => t.removeEventListener(ty, fn, o)); };
const mk = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
const vp = () => ({ w: document.documentElement.clientWidth, h: document.documentElement.clientHeight });

function ensureHost() {
  if (host && host.isConnected) return;
  host = document.createElement('div');
  host.setAttribute('data-elitra-menu-host', '');
  host.setAttribute(NOMENU, '');
  host.style.cssText = 'all:initial;position:fixed;inset:0;width:0;height:0;z-index:2147483647;';
  const root = host.attachShadow({ mode: 'open' });
  const st = document.createElement('style'); st.textContent = CSS;
  layer = mk('div', 'layer');
  root.append(st, layer);
  // events of the menu stay in it: the site's own bubbling listeners (click-outside closers…) never see them
  for (const t of ['click', 'dblclick', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'contextmenu', 'wheel', 'keydown', 'keyup', 'input', 'change']) host.addEventListener(t, (e) => e.stopPropagation());
  document.documentElement.appendChild(host);
}

// ---- item kinds ----
const kindOf = (it) => it.separator || it === '-' ? 'sep' : it.type === 'label' || it.header ? 'hd' : it.type === 'choices' ? 'choices'
  : it.type === 'slider' || (it.min !== undefined && it.max !== undefined) ? 'slider' : it.radio ? 'radio'
  : typeof it.checked === 'boolean' || it.type === 'checkbox' ? 'check' : 'item';
const norm = (it) => (typeof it === 'string' ? (it === '-' ? { separator: true } : { label: it }) : it);
const iconHtml = (ic, el) => { if (/^\s*<svg/i.test(ic)) el.innerHTML = ic; else el.textContent = ic; };
const enabledRows = (panel) => [...panel.querySelectorAll('.it:not([aria-disabled="true"])')];

// ---- placement: Floating UI's ideas (offset -> flip -> shift, + size = max-height) done by hand ----
// r: the anchor's rect; (cx, cy): the pointer. Beside the anchor, on the side with more room (flip if it does not fit); vertically near the
// pointer (shift into the viewport); nothing fits outside -> at the pointer like a native menu, flipped / clamped. Never off screen.
function placeBeside(p, r, cx, cy, o = {}) {
  const { w: vw, h: vh } = vp();
  const gap = o.gap == null ? 8 : o.gap;
  p.style.maxHeight = Math.max(80, vh - 2 * PAD) + 'px';
  p.style.maxWidth = Math.min(260, Math.max(120, vw - 2 * PAD)) + 'px';  // 260 = the .menu cap in the CSS
  const w = p.offsetWidth, h = p.offsetHeight;
  const room = { right: vw - PAD - r.right - gap, left: r.left - PAD - gap, bottom: vh - PAD - r.bottom - gap, top: r.top - PAD - gap };
  const hs = room.right >= room.left ? ['right', 'left'] : ['left', 'right'];
  const vs = room.bottom >= room.top ? ['bottom', 'top'] : ['top', 'bottom'];
  let side = hs.find((s) => room[s] >= w) || (o.sub ? null : vs.find((s) => room[s] >= h)) || null;
  let x, y;
  if (side === 'right' || side === 'left') { x = side === 'right' ? r.right + gap : r.left - gap - w; y = cy - (o.dy == null ? 10 : o.dy); }
  else if (side) { x = cx - 16; y = side === 'bottom' ? r.bottom + gap : r.top - gap - h; }
  else if (o.sub) { side = hs[0]; x = side === 'right' ? r.right + gap : r.left - gap - w; y = cy - (o.dy == null ? 10 : o.dy); }
  else { side = 'inside'; x = cx + 2; if (x + w > vw - PAD) x = cx - 2 - w; y = cy; }
  x = clamp(x, PAD, Math.max(PAD, vw - PAD - w));
  y = clamp(y, PAD, Math.max(PAD, vh - PAD - h));
  p.style.left = Math.round(x) + 'px'; p.style.top = Math.round(y) + 'px';
  p.dataset.side = side;
}

const rectOf = (el) => { const q = el.getBoundingClientRect(); return { left: q.left, top: q.top, right: q.right, bottom: q.bottom }; };
function anchorRect() {
  const a = S.anchor;
  const v = typeof a === 'function' ? a() : a;
  if (v && v.getBoundingClientRect) return rectOf(v);
  return { left: v.left, top: v.top, right: v.right != null ? v.right : v.left + (v.width || 0), bottom: v.bottom != null ? v.bottom : v.top + (v.height || 0) };
}
function layout() {
  const r = anchorRect();
  S.levels.forEach((lv, i) => {
    if (i === 0) placeBeside(lv.panel, r, r.left + S.off.x, r.top + S.off.y);
    else { const q = rectOf(lv.row); placeBeside(lv.panel, q, q.right, q.top + 8, { sub: true, gap: 0, dy: 8 }); }
  });
}
function tick() {
  if (!S) return;
  const r = anchorRect(), { w, h } = vp();
  const gone = (S.el && !S.el.isConnected) || r.bottom < 0 || r.top > h || r.right < 0 || r.left > w;
  if (gone) { close(); return; }
  const key = [r.left, r.top, r.right, r.bottom, w, h].map(Math.round).join();
  if (key !== S.key) { S.key = key; layout(); }
  S.raf = requestAnimationFrame(tick);
}

// ---- building ----
function build(items, ctx, label) {
  const p = mk('div', 'menu');
  p.setAttribute('role', 'menu'); p.tabIndex = -1;
  if (label) p.setAttribute('aria-label', label);
  const list = items.map(norm).filter(Boolean);
  const anyCheck = list.some((i) => { const k = kindOf(i); return k === 'check' || k === 'radio'; });
  const anyIcon = list.some((i) => i.icon);
  for (const it of list) {
    const k = kindOf(it);
    if (k === 'sep') { const s = mk('div', 'sep'); s.setAttribute('role', 'separator'); p.append(s); continue; }
    if (k === 'hd') { const s = mk('div', 'hd'); s.setAttribute('role', 'presentation'); s.textContent = it.label || ''; p.append(s); continue; }
    const li = mk('div', 'it' + (it.danger ? ' danger' : ''));
    li.tabIndex = -1; li.item = it; li.kind = k;
    li.setAttribute('role', k === 'check' ? 'menuitemcheckbox' : k === 'radio' ? 'menuitemradio' : 'menuitem');
    if (it.disabled) li.setAttribute('aria-disabled', 'true');
    if (it.title) li.title = it.title;
    if (k === 'choices') {  // a flat row of buttons {id, label, preview (svg / emoji / text), title}; value = the chosen id
      li.classList.add('ch'); li.setAttribute('role', 'group'); if (it.label) li.setAttribute('aria-label', it.label);
      const opts = it.options || [];
      li.chBtns = opts.map((o, i) => {
        const b = mk('button', 'cb'); b.type = 'button'; b.tabIndex = -1; b.title = o.title || o.label || '';
        b.setAttribute('role', 'menuitemradio'); b.setAttribute('aria-checked', String(o.id === it.value));
        if (o.preview) { const pv = mk('span', 'pv'); iconHtml(o.preview, pv); b.append(pv); }
        if (o.label) { const t = mk('span'); t.textContent = o.label; b.append(t); }
        b.addEventListener('pointerenter', () => setChoice(li, i));
        b.addEventListener('click', (e) => { if (e.button === 0) { li.chIdx = i; activate(li, e); } });
        li.append(b); return b;
      });
      const at = opts.findIndex((o) => o.id === it.value); li.chIdx = at < 0 ? 0 : at; setChoice(li, li.chIdx);
    } else if (k === 'slider') {
      li.classList.add('sl');
      const top = mk('div', 'top'), lb = mk('span', 'lb'), val = mk('span', 'val');
      if (anyIcon) { const ic = mk('span', 'ic'); if (it.icon) iconHtml(it.icon, ic); top.append(ic); }
      lb.textContent = it.label || '';
      const inp = document.createElement('input');
      inp.type = 'range'; inp.min = it.min; inp.max = it.max; inp.step = it.step || 'any'; inp.tabIndex = -1;
      inp.value = it.value != null ? it.value : it.min;
      if (it.disabled) inp.disabled = true;
      const show = () => { const t = it.format ? it.format(Number(inp.value)) : String(Math.round(Number(inp.value) * 100) / 100) + (it.unit || ''); val.textContent = t; li.setAttribute('aria-valuetext', t); };
      li.setAttribute('aria-valuemin', it.min); li.setAttribute('aria-valuemax', it.max);
      inp.addEventListener('input', () => { it.value = Number(inp.value); show(); call(it.onChange, it.value, it, ctx); });
      li.slider = { inp, show };
      show();
      top.append(lb, val); li.append(top, inp);
    } else {
      if (anyCheck) { const ck = mk('span', 'ck'); ck.innerHTML = it.checked ? (k === 'radio' ? DOT : CHECK) : ''; li.append(ck); }
      if (anyIcon) { const ic = mk('span', 'ic'); if (it.icon) iconHtml(it.icon, ic); li.append(ic); }
      const lb = mk('span', 'lb'); lb.textContent = it.label || ''; li.append(lb);
      if (it.hint) { const kb = mk('span', 'kb'); kb.textContent = it.hint; li.append(kb); }
      if (it.items) { const cv = mk('span', 'cv'); cv.innerHTML = CHEV; li.append(cv); li.setAttribute('aria-haspopup', 'menu'); li.setAttribute('aria-expanded', 'false'); }
      if (k === 'check' || k === 'radio') li.setAttribute('aria-checked', it.checked ? 'true' : 'false');
    }
    li.addEventListener('pointerenter', () => hover(li));
    li.addEventListener('click', (e) => { if (e.button === 0 && li.kind !== 'slider' && li.kind !== 'choices') activate(li, e); });
    p.append(li);
  }
  p.addEventListener('focusin', (e) => { const li = e.target.closest && e.target.closest('.it'); if (li) S && (S.cur = li); });
  return p;
}
const call = (fn, ...a) => { if (typeof fn === 'function') { try { return fn(...a); } catch (err) { console.error('[ElitraMenu]', err); } } };

function mount(panel, anchorFn, levelRow) {
  layer.append(panel);
  const lbs = [...panel.querySelectorAll('.sl .lb')];  // sliders: one label column, so the ranges line up
  if (lbs.length > 1) { const w = Math.max(...lbs.map((e) => e.offsetWidth)); for (const e of lbs) e.style.flex = '0 0 ' + w + 'px'; }
  S.levels.push({ panel, row: levelRow });
  layout();
  void panel.offsetWidth;
  panel.classList.add('in');
}
function leave(p, now) {
  if (now) { p.remove(); return; }
  p.classList.remove('in'); p.classList.add('out');
  setTimeout(() => p.remove(), 170);
}
function closeFrom(n, now) {
  while (S && S.levels.length > n) {
    const lv = S.levels.pop();
    if (lv.row) lv.row.setAttribute('aria-expanded', 'false');
    leave(lv.panel, now);
  }
}
const levelOf = (li) => S.levels.findIndex((l) => l.panel === li.parentElement);
function openSub(li, focusFirst) {
  if (!S || li.getAttribute('aria-disabled') === 'true' || !li.item.items) return;
  const n = levelOf(li);
  if (S.levels[n + 1] && S.levels[n + 1].row === li) { if (focusFirst) focusRow(enabledRows(S.levels[n + 1].panel)[0]); return; }
  closeFrom(n + 1);
  const items = typeof li.item.items === 'function' ? li.item.items(S.ctx) : li.item.items;
  const p = build(items || [], S.ctx, li.item.label);
  li.setAttribute('aria-expanded', 'true');
  mount(p, null, li);
  if (focusFirst) focusRow(enabledRows(p)[0]);
}
function focusRow(li) { if (!S || !li) return; S.cur = li; li.focus({ preventScroll: true }); li.scrollIntoView({ block: 'nearest' }); }
let hoverTimer = 0;
function hover(li) {
  if (!S || li.getAttribute('aria-disabled') === 'true') return;
  focusRow(li);
  clearTimeout(hoverTimer);
  const n = levelOf(li);
  hoverTimer = setTimeout(() => { if (!S) return; if (li.item.items) openSub(li, false); else closeFrom(n + 1); }, 130);
}
function setChoice(li, i) { li.chIdx = i; li.chBtns.forEach((b, j) => b.classList.toggle('cur', j === i)); }
function activate(li, ev) {
  if (!S || li.getAttribute('aria-disabled') === 'true') return;
  const it = li.item, ctx = S.ctx;
  if (li.kind === 'choices') {  // the button under li.chIdx (pointer or keyboard)
    const o = (it.options || [])[li.chIdx]; if (!o) return;
    it.value = o.id; li.chBtns.forEach((b, j) => b.setAttribute('aria-checked', String(j === li.chIdx)));
    call(it.onChange || it.onClick, o.id, o, ctx);
    if (!it.keepOpen && S) close('pick');
    return;
  }
  if (it.items) { openSub(li, true); return; }
  if (li.kind === 'check') { it.checked = !it.checked; li.setAttribute('aria-checked', String(it.checked)); li.querySelector('.ck').innerHTML = it.checked ? CHECK : ''; }
  if (li.kind === 'radio') {
    for (const o of li.parentElement.querySelectorAll('.it')) if (o.kind === 'radio' && (o.item.group || '') === (it.group || '')) { o.item.checked = o === li; o.setAttribute('aria-checked', String(o === li)); o.querySelector('.ck').innerHTML = o === li ? DOT : ''; }
  }
  const arg = li.kind === 'check' || li.kind === 'radio' ? it.checked : ev;
  call(it.onClick || it.action, arg, it, ctx);
  if (!it.keepOpen && S) close('pick');
}
function slideBy(li, dir) {
  const { inp, show } = li.slider, it = li.item;
  const step = Number(inp.step) || (Number(inp.max) - Number(inp.min)) / 20;
  inp.value = clamp(Number(inp.value) + dir * step, Number(inp.min), Number(inp.max));
  it.value = Number(inp.value); show(); call(it.onChange, it.value, it, S.ctx);
}

// ---- the standard item «Заморозить»: a position:fixed object becomes part of the page (scrolls away with the content) ----
// opts.freeze: true | {state: {sx, sy} | null (initial: frozen, remembered scroll), when: () => bool (offer the item only then),
//   label, icon, hint, onChange(state | null, shift {x, y})}. state = the page scroll at the moment of freezing; the object is shifted by
//   (state - current scroll) with the individual CSS property `translate` (so the script keeps its own left/top/transform).
//   shift = what to ADD to the object's own fixed position to keep it where it is on screen (thaw, rebase); the script applies it and saves.
// Item placement: {type: 'freeze'} in the items = here; without it the item goes just before «Промпт». handle: frozen, freeze(on), rebase().
const FZ = G.frozen || (G.frozen = new Set());  // frozen entries survive a hot swap of this script
const fzOpts = (e) => (e.opts.freeze && typeof e.opts.freeze === 'object' ? e.opts.freeze : {});
const fzOn = (e) => !!e.opts.freeze && (!fzOpts(e).when || !!fzOpts(e).when());
function fzShift(e) { return e.fz ? { x: e.fz.sx - window.scrollX, y: e.fz.sy - window.scrollY } : { x: 0, y: 0 }; }
function fzApply(e) {
  if (!e.el) return;
  if (!e.fz) { e.el.style.removeProperty('translate'); return; }
  const t = fzShift(e); e.el.style.translate = t.x + 'px ' + t.y + 'px';
}
function fzSet(e, on) {
  if (!!e.fz === !!on) return;
  const o = fzOpts(e);
  if (on) { e.fz = { sx: window.scrollX, sy: window.scrollY }; FZ.add(e); fzApply(e); call(o.onChange, { ...e.fz }, null); }
  else { const shift = fzShift(e); e.fz = null; FZ.delete(e); fzApply(e); call(o.onChange, null, shift); }
}
function fzRebase(e) {  // the object is about to be moved by hand: bake the current shift into its own position, restart from the current scroll
  if (!e.fz) return;
  const shift = fzShift(e);
  e.fz = { sx: window.scrollX, sy: window.scrollY }; fzApply(e); call(fzOpts(e).onChange, { ...e.fz }, shift);
}
on(window, 'scroll', (ev) => {
  if (!FZ.size) return;
  const t = ev.target;
  if (t !== document && t !== document.documentElement && t !== document.scrollingElement) return;  // a scroll box inside the page does not count
  for (const e of FZ) fzApply(e);
}, { capture: true, passive: true });
const FZ_ICON = '\u2744\uFE0F';

// ---- the standard item «Промпт»: Elitra's prompt window about this object (its box is already the region; no mouse) ----
// opts.prompt: false = no item; {label, hint, icon} = tune it; opts.name = the object's name for the message («[предмет: …]»)
function itemsOf(entry, ctx) {
  let list = typeof entry.items === 'function' ? entry.items(ctx) : entry.items;
  list = Array.isArray(list) ? list.filter(Boolean) : [];
  const fo = fzOn(entry), fi = list.findIndex((i) => i.type === 'freeze');
  const fzItem = fo ? { label: fzOpts(entry).label || 'Заморозить', icon: fzOpts(entry).icon || FZ_ICON, hint: fzOpts(entry).hint, checked: !!entry.fz,
    title: 'Прикрепить к странице: предмет уезжает вместе с содержимым при прокрутке; повторный выбор возвращает его на экран', onClick(on) { fzSet(entry, on); } } : null;
  if (fi >= 0) { if (fzItem) list[fi] = fzItem; else list.splice(fi, 1); }
  else if (fzItem) list.push({ separator: true }, fzItem);
  const po = entry.opts.prompt;
  if (po === false || !document.querySelector('#elitra-root, #elitra-console, .ec-pagehost')) return list;  // no Elitra console on this page: nothing to open
  const o = po && typeof po === 'object' ? po : {};
  const send = () => {
    const q = anchorRect(), w = q.right - q.left, h = q.bottom - q.top;  // before the menu closes (it owns the anchor)
    const detail = { label: String(entry.opts.name || entry.opts.label || (ctx.el && (ctx.el.getAttribute('aria-label') || ctx.el.id)) || '').slice(0, 80) };
    if (w > 0 && h > 0) detail.rect = { x: q.left, y: q.top, w, h };
    ctx.closeNow();
    setTimeout(() => document.dispatchEvent(new CustomEvent('elitra-draw-window', { detail })), 60);  // after our menu is gone from the screenshot
  };
  return [...list, ...(list.length ? [{ separator: true }] : []),
    { label: o.label || 'Промпт', icon: o.icon || '✎', hint: o.hint, title: 'Окно промпта Elitra про этот предмет (регион уже выбран)', onClick() { send(); }, keepOpen: true }];
}

// ---- open / close ----
function open(entry, el, anchor, cx, cy, ev) {
  close('switch', true);
  ensureHost();
  const ctx = { el, x: cx, y: cy, event: ev || null, menu: API, close: (r) => close(r || 'pick'), closeNow: () => close('pick', true), refresh: () => refresh() };
  S = { el, entry, anchor, ctx, levels: [], cur: null, key: '', raf: 0, prevFocus: document.activeElement };
  const r = anchorRect();
  S.off = { x: cx - r.left, y: cy - r.top };
  const items = itemsOf(entry, ctx);
  if (!items.length) { S = null; return false; }
  const p = build(items, ctx, entry.opts.label);
  mount(p, anchor, null);
  p.focus({ preventScroll: true });
  call(entry.opts.onOpen, ctx);
  tick();
  return true;
}
function refresh() {
  if (!S) return;
  const { entry, ctx } = S;
  const items = itemsOf(entry, ctx);
  closeFrom(1, true);
  const old = S.levels[0].panel, n = enabledRows(old).indexOf(S.cur);
  const p = build(items || [], ctx, entry.opts.label);
  S.levels[0].panel = p; old.replaceWith(p);
  p.classList.add('in'); layout();
  if (n >= 0) focusRow(enabledRows(p)[n]); else p.focus({ preventScroll: true });
}
function close(reason, now) {
  if (!S) return;
  const s = S; S = null;
  cancelAnimationFrame(s.raf); clearTimeout(hoverTimer);
  for (const lv of s.levels) leave(lv.panel, now === true);
  const back = reason === 'key' || reason === 'pick';  // an outside click keeps the focus where the user put it
  if (back && s.prevFocus && s.prevFocus.isConnected && s.prevFocus.focus) { try { s.prevFocus.focus({ preventScroll: true }); } catch (_) {} }
  if (reason !== true) call(s.entry.opts.onClose, s.ctx, reason);
}

// ---- global listeners (window capture: before the site's and Elitra's own) ----
on(window, 'contextmenu', (e) => {
  const path = e.composedPath ? e.composedPath() : [e.target];
  if (S && path.includes(host)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
  if (e.shiftKey) { close('outside'); return; }  // Shift + right click: the browser's own menu (as in Elitra's radial)
  let entry = null, el = null;
  for (const n of path) { if (n && n.nodeType === 1 && (entry = reg.get(n))) { el = n; break; } entry = null; }
  if (!entry) { close('outside'); return; }
  e.preventDefault(); e.stopImmediatePropagation();
  if (S && S.el === el) { close('toggle'); return; }
  let cx = e.clientX, cy = e.clientY;
  const r = rectOf(el);
  if (e.detail === 0 && !cx && !cy) { cx = (r.left + r.right) / 2; cy = (r.top + r.bottom) / 2; }  // keyboard (Shift+F10 / menu key)
  open(entry, el, entry.opts.anchor || el, cx, cy, e);
}, true);
on(window, 'pointerdown', (e) => {
  if (!S) return;
  const path = e.composedPath ? e.composedPath() : [e.target];
  if (path.includes(host)) return;
  if (e.button === 2 && path.some((n) => n && n.nodeType === 1 && reg.has(n))) return;  // the contextmenu event decides (toggle / switch)
  close('outside');
}, true);
on(window, 'blur', (e) => { if (e.target === window) close('outside'); });  // capture also sees every element's blur: only the window's own counts
on(window, 'keydown', (e) => {
  if (!S) return;
  const k = e.key;
  const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  const cur = S.cur && S.cur.isConnected ? S.cur : null;
  const lv = cur ? levelOf(cur) : S.levels.length - 1;
  const panel = (S.levels[lv] || S.levels[0]).panel;
  const rows = enabledRows(panel);
  const move = (d) => { const i = rows.indexOf(cur); focusRow(rows[i < 0 ? (d > 0 ? 0 : rows.length - 1) : (i + d + rows.length) % rows.length]); };
  if (k === 'Escape') { stop(); if (S.levels.length > 1) { const row = S.levels[S.levels.length - 1].row; closeFrom(S.levels.length - 1); focusRow(row); } else close('key'); }
  else if (k === 'ArrowDown') { stop(); move(1); }
  else if (k === 'ArrowUp') { stop(); move(-1); }
  else if (k === 'Home') { stop(); focusRow(rows[0]); }
  else if (k === 'End') { stop(); focusRow(rows[rows.length - 1]); }
  else if (k === 'ArrowRight') {
    if (cur && cur.kind === 'slider') { stop(); slideBy(cur, 1); }
    else if (cur && cur.kind === 'choices') { stop(); setChoice(cur, Math.min(cur.chBtns.length - 1, cur.chIdx + 1)); }
    else if (cur && cur.item.items) { stop(); openSub(cur, true); }
  } else if (k === 'ArrowLeft') {
    if (cur && cur.kind === 'slider') { stop(); slideBy(cur, -1); }
    else if (cur && cur.kind === 'choices') { stop(); setChoice(cur, Math.max(0, cur.chIdx - 1)); }
    else if (S.levels.length > 1) { stop(); const row = S.levels[S.levels.length - 1].row; closeFrom(S.levels.length - 1); focusRow(row); }
  } else if (k === 'Enter' || k === ' ') { if (cur && cur.kind !== 'slider') { stop(); activate(cur, e); } else if (cur) stop(); }
  else if (k === 'Tab') close('key');
  else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {  // type-ahead (APG): next item whose label starts with the letter
    const c = k.toLowerCase(), i = rows.indexOf(cur), order = [...rows.slice(i + 1), ...rows.slice(0, i + 1)];
    const hit = order.find((r) => (r.item.label || '').toLowerCase().startsWith(c));
    if (hit) { stop(); focusRow(hit); }
  }
}, true);

// ---- public API ----
const API = {
  version: 1,
  // attach(el, items | (ctx) => items, opts?) -> handle {el, detach(), open(x?, y?), close()}
  //   items: [{label, icon, hint, checked, radio, group, min/max/step/value/format/unit, items (submenu), separator, type:'label',
  //            disabled, danger, keepOpen, title, onClick(value, item, ctx), onChange(v, item, ctx)}]
  //   {type: 'choices', options: [{id, label, preview: '<svg…>' | emoji, title}], value: id, keepOpen, onChange(id, option, ctx)} = a flat row of buttons
  //   opts: {anchor: el | rect | () => rect (what the menu stays beside; default el), label (aria-label), name (the object's name for the prompt),
  //          prompt: false | {label, icon, hint} (the standard last item «Промпт»; default on), onOpen(ctx), onClose(ctx, why)}
  //          freeze: true | {state, when, label, icon, hint, onChange(state|null, shift)} (the standard item «Заморозить»: see above), handle.frozen / freeze(on) / rebase()}
  attach(el, items, opts) {
    if (!el || el.nodeType !== 1) throw new Error('ElitraMenu.attach: need an element');
    const entry = { el, items, opts: opts || {} };
    reg.set(el, entry);
    G.refs.add(new WeakRef(el));
    el.setAttribute(NOMENU, '');
    const fo = entry.opts.freeze;
    if (fo && typeof fo === 'object' && fo.state && isFinite(+fo.state.sx) && isFinite(+fo.state.sy)) { entry.fz = { sx: +fo.state.sx, sy: +fo.state.sy }; FZ.add(entry); fzApply(entry); }
    entry.detach = () => {
      if (reg.get(el) === entry) { reg.delete(el); el.removeAttribute(NOMENU); }
      if (entry.fz) { entry.fz = null; fzApply(entry); } FZ.delete(entry);  // the script is going away: the object stops following the page
      if (S && S.entry === entry) close(true);
    };
    Object.defineProperty(entry, 'frozen', { get: () => !!entry.fz });
    entry.freeze = (on) => fzSet(entry, on !== false);
    entry.rebase = () => fzRebase(entry);
    entry.open = (x, y) => { const r = rectOf(el); API.openFor(entry, x == null ? (r.left + r.right) / 2 : x, y == null ? (r.top + r.bottom) / 2 : y); };
    entry.close = () => { if (S && S.entry === entry) close('pick'); };
    return entry;
  },
  detach(el) { const e = reg.get(el); if (e) e.detach(); },
  openFor(entry, x, y) { return open(entry, entry.el, entry.opts.anchor || entry.el, x, y, null); },
  // open(items, {x, y, anchor?, label, onClose}): a menu by hand (a point or an anchor), without an attached element
  open(items, o = {}) {
    const a = o.anchor || { left: o.x || 0, top: o.y || 0, right: o.x || 0, bottom: o.y || 0 };
    const entry = { el: null, items, opts: o };
    const r = a.getBoundingClientRect ? rectOf(a) : a;
    return open(entry, a.getBoundingClientRect ? a : null, a, o.x != null ? o.x : (r.left + r.right) / 2, o.y != null ? o.y : (r.top + r.bottom) / 2, null);
  },
  close() { close('pick'); },
  isOpen: () => !!S,
};
window.ElitraMenu = API;
window.dispatchEvent(new CustomEvent('elitra-menu-ready'));

return (info) => {
  close(true, true);
  for (const f of offs.splice(0)) f();
  if (host) host.remove();
  if (window.ElitraMenu === API) delete window.ElitraMenu;
  if (!(info && info.hot)) {  // a real stop: objects get their own menu back to the browser; a hot swap keeps them for the new copy
    for (const e of FZ) { e.fz = null; fzApply(e); } FZ.clear();
    for (const ref of G.refs) { const el = ref.deref(); if (el) { reg.delete(el); el.removeAttribute(NOMENU); } }
    G.refs.clear();
  }
};
