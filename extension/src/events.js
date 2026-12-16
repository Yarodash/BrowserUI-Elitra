import { IS_TOP, S, clip, every, on, onStop, squash } from './core.js';
import { hidden, onHidden } from './away.js';
import { api } from './rpc.js';
import { host, sHost } from './badge.js';
import { acFed } from './cursor.js';
import { visible } from './dom.js';

// at: where on the screen it happened (a point / rect, not sent): the agent cursor shows a forwarded event flying there
let outbox = [], outAt = [], flushTimer = null, lastSig = '', lastSigAt = 0;
export function emit(ev, at) {
  if (!S.shared || !S.tab) return;
  const sig = JSON.stringify(ev);
  if (sig === lastSig && Date.now() - lastSigAt < 2000) return;  // dedupe repeats
  lastSig = sig; lastSigAt = Date.now();
  outbox.push(ev); outAt.push(at || null);
  if (outbox.length > 100) { outbox = outbox.slice(-100); outAt = outAt.slice(-100); }
  if (!flushTimer) flushTimer = setTimeout(flush, 300);
}
export function flush() {
  clearTimeout(flushTimer); flushTimer = null;
  if (!outbox.length || !S.tab) return Promise.resolve();
  const batch = outbox, ats = outAt; outbox = []; outAt = [];
  const p = api('POST', '/event', { tab: S.tab, frame: S.frame, url: location.href, title: document.title, events: batch }, 10000);
  // the bridge answers which of them go to which sessions (fwd, to): those fly into the sessions' cursors
  p.then((r) => { if (IS_TOP && r) acFed(ats, r); });
  return p;
}

export function labelOf(el) {
  if (!el || el.nodeType !== 1) return '';
  const l = el.labels && el.labels[0] ? el.labels[0].innerText : '';
  const by = (el.getAttribute('aria-labelledby') || '').split(' ').map((id) => (id && document.getElementById(id)?.innerText) || '').join(' ');
  const near = el.closest('label')?.innerText || '';
  return clip(squash(l || el.getAttribute('aria-label') || by || el.placeholder || el.title || near || el.name || ''), 100);
}
function cssPath(el) {
  const parts = [];
  for (let e = el, i = 0; e && e.nodeType === 1 && i < 4; e = e.parentElement, i++) {
    let s = e.tagName.toLowerCase();
    if (e.id) { parts.unshift(s + '#' + CSS.escape(e.id)); break; }
    const cls = [...e.classList].filter((c) => !/\d{3,}|^ember|^_/.test(c)).slice(0, 2);
    if (cls.length) s += '.' + cls.map((c) => CSS.escape(c)).join('.');
    parts.unshift(s);
  }
  return parts.join('>');
}
function describe(el) {
  const d = { tag: el.tagName.toLowerCase() };
  const isBox = el.tagName === 'INPUT' && /^(checkbox|radio)$/i.test(el.type);
  const text = squash(isBox ? labelOf(el) : el.innerText || el.value || el.getAttribute('aria-label') || el.title || el.alt || '');
  if (text) d.text = clip(text, 80);
  if (el.name) d.name = el.name;
  if (el.type && el.tagName !== 'BUTTON') d.type = el.type;
  if (el.href) d.href = clip(el.href, 150);
  d.path = cssPath(el);
  return d;
}
const SECRET = /pass|pwd|card.?(num|no)|cc-|cvc|cvv|ccv|iban|\bpin\b|secret|otp|token|security.?code|ssn|pesel/i;
function fieldOf(el) {
  return { label: labelOf(el), name: el.name || el.id || '', tag: el.tagName.toLowerCase(), path: cssPath(el) };
}
export function valueOf(el) {
  const secret = el.type === 'password' || SECRET.test([el.name, el.id, el.autocomplete, el.placeholder, el.getAttribute('aria-label'), labelOf(el)].join(' '));
  if (secret) return '***';
  return clip(el.isContentEditable ? el.innerText.trim() : el.value, 4000);
}
const isText = (el) => el && (el.isContentEditable || el.tagName === 'TEXTAREA' ||
  (el.tagName === 'INPUT' && !/^(checkbox|radio|file|submit|button|image|reset|hidden|range|color)$/i.test(el.type)));
export const ours = (e) => { const p = e.composedPath(); return (host && p.includes(host)) || (sHost && p.includes(sHost)); };
const origin = (e) => { const p = e.composedPath(); return p[0] && p[0].nodeType === 1 ? p[0] : e.target; };

// typing: one event per field after a 1.5 s pause or on leaving the field, not per key
const typing = new Map(), reported = new WeakMap();
function reportInput(el) {
  clearTimeout(typing.get(el)); typing.delete(el);
  if (!el.isConnected) return;
  const v = valueOf(el);
  if (reported.get(el) === v) return;
  reported.set(el, v);
  emit({ type: 'input', field: fieldOf(el), value: v });
}
export function flushTyping() { for (const el of [...typing.keys()]) reportInput(el); }

on(document, 'input', (e) => {
  if (!S.shared || S.busy || !e.isTrusted || ours(e)) return;
  const el = origin(e).closest ? (origin(e).closest('[contenteditable=""],[contenteditable=true]') || origin(e)) : origin(e);
  if (!isText(el)) return;
  clearTimeout(typing.get(el));
  typing.set(el, setTimeout(() => reportInput(el), 1500));
}, true);
on(document, 'focusout', (e) => {
  if (S.shared && typing.has(origin(e))) reportInput(origin(e));
}, true);
on(document, 'change', (e) => {
  if (!S.shared || S.busy || !e.isTrusted || ours(e)) return;
  const el = origin(e);
  if (el.tagName === 'SELECT') emit({ type: 'change', field: fieldOf(el), value: [...el.selectedOptions].map((o) => o.text.trim()).join(', ') });
  else if (el.type === 'checkbox' || el.type === 'radio') emit({ type: 'change', field: fieldOf(el), checked: el.checked, value: clip(el.value, 100) });
  else if (el.type === 'file') emit({ type: 'file', field: fieldOf(el), files: [...(el.files || [])].map((f) => f.name) });
  else if (isText(el)) reportInput(el);
}, true);
on(document, 'click', (e) => {
  if (!S.shared || S.busy || !e.isTrusted || ours(e)) return;
  const t = origin(e);
  if (!t.closest) return;
  // a click on empty space (a plain div / body with no pointer cursor) is noise: report only clickable things
  const el = t.closest('a,button,select,label,summary,input,[role=button],[role=link],[role=tab],[role=menuitem],[role=option],[role=checkbox],[role=radio],[role=switch],[onclick]') ||
    (getComputedStyle(t).cursor === 'pointer' ? t : null);
  if (!el || isText(el)) return;  // clicking into a text field: its value comes with the "input" event
  emit({ type: 'click', el: describe(el) }, { x: e.clientX, y: e.clientY });
}, true);
// op listen: further DOM events for a while, as raw events `dom` (Claude's own ones, too). Letters typed into a field never go out this way:
// its value comes with `input`, a password as ***.
let listening = [];
export function listen(cfg) {
  for (const [t, fn] of listening) document.removeEventListener(t, fn, true);
  listening = (cfg && cfg.events || []).map((t) => {
    const fn = (e) => {
      const el = origin(e);
      if (!S.shared || ours(e) || !el || !el.closest) return;
      const hit = cfg.selector ? el.closest(cfg.selector) : el;
      if (!hit) return;
      const key = e.key === undefined ? {} : { key: [...e.key].length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && isText(el.closest('[contenteditable=""],[contenteditable=true]') || el) ? '•' : e.key };
      emit({ type: 'dom', event: t, trusted: e.isTrusted, at: Math.round(e.timeStamp), el: { ...describe(hit), ...('value' in hit && hit.tagName !== 'BUTTON' ? { text: valueOf(hit) } : {}) }, ...key });
    };
    document.addEventListener(t, fn, true);
    return [t, fn];
  });
}
onStop(listen);
on(document, 'submit', (e) => {
  if (!S.shared || !e.isTrusted) return;
  flushTyping();
  const f = e.target;
  const sb = (e.submitter || f).getBoundingClientRect();
  emit({ type: 'submit', form: { action: clip(f.action || '', 150), name: f.name || f.id || '', path: cssPath(f) }, button: e.submitter ? describe(e.submitter) : null },
    { x: sb.left + sb.width / 2, y: sb.top + Math.min(sb.height / 2, 40) });
}, true);

// selected text: one event once the selection has stopped changing for 700 ms (dragging changes it many times).
// Inside an input / textarea the page's selection is empty, so the field's own selectionStart/End is read.
// Password and other secret fields are never reported. The same text is not sent twice in a row.
let selTimer = null, lastSel = '';
function readSelection() {
  const a = document.activeElement;
  if (a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && isText(a))) && a.selectionStart !== a.selectionEnd) {
    if (valueOf(a) === '***') return null;
    return { text: String(a.value || '').slice(a.selectionStart, a.selectionEnd), field: fieldOf(a) };
  }
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return { text: '' };
  const box = sel.getRangeAt(0).commonAncestorContainer;
  const el = box.nodeType === 1 ? box : box.parentElement;
  if (el && el.closest && el.closest('input,textarea,[contenteditable=""],[contenteditable=true]') && valueOf(el.closest('input,textarea,[contenteditable=""],[contenteditable=true]')) === '***') return null;
  const block = el && el.closest ? el.closest('p,li,td,th,pre,blockquote,h1,h2,h3,h4,h5,h6,article,section,div') : null;
  return { text: sel.toString(), path: el ? cssPath(el) : '', context: block ? clip(squash(block.innerText), 300) : '' };
}
function reportSelection() {
  selTimer = null;
  if (!S.shared || S.busy) return;
  const r = readSelection();
  if (!r) return;
  const text = r.text.trim();
  if (text.length < 2) { lastSel = ''; return; }  // cleared: the same text selected again is news again
  if (text === lastSel) return;
  lastSel = text;
  const ev = { type: 'selection', text: clip(text, 4000), url: location.href };
  if (r.field) ev.field = r.field;
  if (r.path) ev.path = r.path;
  if (r.context && r.context !== squash(text)) ev.context = r.context;
  let at = null;
  try {
    const a = document.activeElement, sel = window.getSelection();
    const b = r.field && a ? a.getBoundingClientRect() : sel && sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
    if (b && (b.width || b.height)) at = { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  } catch (e) { /* ignore */ }
  emit(ev, at);
}
on(document, 'selectionchange', () => {
  if (!S.shared || S.busy) return;
  clearTimeout(selTimer);
  selTimer = setTimeout(reportSelection, 700);
});

// page changes worth knowing: dialogs, alerts / errors / toasts, new messages; at most one batch per 3 s
export const NOTICE = '[role=dialog],[role=alertdialog],dialog[open],[aria-modal=true]';
const ALERT = '[role=alert],[role=status],[aria-live=assertive],[aria-live=polite],[class*=toast],[class*=error],[class*=alert],[class*=snackbar],[class*=notification]';
const MESSAGES = '[role=log],[class*=message],[class*=chat],[class*=conversation],[class*=thread]';
let changed = new Map(), moTimer = null, lastMo = 0;
const recent = new Map();
// media players (video.js and the like) announce Play / Mute and keep a hidden caption-settings modal: noise
const PLAYER = 'video-js,.video-js,[class*=vjs-],[class*=media-player],[class*=video-player]';
// an alert is short: a class like "notification" on a page wrapper must not turn the whole page into an alert
const ALERT_MAX = 500;
function alertBox(el) {
  for (let b = el.closest(ALERT); b; b = b.parentElement && b.parentElement.closest(ALERT)) {
    if (b.querySelector('main,nav,header,[role=main],[role=navigation]')) return null;
    if (squash(b.innerText || b.textContent).length <= ALERT_MAX) return b;
  }
  return null;
}
function considerNode(n, textOnly) {
  const el = n.nodeType === 1 ? n : n.parentElement;
  if (!el || el === host || !el.closest || el.closest('script,style,noscript')) return;
  if (el.closest(PLAYER)) return;
  let kind = null, box = el;
  const dlg = el.closest(NOTICE);
  if (dlg) { kind = 'dialog'; box = dlg; } else if (el.closest(ALERT)) { kind = 'alert'; box = alertBox(el); if (!box) return; } else if (el.closest(MESSAGES)) kind = 'messages';
  if (!kind) return;
  // a new message is a new element; text-only changes there are mostly ticking timestamps
  if (kind === 'messages' && (textOnly || n.nodeType !== 1 || squash(n.textContent).length < 10)) return;
  if (!changed.has(box)) changed.set(box, kind);
  if (!moTimer) moTimer = setTimeout(flushChanges, Math.max(300, 3000 - (Date.now() - lastMo)));
}
function flushChanges() {
  moTimer = null; lastMo = Date.now();
  const items = [...changed.entries()].slice(0, 20); changed = new Map();
  const now = Date.now();
  for (const [k, t] of recent) if (now - t > 30000) recent.delete(k);
  const byKind = {};
  for (const [box, kind] of items) {
    if (!box.isConnected) continue;
    // a dialog nobody can see (display:none, visibility:hidden) is not shown to Yarik; screen-reader-only
    // alerts (1 px live regions) still are: they carry real notices like «Message saved»
    if (kind === 'dialog' && (!visible(box) || (box.checkVisibility && !box.checkVisibility({ visibilityProperty: true })))) continue;
    const text = clip(squash(box.innerText || box.textContent), kind === 'messages' ? 300 : 400);
    if (text.length < 3 || recent.has(text)) continue;
    recent.set(text, now);
    (byKind[kind] = byKind[kind] || []).push(text);
  }
  for (const kind of Object.keys(byKind)) {
    const text = clip(byKind[kind].join(' | '), 600);
    emit(kind === 'messages' ? { type: 'mutation', kind, text } : { type: 'dialog', kind, text });
  }
}
export const observer = new MutationObserver((muts) => {
  if (!S.shared) return;
  for (const m of muts) {
    if (m.type === 'characterData') considerNode(m.target, true);
    else for (const n of m.addedNodes) considerNode(n);
    if (m.type === 'attributes') considerNode(m.target, true);
  }
});
onStop(() => observer.disconnect());

// page summary: heading plus the start of the main content
export function summary() {
  const h1 = squash(document.querySelector('h1')?.innerText);
  const main = document.querySelector('main,[role=main],article') || document.body;
  const body = squash(main ? main.innerText : '');
  return clip((h1 ? h1 + ' — ' : '') + body.slice(0, 600), 500);
}
let lastUrl = location.href, urlTimer = null;
function urlMaybeChanged(reason) {
  if (location.href === lastUrl) return;
  lastUrl = location.href;
  flushTyping();
  clearTimeout(urlTimer);  // SPA pages update the title and content a moment after the URL
  urlTimer = setTimeout(() => emit({ type: 'page', reason, url: location.href, title: document.title, summary: summary() }), 900);
}
if (IS_TOP) {
  on(window, 'popstate', () => urlMaybeChanged('spa'));
  on(window, 'hashchange', () => urlMaybeChanged('spa'));
  every(1000, () => urlMaybeChanged('spa'));  // any other history change
  // «Yarik came back to this tab»: only after a real absence, not after every alt-tab
  let hiddenAt = 0;
  onHidden(() => {
    if (hidden()) { hiddenAt = hiddenAt || Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt >= 60000) emit({ type: 'active', url: location.href, title: document.title, away_s: Math.round((Date.now() - hiddenAt) / 1000) });
    hiddenAt = 0;
  });
}
