// Minimal stand-in for the Tampermonkey GM_* API, for the local test site only (bridge/tests/bridge_test/serve_test.py).
// Requests to the bridge go through the test site's /bridge/ proxy (same origin, so no CORS); the tab object lives
// on the test server (one test tab), so it survives reloads and cross-origin navigation like Tampermonkey's.
// Frames get an empty tab object here, so they must learn the share state from the top page.
(function () {
  const BRIDGE = 'http://127.0.0.1:8766';
  const ELITRA = 'http://127.0.0.1:8790';  // BrowserUI Elitra: a mock on the test site (/elitra/*)
  // test only: closed shadow roots open, so scenario.py can look into the badge (window.__cbRoots lists them)
  const attach = Element.prototype.attachShadow;
  window.__cbRoots = [];
  Element.prototype.attachShadow = function (init) { const r = attach.call(this, Object.assign({}, init, { mode: 'open' })); window.__cbRoots.push(r); return r; };
  window.GM_xmlhttpRequest = function (d) {
    const ac = new AbortController();
    let done = false;
    const finish = (fn, arg) => { if (done) return; done = true; clearTimeout(timer); if (fn) fn(arg); };
    const timer = d.timeout ? setTimeout(() => { ac.abort(); finish(d.ontimeout); }, d.timeout) : null;
    fetch(d.url.replace(BRIDGE, '/bridge').replace(ELITRA, '/elitra'), { method: d.method, headers: d.headers, body: d.data, signal: ac.signal })
      .then(async (r) => {
        const resp = d.responseType === 'blob' ? await r.blob() : await r.text();
        finish(d.onload, { status: r.status, responseText: typeof resp === 'string' ? resp : '', response: resp });
      })
      .catch(() => finish(d.onerror));
    return { abort() { ac.abort(); finish(d.onabort); } };
  };
  const isTop = window.top === window;
  window.GM_getTab = (cb) => {
    if (!isTop) { setTimeout(() => cb({}), 0); return; }
    fetch('/gm/tab').then((r) => r.json()).then(cb, () => cb({}));
  };
  window.GM_saveTab = (t) => { if (isTop) fetch('/gm/tab', { method: 'POST', body: JSON.stringify(t), keepalive: true }); };
  window.GM_getValue = (k, def) => { const v = localStorage.getItem('gm_' + k); return v == null ? def : JSON.parse(v); };
  window.GM_setValue = (k, v) => localStorage.setItem('gm_' + k, JSON.stringify(v));
  window.GM_openInTab = (url) => window.open(url, '_blank');
  window.GM_addElement = (tag, attrs) => {  // the test site has no CSP: a plain element runs
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (k === 'textContent') e.textContent = v; else e.setAttribute(k, v); }
    (document.head || document.documentElement).appendChild(e);
    return e;
  };
  window.GM_addStyle = (css) => window.GM_addElement('style', { textContent: css });
  window.GM_addValueChangeListener = () => 0;
})();
