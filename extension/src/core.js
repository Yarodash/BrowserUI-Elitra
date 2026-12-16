// Shared state and small helpers of the content script, and its life: everything registered through on() / every() goes
// when stop() runs (a reloaded extension injects a fresh copy into open pages; the orphaned one then steps aside).
export const IS_TOP = (() => { try { return window.top === window.self; } catch (e) { return false; } })();
export const IS_FILE = location.protocol === 'file:';
export const ELITRA_ID = 'elitra-console';  // the console: a page script that is loaded into a tab only once it was opened there
export const rand = () => Math.random().toString(36).slice(2, 8);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const clip = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
export const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();

export const S = {
  tab: '', shared: false, busy: false, leaving: false,
  frame: IS_TOP ? 'top' : 'f' + rand(), page: rand(), done: [], wasDown: false,
  status: 'off', extra: '', note: '', noteTimer: null,
  console: false,  // the console was opened in this browser tab (bg keeps it): only then a page loads it
  plain: false,  // the console could not be loaded: the badge shows its own controls
  noScripts: false,  // «Разрешить пользовательские скрипты» is off: page scripts (and the console) cannot run
  view: {},  // this tab's own console view (every console key but sharedKeys(): place, open, view)
  away: '',  // away.js
  bind: null,  // the Claude session this tab is bound to: {id, label} (id '' = the main one), null = none
};

// The worker told what this tab is. Chrome runs it at idle priority: on a busy computer that can take seconds, so nothing the
// user sees waits for it.
export const booted = {};
booted.ready = new Promise((r) => { booted.done = r; });

const life = new AbortController(), timers = [], enders = [];
export const alive = () => { try { return !!chrome.runtime.id; } catch (e) { return false; } };
export const on = (target, type, fn, opt) => target.addEventListener(type, fn, Object.assign({}, typeof opt === 'object' ? opt : { capture: !!opt }, { signal: life.signal }));
export const every = (ms, fn) => { timers.push(setInterval(fn, ms)); };
export const onStop = (fn) => { enders.push(fn); };
export const stopped = () => life.signal.aborted;
export function stop() {
  if (stopped()) return;
  life.abort();
  timers.forEach(clearInterval);
  for (const fn of enders) try { fn(); } catch (e) { /* ignore */ }
}
