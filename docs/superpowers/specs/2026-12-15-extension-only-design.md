# Elitra without Tampermonkey: the extension does everything

Approved by Yarik 2026-12-15 («давай»), with three additions the same evening (marked +).

**Why:** one thing to install and update, tabs that stay connected to their console, less and faster code.

## What changes for Yarik
- The Chrome extension `extension/` is the only browser part. The Tampermonkey script, its download URL and self-update are gone.
- A page opened from a shared tab (link, middle / Ctrl click, context menu, `window.open`, also from inside an iframe) is shared
  and bound to the same session at once. Ctrl+T, a typed address and a bookmark inherit nothing.
- + First start is clean: no bindings, no site scripts (backup `D:\BrowserUI-Elitra-backup\2026-12-15`). Kept: `elitra-console`, `elitra-menu`.
- + The console is not loaded into a page until it has been opened once in that browser tab. Until then there is only the light
  badge; «Консоль», right Ctrl or ` opens it. Afterwards that tab loads it on every page. An inherited tab gets the binding, not the console.
- + The «Двигать» petal and the `mover` script are gone.

## How it is built
- **Service worker** owns all state and all network: per tab `{id, shared, bind, view, console}`, prefs, the page scripts' copy,
  ONE long poll for all shared tabs (`POST /next {link, clients, wait}`).
- **Opener:** `chrome.webNavigation.onCreatedNavigationTarget` (`sourceTabId`), not a guessed click.
- **Page code** (page scripts, `eval`): `chrome.userScripts.execute` in the MAIN world. Each script is injected on its own when it starts;
  no «only the first script runs» limit, no stale copies. Needs the toggle «Разрешить пользовательские скрипты»; without it the badge says so.
- **Content script:** ES modules in `extension/src/`, bundled by esbuild into `extension/content.js`.

## Approaches
1. Rewrite around the service worker (picked): less code, real opener, one connection.
2. Wrap the old script in a `GM_*` shim: quicker, keeps every workaround. Rejected: the point was to get rid of them.

## Kept as is
Ops and answers for Claude (MCP / CLI), events, agent cursor, badge and dock look, the page contracts of the console (`data-cb-*`, `cb-*` events),
`panel` API of page scripts, refusing Send / Submit, `***` for passwords. `data/`, `uploads/`, `desk/` are not touched.

## Limits
- `eval` now always runs in the page (before: in the script's sandbox where the page allowed it).
- A browser restart ends all sharing, as before. Reloading the extension keeps it.
