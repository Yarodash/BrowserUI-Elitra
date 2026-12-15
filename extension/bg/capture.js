// Screenshots for the bridge (op screenshot): the worker captures the tab and uploads the PNG itself, the page never sees it.
import { bridgeJson } from './net.js';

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

export function withTimeout(promise, ms, what) {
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

async function shoot(tabId, opts) {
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


let chain = Promise.resolve();  // one capture at a time: two debugger attaches to one tab would collide
export function capture(tabId, cid, opts) {
  const run = chain.then(async () => {
    const shot = await shoot(tabId, opts);
    const up = await bridgeJson('POST', '/shot', { id: cid, data: shot.data, method: shot.method, truncated: shot.truncated }, 60000);
    if (!up.ok) throw new Error('мост не принял снимок: ' + up.error);
    return { path: up.path, width: up.width, height: up.height, method: shot.method, truncated: shot.truncated };
  });
  chain = run.catch(() => {});
  return run;
}
