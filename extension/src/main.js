// The content script of Elitra, in every page and frame. Nothing of a page goes anywhere until Yarik shares the tab.
//   events.js what happens in a shared page → Claude     client.js commands ← Claude, ops.js / dom.js / hover.js run them
//   cursor.js the agent cursor                           share.js sharing, binding, «▸ Claude»    badge.js the badge and the console's dock, corner.js its buttons
//   scripts.js page scripts     console.js the console   frames.js / media.js iframes             pagebus.js the console's requests
// Built by extension/build.mjs into content.js.
import { IS_TOP, S, alive, booted, every, on, sleep, stop } from './core.js';
import { setAway } from './away.js';
import { bg, kvChanged, kvGet, loadKv } from './rpc.js';
import { host, render, syncDock } from './badge.js';
import { initView } from './console.js';
import { emit, listen } from './events.js';
import { frameAt, frameState, joinNow } from './frames.js';
import { announce, tabsChanged } from './pagebus.js';
import { grab } from './save.js';
import { addStyle, startScripts, syncCss } from './scripts.js';
import { startShared } from './share.js';

async function init() {  // the worker may be starting or stopping right now
  for (let i = 1; ; i++) try { return await bg('init'); } catch (e) { if (!alive()) throw e; await sleep(Math.min(i * 300, 3000)); }
}
async function boot() {
  if (IS_TOP) {
    render();  // the buttons first: the worker may be slow to answer
    every(5000, () => { if (!host || !host.isConnected) render(); });  // a page may throw them away
    every(1000, syncDock);
  }
  const t = await init();
  S.tab = t.tab;
  setAway(t.away);
  listen(t.listen);
  if (!IS_TOP) return frameState(t);
  S.bind = t.bind; S.console = t.console;
  initView(t.view);
  if (!t.view) bg('keep', { view: S.view });
  if (t.shared) startShared(t.reason || 'load', t.from);
  if (t.shared && t.reason && t.bind) emit({ type: 'bind', session: t.bind.id, label: t.bind.label, url: location.href });  // inherited: its session watches this tab now
  render();  // before any script starts: it publishes data-cb-* for the console
  announce();
  startScripts();
  booted.done();
}
async function start() {
  await loadKv();
  while (!document.documentElement) await new Promise((r) => setTimeout(r, 0));  // document_start can be that early
  if (!(document.documentElement instanceof HTMLElement)) return;  // a bare SVG / XML file
  syncCss();  // saved CSS of this site and of its scripts: before the first paint
  const css = kvGet('css')[location.host];
  if (css) addStyle(css);
  if (document.readyState === 'loading') await new Promise((r) => document.addEventListener('DOMContentLoaded', r, { once: true }));
  // a page Chrome prerenders is not the tab's page until it is shown
  if (document.prerendering) await new Promise((r) => document.addEventListener('prerenderingchange', r, { once: true }));
  await boot();
}

// A reloaded extension injects this file again into open pages. The old copy has no extension behind it any more: it steps aside.
// A page that got this file twice from the same extension (it loaded just then) keeps the first copy, which cancels the event.
const HAND_OVER = 'cb-elitra-handover';
if (!document.dispatchEvent(new Event(HAND_OVER, { cancelable: true }))) stop();
else {
  on(document, HAND_OVER, (e) => { if (alive()) e.preventDefault(); else stop(); });
  chrome.storage.onChanged.addListener(kvChanged);
  chrome.runtime.onMessage.addListener((m) => {
    if (m.state && !IS_TOP) frameState(m.state);
    if ('away' in m) setAway(m.away);
    if ('listen' in m) listen(m.listen);
    if (m.frameAt && !IS_TOP) frameAt(m.frameAt);
    if (m.grab) grab(m.grab, m.key);
    if (m.join && !IS_TOP) joinNow();
    if (m.tabsChanged && IS_TOP) tabsChanged();
  });
  start().catch((e) => { if (alive()) console.error('[elitra]', e); });
}
