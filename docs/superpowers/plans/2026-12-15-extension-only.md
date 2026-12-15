# Extension-only Elitra: plan

**Goal:** drop Tampermonkey; the extension does everything. **Spec:** `docs/superpowers/specs/2026-12-15-extension-only-design.md`.
Executed natively in the worktree `D:\BrowserUI-Elitra-ext` (branch `extension-only`), merged into `master` at the end.

**Constraints:** Chrome 135+ (`userScripts.execute`); never restart the live server or use ports 8790 / 8766 in tests; clicks still refuse Send / Submit.

**Review focus:** opener is an iframe; `rel=noopener`; the service worker dies while a tab is shared; the extension reloads; the userScripts toggle is off.

1. **Harness** `tests/ext_harness.py`: real Chromium + the extension on test ports, toggle on. Smoke test: the service worker answers.
2. **Bridge:** `POST /next {link, seq, wait, clients:[{tab, frame, page, url, title, bind, bindl}]}` -> `{cmds:[{tab, frame, cmd}], srev, unshared}`;
   remove `GET /next`, held slots, userscript routes. Tests: `bridge/tests/test_elitra_bridge.py`, `tests/test_bridge_latency.py`.
3. **Service worker** `extension/bg/*.js`: `state` (tabs, opener), `bridge` (poll, http), `scripts` (copy, run, eval), `capture`, `term`, `pdf`, `tabs`.
4. **Content script** `extension/src/*.js` from the old script's sections; `npm run build:ext`. The cursor, ops and badge keep their behaviour.
5. **Lazy console:** loaded only when the tab's `console` flag is set; badge «Консоль», right Ctrl, `.
6. **Tests over the real extension** `tests/test_extension.py`: inheritance (link, noopener, iframe, window.open; not Ctrl+T), reload, worker death,
   lazy console, eval / scripts under a strict CSP, toggle off. Port the suites that used the `GM_*` shim.
7. **Cleanup and docs:** delete the userscript, shims, `_backup/`, `*.bak-*`; BRIDGE.md, README, AGENT_GUIDE, panel.json.
