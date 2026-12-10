// Content script (isolated world): bridge between the page (window.postMessage) and the service worker.
// Protocol: page -> {__elitra:'req', id, cmd, ...}; we answer {__elitra:'res', id, ok, data|error};
//   cmd hello                                  anyone (version);
//   cmd list | activate {tabId} | reload       only pages that carry the Elitra console (#elitra-root);
//   cmd screenshot {cid, port?, fullPage?, clip?} | ext_reload {cid, port?}
//                                              from the Browser Elitra userscript for a bridge command id `cid`; the
//                                              service worker asks the bridge whether that command is real, so a page
//                                              gains nothing by posting it. First we answer {__elitra:'ack', id}: the
//                                              userscript then knows the extension is here and waits for the capture.
// pushes: {__elitra:'tabs-changed'}; on load we announce {__elitra:'res', id:null, ok:true, data:{version, announce:true}}.
(() => {
  // After the extension reloads, background.js injects this file again into open tabs; the orphaned old copy (same
  // window) has a dead chrome.runtime and steps aside, a live copy keeps its place.
  if (window.__elitraExtLive && window.__elitraExtLive()) return;
  const alive = () => { try { return !!chrome.runtime.id; } catch (e) { return false; } };
  window.__elitraExtLive = alive;
  const ORIGIN = location.origin && location.origin !== 'null' ? location.origin : '*';
  const post = (m) => window.postMessage(Object.assign({ __elitra: m.__elitra }, m), ORIGIN);
  const hasConsole = () => !!document.getElementById('elitra-root');

  const send = (msg) => new Promise((resolve) => {
    if (!alive()) { resolve({ ok: false, error: 'расширение перезагружено: обнови страницу' }); return; }
    try {
      chrome.runtime.sendMessage(msg, (res) => {
        const err = chrome.runtime.lastError;
        resolve(err ? { ok: false, error: err.message } : (res || { ok: false, error: 'no response' }));
      });
    } catch (e) { resolve({ ok: false, error: String(e.message || e) }); }
  });
  const answer = (id, r) => post({ __elitra: 'res', id, ok: r.ok, data: r.data, error: r.error });

  const onMessage = async (e) => {
    if (!alive()) { window.removeEventListener('message', onMessage); return; }  // orphaned: the new copy answers
    const d = e.data;
    if (e.source !== window || !d || d.__elitra !== 'req' || typeof d.cmd !== 'string') return;
    if (d.id != null && typeof d.id !== 'string' && typeof d.id !== 'number') return;
    if (d.cmd === 'hello') return answer(d.id, await send({ cmd: 'hello' }));
    if (d.cmd === 'screenshot' || d.cmd === 'ext_reload') {
      if (typeof d.cid !== 'string' || !d.cid) return;
      post({ __elitra: 'ack', id: d.id });
      return answer(d.id, await send({ cmd: d.cmd, cid: d.cid, port: d.port, fullPage: !!d.fullPage, clip: d.clip || null }));
    }
    if (d.cmd !== 'list' && d.cmd !== 'activate' && d.cmd !== 'reload') return;
    // only pages that really carry the console may use the tabs (a stray site script must not read the tab list)
    if (!hasConsole()) return answer(d.id, { ok: false, error: 'нет консоли на странице' });
    answer(d.id, await send(d.cmd === 'activate' ? { cmd: 'activate', tabId: d.tabId } : { cmd: d.cmd }));
  };
  window.addEventListener('message', onMessage);

  try {
    chrome.runtime.onMessage.addListener((m) => {
      if (m && m.__elitra === 'tabs-changed') post({ __elitra: 'tabs-changed' });
    });
  } catch (e) { /* context gone */ }

  let last = null;
  const check = () => {
    if (!alive()) { clearInterval(timer); return; }
    const p = hasConsole();
    if (p !== last) { last = p; send({ cmd: 'elitra-present', present: p }); }
  };
  const timer = setInterval(check, 1500);
  check();
  send({ cmd: 'hello' }).then((r) => { if (r.ok) post({ __elitra: 'res', id: null, ok: true, data: Object.assign({ announce: true }, r.data) }); });
})();
