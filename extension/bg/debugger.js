// chrome.debugger for the whole extension: Chrome attaches an extension to a tab only once, so its users (capture.js, awake.js, input.js,
// inspect.js) share the session. hold(tabId, who) attaches for the first one, release(tabId, who) detaches after the last; using() does
// both around a piece of work. What a session has switched on is shared in the same way (FEATURES): on for the first who wants it, off
// after the last.
//   paint   a tab nobody sees goes on drawing. Chrome gives a page whose frames are shown nowhere one frame a second; a tiny screencast
//           takes them all. Its pictures are not wanted: without an answer (screencastFrameAck) Chrome sends two and goes on drawing.
//   focus   the page believes it is shown and focused: no throttling, and it takes input (see awake.js)
//   frames  iframes of other sites have sessions of their own: childs(tabId)
const FEATURES = {
  paint: [['Page.startScreencast', { format: 'jpeg', quality: 1, maxWidth: 32, maxHeight: 32 }], ['Page.stopScreencast']],
  focus: [['Emulation.setFocusEmulationEnabled', { enabled: true }], ['Emulation.setFocusEmulationEnabled', { enabled: false }]],
  frames: [['Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true, filter: [{ type: 'iframe', exclude: false }] }],
    ['Target.setAutoAttach', { autoAttach: false, waitForDebuggerOnStart: false, flatten: true }]],
};
const held = new Map();  // tabId -> {who: Set, on: {feature: Set of who}, childs: Set of sessionId}
let last = Date.now();  // the last detach; an extension that was reloaded had its own
export const quiet = () => !held.size && Date.now() - last > 7000;  // no bar of ours is on the screen (it stays 5 s after the detach)
export const isHeld = (tabId) => held.has(tabId);
export const childs = (tabId) => [...((held.get(tabId) || {}).childs || [])];
const forget = (tabId) => { held.delete(tabId); last = Date.now(); };

const turns = new Map();  // a turn per tab: one whose page waits for an answer to its alert must not hold up the others
const inTurn = (tabId, fn) => { const p = (turns.get(tabId) || Promise.resolve()).then(fn); turns.set(tabId, p.catch(() => {})); return p; };
const plain = (e) => { try { return new Error(JSON.parse(e.message).message); } catch (_) { return e; } };  // Chrome's text is {"code": …, "message": …}
export const send = (tabId, method, params, sessionId) => chrome.debugger.sendCommand(sessionId ? { tabId, sessionId } : { tabId }, method, params || {}).catch((e) => { throw plain(e); });

export const hold = (tabId, who) => inTurn(tabId, async () => {
  if (!held.has(tabId)) {
    await chrome.debugger.attach({ tabId }, '1.3').catch((e) => { if (!/already attached/i.test(e.message)) throw e; });  // attached by us before Chrome stopped the worker
    held.set(tabId, { who: new Set(), on: {}, childs: new Set() });
    await send(tabId, 'Page.enable');  // it also tells of the page's alert / confirm (inspect.js)
  }
  held.get(tabId).who.add(who);
});
async function change(tabId, who, name, on) {
  const h = held.get(tabId);
  if (!h) return;
  const set = h.on[name] = h.on[name] || new Set(), was = set.size;
  if (on) set.add(who); else set.delete(who);
  if (!was !== !set.size) await send(tabId, ...FEATURES[name][set.size ? 0 : 1]);
}
export const feature = (tabId, who, name, on) => inTurn(tabId, () => change(tabId, who, name, on));
export const release = (tabId, who) => inTurn(tabId, async () => {
  const h = held.get(tabId);
  if (!h || !h.who.has(who)) return;
  for (const name of Object.keys(h.on)) await change(tabId, who, name, false).catch(() => {});
  h.who.delete(who);
  if (h.who.size) return;
  forget(tabId);
  await chrome.debugger.detach({ tabId }).catch(() => {});
});

const uses = new Map();  // tabId + who -> {n, timer}: a session stays 2 s for the next command instead of a detach and an attach (and a bar)
export async function using(tabId, who, features, fn) {
  const key = tabId + ' ' + who, u = uses.get(key) || { n: 0 };
  uses.set(key, u);
  u.n++; clearTimeout(u.timer);
  try {
    try { await hold(tabId, who); } catch (e) {
      throw new Error('не удалось подключить отладчик к вкладке: ' + ((e && e.message) || e) + ' (её уже отлаживает другое расширение?)');
    }
    for (const f of features) await feature(tabId, who, f, true).catch((e) => { if (f !== 'paint') throw e; });
    return await fn();
  } finally {
    if (!--u.n) u.timer = setTimeout(() => { uses.delete(key); release(tabId, who); }, 2000);
  }
}

// fn(method, params, sessionId) for the events of a tab ('' = the page itself, else an iframe of another site); -> off()
const listeners = new Set();  // {tabId (undefined: every tab), fn}
export function onEvent(tabId, fn) { const l = { tabId, fn }; listeners.add(l); return () => listeners.delete(l); }
chrome.debugger.onEvent.addListener(({ tabId, sessionId }, method, params) => {
  const h = held.get(tabId);
  if (h && method === 'Target.attachedToTarget') h.childs.add(params.sessionId);
  if (h && method === 'Target.detachedFromTarget') h.childs.delete(params.sessionId);
  for (const l of [...listeners]) if (l.tabId === undefined || l.tabId === tabId) l.fn(method, params || {}, sessionId || '', tabId);
});
chrome.debugger.onDetach.addListener(({ tabId }) => forget(tabId));
