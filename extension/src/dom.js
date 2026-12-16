import { IS_TOP, S, clip, sleep, squash } from './core.js';
import { bg } from './rpc.js';
import { host } from './badge.js';
import { NOTICE, labelOf, valueOf } from './events.js';

let refCounter = 0;
const refPrefix = IS_TOP ? 'r' : S.frame + 'r';
export const visible = (el) => !!(el && (el.offsetParent !== null || el.getClientRects().length));
function ref(el) {
  if (!el.dataset.cbRef) el.dataset.cbRef = refPrefix + (++refCounter);
  return el.dataset.cbRef;
}
// open shadow roots belong to the page: looked into when the page itself has no match (as Playwright does)
function* shadows(root) { for (const el of root.querySelectorAll('*')) if (el.shadowRoot && !el.matches('[data-elitra-menu-host]')) { yield el.shadowRoot; yield* shadows(el.shadowRoot); } }
export function query(selector) {
  const el = document.querySelector(selector);
  if (!el) for (const s of shadows(document)) { const x = s.querySelector(selector); if (x) return x; }
  return el;
}
export const all = (selector) => [...document.querySelectorAll(selector), ...[...shadows(document)].flatMap((s) => [...s.querySelectorAll(selector)])];
export function find(selector) {
  const el = query(selector);
  if (!el) throw new Error('not found: ' + selector);
  return el;
}
// React and similar frameworks track the value on the element: set it through the prototype's native setter,
// then fire what a real keyboard would. Knockout (Oracle Recruiting) binds to keyup / textInput and reads the
// value on change / focusout, so a bare input+change is not enough there. keepFocus: a combobox must stay open.
export function setValue(el, value, keepFocus) {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const key = (type) => el.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, key: 'Unidentified' }));
  el.focus();
  if (el.tagName !== 'SELECT') key('keydown');
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
  el.dispatchEvent(el.tagName === 'SELECT' ? new Event('input', { bubbles: true })
    : new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: value }));
  if (el.tagName !== 'SELECT') key('keyup');
  if (keepFocus) return;
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.dispatchEvent(new FocusEvent('blur'));
  el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
}
// Rich editors (LinkedIn, Draft.js, ProseMirror) listen for beforeinput/input: select the content and use
// insertText; if the editor ignores it, offer the text as a paste; last resort: plain text.
export function setEditable(el, value) {
  el.focus();
  const sel = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(el);
  sel.removeAllRanges(); sel.addRange(range);
  const probe = squash(value).slice(0, 30);
  let ok = false;
  try { ok = document.execCommand('insertText', false, value); } catch (e) { ok = false; }
  if (!ok || !squash(el.innerText).includes(probe)) {
    const dt = new DataTransfer(); dt.setData('text/plain', value);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }
  if (!squash(el.innerText).includes(probe)) { el.textContent = value; el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value })); }
  return el.innerText;
}
// A combobox (react-select, Oracle picklist, MUI Autocomplete, any [role=combobox]): type the text, wait for the
// list, click the matching option. free: no matching option → keep the typed text as the value (Escape + change,
// the way Oracle commits free text).
export const as_bool = (v) => v === true || v === 1 || /^(1|true|yes)$/i.test(String(v ?? ''));
const norm = (s) => squash(s).toLowerCase();
function comboOptions(input) {
  const opts = [];
  const ids = [input.getAttribute('aria-controls'), input.getAttribute('aria-owns')].filter(Boolean).join(' ').split(/\s+/).filter(Boolean);
  for (const id of ids) { const box = document.getElementById(id); if (box) opts.push(...box.querySelectorAll('[role=option]')); }
  if (input.id) {
    opts.push(...document.querySelectorAll(`[id^="${CSS.escape(input.id)}-listitem"]`));  // Oracle cx-select
    if (/-input$/.test(input.id)) opts.push(...document.querySelectorAll(`[id^="${CSS.escape(input.id.slice(0, -6))}-option"]`));  // react-select
  }
  if (!opts.length) opts.push(...document.querySelectorAll('[role=listbox] [role=option],[role=option]'));
  return [...new Set(opts)].filter((o) => visible(o) && !(host && host.contains(o)));
}
// exact: only an option with exactly this text (free mode: «Python» must not become «Python in Azure»)
function bestOption(opts, want, exact) {
  const w = norm(want);
  return opts.find((o) => norm(o.innerText) === w) ||
    (exact ? null : opts.find((o) => norm(o.innerText).startsWith(w)) || opts.find((o) => norm(o.innerText).includes(w)));
}
async function waitOptions(input, want, ms, exact) {
  let last = '', still = 0;
  for (let t = 0; t < ms; t += 200) {
    const opts = comboOptions(input);
    const o = want ? bestOption(opts, want, exact) : opts[0];
    if (o) return { opts, o };
    const sig = opts.map((x) => x.innerText).join('|');
    still = sig && sig === last ? still + 1 : 0; last = sig;
    if (still >= 5) break;  // the list is shown and stopped changing: the option is not coming
    await sleep(200);
  }
  return { opts: comboOptions(input), o: null };
}
function press(o) {
  o.scrollIntoView({ block: 'nearest' });
  for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) o.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window }));
  o.click();
}
export async function pickCombo(el, want, free) {
  const input = el.matches('input,textarea') ? el : el.querySelector('input:not([type=hidden]),textarea');
  if (!input) {  // a button-like combobox: open it, then pick from the list
    press(el);
    const { opts, o } = await waitOptions(el, want, 4000);
    if (!o) throw new Error('option not found: ' + want + (opts.length ? '; options: ' + opts.slice(0, 10).map((x) => squash(x.innerText)).join(' | ') : ''));
    const text = squash(o.innerText); press(o); await sleep(300);
    return { selected: text };
  }
  input.scrollIntoView({ block: 'center' });
  press(input);
  setValue(input, want, true);
  let { opts, o } = await waitOptions(input, want, 4000, free);
  if (!o && !opts.length && input.id) {  // some pickers show nothing until their toggle opened the list
    const toggle = document.getElementById(input.id + '-toggle-button');
    if (toggle) { toggle.click(); ({ opts, o } = await waitOptions(input, want, 3000, free)); }
  }
  const key = (k) => input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: k, keyCode: k === 'Escape' ? 27 : 0 }));
  if (o) {
    const text = squash(o.innerText); press(o); await sleep(400);
    return { selected: text, value: clip(input.value, 80) };
  }
  if (!free) {
    key('Escape');
    throw new Error('option not found: ' + want + (opts.length ? '; options: ' + opts.slice(0, 10).map((x) => squash(x.innerText)).join(' | ') : '; no options shown') + ' (free=true keeps the typed text)');
  }
  key('Escape'); await sleep(200);
  input.dispatchEvent(new Event('change', { bubbles: true }));
  input.dispatchEvent(new FocusEvent('blur'));
  input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  await sleep(300);
  return { free: true, value: clip(input.value, 80) };
}

// Chains and `save` never press these; a plain click does, when Yarik explicitly asked to send.
export function looksLikeSend(el) {
  const t = squash(el.innerText || el.value || el.getAttribute('aria-label') || '').toLowerCase();
  if (/^(send|submit|wyślij|надіслати|відправити|отправить|відгукнутися|откликнуться|aplikuj|apply now|submit application|send application|send message)\b/.test(t)) return true;
  // «Add skill», «Add education», «+ Додати»: a submit button that adds an item to the form, the form stays unsent
  if (/^\+?\s*(add|додати|добавить|dodaj)\b/.test(t) && !/\b(application|cart|to basket|do koszyka)\b/.test(t)) return false;
  const submit = (el.tagName === 'BUTTON' && (el.getAttribute('type') || 'submit').toLowerCase() === 'submit' && el.form) ||
    (el.tagName === 'INPUT' && /^(submit|image)$/i.test(el.type));
  return !!submit && !/(next|continue|далі|далее|dalej|продовжити|продолжить|dalej)/.test(t);
}

// click / hover: a CSS selector (a snapshot ref [data-cb-ref=r12]) or the visible text of a button / link / tab
export function findTarget(selector, text) {
  let el = null;
  try { el = selector ? query(selector) : null; } catch (e) { el = null; }  // text, not a selector
  if (!el && (text || selector)) {
    const t = String(text || selector).toLowerCase();
    const cands = all('button, a, [role=button], [role=tab], [role=option], label, input[type=submit], input[type=button], summary').filter(visible);
    const txt = (e) => squash(e.innerText || e.value || e.getAttribute('aria-label')).toLowerCase();
    el = cands.find((e) => txt(e) === t) || cands.find((e) => txt(e).includes(t));
  }
  if (!el) throw new Error('not found: ' + (selector || text));
  return el;
}

export function snapshot() {
  const items = [];
  for (const el of all('input, textarea, select, button, a[href], [contenteditable=""], [contenteditable=true], [role=textbox], [role=button], [role=checkbox], [role=combobox], [role=option], label[for]')) {
    if (!visible(el) && !(el.type === 'file' || el.type === 'checkbox' || el.type === 'radio')) continue;
    if (el.type === 'hidden') continue;
    const tag = el.tagName.toLowerCase();
    const it = { ref: ref(el), tag };
    if (el.type && tag !== 'button') it.type = el.type;
    if (el.name) it.name = el.name;
    if (el.id) it.id = el.id;
    if (el.required) it.required = true;
    const text = (tag === 'a' || tag === 'button' || tag === 'label' || el.getAttribute('role')) ? clip(squash(el.innerText), 100) : '';
    if (text) it.text = text;
    if (['input', 'textarea', 'select'].includes(tag) || el.isContentEditable) {
      it.label = labelOf(el);
      if (el.type === 'checkbox' || el.type === 'radio') it.checked = el.checked;
      else if (el.type === 'file') it.files = el.files ? el.files.length : 0;
      else it.value = clip(valueOf(el), 80);
      if (tag === 'select') it.options = [...el.options].slice(0, 40).map((o) => o.text.trim());
      if (el.isContentEditable) it.editable = true;
    }
    if (tag === 'a') it.href = clip(el.href, 160);
    items.push(it);
    if (items.length >= 250) break;
  }
  const dialogs = [...document.querySelectorAll(NOTICE)].filter(visible).map((d) => clip(squash(d.innerText), 300));
  const frames = [...document.querySelectorAll('iframe')].filter(visible).map((f) => clip(f.src, 150));
  return { url: location.href, title: document.title, dialogs, frames, elements: items, text: document.body.innerText.replace(/\n{2,}/g, '\n').slice(0, 3000) };
}

export function fileField(selector) {
  if (selector) return findTarget(selector);
  const list = all('input[type=file]'), el = list.find((e) => /cv|resume|résumé|резюме|curriculum/i.test([e.name, e.id, e.accept, labelOf(e)].join(' '))) || list[0];
  if (!el) throw new Error('not found: input[type=file]');
  return el;
}
export async function upload(selector, path) {  // a file of data/cv, without the debugger; any other: real.js uploadFiles
  if (!/^cv[\\/]/.test(path || '')) throw new Error('upload: path must be under cv/');
  const el = fileField(selector);
  const data = Uint8Array.from(atob(await bg('file', { path })), (c) => c.charCodeAt(0));
  const name = path.split(/[\\/]/).pop();
  const dt = new DataTransfer();
  dt.items.add(new File([data], name, { type: name.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream' }));
  el.files = dt.files;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return { files: el.files.length, name, field: labelOf(el) };
}
