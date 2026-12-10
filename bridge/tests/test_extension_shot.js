// Offline test of extension/background.js screenshots with a fake chrome.* API (no browser).
// Run from the project root:  node bridge/tests/test_extension_shot.js
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'extension', 'background.js'), 'utf8');

function load({ tab, win, check = true, hang = false }) {
  const log = [];
  const ev = (name) => { const ls = []; return { addListener: (f) => ls.push(f), removeListener: (f) => ls.splice(ls.indexOf(f) >>> 0, 1), ls, name }; };
  const onEvent = ev('debugger.onEvent');
  const onMessage = ev('runtime.onMessage');
  const chrome = {
    runtime: { getManifest: () => ({ version: '1.1.0' }), onMessage, onInstalled: ev(), reload: () => log.push('reload') },
    storage: { session: { get: async () => ({}), set: async () => {} } },
    tabs: {
      get: async () => tab, query: async () => [], update: async () => tab, sendMessage: async () => {},
      captureVisibleTab: async () => { log.push('captureVisibleTab'); return 'data:image/png;base64,VIS'; },
      onCreated: ev(), onActivated: ev(), onAttached: ev(), onMoved: ev(), onRemoved: ev(), onUpdated: ev(),
    },
    windows: { get: async () => win, update: async () => win },
    scripting: { executeScript: async () => [] },
    debugger: {
      onEvent,
      attach: async (t) => { log.push('attach:' + t.tabId); },
      detach: async () => { log.push('detach'); },
      sendCommand: async (t, method, params) => {
        log.push(method + (params && Object.keys(params).length ? ' ' + JSON.stringify(params) : ''));
        if (method === 'Page.startScreencast') setTimeout(() => onEvent.ls.forEach((f) => f({ tabId: t.tabId }, 'Page.screencastFrame', { sessionId: 7 })), 1);
        if (method === 'Page.getLayoutMetrics') {
          return { cssContentSize: { width: 1000.4, height: 30000 }, visualViewport: { clientWidth: 2000 }, cssVisualViewport: { clientWidth: 1000 } };
        }
        if (method === 'Page.captureScreenshot') {
          await new Promise((r) => setTimeout(r, 5));
          if (hang) return new Promise(() => {});
          return { data: 'SHOT' };
        }
        return {};
      },
    },
  };
  const fetches = [];
  const fetch = async (url, opts) => {
    fetches.push({ url, opts, body: JSON.parse(opts.body) });
    const p = new URL(url).pathname;
    if (p === '/ext/check') return { ok: check, status: check ? 200 : 403, json: async () => (check ? { ok: true } : { ok: false, error: 'no such command' }) };
    return { ok: true, status: 200, json: async () => ({ ok: true, path: 'D:\\shots\\t1.png', width: 4, height: 3, bytes: 99 }) };
  };
  const ctx = vm.createContext({ chrome, fetch, console, setTimeout, clearTimeout, URL, Promise });
  vm.runInContext(SRC, ctx);
  const ask = (msg, sender = { tab: { id: tab.id }, frameId: 0 }) => new Promise((resolve) => {
    const listener = onMessage.ls[0];
    assert.strictEqual(listener(msg, sender, resolve), true);
  });
  return { log, fetches, ask };
}

const hiddenTab = { id: 5, windowId: 1, active: false };
const front = { id: 5, windowId: 1, active: true };
const focused = { id: 1, focused: true, state: 'normal' };

async function main() {
  // 1. a background tab: check with the bridge, debugger + tiny screencast around the capture, upload, detach
  {
    const t = load({ tab: hiddenTab, win: focused });
    const r = await t.ask({ cmd: 'screenshot', cid: 'b-1', port: 9999 });
    assert.ok(r.ok, JSON.stringify(r));
    assert.deepStrictEqual(r.data.path, 'D:\\shots\\t1.png');
    assert.strictEqual(r.data.method, 'debugger');
    const names = t.log.map((x) => x.split(' ')[0]);
    assert.deepStrictEqual(names.filter((x) => x !== 'Page.screencastFrameAck'),
      ['attach:5', 'Page.enable', 'Page.startScreencast', 'Page.captureScreenshot', 'Page.stopScreencast', 'detach']);
    assert.ok(names.includes('Page.screencastFrameAck'), 'screencast frames are acked');
    assert.ok(t.log.some((x) => x.startsWith('Page.startScreencast') && x.includes('"maxWidth":32')));
    assert.ok(t.log.some((x) => x.startsWith('Page.captureScreenshot') && x.includes('"fromSurface":true')));
    assert.deepStrictEqual(t.fetches.map((f) => f.url), ['http://127.0.0.1:9999/ext/check', 'http://127.0.0.1:9999/ext/shot']);
    assert.deepStrictEqual(t.fetches[0].body, { id: 'b-1', op: 'screenshot' });
    assert.strictEqual(t.fetches[1].body.data, 'SHOT');
    for (const f of t.fetches) {  // a simple request: no custom header, so never a CORS preflight
      assert.deepStrictEqual(Object.keys(f.opts.headers), ['Content-Type']);
      assert.strictEqual(f.opts.headers['Content-Type'], 'text/plain');
      assert.strictEqual(f.opts.method, 'POST');
    }
  }
  // 2. the visible tab of the focused window: captureVisibleTab, no debugger (no infobar)
  {
    const t = load({ tab: front, win: focused });
    const r = await t.ask({ cmd: 'screenshot', cid: 'b-2' });
    assert.ok(r.ok, JSON.stringify(r));
    assert.strictEqual(r.data.method, 'visible');
    assert.deepStrictEqual(t.log, ['captureVisibleTab']);
    assert.strictEqual(t.fetches[0].url, 'http://127.0.0.1:8766/ext/check', 'default port');
    assert.strictEqual(t.fetches[1].body.data, 'data:image/png;base64,VIS');
  }
  // 3. the visible tab of an unfocused window (maybe covered by other windows): debugger route
  {
    const t = load({ tab: front, win: { id: 1, focused: false, state: 'normal' } });
    const r = await t.ask({ cmd: 'screenshot', cid: 'b-3' });
    assert.strictEqual(r.data.method, 'debugger');
  }
  // 4. the bridge does not know the command id (a page posted it): nothing is captured
  {
    const t = load({ tab: hiddenTab, win: focused, check: false });
    const r = await t.ask({ cmd: 'screenshot', cid: 'forged' });
    assert.strictEqual(r.ok, false);
    assert.match(r.error, /отказал \(403\)/);
    assert.deepStrictEqual(t.log, []);
    assert.strictEqual(t.fetches.length, 1);
  }
  // 5. full page: clip of the content size, captureBeyondViewport, cut at 16384 device px (dpr 2 -> 8192 css px)
  {
    const t = load({ tab: front, win: focused });
    const r = await t.ask({ cmd: 'screenshot', cid: 'b-5', fullPage: true });
    assert.ok(r.ok, JSON.stringify(r));
    assert.strictEqual(r.data.method, 'debugger-full');
    assert.strictEqual(r.data.truncated, true);
    const cap = JSON.parse(t.log.find((x) => x.startsWith('Page.captureScreenshot')).slice('Page.captureScreenshot '.length));
    assert.deepStrictEqual(cap, { format: 'png', fromSurface: true, clip: { x: 0, y: 0, width: 1001, height: 8192, scale: 1 }, captureBeyondViewport: true });
  }
  // 6. only from the top page of a tab, and only with a command id
  {
    const t = load({ tab: hiddenTab, win: focused });
    assert.strictEqual((await t.ask({ cmd: 'screenshot', cid: 'x' }, { tab: { id: 5 }, frameId: 3 })).ok, false);
    assert.strictEqual((await t.ask({ cmd: 'screenshot' })).ok, false);
    assert.strictEqual(t.fetches.length, 0);
  }
  // 7. ext_reload: checked with the bridge, then chrome.runtime.reload
  {
    const t = load({ tab: hiddenTab, win: focused });
    const r = await t.ask({ cmd: 'ext_reload', cid: 'b-7' });
    assert.ok(r.ok && r.data.reloading);
    assert.deepStrictEqual(t.fetches[0].body, { id: 'b-7', op: 'ext_reload' });
    await new Promise((res) => setTimeout(res, 400));
    assert.deepStrictEqual(t.log, ['reload']);
  }
  // 8. two captures at once run one after the other (one debugger attach at a time)
  {
    const t = load({ tab: hiddenTab, win: focused });
    await Promise.all([t.ask({ cmd: 'screenshot', cid: 'c-1' }), t.ask({ cmd: 'screenshot', cid: 'c-2' })]);
    const seq = t.log.filter((x) => x.startsWith('attach') || x === 'detach');
    assert.deepStrictEqual(seq, ['attach:5', 'detach', 'attach:5', 'detach']);
  }
  console.log('extension screenshot tests: OK');
}

// ---------------------------------------------------------------------------------------------- content.js
const CONTENT = fs.readFileSync(path.join(__dirname, '..', '..', 'extension', 'content.js'), 'utf8');
function page({ console: withConsole = false } = {}) {
  const listeners = [], posted = [], sent = [];
  const win = {
    addEventListener: (t, f) => listeners.push(f),
    removeEventListener: (t, f) => { const i = listeners.indexOf(f); if (i >= 0) listeners.splice(i, 1); },
    postMessage: (data) => { posted.push(JSON.parse(JSON.stringify(data))); setTimeout(() => listeners.slice().forEach((f) => f({ source: win, data })), 0); },
  };
  const runtime = () => ({
    id: 'ext',
    sendMessage: (msg, cb) => { sent.push(JSON.parse(JSON.stringify(msg))); setTimeout(() => cb({ ok: true, data: { got: msg.cmd } }), 0); },
    onMessage: { addListener() {} },
  });
  let rt = runtime();
  const inject = (fresh) => {  // fresh: a new chrome.runtime, as after the extension reloaded
    if (fresh) rt = runtime();
    vm.runInContext(CONTENT, vm.createContext({
      window: win, location: { origin: 'https://site.example' }, chrome: { runtime: rt },
      document: { getElementById: () => (withConsole ? {} : null) }, setInterval: () => 0, clearInterval() {}, setTimeout, Object,
    }));
  };
  return { win, posted, sent, get rt() { return rt; }, inject, listeners };
}
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

async function contentTests() {
  // screenshot works in any page (no console), acks first, passes cid/port/fullPage on
  {
    const p = page();
    p.inject();
    await tick();
    p.posted.length = 0; p.sent.length = 0;
    p.win.postMessage({ __elitra: 'req', id: 'q1', cmd: 'screenshot', cid: 'b-9', port: 9999, fullPage: true });
    await tick();
    const mine = p.posted.filter((m) => m.id === 'q1' && m.__elitra !== 'req');
    assert.deepStrictEqual(mine.map((m) => m.__elitra), ['ack', 'res']);
    assert.deepStrictEqual(p.sent, [{ cmd: 'screenshot', cid: 'b-9', port: 9999, fullPage: true, clip: null }]);
    // without a cid nothing happens
    p.sent.length = 0;
    p.win.postMessage({ __elitra: 'req', id: 'q2', cmd: 'screenshot' });
    await tick();
    assert.deepStrictEqual(p.sent, []);
    // reload / list only for pages with the console
    p.win.postMessage({ __elitra: 'req', id: 'q3', cmd: 'reload' });
    await tick();
    assert.deepStrictEqual(p.sent, []);
    assert.strictEqual(p.posted.find((m) => m.id === 'q3' && m.__elitra === 'res').ok, false);
  }
  {
    const p = page({ console: true });
    p.inject();
    await tick();
    p.sent.length = 0;
    p.win.postMessage({ __elitra: 'req', id: 'q4', cmd: 'reload' });
    await tick();
    assert.deepStrictEqual(p.sent, [{ cmd: 'reload' }]);
  }
  // the extension reloaded: the orphaned copy steps aside, the injected copy answers exactly once
  {
    const p = page();
    p.inject();
    p.inject();  // a live copy is already there: the second one does nothing
    assert.strictEqual(p.listeners.length, 1);
    p.rt.id = undefined;  // the extension reloaded: this copy is orphaned
    p.inject(true);       // background.js injects the new copy
    assert.strictEqual(p.listeners.length, 2);
    await tick();
    p.posted.length = 0;
    p.win.postMessage({ __elitra: 'req', id: 'q5', cmd: 'hello' });
    await tick();
    assert.strictEqual(p.posted.filter((m) => m.id === 'q5' && m.__elitra === 'res').length, 1);
    assert.strictEqual(p.listeners.length, 1, 'the orphan removed its listener');
  }
  console.log('content.js tests: OK');
}
main().then(contentTests).catch((e) => { console.error(e); process.exit(1); });
