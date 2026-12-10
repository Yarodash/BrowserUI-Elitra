'use strict';
// Elitra Desk: BaseWindow = tab strip (WebContentsView) + site tabs (WebContentsView each) + splitter + outside Claude console.
const { app, BaseWindow, WebContentsView, Menu, session, ipcMain, net, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');

const SELFTEST = process.argv.includes('--selftest');
const CFG = Object.assign({
  consoleUrl: 'http://127.0.0.1:8790/', apiOrigin: 'http://127.0.0.1:8790', pageScripts: [],
  startPage: 'https://github.com/', consoleWidth: 420,
}, JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8')));
const STRIP_H = 76, SPLIT_W = 6, MIN_CON = 280;
const SEARCH = 'https://www.google.com/search?q=';

if (SELFTEST) {
  app.setPath('userData', fs.mkdtempSync(path.join(require('os').tmpdir(), 'elitra-desk-st-')));  // fresh profile per run
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');  // the hidden test window must still paint
}
app.enableSandbox();  // every renderer sandboxed

let win, strip, splitter, consoleView, ses, switcher = null, switcherLoaded = null;
const tabs = [];            // {id, view, title, favicon, loading, url}
let activeId = null, nextId = 1;
let consoleOpen = true, consoleW = CFG.consoleWidth, fullscreenTab = null, userFs = false, switcherOn = false;
const TABS_FILE = () => path.join(app.getPath('userData'), 'tabs.json');

// ---------------------------------------------------------------------------------------------- helpers
const isWeb = (u) => /^https?:\/\//i.test(u);
function normalize(input) {
  const s = String(input || '').trim();
  if (!s) return null;
  if (isWeb(s)) return s;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[a-z0-9.-]+:\d+(\/|$)/i.test(s)) return SEARCH + encodeURIComponent(s); // no js:/file: etc.
  if (!/\s/.test(s) && (/^localhost(:\d+)?(\/|$)/i.test(s) || /^[^\s/]+\.[a-z]{2,}(:\d+)?([/?#]|$)/i.test(s) || /^\d+\.\d+\.\d+\.\d+/.test(s))) {
    return (/^(localhost|\d+\.\d+\.\d+\.\d+)/i.test(s) ? 'http://' : 'https://') + s;
  }
  return SEARCH + encodeURIComponent(s);
}
const active = () => tabs.find((t) => t.id === activeId);
let saveTimer = null;
function save() {
  if (SELFTEST) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const data = { urls: tabs.map((t) => t.view.webContents.getURL() || t.url).filter(isWeb), active: tabs.findIndex((t) => t.id === activeId), consoleOpen, consoleW };
      fs.mkdirSync(app.getPath('userData'), { recursive: true });
      fs.writeFileSync(TABS_FILE(), JSON.stringify(data));
    } catch (e) { console.error('save', e); }
  }, 300);
}

function pushState() {
  if (!strip || strip.webContents.isDestroyed()) return;
  const a = active(), wc = a && a.view.webContents;
  strip.webContents.send('state', {
    tabs: tabs.map((t) => ({ id: t.id, title: t.title, favicon: t.favicon, loading: t.loading, url: t.url, active: t.id === activeId })),
    url: a ? a.url : '', canBack: !!(wc && wc.navigationHistory.canGoBack()), canFwd: !!(wc && wc.navigationHistory.canGoForward()),
    loading: !!(a && a.loading), consoleOpen,
  });
  save();
}

function layout() {
  if (!win || win.isDestroyed()) return;
  const { width: W, height: H } = win.getContentBounds();
  const a = active();
  if (switcher) { switcher.setVisible(switcherOn); if (switcherOn) switcher.setBounds({ x: 0, y: 0, width: W, height: H }); }
  if (fullscreenTab) {  // the site's own HTML5 fullscreen (video): the tab fills the whole window
    strip.setVisible(false); splitter.setVisible(false); consoleView.setVisible(false);
    for (const t of tabs) { t.view.setVisible(t === fullscreenTab); if (t === fullscreenTab) t.view.setBounds({ x: 0, y: 0, width: W, height: H }); }
    return;
  }
  strip.setVisible(true);
  strip.setBounds({ x: 0, y: 0, width: W, height: STRIP_H });
  const cw = consoleOpen ? Math.max(MIN_CON, Math.min(consoleW, W - 300)) : 0;
  const siteW = W - (cw ? cw + SPLIT_W : 0);
  splitter.setVisible(!!cw); consoleView.setVisible(!!cw);
  if (cw) {
    splitter.setBounds({ x: siteW, y: STRIP_H, width: SPLIT_W, height: H - STRIP_H });
    consoleView.setBounds({ x: siteW + SPLIT_W, y: STRIP_H, width: cw, height: H - STRIP_H });
  }
  for (const t of tabs) {
    const on = !!a && t.id === a.id;
    t.view.setVisible(on);
    if (on) t.view.setBounds({ x: 0, y: STRIP_H, width: siteW, height: H - STRIP_H });
  }
}

// ---------------------------------------------------------------------------------------------- page script injection
function pageScriptSource() {
  for (const p of CFG.pageScripts) { try { return { p, code: fs.readFileSync(p, 'utf8') }; } catch (_) { /* next */ } }
  return null;
}
// Runs as `async function (panel) { <code> }`, like the Tampermonkey bridge does; the returned function is the cleanup.
function injectPageScript(t) {
  const wc = t.view.webContents;
  if (wc.isDestroyed() || !isWeb(wc.getURL())) return;
  const src = pageScriptSource();
  if (!src) return;
  const code = `(async () => {
    try {
      if (globalThis.__elitraStop) { try { globalThis.__elitraStop(); } catch (_) {} globalThis.__elitraStop = null; }
      const run = async function (panel) {\n${src.code}\n};
      const stop = await run(globalThis.elitraPanel);
      if (typeof stop === 'function') globalThis.__elitraStop = stop;
    } catch (e) { console.error('[elitra page script]', e && e.stack || e); }
  })()`;
  wc.send('elitra:inject', code);
}

ipcMain.handle('panel:fetch', async (event, req) => {
  const ok = tabs.some((t) => t.view.webContents.id === event.sender.id) && event.senderFrame === event.sender.mainFrame;
  if (!ok) return { error: 'panel.fetch: not allowed here' };
  let u; try { u = new URL(req.url); } catch (_) { return { error: 'panel.fetch: bad url' }; }
  if (u.origin !== CFG.apiOrigin) return { error: 'panel.fetch: only ' + CFG.apiOrigin };
  const method = req.method === 'POST' ? 'POST' : 'GET';
  const headers = { 'X-Claude-Page-Script': 'elitra-desk' };
  if (method === 'POST') headers['Content-Type'] = 'application/json';
  try {
    const r = await net.fetch(u.href, { method, headers, body: method === 'POST' ? String(req.body || '') : undefined, redirect: 'manual', signal: AbortSignal.timeout(10000) });
    return { status: r.status, text: await r.text() };
  } catch (e) { return { error: 'panel.fetch: ' + (e && e.message || e) }; }
});

// ---------------------------------------------------------------------------------------------- Claude console (outside)
async function fillConsole(text) {
  if (!consoleOpen) { consoleOpen = true; layout(); pushState(); }
  const js = `(() => {
    const tas = [...document.querySelectorAll('textarea')];
    const ta = tas.find((e) => e.offsetParent !== null) || tas[0];
    if (!ta) return false;
    const add = ${JSON.stringify(text)};
    const v = ta.value ? ta.value.replace(/\\s*$/, '') + '\\n' + add : add;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(ta, v);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.focus(); ta.setSelectionRange(v.length, v.length);
    return true;
  })()`;
  consoleView.webContents.focus();
  try { return await consoleView.webContents.executeJavaScript(js); } catch (e) { return false; }
}

// ---------------------------------------------------------------------------------------------- right-click menu
function showContextMenu(t, params) {
  const wc = t.view.webContents;
  const items = [];
  const sel = params.selectionText && params.selectionText.trim();
  if (params.linkURL) {
    items.push({ label: 'Открыть ссылку в новой вкладке', click: () => createTab(params.linkURL) });
    items.push({ label: 'Копировать адрес ссылки', click: () => clipboard.writeText(params.linkURL) });
    items.push({ type: 'separator' });
  }
  if (params.mediaType === 'image' && params.srcURL) {
    items.push({ label: 'Открыть картинку в новой вкладке', click: () => createTab(params.srcURL) });
    items.push({ label: 'Копировать адрес картинки', click: () => clipboard.writeText(params.srcURL) });
    items.push({ type: 'separator' });
  }
  if (params.isEditable) {
    items.push({ label: 'Вырезать', role: 'cut', enabled: params.editFlags.canCut });
    items.push({ label: 'Копировать', role: 'copy', enabled: params.editFlags.canCopy });
    items.push({ label: 'Вставить', role: 'paste', enabled: params.editFlags.canPaste });
    items.push({ label: 'Выделить всё', role: 'selectAll' });
  } else if (sel) {
    items.push({ label: 'Копировать', role: 'copy' });
  }
  if (!params.isEditable && !sel && !params.linkURL) {
    items.push({ label: 'Назад', enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() });
    items.push({ label: 'Вперёд', enabled: wc.navigationHistory.canGoForward(), click: () => wc.navigationHistory.goForward() });
    items.push({ label: 'Обновить', click: () => wc.reload() });
  }
  items.push({ type: 'separator' });
  const what = sel ? '«' + sel.slice(0, 500) + '»' : params.linkURL ? params.linkURL : params.srcURL ? params.srcURL : '';
  items.push({ label: 'Спросить Claude об этом', click: () => fillConsole(`[ПКМ на ${params.pageURL || wc.getURL()}]${what ? ' ' + what : ''} `) });
  items.push({ label: 'Просмотреть код', click: () => wc.inspectElement(params.x, params.y) });
  Menu.buildFromTemplate(items).popup({ window: win });
}

// ---------------------------------------------------------------------------------------------- tabs
function createTab(url, { activate = true } = {}) {
  const view = new WebContentsView({ webPreferences: {
    session: ses, preload: path.join(__dirname, 'preload-tab.js'),
    sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, backgroundThrottling: !SELFTEST,
  } });
  view.setBackgroundColor('#ffffff');
  const t = { id: nextId++, view, title: '', favicon: '', loading: true, url: url || CFG.startPage };
  tabs.push(t);
  win.contentView.addChildView(view);
  if (switcher) win.contentView.addChildView(switcher);  // keep the switcher overlay on top
  const wc = view.webContents;
  wc.setWindowOpenHandler(({ url: u, disposition }) => {
    if (isWeb(u)) createTab(u, { activate: disposition !== 'background-tab' });
    return { action: 'deny' };
  });
  const upd = () => { if (!wc.isDestroyed()) { t.url = wc.getURL() || t.url; pushState(); } };
  wc.on('page-title-updated', (_e, title) => { t.title = title; upd(); });
  wc.on('page-favicon-updated', (_e, icons) => { t.favicon = icons[0] || ''; upd(); });
  wc.on('did-start-loading', () => { t.loading = true; upd(); });
  wc.on('did-stop-loading', () => { t.loading = false; upd(); });
  wc.on('did-navigate', () => { t.favicon = ''; upd(); });
  wc.on('did-navigate-in-page', upd);
  wc.on('dom-ready', () => injectPageScript(t));
  wc.on('did-fail-load', (_e, code, desc, failedUrl, isMain) => {
    if (!isMain || code === -3) return;  // -3 = aborted by a new navigation
    const html = `<meta charset=utf-8><body style="font:16px Segoe UI;background:#0d1117;color:#e6edf3;padding:48px"><h2>Не удалось открыть страницу</h2><p>${String(failedUrl).replace(/[<&]/g, '')}</p><p style="color:#8b949e">${String(desc).replace(/[<&]/g, '')}</p>`;
    wc.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  });
  wc.on('context-menu', (_e, params) => showContextMenu(t, params));
  wc.on('before-input-event', (e, input) => shortcut(e, input));
  wc.on('enter-html-full-screen', () => { fullscreenTab = t; win.setFullScreen(true); layout(); });
  wc.on('leave-html-full-screen', () => { fullscreenTab = null; win.setFullScreen(userFs); layout(); });
  wc.on('render-process-gone', () => { t.loading = false; upd(); });
  wc.loadURL(t.url).catch(() => {});
  if (activate) activateTab(t.id); else { layout(); pushState(); }
  return t;
}
function activateTab(id) {
  if (!tabs.some((t) => t.id === id)) return;
  activeId = id; layout(); pushState();
  if (!switcherOn) { const a = active(); if (a) a.view.webContents.focus(); }
}
function closeTab(id) {
  const i = tabs.findIndex((t) => t.id === id);
  if (i < 0) return;
  const [t] = tabs.splice(i, 1);
  if (fullscreenTab === t) { fullscreenTab = null; win.setFullScreen(userFs); }
  win.contentView.removeChildView(t.view);
  t.view.webContents.close();
  if (!tabs.length) createTab(CFG.startPage);
  else if (activeId === id) activateTab(tabs[Math.min(i, tabs.length - 1)].id);
  else { layout(); pushState(); }
}
function cycle(d) {
  if (tabs.length < 2) return;
  const i = tabs.findIndex((t) => t.id === activeId);
  activateTab(tabs[(i + d + tabs.length) % tabs.length].id);
}
function focusAddress() { strip.webContents.focus(); strip.webContents.send('focus-address'); }
function toggleConsole() { consoleOpen = !consoleOpen; layout(); pushState(); }
function focusTab() { const a = active(); if (a) a.view.webContents.focus(); }
function focusConsole() {
  if (consoleOpen && consoleView.webContents.isFocused()) { focusTab(); return; }  // second press: back to the site
  if (!consoleOpen) { consoleOpen = true; layout(); pushState(); }
  consoleView.webContents.focus();
  consoleView.webContents.executeJavaScript(`(() => { const t = [...document.querySelectorAll('textarea')].find((e) => e.offsetParent !== null); if (t) t.focus(); })()`).catch(() => {});
}
function toggleFullscreen() { if (fullscreenTab) return; userFs = !userFs; win.setFullScreen(userFs); }

// ---------------------------------------------------------------------------------------------- quick switcher (Ctrl+K) / key help
async function pinnedLinks() {
  try {
    const r = await net.fetch(CFG.apiOrigin + '/api/console', { headers: { 'X-Claude-Page-Script': 'elitra-desk' }, signal: AbortSignal.timeout(2500) });
    const d = await r.json();
    return ((d.ui && d.ui.pinned) || []).filter((p) => isWeb(p.href)).map((p) => ({ kind: 'закреплено', title: p.label || p.href, sub: p.href, href: p.href }));
  } catch (_) { return []; }
}
async function showSwitcher(mode = 'switch') {
  await switcherLoaded;
  const items = mode === 'help' ? [
    ['F11', 'Полный экран окна'], ['Ctrl+K', 'Быстрый переход (вкладки, закреплённые ссылки, консоль)'], ['Ctrl+1 … Ctrl+9', 'Вкладка N (9 — последняя)'],
    ['Ctrl+Tab', 'Следующая вкладка (Ctrl+Shift+Tab — предыдущая)'], ['Ctrl+` / Ctrl+J', 'Консоль Claude справа: показать и в фокус / обратно на сайт'],
    ['Ctrl+Shift+L', 'Консоль Claude внутри вкладки'], ['Ctrl+T / Ctrl+W', 'Новая / закрыть вкладку'], ['Ctrl+L', 'Адресная строка'],
    ['F5 / Ctrl+R', 'Обновить'], ['Alt+← / Alt+→', 'Назад / вперёд'], ['F12', 'Инструменты разработчика'],
  ].map(([k, t]) => ({ kind: k, title: t })) : [
    ...tabs.map((t, i) => ({ kind: 'вкладка ' + (i + 1), title: t.title || t.url, sub: t.url, tab: t.id })),
    { kind: 'консоль', title: 'Консоль Claude', console: true },
    ...(await pinnedLinks()),
  ];
  switcherOn = true; win.contentView.addChildView(switcher);  // re-adding puts it on top
  layout();
  switcher.webContents.send('switcher', { mode, items });
  switcher.webContents.focus();
}
function hideSwitcher() { if (!switcherOn) return; switcherOn = false; layout(); if (!fullscreenTab) focusTab(); }
ipcMain.on('ui:help', () => showSwitcher('help'));
ipcMain.on('ui:switcher-ready', () => {});
ipcMain.on('ui:close-switcher', hideSwitcher);
ipcMain.on('ui:pick', (_e, it) => {
  hideSwitcher();
  if (it.tab) activateTab(it.tab);
  else if (it.console) focusConsole();
  else if (it.href && isWeb(it.href)) { const a = active(); if (a) { a.view.webContents.loadURL(it.href).catch(() => {}); focusTab(); } }
});

// Works while focus is inside any view (every webContents calls this from before-input-event).
function shortcut(e, input) {
  if (input.type !== 'keyDown') return;
  const k = input.key, kl = k.toLowerCase(), c = input.control || input.meta, a = active();
  const wc = a && a.view.webContents;
  const done = (fn) => { e.preventDefault(); fn(); };
  if (k === 'F11') done(toggleFullscreen);
  else if (c && !input.alt && /^[1-9]$/.test(k)) done(() => { const t = k === '9' ? tabs[tabs.length - 1] : tabs[+k - 1]; if (t) activateTab(t.id); });
  else if (c && (k === '`' || kl === 'j') && !input.shift) done(focusConsole);
  else if (c && input.shift && kl === 'l') done(() => { if (wc) { wc.focus(); wc.send('elitra:focus-console'); } });
  else if (c && kl === 'k') done(() => (switcherOn ? hideSwitcher() : showSwitcher()));
  else if (c && !input.alt && kl === 't' && !input.shift) done(() => createTab(CFG.startPage));
  else if (c && kl === 'w') done(() => a && closeTab(a.id));
  else if (c && k === 'Tab') done(() => cycle(input.shift ? -1 : 1));
  else if (c && kl === 'l') done(focusAddress);
  else if (k === 'F5' || (c && kl === 'r')) done(() => wc && (input.shift ? wc.reloadIgnoringCache() : wc.reload()));
  else if (input.alt && k === 'ArrowLeft') done(() => wc && wc.navigationHistory.goBack());
  else if (input.alt && k === 'ArrowRight') done(() => wc && wc.navigationHistory.goForward());
  else if (k === 'F12') done(() => wc && wc.toggleDevTools());
}

// ---------------------------------------------------------------------------------------------- window
function createWindow() {
  win = new BaseWindow({ width: 1500, height: 900, minWidth: 800, minHeight: 500, show: false, backgroundColor: '#0d1117', title: 'Elitra Desk' });
  const uiPrefs = { session: ses, preload: path.join(__dirname, 'preload-ui.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: !SELFTEST };
  strip = new WebContentsView({ webPreferences: uiPrefs });
  splitter = new WebContentsView({ webPreferences: uiPrefs });
  consoleView = new WebContentsView({ webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: !SELFTEST } });
  for (const v of [strip, splitter, consoleView]) win.contentView.addChildView(v);
  // quick-switcher overlay: created and loaded up front like the strip (hidden until Ctrl+K)
  switcher = new WebContentsView({ webPreferences: uiPrefs });
  switcher.setBackgroundColor('#00000000'); switcher.setVisible(false);
  win.contentView.addChildView(switcher);
  switcher.webContents.on('before-input-event', (e, i) => shortcut(e, i));
  switcherLoaded = switcher.webContents.loadFile(path.join(__dirname, 'ui', 'switcher.html'));
  strip.webContents.loadFile(path.join(__dirname, 'ui', 'strip.html'));
  splitter.webContents.loadFile(path.join(__dirname, 'ui', 'splitter.html'));
  consoleView.webContents.loadURL(CFG.consoleUrl).catch(() => {});
  consoleView.setBackgroundColor('#010409');

  // the console is a local page: keep it on its origin, anything else goes to a tab
  const cwc = consoleView.webContents;
  cwc.setWindowOpenHandler(({ url }) => { if (isWeb(url)) createTab(url); return { action: 'deny' }; });
  cwc.on('will-navigate', (e, url) => { if (new URL(url).origin !== new URL(CFG.consoleUrl).origin) { e.preventDefault(); if (isWeb(url)) createTab(url); } });
  cwc.on('did-fail-load', (_e, code, _d, _u, isMain) => { if (isMain && code !== -3) setTimeout(() => { if (!cwc.isDestroyed()) cwc.loadURL(CFG.consoleUrl).catch(() => {}); }, 3000); });
  for (const v of [strip, splitter, consoleView]) v.webContents.on('before-input-event', (e, i) => shortcut(e, i));
  strip.webContents.on('will-navigate', (e) => e.preventDefault());
  strip.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  win.on('resize', layout);
  win.on('closed', () => { win = null; });
  layout();
  // selftest: a fully transparent window far off-screen, so Chromium still treats the views as visible and paints
  if (SELFTEST) { win.setOpacity(0); win.setBounds({ x: -3000, y: 0, width: 1500, height: 900 }); win.showInactive(); } else win.show();
}

ipcMain.on('ui:ready', pushState);
ipcMain.on('ui:new-tab', () => createTab(CFG.startPage));
ipcMain.on('ui:close-tab', (_e, id) => closeTab(id));
ipcMain.on('ui:activate', (_e, id) => activateTab(id));
ipcMain.on('ui:go', (_e, text) => { const u = normalize(text), a = active(); if (u && a) { a.view.webContents.loadURL(u).catch(() => {}); a.view.webContents.focus(); } });
ipcMain.on('ui:back', () => { const a = active(); if (a) a.view.webContents.navigationHistory.goBack(); });
ipcMain.on('ui:forward', () => { const a = active(); if (a) a.view.webContents.navigationHistory.goForward(); });
ipcMain.on('ui:reload', () => { const a = active(); if (!a) return; if (a.loading) a.view.webContents.stop(); else a.view.webContents.reload(); });
ipcMain.on('ui:toggle-console', toggleConsole);
ipcMain.on('ui:drag', (_e, screenX) => {
  if (screenX == null) { save(); return; }
  const b = win.getContentBounds();
  consoleW = Math.round(Math.max(MIN_CON, Math.min(b.x + b.width - screenX - SPLIT_W / 2, b.width - 300)));
  layout();
});

function setupSession() {
  ses = session.fromPartition('persist:elitra');
  ses.setUserAgent(ses.getUserAgent().replace(/\s(Electron|elitra-desk|browserui-elitra|desk)\/\S+/gi, ''));  // look like plain Chrome
  const allowed = new Set(['clipboard-sanitized-write', 'fullscreen', 'pointerLock']);
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(allowed.has(perm)));
  ses.setPermissionCheckHandler((_wc, perm) => allowed.has(perm));
}

app.whenReady().then(async () => {
  setupSession();
  createWindow();
  let saved = null;
  try { if (!SELFTEST) saved = JSON.parse(fs.readFileSync(TABS_FILE(), 'utf8')); } catch (_) { /* first start */ }
  if (saved) { consoleOpen = saved.consoleOpen !== false; if (saved.consoleW) consoleW = saved.consoleW; }
  const urls = saved && saved.urls && saved.urls.length ? saved.urls : [CFG.startPage];
  if (SELFTEST) { await require('./selftest').run({ createTab, tabs, win: () => win, strip: () => strip, consoleView: () => consoleView, fillConsole, closeTab, activateTab, layout, ses, showSwitcher, hideSwitcher, switcher: () => switcher, focusConsole, shortcut, state: () => ({ userFs, fullscreenTab: !!fullscreenTab, switcherOn }) }); return; }
  urls.forEach((u) => createTab(u, { activate: false }));
  const i = saved && saved.active >= 0 && saved.active < tabs.length ? saved.active : 0;
  activateTab(tabs[i].id);
});
app.on('window-all-closed', () => app.quit());
