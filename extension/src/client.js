// A shared page's line to Claude: a runtime port to the worker (bg/link.js), which brings the commands and takes the results.
import { IS_TOP, S, alive, every, on, onStop, rand, sleep } from './core.js';
import { setStatus } from './badge.js';
import { acBegin, acEnd } from './cursor.js';
import { emit, flush, flushTyping, summary } from './events.js';
import { run } from './ops.js';

let port = null, said = '', unsent = [];
const post = (m) => { try { port.postMessage(m); return true; } catch (e) { return false; } };
const at = () => ({ url: location.href, title: document.title.slice(0, 150) });

export function connect() {
  if (port || !S.shared || !alive()) return;
  port = chrome.runtime.connect({ name: 'client' });
  port.onMessage.addListener((m) => {
    if (m.cmd) return take(m.cmd);
    if (m.status === 'offline') S.wasDown = true;
    else if (m.status === 'online' && S.wasDown) {  // the bridge (re)started: tell it where we are
      S.wasDown = false;
      if (IS_TOP) emit({ type: 'page', reason: 'reconnect', ...at(), summary: summary() });
    }
    if (!S.busy || m.status === 'offline') setStatus(m.status);
  });
  port.onDisconnect.addListener(() => {  // the worker was stopped: this wakes it again
    port = null;
    if (S.shared) setTimeout(connect, 300);
  });
  const a = at(); said = JSON.stringify(a);
  post({ hello: { frame: S.frame, page: S.page, ...a } });
  if (S.leaving) post({ leaving: true });
  for (const r of unsent.splice(0)) post({ result: r });
}
export function disconnect() { const p = port; port = null; if (p) p.disconnect(); }
onStop(disconnect);

// leaving: a navigation starts; the next commands wait for the new page
let back = null;
function leaving(ms) {
  S.leaving = true; post({ leaving: true });
  clearTimeout(back);
  back = setTimeout(() => { S.leaving = false; post({ leaving: false }); }, ms);  // runs only if the page stayed (navigation cancelled)
}

// Ops that only read run alongside (a 30 s screenshot or a slow eval holds up nothing); input ops run one at a time, in order.
const SIDE_OPS = /^(text|snapshot|probe|screenshot|script|wait|eval)$/;
let chain = Promise.resolve(), running = 0;
function take(cmd) {
  const p = chain.then(() => execute(cmd));
  if (!SIDE_OPS.test(cmd.op)) chain = p;
}
async function execute(cmd) {
  if (S.done.includes(cmd.id)) return;  // never run a command twice
  S.done.push(cmd.id); if (S.done.length > 200) S.done = S.done.slice(-100);
  const cursor = !running;  // a side op started while another runs leaves the agent cursor alone
  running++;
  S.busy = true; setStatus('busy', cmd.op);
  if (cursor) acBegin(cmd);
  const t0 = performance.now();
  let res;
  try { res = { id: cmd.id, ok: true, data: await run(cmd) }; } catch (e) { res = { id: cmd.id, ok: false, error: String((e && e.message) || e) }; }
  res.ms = Math.round(performance.now() - t0);  // time in the page: the bridge splits a slow answer into queued / page / back
  if (--running === 0) S.busy = false;
  if (cursor) acEnd(cmd, res.ok);
  const go = cmd.op === 'navigate' && res.ok;
  if (go) leaving(8000);
  if (!post({ result: res })) unsent.push(res);
  if (!running) setStatus(S.wasDown ? 'offline' : 'online');
  if (go) { if (cmd.reload) location.reload(); else location.href = cmd.url; }  // reload: also a hash URL (Gmail) loads again
  else if (cmd.op === 'click' && res.ok) await sleep(150);  // it may start a page load: the next command then goes to the new page
}

every(1000, () => { if (port && JSON.stringify(at()) !== said) { const a = at(); said = JSON.stringify(a); post({ at: a }); } });
on(window, 'beforeunload', () => { if (S.shared) leaving(3000); });
on(window, 'pagehide', () => { flushTyping(); flush(); S.leaving = true; });
on(window, 'pageshow', (e) => {
  if (!e.persisted) return;  // back/forward cache: the page is alive again, its port is not
  S.leaving = false; S.page = rand();
  if (!S.shared) return;
  disconnect(); connect();
  if (IS_TOP) emit({ type: 'page', reason: 'bfcache', ...at(), summary: summary() });
});
