// The whole look of the Elitra console in ONE file: every component below, plus the CSS block `const CSS`.
// Data and logic live in ../browser/store.js (polling, actions); this file only draws what the store holds.
// To change the interface edit this file only. CSS edits apply live in open pages (no reload): server.py takes the
// text of `const CSS` (it must stay in exactly this form, no backticks or dollar-brace inside) and the store swaps
// a constructable stylesheet. Nothing here may reference CSS, so esbuild drops it from the bundle.
import { createContext, Fragment, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { DrawOverlay } from './Draw.jsx';
import { TermMark, TermNew, TermView, TermWait, ensureTermSheet, termKey, termText } from './Term.jsx';

let DOC = document;  // the document the console lives in: the page, or the Picture-in-Picture window

// Page-level roots (cluster, panel, cards, menus) live under <html>, not <body>: a filter / transform / padding on the site's body must not
// move or clip position:fixed things. Re-attached if a site script drops it.
const PAGE_HOSTS = new WeakMap();
function pageHost() {
  const d = DOC;
  let h = PAGE_HOSTS.get(d);
  if (!h) {
    h = d.createElement('div');
    h.className = 'ec-pagehost';
    h.style.cssText = 'display: contents;';
    PAGE_HOSTS.set(d, h);
    const MO = (d.defaultView && d.defaultView.MutationObserver) || MutationObserver;
    h._mo = new MO(() => { if (!h.isConnected && d.documentElement) d.documentElement.appendChild(h); });
    h._mo.observe(d.documentElement, { childList: true });
  }
  if (!h.isConnected && d.documentElement) d.documentElement.appendChild(h);
  return h;
}
function releasePageHost(d) {  // the console was unmounted: leave nothing behind in the page
  const h = PAGE_HOSTS.get(d);
  if (!h) return;
  PAGE_HOSTS.delete(d);
  if (h._mo) h._mo.disconnect();
  h.remove();
}

const CSS = /* css */ `/*@elitra-css*/
.ec, .ecm, .ecm-toast, .ecm-light {
  --bg: #0f1216; --panel: #161b22; --panel2: #1c232d; --line: #ffffff14; --line2: #ffffff26;
  --fg: #d7dce2; --fg-strong: #f0f3f6; --muted: #8b949e; --accent: #7aa2f7; --accent-bg: #7aa2f71a;
  --name: #7fd49b; --gt: #8bc34a; --ok: #3fb950; --warn: #d29922; --err: #f85149;
  --ui: system-ui, "Segoe UI", -apple-system, Roboto, sans-serif; --mono: ui-monospace, Consolas, monospace;
  font: 13.5px/1.45 var(--ui); color: var(--fg); text-align: left; letter-spacing: normal;
}
.ec *, .ec *::before, .ec *::after, .ecm *, .ecm *::before, .ecm *::after { box-sizing: border-box; }
.ec {
  background: var(--bg); border: 1px solid var(--line2); border-radius: 10px; display: flex; flex-direction: column;
  overflow: hidden; box-shadow: 0 8px 28px rgba(0,0,0,.35);
}
.ec button, .ecm button { font: 500 12.5px/1.2 var(--ui); cursor: pointer; color: var(--fg); background: #ffffff0d;
  border: 1px solid var(--line); border-radius: 6px; padding: 5px 11px; margin: 0; white-space: nowrap; transition: background .12s, border-color .12s, color .12s; }
.ec button:hover, .ecm button:hover { background: #ffffff1c; border-color: var(--line2); color: var(--fg-strong); }
.ec button:disabled, .ecm button:disabled { opacity: .45; cursor: default; }
.ec button.ec-primary, .ecm button.ecm-primary { background: #4c7bd9; border-color: transparent; color: #fff; font-weight: 600; }
.ec button.ec-primary:hover, .ecm button.ecm-primary:hover { background: #5f8ae6; color: #fff; }
.ec a, .ecm a { color: var(--accent); text-decoration: none; }
.ec a:hover, .ecm a:hover { text-decoration: underline; color: #9bb8fa; }
.ec ::selection, .ecm ::selection { background: #7aa2f744; }
.ec-body,
.ec-input,
.ecm-input { scrollbar-width: thin; scrollbar-color: #ffffff30 transparent; }

/* header */

.ec-dot { width: 9px; height: 9px; border-radius: 50%; background: var(--warn); flex: none; box-shadow: 0 0 0 3px #d299221f; }
.ec-dot[data-state="ok"] { background: var(--ok); box-shadow: 0 0 0 3px #3fb9501f; }
.ec-dot[data-state="warn"] { background: var(--warn); }
.ec-dot[data-state="err"] { background: var(--err); box-shadow: 0 0 0 3px #f851491f; }

.ec-main { display: flex; flex-direction: column; position: relative; min-height: 0; }
.ec.collapsed .ec-main { display: none; }
.ec-pane { display: flex; flex-direction: column; min-height: 0; }
.ec-pane[hidden] { display: none; }
/* the bridge's badge row sits right under the header (collapsed behind «Кнопки» by default) */

.ec-main { order: 2; }
.ec-vgrip { order: 3; position: relative; flex: none; height: 9px; cursor: ns-resize; touch-action: none; background: var(--panel); border-top: 1px solid var(--line); }
.ec-vgrip::after { content: ""; position: absolute; left: 50%; top: 3px; width: 40px; height: 3px; margin-left: -20px; border-radius: 2px; background: #ffffff30; transition: background .12s; }
.ec-vgrip:hover::after { background: var(--accent); }
.ec.collapsed .ec-vgrip { display: none; }

/* full-window mode (in the page, not the browser's Fullscreen API) */
.ec.ec-full { position: fixed; left: 0; top: 0; right: 0; bottom: 0; width: auto; max-width: none; height: auto; margin: 0; z-index: 2147483500; border-radius: 0; }
.ec.ec-full .ec-main { flex: 1; min-height: 0; }
.ec.ec-full .ec-pane:not([hidden]) { flex: 1; min-height: 0; }
.ec.ec-full .ec-feedbox { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.ec.ec-full .ec-body { flex: 1; height: auto; min-height: 0; }

/* shelf */

.ec-chip { display: inline-flex; align-items: center; gap: 4px; max-width: 300px; height: 24px; padding: 0 3px 0 11px; border: 1px solid var(--line); border-radius: 999px; background: #ffffff08; }
.ec-chip a { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; }
.ec .ec-chip button { background: transparent; border-color: transparent; color: var(--muted); padding: 2px 8px; font-size: 11.5px; border-radius: 999px; }
.ec .ec-chip button:hover { background: #ffffff14; color: var(--fg-strong); }
.ec-note { color: var(--muted); font-size: 12.5px; }
.ec-qs { display: flex; flex-direction: column; gap: 6px; flex: 1; min-width: 0; }
.ec-q { padding: 8px 12px; border: 1px solid #7aa2f740; border-radius: 8px; background: var(--accent-bg); }
.ec-q-text { font-weight: 600; margin-bottom: 6px; white-space: pre-wrap; color: var(--fg-strong); }
.ec-q-opts { display: flex; flex-wrap: wrap; gap: 6px; }
.ec .ec-q-opts button { border-color: #7aa2f766; color: var(--accent); }
.ec .ec-q-opts button:hover { background: #7aa2f726; color: #b4c9fb; }

/* tasks */

.ec-task-name { font-weight: 600; color: var(--fg-strong); max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ec-task-meta { color: var(--muted); }

.ec-task-wait { color: var(--warn); padding-right: 8px; }
.ec-bar { width: 72px; height: 6px; border-radius: 3px; background: #ffffff14; flex: none; overflow: hidden; }
.ec-bar > i { display: block; height: 100%; border-radius: 3px; background: linear-gradient(90deg, #4c7bd9, #7aa2f7); }
.ec-task-note { color: var(--muted); max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* feed */
.ec-feedbox { position: relative; }
.ec-body { scroll-behavior: auto; overflow: auto; overscroll-behavior: contain; padding: 12px; height: var(--h, 360px); background: var(--bg); }
.ec-postwrap { display: flex; align-items: flex-start; gap: 6px; margin: 0 0 8px; }
.ec-arrows { color: #ffffff30; padding: 8px 0 0; flex: none; font: 600 11px/1.2 var(--mono); }
.ec-post { flex: 0 1 auto; min-width: min(260px, 100%); max-width: 100%; background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 8px 12px 10px; }
.ec-post.ec-mine { background: #7aa2f71c; border-color: #7aa2f750; }
.ec-ph { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin-bottom: 4px; font-size: 12px; }
.ec-name { color: var(--name); font-weight: 650; font-size: 13px; }
.ec-you { color: var(--muted); }
.ec-time { color: var(--muted); font-size: 11.5px; font-variant-numeric: tabular-nums; }
.ec .ec-no { color: var(--muted); font-size: 11.5px; margin-left: auto; cursor: pointer; padding-left: 8px; }
.ec .ec-no:hover { color: var(--accent); text-decoration: none; }
.ec-pb { white-space: pre-wrap; word-break: break-word; line-height: 1.5; }
.ec-gt { color: var(--gt); }
.ec-quote { color: var(--accent); cursor: pointer; background: var(--accent-bg); border-radius: 4px; padding: 0 3px; }
.ec-quote:hover { text-decoration: underline; }
.ec-pic { display: block; max-height: 260px; max-width: 100%; margin: 6px 0 2px; border: 1px solid var(--line); border-radius: 8px; }
.ec .ec-pic { cursor: zoom-in; }
.ec-pstatus { margin-top: 4px; font-size: 11.5px; color: var(--muted); }
.ec .ec-ctxq { margin-top: 6px; padding: 2px 0 2px 10px; border-left: 2px solid var(--line2); color: var(--muted); font-size: 11.5px; word-break: break-word; }
.ec-sys { text-align: center; color: var(--muted); font-size: 12px; margin: 4px 0 10px; }
.ec-down { position: absolute; right: 22px; bottom: 12px; border-radius: 999px; box-shadow: 0 4px 14px rgba(0,0,0,.5); }
.ec .ec-down { background: #4c7bd9; border-color: transparent; color: #fff; padding: 6px 14px; }
.ec .ec-down:hover { background: #5f8ae6; color: #fff; }

/* agents */
.ec .ec-pct { font: 800 18px/1 var(--ui); font-variant-numeric: tabular-nums; min-width: 3.1em; text-align: right; color: var(--accent); }

.ec .ec-small { font-size: 10.5px; }
.ec .ec-agent-top { display: flex; align-items: center; gap: 14px; padding: 10px 12px; background: var(--panel); border-bottom: 1px solid var(--line); }
.ec .ec-agent-info { display: flex; flex-direction: column; gap: 5px; min-width: 0; flex: 1; }
.ec .ec-agent-task { font-weight: 600; color: var(--fg-strong); white-space: pre-wrap; max-height: 4.4em; overflow: auto; }
.ec .ec-bar-wide { width: 100%; height: 8px; border-radius: 4px; }

/* composer */
.ec-form { display: flex; flex-wrap: wrap; gap: 8px; padding: 10px 12px; border-top: 1px solid var(--line); background: var(--panel); align-items: flex-end; }
.ec-input { flex: 1; min-width: 0; field-sizing: content; min-height: 1.45em; max-height: calc(9.45em + 18px); overflow-y: auto; resize: none;
  padding: 8px 12px; margin: 0; background: var(--bg); color: var(--fg-strong); border: 1px solid var(--line2); border-radius: 10px;
  font: 13.5px/1.45 var(--ui); outline: none; }
.ec-input::placeholder, .ecm-input::placeholder { color: #6b7480; }
.ec-input:focus { border-color: #7aa2f799; box-shadow: 0 0 0 3px #7aa2f71f; }
.ec .ec-btns-col { display: flex; flex-direction: row; gap: 6px; }
.ec .ec-btns-col button { padding: 8px 14px; border-radius: 8px; }
/* icon-only buttons (photo / draw / send): square, fixed size, never shrink, so the text field gets all the rest of the row.
   --ec-ib = the button size, --ec-ib-lift = how far above the field's bottom edge they sit (centred on a one-line field) */
.ec-form { --ec-ib: 34px; --ec-ib-lift: 2px; }
.ec .ec-form .ec-btns-col { flex: none; align-items: center; gap: 4px; margin-bottom: var(--ec-ib-lift); }
.ec .ec-form .ec-btns-col button.ec-icon-btn, .ec .ec-form .ec-btns-col button.ec-icon-btn:active:not(:disabled),
.ecm .ecm-row button.ec-icon-btn, .ecm .ecm-row button.ec-icon-btn:active:not(:disabled) {
  flex: none; width: var(--ec-ib); height: var(--ec-ib); min-width: 0; padding: 0; display: inline-flex; align-items: center; justify-content: center; line-height: 0; }
.ec-icon-btn svg { display: block; flex: none; width: 18px; height: 18px; pointer-events: none; }
.ecm .ecm-row { --ec-ib: 28px; }
.ecm .ecm-row .ec-icon-btn svg { width: 16px; height: 16px; }
.ecm .ecm-row .ecm-grow + .ec-icon-btn { margin-left: auto; }
.ecm .ecm-row .ec-icon-btn.ecm-primary { margin-left: 0; }
.ec .ec-thumbs, .ecm .ec-thumbs { display: flex; flex-wrap: wrap; gap: 8px; flex-basis: 100%; width: 100%; }
.ec .ec-thumbs:empty, .ecm .ec-thumbs:empty { display: none; }
.ec .ec-thumb, .ecm .ec-thumb { display: flex; flex-direction: column; align-items: center; gap: 4px; font-size: 11px; color: var(--muted);
  border: 1px solid var(--line); border-radius: 8px; background: var(--bg); padding: 4px; }
.ec .ec-thumb img, .ecm .ec-thumb img { display: block; max-width: 72px; max-height: 72px; border-radius: 5px; }
.ec .ec-thumb.err, .ecm .ec-thumb.err { color: var(--err); }
.ec .ec-thumb button, .ecm .ec-thumb button { padding: 1px 8px; font-size: 11px; }

/* project tab */

  /* children keep their height; the tab scrolls (overflow:hidden .ec-files used to shrink and clip) */

.ec-svcs { display: flex; flex-wrap: wrap; gap: 8px; }

.ec-btns { display: flex; flex-wrap: wrap; gap: 6px; }

.ec-err { color: var(--err); font-weight: 600; }

/* context menu, toast, picture viewer */
.ecm { position: fixed; z-index: 2147483600; width: 376px; max-width: calc(100vw - 16px); background: var(--panel); border: 1px solid var(--line2);
  border-radius: 10px; box-shadow: 0 14px 40px rgba(0,0,0,.55); padding: 6px; display: flex; flex-direction: column; gap: 6px; }
.ecm button.ecm-item { text-align: left; display: flex; justify-content: space-between; align-items: center; gap: 12px; width: 100%; padding: 7px 10px; background: transparent; border-color: transparent; }
.ecm button.ecm-item:hover { background: #ffffff14; }
.ecm-top { display: flex; align-items: stretch; gap: 4px; }
.ecm-top > button.ecm-item { flex: 1; min-width: 0; }
.ecm button.ecm-close { flex: none; width: 30px; padding: 0; background: transparent; border-color: transparent; color: var(--muted); font-size: 14px; line-height: 1; }
.ecm button.ecm-close:hover { background: #e5484d; border-color: #e5484d; color: #fff; }
.ecm-hint { color: var(--muted); font-size: 11px; font-weight: 400; }
.ec .ec-stab .ec-stab-x { margin-left: 4px; padding: 0 4px; border-radius: 4px; font-size: 11px; line-height: 16px; color: var(--muted); opacity: .55; cursor: pointer; }
.ec .ec-stab .ec-stab-x:hover { opacity: 1; background: #e5484d; color: #fff; }
.ec .ec-stab .ec-stab-r { margin-left: 4px; padding: 0 4px; border-radius: 4px; font-size: 12px; line-height: 16px; color: var(--muted); opacity: .7; cursor: pointer; }
.ec .ec-stab .ec-stab-r:hover { opacity: 1; background: var(--accent, #3b82f6); color: #fff; }
.ec .ec-stab .ec-stab-r.arm { opacity: 1; background: var(--accent, #3b82f6); color: #fff; font-weight: 600; }
.ec .ec-stab .ec-stab-x.arm { opacity: 1; background: #e5484d; color: #fff; font-weight: 600; }
.ecm-sep { height: 1px; background: var(--line); margin: 0 4px; }
.ecm-ctx { color: var(--name); font-size: 12px; max-height: 3.9em; overflow: hidden; word-break: break-word; padding: 0 6px; }
/* right-click highlight (ElementHighlight): drawn by the page's own elements, so what covers them covers the highlight */
[data-eco] { outline: 1px dashed rgba(122,162,247,var(--eco-a,.6)) !important; outline-offset: -1px !important;
  box-shadow: inset 0 0 0 100vmax rgba(122,162,247,.035) !important; }
[data-eco=target] { outline: 2px solid #ff9e64 !important; outline-offset: -2px !important; box-shadow: inset 0 0 0 100vmax rgba(255,158,100,.16) !important; }
[data-eco=spot] { outline: 1px dotted rgba(255,158,100,.95) !important; outline-offset: 0 !important; box-shadow: none !important; }
::highlight(eco-word) { background-color: rgba(255,158,100,.5); }
::highlight(eco-spot) { background-color: rgba(255,158,100,.22); }
.eco { position: fixed; inset: 0; z-index: 2147483590; pointer-events: none; overflow: hidden; }
.eco-page { position: absolute; inset: 0; border: 3px solid #ff9e64; background: rgba(255,158,100,.06); pointer-events: none; }
.eco-tag { position: absolute; left: 0; top: 0; max-width: 360px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; pointer-events: none;
  padding: 1px 5px; border-radius: 3px 0 3px 0; font: 600 10px/14px ui-monospace, Consolas, monospace; color: #fff;
  background: rgba(70,100,170,var(--eco-a,.6)); }
.eco-tag.eco-tag-target { background: #e07a3f; }
/* the scope slider of the right-click menu: word / element … ancestors … whole page */
.ecm-scope { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 2px 8px; padding: 0 6px; }
.ecm-scope-end { color: var(--muted); font-size: 11px; }
.ecm-range { width: 100%; margin: 0; accent-color: #ff9e64; cursor: pointer; }
.ecm-scope-l { grid-column: 1 / -1; text-align: center; color: #ff9e64; font: 600 11px/1.3 ui-monospace, Consolas, monospace;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ecm-input { width: 100%; field-sizing: content; min-height: 1.45em; max-height: calc(9.45em + 18px); overflow-y: auto; resize: none; padding: 8px 10px; margin: 0;
  background: var(--bg); color: var(--fg-strong); border: 1px solid var(--line2); border-radius: 8px; font: 13.5px/1.45 var(--ui); outline: none; }
.ecm-input:focus { border-color: #7aa2f799; box-shadow: 0 0 0 3px #7aa2f71f; }
.ecm-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; padding: 0 2px; min-width: 0; }
.ecm .ecm-row > button, .ecm .ecm-row > .ecm-auto { flex: none; white-space: nowrap; }
.ecm .ecm-row .ecm-primary { margin-left: auto; }
.ecm .ecm-row .ecm-grow { display: none; }
.ecm .ecm-row button { height: 26px; padding: 0 10px; display: inline-flex; align-items: center; justify-content: center; line-height: 1; }
.ecm .ecm-row .ecm-auto { height: 26px; display: inline-flex; align-items: center; gap: 6px; line-height: 1; white-space: nowrap; }
.ecm .ecm-row .ecm-auto input { width: 14px; height: 14px; margin: 0; flex: none; }
.ecm-grow { flex: 1; }
.ecm-auto { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: var(--muted); cursor: pointer; }
.ecm-auto input { margin: 0; accent-color: #4c7bd9; }
.ecm button.ecm-mic.on { background: #f8514926; border-color: #f8514980; color: #ffb4ae; }
.ecm-status { min-height: 16px; font-size: 12px; color: var(--muted); padding: 0 6px 2px; }
.ecm-toast { position: fixed; z-index: 2147483600; left: 50%; bottom: 28px; transform: translateX(-50%); background: var(--panel2);
  border: 1px solid var(--line2); border-radius: 10px; padding: 9px 16px; box-shadow: 0 10px 30px rgba(0,0,0,.5); color: var(--fg-strong); }
.ecm-light { position: fixed; z-index: 2147483600; left: 0; top: 0; right: 0; bottom: 0; background: rgba(5,7,10,.85);
  display: flex; align-items: center; justify-content: center; cursor: zoom-out; }
.ecm-light img { max-width: 95vw; max-height: 95vh; border-radius: 8px; background: #fff; }
/* adaptive layout: narrow first (the floating window, ~420px), the wide variant from 720px of the console's own width */
.ec { container-type: inline-size; }
.ec-form { flex: none; }

.ec-dot { order: 0; }

.ec-task-name { flex: 0 1 auto; min-width: 0; }
.ec-task-meta,
.ec-task-wait,
.ec .ec-pct { flex: none; white-space: nowrap; }

.ec-task-note { flex: 1 1 100%; max-width: 100%; order: 3; }

.ec-post { min-width: min(200px, 100%); }
.ec .ec-q-opts button { white-space: normal; text-align: left; }
.ec-q { min-width: 0; }

/* console inside a box of fixed height (the floating window): the feed takes what is left, nothing overlaps */
.ec.ec-fill { height: 100%; }
.ec.ec-fill .ec-main { flex: 1; min-height: 0; }
.ec.ec-fill .ec-pane:not([hidden]) { flex: 1; min-height: 0; }
.ec.ec-fill .ec-feedbox { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.ec.ec-fill .ec-body { flex: 1; height: auto; min-height: 0; }
/* hover / pressed / keyboard focus for everything clickable */
.ec button,
.ecm button,
.ec-chip,
.ec-post,
.ec-quote,
.ec-vgrip::after,
.ec-input,
.ecm-input {
  transition: background-color .12s, border-color .12s, color .12s, transform .12s, box-shadow .12s; }
.ec button:active:not(:disabled), .ecm button:active:not(:disabled) { transform: translateY(1px) scale(.98); background: #ffffff08; border-color: var(--line2); }
.ec button.ec-primary:active:not(:disabled), .ecm button.ecm-primary:active:not(:disabled) { background: #3b66bf; }
.ec button.ec-down:active:not(:disabled) { background: #3b66bf; }

.ec .ec-chip button:active { background: #ffffff26; }
.ec .ec-q-opts button:active { background: #7aa2f745; color: #c3d3fb; }
.ecm button.ecm-item:active { background: #ffffff24; }
.ecm button.ecm-mic.on:hover { background: #f8514938; }
.ec button:focus-visible, .ecm button:focus-visible, .ec a:focus-visible, .ecm a:focus-visible, .ec-vgrip:focus-visible,
.ec .ec-no:focus-visible, .ec .ec-quote:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.ec a:active, .ecm a:active { color: #c3d3fb; }
.ec .ec-no:hover { color: var(--accent); }
.ec .ec-no:active { color: #c3d3fb; }
.ec-quote:hover { background: #7aa2f733; }
.ec-quote:active { background: #7aa2f755; }
.ec-chip:hover { border-color: var(--line2); background: #ffffff10; }
.ec-post:hover { border-color: var(--line2); }
.ec-post.ec-mine:hover { border-color: #7aa2f780; }

.ec-input:hover:not(:focus), .ecm-input:hover:not(:focus) { border-color: #ffffff3d; }
.ec-vgrip:hover { background: var(--panel2); }
.ec-vgrip:active { background: #232b38; }
.ec-vgrip:active::after { background: var(--accent); }
.ec-thumb button:hover { border-color: var(--err); color: #ffb4ae; }
.ecm-auto:hover { color: var(--fg-strong); }
@media (prefers-reduced-motion: reduce) {
  .ec *, .ecm *, .ec-vgrip::after { transition: none !important; }
  .ec button:active:not(:disabled), .ecm button:active:not(:disabled) { transform: none !important; }
}
/* projects row, dark native controls */
.ec, .ecm { color-scheme: dark; }
.ec-projbar { position: relative; display: flex; align-items: center; gap: 8px; flex: none; padding: 6px 10px; background: var(--panel2); border-bottom: 1px solid var(--line); }
.ec-bar-label { flex: none; font-weight: 600; font-size: 12px; color: var(--muted); }
.ec .ec-pill { flex: none; display: inline-flex; align-items: center; gap: 6px; padding: 3px 11px; border-radius: 999px; background: #ffffff08; color: var(--muted); }
.ec .ec-pill:hover { color: var(--fg-strong); }
.ec .ec-pill.on { background: var(--accent-bg); border-color: #7aa2f766; color: #b4c9fb; }
.ec .ec-pill.done { opacity: .55; }
.ec-pdot { width: 7px; height: 7px; border-radius: 50%; background: #6b7480; display: inline-block; flex: none; }
.ec-pdot.ok { background: var(--ok); box-shadow: 0 0 0 3px #3fb9502b; }
.ec-pdot.start { background: transparent; border: 1px solid var(--warn); }
.ec .ec-add { flex: none; padding: 3px 11px; }
.ec-addpop { display: flex; flex-direction: column; gap: 6px; padding: 6px; background: var(--panel2); border: 1px solid var(--line); border-radius: 8px; }
.ec-field { width: 100%; padding: 7px 10px; margin: 0; background: var(--bg); color: var(--fg-strong); border: 1px solid var(--line2); border-radius: 8px; font: 13px/1.4 var(--ui); outline: none; }
.ec-field:focus { border-color: #7aa2f799; box-shadow: 0 0 0 3px #7aa2f71f; }
.ec-field::placeholder { color: #6b7480; }
.ec-pop-row { display: flex; flex-wrap: wrap; gap: 6px; }
.ec-pop-msg { font-size: 12px; color: var(--muted); }
/* horizontal rows: no scrollbar, fades and edge buttons only where there is more to see */


.ec-body { scrollbar-width: thin; scrollbar-color: transparent transparent; }
.ec-body:hover { scrollbar-color: #ffffff40 transparent; }

/* size levels, from the console's own box: XS button / S compact + menu / M / L / XL with a sidebar */

.ec .ec-mini { display: none; }

/* XS: one button */
.ec[data-size="XS"] { border-radius: 12px; box-shadow: none; }
.ec[data-size="XS"] > :not(.ec-mini) { display: none !important; }
.ec[data-size="XS"] .ec-mini { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; position: relative;
  width: 100%; height: 100%; min-height: 40px; padding: 2px; border: 0; border-radius: inherit; background: var(--panel); color: var(--fg-strong); overflow: hidden; }
.ec[data-size="XS"] .ec-mini:hover { background: #222b38; }
.ec .ec-mini-top { display: inline-flex; align-items: center; gap: 4px; }
.ec .ec-mini-label { font: 650 11px/1 var(--ui); max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.ec .ec-unread { width: 8px; height: 8px; border-radius: 50%; background: #4c7bd9; box-shadow: 0 0 0 2px #4c7bd966; }
.ec .ec-mini-bar { position: absolute; left: 6px; right: 6px; bottom: 3px; width: auto; height: 3px; }

/* S: compact header with «Меню», short posts, one-line composer */

.ec[data-size="S"] .ec-vgrip { display: none; }

.ec[data-size="S"] .ec-time,
.ec[data-size="S"] .ec-no,
.ec[data-size="S"] .ec-arrows { display: none; }
.ec[data-size="S"] .ec-body { padding: 6px; }
.ec[data-size="S"] .ec-postwrap { margin: 0 0 4px; }
.ec[data-size="S"] .ec-post { padding: 4px 8px 6px; border-radius: 8px; min-width: 0; font-size: 12.5px; }
.ec[data-size="S"] .ec-ph { margin-bottom: 1px; }
.ec[data-size="S"] .ec-form { padding: 6px; gap: 6px; flex-wrap: nowrap; }
.ec[data-size="S"] .ec-form { --ec-ib: 30px; --ec-ib-lift: 2px; }
.ec[data-size="S"] .ec-input { padding: 6px 8px; min-width: 0; }

/* L: shelf and tasks side by side */


/* «Ещё» dropdown of the header actions */

/* calmer UI: chip buttons and post numbers only on hover, «Фото» as a text link */

.ec .ec-no { opacity: 0; }
.ec .ec-post:hover .ec-no, .ec .ec-no:focus-visible { opacity: 1; }
.ec .ec-link-btn { background: transparent; border-color: transparent; color: var(--muted); text-decoration: underline; padding: 6px 6px; font-size: 12px; }
.ec .ec-link-btn:hover:not(:disabled) { background: transparent; border-color: transparent; color: var(--accent); }

/* bare console: the feed and the composer only; resize grip appears on hover */
.ec { position: relative; }
.ec .ec-vgrip { position: absolute; left: 0; right: 0; bottom: 0; z-index: 3; background: transparent; border: 0; opacity: 0; transition: opacity .15s; }
.ec:hover .ec-vgrip, .ec .ec-vgrip:active { opacity: 1; }
.ec-body .ec-qs { margin: 4px 0 8px; }
.ec .ec-grip { flex: none; position: relative; display: flex; justify-content: flex-end; align-items: stretch; height: 28px; background: var(--panel); border-bottom: 1px solid var(--line); user-select: none; touch-action: none; transition: background-color .12s; }
.ec .ec-grip::before { content: ""; position: absolute; left: 50%; top: 12px; width: 36px; height: 3px; margin-left: -18px; border-radius: 2px; background: #ffffff30; transition: background-color .12s; }
.ec .ec-grip-drag { cursor: grab; }
.ec .ec-grip-drag:hover { background: #1c242f; }
.ec .ec-grip-drag:hover::before { background: var(--accent); }
.ec .ec-grip-drag:active { cursor: grabbing; }
.ec .ec-x { width: 36px; height: 28px; padding: 0; display: flex; align-items: center; justify-content: center; cursor: pointer;
  border: 0; border-radius: 0; background: transparent; color: var(--muted); font: 600 15px/1 var(--ui); opacity: .7; }
.ec .ec-fs { width: 34px; height: 28px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 0; background: transparent; color: var(--muted); font: 500 15px/1 var(--ui); opacity: .8; }
.ec .ec-pop { width: 34px; height: 28px; padding: 0; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 0; background: transparent; color: var(--muted); font: 500 15px/1 var(--ui); opacity: .8; }
.ec .ec-grip svg { width: 16px; height: 16px; }
.ec .ec-pop:hover { opacity: 1; background: #ffffff14; color: var(--fg-strong); border: 0; }
.ec .ec-pop:focus-visible { outline-offset: -2px; }
.ec .ec-fs:hover { opacity: 1; background: #ffffff14; color: var(--fg-strong); border: 0; }
.ec .ec-fs:focus-visible { outline-offset: -2px; }
.ec .ec-x:hover { opacity: 1; background: #5a2a2f; color: #ffd0cc; border: 0; }
.ec .ec-x:focus-visible { opacity: 1; outline-offset: -2px; }
.ec .ec-agent-bar { display: flex; align-items: center; padding: 4px 8px; background: var(--panel); border-bottom: 1px solid var(--line); }
.ec .ec-pct-big { font-size: 28px; min-width: 2.4em; }

/* the page-level ⋮ button and its panel (portal into <body>, inside a display:contents .ec wrapper) */
.ec.ec-dotsroot { display: contents; container-type: normal; background: none; border: 0; box-shadow: none; overflow: visible; height: auto; }
/* voice auto-record indicator: always visible while the microphone is on */
.ec .ec-cluster .ec-rec { pointer-events: auto; display: flex; align-items: center; gap: 6px; height: 22px; padding: 0 10px 0 8px; border-radius: 11px; white-space: nowrap;
  background: #3a1a1ee6; border: 1px solid #f8514980; color: #ffb4ae; font: 600 11.5px/1 var(--ui); box-shadow: 0 2px 8px rgba(0,0,0,.35); }
.ec .ec-cluster .ec-rec::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: #f85149; animation: ec-rec 1.6s ease-in-out infinite; }
.ec .ec-cluster .ec-rec.err::before { display: none; }
.ec .ec-cluster button.ec-rec:hover { background: #4a2024; color: #ffd0cc; }
@keyframes ec-rec { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }
@media (prefers-reduced-motion: reduce) { .ec .ec-cluster .ec-rec::before { animation: none; } }
/* progress pills of agents working on this page (top right) */
.ec .ec-pills { position: fixed; top: 12px; right: 12px; z-index: 2147483540; width: 260px; max-width: calc(100vw - 24px); display: flex; flex-direction: column; gap: 6px; pointer-events: none; }
.ec .ec-pill { pointer-events: auto; touch-action: none; user-select: none; display: flex; flex-direction: column; align-items: stretch; gap: 3px; padding: 8px 10px 9px; cursor: pointer; text-align: left;
  background: var(--panel); border: 1px solid var(--line2); border-radius: 10px; box-shadow: 0 6px 22px rgba(0,0,0,.45); color: var(--fg); font: 12px/1.35 var(--ui);
  animation: ec-pill-in .2s ease-out both; transition: opacity .4s ease; }
.ec .ec-pill:hover { border-color: var(--accent); }
.ec .ec-pill:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.ec .ec-pill.out { opacity: 0; pointer-events: none; }
.ec .ec-pill-top { display: flex; justify-content: space-between; gap: 8px; }
.ec .ec-pill-top b { color: var(--fg-strong); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ec .ec-pill-top time { flex: none; color: var(--muted); font-size: 11px; }
.ec .ec-pill-task { color: var(--muted); font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ec .ec-pill-note { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
.ec .ec-pill-bar { display: block; height: 5px; margin-top: 3px; border-radius: 3px; background: #ffffff1c; overflow: hidden; }
.ec .ec-pill-bar i { display: block; height: 100%; width: 0; border-radius: 3px; background: var(--accent); transition: width .6s ease; }
.ec .ec-pill.done .ec-pill-bar i { background: var(--ok); }
.ec .ec-pill.pulse { animation: ec-pill-pulse .9s ease-out; }
@keyframes ec-pill-in { from { opacity: 0; transform: translateY(-10px); } to { opacity: 1; transform: none; } }
@keyframes ec-pill-pulse { 0% { box-shadow: 0 6px 22px rgba(0,0,0,.45), 0 0 0 0 #7aa2f7aa; } 100% { box-shadow: 0 6px 22px rgba(0,0,0,.45), 0 0 0 9px #7aa2f700; } }
@media (prefers-reduced-motion: reduce) { .ec .ec-pill { animation: none; } .ec .ec-pill.pulse { animation: none; border-color: var(--accent); } .ec .ec-pill-bar i { transition: none; } }
/* new-message cards (Telegram-style), bottom-right above the cluster */
.ec .ec-toasts { position: fixed; right: 12px; bottom: 52px; z-index: 2147483540; width: 320px; max-width: calc(100vw - 24px); display: flex; flex-direction: column; gap: 6px; pointer-events: none; }
.ec .ec-toast { pointer-events: auto; position: relative; display: flex; gap: 10px; align-items: flex-start; padding: 9px 28px 9px 9px; text-align: left; cursor: pointer;
  background: var(--panel); border: 1px solid var(--line2); border-radius: 12px; box-shadow: 0 8px 28px rgba(0,0,0,.5); color: var(--fg); font: 12.5px/1.35 var(--ui);
  animation: ec-toast-in .2s ease-out both; }
.ec .ec-toast:hover { border-color: var(--accent); }
.ec .ec-toast:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.ec .ec-toast.old { opacity: .85; }
.ec .ec-toast-ava { flex: none; width: 30px; height: 30px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--accent-bg); color: #b4c9fb; font: 700 14px/1 var(--ui); }
.ec .ec-toast-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.ec .ec-toast-head { display: flex; justify-content: space-between; gap: 8px; }
.ec .ec-toast-head b { color: var(--fg-strong); font-weight: 600; }
.ec .ec-toast-head time { color: var(--muted); font-size: 11px; }
.ec .ec-toast-text { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; overflow-wrap: anywhere; }
.ec .ec-toast.old .ec-toast-text { -webkit-line-clamp: 1; }
.ec .ec-toast-x { position: absolute; top: 5px; right: 5px; width: 20px; height: 20px; padding: 0; display: flex; align-items: center; justify-content: center; background: none; border: 0; border-radius: 50%; color: var(--muted); font-size: 11px; cursor: pointer; }
.ec .ec-toast-x:hover { background: #ffffff1a; color: var(--fg-strong); }
@keyframes ec-toast-in { from { opacity: 0; transform: translate(24px, 12px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .ec .ec-toast { animation: ec-toast-fade .15s linear both; } @keyframes ec-toast-fade { from { opacity: 0; } to { opacity: 1; } } }
/* the bottom-right cluster «✳ ⋮»: ONE look per button (themes may restyle it freely); the reveal only changes opacity / pointer-events.
   Hidden until the pointer is within 150px; then the outline is drawn and the button fades in. */
.ec .ec-cluster { position: fixed; right: 12px; bottom: 12px; z-index: 2147483550; display: flex; align-items: center; gap: 6px; pointer-events: none; }
.ec .ec-cbtn { --d: 0s; position: relative; flex: none; display: flex; width: 34px; height: 34px; }
.ec .ec-cbtn + .ec-cbtn { --d: .02s; }
.ec .ec-cluster .ec-cbtn > button { width: 34px; height: 34px; padding: 0; display: flex; align-items: center; justify-content: center; border-radius: 50%;
  background: #161b22e6; border: 1px solid var(--line2); color: var(--muted); box-shadow: 0 2px 8px rgba(0,0,0,.35); font: 700 20px/1 var(--ui);
  opacity: 0 !important; pointer-events: none !important;
  transition: opacity .15s ease-in, background .12s, color .12s, transform .12s, box-shadow .12s !important; }
.ec .ec-cluster .ec-open { font-size: 18px; }
.ec .ec-cluster.ec-near .ec-cbtn > button, .ec .ec-cluster:has(button:focus-visible) .ec-cbtn > button { opacity: 1 !important; pointer-events: auto !important;
  transition: opacity .12s ease-out calc(.12s + var(--d)), background .12s, color .12s, transform .12s, box-shadow .12s !important; }
.ec .ec-cluster .ec-cbtn > button:hover, .ec .ec-cluster .ec-dots[aria-expanded="true"] { background: #232b38; color: var(--fg-strong); transform: scale(1.1); box-shadow: 0 3px 12px rgba(0,0,0,.5); }
.ec .ec-cluster .ec-open.on { background: var(--accent-bg); border-color: #7aa2f780; color: #b4c9fb; }
.ec .ec-cluster .ec-cbtn > button:active:not(:disabled) { transform: scale(.96); }
.ec .ec-cluster .ec-cbtn > button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.ec .ec-cbtn > .ec-outline { position: absolute; left: 0; top: 0; width: 34px; height: 34px; pointer-events: none; overflow: visible; }
.ec .ec-outline rect { fill: none; stroke: var(--accent); stroke-width: 1.5; stroke-dasharray: 100; stroke-dashoffset: 100; opacity: 0; }
.ec .ec-cluster.ec-near .ec-outline rect, .ec .ec-cluster:has(button:focus-visible) .ec-outline rect { animation: ec-draw .4s ease-out var(--d) both; }
@keyframes ec-draw { 0% { stroke-dashoffset: 100; opacity: 1; } 45% { stroke-dashoffset: 0; opacity: 1; } 100% { stroke-dashoffset: 0; opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .ec .ec-outline { display: none; }
  .ec .ec-cluster .ec-cbtn > button, .ec .ec-cluster.ec-near .ec-cbtn > button, .ec .ec-cluster:has(button:focus-visible) .ec-cbtn > button { transition: opacity .2s !important; }
}
/* the tab is shared with Claude: ⋮ stays visible and glows green (over any theme: only the ring and the glyph, the face stays the theme's) */
.ec .ec-cluster .ec-cbtn.ec-shared > button.ec-dots { opacity: 1 !important; pointer-events: auto !important; border-color: #3fb950 !important; color: #7ee787 !important;
  box-shadow: 0 0 0 1px #3fb950, 0 0 10px 2px #3fb95099 !important; }
.ec .ec-dots[data-state="warn"]::after, .ec .ec-dots[data-state="err"]::after { content: ""; position: absolute; top: -3px; right: -3px; width: 8px; height: 8px; border-radius: 50%; background: var(--warn); }
.ec .ec-dots[data-state="err"]::after { background: var(--err); }
.ec .ec-dotsmenu { position: fixed; bottom: 54px; right: 12px; z-index: 2147483560; width: 420px; min-width: min(280px, calc(100vw - 16px)); max-width: calc(100vw - 24px); max-height: min(60vh, calc(100vh - 66px)); overflow: auto;
  overscroll-behavior: contain; padding: 6px 8px; background: var(--panel); border: 1px solid var(--line2); border-radius: 10px; box-shadow: 0 14px 40px rgba(0,0,0,.55);
  display: flex; flex-direction: column; gap: 6px; outline: none; scrollbar-width: thin; scrollbar-color: #ffffff30 transparent; }
.ec .ec-dotsmenu[hidden] { display: none; }
.ec-dsec-scripts, .ec-dock { overflow: visible; }
.ec-dstatus { font-size: 11.5px; color: var(--err); overflow-wrap: anywhere; }
.ec-dsec { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.ec-dsec-title { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-weight: 600; font-size: 11.5px; color: var(--muted); }
/* ⋮ menu buttons: square-ish filled tiles in a grid; hover lifts with an accent tint, press sinks in, on = accent fill */
.ec-dlist { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 6px; }
.ec .ec-dlist button { min-width: 0; min-height: 58px; padding: 8px 8px 7px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
  text-align: center; white-space: normal; overflow-wrap: anywhere; font: 500 12px/1.25 var(--ui); color: var(--fg-strong); cursor: pointer;
  background: linear-gradient(180deg, #ffffff12, #ffffff08); border: 1px solid #ffffff2e; border-radius: 9px; box-shadow: inset 0 1px 0 #ffffff12, 0 1px 2px rgba(0,0,0,.35);
  transition: background-color .12s, border-color .12s, box-shadow .12s, transform .12s, color .12s; }
.ec .ec-dlist button:hover:not(:disabled) { background: #7aa2f726; border-color: #7aa2f7aa; color: #fff; transform: translateY(-1px); box-shadow: 0 4px 12px rgba(0,0,0,.45), 0 0 0 1px #7aa2f740; }
.ec .ec-dlist button:active:not(:disabled) { transform: translateY(1px); background: #7aa2f714; border-color: #7aa2f780; box-shadow: inset 0 2px 5px rgba(0,0,0,.55); }
.ec .ec-dlist button[aria-pressed="true"] { background: #4c7bd9; border-color: #9bb8fa; color: #fff; font-weight: 600; box-shadow: inset 0 1px 0 #ffffff33, 0 1px 3px rgba(0,0,0,.4); }
.ec .ec-dlist button[aria-pressed="true"]:hover:not(:disabled) { background: #5f8ae6; border-color: #c3d3fb; }
.ec .ec-dlist button[aria-pressed="true"]:active:not(:disabled) { background: #3b66bf; }
.ec .ec-dlist button:disabled { opacity: .45; cursor: default; box-shadow: none; }
.ec .ec-dlist button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.ec-tile-i { display: flex; align-items: center; justify-content: center; height: 20px; font-size: 17px; line-height: 1; }
.ec-tile-t { display: block; }
.ec-tile-s { display: block; padding: 0 7px; border-radius: 999px; font-size: 10.5px; font-weight: 600; line-height: 15px; background: #ffffff14; color: var(--muted); }
.ec .ec-dlist button[aria-pressed="true"] .ec-tile-s { background: #ffffff33; color: #fff; }
.ec-tgroup { margin: 3px 0 1px; font-size: 10.5px; font-weight: 600; color: var(--muted); }
/* «Тема»: compact — one row of colour swatches per group, the name in the tooltip and next to the title */
.ec .ec-themes .ec-dsec-title b { font-weight: 600; margin-left: 6px; color: var(--accent); }
.ec .ec-themes .ec-trow { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 1px 2px; }
.ec .ec-themes .ec-trow > span { flex: none; width: 54px; font-size: 10.5px; color: var(--muted); }
.ec .ec-themes button.ec-tsw { flex: none; width: 26px; height: 26px; min-height: 0; padding: 0; margin: 0; border-radius: 7px; border: 1px solid #00000059;
  box-shadow: inset 0 0 0 1px #ffffff2e; color: #fff; font: 700 12px/1 var(--ui); text-shadow: 0 1px 2px #000c; cursor: pointer;
  transition: transform .12s, box-shadow .12s; }
.ec .ec-themes button.ec-tsw:hover:not(:disabled) { transform: translateY(-1px) scale(1.12); box-shadow: inset 0 0 0 1px #ffffff40, 0 2px 8px #0008; border-color: #00000059; }
.ec .ec-themes button.ec-tsw:active:not(:disabled) { transform: scale(.94); }
.ec .ec-themes button.ec-tsw.on { box-shadow: 0 0 0 2px var(--panel, #161b22), 0 0 0 4px var(--accent); }
.ec .ec-themes button.ec-tsw:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { .ec .ec-themes button.ec-tsw, .ec .ec-themes button.ec-tsw:hover:not(:disabled), .ec .ec-themes button.ec-tsw:active:not(:disabled) { transform: none; transition: none; } }
.ec .ec-swatch { display: flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 5px; box-shadow: 0 0 0 1px #ffffff55;
  color: #fff; font: 700 12px/1 var(--ui); font-style: normal; text-shadow: 0 1px 2px #000; }
@media (prefers-reduced-motion: reduce) { .ec .ec-dlist button:hover:not(:disabled), .ec .ec-dlist button:active:not(:disabled) { transform: none !important; } }
.ec-dsec-scripts:has(> .ec-dock:empty) { display: none; }

.ec-dock { color: var(--muted); font-size: 11.5px; }
.ec-dock > * { max-width: 100%; }
.ec-trows { display: flex; flex-direction: column; }
.ec-trow { display: flex; align-items: center; gap: 8px; min-height: 22px; padding: 1px 2px; border-bottom: 1px solid var(--line); }
.ec-trow:last-child { border-bottom: 0; }
.ec-trow:hover { background: #ffffff0a; }
.ec-trow.wait { opacity: .65; }
.ec-trow .ec-task-name { flex: 1; min-width: 0; max-width: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; font-size: 12.5px; }
.ec .ec-trow .ec-pct { flex: none; min-width: 2.6em; font: 700 12px/1 var(--ui); text-align: right; }
.ec-tbtns { display: none; gap: 3px; flex: none; }
.ec-trow:hover .ec-tbtns, .ec-trow:focus-within .ec-tbtns, .ec-tbtns-on { display: flex; }
.ec-trow:hover .ec-pct, .ec-trow:focus-within .ec-pct { display: none; }
.ec .ec-tbtns button { padding: 1px 8px; font-size: 11.5px; }
.ec-sessions { gap: 0; }
.ec-sessions .ec-sess + .ec-sess { margin-top: 4px; }
.ec .ec-sess { display: flex; align-items: center; gap: 7px; width: 100%; min-width: 0; min-height: 32px; padding: 6px 10px; border: 1px solid #ffffff2e; border-radius: 8px;
  background: linear-gradient(180deg, #ffffff12, #ffffff08); text-align: left; font-size: 12px; line-height: 16px; overflow: hidden; text-overflow: ellipsis; cursor: pointer;
  box-shadow: 0 1px 2px rgba(0,0,0,.35); transition: background-color .12s, border-color .12s, box-shadow .12s, transform .12s; }
.ec .ec-sess:hover:not(:disabled) { border-color: #7aa2f7aa; transform: translateY(-1px); box-shadow: 0 4px 12px rgba(0,0,0,.45); }
.ec .ec-sess:active:not(:disabled) { transform: translateY(1px); box-shadow: inset 0 2px 5px rgba(0,0,0,.55); }
@media (prefers-reduced-motion: reduce) { .ec .ec-sess:hover:not(:disabled), .ec .ec-sess:active:not(:disabled) { transform: none !important; } }
.ec .ec-sess-chat { flex: none; margin-left: auto; font-size: 10.5px; color: var(--ok); }
.ec-sess-t { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ec .ec-sess:hover { background: #7aa2f726; }
.ec .ec-sess.on { background: #4c7bd9; border-color: #9bb8fa; color: #fff; font-weight: 600; }
.ec .ec-sess i { flex: none; width: 8px; height: 8px; border-radius: 50%; background: #6b7480; }
.ec .ec-sess.live i { background: var(--ok); animation: ec-pulse 2s ease-out infinite; }
@keyframes ec-pulse { 0% { box-shadow: 0 0 0 0 #3fb95099; } 70% { box-shadow: 0 0 0 6px #3fb95000; } 100% { box-shadow: 0 0 0 0 #3fb95000; } }
@media (prefers-reduced-motion: reduce) { .ec .ec-sess.live i { animation: none; box-shadow: 0 0 0 3px #3fb9502b; } }
.ec-dock, .ec-links { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 4px; align-items: center; }
.ec-links .ec-chip { max-width: none; width: 100%; min-width: 0; }
.ec .ec-links .ec-chip { height: 32px; border-radius: 8px; background: #ffffff0a; border-color: #ffffff2e; }
.ec .ec-links .ec-chip button { flex: none; height: 24px; padding: 0 9px; border-radius: 6px; border: 1px solid #ffffff2e; background: #ffffff14; color: var(--fg-strong); }
.ec .ec-links .ec-chip button:hover:not(:disabled) { background: #7aa2f733; border-color: #7aa2f7aa; }
.ec .ec-links .ec-chip button:active:not(:disabled) { background: #7aa2f71a; box-shadow: inset 0 2px 4px rgba(0,0,0,.5); }
.ec-links .ec-note { grid-column: 1 / -1; }
/* the userscript's dock (tab share, page-script widgets): one block, drawn by the userscript in its shadow root; its colours
   come from these --cbd-* variables (themes override them; the userscript's fallbacks fit this dark look) */
.ec-dock { display: block; }
.ec .ec-dock { --cbd-font: 12px/1.3 var(--ui); --cbd-focus: var(--accent); }
/* session tabs: the console's own session / project picker, one row under the header */
.ec-stabs-wrap { order: 1; flex: none; position: relative; display: flex; flex-wrap: wrap; align-items: flex-end; background: var(--panel); border-bottom: 1px solid var(--line); }
.ec-stabs-wrap > .ec-stabs { flex: 1 1 0; min-width: 0; }
.ec-stabs-wrap > .ec-addpop { flex: 1 1 100%; }
/* the tab's binding: two icon buttons at the right end of the session tabs — 🔗 which session is responsible for this browser
   tab (in that session's colour; a list + «Отвязать»), 🔔 this tab's events on / off. The blue mark sits on the bound session's tab. */
.ec-tabbind { flex: none; position: relative; align-self: center; display: flex; align-items: center; gap: 2px; margin: 2px 5px 2px 2px; }
.ec .ec-tb { position: relative; width: 26px; height: 22px; min-width: 0; padding: 0; display: inline-flex; align-items: center; justify-content: center;
  border: 1px solid transparent; border-radius: 6px; background: transparent; color: var(--muted); }
.ec .ec-tb svg { width: 14px; height: 14px; }
.ec .ec-tb:hover:not(:disabled), .ec .ec-tb[aria-expanded="true"] { background: #ffffff14; color: var(--fg-strong); }
.ec .ec-tb.bound { color: hsl(var(--bh) 92% 70%); border-color: hsl(var(--bh) 70% 55% / .55); background: hsl(var(--bh) 70% 50% / .16); }
.ec .ec-tb.bound::after { content: ""; position: absolute; right: 2px; top: 2px; width: 5px; height: 5px; border-radius: 50%; background: hsl(var(--bh) 92% 60%); box-shadow: 0 0 4px hsl(var(--bh) 92% 58% / .8); }
.ec .ec-tb.ev-on { color: var(--ok); }
.ec .ec-tb.ev-off { opacity: .6; }
.ec-bindpop { position: absolute; right: 0; top: calc(100% + 4px); z-index: 6; min-width: 190px; max-width: 280px; max-height: 260px; overflow: auto;
  display: flex; flex-direction: column; gap: 1px; padding: 5px; background: var(--panel2); border: 1px solid var(--line2); border-radius: 8px; box-shadow: 0 8px 24px rgba(0,0,0,.5); }
.ec-bindpop-title { padding: 2px 6px 4px; font-size: 11px; color: var(--muted); }
.ec .ec-bindrow { display: flex; align-items: center; gap: 7px; width: 100%; min-width: 0; padding: 5px 8px; text-align: left; border: 1px solid transparent; border-radius: 6px;
  background: transparent; color: var(--fg); font-size: 12px; line-height: 16px; }
.ec .ec-bindrow:hover:not(:disabled) { background: #ffffff14; color: var(--fg-strong); }
.ec .ec-bindrow.on { background: var(--accent-bg); color: var(--fg-strong); font-weight: 600; }
.ec .ec-bindrow i { flex: none; width: 8px; height: 8px; border-radius: 50%; background: hsl(var(--ah) 92% 58%); }
.ec .ec-bindrow.dead i { background: #6b7480; }
.ec-bindrow-t { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ec .ec-bindrow.ec-unbind { color: var(--err); }
.ec-bindsep { flex: none; height: 1px; background: var(--line); margin: 3px 2px; }
.ec-bindnote { position: absolute; right: 0; top: calc(100% + 4px); z-index: 6; width: max-content; max-width: 260px; padding: 5px 9px; font-size: 11.5px; line-height: 15px;
  color: var(--fg-strong); background: var(--panel2); border: 1px solid var(--line2); border-radius: 7px; box-shadow: 0 6px 18px rgba(0,0,0,.45); pointer-events: none; }
/* a bound tab: a thin line in its session's colour along the console's top edge (the visible difference between tabs) */
.ec.ec-bound > .ec-grip { box-shadow: inset 0 2px 0 hsl(var(--bh) 85% 58%); }
.ec .ec-stab .ec-stab-w { flex: none; width: 9px; height: 9px; border-radius: 50%; background: #3b82f6; box-shadow: 0 0 0 1.5px #ffffffb0, 0 0 6px #3b82f6aa; }
.ec-stabs { display: flex; align-items: stretch; gap: 2px; padding: 3px 4px 0; overflow-x: auto; overflow-y: hidden; scrollbar-width: thin; scrollbar-color: transparent transparent; }
.ec-stabs:hover { scrollbar-color: #ffffff40 transparent; }
.ec .ec-stab { flex: none; display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px 4px; margin: 0; white-space: nowrap;
  border: 1px solid transparent; border-bottom: 0; border-radius: 7px 7px 0 0; background: transparent; color: var(--muted); font-size: 12px; line-height: 16px; }
.ec .ec-stab:hover { background: #ffffff0d; color: var(--fg-strong); }
.ec .ec-stab.on { background: var(--bg); border-color: var(--line2); color: var(--fg-strong); }
.ec .ec-stab.off { opacity: .6; }
.ec .ec-stab i { flex: none; width: 7px; height: 7px; border-radius: 50%; background: #6b7480; }
.ec .ec-stab.live i { background: var(--ok); }
.ec .ec-stab.on i { box-shadow: 0 0 0 2px var(--accent-bg); }
.ec .ec-stab.live i.ag { background: hsl(var(--ah) 92% 58%); box-shadow: 0 0 5px hsl(var(--ah) 92% 58% / .75); }
.ec .ec-stab.live.on i.ag { box-shadow: 0 0 0 2px var(--accent-bg), 0 0 5px hsl(var(--ah) 92% 58% / .75); }
.ec-stab-t { white-space: nowrap; }
/* renaming a tab (double click / F2): the label becomes a small field inside the tab */
.ec .ec-stab.ec-stab-edit { font-weight: 500; }
.ec .ec-stab-in { width: auto; min-width: 0; padding: 0 3px; margin: -1px 0; border: 1px solid var(--accent); border-radius: 3px; background: var(--bg);
  color: var(--fg-strong); font: inherit; line-height: 16px; outline: none; box-shadow: none; }
.ec .ec-stab .ec-stab-u { flex: none; width: 7px; height: 7px; border-radius: 50%; background: #4c7bd9; box-shadow: 0 0 0 2px #4c7bd966; }
.ec .ec-stab-add { flex: none; min-width: 0; padding: 2px 9px; margin: 0 0 3px; border-color: transparent; background: transparent; color: var(--muted); font-size: 14px; line-height: 16px; }
.ec .ec-stab-add:hover, .ec .ec-stab-add[aria-expanded="true"] { color: var(--fg-strong); background: #ffffff0d; }
.ec-stabs-wrap .ec-addpop { margin: 4px 6px 6px; }
.ec-pop-row { flex-wrap: nowrap; }
.ec .ec-pop-row button { flex: 1 1 auto; min-width: 0; padding: 5px 6px; white-space: normal; }
.ec .ec-pop-del { width: 100%; text-align: left; white-space: normal; }
@media (prefers-reduced-motion: reduce) { .ec-trow { transition: none !important; } }

`;

// ------------------------------------------------------------------ helpers
const WEEK = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const p2 = (n) => String(n).padStart(2, '0');
function fmtTime(ts) {  // dd.mm.yy(Пн)HH:MM:SS, local time
  const d = ts ? new Date(ts) : null;
  if (!d || isNaN(d)) return '';
  return p2(d.getDate()) + '.' + p2(d.getMonth() + 1) + '.' + p2(d.getFullYear() % 100) + '(' + WEEK[d.getDay()] + ')' +
    p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds());
}
function hash32(s, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h;
}
const idOf = (name, session) => hash32(name + '|' + session, 2166136261).toString(16).padStart(8, '0');
const colorOf = (name) => 'hsl(' + (hash32(name, 7) % 360) + ',48%,40%)';
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

// markdown image, markdown link, [url=..]inner[/url], [img]..[/img], bare address, >>quote
const TOKEN_SRC = [
  /!\[([^\]\n]*)\]\((https?:\/\/[^\s)]+)\)/.source,               // 1 alt, 2 src     ![alt](src)
  /\[([^\]\n]{1,300})\]\((https?:\/\/[^\s)]+)\)/.source,          // 3 text, 4 href   [text](href)
  /\[url=(https?:\/\/[^\]\s]+)\]([\s\S]*?)\[\/url\]/.source,      // 5 href, 6 inner  [url=href]inner[/url]
  /\[img\](https?:\/\/[^\s[\]]+)\[\/img\]/.source,                // 7 src            [img]src[/img]
  /(https?:\/\/[^\s<>"'`[\]()\\]+[^\s<>"'`[\]().,;:!?\\])/.source, // 8 bare address
  />>(\d{1,9})/.source,                                           // 9 quote
].join('|');
const INNER_IMG = /^\s*\[img\](https?:\/\/[^\s[\]]+)\[\/img\]\s*$/;
const PERSONA = /^\[([^\]\n]{1,40})\](?!\()\s*/;

const FeedCtx = createContext({ goto() {}, onImg() {}, zoom() {}, photo: () => Promise.reject(new Error('no store')) });

function Pic({ src }) {
  const fc = useContext(FeedCtx);
  return <img className="ec-pic" src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onLoad={fc.onImg} onClick={(e) => { if (!e.target.closest('a')) fc.zoom(src); }} />;
}
const PHOTO_LINE = /^\s*\[фото:\s*(.+?)\]\s*$/;
function Photo({ path }) {  // a picture uploaded to the server: [фото: <path>] in a user message
  const fc = useContext(FeedCtx);
  const name = path.split(/[\\/]/).pop();
  const [url, setUrl] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    fc.photo(name).then((u) => { if (live) setUrl(u); }, (e) => { if (live) setErr(String((e && e.message) || e)); });
    return () => { live = false; };
  }, [fc, name]);
  if (err) return <span className="ec-note">{'[фото не загрузилось: ' + name + ']'}</span>;
  if (!url) return <span className="ec-note">{'⏳ фото ' + name + '…'}</span>;
  return <img className="ec-pic" src={url} alt={name} onLoad={fc.onImg} onClick={() => fc.zoom(url)} />;
}
const Anchor = ({ href, children }) => <a className="ec-link" href={href} target="_blank" rel="noopener noreferrer">{children}</a>;

function lineNodes(line, keyBase, fc) {
  const out = [];
  let last = 0, n = 0;
  for (const m of line.matchAll(new RegExp(TOKEN_SRC, 'g'))) {
    if (m.index > last) out.push(line.slice(last, m.index));
    const k = keyBase + '-' + n++;
    if (m[2]) out.push(<Pic key={k} src={m[2]} />);
    else if (m[4]) out.push(<Anchor key={k} href={m[4]}>{m[3]}</Anchor>);
    else if (m[5]) {
      const inner = INNER_IMG.exec(m[6]);
      out.push(<Anchor key={k} href={m[5]}>{inner ? <Pic src={inner[1]} /> : m[6]}</Anchor>);
    } else if (m[7]) out.push(<Pic key={k} src={m[7]} />);
    else if (m[8]) out.push(<Anchor key={k} href={m[8]}>{m[8]}</Anchor>);
    else out.push(<a key={k} className="ec-quote" onClick={() => fc.goto(m[9])}>{'>>' + m[9]}</a>);
    last = m.index + m[0].length;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
}
function Rich({ text }) {
  const fc = useContext(FeedCtx);
  const lines = text.split('\n');
  return lines.map((line, i) => {
    const ph = PHOTO_LINE.exec(line);
    if (ph) return [<Photo key={'f' + i} path={ph[1]} />, i < lines.length - 1 ? '\n' : null];
    const gt = line.startsWith('>') && !line.startsWith('>>');
    const nodes = lineNodes(line, 'l' + i, fc);
    return [gt ? <span key={'g' + i} className="ec-gt">{nodes}</span> : nodes, i < lines.length - 1 ? '\n' : null];
  });
}

// ------------------------------------------------------------------ feed
function splitItem(text) {  // [Имя] at a line start begins a post by that persona; before it: Аноним
  const posts = [];
  let cur = { name: 'Аноним', lines: [] };
  const push = () => {
    const body = cur.lines.join('\n').replace(/^\n+/, '').replace(/\s+$/, '');
    if (body) posts.push({ name: cur.name, text: body });
  };
  for (const line of text.split('\n')) {
    const m = PERSONA.exec(line);
    if (m) { push(); cur = { name: m[1], lines: [line.slice(m[0].length)] }; } else cur.lines.push(line);
  }
  push();
  return posts;
}
function buildPosts(entries, session) {
  const out = [];
  for (const e of entries) {
    if (e.kind === 'system') { out.push({ key: e.key, system: true, text: e.text }); continue; }
    const parts = e.kind === 'user' ? [{ name: 'Аноним', text: e.text }] : e.kind === 'agent' ? [{ name: e.name, text: e.text || '' }] : splitItem(e.text || '');
    parts.forEach((p, k) => out.push({
      key: e.key + '.' + k, no: e.no != null ? e.no : 100000 + e.i * 10 + k, name: p.name, id: idOf(p.name, session), color: colorOf(p.name),
      ts: e.ts, text: p.text, images: k === 0 ? e.images : undefined, you: e.kind === 'user', status: e.status, statusColor: e.color,
    }));
  }
  return out;
}

const Post = memo(function Post({ post, reply, onNo }) {
  const status = post.status === 'delivered' ? '✓ передано Claude' : post.status;
  let main = post.text, rmb = null;  // a right-click message: the page and its context are shown as a small grey quote
  const m = /\n*\[ПКМ на ([^\]\n]+)\]\n([\s\S]*)$/.exec(main);
  if (m) { rmb = { url: m[1], first: clip(m[2].split('\n')[0].trim(), 120), full: m[2] }; main = main.slice(0, m.index); }
  const sc = post.status === 'delivered' ? 'var(--ok)' : post.statusColor;
  return (
    <div className={'ec-postwrap' + (reply ? ' reply' : '')} data-no={post.no}>
      {reply ? <span className="ec-arrows">{'>>'}</span> : null}
      <div className={'ec-post' + (post.you ? ' ec-mine' : '')}>
        <div className="ec-ph" data-ec-ctx={'пост №' + post.no + ' (' + post.name + ')'}>
          <span className="ec-name">{post.name}</span>
          {post.you ? <span className="ec-you"> (ты)</span> : null}{' '}
          <span className="ec-id" style={{ background: post.color }} title={'ID ' + post.id}>{post.id}</span>
          <span className="ec-time">{fmtTime(post.ts)}</span>
          <a className="ec-no" title="ответить на этот пост" onClick={() => onNo(post.no)}>{'№' + post.no}</a>
        </div>
        <div className="ec-pb"><Rich text={main} /></div>
        {rmb ? <div className="ec-ctxq" title={rmb.full}>{'ПКМ на ' + rmb.url + (rmb.first ? ' · ' + rmb.first : '')}</div> : null}
        {post.images ? post.images.map((u) => <Pic key={u} src={u} />) : null}
        {status ? <div className="ec-pstatus" style={sc ? { color: sc } : undefined}>{status}</div> : null}
      </div>
    </div>
  );
});

function Feed({ entries, session, seq, height, limit, store, onQuoteNo, tail }) {
  const [zoom, setZoom] = useState('');
  const bodyRef = useRef(null);
  const stick = useRef(true);
  const prev = useRef({ n: 0, seq: 0, session: '' });
  const [showDown, setShowDown] = useState(false);
  const posts = useMemo(() => buildPosts(entries, session), [entries, session]);
  const scrollDown = useCallback(() => {
    const b = bodyRef.current;
    if (b) b.scrollTop = b.scrollHeight;
    stick.current = true;
    setShowDown(false);
  }, []);
  const onScroll = () => {
    const b = bodyRef.current;
    if (!b.clientHeight) return;  // hidden (display:none resets the scroll): keep the intent, not the reset position
    stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 60;
    if (stick.current) setShowDown(false);
  };
  useLayoutEffect(() => {  // the console was shown / resized / re-laid out: a reader at the bottom stays at the bottom, instantly
    const b = bodyRef.current;
    if (!b || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new (b.ownerDocument.defaultView.ResizeObserver || ResizeObserver)(() => { if (stick.current && b.clientHeight) b.scrollTop = b.scrollHeight; });
    ro.observe(b);
    if (b.firstElementChild) ro.observe(b.firstElementChild);
    return () => ro.disconnect();
  }, []);
  useLayoutEffect(() => {
    const p = prev.current;
    const grew = posts.length > p.n;
    const forced = seq !== p.seq || session !== p.session || p.n === 0;
    prev.current = { n: posts.length, seq, session };
    if (forced || (grew && stick.current)) scrollDown();
    else if (grew) setShowDown(true);
  });
  useEffect(() => {
    if (!zoom) return undefined;
    const k = (e) => { if (e.key === 'Escape') setZoom(''); };
    DOC.addEventListener('keydown', k, true);
    return () => DOC.removeEventListener('keydown', k, true);
  }, [zoom]);
  const fc = useMemo(() => ({
    zoom: setZoom,
    photo: store.photo,
    onImg() { if (stick.current && bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight; },  // a late picture must not lift the feed
    goto(no) {
      const b = bodyRef.current;
      const t = b && b.querySelector('[data-no="' + no + '"]');
      if (!t) return;
      b.scrollTop += t.getBoundingClientRect().top - b.getBoundingClientRect().top - 40;
      t.animate([{ backgroundColor: 'rgba(122,162,247,.35)' }, { backgroundColor: 'transparent' }], { duration: 1500 });
    },
  }), [store]);
  return (
    <FeedCtx.Provider value={fc}>
      <div className="ec-feedbox">
        <div className="ec-body" ref={bodyRef} onScroll={onScroll} style={height ? { '--h': height } : undefined}>
          {(limit ? posts.slice(-limit) : posts).map((p, i) => (p.system
            ? <div key={p.key} className="ec-sys">{p.text}</div>
            : <Post key={p.key} post={p} reply={i > 0} onNo={onQuoteNo} />))}
          {tail}
        </div>
        {showDown ? <button className="ec-down" onClick={scrollDown}>↓ Вниз</button> : null}
      </div>
      {zoom ? createPortal(<div className="ecm-light" onClick={() => setZoom('')}><img src={zoom} alt="" /></div>, pageHost()) : null}
    </FeedCtx.Provider>
  );
}

const MAX_PHOTO = 10 * 1024 * 1024;
function useAttach(store) {  // photos attached to a message: pick, paste, drop; each is uploaded at once
  const [items, setItems] = useState([]);  // {id, url, state: 'up'|'ok'|'err', file, error}
  const ref = useRef(items);
  ref.current = items;
  const seq = useRef(0);
  const inputRef = useRef(null);
  const patch = (id, p) => setItems((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const add = (files) => {
    for (const f of files) {
      if (!f.type.startsWith('image/')) continue;
      const id = ++seq.current, url = URL.createObjectURL(f);
      if (f.size > MAX_PHOTO) { setItems((l) => [...l, { id, url, state: 'err', error: 'слишком большое' }]); continue; }
      setItems((l) => [...l, { id, url, state: 'up' }]);
      store.upload(f).then((r) => patch(id, { state: 'ok', file: r.file }), (e) => patch(id, { state: 'err', error: String((e && e.message) || e).slice(0, 60) }));
    }
  };
  const remove = (id) => {
    const x = ref.current.find((i) => i.id === id);
    if (x) URL.revokeObjectURL(x.url);
    setItems((l) => l.filter((i) => i.id !== id));
  };
  const take = () => {  // the uploaded ones go with the message (their blob URLs live on in the feed); the rest are dropped
    const ok = ref.current.filter((i) => i.state === 'ok').map((i) => ({ file: i.file, url: i.url }));
    ref.current.filter((i) => i.state !== 'ok').forEach((i) => URL.revokeObjectURL(i.url));
    setItems([]);
    return ok;
  };
  useEffect(() => () => ref.current.forEach((i) => URL.revokeObjectURL(i.url)), []);
  const files = (e) => Array.from((e.clipboardData || e.dataTransfer || {}).files || []).filter((f) => f.type.startsWith('image/'));
  return {
    items, add, remove, take, inputRef,
    busy: items.some((i) => i.state === 'up'),
    ready: items.filter((i) => i.state === 'ok').length,
    pick: () => inputRef.current && inputRef.current.click(),
    onPick: (e) => { add(Array.from(e.target.files || [])); e.target.value = ''; },
    onPaste: (e) => { const f = files(e); if (f.length) { e.preventDefault(); add(f); } },
    onDragOver: (e) => { if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) e.preventDefault(); },
    onDrop: (e) => { const f = files(e); if (f.length) { e.preventDefault(); add(f); } },
  };
}
function Thumbs({ at }) {
  return (
    <div className="ec-thumbs">
      {at.items.map((i) => (
        <div key={i.id} className={'ec-thumb ' + i.state}>
          <img src={i.url} alt="" />
          <span>{i.state === 'up' ? '⏳ загрузка…' : i.state === 'err' ? i.error : '✓'}</span>
          <button onClick={() => at.remove(i.id)}>Убрать</button>
        </div>
      ))}
    </div>
  );
}

// Icon-only composer buttons (photo / draw / send): the name is on the button (aria-label + the same text in the tooltip),
// the 24×24 stroke icon (currentColor, so every theme colours it) is hidden from assistive tech.
const ICONS = {
  photo: <><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" /></>,
  draw: <><path d="M21.2 6.8a1 1 0 0 0-4-4L3.8 16.2a2 2 0 0 0-.5.8L2 21.4a.5.5 0 0 0 .6.6l4.4-1.3a2 2 0 0 0 .8-.5z" /><path d="m15 5 4 4" /></>,
  send: <><path d="M3.7 3a.5.5 0 0 0-.7.7l2.9 7.6a2 2 0 0 1 0 1.4L3 20.3a.5.5 0 0 0 .7.6l18-8.5a.5.5 0 0 0 0-.9z" /><path d="M6 12h16" /></>,
};
function IconBtn({ icon, label, title, className, ...rest }) {
  return (
    <button type="button" className={'ec-icon-btn' + (className ? ' ' + className : '')} aria-label={label} title={title || label} {...rest}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{ICONS[icon]}</svg>
    </button>
  );
}

function Composer({ store, text, setText, onSend, placeholder, pickRef, onDraw }) {
  const at = useAttach(store);
  useEffect(() => { if (pickRef) pickRef.current = at.pick; });
  const send = () => {
    const t = text.trim();
    if (at.busy || (!t && !at.ready)) return;
    const atts = at.take();
    setText('');
    onSend(t, (back) => setText((cur) => cur || back), atts);
  };
  return (
    <div className="ec-form" onPaste={at.onPaste} onDragOver={at.onDragOver} onDrop={at.onDrop}>
      <Thumbs at={at} />
      <textarea
        className="ec-input" value={text} title="Enter — отправить, Shift+Enter — новая строка"
        placeholder={placeholder}
        onChange={(e) => { window.__elitraTyping = Date.now(); setText(e.target.value); }}
        onKeyDown={(e) => {
          e.stopPropagation();  // keep the site's keyboard shortcuts out of the text field
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }  // Enter and Ctrl/Cmd+Enter send, Shift+Enter = new line
        }}
      />
      <div className="ec-btns-col">
        <IconBtn icon="photo" label="Фото" title="Фото: прикрепить картинку (или вставьте / перетащите её в поле)" onClick={at.pick} />
        {onDraw ? <IconBtn icon="draw" label="Рисовать" title="Рисовать ручкой поверх страницы и отправить Claude" onClick={onDraw} /> : null}
        <IconBtn icon="send" label="Отправить" title="Отправить (Enter)" className="ec-primary" onClick={send} disabled={at.busy} />
      </div>
      <input ref={at.inputRef} type="file" accept="image/*" multiple hidden onChange={at.onPick} />
    </div>
  );
}

// ------------------------------------------------------------------ questions (inline at the end of the feed) and tasks (in the ⋮ panel)
function Questions({ s, store }) {
  const qs = (s.ui.questions || []).filter((q) => !s.answered[q.id]);
  if (!qs.length) return null;
  return (
    <div className="ec-qs">
      {qs.map((q) => (
        <div key={q.id} className="ec-q" data-ec-ctx={'вопрос Claude: «' + q.text + '»'}>
          <div className="ec-q-text">{q.text}</div>
          <div className="ec-q-opts">
            {(q.options || []).map((o) => <button key={o} onClick={() => store.answer(q, o)}>{o}</button>)}
          </div>
        </div>
      ))}
    </div>
  );
}

// one line per task: «Имя … 55%»; the note and details are in the tooltip; on hover the line shows its buttons
const pctOf = (t) => Math.max(0, Math.min(100, Math.round(t.percent || 0)));
// a finished agent (100%) stays in the list for a minute after its last update, then it is not shown any more
const shownTasks = (tasks) => tasks.filter((t) => t.kind !== 'agent' || pctOf(t) < 100 || !t.updated_s || Date.now() / 1000 - t.updated_s < 60);
function TaskRows({ s, store, tasks, onChat }) {
  const rows = shownTasks(tasks);
  const row = (t) => {
    if (t.kind === 'agent') {
      const pct = pctOf(t);
      return (
        <div key={t.id} className="ec-trow agent" title={(t.name || t.title) + (t.note ? '\n' + t.note : '') + '\nагент ' + t.id + (t.model ? ' · ' + t.model : '')}
          data-ec-ctx={'агент ' + (t.name || t.id) + ': ' + (t.note || '') + ' (' + pct + '%)'}>
          <span className="ec-task-name">{t.name || t.title}</span>
          <span className="ec-pct">{pct + '%'}</span>
          <span className="ec-tbtns"><button onClick={() => onChat(t)}>Чат</button></span>
        </div>
      );
    }
    const kind = t.kind === 'monitor' ? 'монитор' : 'фоновая команда';
    const w = s.taskWait[t.id];
    let left = '';
    if (t.timeout_ms) {
      const m = Math.max(0, Math.round((t.started_s * 1000 + t.timeout_ms - Date.now()) / 60000));
      left = m >= 1 ? ' · ещё ' + m + ' мин' : ' · меньше минуты';
    }
    return (
      <div key={t.id} className={'ec-trow ' + t.kind + (w ? ' wait' : '')} title={kind + ' ' + t.id + left + '\n' + t.command}
        data-ec-ctx={'задача ' + t.id + ': ' + kind + ' «' + t.title + '» — ' + t.command}>
        <span className="ec-task-name">{(t.kind === 'monitor' ? 'Монитор: ' : 'Команда: ') + t.title}</span>
        {w ? <span className="ec-task-wait">{w === 'stop' ? 'стоп…' : 'перезапуск…'}</span> : (
          <span className="ec-tbtns ec-tbtns-on">
            <button onClick={() => store.taskAction(t, 'stop')}>Стоп</button>
            <button onClick={() => store.taskAction(t, 'restart')}>Перезапуск</button>
          </span>
        )}
      </div>
    );
  };
  return (
    <div className="ec-trows">
      {rows.map(row)}
    </div>
  );
}

const Outline = () => <svg className="ec-outline" viewBox="0 0 34 34" aria-hidden="true" focusable="false"><rect x="1" y="1" width="32" height="32" rx="16" pathLength="100" /></svg>;
// ------------------------------------------------------------------ the ⋮ button (page level, top right) and its panel
// Rendered through a portal into <body> inside a `display: contents` .ec wrapper, so every console rule and theme applies.
// aria-haspopup / aria-expanded on the button, Escape and an outside press close the panel, Escape returns the focus.
// Progress pills (top right of a SHARED tab): an agent that works on this page (agents/<key>.json with "tab" = this tab's bridge id, or "host")
// shows what it is doing; it says «готово» for ~3 s when done and fades out.
const agoText = (t) => { const d = Math.max(0, Math.round(Date.now() / 1000 - t)); return d < 5 ? 'только что' : d < 60 ? d + ' с назад' : Math.round(d / 60) + ' мин назад'; };
function Pill({ row, onOpen }) {
  const { a, done, out } = row;
  const [pulse, setPulse] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return undefined; }
    setPulse(true);
    const t = setTimeout(() => setPulse(false), 900);
    return () => clearTimeout(t);
  }, [a.note, a.percent]);
  const pct = done ? 100 : a.percent;
  return (
    <div className={'ec-pill' + (done ? ' done' : '') + (out ? ' out' : '') + (pulse ? ' pulse' : '')} role="button" tabIndex={0} title="Открыть чат с агентом · потяни, чтобы переместить"
      onClick={() => onOpen(a.key)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(a.key); } }}>
      <span className="ec-pill-top"><b>{a.name}</b><time>{done ? 'готово' : agoText(a.updated_s)}</time></span>
      {a.command ? <span className="ec-pill-task">{a.command}</span> : null}
      <span className="ec-pill-note">{done ? 'готово' : (a.note || 'работает…')}</span>
      <span className="ec-pill-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: pct + '%' }} /></span>
    </div>
  );
}
function Pills({ s, store, onOpen }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(t); }, []);
  const doneAt = useRef({});
  // Drag the stack by any pill (a click without movement still opens the chat); the place is remembered per site.
  const PKEY = 'elitra-pills:' + location.host;
  const box = useRef(null), drag = useRef(null);
  const [pos, setPos] = useState(() => { try { const v = JSON.parse(localStorage.getItem(PKEY) || 'null'); return v && isFinite(v.x) && isFinite(v.y) ? v : null; } catch (_) { return null; } });
  const fit = (x, y) => { const r = box.current ? box.current.getBoundingClientRect() : { width: 260, height: 60 }; return { x: Math.max(4, Math.min(x, innerWidth - r.width - 4)), y: Math.max(4, Math.min(y, innerHeight - r.height - 4)) }; };
  const down = (e) => {
    if (e.button !== 0 || !box.current) return;
    const r = box.current.getBoundingClientRect();
    drag.current = { sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top, moved: false, id: e.pointerId };
  };
  const move = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved) {
      if (Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) < 5) return;
      d.moved = true;
      try { box.current.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    }
    setPos(fit(d.ox + e.clientX - d.sx, d.oy + e.clientY - d.sy));
  };
  const up = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (d.moved) { try { localStorage.setItem(PKEY, JSON.stringify(pos)); } catch (_) { /* ignore */ } setTimeout(() => { drag.current = null; }, 0); } else drag.current = null;
  };
  if (!s.connected || store.poppedOut) return null;
  const myTab = document.documentElement.getAttribute('data-cb-tab') || '';
  const norm = (h) => String(h || '').replace(/^www\./, '');
  const now = Date.now();
  const rows = [];
  for (const a of s.tasks) {
    if (a.kind !== 'agent') continue;
    if (!(a.tab ? a.tab === myTab : a.host && norm(a.host) === norm(location.host))) continue;
    if (a.done || a.percent >= 100) {
      if (!doneAt.current[a.key]) doneAt.current[a.key] = now / 1000 - a.updated_s > 15 ? now - 10000 : now;  // finished long ago: no «готово» flash on load
      const age = now - doneAt.current[a.key];
      if (age < 3400) rows.push({ a, done: true, out: age > 3000 });
    } else {
      delete doneAt.current[a.key];
      if (now / 1000 - a.updated_s <= 600) rows.push({ a, done: false });
    }
  }
  if (!rows.length) return null;
  return createPortal(
    <div className="ec ec-dotsroot">
      <div className="ec-pills" ref={box} aria-live="polite" style={pos ? { left: pos.x, top: pos.y, right: 'auto' } : undefined}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onClickCapture={(e) => { if (drag.current && drag.current.moved) { e.stopPropagation(); e.preventDefault(); drag.current = null; } }}>
        {rows.map((r) => <Pill key={r.a.key} row={r} onOpen={onOpen} />)}
      </div>
    </div>,
    pageHost());
}

// Telegram-style cards for Claude's new messages while the console is closed (bottom-right, above the ✳/⋮ cluster).
function Toasts({ s, store }) {
  const open = store.isShown ? store.isShown() !== false : true;  // s.shownAt re-renders this when the console is shown / hidden
  const [vis, setVis] = useState(() => DOC.visibilityState === 'visible');
  useEffect(() => {
    const f = () => setVis(DOC.visibilityState === 'visible');
    DOC.addEventListener('visibilitychange', f);
    return () => DOC.removeEventListener('visibilitychange', f);
  }, []);
  const show = !open && vis && s.toasts.length > 0;
  const hover = useRef(false);
  const clock = useRef({});  // item index -> ms on screen
  useEffect(() => {
    if (!show) return undefined;
    const t = setInterval(() => {
      if (hover.current) return;
      for (const x of s.toasts) {
        clock.current[x.i] = (clock.current[x.i] || 0) + 250;
        if (clock.current[x.i] >= 8000) store.expireToast(x.i);
      }
    }, 250);
    return () => clearInterval(t);
  }, [show, s.toasts, store]);
  const hm = (ts) => { const d = ts ? new Date(ts) : new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  return createPortal(
    <div className="ec ec-dotsroot">
      <div className="ec-toasts" aria-live="polite" onMouseEnter={() => { hover.current = true; }} onMouseLeave={() => { hover.current = false; }}>
        {show ? s.toasts.map((t, k) => (
          <div key={t.i} className={'ec-toast' + (k < s.toasts.length - 1 ? ' old' : '')} role="button" tabIndex={0} title="Открыть консоль"
            onClick={() => store.openToast()} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); store.openToast(); } }}>
            <span className="ec-toast-ava" aria-hidden="true">C</span>
            <span className="ec-toast-main">
              <span className="ec-toast-head"><b>Claude</b><time>{hm(t.ts)}</time></span>
              <span className="ec-toast-text">{t.text}</span>
            </span>
            <button className="ec-toast-x" title="Закрыть" aria-label="Закрыть" onClick={(e) => { e.stopPropagation(); store.dismissToast(t.i); }}>✕</button>
          </div>
        )) : null}
      </div>
    </div>,
    pageHost());
}

// the ⋮ menu «Тема»: the base look («Claude», no theme) + every ui/themes/<name>.css (server: GET/POST /api/theme)
const THEME_NAMES = { '': 'Claude', winxp: 'Windows XP', autumn98: 'Осень 98', 'xp-zephyr': 'XP Зефир', 'xp-sky': 'XP Небо',
  'xp-cottoncandy': 'XP Сахарная вата', 'xp-sakura': 'XP Сакура', 'xp-sunset': 'XP Закат', 'xp-y2k': 'XP Y2K',
  'xp-lavender': 'XP Лаванда', 'xp-peach': 'XP Персик', 'xp-bronze': 'XP Бронза', 'xp-copper': 'XP Медь', 'xp-rosegold': 'XP Розовое золото', 'xp-garnet': 'XP Гранат', 'xp-mint': 'XP Мята', 'xp-powder': 'XP Пудра' };
const THEME_ORDER = Object.keys(THEME_NAMES);
// the pastel XP swatches (ui/themes/xp-*.css, tools/gen_xp_dark.py): base / title-bar colours + the mint Start-button corner
const xpDark = (deep, pastel) => 'linear-gradient(135deg, ' + deep + ' 0 46%, ' + pastel + ' 46% 78%, #a6e3c0 78%)';
const xp3 = (a, b, c) => 'linear-gradient(135deg, ' + a + ' 0 34%, ' + b + ' 34% 62%, ' + c + ' 62% 84%, #a6e3c0 84%)';
const THEME_SWATCH = { '': 'linear-gradient(135deg, #0f1216 50%, #4c7bd9 50%)', winxp: 'linear-gradient(135deg, #0054e3 50%, #ece9d8 50%)',
  autumn98: 'linear-gradient(135deg, #8a2b0e 50%, #d8c8a8 50%)',
  'xp-lavender': xpDark('#3b2a5c', '#c8b6f2'), 'xp-peach': xpDark('#3d302c', '#f2bfa4'), 'xp-bronze': xpDark('#4a3318', '#dfac5c'), 'xp-copper': xpDark('#4a2c20', '#dda876'), 'xp-rosegold': xpDark('#4a2427', '#dca390'), 'xp-garnet': xpDark('#4a1d2e', '#da9eaa'), 'xp-mint': xpDark('#163a3b', '#a5e3cc'), 'xp-powder': xpDark('#22314d', '#a9c7ec'),
  'xp-cottoncandy': xp3('#15121d', '#f4b4d1', '#a8d3f5'), 'xp-sakura': xp3('#4a2a3c', '#e9aabd', '#a9c7ec'), 'xp-sunset': xp3('#4d2347', '#d886ad', '#aeb0f2'),
  'xp-y2k': xp3('#ffbfe0', '#e9c4ff', '#b9d9ff'), 'xp-zephyr': xp3('#fbf3f9', '#f5b0d0', '#a6cff5'), 'xp-sky': xp3('#f2f8fd', '#8fc6ef', '#f5c1d2') };
// the picker's groups (a theme not listed here goes to «Другие»)
const THEME_GROUPS = [['Светлые', ['winxp', 'autumn98', 'xp-zephyr', 'xp-sky']],
  ['Тёмные', ['', 'xp-cottoncandy', 'xp-sakura', 'xp-sunset', 'xp-y2k', 'xp-lavender', 'xp-peach', 'xp-bronze', 'xp-copper', 'xp-rosegold', 'xp-garnet', 'xp-mint', 'xp-powder']]];
// a ⋮ menu button: a square-ish tile with a glyph on top, the label and an optional state line («вкл» / «выкл»)
function Tile({ ico, state, pressed, className, children, ...rest }) {
  return (
    <button {...rest} className={'ec-tile' + (className ? ' ' + className : '')} aria-pressed={pressed}>
      {ico ? <span className="ec-tile-i" aria-hidden="true">{ico}</span> : null}
      <span className="ec-tile-t">{children}</span>
      {state ? <span className="ec-tile-s">{state}</span> : null}
    </button>
  );
}
// the ⋮ menu «События в консоль»: ONE global switch on the server (GET / POST /api/user_events): off = the user's actions in shared
// tabs are not pushed to Claude sessions / the console as `#tab …` lines (the bridge still logs them for the `events` tool)
function UserEventsTile({ store }) {
  const [on, setOn] = useState(null);  // null: not known yet, undefined: no answer (an old server: restart it)
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    store.userEvents().then((r) => { if (live) setOn(r && typeof r.on === 'boolean' ? r.on : undefined); }, () => { if (live) setOn(undefined); });  // undefined: the server did not answer
    return () => { live = false; };
  }, [store]);
  const flip = () => {
    if (on == null || busy) return;
    setBusy(true);
    store.setUserEvents(!on).then((v) => { setBusy(false); setOn(v); store.refreshTabEvents(); }, () => setBusy(false));
  };
  return (
    <Tile ico={on === false ? '🔕' : '🔔'} className="ec-switch" pressed={!!on} disabled={on == null || busy} state={on === null ? '…' : on === undefined ? 'нет связи' : on ? 'вкл' : 'выкл'} onClick={flip}
      title={'Ваши действия в общих вкладках (страницы, клики, выделения, диалоги…) уходят сессиям Claude и в консоль строками «#tab …».\n'
        + 'Выкл: не уходят никуда — для всех вкладок и сессий (Claude может сам запросить лог событий).'}>События в консоль</Tile>
  );
}
function ThemePicker({ store }) {
  const [info, setInfo] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    store.themes().then((r) => { if (live) setInfo(r); }, (e) => { if (live) setMsg('темы недоступны (' + clip(String((e && e.message) || e), 60) + '): перезапусти сервер'); });
    return () => { live = false; };
  }, [store]);
  const pick = (t) => {
    setMsg(''); setBusy(true);
    store.setTheme(t).then((r) => { setBusy(false); setInfo({ theme: r.theme, themes: r.themes }); },
      (e) => { setBusy(false); setMsg('✗ ' + clip(String((e && e.message) || e), 90)); });
  };
  const rank = (t) => { const i = THEME_ORDER.indexOf(t); return i < 0 ? THEME_ORDER.length : i; };
  const list = info ? [''].concat((info.themes || []).filter(Boolean)).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)) : [];
  const grouped = new Set(THEME_GROUPS.flatMap(([, ts]) => ts));
  const groups = THEME_GROUPS.map(([g, ts]) => [g, list.filter((t) => ts.includes(t))])
    .concat([['Другие', list.filter((t) => !grouped.has(t))]]).filter(([, ts]) => ts.length);
  return (
    <section className="ec-dsec ec-themes" aria-label="Тема">
      <div className="ec-dsec-title"><span>Тема{info ? <b>{THEME_NAMES[info.theme || ''] || info.theme}</b> : null}</span></div>
      {groups.map(([g, ts]) => (
        <div key={g} className="ec-trow" role="group" aria-label={g}>
          <span>{g}</span>
          {ts.map((t) => {
            const on = (info.theme || '') === t, name = THEME_NAMES[t] || t;
            return (
              <button key={t || 'claude'} className={'ec-tsw' + (on ? ' on' : '')} aria-pressed={on} aria-label={name} disabled={busy}
                title={name + (on ? ' (выбрана)' : '')} style={{ background: THEME_SWATCH[t] || '#8b949e' }}
                onClick={() => { if (!on) pick(t); }}>{on ? '✓' : ''}</button>
            );
          })}
        </div>
      ))}
      {msg ? <div className="ec-note" role="status">{msg}</div> : null}
    </section>
  );
}

function Dots({ s, store, tasks, isFull, setFull, onChat, dotState, sub, onDraw }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const hoverOpen = useRef(false);  // opened by hovering ⋮ (not pinned by a click): closes when the pointer leaves ⋮ and the menu
  const hoverT = useRef(0);
  const hoverIn = (e) => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    clearTimeout(hoverT.current); hoverT.current = 0;
    if (!open) { hoverOpen.current = true; setOpen(true); }
  };
  const hoverOut = (e) => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    if (!hoverOpen.current) return;
    clearTimeout(hoverT.current);
    hoverT.current = setTimeout(() => { hoverT.current = 0; if (hoverOpen.current) { hoverOpen.current = false; setOpen(false); } }, 350);
  };
  const dotsClick = () => {
    clearTimeout(hoverT.current); hoverT.current = 0;
    // a click on an open menu just closes it (no pinning); hovering reopens it only after the pointer leaves ⋮ and comes back.
    // A click on a closed one opens it: under the mouse it then closes when the pointer leaves, from the keyboard / touch it stays.
    if (open) { hoverOpen.current = false; setOpen(false); return; }
    hoverOpen.current = !!(btnRef.current && btnRef.current.matches(':hover')); setOpen(true);
  };
  useEffect(() => () => clearTimeout(hoverT.current), []);
  const btnRef = useRef(null);
  const panelRef = useRef(null);
  const clusterRef = useRef(null);
  const [near, setNear] = useState(false);
  useEffect(() => {  // proximity reveal: the cluster shows only while the pointer is within 150px of it
    const win = DOC.defaultView || window;
    if (win.matchMedia && win.matchMedia('(hover: none)').matches) { setNear(true); return undefined; }
    let raf = 0, hideT = 0, x = -9999, y = -9999, on = false;
    const apply = (v) => { if (v !== on) { on = v; setNear(v); } };
    const check = () => {
      raf = 0;
      const el = clusterRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const d = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));  // distance to the rect, not to its centre
      if (d <= 150) { clearTimeout(hideT); hideT = 0; apply(true); } else if (on && !hideT) hideT = setTimeout(() => { hideT = 0; apply(false); }, 250);
    };
    const mv = (e) => { x = e.clientX; y = e.clientY; if (!raf) raf = requestAnimationFrame(check); };
    const out = () => { x = -9999; y = -9999; if (!raf) raf = requestAnimationFrame(check); };
    win.addEventListener('pointermove', mv, { passive: true });
    DOC.documentElement.addEventListener('mouseleave', out);
    return () => { win.removeEventListener('pointermove', mv); DOC.documentElement.removeEventListener('mouseleave', out); cancelAnimationFrame(raf); clearTimeout(hideT); };
  }, []);
  useEffect(() => {
    if (!open) return undefined;
    const dn = (e) => {
      if ((panelRef.current && panelRef.current.contains(e.target)) || (btnRef.current && btnRef.current.contains(e.target))) return;
      hoverOpen.current = false; setOpen(false);
    };
    const k = (e) => {
      if (e.key !== 'Escape' || DOC.querySelector('.ecm, .ecm-light')) return;
      setOpen(false);
      if (btnRef.current) btnRef.current.focus();
    };
    DOC.addEventListener('pointerdown', dn, true);
    DOC.addEventListener('keydown', k, true);
    if (panelRef.current && !hoverOpen.current) panelRef.current.focus({ preventScroll: true });  // hovering must not steal focus from the page
    return () => { DOC.removeEventListener('pointerdown', dn, true); DOC.removeEventListener('keydown', k, true); };
  }, [open]);
  useEffect(() => {  // the badge (bottom left) picked a session: the console connects to it too
    const win = DOC.defaultView || window;
    const h = (e) => {  // detail arrives as a JSON string from the userscript sandbox
      try {
        const d = e && typeof e.detail === 'string' ? JSON.parse(e.detail) : e && e.detail;
        if (d && d.id) store.switchOrigin(d.default ? '' : String(d.id), true);  // true: the badge handed the tab to it (it watches now)
      } catch (_) { /* bad detail */ }
    };
    win.addEventListener('cb-origin', h);
    return () => win.removeEventListener('cb-origin', h);
  }, [store]);
  const shown = store.isShown ? store.isShown() : null;
  const pinned = s.ui.pinned || [];
  const task = s.ui.task && ((s.ui.task.links && s.ui.task.links.length) || s.ui.task.title) ? s.ui.task : null;
  const pinnedSet = new Set(pinned.map((p) => p.href));
  const act = (fn) => () => { setOpen(false); fn(); };
  const shownRows = shownTasks(tasks);
  const body = open && sub ? <div className="ec-dstatus">{sub}</div> : null;
  const rest = open && s.connected ? (
    <>
      {shownRows.length ? (
        <section className="ec-dsec">
          <div className="ec-dsec-title"><span>Задачи</span></div>
          <TaskRows s={s} store={store} tasks={tasks} onChat={(t) => { setOpen(false); onChat(t); }} />
        </section>
      ) : null}
      {pinned.length || task ? (
        <section className="ec-dsec">
          <div className="ec-links">
            {task && task.title ? <span className="ec-note">{task.title}</span> : null}
            {pinned.map((l) => (
              <span key={l.href} className="ec-chip" title={l.href}>
                <Anchor href={l.href}>{l.label || l.href}</Anchor>
                <button onClick={() => store.unpin(l.href)}>Открепить</button>
              </span>
            ))}
            {((task && task.links) || []).filter((l) => !pinnedSet.has(l.href)).map((l) => (
              <span key={l.href} className="ec-chip" title={l.href}>
                <Anchor href={l.href}>{l.label || l.href}</Anchor>
                <button onClick={() => store.pin(l.href, l.label)}>Закрепить</button>
              </span>
            ))}
          </div>
        </section>
      ) : null}
      {s.draft ? (
        <section className="ec-dsec">
          <div className="ec-dlist">
            <Tile ico="💾" onClick={() => store.siteDraft(true).then(setNote)}>Сохранить правку навсегда</Tile>
            <Tile ico="↩" onClick={() => store.siteDraft(false).then(setNote)}>Отменить правку</Tile>
          </div>
          {note ? <div className="ec-note">{note}</div> : null}
        </section>
      ) : null}
    </>
  ) : null;
  return createPortal(
    <div className="ec ec-dotsroot">
      <div ref={clusterRef} className={'ec-cluster' + (near || open ? ' ec-near' : '')}>
        <TermWait s={s} store={store} />
        {s.recLive ? <button className="ec-rec" onClick={() => store.setAutoRec(false)} title="Идёт автозапись голоса. Клик: выключить" aria-label="Автозапись голоса: слушаю. Выключить">слушаю</button>
          : (s.recNote ? <span className="ec-rec err" role="status">{s.recNote}</span> : null)}
        {store.setShown && !store.poppedOut && s.connected ? (
          <span className="ec-cbtn"><Outline /><button className={'ec-open' + (shown !== false ? ' on' : '')} aria-pressed={shown !== false} title="Claude: открыть/скрыть консоль" aria-label="Claude: открыть/скрыть консоль"
            onClick={() => store.setShown(shown === false)}>✳</button></span>
        ) : null}
        <span className={'ec-cbtn' + (s.shared ? ' ec-shared' : '')}><Outline /><button ref={btnRef} className="ec-dots" data-state={dotState}
          title={'Claude и скрипты сайта' + (s.shared ? '\nВкладка раздана Claude' : '')} aria-label={'Claude и скрипты сайта' + (s.shared ? ' (вкладка раздана)' : '')}
          aria-haspopup="true" aria-expanded={open} aria-controls="ec-dotsmenu" onClick={dotsClick}
          onPointerEnter={hoverIn} onPointerLeave={hoverOut}>⋮</button></span>
      </div>
      <div ref={panelRef} id="ec-dotsmenu" className="ec-dotsmenu" role="dialog" aria-label="Claude и скрипты сайта" tabIndex={-1} hidden={!open}
        onPointerEnter={hoverIn} onPointerLeave={hoverOut} onKeyDown={(e) => e.stopPropagation()}>
        {body}
        {onDraw || open ? (
          <section className="ec-dsec">
            <div className="ec-dlist">
              {onDraw ? <Tile ico="✏️" title="Рисовать ручкой поверх страницы и отправить Claude" onClick={() => { setOpen(false); onDraw(); }}>Рисовать</Tile> : null}
              {open && s.connected ? <Tile ico="🎙️" className="ec-switch" pressed={!!s.rec} state={s.rec ? 'вкл' : 'выкл'} onClick={() => store.setAutoRec(!s.rec)}
                title="Пока вкладка открыта и в фокусе, всё сказанное уходит Claude кусками «[голос] …»">Автозапись голоса</Tile> : null}
              {open ? <UserEventsTile store={store} /> : null}
            </div>
          </section>
        ) : null}
        <section className="ec-dsec ec-dsec-scripts">
          <div className="ec-dsec-title">Вкладка и скрипты</div>
          <div className="ec-dock" data-cb-badge-dock="" data-cb-scripts-dock="" />
        </section>
        {rest}
        {open ? <ThemePicker store={store} /> : null}
      </div>
    </div>,
    pageHost());
}

// ------------------------------------------------------------------ agent chat tab
function AgentPane({ s, store, agent, agentKey, name, height, onBack }) {
  const a = s.agents[agentKey];
  const [text, setText] = useState('');
  useEffect(() => store.watchAgent(agentKey), [store, agentKey]);
  const entries = useMemo(() => {
    const out = [];
    for (const l of (a && a.lines) || []) {
      const ts = l.ts ? new Date(l.ts * 1000).toISOString() : null;
      if (l.from === 'progress') {
        const line = { key: 'ap' + l.n, kind: 'system', text: (l.percent != null ? Math.round(l.percent) + '% · ' : '') + (l.note || '') };
        if (out.length && out[out.length - 1].progress) out[out.length - 1] = { ...line, progress: true };  // consecutive ones collapse into the latest
        else out.push({ ...line, progress: true });
      } else out.push({ key: 'a' + l.n, kind: l.from === 'user' ? 'user' : 'agent', i: l.n, ts, text: l.text || '', name });
    }
    return out.concat((a && a.local) || []);
  }, [a, name]);
  const pct = Math.max(0, Math.min(100, Math.round((a && a.percent != null ? a.percent : agent && agent.percent) || 0)));
  const task = (a && a.task) || (agent && agent.title) || '';
  const note = (a && a.note) || (agent && agent.note) || '';
  const quote = useCallback((no) => setText((t) => t + (t && !/\s$/.test(t) ? ' ' : '') + '>>' + no + ' '), []);
  return (
    <div className="ec-pane">
      {onBack ? <div className="ec-agent-bar"><button className="ec-link-btn" onClick={onBack}>← Назад</button></div> : null}
      <div className="ec-agent-top">
        <span className="ec-pct ec-pct-big">{(agent ? '' : '✓ ') + pct + '%'}</span>
        <div className="ec-agent-info">
          <div className="ec-agent-task">{task}</div>
          <span className="ec-bar ec-bar-wide"><i style={{ width: pct + '%' }} /></span>
          {note ? <div className="ec-task-note">{note}</div> : null}
          {a && a.error ? <div className="ec-err">{'нет связи с сервером: ' + clip(a.error, 80)}</div> : null}
        </div>
      </div>
      <Feed entries={entries} session={'agent:' + agentKey} seq={a ? a.seq : 0} height={height} store={store} onQuoteNo={quote} />
      <Composer store={store} text={text} setText={setText} placeholder={'Написать агенту ' + name + '…'}
        onSend={(t, restore, atts) => store.agentSend(agentKey, t, restore, atts)} />
    </div>
  );
}

// ------------------------------------------------------------------ context menu (right click anywhere on the page)
const AUTO = 'elitra-autorec';
function describe(target, x, y) {
  const parts = [];
  const own = target.closest('[data-ec-ctx]');
  if (own) parts.push(own.getAttribute('data-ec-ctx'));
  const sel = String(getSelection() || '').trim().replace(/\s+/g, ' ');
  if (sel) parts.push('выделено: «' + clip(sel, 400) + '»');
  const a = target.closest('a[href]');
  if (a) parts.push('ссылка: ' + (clip((a.innerText || '').trim().replace(/\s+/g, ' '), 80) + ' ').trimStart() + a.href);
  const img = target.closest('img');
  if (img && img.src) parts.push('картинка: ' + (img.alt ? img.alt + ' ' : '') + img.src);
  if (own) return { short: clip(parts[0], 200), parts, levels: [], def: 0 };
  // the scope slider of the menu: the word under the cursor → the clicked element → its ancestors → the whole page
  const levels = [];
  const word = wordAt(target, x, y);
  if (word) levels.push({ kind: 'word', el: target, ...word });
  const chain = scopeChain(target);
  for (const e of chain) levels.push({ kind: 'el', el: e });
  levels.push({ kind: 'page' });
  const meaningful = target.closest('button, [role=button], summary, label, h1, h2, h3, h4, li, td, p');  // the default stop
  const at = meaningful ? chain.findIndex((e) => e.contains(meaningful)) : -1;  // it or the nearest visible block holding it
  return { short: parts.length ? clip(parts[0], 200) : '', parts, levels, def: (word ? 1 : 0) + Math.max(0, at) };
}
// the whole word under the point (letters, digits, combining accents, inner hyphens / apostrophes), as a live Range
function wordAt(target, x, y) {
  let node = null, off = 0;
  try {
    if (DOC.caretPositionFromPoint) { const p = DOC.caretPositionFromPoint(x, y); if (p) { node = p.offsetNode; off = p.offset; } }
    else if (DOC.caretRangeFromPoint) { const r = DOC.caretRangeFromPoint(x, y); if (r) { node = r.startContainer; off = r.startOffset; } }
  } catch (_) { return null; }
  if (!node || node.nodeType !== 3 || !target.contains(node)) return null;
  const s = node.data, isW = (c) => /[\p{L}\p{N}\p{M}_'’-]/u.test(c);
  let a = off, b = off;
  while (a > 0 && isW(s[a - 1])) a--;
  while (b < s.length && isW(s[b])) b++;
  while (a < b && /['’-]/.test(s[a])) a++;
  while (b > a && /['’-]/.test(s[b - 1])) b--;
  if (a === b) return null;
  const range = DOC.createRange();
  range.setStart(node, a); range.setEnd(node, b);
  const r = range.getBoundingClientRect();
  if (!(x >= r.left - 3 && x <= r.right + 3 && y >= r.top - 3 && y <= r.bottom + 3)) return null;  // the caret snapped to a word away from the cursor
  return { word: s.slice(a, b), range };
}
// the visible blocks from the clicked element up to (not including) <body>: an element with no box (zero size,
// display: contents, hidden, opacity 0) or with the same box as the block already taken inside it (a pure wrapper) is skipped
const sameBox = (a, b) => Math.abs(a.left - b.left) <= 3 && Math.abs(a.top - b.top) <= 3 && Math.abs(a.right - b.right) <= 3 && Math.abs(a.bottom - b.bottom) <= 3;
function scopeChain(el) {
  const out = [];
  const view = DOC.defaultView || window;
  let last = null;
  for (let e = el; e && e.nodeType === 1 && e !== DOC.body && e !== DOC.documentElement && out.length < 30; e = e.parentElement) {
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const cs = view.getComputedStyle(e);
    if (cs.display === 'contents' || cs.visibility === 'hidden' || cs.visibility === 'collapse' || Number(cs.opacity) === 0) continue;
    if (last && sameBox(r, last)) continue;
    out.push(e);
    last = r;
  }
  if (!out.length && el && el.nodeType === 1 && el !== DOC.documentElement) out.push(el);  // the target is <body> itself
  return out;
}
const outlineName = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/)[0] : ''));
const elText = (e, n) => clip((e.innerText || e.textContent || '').trim().replace(/\s+/g, ' '), n);
// the slider's caption under the slider
function scopeLabel(l) {
  if (!l) return '';
  if (l.kind === 'word') return 'слово «' + clip(l.word, 40) + '»';
  if (l.kind === 'page') return 'вся страница';
  return '<' + outlineName(l.el) + '>';
}
// what goes to Claude after «[ПКМ на url]»: the named things (selection, link, picture) + the chosen scope + its DOM path
function ctxFull(ctx, l) {
  const parts = ctx.parts.slice();
  if (l && l.kind === 'word') parts.push('слово: «' + l.word + '» в <' + l.el.tagName.toLowerCase() + '> «' + elText(l.el, 200) + '»', 'путь: ' + domPath(l.el));
  else if (l && l.kind === 'el') {
    const t = elText(l.el, 300);
    parts.push('элемент <' + l.el.tagName.toLowerCase() + '>' + (t ? ' «' + t + '»' : ''), 'путь: ' + domPath(l.el));
  } else if (l && l.kind === 'page') parts.push('вся страница: «' + DOC.title + '»');
  return parts.join('\n');
}

// Right-click highlight of the slider's choice: the chosen block in solid accent, its ancestors (up to 7) as fainter dashed
// outlines (the nesting is seen through the page), the exact click spot dotted when a wider scope is chosen.
// Drawn BY THE PAGE ITSELF (attribute data-eco → outline + inset tint, the word → a CSS Custom Highlight), so whatever covers
// an element (a sticky header, a picture, a popup) covers its highlight too. Tag labels float in an overlay and show only
// while the corner they sit on is really visible (elementFromPoint). «Вся страница» is a frame around the viewport.
const OUTLINE_MAX = 7;
function ElementHighlight({ levels, sel }) {
  const shown = useMemo(() => {
    const out = [];
    const cur = levels[sel];
    if (!cur) return out;
    if (cur.kind === 'page') return [{ l: cur, role: 'target' }];
    if (sel > 0) out.push({ l: levels[0], role: 'spot' });
    out.push({ l: cur, role: 'target' });
    for (let i = sel + 1, n = 0; i < levels.length && levels[i].kind === 'el' && n < OUTLINE_MAX; i++, n++) out.push({ l: levels[i], role: 'up', n: n + 1 });
    return out;
  }, [levels, sel]);
  // mark the elements / the word in the page
  useEffect(() => {
    const marked = [];
    const hl = (DOC.defaultView || window).CSS;
    const Highlight = (DOC.defaultView || window).Highlight;
    const names = [];
    for (const s of shown) {
      if (s.l.kind === 'el') {
        s.l.el.setAttribute('data-eco', s.role);
        if (s.role === 'up') s.l.el.style.setProperty('--eco-a', String(Math.max(0.3, 0.9 - s.n * 0.1)));
        marked.push(s.l.el);
      } else if (s.l.kind === 'word' && hl && hl.highlights && Highlight) {
        const name = s.role === 'target' ? 'eco-word' : 'eco-spot';
        hl.highlights.set(name, new Highlight(s.l.range));
        names.push(name);
      }
    }
    return () => {
      for (const e of marked) { e.removeAttribute('data-eco'); e.style.removeProperty('--eco-a'); }
      for (const n of names) hl.highlights.delete(n);
    };
  }, [shown]);
  const labeled = useMemo(() => shown.filter((s) => s.role !== 'spot'), [shown]);
  const tags = useRef([]);
  const frame = useRef(null);
  useEffect(() => {
    let raf = 0;
    const vw = () => DOC.documentElement.clientWidth, vh = () => DOC.documentElement.clientHeight;
    const rectOf = (l) => (l.kind === 'page' ? { left: 0, top: 0, width: vw(), height: vh() } : l.kind === 'word' ? l.range.getBoundingClientRect() : l.el.getBoundingClientRect());
    const owner = (l) => (l.kind === 'word' ? l.range.startContainer.parentElement : l.el);
    const tick = () => {
      if (frame.current) frame.current.style.display = labeled.some((s) => s.l.kind === 'page') ? '' : 'none';
      const placed = [];  // labels already put this frame: one on the same line moves right instead of covering another
      labeled.forEach((s, i) => {
        const tag = tags.current[i];
        if (!tag) return;
        const r = rectOf(s.l);
        let x = Math.max(0, r.left), y = s.l.kind === 'word' ? r.top - 16 : Math.max(0, r.top);
        let show = r.width >= 1 && r.height >= 1 && r.bottom > 0 && r.top < vh() && r.right > 0 && r.left < vw();
        if (show && s.l.kind !== 'page') {  // the label's corner must be a visible part of its element (nothing on top of it)
          const px = Math.min(vw() - 1, Math.max(0, r.left + 3)), py = Math.min(vh() - 1, Math.max(0, r.top + 3));
          const hit = DOC.elementFromPoint(px, py), own = owner(s.l);
          show = !!(hit && own && (hit === own || own.contains(hit)));
        }
        tag.style.display = show ? '' : 'none';
        if (!show) return;
        const w = tag.offsetWidth;
        for (let moved = true; moved;) {
          moved = false;
          for (const p of placed) if (Math.abs(p.y - y) < 15 && x < p.x + p.w && x + w > p.x) { x = p.x + p.w + 2; moved = true; }
        }
        placed.push({ x, y, w });
        tag.style.transform = 'translate(' + x + 'px,' + y + 'px)';
      });
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [labeled]);
  if (!shown.length) return null;
  tags.current.length = labeled.length;
  return createPortal(
    <div className="eco" aria-hidden="true">
      <div className="eco-page" ref={frame} style={{ display: 'none' }} />
      {labeled.map((s, i) => (
        <span key={s.role + i} ref={(t) => { tags.current[i] = t; }} className={'eco-tag eco-tag-' + s.role}
          style={s.role === 'up' ? { '--eco-a': String(Math.max(0.3, 0.9 - s.n * 0.1)) } : null}>
          {s.l.kind === 'el' ? outlineName(s.l.el) : scopeLabel(s.l)}
        </span>
      ))}
    </div>,
    pageHost(),
  );
}
// the element and its ancestors as CSS-ish names with heights, so Claude can write a selector without seeing the page
function domPath(el) {
  const name = (e) => {
    const cls = typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter(Boolean).slice(0, 4) : [];
    return e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + cls.map((c) => '.' + c).join('') + ' h=' + Math.round(e.getBoundingClientRect().height);
  };
  const out = [];
  for (let e = el; e && e.nodeType === 1 && e !== DOC.body && out.length < 14; e = e.parentElement) out.push(name(e));
  if (!out.length && el && el.nodeType === 1) out.push(name(el));  // the target is <body> itself
  return out.join(' < ');
}

let CTX_DRAFT = '';  // text typed into the right-click menu: survives closing (the native browser menu, Escape) until it is sent
function Menu({ menu, draft, store, onClose, onNative, onDraft, elRef }) {
  const [text, setTextState] = useState(CTX_DRAFT);
  const setText = (v) => { const n = typeof v === 'function' ? v(CTX_DRAFT) : v; CTX_DRAFT = n; setTextState(n); };
  const [status, setStatus] = useState('');
  const levels = menu.ctx.levels;
  const [lvl, setLvlState] = useState(menu.ctx.def);  // the scope: 0 = the word / the clicked element … last = the whole page (the slider shows it mirrored: page on the left)
  const setLvl = (v) => setLvlState((cur) => Math.max(0, Math.min(levels.length - 1, typeof v === 'function' ? v(cur) : v)));
  const scopeRef = useRef(null);
  useEffect(() => {  // the wheel over the slider row moves the slider, not the page (React's onWheel is passive: no preventDefault)
    const el = scopeRef.current;
    if (!el) return undefined;
    const onWheel = (e) => { if (!e.deltaY) return; e.preventDefault(); setLvl((v) => v + (e.deltaY < 0 ? 1 : -1)); };  // up = wider, down = narrower
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [sending, setSending] = useState(false);
  const inflight = useRef(false);  // one action = one message (Enter + click, key repeat)
  const [micOn, setMicOn] = useState(false);
  const [auto, setAuto] = useState(() => { try { return localStorage.getItem(AUTO) === '1'; } catch (_) { return false; } });
  const [pos, setPos] = useState({ left: menu.x, top: menu.y });
  const inputRef = useRef(null);
  const at = useAttach(store);
  const [drawing, setDrawing] = useState(false);  // the pen overlay is open over the page; this window is hidden meanwhile (not in the screenshot)
  const stopMic = useRef(null);
  const micOnFn = () => {
    if (stopMic.current) return;
    setMicOn(true);
    stopMic.current = store.startMic({
      status: setStatus,
      text: (t) => setText((v) => v + (v && !/\s$/.test(v) ? ' ' : '') + t),
      end: () => { stopMic.current = null; setMicOn(false); },
    });
  };
  const micOffFn = () => {
    if (stopMic.current) { stopMic.current(); stopMic.current = null; }
    setMicOn(false); setStatus('');
  };
  useLayoutEffect(() => {
    const el = elRef.current;
    if (!el) return;
    // the centre of the prompt field lands on the cursor (then the menu is kept inside the window)
    const box = el.getBoundingClientRect(), field = inputRef.current ? inputRef.current.getBoundingClientRect() : null;
    const dx = field ? field.left + field.width / 2 - box.left : 0, dy = field ? field.top + field.height / 2 - box.top : 0;
    const x = Math.min(menu.x - dx, innerWidth - el.offsetWidth - 8), y = Math.min(menu.y - dy, innerHeight - el.offsetHeight - 8);
    setPos({ left: Math.max(8, x), top: Math.max(8, y) });
  }, [menu, elRef]);
  useEffect(() => {
    store.recHold(true);  // the always-listening mode pauses while this menu is open (the menu's own mic may dictate into its field)
    if (inputRef.current) inputRef.current.focus({ preventScroll: true });
    if (auto) micOnFn();
    return () => { if (stopMic.current) { stopMic.current(); stopMic.current = null; } store.recHold(false); };  // closing stops the mic
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const sendIt = async () => {
    if (inflight.current) return;
    const t = text.trim();
    if (at.busy) { setStatus('⏳ фото ещё загружается…'); return; }
    if (!t && !at.ready) { if (inputRef.current) inputRef.current.focus(); return; }
    setStatus('… отправка');
    inflight.current = true; setSending(true);
    try {
      await store.sendContext(t + '\n\n[ПКМ на ' + location.href + ']\n' + ctxFull(menu.ctx, levels[lvl]), at.items.filter((i) => i.state === 'ok').map((i) => i.file));
      at.take();
      micOffFn();
      CTX_DRAFT = '';
      setStatus('✓ отправлено Claude');
      setTimeout(() => onClose(menu.id), 700);
    } catch (e) { inflight.current = false; setSending(false); setStatus('✗ не отправлено: ' + String((e && e.message) || e)); }  // after success it stays locked until the menu closes
  };
  const drawDone = ({ file, text: said }) => {  // the picture becomes an attachment, the spoken captions go into the text
    at.add([file]);
    if (said) setText((v) => (v.trim() ? v.replace(/\s+$/, '') + '\n' : '') + said);
    setDrawing(false);
    setTimeout(() => { if (inputRef.current) inputRef.current.focus({ preventScroll: true }); }, 0);
  };
  return (<>
    {createPortal(
    <div className="ecm" ref={elRef} style={drawing ? { ...pos, visibility: 'hidden' } : pos} onPaste={at.onPaste} onDragOver={at.onDragOver} onDrop={at.onDrop}
      onKeyDown={(e) => {
        e.stopPropagation();  // keep the site's keyboard shortcuts out
        if (e.key === 'Escape') onClose(menu.id);
        else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); sendIt(); }
      }}>
      <div className="ecm-top">
        <button className="ecm-item" onClick={onNative}>🖱 Меню браузера<span className="ecm-hint">ПКМ рядом · Shift+ПКМ</span></button>
        <button className="ecm-close" title="Закрыть (Esc) — набранный текст сохранится" aria-label="Закрыть" onClick={() => onClose(menu.id)}>✕</button>
      </div>
      {draft ? (
        <>
          <button className="ecm-item" onClick={() => onDraft(true)}>💾 Сохранить навсегда<span className="ecm-hint">правку вида сайта</span></button>
          <button className="ecm-item" onClick={() => onDraft(false)}>↩ Отменить правку</button>
        </>
      ) : null}
      <div className="ecm-sep" />
      {menu.ctx.short ? <div className="ecm-ctx" title={menu.ctx.parts.join('\n')}>{menu.ctx.short}</div> : null}
      {levels.length > 1 ? (
        <div className="ecm-scope" ref={scopeRef} title="О чём сообщение: колесо мыши или стрелки ← → на ползунке">
          <span className="ecm-scope-end">страница</span>
          <input type="range" className="ecm-range" min={0} max={levels.length - 1} step={1} value={levels.length - 1 - lvl}
            onChange={(e) => setLvl(levels.length - 1 - Number(e.target.value))} aria-label="Область: вся страница, родители, элемент, слово" />
          <span className="ecm-scope-end">{levels[0].kind === 'word' ? 'слово' : 'элемент'}</span>
          <div className="ecm-scope-l">{scopeLabel(levels[lvl])}</div>
        </div>
      ) : null}
      <Thumbs at={at} />
      <textarea className="ecm-input" ref={inputRef} value={text} onChange={(e) => setText(e.target.value)}
        placeholder="Что сделать с этим? Enter — отправить Claude" />
      <div className="ecm-row">
        <button className={'ecm-mic' + (micOn ? ' on' : '')} title="Микрофон: диктовка через D:/claude_voice_record"
          onClick={() => (micOn ? micOffFn() : micOnFn())}>{micOn ? '🎙 Микрофон: выключить' : '🎙 Микрофон'}</button>
        <label className="ecm-auto" title="Автозапись: всё, что вы говорите на этой вкладке, уходит Claude кусками">
          <input type="checkbox" checked={auto} onChange={(e) => {
            const on = e.target.checked;
            setAuto(on);
            store.setAutoRec(on);  // the global always-listening mode (elitra-autorec)
            if (on && !stopMic.current) micOnFn();
          }} />автозапись
        </label>
        <span className="ecm-grow" />
        <IconBtn icon="photo" label="Фото" title="Фото: прикрепить картинку" onClick={at.pick} />
        <IconBtn icon="draw" label="Рисовать" title="Нарисовать поверх страницы: рисунок прикрепится к сообщению" onClick={() => { micOffFn(); setDrawing(true); }} />
        <IconBtn icon="send" label="Отправить" title="Отправить Claude (Enter)" className="ecm-primary" onClick={sendIt} disabled={at.busy || sending} />
        <input ref={at.inputRef} type="file" accept="image/*" multiple hidden onChange={at.onPick} />
      </div>
      <div className="ecm-status">{status}</div>
    </div>,
    pageHost(),
    )}
    {levels.length && !drawing ? <ElementHighlight levels={levels} sel={lvl} /> : null}
    {drawing ? <DrawOverlay store={store} host={pageHost()} onClose={() => setDrawing(false)} onDone={drawDone} /> : null}
  </>);
}

function ContextMenuHost({ s, store }) {
  const [menu, setMenu] = useState(null);
  const [toast, setToast] = useState('');
  const cur = useRef(null);
  const elRef = useRef(null);
  const bypass = useRef(0);
  const idSeq = useRef(0);
  const toastTimer = useRef(0);
  const showToast = useCallback((t) => {
    setToast(t);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2600);
  }, []);
  const close = useCallback((id) => {
    if (id != null && (!cur.current || cur.current.id !== id)) return;
    cur.current = null;
    setMenu(null);
  }, []);
  useEffect(() => {
    const inside = (t) => !!(elRef.current && elRef.current.contains(t));
    const onContext = (e) => {
      if (e.target && e.target.closest && e.target.closest('[data-ec-draw]')) return;  // drawing over the page: the overlay handles it, the window stays
      if (e.target && e.target.closest && e.target.closest('.ec-term-box')) return;  // a terminal: the browser's menu (copy / paste)
      if (!store.getState().connected) return;  // writing to Claude works from every tab, bound or not (the binding is only about the tab's events)
      if (cur.current && inside(e.target) && e.target.closest && e.target.closest('textarea,input')) return;  // our own text field (paste…): the browser's menu, ours stays
      if (cur.current) {
        // right-click again within 100 px of the last one (or Shift+right-click): the browser's menu opens and ours goes away
        // (the typed text stays as a draft); farther away: ours reopens at the new spot
        const far = !inside(e.target) && Math.hypot(e.clientX - cur.current.x, e.clientY - cur.current.y) > 100;
        if (!far || e.shiftKey) { close(); return; }
      } else if (e.shiftKey || Date.now() < bypass.current) { bypass.current = 0; return; }
      e.preventDefault();
      cur.current = { id: ++idSeq.current, x: e.clientX, y: e.clientY, ctx: describe(e.target, e.clientX, e.clientY) };
      setMenu(cur.current);
    };
    const onDown = (e) => { if (cur.current && !inside(e.target) && !(e.target.closest && e.target.closest('[data-ec-draw]')) && e.button === 0) close(); };
    const onKey = (e) => { if (cur.current && e.key === 'Escape') close(); };
    DOC.addEventListener('contextmenu', onContext, true);
    DOC.addEventListener('mousedown', onDown, true);
    DOC.addEventListener('keydown', onKey, true);
    return () => {
      DOC.removeEventListener('contextmenu', onContext, true);
      DOC.removeEventListener('mousedown', onDown, true);
      DOC.removeEventListener('keydown', onKey, true);
      clearTimeout(toastTimer.current);
    };
  }, [close]);
  return (
    <>
      {menu ? (
        <Menu key={menu.id} menu={menu} draft={s.draft} store={store} elRef={elRef} onClose={close}
          onNative={() => { close(); bypass.current = Date.now() + 8000; showToast('Нажмите правую кнопку ещё раз — откроется меню браузера'); }}
          onDraft={(keep) => { close(); store.siteDraft(keep).then(showToast); }} />
      ) : null}
      {toast ? createPortal(<div className="ecm-toast">{toast}</div>, pageHost()) : null}
    </>
  );
}

// ------------------------------------------------------------------ session tabs
// The console's own picker: one tab per connected Claude session, labelled with its folder name in full (title and path on hover) (origins: the main one, live / chat-ready ones) and per
// registered project; a click switches the console like the old ⋮ list did. Unread dot: the session's transcript changed
// after it was last shown here (origins only; per browser, localStorage elitra-seen). «+» adds a project (/api/projects/add).
// Terminal sessions (termhost, ui/Term.jsx): an origin run by the host is ONE tab with its terminal and its chat («>_» / «чат»:
// what it shows, a click on the active tab switches); a host session without an origin (it is still asking its start questions,
// or it ended) has a tab of its own. A session that needs Yarik (waiting: permission prompt, question, start question) is orange.
const normPath = (x) => String(x || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const baseName = (x) => String(x || '').split(/[\\/]/).filter(Boolean).pop() || String(x || '');
const SEEN = 'elitra-seen';
const seenLoad = () => { try { const v = JSON.parse(localStorage.getItem(SEEN) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (_) { return {}; } };

// the session's colour = its agent cursor's on the page: the server's hue (/api/origins), else the same FNV-1a hash of the
// session id as the userscript's acHue (an older server)
function agentHue(id) {
  if (!id) return 214;
  let h = 2166136261;
  for (const ch of String(id)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h % 360;
}

function sessionTabs(s) {
  const tabs = [];
  const terms = s.terms || [];
  // a host session shown in a tab of its own (no origin yet): then no other tab is the active one
  const viewT = s.termView ? terms.find((x) => x.id === s.termView) || { id: s.termView, state: 'starting', folder: '', title: '' } : null;
  const ownTab = !!viewT && !viewT.origin;
  const hasDefault = s.origins.some((o) => o.default);
  const liveCwd = new Set(s.origins.filter((o) => !o.default && (o.live || o.chat)).map((o) => normPath(o.cwd)));
  for (const o of s.origins) {
    const on = !ownTab && (o.default ? !s.origin && s.proj === 'elitra' : s.origin === o.id);
    const alive = o.default ? !!o.live : !!(o.live || o.chat);  // the default row is always chat: true on the server
    if (!(alive || on || o.term)) continue;  // sessions that ended stay out unless this console still shows one (or the host still has its terminal); no always-shown «main» chat (asked)
    const base = o.folder || baseName(o.cwd) || o.id.slice(0, 8);
    const term = o.term ? terms.find((x) => x.id === o.term.id) || o.term : null;
    tabs.push({ key: 'o:' + o.id, kind: 'origin', id: o.id, def: !!o.default, on, live: alive, base, own: o.label || '', label: o.label || base, act: o.last_activity || 0,
      hue: Number.isInteger(o.hue) ? o.hue : agentHue(o.id), term,
      tip: (o.title || o.name || o.id) + '\n' + (o.cwd || '') + (o.chat ? '\nготова к чату' : o.live ? '\nоткрыта сейчас' : '\nне запущена')
        + (o.task ? '\nзадача: ' + o.task : '') + (term ? '\nтерминал в консоли: ' + termText(term) : '') });
  }
  for (const p of s.projects) {
    if (p.id === 'elitra' && hasDefault) continue;  // the main session tab is this project
    const on = !ownTab && !s.origin && s.proj === p.id;
    if (!on && liveCwd.has(normPath(p.path))) continue;  // its session is already a tab of its own
    const base = baseName(p.path) || p.name;
    tabs.push({ key: 'p:' + p.id, kind: 'project', id: p.id, on, live: !!p.listening, base, own: p.label || '', label: p.label || base, act: 0,
      tip: 'проект ' + p.name + '\n' + p.path + (p.has_session ? (p.listening ? '\nClaude слушает' : '\nClaude не слушает') : '\nсессия запускается…') });
  }
  const now = Date.now();
  for (const t of terms) {  // host sessions without an origin: running ones, lost ones (to continue) and the ones that ended lately
    if (t.origin) continue;
    const on = ownTab && viewT.id === t.id;
    if (!(on || t.state !== 'dead' || t.lost || (t.exitedAt && now - t.exitedAt < 30 * 60000))) continue;
    const base = baseName(t.folder) || t.id;
    tabs.push({ key: 't:' + t.id, kind: 'term', id: t.id, on, live: t.state !== 'dead', base, own: '', label: t.title || base, act: 0, term: t,
      tip: 'терминал в консоли: ' + termText(t) + '\n' + (t.folder || '') + (t.claudeSessionId ? '\nclaude ' + t.claudeSessionId : '') });
  }
  if (ownTab && !terms.some((x) => x.id === viewT.id)) {  // just started: the list has not caught up yet
    tabs.push({ key: 't:' + viewT.id, kind: 'term', id: viewT.id, on: true, live: true, base: viewT.id, own: '', label: 'запускается…', act: 0, term: viewT, tip: 'терминал в консоли: запускается' });
  }
  const seenLabel = {};  // two sessions in one folder: the folder stays whole, the second one gets « ·2»
  for (const t of tabs) {
    const n = (seenLabel[t.label] || 0) + 1;
    seenLabel[t.label] = n;
    if (n > 1) t.label += ' ·' + n;
  }
  return tabs;
}

function SessionTabs({ s, store }) {
  const [adding, setAdding] = useState(false);
  const [seen, setSeen] = useState(seenLoad);
  const rowRef = useRef(null);
  const tabs = sessionTabs(s);
  const cur = tabs.find((t) => t.on);
  // renaming (double click / F2 on a tab): Enter or leaving the field saves, Esc cancels, empty or the folder name = the folder name again.
  // The name lives on the server (data/tab_labels.json): every browser tab and the badge show it.
  const [edit, setEdit] = useState(null);  // {key, base, value}
  const editDone = useRef(false);
  const refocus = useRef('');
  const startEdit = (t) => { editDone.current = false; setEdit({ key: t.key, base: t.base, value: t.own || t.base }); };
  const endEdit = (save, focusTab) => {
    if (editDone.current || !edit) return;
    editDone.current = true;
    refocus.current = focusTab ? edit.key : '';
    const t = tabs.find((x) => x.key === edit.key);
    setEdit(null);
    if (!save || !t) return;
    const v = edit.value.replace(/\s+/g, ' ').trim().slice(0, 40);
    const label = v.toLowerCase() === edit.base.toLowerCase() ? '' : v;
    if (label !== t.own) store.renameTab(t.kind, t.id, label);
  };
  useEffect(() => {
    if (edit && !tabs.some((t) => t.key === edit.key)) setEdit(null);  // that tab went away meanwhile
    if (edit || !refocus.current || !rowRef.current) return;
    const b = [...rowRef.current.querySelectorAll('button.ec-stab')].find((x) => x.dataset.tab === refocus.current);
    refocus.current = '';
    if (b) b.focus({ preventScroll: true });
  });
  useEffect(() => {  // remember what was seen: the active session now, every other one the first time it shows up
    const next = { ...seen };
    let changed = false;
    for (const t of tabs) {
      if (t.kind !== 'origin') continue;
      if (t.on ? next[t.id] == null || t.act > next[t.id] : next[t.id] == null) {
        next[t.id] = t.on ? Math.max(t.act, Date.now() / 1000) : t.act;
        changed = true;
      }
    }
    if (!changed) return;
    setSeen(next);
    try { localStorage.setItem(SEEN, JSON.stringify(next)); } catch (_) { /* storage off */ }
  }, [s.origins, s.origin, s.proj]);  // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {  // keep the active tab in view (scroll the row only, never the page)
    const row = rowRef.current, el = row && row.querySelector('.ec-stab.on');
    if (!el) return;
    if (el.offsetLeft < row.scrollLeft) row.scrollLeft = el.offsetLeft - 4;
    else if (el.offsetLeft + el.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollLeft = el.offsetLeft + el.offsetWidth - row.clientWidth + 4;
  }, [cur && cur.key]);
  // a session run by the host: the active tab's click switches terminal / chat
  const termShown = (t) => !!t.term && !(s.termChat || []).includes(t.term.id);
  const pick = (t) => {
    if (t.kind === 'term') { store.setTermView(t.id); return; }
    if (t.on) { if (t.term) store.setTermChat(t.term.id, termShown(t)); return; }
    if (t.kind === 'project') store.switchProject(t.id);
    else if (t.def) { if (s.proj !== 'elitra') store.switchProject('elitra'); else store.switchOrigin(''); }
    else store.switchOrigin(t.id);
  };
  const wheel = (e) => { if (!e.deltaX && e.deltaY && rowRef.current) rowRef.current.scrollLeft += e.deltaY; };
  // a click on a tab only VIEWS that session (the same view in every browser tab); binding this browser tab to a session
  // (share + «чекни вкладку») is the separate 🔗 button (TabBind). The blue mark sits on the bound session's tab (store: watcher).
  const w = s.watcher;
  const watches = (t) => !!w && t.kind === 'origin' && (w.id === t.id || (t.def && w.id === ''));
  const hasTab = !!document.documentElement.getAttribute('data-cb-tab');  // the page's root (also from Picture-in-Picture): the userscript runs here, there is a browser tab to bind
  const [closing, setClosing] = useState('');  // the tab whose ✕ was pressed once: the second press stops its session
  const closeTimer = useRef(0);
  const [restarting, setRestarting] = useState('');  // the tab whose ⟳ was pressed once: the second press restarts its Claude
  const restartTimer = useRef(0);
  const restartClick = (e, t) => {
    e.stopPropagation(); e.preventDefault();
    clearTimeout(restartTimer.current);
    if (restarting !== t.key) { setRestarting(t.key); restartTimer.current = setTimeout(() => setRestarting(''), 3000); return; }
    setRestarting('');
    store.restartTerm(t.term.id);
  };
  const canClose = (t) => !(t.kind === 'project' && t.id === 'elitra');
  const closeClick = (e, t) => {
    e.stopPropagation(); e.preventDefault();
    clearTimeout(closeTimer.current);
    if (closing !== t.key) { setClosing(t.key); closeTimer.current = setTimeout(() => setClosing(''), 3000); return; }
    setClosing('');
    store.closeTab(t).catch((err) => store.flash && store.flash('не остановилась: ' + String((err && err.message) || err)));
  };
  return (
    <div className="ec-stabs-wrap">
      <div className="ec-stabs" ref={rowRef} role="tablist" aria-label="Сессии Claude" onWheel={wheel}>
        {tabs.map((t) => {
          const unread = t.kind === 'origin' && !t.on && seen[t.id] != null && t.act > seen[t.id] + 1;
          if (edit && edit.key === t.key) {
            return (
              <div key={t.key} role="tab" aria-selected={t.on} className={'ec-stab ec-stab-edit' + (t.on ? ' on' : '') + (t.live ? ' live' : ' off')} title={t.tip}>
                <i />
                <input className="ec-stab-in" value={edit.value} maxLength={40} size={Math.max(4, edit.value.length + 1)} autoFocus spellCheck={false}
                  placeholder={t.base} aria-label={'Имя вкладки (пусто — ' + t.base + ')'}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => { const value = e.target.value; setEdit((x) => (x ? { ...x, value } : x)); }}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') { e.preventDefault(); endEdit(true, true); } else if (e.key === 'Escape') { e.preventDefault(); endEdit(false, true); }
                  }}
                  onBlur={() => endEdit(true, false)} />
              </div>
            );
          }
          const wait = !!t.term && termKey(t.term) === 'waiting';
          const mode = t.term && t.kind === 'origin' ? (termShown(t) ? '>_' : 'чат') : '';
          return (
            <button key={t.key} role="tab" aria-selected={t.on} className={'ec-stab' + (t.on ? ' on' : '') + (t.live ? ' live' : ' off') + (wait ? ' ec-stab-wait' : '')} data-tab={t.key}
              title={t.tip + (unread ? '\nесть новое' : '') + (mode ? '\nсейчас: ' + (mode === 'чат' ? 'чат' : 'терминал') + (t.on ? ' (клик — переключить)' : '') : '')
                + (t.kind === 'term' ? '' : '\nдвойной щелчок или F2 — переименовать')} onClick={() => pick(t)}
              onDoubleClick={() => { if (t.kind !== 'term') startEdit(t); }} onKeyDown={(e) => { if (e.key === 'F2' && t.kind !== 'term') { e.preventDefault(); startEdit(t); } }}>
              <i className={t.hue != null ? 'ag' : undefined} style={t.hue != null ? { '--ah': String(t.hue) } : undefined} /><span className="ec-stab-t">{t.label}</span>
              {t.term ? <TermMark t={t.term} /> : null}
              {t.on && t.term ? <span className={'ec-stab-r' + (restarting === t.key ? ' arm' : '')} role="button" aria-label="Перезапустить Claude (продолжит этот же разговор)"
                title={restarting === t.key ? 'Нажми ещё раз: Claude остановится и запустится заново с этим же разговором' : 'Перезапустить Claude (продолжит этот же разговор)'}
                onClick={(e) => restartClick(e, t)} onDoubleClick={(e) => e.stopPropagation()}>{restarting === t.key ? 'перезапуск?' : '⟳'}</span> : null}
              {mode ? <span className="ec-tmode" aria-hidden="true" onClick={(e) => { if (!t.on) return; e.stopPropagation(); store.setTermChat(t.term.id, mode === '>_'); }}>{mode}</span> : null}
              {watches(t) ? <span className="ec-stab-w" title="следит за этой вкладкой браузера" aria-label="следит за вкладкой" /> : null}
              {unread ? <span className="ec-stab-u" aria-label="есть новое" /> : null}
              {canClose(t) ? <span className={'ec-stab-x' + (closing === t.key ? ' arm' : '')} role="button" aria-label={closing === t.key ? 'Точно остановить сессию?' : 'Остановить сессию и убрать вкладку'}
                title={closing === t.key ? 'Нажми ещё раз: сессия Claude остановится, вкладка уберётся' : 'Остановить сессию и убрать вкладку'}
                onClick={(e) => closeClick(e, t)} onDoubleClick={(e) => e.stopPropagation()}>{closing === t.key ? 'стоп?' : '✕'}</span> : null}
            </button>
          );
        })}
        <button className="ec-stab-add" aria-expanded={adding} title="Открыть проект: папка + новая сессия Claude" aria-label="Открыть проект"
          onClick={() => setAdding((v) => !v)}>+</button>
      </div>
      <TermNew s={s} store={store} />
      {hasTab ? <TabBind s={s} store={store} /> : null}
      {adding ? <ProjectAdd s={s} store={store} onClose={() => setAdding(false)} /> : null}
    </div>
  );
}

// ------------------------------------------------------------------ the tab's binding
// One console for all browser tabs; each tab differs only by its binding: which Claude session is responsible for it (store:
// watcher, kept by the userscript per tab) and whether its events go out. 🔗: the sessions to bind the tab to + «Отвязать»
// (the button wears the bound session's colour, like its tab dot and its agent cursor); 🔔: this tab's «События в консоль»
// (the switch for all tabs is the ⋮ tile).
const ICO_LINK = 'M4.6 7.4l2.8-2.8 M5.2 3.6l.9-.9a2.1 2.1 0 0 1 3 3l-.9.9 M6.8 8.4l-.9.9a2.1 2.1 0 0 1-3-3l.9-.9';
const ICO_BELL = 'M3 8.5V5.5a3 3 0 0 1 6 0v3l1 1H2z M5 10.5h2';
const ICO_BELL_OFF = ICO_BELL + ' M1.5 1.5l9 9';
const originName = (o) => (o.label || o.folder || baseName(o.cwd) || o.name || o.id.slice(0, 8));
// the bound session: {hue, name, o} | null
function boundInfo(s) {
  const w = s.watcher;
  if (!w) return null;
  const o = s.origins.find((x) => x.id === w.id || (x.default && w.id === '')) || null;
  const id = o ? o.id : w.id;
  return { o, hue: o && Number.isInteger(o.hue) ? o.hue : agentHue(id), name: o ? originName(o) : (w.label || (w.id ? w.id.slice(0, 8) : 'главная')) };
}
function TabBind({ s, store }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const dn = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    const k = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    DOC.addEventListener('pointerdown', dn, true);
    DOC.addEventListener('keydown', k, true);
    store.refreshOrigins();
    return () => { DOC.removeEventListener('pointerdown', dn, true); DOC.removeEventListener('keydown', k, true); };
  }, [open, store]);
  const b = boundInfo(s);
  const w = s.watcher;
  const rows = s.origins.filter((o) => o.live || o.chat || (w && o.id === w.id));
  const isBound = (o) => !!w && (w.id === o.id || (o.default && w.id === ''));
  const ev = s.tabEv;
  const evKnown = !!ev && typeof ev.tabOn === 'boolean';
  const evOn = evKnown && ev.tabOn && ev.on && s.shared;  // green = this tab's events really go out (bell / crossed bell = its own switch)
  // the binding is about this tab both ways: its events go to that session and only that session works with the tab (the bridge
  // refuses the others, userscript 3.26+); the chat is with any session, from any tab
  const bindTip = (b ? 'События вкладки идут сессии «' + b.name + '», и работать с вкладкой может только она (другим сессиям мост откажет)'
    : s.shared ? 'Вкладка раздана, но ни к какой сессии не привязана: работать с ней может любая сессия' : 'Вкладка ни к какой сессии не привязана: её события никуда не идут')
    + '\nПисать можно любой сессии — вкладками сессий сверху' + '\nКлик: выбрать сессию' + (b || s.shared ? ' или отвязать' : '');
  const evTip = !ev ? 'События этой вкладки: …'
    : !evKnown ? 'События этой вкладки: сервер консоли старый, перезапусти его'
      : 'События этой вкладки → Claude: ' + (ev.tabOn ? 'вкл' : 'выкл') + '\nКлики, переходы, выделения, диалоги уходят сессиям строками «#tab …»'
        + (ev.on ? '' : '\nСейчас «События в консоль» выключены для всех вкладок (⋮)')
        + (s.shared ? '' : '\nВкладка не привязана: событий нет')
        + '\nКлик: ' + (ev.tabOn ? 'выключить' : 'включить');
  return (
    <div className="ec-tabbind" ref={boxRef}>
      <button className={'ec-tb' + (b ? ' bound' : '')} style={b ? { '--bh': String(b.hue) } : undefined} aria-haspopup="true" aria-expanded={open}
        title={bindTip} aria-label={b ? 'Привязка вкладки: ' + b.name : 'Привязать вкладку к сессии'} onClick={() => setOpen((v) => !v)}>
        <Ico d={ICO_LINK} />
      </button>
      <button className={'ec-tb' + (evOn ? ' ev-on' : ' ev-off')} aria-pressed={evKnown ? !!ev.tabOn : undefined} disabled={!evKnown}
        title={evTip} aria-label={'События этой вкладки: ' + (evKnown ? (ev.tabOn ? 'вкл' : 'выкл') : 'неизвестно')}
        onClick={() => { if (evKnown) store.setTabEvents(!ev.tabOn); }}>
        <Ico d={evKnown && !ev.tabOn ? ICO_BELL_OFF : ICO_BELL} />
      </button>
      {s.bindNote && !open ? <div className="ec-bindnote" role="status">{s.bindNote}</div> : null}
      {open ? (
        <div className="ec-bindpop" role="menu" aria-label="Привязать вкладку к сессии" onKeyDown={(e) => e.stopPropagation()}>
          <div className="ec-bindpop-title">Эта вкладка → сессия Claude</div>
          {rows.length ? null : <div className="ec-bindpop-title">Нет запущенных сессий Claude</div>}
          {rows.map((o) => {
            const on = isBound(o);
            return (
              <button key={o.id} role="menuitemradio" aria-checked={on} className={'ec-bindrow' + (on ? ' on' : '') + (o.live || o.chat || o.default ? '' : ' dead')}
                style={{ '--ah': String(Number.isInteger(o.hue) ? o.hue : agentHue(o.id)) }}
                title={(o.title || o.name || o.id) + (o.cwd ? '\n' + o.cwd : '') + (on ? '\nэта вкладка привязана к ней' : '\nклик: её событиями будет заниматься эта сессия, и только она сможет работать с вкладкой (получит «чекни вкладку …»)')}
                onClick={() => { setOpen(false); if (!on) store.watchTab(o.default ? '' : o.id); }}>
                <i /><span className="ec-bindrow-t">{originName(o)}</span>{on ? <span aria-hidden="true">✓</span> : null}
              </button>
            );
          })}
          {w || s.shared ? (
            <>
              <div className="ec-bindsep" />
              <button role="menuitem" className="ec-bindrow ec-unbind" title="Отвязать: события вкладки никуда не идут, Claude её больше не видит (как «Забрать»); чат не меняется"
                onClick={() => { setOpen(false); store.unbindTab(); }}>
                <span className="ec-bindrow-t">Отвязать</span>
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function ProjectAdd({ s, store, onClose }) {
  const [path, setPath] = useState('');
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [win, setWin] = useState(null);  // the project whose Claude did not start in the console: «open in a terminal window» is offered
  const cur = !s.origin ? s.projects.find((p) => p.id === s.proj) : null;
  const msgOf = (e) => clip(String((e && e.message) || e), 90);
  const pick = async () => {
    setBusy(true); setMsg('выбери папку в окне Windows…');
    try {
      const p = await store.pickFolder();
      if (p) { setPath(p); setMsg(''); } else setMsg('папка не выбрана');
    } catch (e) { setMsg('✗ ' + msgOf(e)); }
    setBusy(false);
  };
  const add = async () => {
    const pth = path.trim();
    if (!pth) return;
    setBusy(true); setMsg('… добавляю');
    try {
      const r = await store.addProject(pth, name.trim());
      if (r.ok === false) {  // registered, but Claude did not start in the console (the host of terminal sessions is unavailable)
        setMsg('✗ проект добавлен, но Claude не запустился: ' + clip(String(r.error || ''), 160));
        setWin(r.can_window ? r.project : null);
        setBusy(false);
        return;
      }
      onClose();
    } catch (e) { setMsg('✗ не добавлено: ' + msgOf(e)); setBusy(false); }
  };
  const inWindow = async () => {
    setBusy(true); setMsg('… открываю окно терминала');
    try {
      const r = await store.launchProject(win.id, true);
      if (r.ok === false) throw new Error(r.error || 'не вышло');
      onClose();
    } catch (e) { setMsg('✗ ' + msgOf(e)); setBusy(false); }
  };
  const keys = (e) => { e.stopPropagation(); if (e.key === 'Escape') onClose(); else if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); add(); } };
  return (
    <div className="ec-addpop" onKeyDown={(e) => e.stopPropagation()}>
      <input className="ec-field" value={path} placeholder="Путь к папке проекта" aria-label="Путь к папке проекта" onChange={(e) => setPath(e.target.value)} onKeyDown={keys} />
      <input className="ec-field" value={name} placeholder="Название (необязательно)" aria-label="Название проекта" onChange={(e) => setName(e.target.value)} onKeyDown={keys} />
      <div className="ec-pop-row">
        <button disabled={busy} onClick={pick}>Выбрать папку…</button>
        <button className="ec-primary" disabled={busy || !path.trim()} onClick={add}>Добавить</button>
        <button onClick={onClose}>Отмена</button>
      </div>
      {cur && cur.id !== 'elitra' ? <button className="ec-pop-del" onClick={() => store.removeProject(cur.id).then(onClose, (e) => setMsg('✗ ' + msgOf(e)))}>{'Убрать проект «' + cur.name + '»'}</button> : null}
      {msg ? <div className="ec-pop-msg" role="status">{msg}</div> : null}
      {win ? <button disabled={busy} title="Запустить Claude в отдельном окне Windows Terminal (не в консоли)" onClick={inWindow}>Открыть в окне терминала</button> : null}
    </div>
  );
}
// ------------------------------------------------------------------ window
const Ico = ({ d }) => <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={d} /></svg>;
const ICO_BACK = 'M2.5 2.5h7v7h-7z M8.5 3.5L5 7 M5 4.5V7h2.5';
const ICO_POP = 'M5 2.5H2.5v7h7V7 M7 2h3v3 M10 2L5.5 6.5';
const ICO_MAX = 'M1.5 4.5v-3h3 M7.5 1.5h3v3 M10.5 7.5v3h-3 M4.5 10.5h-3v-3';
const ICO_MIN = 'M4.5 1.5v3h-3 M10.5 4.5h-3v-3 M7.5 10.5v-3h3 M1.5 7.5h3v3';
// The console: session tabs, the conversation and the composer. Everything else (menu, site scripts, tasks, links) is in <Dots>.
export default function App({ store }) {
  DOC = store.doc || document;
  const s = useSyncExternalStore(store.subscribe, store.getState);
  const host = location.hostname;
  const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (_) { /* storage off */ } return null; };
  const rootRef = useRef(null);
  // full screen is one setting of the one console (store.prefs: every tab and site) with a userscript 3.25+, else per site
  const [full, setFullState] = useState(() => (store.prefs && typeof store.prefs.get('full') === 'boolean' ? store.prefs.get('full') : ls('elitra-full:' + host) === '1'));
  const [draw, setDraw] = useState(false);  // the pen-drawing overlay (ui/Draw.jsx)
  const [peek, setPeek] = useState(false);  // XS «Claude» button without ctx.expand: the console opens over the whole window
  const isFull = full || peek;
  const sized = !!(store.onCollapse || store.sized);  // the parent gives the console a fixed box
  const [size, setSize] = useState('M');  // XS | S | M, from the console's own box
  const [seen, setSeen] = useState(s.next);
  const [custom, setCustom] = useState(() => { const n = parseInt(ls('elitra-height:' + host), 10); return n >= 240 ? n : null; });
  const drag = useRef(null);
  const setFull = useCallback((v) => { setFullState(v); setPeek(false); if (store.prefs) store.prefs.set({ full: !!v }); else ls('elitra-full:' + host, v ? '1' : '0'); }, [host, store]);
  const fullPref = s.cprefs && typeof s.cprefs.full === 'boolean' ? s.cprefs.full : null;
  useEffect(() => { if (fullPref !== null && !store.poppedOut) setFullState(fullPref); }, [fullPref, store]);  // another tab switched it
  useEffect(() => {  // Escape leaves the full-window mode (unless a menu, the ⋮ panel or the picture viewer is open)
    if (!isFull) return undefined;
    const k = (e) => {  // (Esc typed into a terminal is Claude's)
      if (e.key === 'Escape' && !(e.target && e.target.closest && e.target.closest('.ec-term')) && !DOC.querySelector('.ecm, .ecm-light, .ec-dotsmenu:not([hidden]), .ec-stab-in')) { setFull(false); setPeek(false); }
    };
    DOC.addEventListener('keydown', k, true);
    return () => DOC.removeEventListener('keydown', k, true);
  }, [isFull, setFull]);
  useEffect(() => {  // size level from the console's own box; height counts only when the parent really gives one
    const el = rootRef.current;
    const calc = () => {
      const w = el.offsetWidth, h = el.offsetHeight;
      const hm = el.classList.contains('ec-fill') || el.classList.contains('ec-full');
      setSize(w < 140 || (hm && h < 90) ? 'XS' : (w < 300 || (hm && h < 260) ? 'S' : 'M'));
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { if (size !== 'XS') setSeen(s.next); }, [size, s.next]);
  const gripDown = (e) => {
    e.preventDefault();
    const root = rootRef.current;
    if (store.setWindowHeight) {  // floating window: the mount resizes the window, the console fills it
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { y: e.clientY, h: root.offsetHeight, max: Math.max(240, innerHeight - 40), cur: root.offsetHeight, win: true };
      return;
    }
    const body = Array.from(root.querySelectorAll('.ec-body')).find((x) => x.offsetHeight > 0);
    if (!body) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const startH = body.offsetHeight;
    drag.current = { y: e.clientY, h: startH, max: Math.max(240, innerHeight - 40 - (root.offsetHeight - startH)), cur: startH };
  };
  const gripMove = (e) => {
    const d = drag.current;
    if (!d) return;
    d.cur = Math.round(Math.min(d.max, Math.max(240, d.h + e.clientY - d.y)));
    if (d.win) store.setWindowHeight(d.cur); else setCustom(d.cur);
  };
  const gripUp = (e) => {
    const d = drag.current;
    drag.current = null;
    if (d) { try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* already released */ } if (!d.win) ls('elitra-height:' + host, String(d.cur)); }
  };
  const gripReset = () => { if (store.setWindowHeight) { store.setWindowHeight(null); return; } setCustom(null); ls('elitra-height:' + host, null); };
  const height = custom ? custom + 'px' : s.height;
  const names = useRef({});  // agent key -> last known name (a finished agent keeps its chat while it is open)
  const [text, setText] = useState(() => { try { return sessionStorage.getItem('elitra-draft') || ''; } catch (_) { return ''; } });  // survives a reload
  useEffect(() => { try { sessionStorage.setItem('elitra-draft', text); } catch (_) { /* storage off */ } }, [text]);
  const quote = useCallback((no) => setText((t) => t + (t && !/\s$/.test(t) ? ' ' : '') + '>>' + no + ' '), []);
  const consoleEntries = useMemo(() => {  // transcript items and inbox messages interleave by time (stable); pending own posts go last
    let last = 0;
    const rows = s.feed.map((e) => {
      const t = e.ts ? Date.parse(e.ts) : NaN;
      if (!isNaN(t)) last = t;
      return { e, t: last };
    });
    for (const m of s.inbox) {
      const t = Date.parse(m.ts);
      rows.push({ t: isNaN(t) ? last : t, e: {
        key: 'm' + m.id, kind: 'user', i: 0, no: 200000 + m.id, ts: m.ts, text: m.text,
        status: m.id <= s.delivered ? 'delivered' : '⏳ ждёт Claude', color: '#d29922',
      } });
    }
    rows.sort((a, b) => a.t - b.t);
    return rows.map((x) => x.e).concat(s.local);
  }, [s.feed, s.inbox, s.local, s.delivered]);
  const [chat, setChat] = useState('');  // key of the agent whose chat replaces the console (a temporary view), '' = the console
  const agents = s.tasks.filter((t) => t.kind === 'agent').map((t) => ({ ...t, akey: t.key || t.id }));
  useEffect(() => () => releasePageHost(store.doc || document), [store]);  // unmount: take the page-level host away
  useEffect(() => { setChat(''); }, [s.proj, s.origin]);  // a new project starts on its console
  agents.forEach((t) => { names.current[t.akey] = t.name || t.title; });
  const chatAgent = chat ? agents.find((t) => t.akey === chat) : null;

  const dotState = s.net ? 'err' : (s.buildError || !s.styleOk ? 'warn' : 'ok');
  const sub = s.net ? (/fetch is not a function/.test(s.net) ? 'обнови userscript моста в Tampermonkey до 2.14+' : 'нет связи с сервером')
    : [s.styleOk ? '' : 'стили не применились', s.buildError ? 'ошибка сборки: ' + clip(s.buildError.split('\n')[0], 60) : ''].filter(Boolean).join(' · ');  // only problems are shown
  const live = s.tasks.filter((x) => x.kind === 'agent' && (x.percent || 0) < 100);
  const avg = live.length ? Math.round(live.reduce((n, x) => n + (x.percent || 0), 0) / live.length) : 0;
  const unread = size === 'XS' && s.next > seen;
  const compact = size === 'S';
  const qn = (s.ui.questions || []).filter((q) => !s.answered[q.id]).length;
  const bound = boundInfo(s);  // the one visible difference between tabs: a line in the bound session's colour
  useEffect(() => { ensureTermSheet(DOC); });  // xterm's CSS + the terminal looks (ui/Term.jsx); again if a page reset its sheets
  // the active tab shows a terminal: a host session in its own tab, or an origin run by the host whose tab is not on «чат»
  const curTab = sessionTabs(s).find((t) => t.on);
  const termTab = curTab && curTab.term && (curTab.kind === 'term' || !(s.termChat || []).includes(curTab.term.id)) ? curTab : null;
  return (
    <div ref={rootRef} data-size={size}
      className={'ec ec-bare' + (isFull ? ' ec-full' : '') + (sized ? ' ec-fill' : '') + (bound ? ' ec-bound' : '')}
      style={{ visibility: s.ready ? 'visible' : 'hidden', '--h': height, ...(bound ? { '--bh': String(bound.hue) } : {}) }}>
      <div className={'ec-grip' + (store.startMove || store.setWindowHeight ? ' ec-grip-drag' : '')} title={store.startMove || store.setWindowHeight ? 'потяни, чтобы переместить консоль' : undefined}>
        {store.poppedOut
          ? (store.popBack ? <button className="ec-pop ec-back" onClick={store.popBack} title="Вернуть на страницу" aria-label="Вернуть на страницу"><Ico d={ICO_BACK} /></button> : null)
          : (store.popOut ? <button className="ec-pop" onClick={store.popOut} title="В отдельное окно" aria-label="В отдельное окно"><Ico d={ICO_POP} /></button> : null)}
        {store.poppedOut ? null : <button className="ec-fs" onClick={() => setFull(!isFull)} title={isFull ? 'Обычный размер' : 'На весь экран'} aria-label={isFull ? 'Обычный размер' : 'На весь экран'}><Ico d={isFull ? ICO_MIN : ICO_MAX} /></button>}
        {store.minimize && !store.poppedOut ? <button className="ec-pop ec-min" onClick={store.minimize} title="Свернуть в кнопку" aria-label="Свернуть консоль в кнопку">{'—'}</button> : null}
        {store.setShown ? <button className="ec-x" title="Закрыть консоль" aria-label="Закрыть консоль" onClick={() => store.setShown(false)}>✕</button> : null}
      </div>
      <SessionTabs s={s} store={store} />
      <div className="ec-main">
        {chat ? (
          <AgentPane s={s} store={store} agent={chatAgent} height={height} agentKey={chat} name={names.current[chat] || chat} onBack={() => setChat('')} />
        ) : null}
        {!chat && termTab ? (
          <TermView key={termTab.term.id} store={store} s={s} id={termTab.term.id} t={(s.terms || []).find((x) => x.id === termTab.term.id) || null}
            onChat={termTab.kind === 'origin' ? () => store.setTermChat(termTab.term.id, true) : null} />
        ) : null}
        {chat ? null : (
          <div className="ec-pane" hidden={!!termTab}>
            <Feed entries={consoleEntries} session={s.session} seq={s.sendSeq + '/' + qn + '/' + s.bump} height={height} limit={compact ? 6 : 0} store={store} onQuoteNo={quote}
              tail={<Questions s={s} store={store} />} />
            <Composer store={store} text={text} setText={setText} onSend={store.send} onDraw={() => setDraw(true)}
              placeholder={s.listening === false ? 'Claude не слушает: подождёт в очереди' : 'Написать Claude…'} />
          </div>
        )}
      </div>
      {isFull || (sized && !store.setWindowHeight) ? null : <div className="ec-vgrip" title="потяни, чтобы изменить высоту" onPointerDown={gripDown} onPointerMove={gripMove}
        onPointerUp={gripUp} onPointerCancel={gripUp} onDoubleClick={gripReset} />}
      <button className="ec-mini" title="Открыть консоль" onClick={() => { if (store.expand) store.expand(); else setPeek(true); }}>
        <span className="ec-mini-top"><span className="ec-dot" data-state={dotState} />{unread ? <i className="ec-unread" /> : null}</span>
        <span className="ec-mini-label">Claude</span>
        {live.length ? <span className="ec-bar ec-mini-bar"><i style={{ width: avg + '%' }} /></span> : null}
      </button>
      {draw ? <DrawOverlay store={store} host={pageHost()} onClose={() => setDraw(false)} /> : null}
      <Dots s={s} store={store} tasks={s.tasks} isFull={isFull} setFull={setFull} onDraw={() => setDraw(true)}
        onChat={(t) => setChat(t.key || t.id)} dotState={dotState} sub={sub} />
      <Toasts s={s} store={store} />
      <Pills s={s} store={store} onOpen={(k) => { setChat(k); if (store.setShown) store.setShown(true); }} />
      <ContextMenuHost s={s} store={store} />
    </div>
  );
}
