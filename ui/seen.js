// Does Yarik look at this page? A tab bound to a Claude session is kept awake (extension/bg/awake.js): for the page it is always visible and
// focused. The extension then says the truth in <html data-cb-away>: 'hidden' (another tab is in front, the window is minimized) or
// 'blurred' (the window is not the one in use), with the event cb-away on window. The Picture-in-Picture window has its own document.
const away = (doc) => (doc === document && document.documentElement.getAttribute('data-cb-away')) || '';
export const isSeen = (doc) => doc.visibilityState === 'visible' && away(doc) !== 'hidden';
export const isUsed = (doc) => isSeen(doc) && !away(doc) && (!doc.hasFocus || doc.hasFocus());
export function onSeen(doc, fn) {  // either may have changed; -> off()
  const win = doc.defaultView || window;
  doc.addEventListener('visibilitychange', fn);
  win.addEventListener('focus', fn);
  window.addEventListener('cb-away', fn);
  return () => { doc.removeEventListener('visibilitychange', fn); win.removeEventListener('focus', fn); window.removeEventListener('cb-away', fn); };
}
