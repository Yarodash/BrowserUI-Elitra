'use strict';
// Preload of site tabs (sandbox + contextIsolation). `elitraPanel` lives ONLY in the preload's isolated world (the same
// world the page script is injected into), so the site's own JS cannot see it or reach the local API through it.
const { ipcRenderer } = require('electron');

const fetchLocal = async (url, opt) => {
  const method = String((opt && opt.method) || 'GET').toUpperCase();
  const body = opt && opt.body != null ? (typeof opt.body === 'string' ? opt.body : JSON.stringify(opt.body)) : undefined;
  const m = await ipcRenderer.invoke('panel:fetch', { url: String(url), method, body });
  if (m.error) throw new Error(m.error);
  return { status: m.status, text: m.text, json: () => JSON.parse(m.text) };
};
const noop = () => {};
globalThis.elitraPanel = {
  id: 'elitra-desk',
  values: {}, get: noop, set: noop, on: () => noop, slot: () => null,
  flash: noop, widgets: [],
  fetch: fetchLocal,
};
// main -> here: run the page script inside this isolated world (not subject to the page's CSP / Trusted Types)
const { webFrame } = require('electron');
ipcRenderer.on('elitra:inject', (_e, code) => {
  webFrame.executeJavaScriptInIsolatedWorld(999, [{ code }]).catch((err) => console.error('[elitra inject]', err));
});

// Ctrl+Shift+L: focus the in-tab console (click the round "Claude" button first if the panel is closed)
const FOCUS_JS = `(async () => {
  const find = () => {
    const roots = [document]; const out = [];
    for (let i = 0; i < roots.length; i++) for (const e of roots[i].querySelectorAll('*')) { if (e.shadowRoot) roots.push(e.shadowRoot); if (e.tagName === 'TEXTAREA' && e.offsetParent !== null) out.push(e); }
    return out[0];
  };
  let ta = find();
  if (!ta) {
    const b = [...document.querySelectorAll('#elitra-root button, #elitra-root div, #elitra-root span')].find((e) => e.children.length === 0 && /^\\s*Claude\\s*$/.test(e.textContent));
    if (b) (b.closest('button') || b).click();
    for (let i = 0; i < 10 && !ta; i++) { await new Promise((r) => setTimeout(r, 150)); ta = find(); }
  }
  if (ta) { ta.focus(); return true; }
  return false;
})()`;
ipcRenderer.on('elitra:focus-console', () => {
  webFrame.executeJavaScriptInIsolatedWorld(999, [{ code: FOCUS_JS }]).catch((err) => console.error('[elitra focus]', err));
});
