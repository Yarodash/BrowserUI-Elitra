// Service worker: local PDFs -> Elitra's pdf.js viewer, tab list, tab activation, push of "tabs-changed" to all content scripts; screenshots of a tab for
// the Browser Elitra bridge (also of a background tab) and reloading itself; WebSockets to the terminal host for the console's terminal.
// MV3: the worker is killed when idle, so all listeners are registered at the top level and the state (tabs that
// have the console) lives in chrome.storage.session, not in variables.
const VERSION = chrome.runtime.getManifest().version;
const KEY = 'elitraTabs';
const BRIDGE_PORT = 8766;  // the Browser Elitra bridge on 127.0.0.1; the userscript may name another one (tests)

async function getSet() {
  const o = await chrome.storage.session.get(KEY);
  return new Set(o[KEY] || []);
}
// Serialized read-modify-write: two messages arriving together must not lose an update.
let chain = Promise.resolve();
function updateSet(fn) {
  chain = chain.then(async () => {
    const s = await getSet();
    const changed = fn(s);
    if (changed) await chrome.storage.session.set({ [KEY]: [...s] });
    return changed;
  }).catch(() => false);
  return chain;
}

async function listTabs(currentId) {
  const [tabs, set] = await Promise.all([chrome.tabs.query({ windowType: 'normal' }), getSet()]);
  return tabs.map((t) => ({
    id: t.id, windowId: t.windowId, title: t.title || '', url: t.url || '', favIconUrl: t.favIconUrl || '',
    active: !!t.active, elitra: set.has(t.id), current: t.id === currentId,
  }));
}

async function activate(tabId) {
  if (!Number.isInteger(tabId)) throw new Error('tabId required');
  const t = await chrome.tabs.update(tabId, { active: true });
  await chrome.windows.update(t.windowId, { focused: true });
  return true;
}

// ------------------------------------------------------------------------------------------------ screenshots
// The bridge sends `screenshot` to the userscript of a shared tab; the userscript asks us through content.js, so the
// tab to capture is always the sender's own tab. A page could post the same request, so before anything we ask the
// bridge (POST /ext/check) whether it really handed that command id to a tab; the PNG then goes straight to the bridge
// (POST /ext/shot), never back through the page. Both are plain text/plain POSTs: no custom header, no CORS preflight;
// the bridge only takes requests whose Origin is chrome-extension://.
//
// How a tab is captured:
// - it is the visible tab of the focused, not minimized window (and no full page / clip): chrome.tabs.captureVisibleTab,
//   no debugger, no infobar;
// - otherwise chrome.debugger + CDP Page.captureScreenshot. A hidden tab (another tab in front, window behind other
//   windows) produces no compositor frames, so a plain capture waits forever (Windows, Linux). A tiny 32x32
//   Page.startScreencast for the length of the capture keeps it painting without activating the tab or focusing its
//   window (measured 0.1-1 s; the same fix in Tencent/BrowserSkill#325, ai-ecoverse/slicc-extension#251,
//   yetone/magpie#9008; with it a minimized window was captured too in one report, not in another).
//   fromSurface:false is refused for extensions.
//   While attached Chrome shows the bar «BrowserUI Elitra started debugging this browser»; we detach at once.
const MAX_SHOT_PX = 16384;  // GPU texture limit: a full page is cut at this height (in device pixels)

function bridgePort(p) {
  const n = Number(p);
  return Number.isInteger(n) && n > 0 && n < 65536 ? n : BRIDGE_PORT;
}

async function bridgePost(port, path, data) {
  let r;
  try {
    r = await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(data) });
  } catch (e) {
    throw new Error('мост 127.0.0.1:' + port + ' не отвечает: ' + ((e && e.message) || e));
  }
  let body = {};
  try { body = await r.json(); } catch (e) { /* not JSON */ }
  if (!r.ok || !body.ok) throw new Error('мост отказал (' + r.status + '): ' + (body.error || r.statusText));
  return body;
}

function withTimeout(promise, ms, what) {
  let t;
  return Promise.race([promise, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(what)), ms); })])
    .finally(() => clearTimeout(t));
}

async function captureDebugger(tabId, opts) {
  const target = { tabId };
  try {
    await chrome.debugger.attach(target, '1.3');
  } catch (e) {
    throw new Error('не удалось подключить отладчик к вкладке: ' + ((e && e.message) || e) + ' (её уже отлаживает другое расширение?)');
  }
  const cmd = (method, params, ms = 10000) => withTimeout(chrome.debugger.sendCommand(target, method, params || {}), ms,
    method + ': нет ответа за ' + ms / 1000 + ' с');
  const onEvent = (src, method, params) => {  // ack every frame, or the screencast stops after the first one
    if (src.tabId === tabId && method === 'Page.screencastFrame') {
      chrome.debugger.sendCommand(target, 'Page.screencastFrameAck', { sessionId: params.sessionId }).catch(() => {});
    }
  };
  chrome.debugger.onEvent.addListener(onEvent);
  try {
    await cmd('Page.enable');
    await cmd('Page.startScreencast', { format: 'png', maxWidth: 32, maxHeight: 32 }).catch(() => {});  // keep a hidden tab painting
    const p = { format: 'png', fromSurface: true };
    let truncated = false;
    if (opts.fullPage) {
      const m = await cmd('Page.getLayoutMetrics');
      const size = m.cssContentSize || m.contentSize;
      const dpr = (m.visualViewport && m.cssVisualViewport && m.cssVisualViewport.clientWidth)
        ? m.visualViewport.clientWidth / m.cssVisualViewport.clientWidth : 1;
      const maxCss = Math.floor(MAX_SHOT_PX / Math.max(dpr, 1));
      const width = Math.min(Math.ceil(size.width), maxCss), height = Math.min(Math.ceil(size.height), maxCss);
      truncated = height < Math.ceil(size.height) || width < Math.ceil(size.width);
      p.clip = { x: 0, y: 0, width, height, scale: 1 };
      p.captureBeyondViewport = true;
    } else if (opts.clip) {
      const c = opts.clip, num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
      p.clip = { x: num(c.x, 0), y: num(c.y, 0), width: num(c.width, 0), height: num(c.height, 0), scale: num(c.scale, 1) };
      if (!(p.clip.width > 0 && p.clip.height > 0)) throw new Error('clip: нужны width и height > 0');
    }
    let r;
    try {
      r = await cmd('Page.captureScreenshot', p, 25000);
    } catch (e) {
      const tab = await chrome.tabs.get(tabId).catch(() => null);
      const win = tab && await chrome.windows.get(tab.windowId).catch(() => null);
      if (win && win.state === 'minimized') throw new Error('окно Chrome с этой вкладкой свёрнуто и не отдало кадр: разверни его (вкладку открывать не нужно)');
      throw e;
    }
    return { data: r.data, method: opts.fullPage ? 'debugger-full' : 'debugger', truncated };
  } finally {
    chrome.debugger.onEvent.removeListener(onEvent);
    await chrome.debugger.sendCommand(target, 'Page.stopScreencast').catch(() => {});
    await chrome.debugger.detach(target).catch(() => {});
  }
}

async function capture(tabId, opts) {
  if (!opts.fullPage && !opts.clip) {
    const tab = await chrome.tabs.get(tabId);
    const win = await chrome.windows.get(tab.windowId).catch(() => null);
    if (tab.active && win && win.focused && win.state !== 'minimized') {
      try {
        return { data: await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' }), method: 'visible', truncated: false };
      } catch (e) { /* e.g. the call limit (2 per second): the debugger route below */ }
    }
  }
  return captureDebugger(tabId, opts);
}

let shotChain = Promise.resolve();  // one capture at a time: two debugger attaches to one tab would collide
function serial(fn) {
  const run = shotChain.then(fn, fn);
  shotChain = run.catch(() => {});
  return run;
}

async function bridgeOp(msg, sender) {  // screenshot / ext_reload, from the userscript of a shared tab
  const tabId = sender.tab && sender.tab.id;
  if (!Number.isInteger(tabId) || sender.frameId !== 0) throw new Error('только из верхней страницы вкладки');
  if (typeof msg.cid !== 'string' || !msg.cid) throw new Error('нет id команды моста');
  const port = bridgePort(msg.port);
  await bridgePost(port, '/ext/check', { id: msg.cid, op: msg.cmd });
  if (msg.cmd === 'ext_reload') {
    setTimeout(() => chrome.runtime.reload(), 300);
    return { reloading: true, version: VERSION };
  }
  const opts = { fullPage: !!msg.fullPage, clip: msg.clip && typeof msg.clip === 'object' ? msg.clip : null };
  const shot = await serial(() => capture(tabId, opts));
  const up = await bridgePost(port, '/ext/shot', { id: msg.cid, data: shot.data, method: shot.method, truncated: shot.truncated });
  return { path: up.path, width: up.width, height: up.height, bytes: up.bytes, method: shot.method, truncated: shot.truncated, version: VERSION };
}

// After an update (or a reload from the page) the content scripts of open tabs are orphaned and Chrome does not inject
// the new ones by itself: inject them, so the open pages talk to the new version without F5.
chrome.runtime.onInstalled.addListener(async () => {
  const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] }).catch(() => []);
  for (const t of tabs) {
    if (t.discarded) continue;
    chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['content.js'] }).catch(() => {});
  }
});

// ------------------------------------------------------------------------------------------------ local PDFs
// Chrome's built-in PDF viewer is an extension page: no userscript / content script (so no badge, console, drawing)
// runs in it. A top-level navigation to a file:// *.pdf is therefore sent to the pdf.js viewer that the Elitra server
// hosts (http://127.0.0.1:8790/pdf/web/viewer.html), an ordinary page. Documented API only: webNavigation.onBeforeNavigate
// + tabs.update (declarativeNetRequest redirects apply to network requests, not to file: loads). file:// events reach
// an extension only when «Allow access to file URLs» is on for it. If the server (or its pdf.js) is not there, nothing
// happens and Chrome shows the PDF itself. Set chrome.storage.local {pdfViewer: false} to turn the redirect off.
const ELITRA_PORT = 8790;
function filePdfPath(url) {
  let u;
  try { u = new URL(url); } catch (e) { return null; }
  if (u.protocol !== 'file:' || u.host) return null;  // not a local drive path (UNC file://server/share is refused too)
  let p;
  try { p = decodeURIComponent(u.pathname); } catch (e) { return null; }
  if (!/\.pdf$/i.test(p)) return null;
  p = p.replace(/^\/([A-Za-z]:)/, '$1');  // /C:/x/y.pdf -> C:/x/y.pdf
  return { path: p, hash: u.hash };
}
function pdfViewerUrl(info) {
  return `http://127.0.0.1:${ELITRA_PORT}/pdf/web/viewer.html?file=` + encodeURIComponent('/pdf/file?path=' + encodeURIComponent(info.path)) + info.hash;
}
chrome.webNavigation.onBeforeNavigate.addListener(async (d) => {
  if (d.frameId !== 0) return;
  const info = filePdfPath(d.url);
  if (!info) return;
  const o = await chrome.storage.local.get('pdfViewer').catch(() => ({}));
  if (o.pdfViewer === false) return;
  try {
    const r = await withTimeout(fetch(`http://127.0.0.1:${ELITRA_PORT}/pdf/ready`), 1500, 'сервер Elitra не отвечает');
    if (!r.ok) return;  // pdf.js not installed: keep Chrome's viewer
  } catch (e) { return; }
  chrome.tabs.update(d.tabId, { url: pdfViewerUrl(info) }).catch(() => {});
}, { url: [{ schemes: ['file'] }] });

let pushTimer = null;
function push() {  // debounced: tab events come in bursts (loading, title and favicon changes)
  if (pushTimer) return;
  pushTimer = setTimeout(async () => {
    pushTimer = null;
    const tabs = await chrome.tabs.query({}).catch(() => []);
    for (const t of tabs) chrome.tabs.sendMessage(t.id, { __elitra: 'tabs-changed' }).catch(() => {});  // no content script there: ignore
  }, 150);
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.cmd !== 'string') return false;
  const run = async () => {
    switch (msg.cmd) {
      case 'hello': return { version: VERSION };
      case 'list': return listTabs(sender.tab && sender.tab.id);
      case 'activate': return activate(msg.tabId);
      case 'elitra-present': {
        if (!sender.tab) return false;
        const id = sender.tab.id, on = !!msg.present;
        const changed = await updateSet((s) => { if (s.has(id) === on) return false; on ? s.add(id) : s.delete(id); return true; });
        if (changed) push();
        return true;
      }
      case 'screenshot':
      case 'ext_reload': return bridgeOp(msg, sender);
      case 'reload': {  // from the Elitra console page (content.js lets only such pages ask)
        setTimeout(() => chrome.runtime.reload(), 300);
        return { reloading: true, version: VERSION };
      }
      default: throw new Error('unknown cmd: ' + msg.cmd);
    }
  };
  run().then((data) => sendResponse({ ok: true, data }), (e) => sendResponse({ ok: false, error: String((e && e.message) || e) }));
  return true;  // async response (works in every Chrome version, unlike returning a promise which needs 148+)
});

// ------------------------------------------------------------------------------------------------ terminal sockets
// The Elitra console's terminal (browser/term.js) gets its session's output the moment the pty writes it through the terminal
// host's WebSocket (termhost, ws://127.0.0.1:8791/ws?session=<id>), which a page may not open itself. content.js connects a
// runtime port named elitra-term per terminal view (only pages that carry the console) and sends {op:'open', port, session,
// scrollback}, then {op:'send', raw}; we answer {ev:'open'}, {ev:'msg', raw} per host message, {ev:'close', reason}. The host takes
// only a chrome-extension:// Origin (or its own page). Closing either side closes the other.
// MV3: WebSocket traffic keeps the worker alive (Chrome 116+), so a quiet terminal sends {t:'ping'} every 20 s
// (developer.chrome.com/docs/extensions/how-to/web-platform/websockets).
const TERM_PORT = 8791;
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'elitra-term') return;
  const s = port.sender || {};
  if (!s.tab || s.frameId !== 0) { port.disconnect(); return; }
  let ws = null, keep = null, done = false;
  const say = (m) => { try { port.postMessage(m); } catch (_) { /* the page went away */ } };
  const end = (reason) => {
    if (done) return;
    done = true;
    clearInterval(keep);
    if (ws) { try { ws.close(); } catch (_) { /* closed */ } }
    say({ ev: 'close', reason });
    try { port.disconnect(); } catch (_) { /* gone */ }
  };
  port.onDisconnect.addListener(() => { done = true; clearInterval(keep); if (ws) { try { ws.close(); } catch (_) { /* closed */ } } });
  port.onMessage.addListener((m) => {
    if (!m || done) return;
    if (m.op === 'open' && !ws) {
      const p = Number(m.port) || TERM_PORT;
      const id = String(m.session || '');
      if (!Number.isInteger(p) || p <= 0 || p >= 65536 || !/^[0-9a-f]{8}$/.test(id)) return end('плохие параметры');
      const sb = Math.max(0, Math.min(10000, Math.floor(Number(m.scrollback) || 1000)));
      try { ws = new WebSocket(`ws://127.0.0.1:${p}/ws?session=${id}&scrollback=${sb}`); } catch (e) { return end(String(e.message || e)); }
      ws.onopen = () => {
        say({ ev: 'open' });
        keep = setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send('{"t":"ping"}'); }, 20000);
      };
      ws.onmessage = (e) => { if (typeof e.data === 'string') say({ ev: 'msg', raw: e.data }); };
      ws.onclose = (e) => end('сокет закрыт (' + e.code + ')');
    } else if (m.op === 'send' && ws && ws.readyState === WebSocket.OPEN && typeof m.raw === 'string') {
      ws.send(m.raw);
    }
  });
});

chrome.tabs.onCreated.addListener(push);
chrome.tabs.onActivated.addListener(push);
chrome.tabs.onAttached.addListener(push);
chrome.tabs.onMoved.addListener(push);
chrome.tabs.onRemoved.addListener((id) => {
  updateSet((s) => s.delete(id)).then(push);
});
chrome.tabs.onUpdated.addListener((id, info) => {
  if ('title' in info || 'url' in info || 'favIconUrl' in info || info.status === 'complete') push();
});
