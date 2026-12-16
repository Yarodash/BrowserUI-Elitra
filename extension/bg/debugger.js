// chrome.debugger for the whole extension: Chrome attaches an extension to a tab only once, so its users (screenshots: capture.js, waking
// bound tabs: awake.js) share the session. hold(tabId, who) attaches for the first one, release(tabId, who) detaches after the last.
const holders = new Map();  // tabId -> who holds it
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
  holders.delete(tabId);
  await chrome.debugger.detach({ tabId }).catch(() => {});
});
export const send = (tabId, method, params) => chrome.debugger.sendCommand({ tabId }, method, params || {});
chrome.debugger.onDetach.addListener(({ tabId }) => { holders.delete(tabId); });
