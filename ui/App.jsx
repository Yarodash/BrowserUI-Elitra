// The whole look of the Elitra console in ONE file: every component below, plus the CSS block `const CSS`.
// Data and logic live in ../browser/store.js (polling, actions); this file only draws what the store holds.
// To change the interface edit this file only. CSS edits apply live in open pages (no reload): server.py takes the
// text of `const CSS` (it must stay in exactly this form, no backticks or dollar-brace inside) and the store swaps
// a constructable stylesheet. Nothing here may reference CSS, so esbuild drops it from the bundle.
import { createContext, Fragment, memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { DrawOverlay } from './Draw.jsx';
import { FONT_STEPS, FontCtx, normFont, pctText } from './fontscale.js';
import { TermLight } from './Light.jsx';
import Relight from './Relight.jsx';
import { Thread, ensureThreadSheet, groupThreads } from './Threads.jsx';
import { TermNew, TermView, TermWait, ensureTermSheet, termKey, termText } from './Term.jsx';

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
/* quake mode (browser/mount.js drops the window from the top edge on the ё key): the console fills the left side, the controls are a column on the right */
.ec.ec-quake { --qside: 300px; display: grid; grid-template-columns: minmax(0, 1fr) var(--qside); grid-template-rows: auto auto minmax(0, 1fr); position: relative; background: var(--panel); }
.ec.ec-quake > .ec-main { grid-column: 1; grid-row: 1 / -1; min-height: 0; position: static; background: var(--bg); border-right: 1px solid var(--line2); }
.ec.ec-quake > .ec-grip { grid-column: 2; grid-row: 1; }
.ec.ec-quake > .ec-stabs-wrap { grid-column: 2; grid-row: 2; align-items: stretch; border-bottom: 1px solid var(--line); }
.ec.ec-quake > .ec-stabs-wrap > .ec-stabs { flex-wrap: wrap; overflow: visible; padding: 6px; gap: 4px; }
.ec.ec-quake > .ec-vgrip, .ec.ec-quake > .ec-mini { display: none; }
.ec.ec-quake .ec-pane:not([hidden]), .ec.ec-quake .ec-term { flex: 1; min-height: 0; }
.ec.ec-quake .ec-term { position: static; }
.ec.ec-quake .ec-term-box { flex: 1; min-height: 0; }
.ec.ec-quake .ec-tbar { position: absolute; right: 0; bottom: 0; width: var(--qside); box-sizing: border-box; flex-wrap: wrap; gap: 6px; padding: 8px; border-bottom: 0; border-top: 1px solid var(--line); }
.ec.ec-quake .ec-tbar .ec-tsp { flex-basis: 100%; height: 0; }
/* the terminal's error line (Term.jsx .ec-terr): under the terminal only (left column), a thin strip */
#elitra-root .ec.ec-quake .ec-terr { left: 8px !important; right: calc(var(--qside) + 8px) !important; bottom: 4px !important; padding: 1px 8px !important; border-radius: 4px !important;
  font-size: 11px !important; line-height: 16px !important; background: #8b2a26b3 !important; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* the terminal's error line (Term.jsx .ec-terr): under the terminal only (left column), a thin strip */
#elitra-root .ec.ec-quake .ec-terr { left: 8px !important; right: calc(var(--qside) + 8px) !important; bottom: 4px !important; padding: 1px 8px !important; border-radius: 4px !important;
  font-size: 11px !important; line-height: 16px !important; background: #8b2a26b3 !important; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* the quake skin: its own calm look over ANY theme (dark smoked glass, soft grey text, one muted amber accent, no gradients / bevels) */
#elitra-root .ec.ec-quake {
  --bg: #0d0f13 !important; --panel: #111419 !important; --panel2: #171b21 !important; --line: #ffffff12 !important; --line2: #ffffff22 !important;
  --fg: #c3c8cf !important; --fg-strong: #e4e7eb !important; --muted: #7a828c !important; --accent: #c99a5b !important; --accent-bg: #c99a5b1f !important;
  --name: #d6b07a !important; --ok: #8fbf8f !important; --warn: #d0a060 !important; --err: #d77b6d !important;
  --ui: "Segoe UI", system-ui, sans-serif !important; color: var(--fg) !important; color-scheme: dark;
  background: #101318f0 !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; font: 13px/1.4 var(--ui) !important;
}
#elitra-root .elitra-win.elitra-quake { background: #0d0f13eb !important; backdrop-filter: blur(12px) saturate(.9); border: 0 !important; border-bottom: 1px solid #c99a5b55 !important;
  box-shadow: 0 12px 36px #000a !important; }
#elitra-root .elitra-win.elitra-quake > #elitra-console { background: transparent !important; }
#elitra-root .ec.ec-quake > .ec-main { background: #0d0f13d0 !important; border-right: 1px solid #ffffff10 !important; }
#elitra-root .ec.ec-quake > .ec-grip { height: 34px !important; padding: 0 6px !important; gap: 4px !important; align-items: center !important; background: transparent !important;
  border: 0 !important; border-bottom: 1px solid #ffffff10 !important; box-shadow: none !important; color: var(--muted) !important; }
#elitra-root .ec.ec-quake > .ec-grip::before, #elitra-root .ec.ec-quake > .ec-grip::after { content: none !important; display: none !important; }
#elitra-root .ec.ec-quake > .ec-grip button { width: 24px !important; height: 24px !important; padding: 0 !important; display: flex !important; align-items: center; justify-content: center;
  background: transparent !important; border: 1px solid transparent !important; border-radius: 6px !important; box-shadow: none !important; color: var(--muted) !important; filter: none !important; }
#elitra-root .ec.ec-quake > .ec-grip button:hover:not(:disabled) { background: #ffffff0d !important; color: var(--fg-strong) !important; }
#elitra-root .ec.ec-quake > .ec-grip button.ec-x:hover:not(:disabled) { background: #d77b6d26 !important; color: #f0b0a6 !important; }
#elitra-root .ec.ec-quake > .ec-grip svg { width: 13px !important; height: 13px !important; }
#elitra-root .ec.ec-quake > .ec-stabs-wrap { background: transparent !important; border: 0 !important; border-bottom: 1px solid #ffffff10 !important; box-shadow: none !important; }
#elitra-root .ec.ec-quake .ec-stab { background: #ffffff06 !important; color: var(--muted) !important; border: 1px solid #ffffff10 !important; border-radius: 6px !important;
  box-shadow: none !important; font-weight: 500 !important; text-shadow: none !important; }
#elitra-root .ec.ec-quake .ec-stab:hover { background: #ffffff0d !important; color: var(--fg) !important; }
#elitra-root .ec.ec-quake .ec-stab.on, #elitra-root .ec.ec-quake .ec-stab.on:hover { background: var(--accent-bg) !important; color: var(--fg-strong) !important; border-color: #c99a5b66 !important; }
#elitra-root .ec.ec-quake button { background: #ffffff08 !important; color: var(--fg) !important; border: 1px solid #ffffff14 !important; border-radius: 6px !important; box-shadow: none !important;
  text-shadow: none !important; font-family: var(--ui) !important; }
#elitra-root .ec.ec-quake button:hover:not(:disabled) { background: #ffffff12 !important; color: var(--fg-strong) !important; border-color: #ffffff24 !important; }
#elitra-root .ec.ec-quake button.ec-primary { background: #c99a5b2e !important; color: #f1dcbd !important; border-color: #c99a5b80 !important; }
#elitra-root .ec.ec-quake .ec-tbar { background: transparent !important; border-top: 1px solid #ffffff10 !important; color: var(--muted) !important; }
#elitra-root .ec.ec-quake .ec-tbar[data-ts="waiting"] { background: #c99a5b14 !important; }
#elitra-root .ec.ec-quake .ec-term, #elitra-root .ec.ec-quake .ec-term-box, #elitra-root .ec.ec-quake .ec-pane, #elitra-root .ec.ec-quake .ec-body,
#elitra-root .ec.ec-quake .ec-feedbox, #elitra-root .ec.ec-quake .ec-form { background: transparent !important; }
#elitra-root .ec.ec-quake .xterm .xterm-scrollable-element, #elitra-root .ec.ec-quake .xterm .xterm-viewport, #elitra-root .ec.ec-quake .xterm .xterm-screen { background: transparent !important; }
#elitra-root .ec.ec-quake .ec-post { background: #ffffff06 !important; border: 1px solid #ffffff10 !important; box-shadow: none !important; }
#elitra-root .ec.ec-quake .ec-post.ec-mine { background: #c99a5b12 !important; border-color: #c99a5b33 !important; }
#elitra-root .ec.ec-quake .ec-input, #elitra-root .ec.ec-quake .ec-field { background: #0a0c10 !important; color: var(--fg-strong) !important; border: 1px solid #ffffff1a !important; box-shadow: none !important; }
#elitra-root .ec.ec-quake .ec-input:focus, #elitra-root .ec.ec-quake .ec-field:focus { border-color: #c99a5b88 !important; }
#elitra-root .ec.ec-quake ::-webkit-scrollbar { width: 8px; height: 8px; background: transparent; }
#elitra-root .ec.ec-quake ::-webkit-scrollbar-thumb { background: #ffffff1c; border: 0; border-radius: 4px; }
#elitra-root .ec.ec-quake ::-webkit-scrollbar-button { display: none; }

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
/* a subagent's output: indented, a coloured edge (its own hue), collapsible */
.ec-sub { margin: 0 0 8px 26px; padding: 4px 0 4px 10px; border-left: 3px solid var(--sc, var(--line2)); font-size: 12.5px; }
.ec .ec-subh { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; cursor: pointer; user-select: none; color: var(--muted); }
.ec-subh .ec-subn { color: var(--name); font-weight: 650; }
.ec-subh .ec-subm { font-size: 11px; border: 1px solid var(--line); border-radius: 8px; padding: 0 6px; }
.ec-subh .ec-subp { flex: 1 1 140px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; opacity: .85; }
.ec-subh .ec-subrun { color: var(--ok); }
.ec-sub .ec-pb { margin: 4px 0; color: var(--fg); }
.ec-sub .ec-subt { margin: 3px 0; font: 11.5px/1.45 var(--mono); color: var(--muted); }
.ec-sub .ec-subt div, .ec-tools .ec-subt div { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ec .ec-subt .ec-more { cursor: pointer; color: var(--accent); }
/* the session's own tool calls: a quiet grey run between its posts */
.ec-tools { margin: 0 0 8px 12px; padding: 0 0 0 8px; border-left: 2px solid var(--line); opacity: .8; }
.ec-tools .ec-subt { margin: 0; font: 11.5px/1.45 var(--mono); color: var(--muted); }
.ec-auto { position: absolute; right: 26px; bottom: 6px; z-index: 2; display: flex; align-items: center; justify-content: center; width: 22px; height: 22px; box-sizing: border-box;
  border-radius: 5px; border: 1px solid var(--line); background: var(--panel); color: var(--muted); cursor: pointer; opacity: .8; }   /* над «отправить», места по вертикали не занимает */
.ec-auto:hover { opacity: 1; }
.ec-auto input { position: absolute; opacity: 0; width: 0; height: 0; margin: 0; pointer-events: none; }   /* a real checkbox (keyboard, a11y), drawn as the icon */
.ec-auto:has(input:checked) { color: #fff; background: #4c7bd9; border-color: #4c7bd9; opacity: 1; }
.ec-auto:has(input:focus-visible) { outline: 2px solid #4c7bd9; outline-offset: 1px; }
.ec-auto svg { width: 14px; height: 14px; display: block; }
.ec-down { position: absolute; right: 22px; bottom: 30px; border-radius: 999px; box-shadow: 0 4px 14px rgba(0,0,0,.5); }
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
.ec .ec-input { font-size: calc(13.5px * var(--fz, 1)); }
.ec-zoom { min-width: 0; }
.ec .ec-fontrow { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 1px 2px; }
.ec .ec-fontrow button.ec-fsz { flex: none; min-width: 44px; height: 26px; min-height: 0; padding: 0 8px; margin: 0; border-radius: 7px; font-size: 11.5px; }
.ec .ec-fontrow button.ec-fsz.on { box-shadow: 0 0 0 2px var(--panel, #161b22), 0 0 0 4px var(--accent); }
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
.ecm-title { flex: 1; min-width: 0; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 7px 10px; font-weight: 600; cursor: grab; user-select: none; }
.ecm-title:active { cursor: grabbing; }
.ecm.ecm-drawing { width: 440px; cursor: grab; }
.ecm.ecm-wait { visibility: hidden; pointer-events: none; }
.ecm.ecm-away { animation: ecm-close .22s cubic-bezier(.5,0,.9,.4) both; pointer-events: none; }  /* back: ecm-in plays the open again */
.ecm.ecm-drawing:active { cursor: grabbing; }
.ecm.ecm-drawing :is(button, select, input, textarea, label) { cursor: pointer; }
.ecm.ecm-drawing textarea { cursor: text; }
.ecm-draw:empty { display: none; }
.ecm-top > button.ecm-item { flex: 1; min-width: 0; }
.ecm button.ecm-close { flex: none; width: 30px; padding: 0; background: transparent; border-color: transparent; color: var(--muted); font-size: 14px; line-height: 1; }
.ecm button.ecm-clear { flex: none; padding: 0 10px; background: transparent; border-color: var(--line2); color: var(--muted); font-size: 12px; }
.ecm button.ecm-clear:hover { color: var(--name); border-color: var(--muted); }
.ecm button.ecm-close:hover { background: #e5484d; border-color: #e5484d; color: #fff; }
.ecm-hint { color: var(--muted); font-size: 11px; font-weight: 400; }
.ec .ec-stab .ec-stab-x { position: absolute; top: 2px; right: 3px; padding: 0 4px; border-radius: 4px; font-size: 11px; line-height: 16px; color: var(--muted); opacity: .55; cursor: pointer; }
.ec .ec-stab .ec-stab-x:hover { opacity: 1; background: #e5484d; color: #fff; }
.ec .ec-stab .ec-stab-r { display: inline-flex; align-items: center; justify-content: center; min-width: 26px; height: 22px; padding: 0 4px; border-radius: 5px; font-size: 11px; line-height: 16px; color: var(--muted); opacity: .75; cursor: pointer; }
.ec .ec-stab .ec-stab-r svg { width: 15px; height: 15px; flex: none; }
.ec .ec-stab .ec-stab-r:hover { opacity: 1; background: var(--accent, #3b82f6); color: #fff; }
.ec .ec-stab .ec-stab-r.arm { opacity: 1; background: var(--accent, #3b82f6); color: #fff; font-weight: 600; }
.ec .ec-stab .ec-stab-s { display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 22px; border-radius: 5px; color: var(--muted); opacity: .75; cursor: pointer; }
.ec .ec-stab .ec-stab-s svg { width: 15px; height: 15px; flex: none; }
.ec .ec-stab .ec-stab-s:hover { opacity: 1; background: var(--accent, #3b82f6); color: #fff; }
.ec .ec-stab .ec-stab-s.stop:hover { background: #e5484d; }
.ec .ec-stab .ec-stab-x.arm { opacity: 1; background: #e5484d; color: #fff; font-weight: 600; }
.ecm-chat { display: flex; align-items: center; gap: 8px; padding: 0 6px; font-size: 12px; color: var(--muted); }
.ecm-chat select { flex: 1; min-width: 0; background: var(--panel); color: var(--name); border: 1px solid var(--line2); border-radius: 6px; padding: 4px 6px; font: inherit; }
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
.ecr { position: fixed; z-index: 2147483600; width: 0; height: 0; }
.ecr svg.ecr-ring { position: absolute; overflow: visible; pointer-events: none; }
.ecr .ecr-seg, .ecr .ecr-mid { pointer-events: auto; }
@property --vx { syntax: '<length>'; inherits: false; initial-value: 50vw; }
@property --vy { syntax: '<length>'; inherits: false; initial-value: 50vh; }
.ecv { position: fixed; inset: 0; z-index: 2147483598; pointer-events: none;
  background: radial-gradient(circle at var(--vx) var(--vy), rgba(6,3,10,0) 0, rgba(6,3,10,0) 140px, rgba(6,3,10,.22) 480px, rgba(6,3,10,.36) 900px, rgba(6,3,10,.42) 100%);
  animation: ecv-in .32s ease-out both; transition: --vx .34s cubic-bezier(.22,.9,.24,1), --vy .34s cubic-bezier(.22,.9,.24,1); }
.ecv.ecv-out { animation: ecv-out .19s ease-in both; }
.ecv.ecv-block { pointer-events: auto; cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='26' height='26' viewBox='0 0 24 24'%3E%3Cpath d='M7.5 11V8a4.5 4.5 0 0 1 9 0v3' fill='none' stroke='%23000' stroke-width='4.4' stroke-linecap='round'/%3E%3Cpath d='M7.5 11V8a4.5 4.5 0 0 1 9 0v3' fill='none' stroke='%23e9edf5' stroke-width='2.2' stroke-linecap='round'/%3E%3Crect x='4.5' y='10.5' width='15' height='11' rx='2.4' fill='%23f5c542' stroke='%23000' stroke-width='1.3'/%3E%3Crect x='5.6' y='11.4' width='12.8' height='3.6' rx='1.6' fill='%23fff' opacity='.45'/%3E%3Ccircle cx='12' cy='15.6' r='1.7' fill='%23412b00'/%3E%3Cpath d='M12 16.6v2.2' stroke='%23412b00' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E") 13 13, not-allowed; }
.ecv.ecv-block.ecv-press { animation: ecv-out .36s ease-in both, ecv-lock .7s linear both; }
@keyframes ecv-lock { 0% { cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='34' height='34' viewBox='0 0 24 24'%3E%3Cpath d='M7.5 11V8a4.5 4.5 0 0 1 9 0v3' fill='none' stroke='%23000' stroke-width='4.4' stroke-linecap='round'/%3E%3Cpath d='M7.5 11V8a4.5 4.5 0 0 1 9 0v3' fill='none' stroke='%23e9edf5' stroke-width='2.2' stroke-linecap='round'/%3E%3Crect x='4.5' y='10.5' width='15' height='11' rx='2.4' fill='%23f5c542' stroke='%23000' stroke-width='1.3'/%3E%3Crect x='5.6' y='11.4' width='12.8' height='3.6' rx='1.6' fill='%23fff' opacity='.45'/%3E%3Ccircle cx='12' cy='15.6' r='1.7' fill='%23412b00'/%3E%3Cpath d='M12 16.6v2.2' stroke='%23412b00' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E") 17 17, not-allowed; } 20% { cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 24 24'%3E%3Cpath d='M7.5 11V8a4.5 4.5 0 0 1 9 0v3' fill='none' stroke='%23000' stroke-width='4.4' stroke-linecap='round'/%3E%3Cpath d='M7.5 11V8a4.5 4.5 0 0 1 9 0v3' fill='none' stroke='%23e9edf5' stroke-width='2.2' stroke-linecap='round'/%3E%3Crect x='4.5' y='10.5' width='15' height='11' rx='2.4' fill='%23f5c542' stroke='%23000' stroke-width='1.3'/%3E%3Crect x='5.6' y='11.4' width='12.8' height='3.6' rx='1.6' fill='%23fff' opacity='.45'/%3E%3Ccircle cx='12' cy='15.6' r='1.7' fill='%23412b00'/%3E%3Cpath d='M12 16.6v2.2' stroke='%23412b00' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E") 16 16, not-allowed; } 40% { cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='30' height='30' viewBox='0 0 24 24'%3E%3Cpath d='M7.5 11V8a4.5 4.5 0 0 1 9 0v3' fill='none' stroke='%23000' stroke-width='4.4' stroke-linecap='round'/%3E%3Cpath d='M7.5 11V8a4.5 4.5 0 0 1 9 0v3' fill='none' stroke='%23e9edf5' stroke-width='2.2' stroke-linecap='round'/%3E%3Crect x='4.5' y='10.5' width='15' height='11' rx='2.4' fill='%23f5c542' stroke='%23000' stroke-width='1.3'/%3E%3Crect x='5.6' y='11.4' width='12.8' height='3.6' rx='1.6' fill='%23fff' opacity='.45'/%3E%3Ccircle cx='12' cy='15.6' r='1.7' fill='%23412b00'/%3E%3Cpath d='M12 16.6v2.2' stroke='%23412b00' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E") 15 15, not-allowed; } 60% { cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='29' height='29' viewBox='0 0 24 24'%3E%3Cpath d='M7.5 11V8a4.5 4.5 0 0 1 9 0v3' fill='none' stroke='%23000' stroke-width='4.4' stroke-linecap='round'/%3E%3Cpath d='M7.5 11V8a4.5 4.5 0 0 1 9 0v3' fill='none' stroke='%23e9edf5' stroke-width='2.2' stroke-linecap='round'/%3E%3Crect x='4.5' y='10.5' width='15' height='11' rx='2.4' fill='%23f5c542' stroke='%23000' stroke-width='1.3'/%3E%3Crect x='5.6' y='11.4' width='12.8' height='3.6' rx='1.6' fill='%23fff' opacity='.45'/%3E%3Ccircle cx='12' cy='15.6' r='1.7' fill='%23412b00'/%3E%3Cpath d='M12 16.6v2.2' stroke='%23412b00' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E") 14 14, not-allowed; } 80% { cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='27' height='27' viewBox='0 0 24 24'%3E%3Cpath d='M7.5 11V8a4.5 4.5 0 0 1 9 0v3' fill='none' stroke='%23000' stroke-width='4.4' stroke-linecap='round'/%3E%3Cpath d='M7.5 11V8a4.5 4.5 0 0 1 9 0v3' fill='none' stroke='%23e9edf5' stroke-width='2.2' stroke-linecap='round'/%3E%3Crect x='4.5' y='10.5' width='15' height='11' rx='2.4' fill='%23f5c542' stroke='%23000' stroke-width='1.3'/%3E%3Crect x='5.6' y='11.4' width='12.8' height='3.6' rx='1.6' fill='%23fff' opacity='.45'/%3E%3Ccircle cx='12' cy='15.6' r='1.7' fill='%23412b00'/%3E%3Cpath d='M12 16.6v2.2' stroke='%23412b00' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E") 13 13, not-allowed; } 100% { cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='26' height='26' viewBox='0 0 24 24'%3E%3Cpath d='M7.5 11V8a4.5 4.5 0 0 1 9 0v3' fill='none' stroke='%23000' stroke-width='4.4' stroke-linecap='round'/%3E%3Cpath d='M7.5 11V8a4.5 4.5 0 0 1 9 0v3' fill='none' stroke='%23e9edf5' stroke-width='2.2' stroke-linecap='round'/%3E%3Crect x='4.5' y='10.5' width='15' height='11' rx='2.4' fill='%23f5c542' stroke='%23000' stroke-width='1.3'/%3E%3Crect x='5.6' y='11.4' width='12.8' height='3.6' rx='1.6' fill='%23fff' opacity='.45'/%3E%3Ccircle cx='12' cy='15.6' r='1.7' fill='%23412b00'/%3E%3Cpath d='M12 16.6v2.2' stroke='%23412b00' stroke-width='1.6' stroke-linecap='round'/%3E%3C/svg%3E") 13 13, not-allowed; } }
@keyframes ecv-in { from { opacity: 0; } }
.ecz > div { position: fixed; z-index: 2147483599; box-sizing: border-box; border-radius: 3px; }
.ecz .ecz-up { outline: 1.5px dashed rgba(120,170,255,.9); outline-offset: 2px; background: rgba(110,160,255,.05); cursor: zoom-out; transition: background .15s; }
.ecz .ecz-up:hover { background: rgba(110,160,255,.12); }
.ecz .ecz-on { outline: 2px solid #3d8bff; box-shadow: 0 0 0 4px rgba(61,139,255,.22), 0 0 26px 6px rgba(61,139,255,.45); background: rgba(61,139,255,.07); animation: ecz-glow 1.8s ease-in-out infinite; }
.ecz .ecz-kid { outline: 1px dashed rgba(150,150,150,.95); outline-offset: -1px; cursor: zoom-in; animation: ecv-in .25s ease-out backwards; transition: background .12s, outline-color .12s; }
.ecz .ecz-kid:hover { background: rgba(61,139,255,.14); outline: 1.5px solid #3d8bff; }
.ecz .ecz-tag { position: absolute; left: -1px; top: -19px; padding: 1px 7px; border-radius: 5px 5px 0 0; font: 600 11px/16px ui-monospace, Consolas, monospace; white-space: nowrap; pointer-events: none; }
.ecz .ecz-on .ecz-tag { background: #3d8bff; color: #fff; }
.ecz .ecz-up .ecz-tag { background: rgba(40,60,100,.9); color: #cfe0ff; }
@keyframes ecz-glow { 50% { box-shadow: 0 0 0 4px rgba(61,139,255,.3), 0 0 34px 9px rgba(61,139,255,.6); } }
@media (prefers-reduced-motion: reduce) { .ecz .ecz-on, .ecz .ecz-kid { animation: none; } }
@keyframes ecv-out { to { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .ecv { animation-duration: .01s; transition: none; } }
.ecr .ecr-seg { cursor: pointer; outline: none; animation: ecr-in .18s cubic-bezier(.2,.9,.3,1.3) backwards; animation-delay: calc(var(--i, 0) * 30ms); transform-box: view-box; transform-origin: 0 0; }
.ecr.ecr-leave { pointer-events: none; }
.ecr.ecr-leave .ecr-seg, .ecr.ecr-leave .ecr-mid { pointer-events: none; animation: ecr-out .2s cubic-bezier(.5,0,.9,.4) both; animation-delay: calc((3 - var(--i, 1.5)) * 25ms); }
.ecr.ecr-leave .ecr-mid { transform-box: view-box; transform-origin: 0 0; animation-delay: 70ms; }
.ecr.ecr-leave .ecr-seg.ecr-popped { animation: none; }
.ecr .ecr-popped .ecr-orb-in { animation: ecr-pop .3s cubic-bezier(.2,.7,.3,1) forwards; }
.ecr .ecr-popped .ecr-txt { animation: ecr-out .15s ease-in both; }
.ecr .ecr-ring2 { fill: none; stroke-width: 4; animation: ecr-ring .34s cubic-bezier(.1,.7,.3,1) forwards; }
.ecr .ecr-spark { animation: ecr-spark .36s cubic-bezier(.1,.7,.3,1) forwards; }
@keyframes ecr-out { to { opacity: 0; transform: scale(.35); } }
@keyframes ecr-pop { 0% { transform: scale(1.12); filter: brightness(1.25); } 40% { transform: scale(1.42); opacity: .95; filter: brightness(1.7); } 100% { transform: scale(1.85); opacity: 0; filter: brightness(2) blur(3px); } }
@keyframes ecr-ring { from { r: 28px; opacity: .95; stroke-width: 5px; } to { r: 62px; opacity: 0; stroke-width: .5px; } }
@keyframes ecr-spark { from { transform: translate(0, 0) scale(1); opacity: 1; } to { transform: translate(var(--dx), var(--dy)) scale(.2); opacity: 0; } }
.ecr .ecr-orb-in { transition: transform .14s cubic-bezier(.2,.9,.3,1.4), filter .14s; filter: drop-shadow(0 3px 5px rgba(0,0,0,.4)); }
.ecr .ecr-face { stroke-width: 1; }
.ecr .ecr-glyph { filter: drop-shadow(0 1px 1.2px rgba(0,0,0,.55)); }
.ecr .ecr-seg:focus-visible .ecr-orb-in {  /* keyboard only: no hover effects (asked) */ transform: scale(1.1); filter: drop-shadow(0 0 7px rgba(255,255,255,.9)) drop-shadow(0 3px 6px rgba(0,0,0,.4)) brightness(1.08); }
.ecr .ecr-seg:active .ecr-orb-in { transform: scale(.96); filter: brightness(.9) drop-shadow(0 1px 2px rgba(0,0,0,.5)); }
.ecr .ecr-txt { pointer-events: none; font: 600 12px 'Segoe UI', system-ui, sans-serif; fill: #fff; paint-order: stroke; stroke: rgba(20,12,24,.78); stroke-width: 3.5px; stroke-linejoin: round; }
.ecr .ecr-mid { cursor: pointer; }
.ecr .ecr-mid circle { fill: rgba(30,22,36,.82); stroke: rgba(255,255,255,.5); stroke-width: 1; transition: fill .12s; }
.ecr .ecr-mid path { stroke: #fff; stroke-width: 1.6; stroke-linecap: round; pointer-events: none; }
@keyframes ecr-in { from { opacity: 0; transform: scale(.4); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .ecr .ecr-seg, .ecr.ecr-leave .ecr-seg, .ecr .ecr-popped .ecr-orb-in, .ecr .ecr-ring2, .ecr .ecr-spark { animation-duration: .01s; } .ecr .ecr-orb-in { transition: none; } }
.ecm.ecm-in { transform-origin: var(--eo-x, 50%) var(--eo-y, 50%); animation: ecm-open .3s cubic-bezier(.16,1,.3,1) both; }
.ecm.ecm-glide { transition: left .45s cubic-bezier(.22,1,.36,1), top .45s cubic-bezier(.22,1,.36,1); }
.ecm.ecm-leave { animation: ecm-close .19s cubic-bezier(.5,0,.9,.4) both; pointer-events: none; }
@keyframes ecm-open { from { opacity: 0; transform: scale(.42); filter: blur(3px); } 60% { opacity: 1; filter: none; } to { opacity: 1; transform: none; filter: none; } }
@keyframes ecm-close { from { opacity: 1; transform: none; } to { opacity: 0; transform: scale(.42); filter: blur(2px); } }
@media (prefers-reduced-motion: reduce) { .ecm.ecm-in, .ecm.ecm-leave { animation-duration: .01s; } .ecm.ecm-glide { transition: none; } }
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
.ec button.ec-pin.on { color: var(--accent, #4c7bd9); opacity: 1; }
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
.ec .ec-cluster .ec-bl svg { width: 16px; height: 16px; }
.ec .ec-cluster .ec-cbtn > button.ec-bl.bound { color: hsl(var(--bh) 92% 70%); border-color: hsl(var(--bh) 70% 55% / .6); background: hsl(var(--bh) 70% 50% / .2); }
.ec .ec-cluster .ec-cbtn > button.ec-bl.bound::after { content: ""; position: absolute; right: 4px; top: 4px; width: 6px; height: 6px; border-radius: 50%; background: hsl(var(--bh) 92% 60%); box-shadow: 0 0 4px hsl(var(--bh) 92% 58% / .8); }
.ec .ec-cluster .ec-cbtn.is-bound > button, .ec .ec-cluster .ec-cbtn.is-open > button { opacity: 1 !important; pointer-events: auto !important; }
.ec .ec-cluster .ec-cbtn .ec-bindpop { top: auto; bottom: calc(100% + 8px); pointer-events: auto; }
.ec .ec-cluster .ec-cbtn .ec-bindnote { top: auto; bottom: calc(100% + 8px); }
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
/* «Тема»: one row in the ⋮ menu; hovering it opens a flyout (a portal, fixed left of the menu) with a screenshot card per look */
.ec .ec-themes .ec-themerow { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 34px; padding: 5px 10px; text-align: left; justify-content: flex-start;
  background: #ffffff0d; border: 1px solid #ffffff2e; border-radius: 9px; color: var(--fg-strong); font: 500 12.5px/1.2 var(--ui); cursor: pointer; }
.ec .ec-themes .ec-themerow:hover:not(:disabled), .ec .ec-themes .ec-themerow[aria-expanded="true"] { background: #7aa2f726; border-color: #7aa2f7aa; color: #fff; }
.ec .ec-themes .ec-themerow:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.ec .ec-themerow-i { flex: none; width: 22px; height: 16px; border-radius: 4px; box-shadow: 0 0 0 1px #ffffff55; }
.ec .ec-themerow-t { flex: none; }
.ec .ec-themerow b { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; color: var(--accent); }
.ec .ec-themerow-a { flex: none; color: var(--muted); font-size: 12px; }
.ec .ec-themefly { position: fixed; z-index: 2147483570; width: 372px; max-width: calc(100vw - 16px); overflow: auto; overscroll-behavior: contain; padding: 8px 10px 10px;
  display: flex; flex-direction: column; gap: 8px; background: var(--panel); border: 1px solid var(--line2); border-radius: 10px; box-shadow: 0 14px 40px rgba(0,0,0,.55); color: var(--fg);
  scrollbar-width: thin; scrollbar-color: #ffffff30 transparent; animation: ec-fly-in .14s ease-out both; }
@keyframes ec-fly-in { from { opacity: 0; transform: translateX(8px); } to { opacity: 1; transform: none; } }
.ec .ec-tfgroup-t { margin: 0 0 4px; font: 600 10.5px/1.2 var(--ui); letter-spacing: .04em; text-transform: uppercase; color: var(--muted); }
.ec .ec-tfgrid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.ec .ec-tfgrid button.ec-tpv { display: flex; flex-direction: column; align-items: stretch; gap: 4px; min-width: 0; padding: 4px 4px 5px; text-align: left; white-space: normal;
  background: #ffffff0a; border: 1px solid #ffffff1f; border-radius: 8px; color: var(--fg); font: 500 11.5px/1.2 var(--ui); cursor: pointer;
  transition: background-color .12s, border-color .12s, transform .12s, box-shadow .12s; }
.ec .ec-tfgrid button.ec-tpv:hover:not(:disabled) { background: #7aa2f71f; border-color: #7aa2f7aa; transform: translateY(-1px); box-shadow: 0 4px 12px rgba(0,0,0,.45); }
.ec .ec-tfgrid button.ec-tpv:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.ec .ec-tfgrid button.ec-tpv.on { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); background: var(--accent-bg); }
.ec .ec-tfgrid button.ec-tpv:disabled { opacity: .6; cursor: default; }
.ec .ec-tpv-img { display: block; width: 100%; aspect-ratio: 4 / 3; overflow: hidden; border-radius: 5px; background: #0007; }
.ec .ec-tpv-img img { display: block; width: 100%; height: 100%; object-fit: cover; }
.ec .ec-tpv-n { display: block; padding: 0 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (prefers-reduced-motion: reduce) { .ec .ec-themefly { animation: none; } .ec .ec-tfgrid button.ec-tpv, .ec .ec-tfgrid button.ec-tpv:hover:not(:disabled) { transform: none; transition: none; } }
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
/* «Вкладки N»: the Chrome tabs shared with Claude; first those bound to the session this console shows, then the rest */
.ec-shtabs { flex: none; position: relative; align-self: center; margin: 2px 2px 2px 4px; }
.ec .ec-shbtn { position: relative; height: 22px; padding: 0 8px; display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; line-height: 16px; white-space: nowrap;
  border: 1px solid var(--line2); border-radius: 6px; background: transparent; color: var(--muted); }
.ec .ec-shbtn:hover, .ec .ec-shbtn[aria-expanded="true"] { background: #ffffff14; color: var(--fg-strong); }
.ec .ec-shbtn.mine { color: var(--fg-strong); border-color: var(--accent); }
.ec-shpop { position: absolute; right: 0; top: calc(100% + 4px); z-index: 7; width: 340px; max-width: 86vw; max-height: 320px; overflow: auto; display: flex; flex-direction: column; gap: 1px; padding: 5px;
  background: var(--panel2); border: 1px solid var(--line2); border-radius: 8px; box-shadow: 0 8px 24px rgba(0,0,0,.5); }
.ec-shpop-h { padding: 4px 6px 2px; font-size: 11px; color: var(--muted); }
.ec-shrow { display: flex; align-items: flex-start; gap: 7px; padding: 5px 8px; border-radius: 6px; font-size: 12px; line-height: 16px; color: var(--fg); }
.ec-shrow:hover { background: #ffffff0f; }
.ec-shrow > i { flex: none; margin-top: 4px; width: 8px; height: 8px; border-radius: 50%; background: #6b7480; }
.ec-shrow.bound > i { background: hsl(var(--ah) 92% 58%); }
.ec-shrow-b { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
.ec-shrow-l { display: flex; align-items: baseline; gap: 6px; min-width: 0; }
.ec-shrow-h { flex: none; max-width: 55%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; color: var(--fg-strong); }
.ec-shrow-t { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--muted); }
.ec-shrow-m { display: flex; align-items: baseline; gap: 6px; min-width: 0; font-size: 11px; color: var(--muted); }
.ec-shrow-id { flex: none; font-size: 10px; opacity: .75; font-family: ui-monospace, Consolas, monospace; }
.ec-shrow-s { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ec-shrow.bound .ec-shrow-s { color: hsl(var(--ah) 85% 72%); }
.ec-shrow-here { flex: none; font-size: 10px; padding: 0 5px; border: 1px solid var(--line2); border-radius: 8px; color: var(--muted); }
.ec-bindnote { position: absolute; right: 0; top: calc(100% + 4px); z-index: 6; width: max-content; max-width: 260px; padding: 5px 9px; font-size: 11.5px; line-height: 15px;
  color: var(--fg-strong); background: var(--panel2); border: 1px solid var(--line2); border-radius: 7px; box-shadow: 0 6px 18px rgba(0,0,0,.45); pointer-events: none; }
/* a bound tab: a thin line in its session's colour along the console's top edge (the visible difference between tabs) */
.ec.ec-bound > .ec-grip { box-shadow: inset 0 2px 0 hsl(var(--bh) 85% 58%); }
.ec .ec-stab .ec-stab-w { flex: none; width: 9px; height: 9px; border-radius: 50%; background: #3b82f6; box-shadow: 0 0 0 1.5px #ffffffb0, 0 0 6px #3b82f6aa; }
.ec-stabs { display: flex; align-items: stretch; user-select: none; -webkit-user-select: none; gap: 2px; padding: 3px 4px 0; overflow-x: auto; overflow-y: hidden; scrollbar-width: thin; scrollbar-color: transparent transparent; }
.ec-stabs:hover { scrollbar-color: #ffffff40 transparent; }
.ec .ec-stab { position: relative; flex: none; display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; padding: 3px 9px 4px; margin: 0; white-space: nowrap;
  border: 1px solid transparent; border-bottom: 0; border-radius: 7px 7px 0 0; background: transparent; color: var(--muted); font-size: 12px; line-height: 16px; }
.ec .ec-stab:hover { background: #ffffff0d; color: var(--fg-strong); }
.ec .ec-stab.on { background: var(--bg); border-color: var(--line2); color: var(--fg-strong); }
.ec .ec-stab.off { opacity: .6; }
.ec .ec-stab i { flex: none; width: 7px; height: 7px; border-radius: 50%; background: #6b7480; }
.ec .ec-stab.live i { background: var(--ok); }
.ec .ec-stab.on i { box-shadow: 0 0 0 2px var(--accent-bg); }
.ec .ec-stab.live i.ag { background: hsl(var(--ah) 92% 58%); box-shadow: 0 0 5px hsl(var(--ah) 92% 58% / .75); }
.ec .ec-stab.live.on i.ag { box-shadow: 0 0 0 2px var(--accent-bg), 0 0 5px hsl(var(--ah) 92% 58% / .75); }
.ec-stab-t { white-space: nowrap; font-weight: 600; }
.ec .ec-stab-top { display: flex; align-items: center; justify-content: center; gap: 5px; padding: 0 12px; }
.ec .ec-stab-ctl { display: flex; align-items: center; justify-content: center; gap: 4px; }
.ec .ec-stab.ec-stab-edit { flex-direction: row; gap: 5px; }
.ec .ec-stab.ec-dragging { opacity: .85; cursor: grabbing; box-shadow: 0 3px 10px #0006; transition: none; }
.ec .ec-stab.ec-drop-l::before, .ec .ec-stab.ec-drop-r::before { content: ''; position: absolute; top: 3px; bottom: 3px; width: 3px; border-radius: 2px; background: var(--accent, #3b82f6); pointer-events: none; }
.ec .ec-stab.ec-drop-l::before { left: -3px; }
.ec .ec-stab.ec-drop-r::before { right: -3px; }
/* renaming a tab (double click / F2): the label becomes a small field inside the tab */
.ec .ec-stab.ec-stab-edit { font-weight: 500; }
.ec .ec-stab-in { width: auto; min-width: 0; padding: 0 3px; margin: -1px 0; border: 1px solid var(--accent); border-radius: 3px; background: var(--bg);
  color: var(--fg-strong); font: inherit; line-height: 16px; outline: none; box-shadow: none; }
.ec .ec-stab .ec-stab-u { flex: none; width: 7px; height: 7px; border-radius: 50%; background: #4c7bd9; box-shadow: 0 0 0 2px #4c7bd966; }
.ec .ec-curctl { flex: none; display: flex; align-items: center; gap: 2px; padding: 3px 6px 0; align-self: center; }
.ec .ec-curctl > span { display: inline-flex; align-items: center; justify-content: center; min-width: 26px; height: 24px; padding: 0 4px; box-sizing: border-box; border-radius: 5px; color: var(--muted); opacity: .8; cursor: pointer; font-size: 12px; line-height: 16px; user-select: none; }
.ec .ec-curctl > span svg { width: 15px; height: 15px; flex: none; }
.ec .ec-curctl > span:hover, .ec .ec-curctl > span:focus-visible { opacity: 1; background: var(--accent, #3b82f6); color: #fff; outline: none; }
.ec .ec-curctl > span.stop:hover, .ec .ec-curctl > span.x:hover, .ec .ec-curctl > span.x.arm { opacity: 1; background: #e5484d; color: #fff; }
.ec .ec-curctl > span.r.arm { opacity: 1; background: var(--accent, #3b82f6); color: #fff; font-weight: 600; }
.ec .ec-curctl > span.x.arm { font-weight: 600; }
.ec .ec-stab-add { flex: none; min-width: 0; padding: 2px 9px; margin: 0 0 3px; border-color: transparent; background: transparent; color: var(--muted); font-size: 14px; line-height: 16px; }
.ec .ec-stab-add:hover, .ec .ec-stab-add[aria-expanded="true"] { color: var(--fg-strong); background: #ffffff0d; }
.ec-stabs-wrap .ec-addpop { margin: 4px 6px 6px; }
.ec-pop-row { flex-wrap: nowrap; }
.ec .ec-pop-row button { flex: 1 1 auto; min-width: 0; padding: 5px 6px; white-space: normal; }
.ec .ec-pop-del { width: 100%; text-align: left; white-space: normal; }
@media (prefers-reduced-motion: reduce) { .ec-trow { transition: none !important; } }


/* quake console */
/* Quake III console look: ALWAYS applied to the drop-down (quake mode) console; everything else follows the active theme.
   Generated from the shared art-look structure by scoping every rule to .ec.ec-quake (see tools/ in git history). */
#elitra-root .elitra-win.elitra-quake { 
  --bg: #121010; --panel: #181313; --panel2: #201818; --line: #ffffff12; --line2: #b4564a55;
  --fg: #d6cbc5; --fg-strong: #f3ebe7; --muted: #97837d; --accent: #b4564a; --accent-bg: #b4564a1f;
  --name: #d9a294; --gt: #d9a294; --ok: #a9c49a; --warn: #d0a066; --err: #d27a6c;
  --ui: "Lucida Console", "Cascadia Mono", Consolas, monospace; --mono: "Lucida Console", "Cascadia Mono", Consolas, monospace; color-scheme: dark;
  --a-font: 12.5px/1.4 var(--ui); --a-sel: #7a342c; --a-sel-fg: #fff;
  --a-rad: 0; --a-win-bg: #121010f2; --a-win-bd: 0; --a-win-sh: 0 1px 0 #7a342c, 0 10px 28px #000c;
  --a-body-bg: linear-gradient(180deg, #141010cc, #00000000 85%), url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Crect width='160' height='160' fill='%23161212'/%3E%3Cg fill='none' stroke='%23221a1a' stroke-width='3'%3E%3Cpath d='M20 0v60h30v40M60 0v30h40M100 0v90M140 0v50h-20v60M0 120h70v40M90 160v-30h50M30 160v-40M150 160v-20'/%3E%3C/g%3E%3Cg fill='%232a2020'%3E%3Ccircle cx='20' cy='60' r='4'/%3E%3Ccircle cx='50' cy='100' r='4'/%3E%3Ccircle cx='100' cy='90' r='4'/%3E%3Ccircle cx='140' cy='50' r='4'/%3E%3Ccircle cx='70' cy='120' r='4'/%3E%3C/g%3E%3Cg fill='%231e1717'%3E%3Crect x='56' y='56' width='22' height='10'/%3E%3Crect x='104' y='20' width='10' height='22'/%3E%3Crect x='24' y='128' width='22' height='10'/%3E%3C/g%3E%3C/svg%3E");
  --a-th: 22px; --a-title-bg: #100c0c; --a-title-bd: 1px solid #ffffff10; --a-title-fg: #c98a7e; --a-title-font: 700 12px/1 var(--ui);
  --a-ico-c: #b4564a; --a-ico-s: 13px; --a-title-ts: none;
  --a-wb-bg: transparent; --a-wb-fg: #a8948e; --a-wb-bd: 1px solid #ffffff1a; --a-wb-r: 0; --a-wb-w: 20px; --a-wb-h: 16px; --a-wb-gap: 4px;
  --a-wb-sh: none; --a-wb-hover: #b4564a55; --a-wb-hover-fg: #fff; --a-x-bg: transparent; --a-x-fg: #a8948e; --a-x-hover: #b4564a; --a-x-hover-fg: #fff;
  --a-tabs-bg: #120e0ecc; --a-tabs-bd: 1px solid #ffffff10; --a-tabs-pad: 4px 6px 0;
  --a-tab-bg: transparent; --a-tab-fg: #a8948e; --a-tab-bd: 1px solid #ffffff12; --a-tab-r: 0; --a-tab-font: 600 12px/1.3 var(--ui); --a-tab-hover: #ffffff0a; --a-tab-on-bg: #b4564a26; --a-tab-on-fg: #f3ebe7; --a-tab-on-bd: 1px solid #b4564a88; --a-dot-r: 0;
  --a-btn-bg: transparent; --a-btn-fg: #c9b9b3; --a-btn-bd: 1px solid #ffffff1c; --a-btn-r: 0; --a-btn-sh: none; --a-btn-hover: #ffffff12; --a-btn-hover-fg: #ffffff;
  --a-btn-press-sh: inset 0 0 0 1px #b4564a88; --a-prim-bg: #7a342c; --a-prim-fg: #fff;
  --a-bar-bg: #120e0ecc; --a-bar-bd: 1px solid #ffffff10; --a-bar-fg: #b98f86;
  --a-term-bg: transparent; --a-term-fg: #d6cbc5; --a-term-dim: #8a7670; --a-cur: #e8d8d2; --a-term-pad: 8px 10px 6px 10px; --a-scroll: #4a3330;
  --a-post-bg: #1c1616cc; --a-post-bd: 1px solid #ffffff12; --a-post-r: 0; --a-mine-bg: #2a1e1ecc; --a-input-bg: #0e0b0b; --a-input-bd: 1px solid #ffffff22;
  --a-menu-bg: #141010f2; --a-menu-bd: 1px solid #b4564a66; --a-menu-r: 0; --a-menu-sh: 0 6px 18px #000c; --a-cl-r: 0; --a-cl-bg: transparent; --a-cl-bd: 1px solid #ffffff22; --a-cl-fg: #c98a7e; --a-bar-fill: #b4564a; --a-form-bg: #1c1616;
}
.ec.ec-quake {
  --bg: #121010; --panel: #181313; --panel2: #201818; --line: #ffffff12; --line2: #b4564a55;
  --fg: #d6cbc5; --fg-strong: #f3ebe7; --muted: #97837d; --accent: #b4564a; --accent-bg: #b4564a1f;
  --name: #d9a294; --gt: #d9a294; --ok: #a9c49a; --warn: #d0a066; --err: #d27a6c;
  --ui: "Lucida Console", "Cascadia Mono", Consolas, monospace; --mono: "Lucida Console", "Cascadia Mono", Consolas, monospace; color-scheme: dark;
  --a-font: 12.5px/1.4 var(--ui); --a-sel: #7a342c; --a-sel-fg: #fff;
  --a-rad: 0; --a-win-bg: #121010f2; --a-win-bd: 0; --a-win-sh: 0 1px 0 #7a342c, 0 10px 28px #000c;
  --a-body-bg: linear-gradient(180deg, #141010cc, #00000000 85%), url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Crect width='160' height='160' fill='%23161212'/%3E%3Cg fill='none' stroke='%23221a1a' stroke-width='3'%3E%3Cpath d='M20 0v60h30v40M60 0v30h40M100 0v90M140 0v50h-20v60M0 120h70v40M90 160v-30h50M30 160v-40M150 160v-20'/%3E%3C/g%3E%3Cg fill='%232a2020'%3E%3Ccircle cx='20' cy='60' r='4'/%3E%3Ccircle cx='50' cy='100' r='4'/%3E%3Ccircle cx='100' cy='90' r='4'/%3E%3Ccircle cx='140' cy='50' r='4'/%3E%3Ccircle cx='70' cy='120' r='4'/%3E%3C/g%3E%3Cg fill='%231e1717'%3E%3Crect x='56' y='56' width='22' height='10'/%3E%3Crect x='104' y='20' width='10' height='22'/%3E%3Crect x='24' y='128' width='22' height='10'/%3E%3C/g%3E%3C/svg%3E");
  --a-th: 22px; --a-title-bg: #100c0c; --a-title-bd: 1px solid #ffffff10; --a-title-fg: #c98a7e; --a-title-font: 700 12px/1 var(--ui);
  --a-ico-c: #b4564a; --a-ico-s: 13px; --a-title-ts: none;
  --a-wb-bg: transparent; --a-wb-fg: #a8948e; --a-wb-bd: 1px solid #ffffff1a; --a-wb-r: 0; --a-wb-w: 20px; --a-wb-h: 16px; --a-wb-gap: 4px;
  --a-wb-sh: none; --a-wb-hover: #b4564a55; --a-wb-hover-fg: #fff; --a-x-bg: transparent; --a-x-fg: #a8948e; --a-x-hover: #b4564a; --a-x-hover-fg: #fff;
  --a-tabs-bg: #120e0ecc; --a-tabs-bd: 1px solid #ffffff10; --a-tabs-pad: 4px 6px 0;
  --a-tab-bg: transparent; --a-tab-fg: #a8948e; --a-tab-bd: 1px solid #ffffff12; --a-tab-r: 0; --a-tab-font: 600 12px/1.3 var(--ui); --a-tab-hover: #ffffff0a; --a-tab-on-bg: #b4564a26; --a-tab-on-fg: #f3ebe7; --a-tab-on-bd: 1px solid #b4564a88; --a-dot-r: 0;
  --a-btn-bg: transparent; --a-btn-fg: #c9b9b3; --a-btn-bd: 1px solid #ffffff1c; --a-btn-r: 0; --a-btn-sh: none; --a-btn-hover: #ffffff12; --a-btn-hover-fg: #ffffff;
  --a-btn-press-sh: inset 0 0 0 1px #b4564a88; --a-prim-bg: #7a342c; --a-prim-fg: #fff;
  --a-bar-bg: #120e0ecc; --a-bar-bd: 1px solid #ffffff10; --a-bar-fg: #b98f86;
  --a-term-bg: transparent; --a-term-fg: #d6cbc5; --a-term-dim: #8a7670; --a-cur: #e8d8d2; --a-term-pad: 8px 10px 6px 10px; --a-scroll: #4a3330;
  --a-post-bg: #1c1616cc; --a-post-bd: 1px solid #ffffff12; --a-post-r: 0; --a-mine-bg: #2a1e1ecc; --a-input-bg: #0e0b0b; --a-input-bd: 1px solid #ffffff22;
  --a-menu-bg: #141010f2; --a-menu-bd: 1px solid #b4564a66; --a-menu-r: 0; --a-menu-sh: 0 6px 18px #000c; --a-cl-r: 0; --a-cl-bg: transparent; --a-cl-bd: 1px solid #ffffff22; --a-cl-fg: #c98a7e; --a-bar-fill: #b4564a; --a-form-bg: #1c1616;
  font: var(--a-font, 12.5px/1.4 var(--ui)); color: var(--fg);
}
.ec.ec-quake ::selection { background: var(--a-sel, var(--accent)); color: var(--a-sel-fg, #000); }
#elitra-root .elitra-win.elitra-quake { background: var(--a-win-bg, var(--bg)) !important; border: var(--a-win-bd, 1px solid var(--line2)) !important; border-radius: var(--a-rad, 4px) !important;
  box-shadow: var(--a-win-sh, 0 8px 28px #000a) !important; outline: var(--a-win-ol, 0) !important; outline-offset: var(--a-win-olo, 0) !important; }
#elitra-root .elitra-win.elitra-quake > #elitra-console { background: transparent !important; }
.ec.ec-quake { background: var(--a-body-bg, var(--bg)); color: var(--fg); padding: var(--a-pad, 0); }
.ec.ec-quake .ec-grip { height: var(--a-th, 28px); margin: var(--a-title-m, 0); padding: 0 var(--a-title-pr, 6px) 0 0; gap: 3px; align-items: center; background: var(--a-title-bg, var(--panel));
  border: 0; border-bottom: var(--a-title-bd, 1px solid var(--line)); border-radius: var(--a-title-r, 0); box-shadow: var(--a-title-sh, none); }
.ec.ec-quake .ec-grip::before { content: "✳"; left: var(--a-ico-l, 9px); top: 0; bottom: 0; width: auto; height: auto; margin: 0; display: flex; align-items: center; border-radius: 0; background: none;
  color: var(--a-ico-c, var(--accent)); font: 700 var(--a-ico-s, 15px)/1 var(--ui); text-shadow: var(--a-ico-ts, none); }
.ec.ec-quake .ec-grip::after { content: var(--a-title, "Claude"); position: absolute; left: var(--a-tl, 32px); right: var(--a-tr, auto); top: 0; bottom: 0; display: flex; align-items: center; justify-content: var(--a-tj, flex-start);
  pointer-events: none; color: var(--a-title-fg, var(--fg-strong)); font: var(--a-title-font, 700 13px/1 var(--ui)); letter-spacing: var(--a-title-ls, 0); text-shadow: var(--a-title-ts, none); text-transform: var(--a-title-tt, none); }
.ec.ec-quake .ec-grip-drag:hover { background: var(--a-title-bg, var(--panel)); filter: brightness(1.08); }
.ec.ec-quake .ec-grip-drag:hover::before { background: none; }
.ec.ec-quake .ec-grip button.ec-pop, .ec.ec-quake .ec-grip button.ec-fs, .ec.ec-quake .ec-grip button.ec-x { position: relative; z-index: 1; width: var(--a-wb-w, 24px); height: var(--a-wb-h, 20px); margin: 0 0 0 var(--a-wb-gap, 0); padding: 0; opacity: 1;
  display: flex; align-items: center; justify-content: center; background: var(--a-wb-bg, transparent); color: var(--a-wb-fg, var(--fg)); border: var(--a-wb-bd, 0); border-radius: var(--a-wb-r, 0);
  box-shadow: var(--a-wb-sh, none); font: 700 13px/1 var(--ui); order: var(--a-wb-o, 0); }
.ec.ec-quake .ec-grip button.ec-x { color: var(--a-x-fg, var(--a-wb-fg, var(--fg))); background: var(--a-x-bg, var(--a-wb-bg, transparent)); }
.ec.ec-quake .ec-grip button.ec-pop:hover:not(:disabled), .ec.ec-quake .ec-grip button.ec-fs:hover:not(:disabled) { background: var(--a-wb-hover, #ffffff22); color: var(--a-wb-hover-fg, var(--fg-strong)); border: var(--a-wb-bd, 0); filter: none; }
.ec.ec-quake .ec-grip button.ec-x:hover:not(:disabled) { background: var(--a-x-hover, #c0392b); color: var(--a-x-hover-fg, #fff); border: var(--a-wb-bd, 0); opacity: 1; }
.ec.ec-quake .ec-grip svg { width: 13px; height: 13px; stroke-width: 2; }
.ec.ec-quake .ec-grip button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.ec.ec-quake .ec-stabs-wrap { background: var(--a-tabs-bg, var(--panel)); border-bottom: var(--a-tabs-bd, 1px solid var(--line)); }
.ec.ec-quake .ec-stabs, .ec.ec-quake .ec-stabs:hover { scrollbar-width: none; }
.ec.ec-quake .ec-stabs { padding: var(--a-tabs-pad, 4px 6px 0); gap: var(--a-tabs-gap, 2px); }
.ec.ec-quake .ec-stab { flex-direction: row; gap: 5px; padding: var(--a-tab-pad, 3px 9px 4px); margin: 0; color: var(--a-tab-fg, var(--muted)); background: var(--a-tab-bg, transparent);
  border: var(--a-tab-bd, 1px solid transparent); border-bottom: var(--a-tab-bb, 0); border-radius: var(--a-tab-r, 4px 4px 0 0); box-shadow: var(--a-tab-sh, none);
  font: var(--a-tab-font, 600 12px/1.3 var(--ui)); text-transform: var(--a-tab-tt, none); letter-spacing: var(--a-tab-ls, 0); text-shadow: var(--a-tab-ts, none); }
.ec.ec-quake .ec-stab:hover:not(.on) { background: var(--a-tab-hover, #ffffff10); color: var(--fg-strong); }
.ec.ec-quake .ec-stab.on, .ec.ec-quake .ec-stab.on:hover { background: var(--a-tab-on-bg, var(--bg)); color: var(--a-tab-on-fg, var(--fg-strong)); border: var(--a-tab-on-bd, 1px solid var(--line2)); border-bottom: var(--a-tab-on-bb, 0);
  box-shadow: var(--a-tab-on-sh, none); text-shadow: var(--a-tab-on-ts, none); }
.ec.ec-quake .ec-stab.off { opacity: .75; }
.ec.ec-quake .ec-stab i { border-radius: var(--a-dot-r, 50%); }
.ec.ec-quake .ec-stab-add { color: var(--a-tab-fg, var(--muted)); border-radius: var(--a-tab-r, 4px); }
.ec.ec-quake .ec-tb { color: var(--a-tab-fg, var(--muted)); border-radius: var(--a-btn-r, 4px); background: transparent; border-color: transparent; box-shadow: none; }
.ec.ec-quake .ec-tb:hover:not(:disabled), .ec.ec-quake .ec-tb[aria-expanded="true"] { background: var(--a-btn-hover, #ffffff14); color: var(--fg-strong); }
.ec.ec-quake button { font-family: var(--ui); color: var(--a-btn-fg, var(--fg)); background: var(--a-btn-bg, #ffffff0d); border: var(--a-btn-bd, 1px solid var(--line2)); border-radius: var(--a-btn-r, 4px);
  box-shadow: var(--a-btn-sh, none); text-transform: var(--a-btn-tt, none); letter-spacing: var(--a-btn-ls, 0); transition: background-color .12s, color .12s, box-shadow .12s, filter .12s, transform .08s; }
.ec.ec-quake button:hover:not(:disabled) { background: var(--a-btn-hover, #ffffff1c); color: var(--a-btn-hover-fg, var(--fg-strong)); border: var(--a-btn-bd, 1px solid var(--line2)); box-shadow: var(--a-btn-hover-sh, var(--a-btn-sh, none)); }
.ec.ec-quake button:active:not(:disabled) { transform: var(--a-btn-press, translateY(1px)); box-shadow: var(--a-btn-press-sh, none); filter: brightness(.9); }
.ec.ec-quake button.ec-primary { background: var(--a-prim-bg, var(--accent)); color: var(--a-prim-fg, #000); border: var(--a-prim-bd, 1px solid transparent); }
.ec.ec-quake a { color: var(--a-link, var(--accent)); }
.ec.ec-quake button:focus-visible, .ec.ec-quake a:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.ec.ec-quake .ec-tbar { background: var(--a-bar-bg, var(--panel)); border-bottom: var(--a-bar-bd, 1px solid var(--line)); color: var(--muted); font: var(--a-bar-font, 11.5px/1.3 var(--ui)); padding: var(--a-bar-pad, 3px 6px); text-transform: var(--a-bar-tt, none); }
.ec.ec-quake .ec-tstate { color: var(--a-bar-fg, var(--muted)); }
.ec.ec-quake .ec-tbar button { padding: 1px 8px; font: var(--a-bar-btn-font, 600 11.5px/16px var(--ui)); }
.ec.ec-quake .ec-tbar button.ec-tdanger { color: var(--err); }
.ec.ec-quake .ec-tbar[data-ts="waiting"] { background: var(--a-wait-bg, #4a2a10); }
.ec.ec-quake .ec-term { background: var(--a-term-bg, var(--bg)); }
.ec.ec-quake .ec-term-box { position: relative; padding: var(--a-term-pad, 6px 6px 4px 8px); background: var(--a-term-bg2, transparent); }
.ec.ec-quake .xterm .xterm-scrollable-element, .ec.ec-quake .xterm .xterm-viewport, .ec.ec-quake .xterm .xterm-screen { background: transparent !important; }
.ec.ec-quake .xterm .xterm-rows { color: var(--a-term-fg, var(--fg)) !important; text-shadow: var(--a-term-ts, none); filter: var(--a-term-filter, none); font-weight: var(--a-term-fw, normal); }
.ec.ec-quake .xterm .xterm-rows .xterm-dim { color: var(--a-term-dim, var(--muted)) !important; }
.ec.ec-quake .xterm .xterm-rows .xterm-cursor.xterm-cursor-block { background-color: var(--a-cur, var(--accent)) !important; color: var(--a-term-bg, #000) !important; box-shadow: var(--a-cur-sh, none); }
.ec.ec-quake .xterm ::selection { background: var(--a-sel, var(--accent)); color: var(--a-sel-fg, #000); }
.ec.ec-quake .xterm .xterm-viewport { scrollbar-width: thin; scrollbar-color: var(--a-scroll, var(--line2)) transparent; }
.ec.ec-quake .ec-body { background: var(--a-body-bg, var(--bg)); padding: 10px; }
.ec.ec-quake .ec-post { background: var(--a-post-bg, var(--panel)); border: var(--a-post-bd, 1px solid var(--line)); border-radius: var(--a-post-r, 6px); box-shadow: var(--a-post-sh, none); }
.ec.ec-quake .ec-post.ec-mine { background: var(--a-mine-bg, var(--accent-bg)); border-color: var(--a-mine-bd, var(--accent)); }
.ec.ec-quake .ec-form { background: var(--a-form-bg, var(--panel)); border-top: var(--a-tabs-bd, 1px solid var(--line)); }
.ec.ec-quake .ec-input, .ec.ec-quake .ec-field { background: var(--a-input-bg, var(--bg)); color: var(--fg-strong); border: var(--a-input-bd, 1px solid var(--line2)); border-radius: var(--a-btn-r, 4px); font-family: var(--ui); }
.ec.ec-quake .ec-input:focus, .ec.ec-quake .ec-field:focus { border-color: var(--accent); box-shadow: var(--a-focus-sh, 0 0 0 2px var(--accent-bg)); }
.ec.ec-quake .ec-name { color: var(--name); }
.ec.ec-quake .ec-bar { background: var(--a-bar-track, #ffffff14); border-radius: var(--a-btn-r, 3px); }
.ec.ec-quake .ec-bar > i { background: var(--a-bar-fill, var(--accent)); border-radius: var(--a-btn-r, 3px); }
.ec.ec-quake .ec-vgrip { background: transparent; }
.ec.ec-quake .ec-dotsmenu, .ec.ec-quake .ec-themefly { background: var(--a-menu-bg, var(--panel)); border: var(--a-menu-bd, 1px solid var(--line2)); border-radius: var(--a-menu-r, 6px); box-shadow: var(--a-menu-sh, 0 10px 30px #000a); color: var(--fg); font-family: var(--ui); }
.ec.ec-quake .ec-dlist button, .ec.ec-quake .ec-themes .ec-themerow, .ec.ec-quake .ec-tfgrid button.ec-tpv { background: var(--a-btn-bg, #ffffff0d); border: var(--a-btn-bd, 1px solid var(--line2)); border-radius: var(--a-btn-r, 4px); box-shadow: var(--a-btn-sh, none); color: var(--a-btn-fg, var(--fg-strong)); }
.ec.ec-quake .ec-dlist button:hover:not(:disabled), .ec.ec-quake .ec-themes .ec-themerow:hover:not(:disabled), .ec.ec-quake .ec-tfgrid button.ec-tpv:hover:not(:disabled) { background: var(--a-btn-hover, #ffffff1c); border-color: var(--accent); transform: none; }
.ec.ec-quake .ec-dlist button[aria-pressed="true"], .ec.ec-quake .ec-tfgrid button.ec-tpv.on { background: var(--accent-bg); border-color: var(--accent); color: var(--fg-strong); box-shadow: 0 0 0 1px var(--accent); }
.ec.ec-quake .ec-tile-s { background: var(--a-chip-bg, #ffffff18); border-radius: var(--a-btn-r, 999px); }
.ec.ec-quake .ec-dsec-title, .ec.ec-quake .ec-tfgroup-t { color: var(--muted); }
.ec.ec-quake .ec-themes .ec-themerow b { color: var(--accent); }
.ec.ec-quake .ec-tpv-img { border-radius: var(--a-btn-r, 4px); }
.ec.ec-quake .ec-cluster .ec-cbtn > button { border-radius: var(--a-cl-r, 50%); background: var(--a-cl-bg, var(--panel)); border: var(--a-cl-bd, 1px solid var(--line2)); color: var(--a-cl-fg, var(--accent)); box-shadow: var(--a-cl-sh, 0 2px 8px #0008); }
.ec.ec-quake .ec-cluster .ec-cbtn > button:hover:not(:disabled), .ec.ec-quake .ec-cluster .ec-dots[aria-expanded="true"] { background: var(--a-cl-hover, var(--panel2)); transform: none; color: var(--fg-strong); }
.ec.ec-quake .ec-cbtn .ec-outline rect { stroke: var(--accent); rx: var(--a-cl-rr, 17px); }
.ec.ec-quake .ec-toast, .ec.ec-quake .ec-pill { background: var(--a-menu-bg, var(--panel)); border: var(--a-menu-bd, 1px solid var(--line2)); border-radius: var(--a-menu-r, 6px); }
#elitra-root .elitra-win.elitra-quake > #elitra-console { border-radius: 0 !important; background: transparent !important; }
#elitra-root .elitra-win.elitra-quake { border-bottom: 1px solid #7a342c !important; }
.ec.ec-quake .ec-grip::after { content: "Quake III Arena"; text-transform: uppercase; letter-spacing: 2px; }
.ec.ec-quake .ec-grip::before { content: "✛"; }
.ec.ec-quake { text-shadow: none; }
.ec.ec-quake .xterm .xterm-rows { font-weight: 400; letter-spacing: 0; text-shadow: none; }
.ec.ec-quake .ec-term, .ec.ec-quake .ec-term-box { background: transparent !important; }
.ec.ec-quake .xterm .xterm-rows .xterm-cursor.xterm-cursor-block { background-color: #ffe4e4 !important; box-shadow: 0 0 6px #b4564a; }
.ec.ec-quake button, .ec.ec-quake .ec-cbtn > button { text-transform: none; letter-spacing: 0; font-weight: 500; text-shadow: none; border-radius: 0; box-shadow: none; }
.ec.ec-quake button:hover:not(:disabled) { color: #f3ebe7; background: #ffffff12; text-shadow: none; }
.ec.ec-quake .ec-tile { background: transparent; border: 1px solid #b4564a55; }
.ec.ec-quake .ec-tile:hover { background: #b4564a33; box-shadow: inset 0 0 12px #b4564a66; }
.ec.ec-quake .ec-dsec-title, .ec.ec-quake .ec-tfgroup-t { color: #b4564a; text-transform: uppercase; letter-spacing: 2px; }
.ec.ec-quake .ec-dlist button[aria-pressed="true"], .ec.ec-quake .ec-tfgrid button.ec-tpv.on { background: #b4564a; color: #fff; }
.ec.ec-quake .ec-term .ec-ts[data-ts="idle"] { background: #ff9a8a; }
.ec.ec-quake, .ec.ec-quake *, .ec.ec-quake *::before, .ec.ec-quake *::after { border-radius: 0 !important; }
#elitra-root .elitra-win.elitra-quake { border-radius: 0 !important; border-bottom: 1px solid #7a342c !important; }
/* session tabs + their buttons look like console text that is clickable (asked): no boxes, just red words; hover = bright + underline */
.ec.ec-quake .ec-stab, .ec.ec-quake .ec-stab > *, .ec.ec-quake .ec-stabs-wrap button, .ec.ec-quake .ec-tbar button { background: transparent !important; border: 0 !important; box-shadow: none !important; outline: 0 !important; }
.ec.ec-quake .ec-stab { color: #b4564a !important; padding: 1px 6px; cursor: pointer; }
.ec.ec-quake .ec-stab-t { text-transform: none; font-weight: 400; letter-spacing: 0; text-shadow: none; }
.ec.ec-quake .ec-stab:hover .ec-stab-t, .ec.ec-quake .ec-stabs-wrap button:hover, .ec.ec-quake .ec-tbar button:hover { color: #fff !important; text-decoration: underline; text-underline-offset: 3px; text-shadow: none; }
.ec.ec-quake .ec-stab[aria-selected="true"] .ec-stab-t, .ec.ec-quake .ec-stab.on .ec-stab-t, .ec.ec-quake .ec-stab.ec-on .ec-stab-t, .ec.ec-quake .ec-stab[aria-current] .ec-stab-t { color: #fff; text-decoration: underline; text-underline-offset: 3px; }
.ec.ec-quake .ec-stabs-wrap button, .ec.ec-quake .ec-tbar button { color: #b4564a !important; cursor: pointer; }
.ec.ec-quake > .ec-main, .ec.ec-quake .ec-main .ec-pane, .ec.ec-quake .ec-term-box { background: transparent !important; }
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
    if (e.kind === 'tools') { out.push({ key: e.key, system: true, tools: e }); continue; }
    if (e.kind === 'sub') { out.push({ key: e.key, system: true, sub: e }); continue; }  // a subagent's card: no post number, no threads
    const parts = e.kind === 'user' ? [{ name: 'Аноним', text: e.text }] : e.kind === 'agent' ? [{ name: e.name, text: e.text || '' }] : splitItem(e.text || '');
    parts.forEach((p, k) => out.push({
      key: e.key + '.' + k, no: e.no != null ? e.no : 100000 + e.i * 10 + k, name: p.name, id: idOf(p.name, session), color: colorOf(p.name),
      ts: e.ts, text: p.text, images: k === 0 ? e.images : undefined, you: e.kind === 'user', status: e.status, statusColor: e.color,
    }));
  }
  return out;
}

const Post = memo(function Post({ post, reply, onNo, onThread }) {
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
          {onThread ? <a className="ec-thr-btn" role="button" tabIndex={0} title="ответить в треде" aria-label="Ответить в треде" onClick={() => onThread(post.root || post.no)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onThread(post.root || post.no); } }}>{'↩'}</a> : null}
        </div>
        <div className="ec-pb"><Rich text={main} /></div>
        {rmb ? <div className="ec-ctxq" title={rmb.full}>{'ПКМ на ' + rmb.url + (rmb.first ? ' · ' + rmb.first : '')}</div> : null}
        {post.images ? post.images.map((u) => <Pic key={u} src={u} />) : null}
        {status ? <div className="ec-pstatus" style={sc ? { color: sc } : undefined}>{status}</div> : null}
      </div>
    </div>
  );
});

// Consecutive tool calls: the newest 5 lines, a click on «… ещё N» shows the rest.
function ToolRun({ run }) {
  const [all, setAll] = useState(false);
  const hid = all ? 0 : Math.max(0, run.length - 5);
  return (
    <div className="ec-subt">
      {hid ? <div className="ec-more" onClick={() => setAll(true)} title="показать все">{'… ещё ' + hid + ' шагов'}</div> : null}
      {run.slice(hid).map((t) => <div key={t.key} title={t.text}>{'▸ ' + t.text}</div>)}
    </div>
  );
}
const ToolsCard = memo(function ToolsCard({ tools }) {
  return <div className="ec-tools"><ToolRun run={tools.steps} /></div>;
});

// A subagent's run in the feed: consecutive steps of one agent (texts + short tool lines). Short ones open, long ones folded.
const SubCard = memo(function SubCard({ sub }) {
  const [open, setOpen] = useState(null);  // null = by length
  const chars = sub.steps.reduce((n, x) => n + (x.kind === 'text' ? x.text.length : 0), 0);
  const isOpen = open == null ? chars <= 700 && sub.steps.length <= 12 : open;
  const lastText = [...sub.steps].reverse().find((x) => x.kind === 'text');
  const last = lastText || sub.steps[sub.steps.length - 1];
  const body = [];  // texts as they are, consecutive tool lines as one block (the newest 5 of a long run)
  for (let k = 0; k < sub.steps.length; k++) {
    const x = sub.steps[k];
    if (x.kind === 'text') { body.push(<div key={x.key} className="ec-pb"><Rich text={x.text} /></div>); continue; }
    const run = [x];
    while (k + 1 < sub.steps.length && sub.steps[k + 1].kind === 'tool') run.push(sub.steps[++k]);
    body.push(<ToolRun key={x.key} run={run} />);
  }
  return (
    <div className="ec-sub" style={{ '--sc': colorOf(sub.agent) }}>
      <div className="ec-subh" onClick={() => setOpen(!isOpen)} title={isOpen ? 'свернуть' : 'развернуть'}>
        <span>{isOpen ? '▾' : '▸'}</span>
        <span className="ec-subn">{'подагент · ' + sub.desc}</span>
        {sub.model ? <span className="ec-subm">{sub.model}</span> : null}
        {sub.running ? <span className="ec-subrun">{'● работает'}</span> : null}
        <span className="ec-time">{fmtTime(sub.ts)}</span>
        {isOpen ? null : <span className="ec-subp">{(last.kind === 'tool' ? '▸ ' : '') + clip(last.text.replace(/\s+/g, ' '), 140) + ' · ' + sub.steps.length + ' шаг.'}</span>}
      </div>
      {isOpen ? body : null}
    </div>
  );
});

function Feed({ entries, session, seq, height, limit, store, onQuoteNo, tail }) {
  const [zoom, setZoom] = useState('');
  const bodyRef = useRef(null);
  const stick = useRef(true);
  const prev = useRef({ n: 0, seq: 0, session: '' });
  const [showDown, setShowDown] = useState(false);
  const [autoScroll, setAutoScroll] = useState(() => { try { return localStorage.getItem('elitra-autoscroll') !== '0'; } catch (_) { return true; } });  // «автоскролл»: forces the stick-to-bottom below (default on)
  const autoRef = useRef(autoScroll);
  autoRef.current = autoScroll;
  const toggleAuto = (on) => {
    setAutoScroll(on);
    autoRef.current = on;
    try { localStorage.setItem('elitra-autoscroll', on ? '1' : '0'); } catch (_) { /* storage off */ }
    if (on) scrollDown();
  };
  const posts = useMemo(() => groupThreads(buildPosts(entries, session)), [entries, session]);  // threads: ui/Threads.jsx
  const [openThread, setOpenThread] = useState(0);  // root no whose «write in the thread» box is open
  useEffect(() => { setOpenThread(0); }, [session]);
  useEffect(() => { if (bodyRef.current) ensureThreadSheet(bodyRef.current.ownerDocument); });  // the ↩ buttons are styled before the first thread exists
  const scrollDown = useCallback(() => {
    const b = bodyRef.current;
    if (b) b.scrollTop = b.scrollHeight;
    stick.current = true;
    setShowDown(false);
  }, []);
  const onScroll = () => {
    const b = bodyRef.current;
    if (!b.clientHeight) return;  // hidden (display:none resets the scroll): keep the intent, not the reset position
    stick.current = autoRef.current || b.scrollHeight - b.scrollTop - b.clientHeight < 60;  // «автоскролл» on: always stuck to the bottom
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
    const lr = posts.lastReply, el = lr && !forced && bodyRef.current && bodyRef.current.querySelector('[data-no="' + lr.no + '"]');
    if (el && grew && stick.current && !autoRef.current) { el.scrollIntoView({ block: 'nearest' }); stick.current = false; setShowDown(true); }  // a reply inside an old thread: show it, not the bottom
    else if (forced || (grew && stick.current)) {
      scrollDown();
    }
    else if (grew) setShowDown(true);
  });
  useEffect(() => {
    if (!zoom) return undefined;
    const k = (e) => { if (e.key === 'Escape') setZoom(''); };
    DOC.addEventListener('keydown', k, true);
    return () => DOC.removeEventListener('keydown', k, true);
  }, [zoom]);
  const fscale = useContext(FontCtx).scale;
  useEffect(() => {  // browser/mount.js moved the console (fullscreen game / video in, out): the move reset the scroll to the top
    const d = DOC, f = () => { const b = bodyRef.current; if (b && (stick.current || autoRef.current) && b.clientHeight) b.scrollTop = b.scrollHeight; };
    d.addEventListener('elitra-console-moved', f);
    return () => d.removeEventListener('elitra-console-moved', f);
  }, []);
  useEffect(() => { const b = bodyRef.current; if (b && stick.current) b.scrollTop = b.scrollHeight; }, [fscale]);  // a new text size keeps the feed at the bottom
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
          <div className="ec-zoom" style={fscale !== 1 ? { zoom: fscale } : undefined}>
            {(limit ? posts.filter((p) => !p.tools).slice(-limit) : posts).map((p, i) => (p.system
              ? (p.sub ? <SubCard key={p.key} sub={p.sub} /> : p.tools ? <ToolsCard key={p.key} tools={p.tools} /> : <div key={p.key} className="ec-sys">{p.text}</div>)
              : <Fragment key={p.key}>
                <Post post={p} reply={i > 0} onNo={onQuoteNo} onThread={setOpenThread} />
                {p.thread || openThread === p.no
                  ? <Thread root={p} open={openThread === p.no} onClose={() => setOpenThread(0)} store={store}
                    renderPost={(r) => <Post key={r.key} post={r} onNo={onQuoteNo} onThread={setOpenThread} />} />
                  : null}
              </Fragment>))}
            {tail}
          </div>
        </div>
        <label className="ec-auto" title="Автоскролл: держать ленту прокрученной до самого низа">
          <input type="checkbox" aria-label="Автоскролл до низа" checked={autoScroll} onChange={(e) => toggleAuto(e.target.checked)} />
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M3 13.5h10" />
          </svg>
        </label>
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
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{ICONS[icon]}</svg>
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

// width/height/fill/opacity also as attributes: on the first frame, before the console CSS applies, an unsized SVG
// stretches to the page width and the rect fills black (a huge black circle over the site)
const Outline = () => <svg className="ec-outline" width="34" height="34" viewBox="0 0 34 34" fill="none" aria-hidden="true" focusable="false"><rect x="1" y="1" width="32" height="32" rx="16" fill="none" opacity="0" pathLength="100" /></svg>;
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
  'xp-lavender': 'XP Лаванда', 'xp-peach': 'XP Персик', 'xp-bronze': 'XP Бронза', 'xp-copper': 'XP Медь', 'xp-rosegold': 'XP Розовое золото', 'xp-garnet': 'XP Гранат', 'xp-mint': 'XP Мята', 'xp-powder': 'XP Пудра',
  'crt-amber': '01 Amber CRT', steampunk: '02 Стимпанк GUI', 'dos-ansi': '03 DOS / ANSI', 'classic-mac': '04 Винтажный Mac',
  'cyber-hud': '05 Киберпанк HUD', dieselpunk: '06 Дизельпанк', 'space-tactical': '07 Космический тактический', 'holo-glass': '08 Голографический',
  'tmux-i3': '09 Тайловый CLI', 'mecha-hud': '10 Меха-интерфейс', 'bio-cyber': '11 Био-кибернетический', alchemy: '12 Алхимический',
  'pixel-16bit': '13 Пиксельный 16-бит', 'lofi-cozy': '14 Уютный Лоу-фай', 'neo-brutal': '15 Нео-брутализм', frost: '16 Морозный терминал', 'copper-relief': 'Медный рельеф (3D-свет)' };
const THEME_ORDER = Object.keys(THEME_NAMES);
// the pastel XP swatches (ui/themes/xp-*.css, tools/gen_xp_dark.py): base / title-bar colours + the mint Start-button corner
const xpDark = (deep, pastel) => 'linear-gradient(135deg, ' + deep + ' 0 46%, ' + pastel + ' 46% 78%, #a6e3c0 78%)';
const xp3 = (a, b, c) => 'linear-gradient(135deg, ' + a + ' 0 34%, ' + b + ' 34% 62%, ' + c + ' 62% 84%, #a6e3c0 84%)';
const two = (a, b) => 'linear-gradient(135deg, ' + a + ' 50%, ' + b + ' 50%)';
// the flyout's fallback colours while the screenshots (GET /api/theme/previews, tools/make_theme_previews.py) are not there
const THEME_SWATCH = { '': two('#0f1216', '#4c7bd9'), 'copper-relief': two('#0b110c', '#c47a4c'), winxp: two('#0054e3', '#ece9d8'),
  autumn98: two('#8a2b0e', '#d8c8a8'),
  'xp-lavender': xpDark('#3b2a5c', '#c8b6f2'), 'xp-peach': xpDark('#3d302c', '#f2bfa4'), 'xp-bronze': xpDark('#4a3318', '#dfac5c'), 'xp-copper': xpDark('#4a2c20', '#dda876'), 'xp-rosegold': xpDark('#4a2427', '#dca390'), 'xp-garnet': xpDark('#4a1d2e', '#da9eaa'), 'xp-mint': xpDark('#163a3b', '#a5e3cc'), 'xp-powder': xpDark('#22314d', '#a9c7ec'),
  'xp-cottoncandy': xp3('#15121d', '#f4b4d1', '#a8d3f5'), 'xp-sakura': xp3('#4a2a3c', '#e9aabd', '#a9c7ec'), 'xp-sunset': xp3('#4d2347', '#d886ad', '#aeb0f2'),
  'xp-y2k': xp3('#ffbfe0', '#e9c4ff', '#b9d9ff'), 'xp-zephyr': xp3('#fbf3f9', '#f5b0d0', '#a6cff5'), 'xp-sky': xp3('#f2f8fd', '#8fc6ef', '#f5c1d2'),
  'crt-amber': two('#1a1005', '#ffb000'), steampunk: two('#5a3a1a', '#c98a3a'), 'dos-ansi': two('#0000aa', '#aaaaaa'), 'classic-mac': two('#dcdcdc', '#fff'),
  'cyber-hud': two('#05151c', '#ffb23d'), dieselpunk: two('#3a3d33', '#c9a14a'), 'space-tactical': two('#071218', '#4fd6c5'), 'holo-glass': two('#0e2a3a', '#7ee7ff'),
  'tmux-i3': two('#1d2021', '#d79921'), 'mecha-hud': two('#162026', '#c98a3a'), 'bio-cyber': two('#1a0f08', '#ff8a3d'), alchemy: two('#3b2a14', '#d8b878'),
  'pixel-16bit': two('#3a2a20', '#d89a5a'), 'lofi-cozy': two('#5a3a34', '#f0b8a0'), 'neo-brutal': two('#000', '#ffd400'), frost: two('#cfe6f5', '#fff') };
// the flyout's groups (a theme not listed here goes to «Другие»)
const THEME_GROUPS = [['Ретро-классика и ОС', ['crt-amber', 'steampunk', 'dos-ansi', 'classic-mac']],
  ['Киберпанк и футуризм', ['cyber-hud', 'dieselpunk', 'space-tactical', 'holo-glass']],
  ['Специализированные CLI', ['tmux-i3', 'mecha-hud', 'bio-cyber', 'alchemy']],
  ['Арт-стили и модерн', ['pixel-16bit', 'lofi-cozy', 'neo-brutal', 'frost', 'copper-relief']],
  ['Светлые', ['winxp', 'autumn98', 'xp-zephyr', 'xp-sky']],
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
function FontPicker() {
  const { scale, set } = useContext(FontCtx);
  return (
    <section className="ec-dsec ec-fontsec" aria-label="Шрифт">
      <div className="ec-dsec-title"><span>Шрифт<b>{pctText(scale)}</b></span></div>
      <div className="ec-fontrow" role="group" aria-label="Размер шрифта">
        {FONT_STEPS.map((v) => {
          const on = v === scale;
          return (
            <button key={v} type="button" className={'ec-fsz' + (on ? ' on' : '')} aria-pressed={on} data-font={v}
              title={'Размер шрифта: ' + pctText(v) + (v === 1 ? ' (обычный)' : '') + (on ? ' (выбран)' : '')} aria-label={'Размер шрифта ' + pctText(v)}
              onClick={() => { if (!on) set(v); }}>{pctText(v)}</button>
          );
        })}
      </div>
    </section>
  );
}
// the ⋮ menu's sub-tab «Тема»: a row that opens a flyout on hover (or click / →) with every look as a screenshot card
function ThemePicker({ store }) {
  const [info, setInfo] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [fly, setFly] = useState(null);  // null = closed, else the flyout's place {right, bottom, maxH} in px
  const [pv, setPv] = useState(null);  // name -> data URI of the screenshot, null = not asked yet
  const rowRef = useRef(null);
  const closeT = useRef(0);
  useEffect(() => {
    let live = true;
    store.themes().then((r) => { if (live) setInfo(r); }, (e) => { if (live) setMsg('темы недоступны (' + clip(String((e && e.message) || e), 60) + '): перезапусти сервер'); });
    return () => { live = false; };
  }, [store]);
  useEffect(() => () => clearTimeout(closeT.current), []);
  const openFly = () => {
    clearTimeout(closeT.current); closeT.current = 0;
    const row = rowRef.current;
    if (!fly && row) {
      const win = row.ownerDocument.defaultView || window;
      const m = (row.closest('.ec-dotsmenu') || row).getBoundingClientRect();
      const W = win.innerWidth, H = win.innerHeight;
      // left of the menu when there is room (≥ 380px), else above it
      setFly(m.left >= 380 ? { right: W - m.left + 6, bottom: Math.max(8, H - m.bottom), maxH: H - 16 }
        : { right: Math.max(8, W - m.right), bottom: H - m.top + 6, maxH: Math.max(160, m.top - 14) });
    }
    if (pv === null) { setPv({}); store.themePreviews().then(setPv, () => setPv({})); }
  };
  const closeFly = () => { clearTimeout(closeT.current); closeT.current = setTimeout(() => { closeT.current = 0; setFly(null); }, 250); };
  const hoverIn = (e) => { if (!e.pointerType || e.pointerType === 'mouse') openFly(); };
  const hoverOut = (e) => { if (!e.pointerType || e.pointerType === 'mouse') closeFly(); };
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
  const cur = info ? (info.theme || '') : '';
  return (
    <section className="ec-dsec ec-themes" aria-label="Тема" onPointerEnter={hoverIn} onPointerLeave={hoverOut}>
      <button ref={rowRef} className="ec-themerow" aria-haspopup="menu" aria-expanded={!!fly} disabled={!info}
        onClick={() => (fly ? setFly(null) : openFly())}
        onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); openFly(); } }}>
        <span className="ec-themerow-i" aria-hidden="true" style={{ background: THEME_SWATCH[cur] || '#8b949e' }} />
        <span className="ec-themerow-t">Тема</span>
        <b>{info ? THEME_NAMES[cur] || cur : '…'}</b>
        <span className="ec-themerow-a" aria-hidden="true">◂</span>
      </button>
      {msg ? <div className="ec-note" role="status">{msg}</div> : null}
      {fly && info ? createPortal(
        <div className="ec ec-dotsroot">
          <div className="ec-themefly" role="menu" aria-label="Темы оформления" style={{ right: fly.right, bottom: fly.bottom, maxHeight: fly.maxH }}
            onPointerEnter={hoverIn} onPointerLeave={hoverOut} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setFly(null); if (rowRef.current) rowRef.current.focus(); } }}>
            {groups.map(([g, ts]) => (
              <div key={g} className="ec-tfgroup" role="group" aria-label={g}>
                <div className="ec-tfgroup-t">{g}</div>
                <div className="ec-tfgrid">
                  {ts.map((t) => {
                    const on = cur === t, name = THEME_NAMES[t] || t, img = pv && pv[t || 'claude'];
                    return (
                      <button key={t || 'claude'} role="menuitemradio" aria-checked={on} className={'ec-tpv' + (on ? ' on' : '')} disabled={busy} title={name + (on ? ' (выбрана)' : '')}
                        onClick={() => { if (!on) pick(t); }}>
                        <span className="ec-tpv-img" style={img ? undefined : { background: THEME_SWATCH[t] || '#8b949e' }}>{img ? <img src={img} alt="" draggable="false" /> : null}</span>
                        <span className="ec-tpv-n">{on ? '✓ ' : ''}{name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>, pageHost()) : null}
    </section>
  );
}

function Dots({ s, store, tasks, isFull, setFull, onChat, dotState, sub, onDraw, quake, onQuake }) {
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
      if (e.target && e.target.closest && e.target.closest('.ec-themefly')) return;  // the «Тема» flyout lives in a portal of its own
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
        {document.documentElement.getAttribute('data-cb-tab') ? <TabBind s={s} store={store} mode="link" /> : null}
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
              {open && quake != null ? <Tile ico="⬇️" className="ec-switch" pressed={!!quake} state={quake ? 'вкл' : 'выкл'} onClick={onQuake}
                title={'Консоль во всю ширину выезжает сверху, как в Quake 3: ` (ё) — выдвинуть / спрятать.\nСлева консоль, справа вкладки и кнопки. Высота — нижним краем.'}>Квейк-режим</Tile> : null}
            </div>
          </section>
        ) : null}
        <section className="ec-dsec ec-dsec-scripts">
          <div className="ec-dsec-title">Вкладка и скрипты</div>
          <div className="ec-dock" data-cb-badge-dock="" data-cb-scripts-dock="" />
        </section>
        {rest}
        {open ? <FontPicker /> : null}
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
// The zones of the prompt window: the active zone (blue, glowing), its parent (dashed, a click makes it active) and the active zone's
// sub-zones (grey dashed along their borders, a click makes one active). Sub-zones = the visible child blocks; display: contents and
// a child with the same box as its parent (a wrapper: one visual whole) are looked through.
// the part of a block one can see: its box cut by the scrolling / clipping containers around it and by the window
function visRect(el, own) {
  const vw = DOC.documentElement.clientWidth, vh = DOC.documentElement.clientHeight, view = DOC.defaultView || window;
  if (!el) return { left: 0, top: 0, right: vw, bottom: vh, width: vw, height: vh };
  const r = own || el.getBoundingClientRect();
  let L = r.left, T = r.top, R = r.right, B = r.bottom;
  for (let e = el.parentElement; e && e !== DOC.body && e !== DOC.documentElement; e = e.parentElement) {
    const cs = view.getComputedStyle(e);
    if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
    const q = e.getBoundingClientRect();
    L = Math.max(L, q.left); T = Math.max(T, q.top); R = Math.min(R, q.right); B = Math.min(B, q.bottom);
  }
  L = Math.max(L, 0); T = Math.max(T, 0); R = Math.min(R, vw); B = Math.min(B, vh);
  return { left: L, top: T, right: Math.max(L, R), bottom: Math.max(T, B), width: Math.max(0, R - L), height: Math.max(0, B - T) };
}
const levelVis = (l) => (!l || l.kind === 'page' ? visRect(null) : l.kind === 'word' ? visRect(l.range.startContainer.parentElement, l.range.getBoundingClientRect()) : visRect(l.el));
// «up» from a level: the next one that LOOKS different (a block taller than the window, clipped by its scroller, has parents that
// show exactly the same visible box: they are skipped, else a click «up» seems to do nothing)
function nextUp(levels, sel) {
  const cur = levelVis(levels[sel]);
  for (let j = sel + 1; j < levels.length; j++) if (levels[j].kind === 'page' || !sameBox(levelVis(levels[j]), cur)) return j;
  return Math.min(sel + 1, levels.length - 1);
}
function zoneKids(el) {
  const view = DOC.defaultView || window, out = [];
  const walk = (p, box, depth) => {
    for (const c of p.children) {
      if (out.length >= 80) return;
      if (c.closest('.ec-pagehost, #elitra-root, #elitra-console')) continue;
      const cs = view.getComputedStyle(c);
      if (cs.display === 'contents') { walk(c, box, depth); continue; }
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
      const r = c.getBoundingClientRect();
      if (r.width < 6 || r.height < 6) continue;
      if (box && sameBox(r, box) && depth < 15) { walk(c, box, depth + 1); continue; }
      out.push(c);
    }
  };
  walk(el, el === DOC.body ? null : el.getBoundingClientRect(), 0);
  return out;
}
function ZonePicker({ levels, sel, onLevel, onChild }) {
  const upAt = levels[sel + 1] ? nextUp(levels, sel) : -1;
  const l = levels[sel], up = upAt > sel ? levels[upAt] : null;
  const host = !l ? null : l.kind === 'page' ? DOC.body : l.kind === 'el' ? l.el : null;
  const kids = useMemo(() => (host ? zoneKids(host) : []), [host]);
  const root = useRef(null);
  const cb = useRef({});
  cb.current = { onLevel, onChild, sel, kids, upAt };
  useEffect(() => {
    const vw = () => DOC.documentElement.clientWidth, vh = () => DOC.documentElement.clientHeight;
    const rectOf = (x) => (!x ? null : levelVis(x));  // the visible part: a block taller than the window is shown as far as one sees it
    const put = (d, r) => { if (!d) return; if (!r || r.width < 2 || r.height < 2) { d.style.display = 'none'; return; } d.style.display = ''; d.style.left = r.left + 'px'; d.style.top = r.top + 'px'; d.style.width = r.width + 'px'; d.style.height = r.height + 'px'; };
    let raf = 0;
    const tick = () => {
      const z = root.current;
      if (z) {
        put(z.querySelector('.ecz-up'), rectOf(up));
        put(z.querySelector('.ecz-on'), rectOf(l));
        z.querySelectorAll('.ecz-kid').forEach((d, i) => put(d, kids[i] ? visRect(kids[i]) : null));
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    // clicks on the zones never reach the site (its own mousedown / click handlers): window capture, before everyone else
    const W = DOC.defaultView || window;
    // a click on a zone picks it; a click anywhere else on the page (outside the active zone) = up to its container
    const zoneOf = (e) => { const t = e.target; return t && t.closest ? t.closest('.ecz [data-z]') : null; };
    const ours = (e) => (e.composedPath ? e.composedPath() : [e.target]).some((n) => n && n.nodeType === 1 && n.matches
      && n.matches('.ecm, .ecr, .ecm-toast, .ecm-light, #elitra-root, #elitra-console, [data-ec-draw], .ec-term-box'));
    const hit = (e) => e.button === 0 && !ours(e) && (zoneOf(e) || true);
    const eat = (e) => { if (hit(e)) { e.preventDefault(); e.stopImmediatePropagation(); } };
    const onClick = (e) => {
      if (!hit(e)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      const z = zoneOf(e), c = cb.current;
      if (!z) { if (c.upAt > c.sel) c.onLevel(c.upAt); return; }
      const v = z.getAttribute('data-z');
      if (v === 'up') { if (c.upAt > c.sel) c.onLevel(c.upAt); }
      else if (v.startsWith('k')) { const k = c.kids[Number(v.slice(1))]; if (k) c.onChild(k); }
    };
    for (const t of ['pointerdown', 'mousedown', 'mouseup', 'pointerup']) W.addEventListener(t, eat, true);
    W.addEventListener('click', onClick, true);
    return () => {
      cancelAnimationFrame(raf);
      for (const t of ['pointerdown', 'mousedown', 'mouseup', 'pointerup']) W.removeEventListener(t, eat, true);
      W.removeEventListener('click', onClick, true);
    };
  }, [l, up, kids]);
  if (!l) return null;
  return createPortal(
    <div className="ecz" ref={root}>
      {up ? <div className="ecz-up" data-z="up" title={'Сделать активной: ' + scopeLabel(up)}><span className="ecz-tag">↑ {scopeLabel(up)}</span></div> : null}
      <div className="ecz-on" data-z="on"><span className="ecz-tag">{scopeLabel(l)}</span></div>
      {kids.map((k, i) => <div key={i} className="ecz-kid" data-z={'k' + i} title={'Сделать активной: <' + outlineName(k) + '>'} style={{ animationDelay: Math.min(i, 20) * 12 + 'ms' }} />)}
    </div>, pageHost());
}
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

// text typed into the right-click menu: survives closing (the native browser menu, Escape) and a page reload (a console update
// reloads open pages; sessionStorage = this tab) until it is sent
const CTX_KEY = 'elitra-ctx-draft';
let CTX_DRAFT = (() => { try { return sessionStorage.getItem(CTX_KEY) || ''; } catch (_) { return ''; } })();
const ctxDraftSave = (v) => { CTX_DRAFT = v; try { if (v) sessionStorage.setItem(CTX_KEY, v); else sessionStorage.removeItem(CTX_KEY); } catch (_) { /* storage off */ } };
function Menu({ menu, s, draft, store, onClose, onNative, onDraft, elRef, onCenter, onDrawing }) {
  const [text, setTextState] = useState(CTX_DRAFT);
  const setText = (v) => { const n = typeof v === 'function' ? v(CTX_DRAFT) : v; ctxDraftSave(n); setTextState(n); };
  const [status, setStatus] = useState('');
  const [ctx, setCtx] = useState(menu.ctx || { levels: [], def: 0, parts: [], short: '' });  // a click on a sub-zone (ZonePicker) re-describes the page from that element
  const levels = ctx.levels;
  const [lvl, setLvlState] = useState(menu.ctx ? menu.ctx.def : 0);  // the scope: 0 = the word / the clicked element … last = the whole page (the slider shows it mirrored: page on the left)
  const setLvl = (v) => setLvlState((cur) => Math.max(0, Math.min(levels.length - 1, typeof v === 'function' ? v(cur) : v)));
  const scopeRef = useRef(null);
  useEffect(() => {  // the wheel over the slider row moves the slider, not the page (React's onWheel is passive: no preventDefault)
    const el = scopeRef.current;
    if (!el) return undefined;
    const onWheel = (e) => { if (!e.deltaY) return; e.preventDefault(); setLvl((v) => v + (e.deltaY < 0 ? 1 : -1)); };  // up = wider, down = narrower
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // ---- chat picker (any session; marked = the chat bound to THIS browser tab, else the one the console shows)
  const chatTabs = sessionTabs(s);
  const chatDef = (() => {
    const w = s.watcher;
    const byW = w ? chatTabs.find((t) => (t.kind === 'origin' ? (t.def ? w.id === '' : t.id === w.id) : false)) : null;
    return (byW || chatTabs.find((t) => t.on) || chatTabs[0] || {}).key || '';
  })();
  const [chatKey, setChatKey] = useState(chatDef);
  const chatSel = chatTabs.some((t) => t.key === chatKey) ? chatKey : chatDef;  // the picked chat vanished: back to the marked one
  const chatTab = chatTabs.find((t) => t.key === chatSel);
  const chatTarget = !chatTab ? undefined : chatTab.kind === 'origin' ? (chatTab.def ? { project: 'elitra' } : { origin: chatTab.id }) : chatTab.kind === 'project' ? { project: chatTab.id } : undefined;
  const [exec, setExecState] = useState(() => { try { const v = localStorage.getItem('elitra-exec'); return v === 'haiku' || v === 'sonnet' ? v : ''; } catch (_) { return ''; } });  // who does the task: '' = the session itself, else a NEW subagent of that model
  const setExec = (v) => { setExecState(v); try { localStorage.setItem('elitra-exec', v); } catch (_) { /* storage off */ } };
  const [sending, setSending] = useState(false);
  const inflight = useRef(false);  // one action = one message (Enter + click, key repeat)
  const [micOn, setMicOn] = useState(false);
  const [auto, setAuto] = useState(() => { try { return localStorage.getItem(AUTO) === '1'; } catch (_) { return false; } });
  const [pos, setPos] = useState({ left: menu.x, top: menu.y });
  const inputRef = useRef(null);
  const at = useAttach(store);
  // drawing: the window itself is the drawing tool (its tools in .ecm-draw, the sheet over the page under it); no region then: the message
  // is the text + the picture (screenshot + drawing + labels). Opened by the radial's «Рисовать», right Alt, or «Рисовать» here.
  const [drawing, setDrawingState] = useState(!!menu.draw);
  const setDrawing = (v) => { setDrawingState(v); if (onDrawing) onDrawing(v); };
  const [barEl, setBarEl] = useState(null);
  const drawApi = useRef(null);
  const [waitRegion, setWaitRegion] = useState(!!menu.pickFirst);  // «Регион» orb: hidden until the rectangle is drawn
  const [regionFull, setRegionFull] = useState(false);  // the region is blown up to the whole screen: this window steps aside (fades out)
  const [regionRect, setRegionRect] = useState(() => {  // the chosen region on the screen: the window goes beside it (menu.rect: the object's box, chosen from the start)
    const r = menu.rect;
    return r ? { left: r.x, top: r.y, right: r.x + r.w, bottom: r.y + r.h, width: r.w, height: r.h } : null;
  });
  const dragged = useRef(false);  // the user moved the window by its top bar: no more automatic placement
  const [dragging, setDragging] = useState(false);
  const dragDown = (e) => {
    // the whole window drags (its title strip, the frame, empty spots), not its controls
    if (e.button !== 0 || (e.target.closest && e.target.closest('button,select,input,textarea,label,a,[contenteditable],.ec-thumbs,.ecm-status'))) return;
    e.preventDefault();
    const el = elRef.current, sx = e.clientX, sy = e.clientY, l0 = pos.left, t0 = pos.top;
    const W = DOC.defaultView || window;
    setDragging(true);
    const mv = (ev) => { dragged.current = true; setPos({ left: l0 + ev.clientX - sx, top: t0 + ev.clientY - sy }); };
    const up = () => { setDragging(false); W.removeEventListener('pointermove', mv, true); W.removeEventListener('pointerup', up, true); };
    W.addEventListener('pointermove', mv, true); W.addEventListener('pointerup', up, true);
    if (el) el.style.setProperty('--eo-x', '50%');
  };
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
  const [glide, setGlide] = useState(false);  // after the first placement the window glides (CSS transition) when the region changes
  useLayoutEffect(() => {
    const el = elRef.current;
    if (!el || dragged.current) return;
    const w = el.offsetWidth, h = el.offsetHeight, vw = DOC.documentElement.clientWidth, vh = DOC.documentElement.clientHeight, G = 12, M = 8;
    const clampX = (x) => Math.max(M, Math.min(x, vw - w - M)), clampY = (y) => Math.max(M, Math.min(y, vh - h - M));
    // beside the selected region (the slider's level): right, left, below or above it, the side with the most room that fits
    const l = levels[lvl];
    // drawing: beside the clicked point (a 120 px box around it), so the window does not cover where you draw
    const r = drawing && regionRect ? regionRect
      : drawing ? { left: menu.x - 60, top: menu.y - 60, right: menu.x + 60, bottom: menu.y + 60, width: 120, height: 120 }
      : !l || l.kind === 'page' ? null : levelVis(l);
    let p = null;
    if (r && r.width && r.height) {
      const cy = clampY(r.top + r.height / 2 - h / 2), cx = clampX(r.left + r.width / 2 - w / 2);
      const sides = [
        { room: vw - r.right, fits: r.right + G + w + M <= vw, at: { left: r.right + G, top: cy } },
        { room: r.left, fits: r.left - G - w >= M, at: { left: r.left - G - w, top: cy } },
        { room: vh - r.bottom, fits: r.bottom + G + h + M <= vh, at: { left: cx, top: r.bottom + G } },
        { room: r.top, fits: r.top - G - h >= M, at: { left: cx, top: r.top - G - h } },
      ].filter((x) => x.fits).sort((a, b) => b.room - a.room);
      if (sides.length) p = sides[0].at;
    }
    if (!p) {  // the whole page or no room around the region: the centre of the prompt field lands on the cursor
      const box = el.getBoundingClientRect(), field = inputRef.current ? inputRef.current.getBoundingClientRect() : null;
      const dx = field ? field.left + field.width / 2 - box.left : 0, dy = field ? field.top + field.height / 2 - box.top : 0;
      p = { left: menu.x - dx, top: menu.y - dy };
    }
    const left = Math.round(clampX(p.left)), top = Math.round(clampY(p.top));
    const ox = regionRect ? regionRect.right : menu.x, oy = regionRect ? regionRect.bottom : menu.y;
    el.style.setProperty('--eo-x', (ox - left) + 'px');  // the macOS-like zoom grows out of the clicked point (or the region's corner)
    el.style.setProperty('--eo-y', (oy - top) + 'px');
    setPos({ left, top });
    if (onCenter) onCenter(left + w / 2, top + h / 2);  // the host's vignette glides to the window's centre
  }, [menu, elRef, lvl, ctx, drawing, barEl, regionRect, waitRegion]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => setGlide(true), 60); return () => clearTimeout(t); }, []);
  useEffect(() => { if (menu.draw && onDrawing) onDrawing(true); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    store.recHold(true);  // the always-listening mode pauses while this menu is open (the menu's own mic may dictate into its field)
    if (inputRef.current) inputRef.current.focus({ preventScroll: true });
    if (auto) micOnFn();
    return () => { if (stopMic.current) { stopMic.current(); stopMic.current = null; } store.recHold(false); };  // closing stops the mic
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const sendIt = async () => {
    if (inflight.current) return;
    const t = text.trim();
    const da = () => drawApi.current;
    const pic = drawing && da() && (!da().isEmpty() || da().hasRegion());  // a region alone (nothing drawn) still sends the pictures
    if (at.busy) { setStatus('⏳ фото ещё загружается…'); return; }
    if (!t && !at.ready && !pic) { if (inputRef.current) inputRef.current.focus(); return; }
    if (chatTabs.length && !chatTarget) { setStatus('✗ у этого чата нет канала: выберите другой'); return; }  // never fall back silently to another chat
    setStatus(pic ? '… снимаю страницу с рисунком' : '… отправка');
    inflight.current = true; setSending(true);
    try {
      const files = at.items.filter((i) => i.state === 'ok').map((i) => i.file);
      let body;
      if (drawing) {  // only the picture, no region
        let said = '';
        if (pic) {
          // the region's screenshot is taken in the background: wait for it (up to 20 s), compose() reads it
          for (let i = 0; i < 200 && da() && da().regionPending(); i++) { setStatus('… жду снимок региона'); await new Promise((r) => setTimeout(r, 100)); }
          if (da() && da().regionPending()) throw new Error('снимок региона ещё не готов: повторите отправку');
          setStatus('… снимаю страницу с рисунком');
          const hadRegion = da().hasRegion();  // after the wait: compose() below sees the same render
          const p = await da().compose();
          if (!p || !p.file) throw new Error('рисунок не получился');
          if (hadRegion && !p.overview) throw new Error('картинка 2 (вся страница с регионом) не получилась: очистите регион и выберите заново');
          setStatus('… отправка');
          const up = await store.upload(p.file);
          if (!up || !up.file) throw new Error((up && up.error) || 'рисунок не загрузился');
          files.push(up.file);
          said = p.text;
          if (p.overview) {  // a region: picture 2 = the whole page with the region marked and an arrow at it
            const up2 = await store.upload(p.overview);
            if (!up2 || !up2.file) throw new Error((up2 && up2.error) || 'картинка 2 не загрузилась');
            files.push(up2.file); said += '\n(картинка 2: вся страница, регион закрашен красным и показан стрелкой — где он находится на странице)';
          }
        }
        body = [t, said, menu.label ? '[предмет: ' + menu.label + ']' : ''].filter(Boolean).join('\n') + '\n\n[рисунок на ' + location.href + ']';
      } else body = t + '\n\n[ПКМ на ' + location.href + ']\n' + ctxFull(ctx, levels[lvl]);
      if (exec) body = '[исполнитель: новый подагент ' + exec + ']\n' + body;  // the receiving session starts a new subagent (PROTOCOL.md)
      await store.sendContext(body, files, chatTarget);
      at.take();
      micOffFn();
      ctxDraftSave('');
      setStatus('✓ отправлено Claude');
      setTimeout(() => onClose(menu.id), 700);
    } catch (e) { inflight.current = false; setSending(false); setStatus('✗ не отправлено: ' + String((e && e.message) || e)); }  // after success it stays locked until the menu closes
  };
  return (<>
    {createPortal(
    <div className={'ecm' + (waitRegion ? ' ecm-wait' : regionFull ? '' : ' ecm-in') + (glide && !dragging && !waitRegion ? ' ecm-glide' : '') + (drawing ? ' ecm-drawing' : '') + (regionFull ? ' ecm-away' : '') + (menu.leaving ? ' ecm-leave' : '')} ref={elRef} style={pos} onPointerDown={drawing ? dragDown : undefined} onPaste={at.onPaste} onDragOver={at.onDragOver} onDrop={at.onDrop}
      onKeyDown={(e) => {
        e.stopPropagation();  // keep the site's keyboard shortcuts out
        if (e.key === 'Escape') onClose(menu.id);
        else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); sendIt(); }
      }}>
      <div className="ecm-top">
        {drawing ? <div className="ecm-title" title="Тянуть окно за эту полосу">🖌 Рисунок<span className="ecm-hint">рисуй и пиши прямо на странице</span></div>
          : <button className="ecm-item" onClick={onNative}>🖱 Меню браузера<span className="ecm-hint">ПКМ рядом · Shift+ПКМ</span></button>}
        {drawing ? <button className="ecm-clear" title="Очистить: текст, рисунок, надписи и регион" onClick={() => {
          setText(''); at.take(); if (drawApi.current) drawApi.current.clear(); setStatus('');
          if (inputRef.current) inputRef.current.focus({ preventScroll: true });
        }}>Очистить</button> : null}
        <button className="ecm-close" title="Закрыть (Esc) — набранный текст сохранится" aria-label="Закрыть" onClick={() => onClose(menu.id)}>✕</button>
      </div>
      {drawing ? <div className="ecm-draw" ref={setBarEl} /> : null}
      {draft && !drawing ? (
        <>
          <button className="ecm-item" onClick={() => onDraft(true)}>💾 Сохранить навсегда<span className="ecm-hint">правку вида сайта</span></button>
          <button className="ecm-item" onClick={() => onDraft(false)}>↩ Отменить правку</button>
        </>
      ) : null}
      <div className="ecm-sep" />
      {ctx.short && !drawing ? <div className="ecm-ctx" title={ctx.parts.join('\n')}>{ctx.short}</div> : null}
      {levels.length > 1 && !drawing ? (
        <div className="ecm-scope" ref={scopeRef} title="О чём сообщение: колесо мыши или стрелки ← → на ползунке">
          <span className="ecm-scope-end">страница</span>
          <input type="range" className="ecm-range" min={0} max={levels.length - 1} step={1} value={levels.length - 1 - lvl}
            onChange={(e) => setLvl(levels.length - 1 - Number(e.target.value))} aria-label="Область: вся страница, родители, элемент, слово" />
          <span className="ecm-scope-end">{levels[0].kind === 'word' ? 'слово' : 'элемент'}</span>
          <div className="ecm-scope-l">{scopeLabel(levels[lvl])}</div>
        </div>
      ) : null}
      {chatTabs.length > 0 ? (
        <label className="ecm-chat" title="Чат Claude, которому уйдёт сообщение. Отмечен тот, что привязан к этой вкладке сайта">
          <span>Чат</span>
          <select value={chatSel} onChange={(e) => setChatKey(e.target.value)} aria-label="Чат Claude для этого сообщения">
            {chatTabs.map((t) => <option key={t.key} value={t.key}>{(t.key === chatDef ? '● ' : '') + t.label + (t.live ? '' : ' (не запущена)')}</option>)}
          </select>
        </label>
      ) : null}
      <label className="ecm-chat" title="Кто выполнит задачу: сама сессия или новый подагент нужной модели">
        <span>Исполнитель</span>
        <select value={exec} onChange={(e) => setExec(e.target.value)} aria-label="Исполнитель задачи">
          <option value="">Сам</option>
          <option value="haiku">Агент Haiku</option>
          <option value="sonnet">Агент Sonnet</option>
        </select>
      </label>
      <Thumbs at={at} />
      <textarea className="ecm-input" ref={inputRef} value={text} onChange={(e) => setText(e.target.value)}
        placeholder={drawing ? 'Что сделать по рисунку? Enter — отправить Claude' : 'Что сделать с этим? Enter — отправить Claude'} />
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
        {drawing ? null : <IconBtn icon="draw" label="Рисовать" title="Рисовать прямо здесь: окно станет рисовалкой, уйдёт текст + картинка (без региона)" onClick={() => setDrawing(true)} />}
        <IconBtn icon="send" label="Отправить" title="Отправить Claude (Enter)" className="ecm-primary" onClick={sendIt} disabled={at.busy || sending} />
        <input ref={at.inputRef} type="file" accept="image/*" multiple hidden onChange={at.onPick} />
      </div>
      <div className="ecm-status">{status}</div>
    </div>,
    pageHost(),
    )}
    {levels.length && !drawing && !menu.leaving ? (
      <ZonePicker levels={levels} sel={lvl} onLevel={setLvl}
        onChild={(k) => {
          const r = k.getBoundingClientRect(), c = describe(k, r.left + r.width / 2, r.top + r.height / 2);
          const i = c.levels.findIndex((x) => x.kind === 'el' && x.el === k);
          setCtx(c); setLvlState(i >= 0 ? i : c.def);
        }} />
    ) : null}
    {drawing && barEl ? <DrawOverlay embedded barHost={barEl} apiRef={drawApi} store={store} host={pageHost()} onClose={() => onClose(menu.id)} startPicking={!!menu.pickFirst} startRect={menu.rect || undefined} onFull={setRegionFull}
      onEsc={() => { if (!text.trim() && !at.items.length && (!drawApi.current || drawApi.current.isEmpty())) onClose(menu.id); }}
      onPicked={(r) => {
        if (r) {
          if (waitRegion) { setGlide(false); setTimeout(() => setGlide(true), 400); }  // revealed: it pops up beside the region, no flight from its hidden spot
          setRegionRect({ left: r.x, top: r.y, right: r.x + r.w, bottom: r.y + r.h, width: r.w, height: r.h }); setWaitRegion(false);
        }
        else if (waitRegion) onClose(menu.id);  // Esc before any region: nothing to draw on, the whole thing goes
      }} /> : null}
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
  const [vc, setVc] = useState({ x: 0, y: 0, drawing: false });  // the prompt window's centre (the vignette's), its pen overlay is open
  const popKey = useRef('');  // the radial button that was pressed: it pops while the menu folds
  const close = useCallback((id) => {
    if (id != null && (!cur.current || cur.current.id !== id)) return;
    const m = cur.current;
    cur.current = null;
    if (m) guardClicks(700);
    if (m) {  // the prompt window shrinks back into the clicked point (macOS-like); the radial menu folds back in, its pressed button pops
      const pop = popKey.current; popKey.current = '';
      setMenu({ ...m, leaving: true, pop });
      // an outside press keeps the padlock layer 0.7 s (it deflates, the site's hover effects stay off until then = the click guard)
      setTimeout(() => setMenu((x) => (x && x.id === m.id && x.leaving ? null : x)), m.radial ? (pop ? 360 : 700) : 190);
    } else setMenu(null);
  }, []);
  useEffect(() => {
    const inside = (t) => !!(elRef.current && elRef.current.contains(t));
    const onContext = (e) => {
      // a page object with its own menu (ElitraMenu, page script elitra-menu): data-elitra-nomenu on it or an ancestor = not ours
      if ((e.composedPath ? e.composedPath() : [e.target]).some((n) => n && n.nodeType === 1 && n.hasAttribute && n.hasAttribute('data-elitra-nomenu'))) return;
      if (e.target && e.target.closest && e.target.closest('[data-ec-draw]')) return;  // drawing over the page: the overlay handles it, the window stays
      if (e.target && e.target.closest && e.target.closest('.ec-term-box')) return;  // a terminal: the browser's menu (copy / paste)
      if (!store.getState().connected) return;  // writing to Claude works from every tab, bound or not (the binding is only about the tab's events)
      if (cur.current && inside(e.target) && e.target.closest && e.target.closest('textarea,input')) return;  // our own text field (paste…): the browser's menu, ours stays
      if (cur.current) {
        // right-click again within 100 px of the last one (or Shift+right-click): the browser's menu opens and ours goes away
        // (the typed text stays as a draft); farther away: ours reopens at the new spot
        // right-click again: near (or on ours) only closes ours, the browser's menu stays shut (asked); Shift+right-click = the browser's menu
        const far = !inside(e.target) && Math.hypot(e.clientX - cur.current.x, e.clientY - cur.current.y) > 100;
        if (e.shiftKey) { close(); return; }
        if (!far) { e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
      } else if (e.shiftKey || Date.now() < bypass.current) { bypass.current = 0; return; }
      e.preventDefault();
      e.stopImmediatePropagation();  // the site's own right-click menu (Gmail rows…) must not open under ours
      // first the 4-petal radial menu (ui Radial below); its bottom petal opens the prompt menu at the same spot
      cur.current = { id: ++idSeq.current, x: e.clientX, y: e.clientY, ctx: describe(e.target, e.clientX, e.clientY), radial: true };
      setMenu(cur.current);
    };
    const onDown = (e) => {
      if (!cur.current || inside(e.target) || (e.target.closest && e.target.closest('[data-ec-draw], .ecz')) || e.button !== 0) return;
      if (!cur.current.radial) return;  // the prompt window: an outside click = up to the container (ZonePicker); it closes by ✕ / Esc / right-click
      e.preventDefault(); e.stopImmediatePropagation();  // anywhere but the 4 buttons closes the radial menu (close() guards the clicks after it)
      close();
    };
    // Esc with our menu open (radial, prompt, region pick, drawing) closes it and goes NO further (asked 2026-12-12): window capture,
    // registered at console start, so it runs before a page's / scene's own window-capture Esc (the YouTube cinema closing itself…)
    const onKey = (e) => { if (cur.current && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
    // right Alt, the console's «Рисовать» (App: elitra-draw-window): the drawing window at the pointer; again = close it
    const last = { x: innerWidth / 2, y: innerHeight / 2 };
    const onMove = (e) => { last.x = e.clientX; last.y = e.clientY; };
    const onDrawWin = (e) => {
      if (cur.current && cur.current.draw) { close(); return; }
      if (!store.getState().connected) return;
      const pickFirst = !!(e && e.detail && e.detail.region === true);  // right Alt: choose a region first
      // detail.rect {x, y, w, h}: a page object's box (ElitraMenu «Промпт»): the region is already chosen, no mouse; detail.label: «[предмет: …]» in the message
      const d = (e && e.detail) || {}, rc = d.rect && d.rect.w > 0 && d.rect.h > 0 ? { x: +d.rect.x, y: +d.rect.y, w: +d.rect.w, h: +d.rect.h } : null;
      cur.current = { id: ++idSeq.current, x: rc ? rc.x + rc.w / 2 : last.x, y: rc ? rc.y + rc.h / 2 : last.y, ctx: null, radial: false, draw: true, pickFirst: pickFirst && !rc, rect: rc, label: String(d.label || '').slice(0, 80) };
      setVc((v) => ({ ...v, drawing: true }));
      setMenu(cur.current);
    };
    document.addEventListener('elitra-draw-window', onDrawWin);
    const WIN = DOC.defaultView || window;  // window capture runs before the site's own document / element listeners
    WIN.addEventListener('contextmenu', onContext, true);
    WIN.addEventListener('pointermove', onMove, { capture: true, passive: true });
    DOC.addEventListener('mousedown', onDown, true);
    WIN.addEventListener('keydown', onKey, true);
    return () => {
      WIN.removeEventListener('contextmenu', onContext, true);
      WIN.removeEventListener('pointermove', onMove, { capture: true, passive: true });
      document.removeEventListener('elitra-draw-window', onDrawWin);
      DOC.removeEventListener('mousedown', onDown, true);
      WIN.removeEventListener('keydown', onKey, true);
      clearTimeout(toastTimer.current);
    };
  }, [close]);
  const pick = useCallback((k) => {
    const m = cur.current;
    if (!m) return;
    if (k === 'prompt') { const a = radialAt(m); setVc({ x: a.x, y: a.y, drawing: false }); cur.current = { ...m, id: ++idSeq.current, radial: false }; setMenu(cur.current); return; }
    if (k === 'draw' || k === 'region') {  // region: the rectangle first, the window shows up beside it after
      setVc((v) => ({ ...v, drawing: true })); cur.current = { ...m, id: ++idSeq.current, radial: false, draw: true, pickFirst: k === 'region' }; setMenu(cur.current); return;
    }
    popKey.current = k;
    close();
    // the actions live elsewhere: the console window in browser/mount.js, the mover page script
    document.dispatchEvent(new CustomEvent(k === 'move' ? 'elitra-mover' : 'elitra-console-toggle'));
  }, [close]);
  return (
    <>
      {menu && !(menu.radial ? false : vc.drawing) ? (
        <Vignette x={menu.radial ? radialAt(menu).x : vc.x} y={menu.radial ? radialAt(menu).y : vc.y} block={!!menu.radial}
          leaving={menu.leaving} press={menu.radial && menu.leaving && !menu.pop} />
      ) : null}
      {menu && menu.radial ? <Radial key={menu.id} menu={menu} elRef={elRef} onPick={pick} onClose={() => close()}
        consoleOpen={!!(store.isShown ? store.isShown() : false)} /> : menu ? (
        <Menu key={menu.id} menu={menu} s={s} draft={s.draft} store={store} elRef={elRef} onClose={close}
          onCenter={(x, y) => setVc((v) => (v.x === x && v.y === y ? v : { ...v, x, y }))} onDrawing={(d) => setVc((v) => ({ ...v, drawing: d }))}
          onNative={() => { close(); bypass.current = Date.now() + 8000; showToast('Нажмите правую кнопку ещё раз — откроется меню браузера'); }}
          onDraft={(keep) => { close(); store.siteDraft(keep).then(showToast); }} />
      ) : null}
      {toast ? createPortal(<div className="ecm-toast">{toast}</div>, pageHost()) : null}
    </>
  );
}

// After a right-click menu closes, 0.7 s of page clicks (double click included) go nowhere: the click that closed it, or a second
// one right after, must not open a mail / follow a link underneath. Our own console / menus stay clickable.
let CLICK_GUARD = 0;
function guardClicks(ms = 700) {
  const W = DOC.defaultView || window;
  const until = Date.now() + ms;
  if (CLICK_GUARD > Date.now()) { CLICK_GUARD = until; return; }  // already guarding: just extend
  CLICK_GUARD = until;
  const ours = (e) => (e.composedPath ? e.composedPath() : [e.target]).some((n) => n && n.nodeType === 1 && n.matches
    && n.matches('.ecm, .ecr, .ecz, .ecm-toast, .ecm-light, #elitra-root, #elitra-console, [data-ec-draw]'));
  const types = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick'];
  const eat = (e) => { if (Date.now() < CLICK_GUARD && e.button === 0 && !ours(e)) { e.preventDefault(); e.stopImmediatePropagation(); } };
  for (const t of types) W.addEventListener(t, eat, true);
  const stop = () => { if (Date.now() < CLICK_GUARD) { setTimeout(stop, CLICK_GUARD - Date.now() + 5); return; } for (const t of types) W.removeEventListener(t, eat, true); };
  setTimeout(stop, ms + 5);
}

// The dim around an open menu: transparent next to it, darker farther away (not much), fades in / out; follows the window's centre.
// block: it also covers the page (radial menu): no hover effects of the site underneath, a padlock cursor; a click on it closes the menu
function Vignette({ x, y, leaving, block, press }) {
  return createPortal(<div className={'ecv' + (block ? ' ecv-block' : '') + (press ? ' ecv-press' : '') + (leaving ? ' ecv-out' : '')} style={{ '--vx': Math.round(x) + 'px', '--vy': Math.round(y) + 'px' }} />, pageHost());
}

// The right-click radial menu: 4 round Windows 7 (Aero) style buttons in a cross around the cursor (arrow keys pick them too, Esc and
// the centre close).
// the orbs' glyphs: small filled pictures on a 24x24 grid (drawn 30 px wide on the orb)
const W = '#fff';
const GLYPH = {
  move: (  // four arrows
    <g>
      <path d="M12 6v12 M6 12h12" stroke={W} strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <path d="M12 1.2l4.1 4.6H7.9z M12 22.8l4.1-4.6H7.9z M1.2 12l4.6-4.1v8.2z M22.8 12l-4.6-4.1v8.2z" fill={W} stroke={W} strokeWidth=".8" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="2.2" fill={W} />
    </g>
  ),
  draw: (  // a paintbrush with a wet tip
    <g>
      <path d="M13.6 10.4L20.6 3.4" stroke="#ffe0a8" strokeWidth="3.6" strokeLinecap="round" />
      <path d="M13.6 10.4L20.6 3.4" stroke="#b86a2a" strokeWidth="1" strokeLinecap="round" opacity=".55" />
      <path d="M11 13l3-3" stroke="#e4e7f0" strokeWidth="4.8" />
      <path d="M11 13l3-3" stroke="#8d93a6" strokeWidth="1.2" />
      <path d="M11.6 12.4c-2.6-1.6-6-.2-6.6 3.4-.3 1.9-1.2 3-2.6 3.9 3.6.9 7.8.3 9.6-2.6.9-1.5 1-3.2-.4-4.7z" fill={W} stroke="#6e0d50" strokeWidth=".9" strokeLinejoin="round" />
      <path d="M5.6 17.2c.9-.2 1.9-.8 2.6-1.8" stroke="#ff7ad0" strokeWidth="1.4" strokeLinecap="round" fill="none" />
    </g>
  ),
  prompt: (  // a talking head
    <g>
      <path d="M9.4 2.6C5.4 2.6 2.6 5.6 2.6 9.3c0 2 .7 3.3 1.3 4.4.5 1 .4 2 .1 3.1L3.2 21h6.9v-2.8h1.7c1.3 0 2.2-1 2.2-2.2v-2.3l1.7-.5c.5-.1.6-.6.3-1L14.2 9.6C14 5.4 12.4 2.6 9.4 2.6z" fill={W} />
      <circle cx="9.6" cy="8.6" r="1.2" fill="#1c6e1c" />
      <path d="M17.2 8.6a4.6 4.6 0 0 1 0 6.6 M20 5.8a8.6 8.6 0 0 1 0 12.2" stroke={W} strokeWidth="2.2" strokeLinecap="round" fill="none" />
    </g>
  ),
  region: (  // a crop frame over a picture: choose a region first
    <g>
      <rect x="5.6" y="5.6" width="12.8" height="12.8" rx="1.2" fill="#ffffff2e" stroke={W} strokeWidth="1.6" strokeDasharray="2.6 2" />
      <path d="M2 6.4V2h4.4 M17.6 2H22v4.4 M22 17.6V22h-4.4 M6.4 22H2v-4.4" stroke={W} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M8 16l2.8-3.4 2 2.2 1.6-1.8L17 16z" fill={W} />
      <circle cx="14.4" cy="9.4" r="1.4" fill={W} />
    </g>
  ),
  console: (  // a terminal window: title bar, dark screen, green prompt
    <g>
      <rect x="2.2" y="3.6" width="19.6" height="16.8" rx="2.6" fill="#141a26" stroke={W} strokeWidth="1.6" />
      <path d="M3 7.6h18" stroke={W} strokeWidth="1.2" />
      <circle cx="5.4" cy="5.7" r=".9" fill="#ff5f57" /><circle cx="8" cy="5.7" r=".9" fill="#febc2e" /><circle cx="10.6" cy="5.7" r=".9" fill="#28c840" />
      <path d="M5.6 11l3 2.6-3 2.6" stroke="#5dff7a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M11 16.6h6" stroke="#5dff7a" strokeWidth="2" strokeLinecap="round" />
    </g>
  ),
};
const CONSOLE_OFF = ['#d5dde8', '#6a7a92', '#36404f'];  // the console orb while the console is closed: slate (open = bright blue)
const PETALS = [  // c: the orb's light / dark / rim colour; no captions: draw on top, move right, region below, console left
  { k: 'draw', label: 'Рисовать', tip: 'Рисовать, писать на странице и отправить Claude (правый Alt)', a: -90, key: 'ArrowUp', c: ['#ff9be4', '#d1239f', '#86105f'] },
  { k: 'move', label: 'Двигать', tip: 'Двигать куски страницы (F2)', a: 0, key: 'ArrowRight', c: ['#ffd27a', '#f07c00', '#a85400'] },
  { k: 'region', label: 'Регион', tip: 'Сначала обвести регион, потом окно рисования', a: 90, key: 'ArrowDown', c: ['#a3f08f', '#2a9d2a', '#16641a'] },
  { k: 'console', label: 'Консоль', tip: 'Открыть / свернуть консоль (правый Ctrl)', a: 180, key: 'ArrowLeft', c: ['#9fd8ff', '#1f6fd1', '#123f80'] },
];
const ORB_R = 28, ORB_GAP = 3, ORB_D = Math.round((2 * ORB_R + ORB_GAP) / Math.SQRT2), ORB_S = ORB_D + ORB_R + 34;  // orb radius, gap between neighbours, centre distance, half box
const radialAt = (m) => ({ x: Math.min(Math.max(m.x, ORB_S), innerWidth - ORB_S), y: Math.min(Math.max(m.y, ORB_S), innerHeight - ORB_S) });  // all on screen
function Radial({ menu, elRef, onPick, onClose, consoleOpen }) {
  // 4 glossy Aero orbs in a cross (top / right / bottom / left) on one radius around the cursor, 3 px between neighbours; the centre closes
  const { x: cx, y: cy } = radialAt(menu);
  useEffect(() => {
    if (menu.leaving) return undefined;
    const onKey = (e) => {
      const p = PETALS.find((x) => x.key === e.key);
      if (!p) return;
      e.preventDefault(); e.stopPropagation();
      onPick(p.k);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onPick, menu.leaving]);
  const S = ORB_S;
  const petals = PETALS.map((p) => (p.k !== 'console' ? p : consoleOpen
    ? { ...p, label: 'Свернуть', tip: 'Консоль открыта: свернуть её (правый Ctrl)' }
    : { ...p, c: CONSOLE_OFF, label: 'Консоль', tip: 'Консоль закрыта: открыть её (правый Ctrl)' }));
  return (<>
    {createPortal(
    <div className={'ecr' + (menu.leaving ? ' ecr-leave' : '')} ref={elRef} style={{ left: cx, top: cy }} onContextMenu={(e) => e.preventDefault()}>
      <svg className="ecr-ring" data-con={consoleOpen ? 'on' : 'off'} width={S * 2} height={S * 2} viewBox={`${-S} ${-S} ${S * 2} ${S * 2}`} style={{ left: -S, top: -S }}>
        <defs>
          {petals.map((p) => (
            <radialGradient key={p.k} id={'ecr-b-' + p.k} cx=".5" cy=".28" r=".8">
              <stop offset="0" stopColor={p.c[0]} /><stop offset=".55" stopColor={p.c[1]} /><stop offset="1" stopColor={p.c[2]} />
            </radialGradient>
          ))}
          <linearGradient id="ecr-gl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".75" /><stop offset="1" stopColor="#fff" stopOpacity=".05" /></linearGradient>
        </defs>
        <g className="ecr-mid" onClick={(e) => { e.stopPropagation(); onClose(); }}>
          <circle r={ORB_D - ORB_R - 1.5} />
          <path d="M-3.5 -3.5L3.5 3.5M3.5 -3.5L-3.5 3.5" />
        </g>
        {petals.map((p, i) => {
          const t = (p.a * Math.PI) / 180, x = Math.round(ORB_D * Math.cos(t)), y = Math.round(ORB_D * Math.sin(t));
          return (
            <g key={p.k} className={'ecr-seg' + (menu.pop === p.k ? ' ecr-popped' : '')} role="button" tabIndex={0} aria-label={p.label} style={{ '--i': i }}
              onClick={(e) => { e.stopPropagation(); onPick(p.k); }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(p.k); } }}>
              <g className="ecr-orb" transform={`translate(${x} ${y})`}>
                <g className="ecr-orb-in">
                  <circle className="ecr-face" r={ORB_R} fill={`url(#ecr-b-${p.k})`} stroke={p.c[2]} />
                  <circle r={ORB_R - 1.5} fill="none" stroke="rgba(255,255,255,.55)" />
                  <ellipse cx="0" cy={-ORB_R * 0.45} rx={ORB_R * 0.72} ry={ORB_R * 0.42} fill="url(#ecr-gl)" />
                  <g className="ecr-glyph" transform="translate(-15.6 -15.6) scale(1.3)">{GLYPH[p.k]}</g>
                </g>
                {menu.pop === p.k ? (  // the pop: a ring and sparks flying out
                  <g className="ecr-burst">
                    <circle className="ecr-ring2" r={ORB_R} stroke={p.c[1]} />
                    {Array.from({ length: 10 }, (_, j) => {
                      const t2 = (j / 10) * Math.PI * 2, d = ORB_R + 22 + (j % 3) * 7;
                      return <circle key={j} className="ecr-spark" r={j % 2 ? 2.6 : 3.6} fill={j % 3 ? p.c[0] : p.c[1]}
                        style={{ '--dx': (Math.cos(t2) * d).toFixed(1) + 'px', '--dy': (Math.sin(t2) * d).toFixed(1) + 'px' }} />;
                    })}
                  </g>
                ) : null}
              </g>
            </g>
          );
        })}
      </svg>
    </div>, pageHost())}
  </>);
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
  // host sessions without an origin that get a tab: running ones, lost ones (to continue) and the ones that ended lately. One
  // folder = one tab (asked 2026-12-11, «двойная консоль после выключения»): of the ended ones only the newest per folder, none
  // when that folder still has a running session; and a project whose folder has such a tab is not shown again as a project tab
  const now = Date.now();
  const runFolders = new Set([...liveCwd, ...terms.filter((t) => t.state !== 'dead').map((t) => normPath(t.folder))]);
  const newestEnded = new Map();
  for (const t of terms) {
    if (t.origin || t.state !== 'dead') continue;
    const k = normPath(t.folder), b = newestEnded.get(k);
    if (!b || (t.exitedAt || t.created || 0) > (b.exitedAt || b.created || 0)) newestEnded.set(k, t);
  }
  const termShown = terms.filter((t) => {
    if (t.origin) return false;
    if (ownTab && viewT.id === t.id) return true;
    if (t.state !== 'dead') return true;
    if (!(t.lost || (t.exitedAt && now - t.exitedAt < 30 * 60000))) return false;
    const k = normPath(t.folder);
    return newestEnded.get(k) === t && !runFolders.has(k);
  });
  const termFolders = new Set(termShown.map((t) => normPath(t.folder)));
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
    if (!on && (liveCwd.has(normPath(p.path)) || termFolders.has(normPath(p.path)))) continue;  // its session (or its terminal) is already a tab of its own
    const base = baseName(p.path) || p.name;
    tabs.push({ key: 'p:' + p.id, kind: 'project', id: p.id, on, live: !!p.listening, base, own: p.label || '', label: p.label || base, act: 0,
      tip: 'проект ' + p.name + '\n' + p.path + (p.has_session ? (p.listening ? '\nClaude слушает' : '\nClaude не слушает') : '\nсессия запускается…') });
  }
  for (const t of termShown) {  // host sessions without an origin (chosen above)
    const on = ownTab && viewT.id === t.id;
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

// the saved order of the tabs (prefs `order`, shared by every browser tab): a list of t.key; unknown keys are ignored, tabs not in it go last
function applyOrder(tabs, order) {
  if (!Array.isArray(order) || !order.length) return tabs;
  const idx = new Map(order.map((k, i) => [k, i]));
  return tabs.map((t, i) => ({ t, i })).sort((a, b) => {
    const x = idx.has(a.t.key) ? idx.get(a.t.key) : Infinity, y = idx.has(b.t.key) ? idx.get(b.t.key) : Infinity;
    return x === y ? a.i - b.i : x - y;
  }).map((e) => e.t);
}
const ORDER_LS = 'elitra-tab-order';
const orderLoad = () => { try { const v = JSON.parse(localStorage.getItem(ORDER_LS) || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; } };

function SessionTabs({ s, store }) {
  const [adding, setAdding] = useState(false);
  const [seen, setSeen] = useState(seenLoad);
  const rowRef = useRef(null);
  // order: dropped here at once (ord), then it comes back through the shared prefs (every browser tab); without prefs: localStorage
  const [ord, setOrd] = useState(null);
  const [localOrd, setLocalOrd] = useState(orderLoad);
  const ordPref = s.cprefs ? s.cprefs.order : undefined;
  const ordSig = JSON.stringify(ordPref === undefined ? null : ordPref);
  useEffect(() => { setOrd(null); }, [ordSig]);
  const tabs = applyOrder(sessionTabs(s), ord || (Array.isArray(ordPref) ? ordPref : s.cprefs ? null : localOrd));
  const cur = tabs.find((t) => t.on);
  const tabsRef = useRef(tabs); tabsRef.current = tabs;
  const saveOrder = (keys) => {
    const next = [...keys, ...tabsRef.current.map((t) => t.key).filter((k) => !keys.includes(k))];  // (all of them)
    const known = Array.isArray(ordPref) ? ordPref : localOrd;
    const full = [...next, ...known.filter((k) => !next.includes(k))].slice(0, 60);  // places of tabs that are away for now are kept
    setOrd(full);
    if (store.prefs) store.prefs.set({ order: full }); else { setLocalOrd(full); try { localStorage.setItem(ORDER_LS, JSON.stringify(full)); } catch (_) { /* storage off */ } }
  };
  const moveTab = (key, d) => {
    const keys = tabsRef.current.map((t) => t.key), i = keys.indexOf(key), j = i + d;
    if (i < 0 || j < 0 || j >= keys.length) return;
    keys.splice(j, 0, keys.splice(i, 1)[0]);
    refocus.current = key;
    saveOrder(keys);
  };
  // dragging a tab sideways (pointer events, mouse / pen; touch keeps scrolling the row): after 5 px the tab follows the pointer and a
  // marker shows where it lands; near the edges the row scrolls. The click / double click that ends the drag is swallowed.
  const [dropMark, setDropMark] = useState(null);  // {key, side: 'l'|'r'}
  const dragRef = useRef(null);
  const swallow = useRef(false);
  const dropAt = (d) => {  // index among the other tabs where the pointer is, and the marker for it
    const row = rowRef.current;
    const others = [...row.querySelectorAll(':scope > .ec-stab[data-tab]')].filter((b) => b.dataset.tab !== d.key);
    let n = 0;
    for (const b of others) { const r = b.getBoundingClientRect(); if (r.left + r.width / 2 < d.x) n++; else break; }
    const keys = tabsRef.current.map((t) => t.key), from = keys.indexOf(d.key);
    d.to = n;
    if (n === from || !others.length) return null;
    return n < others.length ? { key: others[n].dataset.tab, side: 'l' } : { key: others[others.length - 1].dataset.tab, side: 'r' };
  };
  const dragPaint = (d) => {
    const row = rowRef.current;
    d.el.style.transform = 'translateX(' + (d.x - d.x0 + row.scrollLeft - d.sl0) + 'px)';
    const m = dropAt(d);
    setDropMark((o) => (o && m && o.key === m.key && o.side === m.side) || (!o && !m) ? o : m);
  };
  const dragTick = () => {
    const d = dragRef.current;
    if (!d || !d.on) return;
    const row = rowRef.current, r = row.getBoundingClientRect(), edge = 36;
    const v = d.x < r.left + edge ? -Math.ceil((r.left + edge - d.x) / 4) : d.x > r.right - edge ? Math.ceil((d.x - (r.right - edge)) / 4) : 0;
    if (v) { const b = row.scrollLeft; row.scrollLeft += v; if (row.scrollLeft !== b) dragPaint(d); }
    d.raf = requestAnimationFrame(dragTick);
  };
  const dragEnd = (commit) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    cancelAnimationFrame(d.raf);
    try { d.el.releasePointerCapture(d.id); } catch (_) { /* already released */ }
    d.el.style.transform = ''; d.el.style.zIndex = ''; d.el.classList.remove('ec-dragging');
    setDropMark(null);
    if (!d.on) return;
    swallow.current = true; setTimeout(() => { swallow.current = false; }, 0);
    if (!commit) return;
    const keys = tabsRef.current.map((t) => t.key).filter((k) => k !== d.key);
    keys.splice(d.to, 0, d.key);
    if (keys.join('|') !== tabsRef.current.map((t) => t.key).join('|')) saveOrder(keys);
  };
  const dragDown = (e, t) => {
    if (e.button !== 0 || e.pointerType === 'touch' || e.target.closest('.ec-stab-s, .ec-tmode, .ec-stab-r, .ec-stab-x')) return;
    dragRef.current = { key: t.key, el: e.currentTarget, id: e.pointerId, x0: e.clientX, x: e.clientX, sl0: rowRef.current.scrollLeft, on: false, to: 0, raf: 0 };
  };
  const dragMove = (e) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.id) return;
    d.x = e.clientX;
    if (!d.on) {
      if (Math.abs(d.x - d.x0) < 5) return;
      d.on = true;
      try { d.el.setPointerCapture(d.id); } catch (_) { /* gone */ }
      d.el.classList.add('ec-dragging'); d.el.style.zIndex = '5';
      d.raf = requestAnimationFrame(dragTick);
    }
    dragPaint(d);
  };
  useEffect(() => () => { const d = dragRef.current; if (d) { cancelAnimationFrame(d.raf); dragRef.current = null; } }, []);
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
  // a session run by the host: terminal or chat, per tab (s.termChat), switched by the mode button of the controls at the right
  const termShown = (t) => !!t.term && !(s.termChat || []).includes(t.term.id);
  const pick = (t) => {
    if (t.kind === 'term') { store.setTermView(t.id); return; }
    if (t.on) return;  // chat / terminal: the mode button at the right (per tab), not a click on the tab (asked 2026-12-11)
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
          const mode = t.term && t.kind === 'origin' ? (termShown(t) ? 'term' : 'chat') : '';
          return (
            <button key={t.key} role="tab" aria-selected={t.on} className={'ec-stab' + (t.on ? ' on' : '') + (t.live ? ' live' : ' off') + (wait ? ' ec-stab-wait' : '') + (dropMark && dropMark.key === t.key ? ' ec-drop-' + dropMark.side : '')} data-tab={t.key}
              title={t.tip + (unread ? '\nесть новое' : '') + (mode ? '\nсейчас: ' + (mode === 'chat' ? 'чат' : 'терминал') : '')
                + (t.kind === 'term' ? '' : '\nдвойной щелчок или F2 — переименовать') + '\nперетащить или Alt+Shift+←/→ — переставить'} onClick={() => { if (!swallow.current) pick(t); }}
              onPointerDown={(e) => dragDown(e, t)} onPointerMove={dragMove} onPointerUp={() => dragEnd(true)} onPointerCancel={() => dragEnd(false)} onLostPointerCapture={() => { if (dragRef.current && dragRef.current.on) dragEnd(true); }}
              onDoubleClick={() => { if (t.kind !== 'term' && !swallow.current) startEdit(t); }}
              onKeyDown={(e) => {
                if (e.altKey && e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); e.stopPropagation(); moveTab(t.key, e.key === 'ArrowLeft' ? -1 : 1); return; }
                if (e.key === 'F2' && t.kind !== 'term') { e.preventDefault(); startEdit(t); }
              }}>
              <div className="ec-stab-top">
                <i className={t.hue != null ? 'ag' : undefined} style={t.hue != null ? { '--ah': String(t.hue) } : undefined} /><span className="ec-stab-t">{t.label}</span>
              </div>
            </button>
          );
        })}
        <button className="ec-stab-add" aria-expanded={adding} title="Открыть проект: папка + новая сессия Claude" aria-label="Открыть проект"
          onClick={() => setAdding((v) => !v)}>+</button>
      </div>
      {cur ? <CurTabCtl t={cur} mode={cur.term && cur.kind === 'origin' ? (termShown(cur) ? 'term' : 'chat') : ''} store={store}
        restarting={restarting === cur.key} closing={closing === cur.key} canClose={canClose(cur)}
        onRestart={(e) => restartClick(e, cur)} onClose={(e) => closeClick(e, cur)} /> : null}
      <TermNew s={s} store={store} />
      <SharedTabs s={s} store={store} />
      {hasTab ? <TabBind s={s} store={store} mode="bell" /> : null}
      {adding ? <ProjectAdd s={s} store={store} onClose={() => setAdding(false)} /> : null}
    </div>
  );
}

// The controls of the CURRENT tab only, at the right of the tab row (asked 2026-12-11: the tabs carry just the name and the colour):
// stop / continue, chat ↔ terminal (remembered per tab), restart Claude (press twice), stop the session and drop the tab (press twice).
function CurTabCtl({ t, mode, store, restarting, closing, canClose, onRestart, onClose }) {
  const term = t.term && t.kind === 'origin' ? t.term : null;
  const ended = !!term && ['dead', 'lost'].includes(termKey(term));
  const modeTip = mode === 'term' ? 'Сейчас терминал — открыть чат' : 'Сейчас чат — открыть терминал';
  const fail = (err) => store.flash && store.flash('не остановилась: ' + String((err && err.message) || err));
  if (!term && !canClose) return null;
  return (
    <div className="ec-curctl" aria-label={'Управление вкладкой «' + t.label + '»'}>
      {term ? (ended
        ? <span className="go" role="button" tabIndex={0} title="Продолжить сессию с историей (claude --resume: тот же разговор)" aria-label="Продолжить сессию с историей"
          onClick={() => store.restartTerm(term.id)}>
          <svg viewBox="0 0 12 12" fill="currentColor" aria-hidden="true" focusable="false"><path d="M3.5 2l6 4-6 4z" /></svg></span>
        : <span className="stop" role="button" tabIndex={0} title="Остановить сессию (потом можно продолжить с историей)" aria-label="Остановить сессию"
          onClick={() => store.termAction(term.id, 'kill').catch(fail)}>
          <svg viewBox="0 0 12 12" fill="currentColor" aria-hidden="true" focusable="false"><rect x="3" y="3" width="6" height="6" rx="1" /></svg></span>) : null}
      {term ? (
        <span className="ec-tmode" role="button" tabIndex={0} data-mode={mode} title={modeTip} aria-label={modeTip} onClick={() => store.setTermChat(term.id, mode === 'term')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            {mode === 'term'
              ? <><path d="m7 11 2-2-2-2" /><path d="M11 13h4" /><rect width="18" height="18" x="3" y="3" rx="2" ry="2" /></>
              : <path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z" />}
          </svg>
        </span>) : null}
      {term ? (
        <span className={'r' + (restarting ? ' arm' : '')} role="button" tabIndex={0} aria-label="Перезапустить Claude (продолжит этот же разговор)"
          title={restarting ? 'Нажми ещё раз: Claude остановится и запустится заново с этим же разговором' : 'Перезапустить Claude (продолжит этот же разговор)'} onClick={onRestart}>
          {restarting ? 'перезапуск?' : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /></svg>}
        </span>) : null}
      {canClose ? (
        <span className={'x' + (closing ? ' arm' : '')} role="button" tabIndex={0} aria-label={closing ? 'Точно остановить сессию?' : 'Остановить сессию и убрать вкладку'}
          title={closing ? 'Нажми ещё раз: сессия Claude остановится, вкладка уберётся' : 'Остановить сессию и убрать вкладку'} onClick={onClose}>{closing ? 'стоп?' : '✕'}</span>) : null}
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
function TabBind({ s, store, mode }) {  // mode 'link': the 🔗 button of the bottom-right cluster (+ its menu); otherwise the 🔔 in the session-tabs row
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
  const link = mode === 'link';
  const pop = (
    <>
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
    </>
  );
  if (link) {
    return (
      <span className={'ec-cbtn ec-bindbtn' + (b ? ' is-bound' : '') + (open ? ' is-open' : '')} ref={boxRef}>
        <Outline />
        <button className={'ec-bl' + (b ? ' bound' : '')} style={b ? { '--bh': String(b.hue) } : undefined} aria-haspopup="true" aria-expanded={open}
          title={bindTip} aria-label={b ? 'Привязка вкладки: ' + b.name : 'Привязать вкладку к сессии'} onClick={() => setOpen((v) => !v)}>
          <Ico d={ICO_LINK} px={16} />
        </button>
        {pop}
      </span>
    );
  }
  return (
    <div className="ec-tabbind" ref={boxRef}>
      <button className={'ec-tb' + (evOn ? ' ev-on' : ' ev-off')} aria-pressed={evKnown ? !!ev.tabOn : undefined} disabled={!evKnown}
        title={evTip} aria-label={'События этой вкладки: ' + (evKnown ? (ev.tabOn ? 'вкл' : 'выкл') : 'неизвестно')}
        onClick={() => { if (evKnown) store.setTabEvents(!ev.tabOn); }}>
        <Ico d={evKnown && !ev.tabOn ? ICO_BELL_OFF : ICO_BELL} />
      </button>
    </div>
  );
}

// ------------------------------------------------------------------ «Вкладки N»: which browser tabs are shared with Claude
// GET /api/shared_tabs (the bridge's tab list, polled while the console is up: store.refreshSharedTabs). First the tabs bound to the
// session THIS console shows (s.origin; '' = the main one), then the rest with the session each one is bound to, or «не привязана».
function SharedTabs({ s, store }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  useEffect(() => {
    const tick = () => { if (!DOC.hidden) store.refreshSharedTabs(); };
    tick();
    const t = setInterval(tick, open ? 3000 : 8000);
    return () => clearInterval(t);
  }, [open, store]);
  useEffect(() => {
    if (!open) return undefined;
    const dn = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    const k = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    DOC.addEventListener('pointerdown', dn, true);
    DOC.addEventListener('keydown', k, true);
    store.refreshOrigins();
    return () => { DOC.removeEventListener('pointerdown', dn, true); DOC.removeEventListener('keydown', k, true); };
  }, [open, store]);
  const st = s.sharedTabs;
  const tabs = (st && st.tabs) || [];
  const cur = s.origins.find((x) => x.id === s.origin) || (!s.origin && s.origins.find((x) => x.default)) || null;
  const curId = cur ? cur.id : s.origin || '';
  const curName = cur ? originName(cur) : s.origin ? s.origin.slice(0, 8) : 'главная';
  const mine = tabs.filter((t) => t.bound && curId && t.bound.session === curId);
  const rest = tabs.filter((t) => !mine.includes(t));
  const here = document.documentElement.getAttribute('data-cb-tab') || '';
  const sessOf = (id) => s.origins.find((x) => x.id === id) || null;
  const row = (t) => {
    const o = t.bound ? sessOf(t.bound.session) : null;
    const hue = t.bound ? (o && Number.isInteger(o.hue) ? o.hue : agentHue(t.bound.session)) : null;
    const sess = t.bound ? 'привязана к «' + (o ? originName(o) : t.bound.label || t.bound.session.slice(0, 8)) + '»' : 'не привязана';
    return (
      <div key={t.id} className={'ec-shrow' + (t.bound ? ' bound' : '')} style={hue != null ? { '--ah': String(hue) } : undefined} role="listitem" title={(t.title || t.host) + '\n' + t.url + '\n' + t.id}>
        <i aria-hidden="true" />
        <div className="ec-shrow-b">
          <div className="ec-shrow-l"><span className="ec-shrow-h">{t.host || t.url || t.id}</span><span className="ec-shrow-t">{t.title}</span></div>
          <div className="ec-shrow-m"><span className="ec-shrow-s">{sess}</span><span className="ec-shrow-id">{t.id}</span>{t.id === here ? <span className="ec-shrow-here">эта вкладка</span> : null}</div>
        </div>
      </div>
    );
  };
  const n = !st ? '…' : st.old ? '?' : tabs.length;
  const tip = st && st.old ? 'Сервер консоли старый: перезапусти его, и здесь появится список расшаренных вкладок'
    : 'Вкладки Chrome, расшаренные Claude' + (mine.length ? '\nПривязано к «' + curName + '»: ' + mine.length : '') + '\nКлик: список';
  return (
    <div className="ec-shtabs" ref={boxRef}>
      <button className={'ec-shbtn' + (mine.length ? ' mine' : '')} aria-haspopup="true" aria-expanded={open} title={tip} aria-label={'Расшаренные вкладки: ' + n}
        onClick={() => setOpen((v) => !v)}>Вкладки {n}</button>
      {open ? (
        <div className="ec-shpop" role="list" aria-label="Расшаренные вкладки" onKeyDown={(e) => e.stopPropagation()}>
          {!st ? <div className="ec-shpop-h">Загружаю…</div>
            : st.old ? <div className="ec-shpop-h">Сервер консоли старый: перезапусти его, и здесь появится список расшаренных вкладок.</div>
              : st.error ? <div className="ec-shpop-h">Мост не ответил: {st.error}</div>
                : !st.bridge ? <div className="ec-shpop-h">Мост вкладок не запущен в этом сервере.</div>
                  : !tabs.length ? <div className="ec-shpop-h">Ни одна вкладка не расшарена: на странице нажми бейдж «Elitra: раздать доступ к вкладке».</div> : null}
          {mine.length ? <div className="ec-shpop-h">Привязаны к «{curName}» (эта консоль)</div> : null}
          {mine.map(row)}
          {rest.length ? <div className="ec-shpop-h">{mine.length ? 'Остальные расшаренные' : 'Расшаренные, к этой сессии не привязаны'}</div> : null}
          {rest.map(row)}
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
const Ico = ({ d, vb, px }) => <svg width={px || 12} height={px || 12} viewBox={vb || '0 0 12 12'} fill="none" stroke="currentColor" strokeWidth={vb ? 3 : 1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={d} /></svg>;
// Lucide `pin` (pinned: the console stays open on an outside click) / `pin-off` (it hides), 24x24 grid
const ICO_PIN = 'M12 17v5 M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z';
const ICO_PIN_OFF = 'M12 17v5 M15 9.34V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H7.89 M2 2l20 20 M9 9v1.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h11';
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
  // the reading-text size (prefs `font`: 1 | 1.15 | 1.3 | 1.5 | 1.75): the feed, the input and the terminal; per tab like `full`
  const [fontLocal, setFontLocal] = useState(() => normFont(ls('elitra-font:' + host)));
  const fontScale = store.prefs ? normFont(s.cprefs && s.cprefs.font) : fontLocal;
  const fontCtx = useMemo(() => ({ scale: fontScale, set(v) { const n = normFont(v); if (store.prefs) store.prefs.set({ font: n === 1 ? null : n }); else { setFontLocal(n); ls('elitra-font:' + host, n === 1 ? null : String(n)); } } }), [fontScale, store, host]);
  const [draw, setDraw] = useState(false);  // the old full-screen pen overlay: only where the right-click window is not (no page)
  // drawing = the right-click window in drawing mode (ContextMenuHost), at the pointer
  const openDraw = (region) => document.dispatchEvent(new CustomEvent('elitra-draw-window', { detail: { region: region === true } }));
  useEffect(() => {  // right Alt tapped alone (no other key / click in between) toggles the pen overlay; AltGr+key characters stay as they were
    let armed = false;
    const down = (e) => {
      if (e.code !== 'AltRight') { armed = false; return; }  // AltGr layouts (Polish...): Windows sends ControlLeft first, then AltRight with ctrlKey
      if (e.repeat) return;
      armed = !e.shiftKey && !e.metaKey;
      e.preventDefault();  // with the keyup one: no browser menu focus on the Alt release
    };
    const up = (e) => {
      if (e.code !== 'AltRight' || !armed) return;
      armed = false;
      e.preventDefault();
      openDraw(true);  // right Alt: the region first, then the drawing window beside it
    };
    const cancel = () => { armed = false; };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    window.addEventListener('pointerdown', cancel, true);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('pointerdown', cancel, true);
      window.removeEventListener('blur', cancel);
    };
  }, []);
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
  // «hide the console on a click outside it» (prefs `autohide`; the click listener itself lives in browser/mount.js)
  const [autohide, setAutohideState] = useState(() => !!(store.autohide && store.autohide.get()));
  const autohidePref = s.cprefs ? s.cprefs.pinned !== true : null;  // pinned (📌) = no autohide
  useEffect(() => { if (autohidePref !== null) setAutohideState(autohidePref); }, [autohidePref]);  // another tab switched it
  const toggleAutohide = useCallback(() => { const v = !autohide; setAutohideState(v); if (store.autohide) store.autohide.set(v); }, [autohide, store]);
  // quake mode (prefs `quake`; the drop-down window itself is browser/mount.js): the console on the left, its controls in a column on the right
  const [quake, setQuakeState] = useState(() => !!(store.quake && store.quake.get()));
  const quakePref = s.cprefs ? s.cprefs.quake === true : null;
  useEffect(() => { if (quakePref !== null && store.quake) setQuakeState(quakePref); }, [quakePref, store]);  // another tab switched it
  const toggleQuake = useCallback(() => { const v = !quake; setQuakeState(v); if (store.quake) store.quake.set(v); }, [quake, store]);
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
    for (const x of s.subs || []) {  // the subagents' steps (kept apart from the transcript's own numbering)
      const t = Date.parse(x.ts);
      rows.push({ t: isNaN(t) ? last : t, sub: x });
    }
    rows.sort((a, b) => a.t - b.t);
    const out = [];  // consecutive steps of one agent become one card
    for (const r of rows) {
      if (!r.sub && r.e.kind === 'tool') {  // the session's own tool calls: consecutive ones form one quiet group
        const pv = out[out.length - 1];
        if (pv && pv.kind === 'tools') pv.steps.push(r.e);
        else out.push({ key: 'tools-' + r.e.key, kind: 'tools', ts: r.e.ts, steps: [r.e] });
        continue;
      }
      if (!r.sub) { out.push(r.e); continue; }
      const m = (s.subMeta || {})[r.sub.agent] || {};
      const prev = out[out.length - 1];
      if (prev && prev.kind === 'sub' && prev.agent === r.sub.agent) { prev.steps.push(r.sub); prev.running = !!m.running; continue; }
      out.push({ key: 'sub-' + r.sub.key, kind: 'sub', agent: r.sub.agent, desc: m.desc || 'агент', model: m.model || '', running: !!m.running, ts: r.sub.ts, steps: [r.sub] });
    }
    return out.concat(s.local);
  }, [s.feed, s.inbox, s.local, s.delivered, s.subs, s.subMeta]);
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
    <FontCtx.Provider value={fontCtx}>
    <div ref={rootRef} data-size={size}
      className={'ec ec-bare' + (isFull ? ' ec-full' : '') + (sized ? ' ec-fill' : '') + (bound ? ' ec-bound' : '') + (quake && store.quake && !isFull ? ' ec-quake' : '')}
      style={{ visibility: s.ready ? 'visible' : 'hidden', '--h': height, '--fz': fontScale, ...(bound ? { '--bh': String(bound.hue) } : {}) }}>
      <Relight rootRef={rootRef} store={store} />
      <div className={'ec-grip' + (store.startMove || store.setWindowHeight ? ' ec-grip-drag' : '')} title={store.startMove || store.setWindowHeight ? 'потяни, чтобы переместить консоль' : undefined}>
        {store.poppedOut
          ? (store.popBack ? <button className="ec-pop ec-back" onClick={store.popBack} title="Вернуть на страницу" aria-label="Вернуть на страницу"><Ico d={ICO_BACK} /></button> : null)
          : (store.popOut ? <button className="ec-pop" onClick={store.popOut} title="В отдельное окно" aria-label="В отдельное окно"><Ico d={ICO_POP} /></button> : null)}
        {store.poppedOut || !store.autohide ? null : <button className={'ec-fs ec-pin' + (autohide ? '' : ' on')} onClick={toggleAutohide}
          title={autohide ? 'Закрепить: не прятать консоль по клику мимо неё' : 'Открепить: прятать консоль по клику мимо неё'} aria-label={autohide ? 'Закрепить' : 'Открепить'} aria-pressed={!autohide}>
          <Ico d={autohide ? ICO_PIN_OFF : ICO_PIN} vb="0 0 24 24" /></button>}
        {store.poppedOut ? null : <button className="ec-fs" onClick={() => setFull(!isFull)} title={isFull ? 'Обычный размер' : 'На весь экран'} aria-label={isFull ? 'Обычный размер' : 'На весь экран'}><Ico d={isFull ? ICO_MIN : ICO_MAX} /></button>}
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
            <Composer store={store} text={text} setText={setText} onSend={store.send} onDraw={openDraw}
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
      <Dots s={s} store={store} tasks={s.tasks} isFull={isFull} setFull={setFull} onDraw={openDraw} quake={store.quake ? quake : null} onQuake={toggleQuake}
        onChat={(t) => setChat(t.key || t.id)} dotState={dotState} sub={sub} />
      <Toasts s={s} store={store} />
      <Pills s={s} store={store} onOpen={(k) => { setChat(k); if (store.setShown) store.setShown(true); }} />
      <ContextMenuHost s={s} store={store} />
    </div>
    </FontCtx.Provider>
  );
}
