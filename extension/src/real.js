// Ops with Yarik's own means: a real mouse, real keys, dragging, the file chooser (bg/input.js sends them through the debugger). Here the
// element is found, brought into view and checked: is it really there for a mouse, or under something else?
import { IS_TOP, clip, sleep, squash } from './core.js';
import { bg } from './rpc.js';
import { acIntoView, actionGlow } from './cursor.js';
import { all, as_bool, fileField, find, findTarget, looksLikeSend } from './dom.js';
import { hvAway } from './hover.js';

const same = (a, b) => { for (let e = a; e; e = e.parentNode || e.host) if (e === b) return true; return false; };  // a is b or inside it, through shadow roots
function topAt(x, y) { let e = document.elementFromPoint(x, y); while (e && e.shadowRoot) { const i = e.shadowRoot.elementFromPoint(x, y); if (!i || i === e) break; e = i; } return e; }
const nameOf = (e) => `<${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/)[0] : ''}>`;
async function pointOf(el) {  // the middle of its visible part, once it stands still and nothing covers it
  await acIntoView(el, 'center');
  if (!inView(el)) el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  let over = null, last = '';
  for (const end = Date.now() + 2500; Date.now() < end; await sleep(60)) {
    const r = [...el.getClientRects()].find((q) => q.width > 0 && q.height > 0) || el.getBoundingClientRect();
    const l = Math.max(r.left, 0), t = Math.max(r.top, 0), x = (l + Math.min(r.right, innerWidth)) / 2, y = (t + Math.min(r.bottom, innerHeight)) / 2, k = Math.round(x) + ',' + Math.round(y);
    if (!r.width || !r.height) { over = null; last = ''; continue; }
    const hit = topAt(x, y);
    over = hit && (same(hit, el) || (el.labels && [...el.labels].some((q) => same(hit, q)))) ? null : hit;
    if (hit && !over && k === last) return { x, y };
    last = k;
  }
  throw new Error(over ? `covered: ${nameOf(over)} lies over ${nameOf(el)}` : `no place to point at: ${nameOf(el)} has no size or is out of the window`);
}
const inView = (el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
const refuse = (el) => { throw new Error('refused: a send / submit button («' + clip(squash(el.innerText || el.value || el.getAttribute('aria-label') || ''), 60) + '»): a chain never sends; click it only when Yarik explicitly asked to send'); };

export async function realClick(cmd) {  // selector | x, y (px of the window); button, double, modifiers
  const el = cmd.selector || cmd.text ? findTarget(cmd.selector, cmd.text) : topAt(Number(cmd.x), Number(cmd.y));
  const button = el && el.closest('button,input,[role=button]');
  if (cmd.nosend && button && looksLikeSend(button)) refuse(button);
  actionGlow(el, 'клик');
  hvAway(el);
  const p = cmd.selector || cmd.text ? await pointOf(el) : { x: Number(cmd.x), y: Number(cmd.y) };
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new Error('click: selector, or x and y');
  const clicked = el ? clip(squash(el.innerText || el.value || el.tagName), 80) : '';
  await bg('mouse', { ...p, button: cmd.button, double: as_bool(cmd.double), modifiers: [].concat(cmd.modifiers || []) });
  return { clicked, x: Math.round(p.x), y: Math.round(p.y), real: true };
}

const focused = () => { let e = document.activeElement; while (e && e.shadowRoot && e.shadowRoot.activeElement) e = e.shadowRoot.activeElement; return e; };
function sends(el) {  // would Enter here send something? a form with a «send» button, a chat's field
  if (!el) return null;
  if (el.isContentEditable) return el;
  const form = el.form || el.closest('form'), b = form && [...form.querySelectorAll('button,input[type=submit],input[type=image]')].find(looksLikeSend);
  return b && el.type !== 'search' && form.getAttribute('role') !== 'search' ? b : null;
}
export async function pressOp(cmd) {  // key: Enter, Escape, Control+a …; into `selector` or what has the focus
  const el = cmd.selector ? find(cmd.selector) : focused(), key = String(cmd.key || '');
  if (!key) throw new Error('press: key');
  const b = cmd.nosend && /(^|\+)(enter|return)$/i.test(key) && sends(el);
  if (b) refuse(b);
  if (cmd.selector) { await acIntoView(el, 'center'); el.focus(); }
  actionGlow(el && el !== document.body ? el : null, 'клавиша ' + key);
  await bg('keys', { key });
  return { pressed: key, in: el ? nameOf(el) : '' };
}
export async function keysOp(cmd) {  // text typed into `selector` (clicked first) after what is there; slowly: key by key; submit: Enter at the end
  const el = cmd.selector ? find(cmd.selector) : focused(), submit = as_bool(cmd.submit), text = String(cmd.text ?? '');
  const b = cmd.nosend && submit && sends(el);
  if (b) refuse(b);
  actionGlow(el, 'ввод');
  if (cmd.selector) {
    if (focused() !== el) await bg('mouse', await pointOf(el));
    if (focused() !== el && !same(focused(), el)) el.focus();
    try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) {  // number, email: no selection; an editor: the caret goes to its end
      if (el.isContentEditable) { const s = getSelection(); s.selectAllChildren(el); s.collapseToEnd(); }
    }
  }
  await bg('keys', { text, slowly: as_bool(cmd.slowly), submit });
  return { typed: text.length, ...(el && 'value' in el && el.type !== 'password' ? { value: clip(el.value, 80) } : {}), ...(submit ? { pressed: 'Enter' } : {}) };
}
export async function dragOp(cmd) {  // from, to: selectors; or to = {dx, dy} in px (a slider, a canvas)
  const a = findTarget(cmd.from);
  const b = cmd.to ? findTarget(cmd.to) : null;
  actionGlow(a, 'тащу');
  const from = await pointOf(a);
  let to = { x: from.x + (Number(cmd.dx) || 0), y: from.y + (Number(cmd.dy) || 0) };
  if (b) {
    const r = b.getBoundingClientRect();
    to = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    if (to.x < 0 || to.y < 0 || to.x > innerWidth || to.y > innerHeight) throw new Error('drag: both ends must fit in the window at once');
  }
  const r = await bg('drag', { from, to });
  if (b) actionGlow(b, 'сюда');
  return { dragged: clip(squash(a.innerText || a.tagName), 60), to: b ? clip(squash(b.innerText || b.tagName), 60) : to, ...r };
}

export async function uploadFiles(cmd) {  // paths: full paths (the bridge has checked them); a file field, or the button that opens the chooser
  const el = fileField(cmd.selector);
  await bg('filesArm');
  if (el.matches('input[type=file]')) el.click(); else await bg('mouse', await pointOf(el));
  const r = await bg('filesSet', { paths: cmd.paths });
  return { ...r, names: cmd.paths.map((p) => p.split(/[\\/]/).pop()) };
}

// a burst of pictures of the playing video (or of `selector`, or of the window): Claude «watches» it
export async function videoOp(cmd) {
  const seen = (v) => { const r = v.getBoundingClientRect(); return Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)); };
  const pick = () => (cmd.selector ? find(cmd.selector) : all('video').filter((v) => seen(v) > 0).sort((a, b) => a.paused - b.paused || seen(b) - seen(a))[0]);
  let el = pick();
  if (!el && !IS_TOP) throw new Error('not found: video');
  const n = Math.min(30, Math.max(1, Number(cmd.frames) || 10)), pause = Math.min(10000, Math.max(0, cmd.interval === undefined ? 500 : Number(cmd.interval) || 0)), out = [];
  if (cmd.selector) el.scrollIntoView({ block: 'nearest' });
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    if (el && !el.isConnected) el = pick();  // feeds swap the <video> as they scroll
    const r = el ? el.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
    const time = el && el.tagName === 'VIDEO' ? `${el.currentTime.toFixed(1)}/${Number.isFinite(el.duration) ? el.duration.toFixed(1) : 'live'} s${el.paused ? ' paused' : ''}` : '';
    out.push({ time, jpeg: await bg('frame', { x: r.left, y: r.top, w: r.width, h: r.height }) });
    if (i < n - 1) await sleep(Math.max(0, pause - (performance.now() - t0)));
  }
  return { source: el ? nameOf(el) : 'window (no video on the page)', frames: out };
}
