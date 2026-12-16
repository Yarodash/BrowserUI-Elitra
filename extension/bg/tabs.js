// What the extension knows about each browser tab: {id: 't…' (Claude's name for it), shared, bind: {id, label} | null, view (the console's
// place and look), console (it was opened here), from (the tab it was opened from), reason}. Kept in chrome.storage.local so a
// reload of the extension does not end the sharing; a browser start clears it (tab numbers are new then).
const tabs = new Map();
const rand = () => Math.random().toString(36).slice(2, 8);

// Cold start of the worker. storage.session still has our mark: it only slept. No mark: the browser started (onStartup) or the
// extension was installed / reloaded (onInstalled); neither said within 1 s (it was switched on again): start clean.
let cold;
const started = new Promise((r) => { cold = r; });
chrome.runtime.onStartup.addListener(() => cold('browser'));
chrome.runtime.onInstalled.addListener(() => cold('extension'));
export const ready = (async () => {
  const { awake } = await chrome.storage.session.get('awake');
  const why = awake ? 'awake' : await Promise.race([started, new Promise((r) => setTimeout(r, 1000, 'unknown'))]);
  if (why === 'awake' || why === 'extension') {
    const open = new Set((await chrome.tabs.query({})).map((t) => t.id));
    const { tabs: saved } = await chrome.storage.local.get({ tabs: {} });
    for (const [k, v] of Object.entries(saved)) if (open.has(Number(k)) && !tabs.has(Number(k))) tabs.set(Number(k), v);
  }
  await chrome.storage.session.set({ awake: 1 });
  save();
})();

let saving = null;
export function save() {  // one write for a burst of changes
  saving = saving || Promise.resolve().then(() => { saving = null; return chrome.storage.local.set({ tabs: Object.fromEntries(tabs) }); }).catch(() => {});
  return saving;
}
export const get = (tabId) => tabs.get(tabId) || null;
export function ensure(tabId) {
  let t = tabs.get(tabId);
  if (!t) { t = { id: 't' + rand(), shared: false, bind: null, view: null, console: false }; tabs.set(tabId, t); save(); }
  return t;
}
const bindFns = [];
export const onBind = (fn) => bindFns.push(fn);  // fn(tabId): its session may have changed
export function update(tabId, patch) {
  const t = Object.assign(ensure(tabId), patch);
  save();
  if ('bind' in patch) for (const fn of bindFns) fn(tabId);
  return t;
}
export const all = () => [...tabs];
export const byName = (name) => { for (const [k, v] of tabs) if (v.id === name) return k; return null; };

// A tab opened from another one takes its sharing, its session and the console's view; not the console itself.
export function inherit(fromId, tabId, reason) {
  const p = tabs.get(fromId);
  if (!p) return;
  update(tabId, { view: p.view ? structuredClone(p.view) : null, ...(p.shared ? { shared: true, bind: p.bind ? { ...p.bind } : null, reason, from: p.id } : {}) });
}
// Chrome itself says which tab a new one was opened from: links (also rel=noopener, middle / Ctrl click, the context menu) and
// window.open, from any frame. Ctrl+T, a typed address and a bookmark do not fire it (tabs.onCreated's openerTabId would).
chrome.webNavigation.onCreatedNavigationTarget.addListener(async (d) => { await ready; inherit(d.sourceTabId, d.tabId, 'child'); });
chrome.tabs.onReplaced.addListener(async (added, removed) => {
  await ready;
  if (tabs.has(removed)) { tabs.set(added, tabs.get(removed)); tabs.delete(removed); save(); }
});
const goneFns = [];
export const onGone = (fn) => goneFns.push(fn);
chrome.tabs.onRemoved.addListener(async (tabId) => {
  await ready;
  const t = tabs.get(tabId);
  if (!t) return;
  tabs.delete(tabId); save();
  for (const fn of goneFns) fn(tabId, t);
});
