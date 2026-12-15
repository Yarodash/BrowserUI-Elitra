// Page scripts: a copy of the server's (chrome.storage.local: `scripts` = {rev, list} without code, `code:<id>` each), put into a page one
// by one when they start. Their code runs in the page's own world through chrome.userScripts (past any CSP, as often as needed),
// which Yarik allows once: chrome://extensions → Elitra → «Разрешить пользовательские скрипты».
import { bridgeJson } from './net.js';

export const allowed = () => { try { chrome.userScripts.getScripts(); return true; } catch (e) { return false; } };
const NOT_ALLOWED = 'включи «Разрешить пользовательские скрипты» у расширения Elitra (chrome://extensions)';

let syncing = null;
export const knownRev = async () => (await chrome.storage.local.get({ scripts: { rev: '' } })).scripts.rev;
async function sync() {
  const d = await bridgeJson('GET', '/scripts', undefined, 15000);
  const old = await chrome.storage.local.get({ scripts: { rev: '', list: [] } });
  const put = {}, list = [];
  for (const { code, ...meta } of d.scripts) {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(code)));
    meta.ver = [...h.slice(0, 6)].map((x) => x.toString(16).padStart(2, '0')).join('');
    meta.scene = meta.scene === true || /^\s*\/\/\s*@scene\b/.test(code.slice(0, 300));
    put['code:' + meta.id] = code;
    list.push(meta);
  }
  await chrome.storage.local.set(put);  // the code first: a page reads the list and asks for the code
  await chrome.storage.local.set({ scripts: { rev: d.rev, list } });
  const gone = old.scripts.list.filter((s) => !put['code:' + s.id]).map((s) => 'code:' + s.id);
  if (gone.length) await chrome.storage.local.remove(gone);
}
// the server's revision is `rev` (undefined: ask it): copy the scripts when ours differs. -> true when the server answered
export function syncTo(rev) {
  syncing = syncing || (async () => {
    try {
      if (rev === undefined) rev = (await bridgeJson('GET', '/ping', undefined, 3000)).srev;
      if (await knownRev() !== rev) await sync();
      return true;
    } catch (e) { return false; } finally { syncing = null; }
  })();
  return syncing;
}

const exec = async (tabId, code, frameId = 0) => {
  if (!allowed()) throw new Error(NOT_ALLOWED);
  const [r] = await chrome.userScripts.execute({ target: { tabId, frameIds: [frameId] }, world: 'MAIN', injectImmediately: true, js: [{ code }] });
  return r && r.result;
};
// puts script `id` into the page's runner (runner.js, injected with the first one); the page starts it itself
export async function load(tabId, id) {
  const key = 'code:' + id, o = await chrome.storage.local.get(key);
  if (typeof o[key] !== 'string') throw new Error('нет скрипта ' + id);
  if (!allowed()) throw new Error(NOT_ALLOWED);
  await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', injectImmediately: true, files: ['runner.js'] });
  if (await exec(tabId, `window.__cbRunner.define(${JSON.stringify(id)}, async function (panel) {\n${o[key]}\n})`) !== 'ok') throw new Error('скрипт ' + id + ' не загрузился: ошибка синтаксиса');
}
// op eval: the value of an expression; code that is not one (statements) runs as a body, its `return` is the value.
// Chrome reports no error of the code itself, so it catches them; nothing back = it did not parse.
export async function evaluate(tabId, frameId, js) {
  const wrap = (body) => `(async () => { try { const v = await (async () => {${body}\n})(); let j; try { j = JSON.parse(JSON.stringify(v === undefined ? null : v)); } catch (e) { j = String(v); } return { ok: true, v: j }; } catch (e) { return { ok: false, e: String((e && e.message) || e) }; } })()`;
  const r = await exec(tabId, wrap(`return (\n${js}\n);`), frameId) || await exec(tabId, wrap('\n' + js), frameId);
  if (!r) throw new Error('eval: синтаксическая ошибка');
  if (!r.ok) throw new Error(r.e);
  return r.v;
}
