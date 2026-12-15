// The way out of the page: everything goes through the extension's service worker (bg/), which alone talks to the servers on 127.0.0.1.
import { alive } from './core.js';

// -> the worker's answer; throws its error
export async function bg(cmd, args) {
  if (!alive()) throw new Error('расширение перезагружено: обнови страницу');
  const r = await chrome.runtime.sendMessage(Object.assign({ cmd }, args));
  if (!r) throw new Error('расширение не ответило');
  if (!r.ok) throw new Error(r.error);
  return r.data;
}
// one request to the bridge -> its JSON answer, null when it is down or refused
export const api = (method, path, data, timeout = 15000) => bg('bridge', { method, path, data, timeout }).catch(() => null);

// Small settings common to all tabs (chrome.storage.local), read at once from memory after loadKv():
//   scripts {rev, list}: the page scripts without their code; css {host: css} (op css); values {scriptId: {name: value}} (widgets);
//   console: the console's shared settings + last choice; glow: the agent cursor; launcher: the last «▸ Claude» folder; menu: the last menu lists
const DEFAULTS = { scripts: { rev: '', list: [] }, css: {}, values: {}, console: {}, glow: true, launcher: null, menu: null };
const kv = Object.assign({}, DEFAULTS), watchers = [];
export const loadKv = async () => { Object.assign(kv, await chrome.storage.local.get(DEFAULTS)); };
export const kvGet = (k) => kv[k];
export const kvSet = (k, v) => { kv[k] = v; return chrome.storage.local.set({ [k]: v }).catch(() => {}); };
export const onKv = (k, fn) => { watchers.push([k, fn]); };
export const kvChanged = (changes, area) => {
  if (area !== 'local') return;
  for (const [k, c] of Object.entries(changes)) {
    if (!(k in DEFAULTS)) continue;
    const v = c.newValue === undefined ? DEFAULTS[k] : c.newValue;
    if (JSON.stringify(v) === JSON.stringify(kv[k])) continue;  // our own write
    kv[k] = v;
    for (const [key, fn] of watchers) if (key === k) fn(v);
  }
};
