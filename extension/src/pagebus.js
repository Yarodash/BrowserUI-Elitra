// What the console in the page asks of the extension, with window.postMessage (browser/term.js, ui/App.jsx):
//   {__elitra: 'req', id, cmd: hello | list | activate {tabId} | reload} -> {__elitra: 'res', id, ok, data | error}
//   {__elitra: 'term', op: open {port, session, scrollback} | send {raw} | close, cid} -> {__elitra: 'term-ev', cid, ev: open | msg | close, raw?, reason?}
//   pushed: {__elitra: 'tabs-changed'}; once at start {__elitra: 'res', id: null, ok: true, data: {version, announce: true}}
// Everything but hello only while the console really runs here: a stray site script must not read the tab list.
import { IS_TOP, on } from './core.js';
import { bg } from './rpc.js';
import { consoleLoaded } from './console.js';

const ORIGIN = location.origin && location.origin !== 'null' ? location.origin : '*';
const post = (kind, m) => window.postMessage({ __elitra: kind, ...m }, ORIGIN);
const NO = 'нет консоли на странице';
const terms = new Map();  // cid -> runtime port; the worker holds the WebSocket (bg/term.js)
const termEv = (cid, o) => post('term-ev', { cid, ...o });

export const tabsChanged = () => post('tabs-changed', {});
export function announce() { post('res', { id: null, ok: true, data: { version: chrome.runtime.getManifest().version, announce: true } }); }

if (IS_TOP) on(window, 'message', async (e) => {
  const d = e.data;
  if (e.source !== window || !d) return;
  if (d.__elitra === 'req' && /^(hello|list|activate|reload)$/.test(d.cmd)) {
    try {
      if (d.cmd !== 'hello' && !consoleLoaded()) throw new Error(NO);
      post('res', { id: d.id, ok: true, data: await bg(d.cmd, d.cmd === 'activate' ? { tabId: d.tabId } : {}) });
    } catch (err) { post('res', { id: d.id, ok: false, error: err.message }); }
  }
  if (d.__elitra !== 'term' || typeof d.cid !== 'string' || !d.cid || d.cid.length > 64) return;
  const port = terms.get(d.cid);
  if (d.op === 'open' && !port) {
    if (!consoleLoaded()) return termEv(d.cid, { ev: 'close', reason: NO });
    const p = chrome.runtime.connect({ name: 'term' });
    terms.set(d.cid, p);
    const end = (reason) => { if (terms.get(d.cid) === p) { terms.delete(d.cid); termEv(d.cid, { ev: 'close', reason }); } };
    p.onMessage.addListener((m) => { if (m.ev === 'close') end(m.reason); else termEv(d.cid, m); });
    p.onDisconnect.addListener(() => end('расширение отключилось'));  // the page opens it again
    p.postMessage({ op: 'open', port: d.port, session: d.session, scrollback: d.scrollback });
  } else if (d.op === 'send' && port && typeof d.raw === 'string') port.postMessage({ op: 'send', raw: d.raw });
  else if (d.op === 'close' && port) { terms.delete(d.cid); port.disconnect(); }
});
