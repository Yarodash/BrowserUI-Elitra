// Sharing the tab with Claude, its session (binding), «▸ Claude» and the menu «Консоль ▾».
import { IS_TOP, S, clip, on } from './core.js';
import { api, bg, kvGet, kvSet } from './rpc.js';
import { el, publishState, render, setStatus, shadow } from './badge.js';
import { connect, disconnect } from './client.js';
import { openConsole } from './console.js';
import { emit, flush, observer, summary } from './events.js';

let menu = null;
export function startShared(reason, from) {
  S.shared = true; S.wasDown = false;
  observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['open', 'aria-hidden'] });
  if (IS_TOP) emit(Object.assign({ type: /^(share|child)$/.test(reason) ? 'share' : 'page', reason, url: location.href, title: document.title, summary: summary() }, from ? { from } : {}));
  else emit({ type: 'page', reason: 'frame', url: location.href, title: document.title });
  setStatus('connecting');
  connect();
}
export function stopShared() {
  S.shared = false;
  observer.disconnect();
  disconnect();
  setStatus('off');
}
export async function toggleShare(e) {
  if (e && e.isTrusted === false) return;
  if (!S.shared) { await bg('share', { on: true }); startShared('share'); return; }
  const prev = S.bind;
  emit({ type: 'unshare', url: location.href }); await flush();
  await bg('share', { on: false });  // «Забрать» = no session is bound any more
  S.bind = null;
  stopShared();
  releaseTab(prev, 'доступ к вкладке забран');
}

// ---- the tab's session
// Every browser tab has its own binding: the Claude session responsible for it, {id, label} (id '' = the main one), or none. The worker
// keeps it; it is published on <html> as data-cb-bind for the console, whose 🔗 button (cb-connect / cb-unbind) and the badge menu set it.
// Bound = the tab is shared, that session got «чекни вкладку tXXXX» (it then watches the tab) and only it may work here: the bridge
// learns the binding from every poll and at once from the `bind` event. A session that loses the tab gets «отпусти вкладку tXXXX»
// (mcp/tab_events.py). A tab opened from this one, by a click, is bound to the same session (bg/tabs.js inherit); one Claude opens (op open) to the session that did.
async function saveBind(b) {
  S.bind = b;
  await bg('bind', { bind: b });
  publishState();
  if (S.shared) { emit({ type: 'bind', session: b ? b.id : '', label: b ? b.label : '', url: location.href }); await flush(); }
}
function releaseTab(prev, why) {  // the session that had this tab lets it go
  if (prev && prev.id && S.tab) elitra('POST', '/api/send', { origin: prev.id, text: `отпусти вкладку ${S.tab} (${why})` }, 8000);
}
async function bindTo(id, label) {  // id '' = the main one (share only); -> false when the session was not told
  if (!S.shared) await toggleShare();
  await flush();
  if (id && !(await elitra('POST', '/api/send', { origin: id, text: `чекни вкладку ${S.tab} (${location.href})` }, 8000))) return false;
  const prev = S.bind;
  await saveBind({ id, label });
  if (prev && prev.id !== id) releaseTab(prev, 'за неё теперь отвечает ' + (label || 'другая сессия'));
  return true;
}
async function connectOrigin(o) {  // a click on a session in the menu
  closeMenu();
  const label = o.label || o.folder || o.name || o.id;
  // the console views that session too; if it is not loaded it reads these when it starts (a string detail crosses the worlds)
  try { sessionStorage.setItem('elitra-origin', o.id); sessionStorage.setItem('elitra-origin-label', label); } catch (e) { /* storage off */ }
  document.documentElement.setAttribute('data-cb-origin', o.id);
  window.dispatchEvent(new CustomEvent('cb-origin', { detail: JSON.stringify({ id: o.id }) }));
  flash('подключаю к ' + clip(label, 24) + '…');
  const ok = await bindTo(o.id, label).catch(() => false);
  flash(ok ? 'подключено к ' + clip(label, 24) : 'Elitra не ответил');
}
// the console's «Привязать» (cb-connect, detail = JSON {id, label}) and «Отвязать» (cb-unbind). Page JS can fire these too, so they count
// only within 5 s of a real click / key press (a page cannot fake those).
if (IS_TOP) {
  let lastTrusted = 0;
  for (const t of ['pointerdown', 'mousedown', 'click', 'keydown']) on(window, t, (e) => { if (e.isTrusted) lastTrusted = Date.now(); }, true);
  const asked = (name, fn) => on(window, name, async (e) => {
    const answer = (o) => window.dispatchEvent(new CustomEvent(name + '-result', { detail: JSON.stringify(o) }));
    if (Date.now() - lastTrusted > 5000) return answer({ ok: false, error: 'needs a click' });
    try { answer({ ok: await fn(e), tab: S.tab }); } catch (err) { answer({ ok: false, error: String((err && err.message) || err) }); }
  });
  asked('cb-connect', (e) => {
    const d = JSON.parse(e.detail), id = d.id == null ? '' : String(d.id);
    return bindTo(id === 'main' ? '' : id, clip(String(d.label || ''), 60));
  });
  asked('cb-unbind', async () => {  // no session is responsible and Claude no longer sees the tab (= «Забрать»)
    if (S.shared) await toggleShare();
    return true;
  });
}

// ---- «▸ Claude»: the bridge starts `claude --continue "<check tab …>"` in a bound folder (data/launchers.json) as a session of the terminal
// host, shown by the console. Only the tab id goes along. The host unavailable: the note says why and offers «открыть в окне терминала».
export const cmdApi = async (body) => (await api('POST', '/cmd', body)) || { ok: false, error: 'мост выключен' };
const elitra = async (method, path, data, timeout = 4000) => {
  try {
    const r = await bg('local', { method, url: 'elitra:' + path, body: data && JSON.stringify(data), headers: { 'X-Claude-Page-Script': '1' }, timeout });
    return r.status === 200 ? JSON.parse(r.text) : null;
  } catch (e) { return null; }
};
export function flash(text, action, ms = action ? 30000 : 7000) {  // action {label, tip, fn}: a button next to the note
  S.note = text; S.noteAction = action || null; render();
  clearTimeout(S.noteTimer); S.noteTimer = setTimeout(() => { S.note = ''; S.noteAction = null; render(); }, ms);
}
async function launch(item, inWindow = false) {
  closeMenu();
  if (!S.shared) await toggleShare();
  await flush();
  flash(inWindow ? 'открываю окно терминала…' : 'запускаю Claude…');
  const r = await cmdApi({ op: 'launch', id: item.id, tab: S.tab, window: inWindow });
  if (!r.ok) {
    flash('не вышло: ' + clip(r.error, 120), r.can_window && !inWindow ? { label: 'открыть в окне терминала', tip: 'Запустить Claude в отдельном окне Windows Terminal, без консоли Elitra', fn: () => launch(item, true) } : null);
    if (/no launcher/.test(r.error || '')) { kvSet('launcher', null); openMenu(); }
    return;
  }
  kvSet('launcher', { id: item.id, label: item.label });
  flash('Claude запущен: ' + item.label + (r.continue ? ' (--continue)' : '') + (r.window ? ', в окне терминала' : ', в консоли Elitra'));
  if (r.term && r.term.id) {  // the console shows the new terminal: Claude's start questions wait for Enter there
    await openConsole();
    document.dispatchEvent(new CustomEvent('cb-term-open', { detail: JSON.stringify({ id: r.term.id }) }));
  }
  if (S.bind) { const prev = S.bind; await saveBind(null); releaseTab(prev, 'её отдали новому Claude: ▸ Claude'); }  // the new Claude works with this tab
}
export function quickLaunch(e) {
  if (e && e.isTrusted === false) return;
  const last = kvGet('launcher');
  if (last) launch(last); else openMenu();
}

// ---- «Консоль ▾»: the live Claude sessions, to bind the tab to one. Shows at once what it showed last time and refreshes in place
export const menuOpen = () => !!menu;
export function closeMenu() { if (menu) { menu.remove(); menu = null; } }
let fetching = null;
export function fetchMenuData() {  // also on hover, ahead of the click
  fetching = fetching || elitra('GET', '/api/origins').then((org) => { if (org) kvSet('menu', org); }).finally(() => { fetching = null; });
  return fetching;
}
export async function openMenu(e) {
  if (e && e.isTrusted === false) return;
  if (menu) return closeMenu();
  const m = menu = el('div', 'position:absolute;right:0;bottom:calc(100% + 6px);min-width:240px;max-width:420px;max-height:70vh;overflow:auto;background:#24292f;color:#fff;border-radius:7px;padding:6px;box-shadow:0 3px 12px rgba(0,0,0,.45);font:12px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;');
  shadow.appendChild(m);
  const fill = () => {
    if (menu !== m) return;
    const origins = (kvGet('menu') || {}).origins || [];
    m.replaceChildren(el('div', 'opacity:.7;padding:2px 4px 4px;', origins.length ? 'Подключить вкладку к открытой консоли:' : 'Нет открытых консолей Claude'));
    for (const o of origins) {
      const row = el('div', 'display:flex;align-items:center;gap:6px;padding:3px 4px;border-radius:4px;cursor:pointer;');
      row.title = [o.cwd, o.channel && 'канал: ' + o.channel, o.live ? 'активна' : 'не активна'].filter(Boolean).join('\n');
      const dot = el('span', 'flex:none;width:8px;height:8px;border-radius:50%;background:' + (o.live ? '#3fb950' : '#6e7681') + ';');
      if (o.live) { dot.className = 'cbdot'; dot.style.boxShadow = '0 0 6px 1px #3fb950'; }
      row.append(dot, el('span', 'flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' + (o.live ? '' : 'opacity:.6;'), clip(o.label || o.folder || o.name || o.id, 28) + (o.title ? ' · ' + clip(o.title, 44) : '')));
      row.addEventListener('mouseenter', () => { row.style.background = 'rgba(255,255,255,.12)'; });
      row.addEventListener('mouseleave', () => { row.style.background = ''; });
      row.addEventListener('click', (ev) => { if (ev.isTrusted) connectOrigin(o); });
      m.appendChild(row);
    }
  };
  fill();
  await fetchMenuData();
  fill();
}
