// Page script for the browser bridge (glued after web/console.js and the React bundle by build.py).
// On the GitHub dashboard: React components (components/*.jsx, in a shadow root so GitHub's CSS stays out) and
// the console at the top of the feed; on other GitHub pages: the same as a floating window.
// A new build (server.py reports browser/build.json) reloads the page once, keeping the draft you were typing.
const URL_BASE = 'http://127.0.0.1:8790';
const call = async (p, opt) => {
  const r = await panel.fetch(URL_BASE + p, opt);
  if (r.status !== 200) throw new Error('HTTP ' + r.status + (r.status === 404 && opt ? ': обнови userscript моста до 2.14+' : ''));
  return r.json();
};
const api = { get: (p) => call(p), post: (p, obj) => call(p, { method: 'POST', body: obj }) };
const RELOADED_KEY = 'elitra-reloaded-for';
let box = null, stopConsole = null, stopUI = null, watcher = null, reloadTimer = null;

function onPoll(d) {
  if (!d.build || d.build === ELITRA_BUILD || reloadTimer) return;
  if (sessionStorage.getItem(RELOADED_KEY) === d.build) return;  // reloaded once already: the bridge lags, no loop
  reloadTimer = setTimeout(function tryReload() {
    if (Date.now() - (window.__elitraTyping || 0) < 3000) { reloadTimer = setTimeout(tryReload, 1000); return; }
    sessionStorage.setItem(RELOADED_KEY, d.build);
    location.reload();
  }, 1500);  // let the userscript pull the new script from the bridge first
}

function mount() {
  if (stopConsole) stopConsole();
  if (stopUI) stopUI();
  if (box) box.remove();
  box = document.createElement('div');
  box.id = 'elitra-root';
  box.style.cssText = 'display:flex;flex-direction:column;gap:10px;';
  const comps = document.createElement('div');
  const con = document.createElement('div');
  con.id = 'elitra-console';
  box.append(comps, con);
  const dash = document.querySelector('#dashboard');
  if (dash) {
    box.style.margin = '0 0 16px';
    dash.prepend(box);
  } else {
    box.style.cssText += 'position:fixed;right:16px;bottom:16px;width:560px;max-width:calc(100vw - 32px);z-index:2147483000;';
    document.body.appendChild(box);
  }
  stopConsole = elitraConsole(con, api, { height: dash ? '320px' : '300px', onPoll });
  if (ElitraUI.count) {
    const shadow = comps.attachShadow({ mode: 'open' });
    const point = document.createElement('div');
    shadow.appendChild(point);
    stopUI = ElitraUI.mount(point, { api, location });
  }
}
mount();
const stopMenu = elitraMenu(api);  // own right-click menu on the whole page (web/ctxmenu.js)
// GitHub swaps the page body on navigation (Turbo): mount again when the box falls out of the page.
watcher = setInterval(() => { if (!box || !box.isConnected) mount(); }, 1500);
return () => {
  clearInterval(watcher); clearTimeout(reloadTimer);
  stopMenu();
  if (stopConsole) stopConsole();
  if (stopUI) stopUI();
  if (box) box.remove();
};
