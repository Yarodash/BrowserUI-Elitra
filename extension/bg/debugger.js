// chrome.debugger for the whole extension: Chrome attaches an extension to a tab only once, so its users (screenshots: capture.js, waking
// bound tabs: awake.js) share the session. hold(tabId, who) attaches for the first one, release(tabId, who) detaches after the last.
// paint(tabId, who, on): a tab nobody sees goes on drawing. Chrome gives a page whose frames are shown nowhere one frame a second; a tiny
// screencast takes them all. Its pictures are not wanted: without an answer (screencastFrameAck) Chrome sends two and goes on drawing.
const holders = new Map(), painters = new Map();  // tabId -> who
let last = Date.now();  // the last detach; an extension that was reloaded had its own
export const quiet = () => !holders.size && Date.now() - last > 7000;  // no bar of ours is on the screen (it stays 5 s after the detach)
let turn = Promise.resolve();
const inTurn = (fn) => { const p = turn.then(fn); turn = p.catch(() => {}); return p; };

export const hold = (tabId, who) => inTurn(async () => {
  if (!holders.has(tabId)) {
    await chrome.debugger.attach({ tabId }, '1.3').catch((e) => { if (!/already attached/i.test(e.message)) throw e; });  // attached by us before Chrome stopped the worker
    holders.set(tabId, new Set());
  }
  holders.get(tabId).add(who);
});
export const release = (tabId, who) => inTurn(async () => {
  const h = holders.get(tabId);
  if (!h || !h.delete(who) || h.size) return;
  forget(tabId);
  await chrome.debugger.detach({ tabId }).catch(() => {});
});
const forget = (tabId) => { holders.delete(tabId); painters.delete(tabId); last = Date.now(); };
export const paint = (tabId, who, on) => inTurn(async () => {
  if (!holders.has(tabId)) return;
  const p = painters.get(tabId) || new Set(), was = p.size;
  if (on) p.add(who); else p.delete(who);
  painters.set(tabId, p);
  if (!was && p.size) await send(tabId, 'Page.startScreencast', { format: 'jpeg', quality: 1, maxWidth: 32, maxHeight: 32 });
  if (was && !p.size) await send(tabId, 'Page.stopScreencast');
});
export const send = (tabId, method, params) => chrome.debugger.sendCommand({ tabId }, method, params || {});
chrome.debugger.onDetach.addListener(({ tabId }) => forget(tabId));
