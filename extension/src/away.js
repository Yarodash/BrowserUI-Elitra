// Does Yarik look at this page? A tab bound to a session is kept awake (bg/awake.js): for the page it is always visible and focused. The
// worker says the truth: S.away = 'hidden' | 'blurred' | ''. The console and page scripts read it from <html data-cb-away> (ui/seen.js).
import { IS_TOP, S, on } from './core.js';

export const hidden = () => document.visibilityState === 'hidden' || S.away === 'hidden';
const fns = [];
export const onHidden = (fn) => { fns.push(fn); on(document, 'visibilitychange', fn); };  // it may have changed
export function setAway(v) {
  if (v === S.away) return;
  S.away = v;
  if (IS_TOP) {
    const root = document.documentElement;
    if (v) root.setAttribute('data-cb-away', v); else root.removeAttribute('data-cb-away');
    window.dispatchEvent(new CustomEvent('cb-away'));
  }
  for (const fn of fns) fn();
}
// he is here: a busy computer may bring the worker's word seconds later
for (const t of ['pointerdown', 'pointermove', 'keydown']) on(window, t, (e) => { if (S.away === 'hidden' && e.isTrusted) setAway('blurred'); }, { capture: true, passive: true });
