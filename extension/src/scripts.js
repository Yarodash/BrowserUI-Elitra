// Page scripts Claude saved for a site (the server keeps them in data/page-scripts/; MCP script_save). The worker holds a copy with the
// code; here are their list, state and settings. A script's code is the body of `async function (panel)`; it may return a function
// that stops it (or {stop}, {dispose, update}). It runs in the page's own world: the worker puts its code into the page's runner
// (../runner.js) when it first starts, then we talk to the runner with CustomEvents (strings cross between the worlds).
import { ELITRA_ID, IS_FILE, IS_TOP, S, alive, clip, on, onStop } from './core.js';
import { bg, kvChanged, kvGet, kvSet, onKv } from './rpc.js';
import { render } from './badge.js';
import { cmdApi, flash } from './share.js';

// `match` is a list of hosts (with their subdomains); 'file' = local files, '*' = every site including local files
const hostMatches = (p, h) => p === '*' || (p === 'file' ? IS_FILE : (!IS_FILE && (h === p || h.endsWith('.' + p))));
// the console runs on every site, whatever its stored match / auto say, but only in a tab where it has been opened (console.js)
export const myScripts = () => kvGet('scripts').list.map((s) => (s.id === ELITRA_ID ? { ...s, match: ['*'], auto: S.console } : s))
  .filter((s) => (s.match || []).some((p) => hostMatches(p, location.hostname.toLowerCase())));
const byId = (id) => myScripts().find((s) => s.id === id);

// ver: the version of each script's code the page's runner has; live: values the running script showed with panel.set (not kept);
// notes: its last notes (op probe); waiters: who waits for a state; loading: starts on their way to the page
export const PS = { ver: {}, state: {}, live: {}, err: {}, notes: {}, waiters: {}, loading: new Set(), auto: null, reconciling: Promise.resolve() };
export const isActive = (id) => PS.state[id] === 'running' || PS.state[id] === 'starting';

// ---- the static `css` of a script is on the page while it is «авто» or running: from the stored copy, before the first paint
const EARLY = new Map();  // script id -> its <style>
onStop(() => { for (const st of EARLY.values()) st.remove(); });
export function addStyle(css) {
  const st = document.createElement('style');
  st.textContent = css;
  (document.head || document.documentElement).appendChild(st);
  return st;
}
export function syncCss() {
  const want = new Map(myScripts().filter((s) => s.css && (s.auto || isActive(s.id))).map((s) => [s.id, s.css]));
  for (const [id, st] of EARLY) if (!want.has(id)) { st.remove(); EARLY.delete(id); }
  for (const [id, css] of want) {
    const st = EARLY.get(id);
    if (st && st.isConnected) { if (st.textContent !== css) st.textContent = css; } else EARLY.set(id, addStyle(css));
  }
}

// ---- keeping up with the server, always in place, never by a reload
export async function syncScripts() {  // ask the server now; resolves when what changed is applied here
  await bg('sync').catch(() => {});
  kvChanged({ scripts: { newValue: (await chrome.storage.local.get({ scripts: kvGet('scripts') })).scripts } }, 'local');
  await PS.reconciling;
}
async function reconcile() {
  const list = myScripts();
  render();
  for (const id of Object.keys(PS.ver)) if (isActive(id) && !list.some((s) => s.id === id)) scriptAction(id, 'stop');  // removed
  await Promise.all(list.map(async (s) => {
    if (isActive(s.id) && PS.ver[s.id] !== s.ver) {  // new code of a running script: hot-swapped (a scene keeps its look, docs/SCENES.md)
      const m = await scriptAction(s.id, 'hot');
      if (m.state === 'error') flash(`«${s.name}» (новый код): ` + clip(m.error, 100));
    } else if (s.auto && PS.auto && !PS.auto.has(s.id)) autoRun(s);  // became «авто», or is new
  }));
}
function autoRun(s) {  // once per page load
  PS.auto.add(s.id);
  scriptAction(s.id, 'run').then((m) => { if (m.state === 'error' && !S.noScripts && !/^скрипт:/.test(S.note)) flash(`«${s.name}»: ` + clip(m.error, 100)); });
}
export function startScripts() {
  PS.auto = new Set();
  send({ action: 'report' });  // scripts that already run here (the extension was reloaded under an open page)
  for (const s of myScripts()) if (isActive(s.id)) PS.auto.add(s.id); else if (s.auto) autoRun(s);
}

// ---- settings of the widgets: {scriptId: {name: value}}
export const widgetsOf = (s) => (Array.isArray(s.widgets) && s.widgets.length ? s.widgets : [{ type: 'mode' }]);
export function scriptValues(s) {
  const v = {};
  for (const w of widgetsOf(s)) if (w.value && w.default !== undefined) v[w.value] = w.default;
  return Object.assign(v, kvGet('values')[s.id]);
}
function saveValue(s, name, value) {
  if (!widgetsOf(s).some((w) => w.value === name && ['slider', 'toggle', 'select'].includes(w.type))) return;
  const all = kvGet('values');
  kvSet('values', { ...all, [s.id]: { ...all[s.id], [name]: value } });
}
export function setSetting(s, name, value, quiet) {  // a widget changed a setting: keep it, tell the running script
  saveValue(s, name, value);
  if (PS.live[s.id]) delete PS.live[s.id][name];
  if (isActive(s.id)) send({ id: s.id, action: 'value', name, value });
  if (!quiet) render();
}
async function setAuto(s, auto) {
  const r = await cmdApi({ op: 'script_auto', id: s.id, auto });
  if (!r.ok) { flash('не вышло: ' + clip(r.error, 80)); return false; }
  if (PS.auto) PS.auto.add(s.id);  // setMode starts it itself
  await syncScripts();
  return true;
}
// the mode of a script: off (stopped, no auto-run), on (running on this page only), auto (runs on every load)
export const modeOf = (s) => (s.auto ? 'auto' : isActive(s.id) ? 'on' : 'off');
export async function setMode(s, mode) {
  if ((mode === 'auto') !== !!s.auto && !(await setAuto(s, mode === 'auto'))) return;
  if ((mode !== 'off') !== isActive(s.id)) await runOrStop(s, mode === 'off' ? 'stop' : 'run');
  flash(`«${s.name}»: ` + { off: 'выключен', on: 'включён на этой странице', auto: 'включён и запускается сам' }[mode]);
}
async function runOrStop(s, action) {
  const m = await scriptAction(s.id, action);
  if (m.state === 'error' && !/^скрипт:/.test(S.note)) flash('не вышло: ' + clip(m.error, 100));
  return m;
}
export async function doAction(s, what) {
  const running = isActive(s.id);
  if (what === 'toggle') what = running ? 'stop' : 'run';
  if (what === 'stop' && s.auto) return setMode(s, 'off');  // a stop that auto-run would undo on the next load
  if (what === 'run' || what === 'stop') return runOrStop(s, what);
  if (what === 'auto') {
    if (await setAuto(s, !s.auto)) flash(`«${s.name}»: автозапуск ${s.auto ? 'выключен' : 'включён'}`);
    return;
  }
  if (!running) {  // an action of the script: start it first
    const m = await scriptAction(s.id, 'run');
    if (m.state !== 'running') return m.state === 'error' ? null : flash(`«${s.name}» не ждёт команд`);
  }
  send({ id: s.id, action: 'do', name: what });
}

// ---- the page's runner
const send = (a) => document.dispatchEvent(new CustomEvent('cb-script-run', { detail: JSON.stringify(a) }));
// run / stop / hot-swap one script; resolves to {id, state: running | done | stopped | error | starting, error}.
// wait: ms to wait for its setup (after it: {state: 'starting'}, it goes on); early: resolve as soon as the setup has started
export function scriptAction(id, action, { wait = 8000, early = false } = {}) {
  return new Promise((resolve) => {
    const s = byId(id);
    const fail = (error) => { const m = { id, state: 'error', error }; onState(m); resolve(m); };
    if (!s && action !== 'stop') return fail('нет такого скрипта для этого сайта');
    if (action === 'stop' && !PS.ver[id]) return resolve({ id, state: 'stopped' });
    const w = (m) => {
      if (m.state === 'starting' && !early) return false;
      clearTimeout(timer); resolve(m); return true;
    };
    const timer = setTimeout(() => {
      PS.waiters[id] = (PS.waiters[id] || []).filter((x) => x !== w);
      resolve(PS.state[id] === 'starting' ? { id, state: 'starting' } : { id, state: 'error', error: `скрипт не ответил за ${Math.round(wait / 1000)} с` });
    }, Math.max(wait, early ? 3000 : 0));
    (PS.waiters[id] = PS.waiters[id] || []).push(w);
    if (action === 'run' && PS.loading.has(id)) return;  // it is starting already: only wait for it
    (async () => {
      PS.loading.add(id);
      if (action !== 'stop' && PS.ver[id] !== s.ver) { await bg('load', { id }); PS.ver[id] = s.ver; }
      if (S.noScripts) { S.noScripts = false; render(); }
      send({ id, action, ver: s && s.ver, values: s ? scriptValues(s) : {}, scene: !!(s && s.scene), keep: !!(s && s.css) });
    })().catch((e) => {
      if (/пользовательские скрипты/.test(e.message)) S.noScripts = true;  // the badge says what to do
      onState({ id, state: 'error', error: e.message });
    }).finally(() => PS.loading.delete(id));
  });
}
let live = null;  // while a script runs here the worker hears of new code at once (bg/link.js)
function keepLive() {
  if (live || !alive() || !Object.keys(PS.state).some(isActive)) return;
  live = chrome.runtime.connect({ name: 'live' });
  live.onDisconnect.addListener(() => { live = null; setTimeout(keepLive, 500); });
}
function onState(m) {
  if (!m.id) return;
  if (m.ver) PS.ver[m.id] = m.ver;  // report
  if (m.flash) { const n = PS.notes[m.id] = PS.notes[m.id] || []; n.push(clip(m.flash, 300)); if (n.length > 5) n.shift(); return flash(clip(m.flash, 140)); }
  if (m.set && typeof m.set === 'object') {  // panel.set from the running script
    const s = byId(m.id);
    PS.live[m.id] = Object.assign(PS.live[m.id] || {}, m.set);
    if (s) for (const [k, v] of Object.entries(m.set)) saveValue(s, k, v);
    return render();
  }
  PS.state[m.id] = m.state;
  keepLive();
  if (m.state === 'error') PS.err[m.id] = String(m.error || ''); else if (m.state !== 'starting') delete PS.err[m.id];
  if (!isActive(m.id)) delete PS.live[m.id];
  if (PS.waiters[m.id]) PS.waiters[m.id] = PS.waiters[m.id].filter((w) => !w(m));
  if (m.id === ELITRA_ID && m.state !== 'starting') bg('keep', { present: m.state === 'running' }).catch(() => {});
  if (m.state === 'error' && !S.noScripts) flash('скрипт: ' + clip(m.error, 100));
  render();
}

if (IS_TOP) {
  onKv('scripts', () => { PS.reconciling = PS.reconciling.then(reconcile, reconcile); });
  onKv('values', render);
  const detail = (fn) => (e) => { let m; try { m = JSON.parse(e.detail); } catch (_) { return; } if (m) fn(m); };
  on(document, 'cb-script-state', detail(onState));
  // panel.fetch: only for a script that runs here, only to http://127.0.0.1:<port>/ and never to the bridge (the worker checks it), so a
  // page cannot reach other things through us. A site script (any but the console) may call back into Elitra / Claude only from a
  // tab bound to a session (🔗): the bound session rides along as X-Claude-Bind.
  on(document, 'cb-script-fetch', detail(async (m) => {
    const reply = (o) => document.dispatchEvent(new CustomEvent('cb-script-fetch-result', { detail: JSON.stringify({ rid: m.rid, ...o }) }));
    if (!isActive(m.id) || !byId(m.id)) return reply({ error: 'panel.fetch: the script is not running on this page' });
    const own = m.id === ELITRA_ID;
    if (!own && !S.bind) return reply({ error: 'panel.fetch: вкладка не подвязана к консоли (🔗): скрипт сайта не может обращаться к Elitra / Claude' });
    const headers = { 'X-Claude-Page-Script': String(m.id), ...(own ? {} : { 'X-Claude-Tab': S.tab, 'X-Claude-Bind': S.bind.id || 'main' }) };
    try { reply(await bg('local', { url: String(m.url), method: m.method, body: m.body, headers })); } catch (e) { reply({ error: 'panel.fetch: ' + e.message }); }
  }));
}
