// The Elitra console (page script elitra-console) in this tab: when it is loaded, and the settings it keeps with us.
//
// It is a big script, so a page gets it only in a tab where Yarik has opened it at least once (S.console, kept by the worker with the
// tab). Until then: the corner buttons (corner.js), right Ctrl alone or ` open it; nothing of it is in the page.
//
// Its settings are published on <html> as data-cb-console (JSON) and changed with the window event cb-console-set (detail: a JSON
// patch, null deletes a key). Every key is the tab's own (S.view: the window's place, open / closed, what it shows) except SHARED:
// one value for all tabs (kv `console`). kv `console` also keeps the last value of every key: a new tab starts from it, a tab opened
// from another one takes that one's view.
import { ELITRA_ID, IS_TOP, S, booted, clip, on, sleep } from './core.js';
import { bg, kvGet, kvSet, onKv } from './rpc.js';
import { ours } from './events.js';
import { PS, isActive, myScripts, scriptAction, syncScripts } from './scripts.js';
import { closeMenu, flash, menuOpen, quickLaunch } from './share.js';

const SHARED = ['tchat', 'order'];  // they describe the sessions' terminals, not the place of the window
export const consoleLoaded = () => isActive(ELITRA_ID);

export function initView(view) {
  S.view = view && typeof view === 'object' ? view : Object.fromEntries(Object.entries(kvGet('console')).filter(([k]) => !SHARED.includes(k)));
}
export function publishConsole() {
  const all = kvGet('console'), v = JSON.stringify({ ...Object.fromEntries(SHARED.filter((k) => k in all).map((k) => [k, all[k]])), ...S.view });
  const de = document.documentElement;
  if (de.getAttribute('data-cb-console') !== v) de.setAttribute('data-cb-console', v);
}
function setPrefs(p) {
  const all = { ...kvGet('console') };
  let own = false;
  for (const [k, v] of Object.entries(p)) {
    if (!/^[a-zA-Z]{1,24}$/.test(k)) continue;
    for (const o of SHARED.includes(k) ? [all] : [all, S.view]) if (v === null) delete o[k]; else o[k] = v;
    own = own || !SHARED.includes(k);
  }
  if (JSON.stringify(all).length > 4000) return;
  kvSet('console', all);
  if (own) bg('keep', { view: S.view }).catch(() => {});
  publishConsole();
}
// Opens it; loads it with the first use in this tab. press: instead of the window, that button of its corner (🔗, ⋮)
export async function openConsole(press) {
  if (!consoleLoaded()) { flash('открываю…', null, 120000); await booted.ready; }
  if (consoleLoaded()) {
    if (S.note === 'открываю…') flash('');
    if (press) pressIts(press); else if (!S.view.open) { if (PS.state[ELITRA_ID] === 'running') toggle(); else setPrefs({ open: true }); }  // still starting: it reads that
    return;
  }
  S.console = true;
  bg('keep', { console: true }).catch(() => {});
  setPrefs({ open: !press });
  if (!myScripts().some((s) => s.id === ELITRA_ID)) await syncScripts();  // the very first start: the copy is still on its way
  const m = await scriptAction(ELITRA_ID, 'run');
  S.plain = m.state === 'error';  // it cannot run: the plain controls of the badge
  if (!S.plain) { flash(''); if (press) pressIts(press); } else if (S.noScripts) flash(''); else flash('консоль не открылась: ' + clip(m.error, 100));
}
async function pressIts(selector) {
  for (let i = 0; i < 100; i++) {
    const b = document.querySelector(selector);
    if (b) { if (b.getAttribute('aria-expanded') !== 'true') b.click(); return; }  // ⋮ also opens under a resting mouse
    await sleep(50);
  }
}
const toggle = () => document.dispatchEvent(new Event('elitra-console-toggle'));

if (IS_TOP) {
  on(window, 'cb-console-set', (e) => { let p; try { p = JSON.parse(e.detail); } catch (_) { return; } if (p && typeof p === 'object' && !Array.isArray(p)) setPrefs(p); });
  onKv('console', publishConsole);
  on(document, 'keydown', (e) => {
    if (!e.isTrusted) return;
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyC') { e.preventDefault(); e.stopPropagation(); quickLaunch(); return; }
    // ` (ё) opens the console that is not loaded yet; a loaded one has its own hotkeys (browser/mount.js)
    if (e.code !== 'Backquote' || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.repeat || e.isComposing || e.defaultPrevented || consoleLoaded()) return;
    const t = e.composedPath()[0];
    if (t && t.nodeType === 1 && (t.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t.tagName) || (t.tagName === 'INPUT' && !/^(button|checkbox|radio|range|submit|reset|color|file|image)$/i.test(t.type)))) return;
    e.preventDefault();
    openConsole();
  }, true);
  on(document, 'mousedown', (e) => { if (menuOpen() && !ours(e)) closeMenu(); }, true);
}
// Right Ctrl alone shows / hides the console whatever has the focus, also inside an iframe (a video player), where the top page never
// sees the keys: the frame tells the top page. A key pressed in between (Ctrl+C) or a mouse button cancels it.
let solo = false;
on(window, 'keydown', (e) => { if (!e.repeat) solo = e.code === 'ControlRight' && !(e.shiftKey || e.metaKey || e.altKey); }, true);
on(window, 'pointerdown', () => { solo = false; }, true);
on(window, 'blur', () => { solo = false; });
on(window, 'keyup', (e) => {
  if (e.code === 'ControlRight' && solo && e.isTrusted) {
    if (!IS_TOP) window.top.postMessage({ cbBridge: 1, kind: 'console-key' }, '*');
    else if (!consoleLoaded()) openConsole();  // a loaded console listens itself
  }
  solo = false;
}, true);
export const keyFromFrame = () => (consoleLoaded() ? toggle() : openConsole());
