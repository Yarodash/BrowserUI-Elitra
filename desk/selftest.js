'use strict';
// npm start -- --selftest : hidden window, two tabs (GitHub, YouTube), checks that the page script ran, takes PNGs.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const race = (p, ms = 10000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitLoad = (wc, ms = 45000) => new Promise((res) => {
  const t = setTimeout(() => res(false), ms);
  const ok = () => { clearTimeout(t); res(true); };
  if (!wc.isLoading() && wc.getURL()) ok(); else wc.once('did-stop-loading', ok);
});
const PROBE = `(() => ({
  url: location.href, title: document.title,
  ids: [...document.querySelectorAll('[id^="elitra"]')].map((e) => e.id),
  claudeButtons: [...document.querySelectorAll('button,div,span,a')].filter((e) => e.children.length === 0 && /^\\s*Claude\\s*$/.test(e.textContent)).length,
  panelVisibleToSite: typeof window.elitraPanel !== 'undefined',
  trustedTypes: typeof trustedTypes !== 'undefined',
}))()`;

async function snap(view, name) {
  try {
    const img = await view.webContents.capturePage();
    const file = path.join(__dirname, 'selftest-' + name + '.png');
    fs.writeFileSync(file, img.toPNG());
    const s = img.getSize();
    return { file, w: s.width, h: s.height };
  } catch (e) { return { error: String(e) }; }
}

exports.run = async (d) => {
  const out = { ok: false, tabs: [] };
  const hardStop = setTimeout(() => { out.error = 'timeout'; finish(); }, 110000);
  const finish = () => { clearTimeout(hardStop); fs.writeFileSync(path.join(__dirname, 'selftest-result.json'), JSON.stringify(out, null, 2)); console.log('SELFTEST_RESULT ' + JSON.stringify(out, null, 2)); app.exit(out.ok ? 0 : 1); };
  const step = (s) => { out.step = s; fs.writeFileSync(path.join(__dirname, 'selftest-result.json'), JSON.stringify(out, null, 2)); };
  try {
    const errs = [];
    const gh = d.createTab('https://github.com/');
    const yt = d.createTab('https://www.youtube.com/');
    for (const t of [gh, yt]) t.view.webContents.on('console-message', (_e, ...a) => { const m = a[0] && a[0].message !== undefined ? a[0].message : a[2]; if (/elitra/i.test(String(m))) errs.push(String(m).slice(0, 300)); });
    out.events = [];
    for (const [n, t] of [['gh', gh], ['yt', yt], ['console', { view: d.consoleView() }]]) for (const ev of ['did-start-loading', 'did-stop-loading', 'dom-ready', 'did-fail-load']) t.view.webContents.on(ev, (_e, c, desc) => out.events.push(n + ':' + ev + (c ? ' ' + c + ' ' + desc : '')));
    step('loading'); out.loaded = await Promise.all([waitLoad(gh.view.webContents), waitLoad(yt.view.webContents), waitLoad(d.consoleView().webContents)]);
    step('wait'); await sleep(7000);  // page script mounts, polls the server
    for (const t of [gh, yt]) out.tabs.push(await race(t.view.webContents.executeJavaScript(PROBE)).catch((e) => ({ error: String(e) })));
    out.pageScriptErrors = errs;
    out.scriptFile = (JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8')).pageScripts || []).find((p) => fs.existsSync(p));

    // outside console: composer fill
    step('fill'); out.consoleFill = await d.fillConsole('[ПКМ на https://github.com/] «тест»');
    await sleep(500);
    out.consoleComposer = await race(d.consoleView().webContents.executeJavaScript(`(() => { const t = document.querySelector('textarea'); return t ? t.value : null; })()`)).catch(() => null);

    // window.open -> new internal tab
    step('open'); const before = d.tabs.length;
    await gh.view.webContents.executeJavaScript(`window.open('https://example.com/', '_blank'); 1`, true);
    await sleep(2500);
    out.windowOpenNewTab = d.tabs.length === before + 1;
    if (out.windowOpenNewTab) d.closeTab(d.tabs[d.tabs.length - 1].id);

    // keyboard: simulated key events through the same handler every webContents uses
    const key = (k, o = {}) => d.shortcut({ preventDefault() {} }, Object.assign({ type: 'keyDown', key: k, control: false, shift: false, alt: false, meta: false }, o));
    step('keys');
    out.keys = {};
    key('1', { control: true }); out.keys.ctrl1 = d.tabs[0] && d.state().activeFirst !== false;
    key('Tab', { control: true }); key('Tab', { control: true });
    key('F11'); await sleep(600); out.keys.f11On = d.win().isFullScreen(); key('F11'); await sleep(600); out.keys.f11Off = !d.win().isFullScreen();
    await d.showSwitcher(); await sleep(800);
    out.keys.switcherOn = d.state().switcherOn;
    out.png = {}; out.png.switcher = await snap({ webContents: d.switcher().webContents }, 'switcher');
    d.hideSwitcher();
    await d.showSwitcher('help'); await sleep(500); out.png.help = await snap({ webContents: d.switcher().webContents }, 'help'); d.hideSwitcher();
    // site fullscreen (as a video would request it)
    await race(yt.view.webContents.executeJavaScript(`document.documentElement.requestFullscreen().then(() => 1, (e) => String(e))`, true)).catch((e) => String(e));
    await sleep(1200);
    out.keys.htmlFullscreen = d.state().fullscreenTab; out.keys.htmlFsBounds = yt.view.getBounds(); out.keys.winFs = d.win().isFullScreen();
    await yt.view.webContents.executeJavaScript('document.exitFullscreen()', true).catch(() => {}); await sleep(1200);
    out.keys.htmlFsLeft = !d.state().fullscreenTab && !d.win().isFullScreen();

    // PNGs: strip, each site tab (activate it), console
    step('png'); Object.assign(out.png, { strip: await snap(d.strip(), 'strip'), console: await snap(d.consoleView(), 'console') });
    d.activateTab(gh.id); await sleep(1200); out.png.github = await snap(gh.view, 'github');
    d.activateTab(yt.id); await sleep(1200); out.png.youtube = await snap(yt.view, 'youtube');

    const hasScript = (p) => p.ids.length > 0 || p.claudeButtons > 0;
    out.ok = out.tabs.every(hasScript) && !out.tabs.some((p) => p.panelVisibleToSite) && out.windowOpenNewTab && out.consoleFill === true && out.keys.f11On && out.keys.f11Off && out.keys.switcherOn && out.keys.htmlFullscreen && out.keys.htmlFsLeft;
  } catch (e) { out.error = String(e && e.stack || e); }
  finish();
};
