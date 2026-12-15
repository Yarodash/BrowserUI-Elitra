// The extension's service worker: the one place that keeps state and talks to the local servers (127.0.0.1). It is stopped when idle, so
// every listener is registered at the top level here or in the modules, and what must survive is in chrome.storage.
//   tabs.js     what each browser tab is: shared, bound to which session, opened from where
//   link.js     the long poll that brings Claude's commands to the shared pages
//   scripts.js  page scripts and op eval      capture.js  screenshots
//   term.js     the console's terminal        pdf.js      local PDFs in the pdf.js viewer
import { PORTS, b64, bridge, http } from './net.js';
import * as tabs from './tabs.js';
import * as link from './link.js';
import * as scripts from './scripts.js';
import { capture } from './capture.js';
import { connect as connectTerm } from './term.js';
import './pdf.js';

const VERSION = chrome.runtime.getManifest().version;

// ---- the browser's tabs for the console («Вкладки»)
async function listTabs(currentId) {
  return (await chrome.tabs.query({ windowType: 'normal' })).map((t) => ({
    id: t.id, windowId: t.windowId, title: t.title || '', url: t.url || '', favIconUrl: t.favIconUrl || '',
    active: !!t.active, elitra: !!(tabs.get(t.id) || {}).present, current: t.id === currentId,
  }));
}
async function activate(tabId) {
  if (!Number.isInteger(tabId)) throw new Error('tabId required');
  const t = await chrome.tabs.update(tabId, { active: true });
  await chrome.windows.update(t.windowId, { focused: true });
  return true;
}
let pushTimer = null;
function push() {  // tell the pages that show the console; debounced: tab events come in bursts
  if (pushTimer) return;
  pushTimer = setTimeout(async () => {
    pushTimer = null;
    await tabs.ready;
    for (const t of await chrome.tabs.query({}).catch(() => [])) if ((tabs.get(t.id) || {}).present) tell(t.id, { tabsChanged: true });
  }, 150);
}
for (const ev of ['onCreated', 'onActivated', 'onAttached', 'onMoved', 'onRemoved']) chrome.tabs[ev].addListener(push);
chrome.tabs.onUpdated.addListener((id, info) => { if ('title' in info || 'url' in info || 'favIconUrl' in info || info.status === 'complete') push(); });

const tell = (tabId, msg) => chrome.tabs.sendMessage(tabId, msg).catch(() => {});  // every frame of the tab; none there: ignore
const stateOf = (t) => ({ tab: t.id, shared: t.shared, bind: t.bind });

let opening = Promise.resolve();  // a tab being opened for Claude: its page's init waits until we know whose it is
const reload = () => { setTimeout(() => chrome.runtime.reload(), 300); return { reloading: true, version: VERSION }; };

// ---- what the content script asks for: handler(msg, tabId, sender)
const HANDLERS = {
  hello: () => ({ version: VERSION }),
  async init(m, tabId, sender) {  // a page (or a frame of one) loaded
    await opening;
    if (sender.frameId !== 0) return stateOf(tabs.ensure(tabId));
    const t = tabs.ensure(tabId), { reason, from } = t;
    tabs.update(tabId, { reason: undefined, from: undefined, present: false });
    scripts.syncTo();  // in the background: a change arrives through chrome.storage
    return { ...stateOf(t), view: t.view, console: t.console, reason, from };
  },
  share(m, tabId) {
    const t = tabs.update(tabId, { shared: !!m.on, ...(m.on ? {} : { bind: null }) });
    if (!t.shared) link.drop(tabId);
    tell(tabId, { state: stateOf(t) });
    return stateOf(t);
  },
  bind(m, tabId) {
    const t = tabs.update(tabId, { bind: m.bind ? { id: String(m.bind.id || ''), label: String(m.bind.label || '') } : null });
    link.refresh();
    return stateOf(t);
  },
  keep(m, tabId) {  // the console's view in this tab; `console`: it has been opened here; `present`: it is on the page now
    const patch = {};
    for (const k of ['view', 'console', 'present']) if (k in m) patch[k] = m[k];
    tabs.update(tabId, patch);
    if ('present' in m) push();
    return true;
  },
  async open(m, tabId) {  // op open: the new tab belongs to the session that opened it
    let done; opening = new Promise((r) => { done = r; });
    try {
      const t = await chrome.tabs.create({ url: m.url, active: true, openerTabId: tabId });
      tabs.inherit(tabId, t.id, 'share');
      return { opened: m.url, tab: tabs.ensure(t.id).id };
    } finally { done(); }
  },
  async bridge(m) {
    const r = await bridge(m.method, m.path, m.data, m.timeout);
    if (r.status !== 200) return null;
    return r.json();
  },
  async file(m) {  // op upload: a CV from data/cv
    const r = await bridge('GET', '/file?path=' + encodeURIComponent(m.path), undefined, 30000);
    if (r.status !== 200) throw new Error('file not served: ' + m.path);
    return b64(await r.arrayBuffer());
  },
  async local(m) {  // the Elitra server and panel.fetch of page scripts: http://127.0.0.1:<port>/…, never the bridge
    const u = new URL(m.url.replace(/^elitra:/, `http://127.0.0.1:${PORTS.elitra}`));
    if (u.protocol !== 'http:' || u.hostname !== '127.0.0.1' || !u.port || Number(u.port) === PORTS.bridge) throw new Error('only http://127.0.0.1:<port>/ (not the bridge)');
    const post = m.method === 'POST';
    const r = await http(u.href, { method: post ? 'POST' : 'GET', headers: { ...m.headers, ...(post ? { 'Content-Type': 'application/json' } : {}) }, body: post ? String(m.body || '') : undefined, timeout: m.timeout || 10000 });
    return { status: r.status, text: await r.text() };
  },
  load: (m, tabId) => scripts.load(tabId, m.id),
  eval: (m, tabId, sender) => scripts.evaluate(tabId, sender.frameId, m.js),
  sync: () => scripts.syncTo(),
  screenshot: (m, tabId) => capture(tabId, m.cid, { fullPage: !!m.fullPage, clip: m.clip || null }),
  settings() { chrome.tabs.create({ url: 'chrome://extensions/?id=' + chrome.runtime.id }); return true; },
  list: (m, tabId) => listTabs(tabId),
  activate: (m) => activate(m.tabId),
  reload,
};
chrome.runtime.onMessage.addListener((m, sender, answer) => {
  const fn = m && Object.hasOwn(HANDLERS, m.cmd) && HANDLERS[m.cmd];
  if (!fn || !sender.tab) return false;
  tabs.ready.then(() => fn(m, sender.tab.id, sender)).then((data) => answer({ ok: true, data }), (e) => answer({ ok: false, error: String((e && e.message) || e) }));
  return true;  // answered later
});
chrome.runtime.onConnect.addListener((port) => {
  if (!port.sender.tab) return port.disconnect();
  if (port.name === 'client') link.connect(port); else if (port.name === 'live') link.connectLive(port); else if (port.name === 'term') connectTerm(port);
});

// Installed, updated or reloaded: open pages get the new content script without F5 (their old copy steps aside)
chrome.runtime.onInstalled.addListener(async () => {
  for (const t of await chrome.tabs.query({ url: ['http://*/*', 'https://*/*', 'file:///*'] })) {
    if (!t.discarded) chrome.scripting.executeScript({ target: { tabId: t.id, allFrames: true }, files: ['content.js'] }).catch(() => {});
  }
});
