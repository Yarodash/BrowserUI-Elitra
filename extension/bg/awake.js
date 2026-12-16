// Tabs bound to a session stay awake. Chrome slows a tab nobody looks at: its timers run once a second (after 5 minutes once a minute), it
// paints nothing, and in the end it is frozen or thrown out of memory. It spares only a tab that is shown or captured, and the
// debugger's Emulation.setFocusEmulationEnabled counts as a capture (Playwright and Puppeteer keep their tabs awake with it); while Yarik
// is elsewhere a tiny screencast lets it draw at full speed, too (debugger.js paint). The page
// then believes Yarik looks at it all the time. Our own code must not (a microphone in a hidden tab, «read» marks, the cursor's show):
// it gets the truth as `away`: 'hidden', 'blurred' (its window is not in front) or '' (src/away.js, ui/seen.js).
// While a debugger is attached, Chrome shows a bar over the page in every window, unless it was started with
// --silent-debugger-extension-api. Without that switch we let go at once (barred): a bound tab is then only kept in memory.
import * as tabs from './tabs.js';
import { hold, paint, quiet, release, send } from './debugger.js';

const awake = new Map();  // tabId -> `away` as last told to it
let barred;  // the bar shows: for this run of Chrome nothing is kept awake; undefined: not known yet
const ready = tabs.ready.then(async () => {
  ({ barred } = await chrome.storage.session.get('barred'));
  for (const [id] of tabs.all()) settle(id);
});
let queue = Promise.resolve();
export function settle(tabId) {  // the tab's binding, its page or what we know changed
  queue = queue.then(() => ready).then(() => place(tabId)).catch((e) => console.warn('awake:', e));
  return queue;
}
tabs.onBind(settle);

async function place(tabId) {
  const t = tabs.get(tabId), c = await chrome.tabs.get(tabId).catch(() => null), bound = !!(t && t.shared && t.bind && t.bind.id);
  if (!c) return void awake.delete(tabId);
  if (bound !== !!t?.kept) { tabs.update(tabId, { kept: bound }); await chrome.tabs.update(tabId, { autoDiscardable: !bound }); }
  if (bound && !awake.has(tabId) && !barred && /^(https?|file):/.test(c.url)) {
    const ask = barred === undefined && !watching;
    if (ask && !quiet()) return void setTimeout(settle, 2000, tabId);  // the bar of a screenshot would spoil the comparison
    const before = ask ? await heights() : null;
    if (before && !before.size) return;  // no window to see the bar in: later (onFocusChanged)
    await hold(tabId, 'awake');
    await send(tabId, 'Emulation.setFocusEmulationEnabled', { enabled: true });
    awake.set(tabId, '');
    if (before) watch(before);
    await look(tabId);
  } else if (!bound && awake.has(tabId)) await sleepAgain(tabId);
}
async function sleepAgain(tabId) {
  awake.delete(tabId);
  await paint(tabId, 'awake', false).catch(() => {});
  await send(tabId, 'Emulation.setFocusEmulationEnabled', { enabled: false }).catch(() => {});
  await release(tabId, 'awake');
  tell(tabId, '');
}
chrome.debugger.onDetach.addListener(({ tabId }, reason) => {
  if (!awake.delete(tabId)) return;
  tell(tabId, '');
  if (reason === 'canceled_by_user') setBarred(true);  // «Отмена» on the bar
});

// ---- is there a bar? It takes its height from the page of every window.
async function heights() {  // windowId:height -> the height of the page shown in it
  const out = new Map();
  for (const w of await chrome.windows.getAll({ populate: true, windowTypes: ['normal'] })) {
    const c = w.tabs.find((x) => x.active);
    if (c && (w.state === 'normal' || w.state === 'maximized')) out.set(w.id + ':' + w.height, c.height);
  }
  return out;
}
const shrunk = (before, now) => [...now].some(([k, h]) => before.has(k) && before.get(k) - h >= 15);
async function until(ms, fn) { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 250))) if (await fn()) return true; return false; }
let watching = false;
async function watch(before) {
  if (watching) return;
  watching = true;
  try {
    if (!await until(15000, async () => shrunk(before, await heights()))) return setBarred(false);
    const held = [...awake.keys()];
    barred = true;
    for (const id of held) await sleepAgain(id);
    // the bar goes 5 s after the last debugger; if the page does not grow back it was something else
    if (await until(9000, async () => !shrunk(before, await heights()))) return setBarred(true);
    barred = undefined;
  } finally { watching = false; }
}
function setBarred(v) { barred = v; chrome.storage.session.set({ barred: v }); }

// ---- the truth about a tab kept awake
const tell = (tabId, away) => chrome.tabs.sendMessage(tabId, { away }).catch(() => {});
export const away = (tabId) => awake.get(tabId) || '';
async function look(tabId) {
  const c = await chrome.tabs.get(tabId).catch(() => null), w = c && await chrome.windows.get(c.windowId).catch(() => null);
  if (!w || !awake.has(tabId)) return;
  const v = !c.active || w.state === 'minimized' ? 'hidden' : w.focused ? '' : 'blurred';
  if (v === awake.get(tabId)) return;
  awake.set(tabId, v); tell(tabId, v);
  paint(tabId, 'awake', !!v).catch((e) => console.warn('awake:', e));
}
const lookAll = () => { for (const id of awake.keys()) look(id); };
chrome.tabs.onActivated.addListener(lookAll);
chrome.tabs.onAttached.addListener(lookAll);
chrome.windows.onFocusChanged.addListener(() => { lookAll(); if (barred === undefined) for (const [id, t] of tabs.all()) if (t.bind && !awake.has(id)) settle(id); });
