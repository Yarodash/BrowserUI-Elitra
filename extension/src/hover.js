import { clip, sleep, squash } from './core.js';
import { AC, AC_MUT, acAim, acCluster, acCollect, acEcho, acHoverChains, acRectOf, acReduced, acVh, acVw, actionGlow } from './cursor.js';
import { as_bool, findTarget, visible } from './dom.js';
import { labelOf } from './events.js';

// op hover: Claude points at an element without clicking (the cursor's hover look, see above) and, with events,
// moves a virtual mouse onto it: pointerover, pointerenter, mouseover, mouseenter, pointermove, mousemove (flags of
// the UI Events / Pointer Events specs: over / move / out bubble, are cancelable and composed; enter / leave do none
// of that and go to each ancestor the pointer newly enters / leaves, body and html excluded). JS hover menus and
// tooltips open; CSS :hover and native title tooltips cannot be triggered from JS (only a real pointer does that).
// The hover stays (like a real mouse) until an op on another element (click, fill, select, check, radio, hover)
// moves the virtual mouse away: then pointerout, pointerleave, mouseout, mouseleave. Never clicks, focuses or types.
let hvCur = null;  // {el, x, y}: where the virtual mouse of this page / frame is
function hvPath(el) {  // the element and its ancestors up to (not including) body / html
  const p = [];
  for (let e = el; e && e !== document.body && e !== document.documentElement; e = e.parentElement) p.push(e);
  return p;
}
function hvFire(el, type, x, y, related) {
  const quiet = /enter|leave/.test(type);
  const init = { bubbles: !quiet, cancelable: !quiet, composed: !quiet, view: window, clientX: x, clientY: y,
    button: 0, buttons: 0, relatedTarget: related || null };
  const ev = type.startsWith('pointer') && typeof PointerEvent === 'function'
    ? new PointerEvent(type, Object.assign(init, { pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1, pressure: 0 }))
    : new MouseEvent(type, init);
  el.dispatchEvent(ev);
}
function hvLeave(next) {  // the virtual mouse leaves its element for `next` (null: for nothing)
  const h = hvCur;
  hvCur = null;
  if (!h || !h.el.isConnected) return;
  const { leave } = acHoverChains(hvPath(h.el), next ? hvPath(next) : []), rel = next || null;
  hvFire(h.el, 'pointerout', h.x, h.y, rel);
  for (const e of leave) hvFire(e, 'pointerleave', h.x, h.y, rel);
  hvFire(h.el, 'mouseout', h.x, h.y, rel);
  for (const e of leave) hvFire(e, 'mouseleave', h.x, h.y, rel);
}
function hvEnter(el, x, y) {  // the virtual mouse moves onto el at (x, y) (viewport px)
  const prev = hvCur && hvCur.el.isConnected ? hvCur.el : null;
  if (prev !== el) {
    hvLeave(el);
    const { enter } = acHoverChains(prev ? hvPath(prev) : [], hvPath(el));
    hvFire(el, 'pointerover', x, y, prev);
    for (const e of enter) hvFire(e, 'pointerenter', x, y, prev);
    hvFire(el, 'mouseover', x, y, prev);
    for (const e of enter) hvFire(e, 'mouseenter', x, y, prev);
  }
  hvFire(el, 'pointermove', x, y, null);
  hvFire(el, 'mousemove', x, y, null);
  hvCur = { el, x, y };
}
export function hvAway(el) {  // an element op elsewhere: the virtual mouse leaves (an op on the hovered element / inside it keeps it)
  try { if (hvCur && !(el && (el === hvCur.el || hvCur.el.contains(el)))) hvLeave(el || null); } catch (e) { /* never breaks the op */ }
}
async function hvIntoView(el) {  // scroll only when the aim point is off screen (smooth, nearest); wait until it settles
  const r = el.getBoundingClientRect(), p = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  if (p.x >= 0 && p.y >= 0 && p.x <= acVw() && p.y <= acVh()) return false;
  el.scrollIntoView({ behavior: acReduced() ? 'auto' : 'smooth', block: 'nearest', inline: 'nearest' });
  let last = '', still = 0;
  for (let i = 0; i < 25 && still < 2; i++) {
    await sleep(60);
    const b = el.getBoundingClientRect(), k = Math.round(b.left) + ',' + Math.round(b.top);
    still = k === last ? still + 1 : 0; last = k;
  }
  return true;
}
function hvDescribe(el) {  // tag, text (never a field's value: passwords stay unseen), rect, title
  const b = el.getBoundingClientRect(), tag = el.tagName.toLowerCase();
  const field = /^(input|textarea|select)$/.test(tag);
  const text = field ? labelOf(el) || el.getAttribute('placeholder') || ''
    : el.innerText || el.getAttribute('aria-label') || el.getAttribute('alt') || '';
  const d = { tag, text: clip(squash(text), 100), rect: { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) } };
  if (field && el.type) d.type = el.type;
  if (el.getAttribute('title')) d.title = clip(squash(el.getAttribute('title')), 100);  // a native tooltip: not shown by JS
  return d;
}
function hvWatch(target) {  // the page while the hover settles → {changed, appeared: new visible text lines}
  const w = { els: new Set() }, lines = (s) => new Set(String(s || '').split('\n').map(squash).filter(Boolean));
  const before = document.body ? lines(document.body.innerText) : new Set();
  let obs = null;
  if (document.body && typeof MutationObserver === 'function') {
    obs = new MutationObserver((recs) => acCollect(w, recs));
    obs.observe(document.body, AC_MUT);
  }
  return () => {
    if (obs) { acCollect(w, obs.takeRecords()); obs.disconnect(); }
    const fresh = document.body ? [...lines(document.body.innerText)].filter((l) => !before.has(l)) : [];
    const els = [...w.els].filter((e) => e !== target && e.isConnected);
    const tr = acRectOf(target), vw = acVw(), vh = acVh();
    const g = acCluster(els.map((e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, w: b.width, h: b.height }; }), vw, vh);
    const out = { changed: !!fresh.length || !!(g && !(tr && acEcho(g.rect, [tr]))) };
    if (fresh.length) out.appeared = clip(fresh.join(' | '), 400);
    return out;
  };
}
export async function hoverOp(cmd) {
  const el = findTarget(cmd.selector, cmd.text);
  if (!visible(el)) throw new Error('not visible: ' + (cmd.selector || cmd.text) + ' (a hidden element cannot be hovered)');
  const scrolled = await hvIntoView(el);
  actionGlow(el, clip(squash(cmd.note), 60) || 'наведение', 'hover');
  const events = cmd.events === undefined || cmd.events === null || cmd.events === '' || as_bool(cmd.events);
  const stop = hvWatch(el);
  let at = null;
  if (events) {
    const b = el.getBoundingClientRect();
    at = acAim({ l: b.left, t: b.top, w: b.width, h: b.height }, acVw(), acVh());
    at = { x: Math.round(at.x), y: Math.round(at.y) };
    hvEnter(el, at.x, at.y);
  }
  await sleep(AC.HOVER_WAIT);
  return Object.assign({ hovered: hvDescribe(el), events, scrolled }, at ? { at } : {}, stop());
}
