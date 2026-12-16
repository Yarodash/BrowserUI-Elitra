// Frames of the page. The worker tells every frame of a tab whether it is shared; only frames with a form talk to the bridge (not ads, not
// trackers). Between the frames themselves: right Ctrl (console.js) and panel.frame, a page script driving the player in an iframe.
import { IS_TOP, S, on, sleep, stopped } from './core.js';
import { keyFromFrame } from './console.js';
import { all } from './dom.js';
import { mediaOp } from './media.js';
import { bg } from './rpc.js';
import { isActive } from './scripts.js';
import { startShared, stopShared } from './share.js';

let wanted = false;
const useful = () => window.innerWidth * window.innerHeight >= 30000 &&
  !!document.querySelector('input:not([type=hidden]),textarea,select,button,[contenteditable=""],[contenteditable=true]');
export async function frameState({ tab, shared }) {
  S.tab = tab; wanted = shared;
  if (!shared) { if (S.shared) stopShared(); return; }
  while (wanted && !S.shared && !stopped()) {
    if (useful()) return startShared('frame');
    await sleep(2000);
  }
}
export function joinNow() { if (wanted && !S.shared && document.querySelector('[data-cb-ref]')) startShared('frame'); }  // op tree gave refs to a small frame: they must work, too

// panel.frame: the command goes to that one iframe with KEY, a secret the frames got from us (the top page never sees messages sent to
// its child frames); only for a script that runs here
const KEY = IS_TOP ? crypto.randomUUID() : '';
let parentKey = '';
const replies = {};
function ownFrame(w) {  // a window nested (at any depth) in this top page
  try { for (let i = 0; w && i < 12; i++) { if (w === window) return true; if (w === w.parent) return false; w = w.parent; } } catch (_) { /* ignore */ }
  return false;
}
// where a frame lies in its parent: the worker asks the frame (token), the frame its parent, the parent tells the worker (bg/input.js toTop)
export const frameAt = (token) => window.parent.postMessage({ cbBridge: 1, kind: 'at', token }, '*');
function tellAt(e) {
  const f = all('iframe,frame,object,embed').find((x) => x.contentWindow === e.source);
  if (!f) return;
  const r = f.getBoundingClientRect(), cs = getComputedStyle(f);
  bg('frameAt', { token: String(e.data.token), x: r.left + f.clientLeft + parseFloat(cs.paddingLeft), y: r.top + f.clientTop + parseFloat(cs.paddingTop) }).catch(() => {});
}
on(window, 'message', (e) => {
  const d = e.data;
  if (!d || d.cbBridge !== 1) return;
  if (d.kind === 'at' && e.source) return tellAt(e);
  if (!IS_TOP) {
    if (d.kind === 'key' && (e.source === window.parent || e.source === window.top)) parentKey = d.key;
    if (d.kind === 'media' && parentKey && d.key === parentKey && e.source === window.parent) mediaOp(d);
    return;
  }
  if (d.kind === 'hello' && e.source) e.source.postMessage({ cbBridge: 1, kind: 'key', key: KEY }, '*');
  if (d.kind === 'console-key' && e.source !== window && ownFrame(e.source)) keyFromFrame();
  if (d.kind === 'media-r' && d.key === KEY && replies[d.rid] && e.source === replies[d.rid].win) {
    const { reply } = replies[d.rid]; delete replies[d.rid];
    reply(d.error ? { error: String(d.error) } : { r: d.r });
  }
});
if (!IS_TOP) window.top.postMessage({ cbBridge: 1, kind: 'hello' }, '*');
else on(document, 'cb-script-frame', (e) => {
  let m; try { m = JSON.parse(e.detail); } catch (_) { return; }
  const reply = (o) => document.dispatchEvent(new CustomEvent('cb-script-frame-result', { detail: JSON.stringify({ rid: m.rid, ...o }) }));
  if (!isActive(m.id)) return reply({ error: 'panel.frame: the script is not running on this page' });
  let f = null; try { f = document.querySelector(m.sel); } catch (_) { /* bad selector */ }
  if (!f || f.tagName !== 'IFRAME' || !f.contentWindow) return reply({ error: 'panel.frame: no such iframe' });
  replies[m.rid] = { win: f.contentWindow, reply };
  setTimeout(() => { delete replies[m.rid]; }, 5000);
  f.contentWindow.postMessage({ cbBridge: 1, kind: 'media', key: KEY, rid: m.rid, op: m.op, arg: m.arg }, '*');
});
