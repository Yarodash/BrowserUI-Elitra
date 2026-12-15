# Browser Elitra: bridge (Claude in Yarik's Chrome)

Part of Browser Elitra (see ../README.md). Yarik browses LinkedIn, Djinni, DOU, NoFluffJobs, JustJoin and career
pages himself. In a tab he shares, Claude sees what happens (pages, clicks, typing, dialogs, new messages) and can
read the page, fill fields and attach a CV. **Yarik presses Send / Submit himself**; the script refuses to click
send / submit buttons and never touches captchas.

Parts (all in this one project):
- `server.py`: THE server process. It hosts the Elitra console (`127.0.0.1:8790`) and, in a thread, the bridge HTTP
  API (`127.0.0.1:8766`, `bridge/elitra_bridge.py`).
- `bridge/elitra_bridge.py`: the bridge server code plus the CLI Claude uses (`tabs`, `snapshot`, `watch`, ...).
- `bridge/browser-elitra.user.js`: the Tampermonkey script «Browser Elitra» (thin: share switch, event stream,
  generic commands, page scripts, the badge with «Консоль ▾»).
- `mcp/browser_elitra_mcp.py` + `mcp/elitra_link.py`: the MCP server `browser-elitra`.
- `data/` (gitignored): `page-scripts/`, `launchers.json`, `logs/`, `data/cv/`, optional `autofill.json`.

## Start

```
python -I bridge/elitra_bridge.py start     # starts server.py in the background if not running, prints status
```
or double-click `start-elitra.bat`, or press ▶ in the Explorer Panels panel of this folder (service «console» =
`python -u server.py`). `status` checks it. `stop` over HTTP is refused: stop the one server from the panel (■).
Server log: `data/logs/elitra-server.log` (when started by `start`; also once the server's stdout pipe breaks,
e.g. the Explorer Panels pump went away: the server keeps answering and its output goes on in this file). A client
error with `broken: true` ("the bridge answers /ping but POST /cmd failed") means: restart the server. After a reboot start it again; open tabs
reconnect by themselves. Ports: `ELITRA_PORT` (8790), `ELITRA_BRIDGE_PORT` (8766; tests use other ports).

## Install / update the userscript

1. Start the server (above).
2. In Chrome open **http://127.0.0.1:8766/browser-elitra.user.js** (the old address `/claude-bridge.user.js` serves
   the same file: installed v2.x scripts update from it). Tampermonkey shows its install page.
3. Upgrading from «Claude browser bridge (Yarik)» 2.x: do NOT press the old badge's «обновить» (it opens the install
   page, which can add a second script). Use Tampermonkey Dashboard → Utilities → «Check for userscript updates»:
   the update keeps the same `@namespace` (`yarik-job-search`) and renames the installed script to «Browser Elitra»
   in place (Tampermonkey maintainer: an update from the script's update URL renames it). If a second «Browser
   Elitra» appears anyway, delete the old «Claude browser bridge (Yarik)» entry.
4. Later versions: Tampermonkey picks them up from the same address.

## Use

Bottom-left on every page: a small grey button **«Elitra: раздать доступ к вкладке»**. Nothing is sent from a
tab until it is pressed. A shared tab shows the status, (v2.9) its id (`t…`, the id Claude uses with `--tab`; a
click copies it) (подключена / выполняю / мост выключен / подключаюсь…) and
**«Забрать доступ»**. Access stays with the tab through reloads, links, SPA navigation, other domains and
back/forward, until the tab is closed or access is taken back. Frames inside a shared tab (Greenhouse, Lever,
Workable forms) work too; they have no badge of their own. Passwords and card fields are always sent as `***`.

(v2.6) A tab opened **from** a shared tab is shared at once, on any domain: a `target=_blank` link, a middle /
Ctrl / Shift click, "Open link in new tab", or a button that calls `window.open` (an ATS "Apply"). Tampermonkey
cannot see a tab's opener (and `rel=noopener` hides it), so each click in a shared tab leaves a token in GM
storage for 20 s; a brand-new tab that loads in that time takes it (one token per tab that opened). A tab
Yarik opens himself (Ctrl+T, then a URL or bookmark) does not. Its event is `share` with `reason: child` and
`from: <opener tab id>`. (v3.28) The child also takes the opener's binding to a session (🔗) when it has one: the token
carries it (`cbChildShare.bind`, only from the top page, only a non-empty session id), the new tab is bound to the same
session and sends the `bind` event at once, like a tab opened with the `open` op.

## «▸ Claude»: open Claude Code in a folder to check the tab (v2.7; in the console's terminal since v3.27)

Next to «раздать доступ» the badge has **«▸ Claude: <папка>»** and **«▾»**. The button (or **Alt+Shift+C** on the page)
shares the tab and has the bridge start
`claude --continue "Чекни вкладку браузера <tab id> ..., потом вызови watch_tab(<tab id>)" --dangerously-load-development-channels server:browser-elitra` (without `--continue` if that folder has no conversation in
`~/.claude/projects` yet) in the bound folder as a session of the terminal host (`termhost/`, no terminal window): the
Elitra console of that page opens its terminal (`cb-term-open`), where Claude's start question (the development-channels
warning) waits for Yarik's Enter. When the host is unavailable the badge says why and offers **«открыть в окне терминала»**
(op `launch` with `window: true`: Windows Terminal, as before 3.27); it never falls back to a window by itself. «▾» lists the bound folders: pick one, «×» unbinds, «+ привязать папку…» asks for a path.
Bindings live in `data/launchers.json`. From any Claude session: the MCP tool `bind_folder` (default: that
session's folder), or `python -I bridge/elitra_bridge.py bind <folder> [label]` / `unbind <id>` / `launchers` /
`launch <id> [--tab ID]`. Only the fixed prompt and the tab id go on the command line, never the page's url or title.

## Page scripts: «▶ name» and «авто» on the badge (v2.10)

Claude can save JavaScript for a site; every page of that site then shows, next to the other badge buttons, one
pair per script: **«▶ name»** runs it on this page (**«■ name»** while it runs: stops it) and **«авто»** (green
**«авто ✓»** when on) makes it run by itself on every load of the site's pages. The buttons stay after reloads and
also show in tabs that are not shared. Example: `bridge/page_scripts/aquarium.js` (the page becomes an aquarium:
WebGL water, rippling page, fish, bubbles), saved for github.com.

- Stored by the bridge: `data/page-scripts/<id>.js` (the code) and `data/page-scripts/index.json`
  (`id`, `name`, `match` hosts, `auto`, `widgets`). `match`: `github.com` also covers its subdomains, `*` is every
  site.
- The code is the **body of `async function (panel)`** run in the page (top frame only). It may `return` a function
  that undoes it (the ■ button and a re-run call it); without one, «▶» just runs it again.
- **Cheap scripts (v3.34): see [CHEAP_SCRIPTS.md](CHEAP_SCRIPTS.md).** A header (`// @name`, `// @match`, `// @auto`,
  `/* @css */`) replaces the script_save parameters, the `panel` kit (`mount`, `watch`, `css`, `patch`, `move`, `loop`,
  `canvas`, `listen`…) re-attaches on SPA re-renders and undoes itself on stop (no undo function), and the MCP `mod`
  (save + run + DOM facts + a cropped shot, inline) / `look` tools make a mod 2-3 calls. The `probe` op reads DOM facts
  from the userscript (works where `eval` does not); `navigate {reload: true}` reloads; a `script` run on a page that
  ignored new code answers `stale: …` instead of running the old copy.

### The script's panel (v2.11): widgets, like Explorer Panels

Each script declares its own controls on the badge (`widgets`, left to right); the userscript only draws them and
passes values, so a script is not tied to the badge's code. Without `widgets`: `[{"type":"run"},{"type":"auto"}]`.

| `type` | keys | |
|---|---|---|
| `run` | `label` | ▶ name / ■ name |
| `auto` | `label` | the auto-run switch |
| `button` | `label`, `do` | `do`: `run`, `stop`, `toggle`, `auto` or the script's own action (`panel.on(do, fn)`; a stopped script is started first) |
| `toggle` | `value`, `label`, `default` | a true/false setting |
| `slider` | `value`, `min`, `max`, `step`, `default`, `label`, `width`, `unit` | a number setting |
| `select` | `value`, `options` (values or `{label, value}`), `label`, `default` | |
| `text` | `text` | `{name}` puts in a value: `"💨 {wind}"` |
| `status` | `value`, `label` | a dot: running / ok green, starting yellow, failed / error red, else grey |
| `slot` | `name` | free space: the script fills `panel.slot(name)` with any HTML (projected into the badge) |
| `separator` | — | |

Every widget: `tooltip`, `when: "running" | "stopped"` (shown only then). Labels and tooltips take `{name}` too.
Settings (`slider`, `toggle`, `select`) are kept per script in Tampermonkey storage, across reloads.

In the script: `panel.get(name)` (current setting), `panel.values`, `panel.on(name, fn)` (`fn(value)` when a
setting changes, `fn()` for a button's action; returns an unsubscribe), `panel.set(name, value)` (show a value in
text / status widgets; for a setting it also moves the control and saves it), `panel.slot(name)` (an element in the
badge for anything the widgets do not cover; removed when the script stops), `panel.flash(text)`,
`panel.fetch(url, {method, body})` (GET or POST with a JSON body to a local server `http://127.0.0.1:<port>/…` past
the site's CSP, through `GM_xmlhttpRequest`, with the header `X-Claude-Page-Script: <script id>` that a plain web page
cannot send there: a local server that acts on POSTs should require it; resolves to `{status, text, json()}`; only
while the script runs, never to the bridge's port;
the site's own JavaScript could send the same request, so serve nothing secret to sites you do not trust). A script that
registered handlers or slots counts as running even without a stop function. Example: `bridge/page_scripts/winter.js`
(volume slider, wind text):

```json
[{"type":"run"},{"type":"auto"},
 {"type":"slider","value":"volume","label":"🔊","min":0,"max":100,"default":60,"width":70,"when":"running"},
 {"type":"text","text":"💨 {wind} {sound}","when":"running"}]
```
- MCP: `script_save` (name, match, code or file, auto; checked with `node --check`), `scripts`, `script_get`,
  `script_auto`, `script_remove`, `script_run` (run / stop in a shared tab). CLI: `scripts`,
  `script_save <name> <match> --code-file f.js [--auto true] [--widgets-file w.json]`, `script_get <id>`, `script_auto <id> true|false`,
  `script_remove <id>`, `script <id> run|stop`.
- v2.18: the badge menu (▾) has «⚡ Подключить BrowserUI Elitra к <сайт>» / «✕ Отключить BrowserUI Elitra на <сайт>» (shown when the bridge has the page script `elitra-console`): it adds the site's registrable domain to that script's `match` (or removes it), then starts the script on the page at once (reloads the page if the page's runner was already built without it). `BrowserUI-Elitra/build.py --deploy` keeps the hosts already stored.
- v3.0: merged into Browser Elitra: @name «Browser Elitra», badge texts «Elitra: ...», served at `/browser-elitra.user.js` (old `/claude-bridge.user.js` kept); the bridge API is hosted by `server.py` (one process); data lives in `data/`; MCP `browser-elitra`. Behaviour unchanged.
- v2.20: the badge always stays fixed at the bottom left and is small: «Раздать вкладку» ↔ tab id chip (click copies) + «Забрать», and «Консоль ▾». The menu lists the live Claude sessions of BrowserUI Elitra (`GET 127.0.0.1:8790/api/origins`, green pulsing dot = live; a real click shares the tab, POSTs `/api/send {origin, text: "чекни вкладку <id> (<url>)"}` with `X-Claude-Page-Script: 1` and fires `cb-origin` on `window`), then the folder launcher (new Claude --continue, bind / unbind; Alt+Shift+C still opens the last folder). Page-script widgets (▶ / выкл вкл авто / sliders / slots) render into a second host inside `[data-cb-scripts-dock]` when the page has one (themed: `currentColor`, transparent), else stay on the badge. Contract for a page: put an element `[data-cb-scripts-dock]` somewhere; listen to `cb-origin` on `window`: `detail` is a JSON **string** `{"id": "<origin id>"}` (an object cannot cross from the userscript sandbox), and `<html data-cb-origin>` holds the id. `[data-cb-dock]`, `data-cb-hide-launch` and `cb-launch` (2.19) are gone / ignored. Every share / launch / send action needs `isTrusted`. Test: `bridge/tests/bridge_test/serve_bridge.py` + `serve_test.py`, then `scenario.py --badge`.
- v3.21: **scenes and concurrency**, see [SCENES.md](SCENES.md). Scripts with `scene: true` (or `// @scene` on the first line) are scenes: one per tab, another scene's button switches straight to it (the old look stays frozen as a ghost until the new scene has drawn), a re-saved running script is hot-swapped in the tab at once (shared tabs via `/next` `srev`, other visible tabs that run a script via `/ping` `srev` every 2 s), `panel.scene` / `panel.keep(name, factory)` keep state across swaps. Every page script runs on its own (states starting / running / done / error / stopped; spinner and red error dot by its widgets); `script` op / MCP `script_run` take `wait` (s, default 8; 0 = answer once started).
- v3.22: **agent cursor reworked** (see «Agent cursor» below): fills are typed letter by letter (fill `instant` to skip), frames slide field to field, flights retarget mid-air, parallel ops of one session show as one head + tethered satellites, «думает · 12 с» live tag and a top-right dock for long thinking, «готово ✓» from the bridge's `/agents` turn state, a hover card with the session's task, one colour per session shared with the console tab (server `hue`), noise (clocks, carousels) never «изменилось», top layer above modal dialogs.
- v3.37: **a page load no longer pulls every script**. Before, every load of every page fetched `/scripts` (all page scripts with their code, about 2 MB), rewrote the stored copy (`cbScripts`) even when nothing had changed, and that write woke every other open tab (value-change listener: badge re-render, scripts re-check); the stored copy was also parsed again on each read (22 reads per page load, one per `/ping` and `/next` answer; 4–8 ms each). Now: a load asks `/ping` for `srev` and syncs only when it differs from the stored revision; an unchanged copy is never written again; the parsed copy is kept in memory (dropped on a change, expires after 60 s). Measured with stubbed GM APIs (`D:/random/_tools/elitra-perf`): unchanged scripts — 1 read, 66 bytes of traffic, 0 writes (3.36: 22 reads, 2 MB, 1 write); changed scripts — 1 download, 1 write, as before.
- v3.36: **right Ctrl inside iframes**: right Ctrl pressed alone inside any frame of the page (a video player, …) tells the top page (`postMessage` kind `console-key`, checked to come from a frame nested in it), which fires `elitra-console-toggle`: the console shows / hides whatever has the focus.
- v3.35 (bridge 2.3): **faster ops** (`tests/test_bridge_latency.py`, `tools/bench_latency.py`): read ops (`text`, `snapshot`, `probe`, `screenshot`, `script`, `wait`, `eval`) run alongside, so a 30 s screenshot or a slow eval no longer holds up the next command of the tab; input ops (click, fill, select, navigate…) still run one at a time, in order. The pause before the next poll is 150 ms after a click only (was 400 ms after every click / eval / radio / check / select). An eval whose injected `<script>` never starts (GitHub, Gmail) fails after 2 s (was 15 s; a copy starting later does nothing). The bridge: a tab that got a command in the last 2 min takes a held long-poll slot from an idle tab when all 4 are held (with > 4 shared tabs the busy tab polled once a second: ~1-2 s per op); snapshot asks the frames in parallel; every result carries `t: {queued, page, back}` (ms; also in `bridge-events.jsonl`). A chain click sends `nosend`: the userscript refuses a send / submit button then (MCP `chain`, CHEAP_SCRIPTS.md «Chains»).
- v3.30: the agent cursor flies to its dock right after an op (0.4 s: `AC.IDLE_MS` 1500 → 400, `AC.DOCK_MS` 5000 → 400) instead of hanging ~5 s; `hover` `hold` still keeps the frame.
- v3.23: the cursor re-raises itself the moment a dialog / popover / fullscreen opens.
- v3.24: the user's forwarded events fly as small white particles into the receiving session's cursor (see «Agent cursor»).
- v3.25: **one Elitra console for all tabs, a binding per tab** (see «One console, a binding per tab» below): the userscript keeps
  the console's shared settings in GM storage (`cbConsole`, published as `<html data-cb-console>`) and each tab's binding with the
  tab (`GM_saveTab`, published as `<html data-cb-bind>`); `cb-unbind` / `cb-unbind-result`; «Забрать» also unbinds.
- v3.28: **a tab opened from a shared tab also takes its binding** (`cbChildShare.bind`, non-empty session id only, top page only) and
  **the console's place and view are per browser tab** (see «One console, a binding per tab»).
- v3.26: **the binding works both ways** (see «Two-way: only the bound session works with the tab» below): the top page sends
  the tab's binding with every `/next` poll (`bind=<session id>&bindl=<label>`, empty = unbound) and at once as a `bind` event
  (`{type: "bind", session, label}`, a key event, never forwarded as a `#tab` line); a tab the bound session opens with the `open`
  op is bound to it too (`cbOpenShare.bind`); «▸ Claude» unbinds the tab (the session bound before gets «отпусти вкладку»).
- v3.27: **«▸ Claude» starts a terminal session of the console, no window** (see «▸ Claude» above): on success the page gets
  `cb-term-open` (`detail`: JSON string `{"id": "<termhost session id>"}`) and the console shows that terminal; a failure note
  can carry an action button (`flash(text, {label, tip, fn})`): «открыть в окне терминала» = op `launch {window: true}`.
- v3.2: `@run-at document-start`. A page script may have a static `css` (stored as `data/page-scripts/<id>.css`; `script_save` op / CLI `--css-file` / MCP `css`, `""` removes it; returned by `/scripts` and `script_get`). As the very first thing the userscript injects the `css` of every «авто» (or running) script matching the host from its GM storage copy (GM_addStyle), before the body exists, so a navigation never shows the page's default look. The rest of the boot waits for DOMContentLoaded. «авто» scripts run at once from the stored copy; the background sync then applies changes in place, never by a reload: css updates the early style; changed code of a running script goes to the runner as a second injection (`window.__cbRunner.update`) and the script is stopped and started again (a page that ignores a second injection, e.g. GitHub, gets a note to reload); a newly «авто» script starts. The early style goes when the script is stopped and not «авто». The prerender guard (`whenShown`) stays for everything but the early CSS. Test: `scenario.py --early`.
- The userscript keeps a copy in Tampermonkey storage, so the buttons and auto-run work in unshared tabs and with
  the bridge down. A shared tab picks up changes at once (the bridge's `srev` in every `/next` answer); elsewhere
  «▾ → ⟳ обновить скрипты страниц с моста» does it. Since v3.21 a visible tab that runs a page script also polls
  `/ping` (its `srev`) every 2 s and hot-swaps a changed running script in place (SCENES.md).
- Why one runner: on some sites (GitHub) Tampermonkey runs only the **first** `<script>` that `GM_addElement`
  adds to a page (later ones are attached but never run, and no CSP violation is reported). So the first «▶» or
  auto-run injects one runner that holds all of this site's scripts, and the buttons talk to it with CustomEvents.
  The same limit hits `eval`: after a page script (or one `eval`) on such a site, `eval` needs a reload first
  (its error says so).

## MCP server

`mcp/browser_elitra_mcp.py` exposes the bridge as MCP tools (`tabs`, `events`, `snapshot`, `text`, `fill`, `click`, `hover`,
`select`, `check`, `radio`, `upload`, `scroll`, `navigate`, `open_tab`, `eval_js`, `css`, `screenshot`, `command`, `status`,
`launchers`, `bind_folder`, `unbind_folder`, `scripts`, `script_get`, `script_save`, `script_auto`, `script_remove`,
`script_run`); every tool starts the Browser Elitra server if it is down. It runs from the project's
own venv (`.venv`, package `mcp==1.30.0`, see requirements.txt). Registered for all projects:

```
claude mcp add -s user browser-elitra -- D:/BrowserUI-Elitra/.venv/Scripts/python.exe -I D:/BrowserUI-Elitra/mcp/browser_elitra_mcp.py
```

### Elitra browser console (`mcp/elitra_link.py`)
The same MCP server also links the session to the Elitra browser console (127.0.0.1:8790, same server process):
tools `connect_browser` / `disconnect_browser` / `console_status` («используй browser elitra» → `connect_browser`), and
it declares the experimental capability `claude/channel`, so messages typed in the console arrive as
`<channel source="browser-elitra">` events in a session started with
`claude --dangerously-load-development-channels server:browser-elitra` (otherwise `connect_browser` returns an
`inbox_watch.py --origin <id>` Monitor command). **One delivery path per session**: with the channel flag, `elitra_link`
also pushes the `#tab <id> HH:MM:SS <what>` events (selection and formatting: `mcp/tab_events.py`, same as `inbox_watch.py`) of the
session's shared tabs as channel events with `meta via="tab_event" tab=<id>`: the tabs named in «чекни вкладку tXXXX» messages from the
console (a later «отпусти вкладку tXXXX» drops it: the tab was bound to another session or unbound), tabs added with the tool
`watch_tab(tab)` (`unwatch_tab` removes) and tabs opened from those. No Monitor is needed, and
`bridge ... watch` is only for scripts. A session started without the flag keeps `inbox_watch.py --origin <id> [--tab tXXXX]` (it
prints the same lines; for a session that has a channel it prints `#status: у сессии есть канал…` and exits). The hello of the link
carries `proto: 2` and the real `channel_active` (is the claude process started with the flag): the server trusts only that; an old
link's hello (no proto, `channel: true` always) is «unknown» and is delivered both ways (channel queue and inbox file). It is stdlib-only, best effort and silent while Elitra is down;
the browser tools keep working without it. Session id: `CLAUDE_CODE_SESSION_ID`, corrected by `~/.claude/sessions/<claude pid>.json`.

**«События в консоль» (global on / off).** The console ⋮ menu tile, MCP `user_events(on)`, `tools/elitra_api.py events
on|off|status` and the panel menu «Консоль» → «События юзера: вкл / выкл» switch ONE setting kept by the server
(`data/user_events.json`, `GET / POST /api/user_events`). Off: the bridge's `/events` returns no events to the live
followers (`elitra_link` channel pushes, `inbox_watch.py`, `watch`), so no `#tab …` line reaches any session or the console;
the bridge still records every event (memory + `data/logs/bridge-events.jsonl`) and `/events?all=1` — the `events` MCP tool and
the CLI `events` — still returns them on an explicit request. Page ops by Claude are not affected. `/events` answers carry
`user_events: true|false`. The followers' `since` moves on while it is off: switched on again, only new events are pushed
(nothing from the muted time is replayed). It applies to running sessions at once (the filter is in the server, not in the link).
**Per tab** (the console's 🔔 button next to the tab's binding, MCP `user_events(on, tab)`, `tools/elitra_api.py events on|off|status
<tab>`, the panel menu «События вкладки: вкл / выкл (id вкладки из буфера)»): the same file lists the tabs switched off
(`{"on": true, "off_tabs": ["t…"]}`, the newest 200; `GET /api/user_events?tab=tX` -> `{on, tab, tab_on}`, `POST {on, tab}`). Such a
tab is treated as if the global switch were off for it alone: no `#tab …` line of it reaches anyone, `/event` answers `on: false`
(no particle flies), `/events?all=1` still has its events. The global switch keeps the list.

### One console, a binding per tab (userscript 3.25+)
The Elitra console (page script `elitra-console`, `browser/mount.js` + `browser/store.js` + `ui/App.jsx`) is ONE console for all
browser tabs: its window (place, size, open / closed, full screen) and the session / project it shows are the same in every tab and
on every site. **Since 3.28 they are per browser tab**: every key except the shared ones (`tchat`: which sessions' terminals show the
chat, a sessions' matter, not the window's place) lives with the tab (`GM_saveTab`, `t.view`) and a change in another tab does not move,
open, close or switch this tab's console. `cbConsole` then keeps the last value of every key = the «last choice»: a tab that has no
settings yet (Ctrl+T) starts from it and saves it at once; a tab opened from another by a click (`cbChildShare.view`, also from an
unshared tab: the token then has `share: false` and carries only the settings) takes its opener's. The list of shared keys is
`sharedKeys()` in the userscript. They live in the userscript's GM storage `cbConsole`
(`{open, geo: {right, top, width, height}, full, min, mini, origin, originLabel, proj, term, tchat}`), published on `<html data-cb-console>` (JSON) and changed
by the page with the window event `cb-console-set` (detail: a JSON patch, `null` removes a key); another tab's change arrives
through `GM_addValueChangeListener`. Without that attribute (an older userscript) the console keeps them per site / per tab as before.
The console shows the chat in every tab, bound or not.
What differs per tab is its **binding**: the Claude session responsible for the tab, `{id, label}` (id `''` = the main one) or none,
kept with the tab (`GM_saveTab`: survives reloads and navigations to other sites) and published as `<html data-cb-bind>` (JSON; no
attribute = not bound). Two icon buttons at the right end of the console's session tabs:
- 🔗 (in the bound session's colour, the same as its tab dot and its agent cursor; the console's top edge gets a line in that colour):
  a list of the sessions to bind the tab to, and «Отвязать». Binding = `cb-connect {id, label}`: the tab is shared, the session
  gets «чекни вкладку tXXXX (url)» (its `elitra_link` watches the tab = `watch_tab`), the session bound before gets
  «отпусти вкладку tXXXX (…)» (`mcp/tab_events.py` drops the tab = `unwatch_tab`). «Отвязать» = `cb-unbind`: the session is
  released and the tab is taken back (= «Забрать», which also clears the binding). The badge menu «Консоль ▾» binds the same way.
  Binding does not change what the console shows; a click on a session tab only views that session (in this browser tab).
- 🔔 this tab's «События в консоль» (above); the switch for all tabs stays the ⋮ tile.
The binding is about the tab, both ways (the tab's user events go to the session; only that session works with the tab, see
below); writing is not: from any tab the console (also its right-click menu) writes to whichever session it shows. A hidden tab
polls the console every 5 s (at once when shown again).

#### Two-way: only the bound session works with the tab (userscript 3.26+)
The bridge knows each tab's binding (the userscript reports it, see v3.26: `tabs[tab].owner`, `owner_label`, `bound_at`; a bridge
restart learns it again from the next poll) and checks it in `run_command` against the command's `agent.id` (the MCP server
stamps every page op and `tabs` with `agent` = `{id, name, hue?}` of its session):
- **bound to this session**: its commands without `tab` go to its own tab, the one bound or used last (its last command there, or
  Yarik's last activity in it), not to the tab Yarik used last;
- **bound to another session**: refused, HTTP 409 `{ok: false, tab, bound: {session, label}, error}`; the error names the owner
  («label» (id…)) and says that Yarik re-binds the tab with 🔗 in the Elitra console of that tab; the page never sees the op;
- **unbound** (also bound to the main one by a console that did not know its id, `id ''`): every session works with it as before;
  a session with no tab of its own gets the unbound tab Yarik used last; when every shared tab is bound to other sessions its
  commands without `tab` are refused the same way (409, listing the owners);
- **no session id** (CLI, Explorer panel, the console's own commands, `tools/elitra_api.py`): unchanged, any tab, without `tab`
  the one Yarik used last.
`tabs` lists `bound: {session, label, yours}` per bound tab and `default` = where this session's commands without `tab` go. An
older userscript (no `bind` in its polls) leaves its tabs unbound in the bridge, an older bridge ignores the binding.

## CLI for Claude

All commands: `python -I bridge/elitra_bridge.py <command> [args] [--tab ID] [--frame top|ID|url-part] [--timeout S]`.
Without `--tab`, a command goes to the shared tab Yarik used last (the CLI sends no session id, so the tab binding does not
limit it; a Claude session's MCP ops do, see «Two-way» above). Results are JSON.

| Command | What |
|---|---|
| `start`, `status`, `stop`, `ping` | the server |
| `tabs` | shared tabs: url, title, frames |
| `watch [--level all\|key] [--tab ID]` | endless, one JSON line per event, flushed at once; run it under Monitor; `--tab`: only that tab **and every tab opened from it** (its `share` with `reason: child`, `from` = a watched tab; grandchildren too, also those opened shortly before the watch started: it prints `{"type":"bridge","state":"following","tabs":[...]}`) |
| `events [--since N] [--level key]` | recent events (the last 5,000 are kept in memory) |
| `snapshot` | form elements with refs (`[data-cb-ref=r12]`), dialogs, frames (each frame's elements too), page text |
| `text [selector]` | visible text of the page or an element (`--max 50000`) |
| `fill <selector> <value>` | inputs, textareas, React-controlled and Knockout (Oracle) fields, contenteditable editors (LinkedIn) |
| `select <selector> <text> [--free true]` | a `<select>` or a combobox (react-select, Oracle picklist, `[role=combobox]`): types the text, waits for the list, clicks the matching option; `--free true` picks only an exact match and otherwise keeps the typed text |
| `check <selector>`, `radio <name> <text>` | choices |
| `upload [selector] <cv/...pdf>` | attaches a file from `data/cv/` to a file input (without a selector: the CV-looking one) |
| `click <selector or text>` | refused for send / submit buttons; buttons that add an item to the form («Add skill», «Додати») are allowed |
| `hover <selector or text> [note] [--events false] [--hold S]` | (v3.19) point at an element without clicking: the cursor frames it with the note, JS hover menus / tooltips open; see «Hover» |
| `scroll [selector]`, `wait <ms>`, `eval <js>` | misc |
| `navigate <url>` | answers first, then leaves; the next command reaches the new page |
| `open <url>` | new tab, shared automatically (if it opens on the same host) |
| `autofill-plan <url>` | the plan for that URL from `data/autofill.json` (Claude runs its steps as commands) |
| `cmd '<json>'` | any op as JSON, e.g. `cmd '{"op":"radio","name":"lvl","text":"B2"}'` |
| `cmd '{"op":"css","css":"...","persist":true}'` | (v2.5) add CSS to the page; `persist` keeps it for this site on every load, `"css":""` with persist clears it |
| `screenshot [--full_page 1]` | (v3.8) PNG of the tab, also a background one → `uploads/shots/<tab>-<YYYYmmdd-HHMMSS>.png`, answers `{path, width, height, method, truncated?}`; needs the Chrome extension 1.1.0+ (see «Screenshots») |
| `ext_reload` | (v3.8) reload the Chrome extension (applies changed files in `extension/`; it re-injects its content script into open tabs) |

Long values from a file (no quoting trouble in PowerShell): `--value-file path` (also `--js-file`), e.g.
`python -I bridge/elitra_bridge.py fill "[data-cb-ref=r7]" --value-file outreach-style/drafts/<id>/post.txt`.

Element ops without `--frame` try the top page first, then each frame of the tab. A result carries `frame`.

### Events (`watch`)

One JSON per line: `seq`, `ts`, `type`, `tab`, `frame` (`top` or a frame id plus `frame_url`), and:

| type | level | fields |
|---|---|---|
| `share` / `page` | key | `url`, `title`, `summary` (h1 + start of the main text, ≤500 chars), `reason`: share, child (+ `from`), load, spa, bfcache, reconnect, frame |
| `active` | key | Yarik came back to this tab after at least a minute away: `away_s` |
| `unshare`, `gone` | key | access taken back; tab closed (no requests for 75 s) |
| `submit` | key | a form was submitted: `form`, `button` |
| `file` | key | Yarik chose a file: `field`, `files` |
| `dialog` | key | a visible modal, alert, error or toast appeared: `kind`, `text`. Not reported: hidden modals, media-player notices (Play, Mute), and "alerts" whose box is a page wrapper (longer than 500 chars or holding main / nav) |
| `selection` | key | (v2.8) Yarik selected text (sent 0.7 s after the selection stops changing): `text`, `context` (the paragraph / block around it), `path`, or `field` when selected inside an input; never from password fields |
| `click` | all | `el`: tag, text, name, href, short CSS path; only clickable things (links, buttons, inputs, roles, pointer cursor), not empty space |
| `input` | all | `field` (label, name, path) and the final `value`, after a 1.5 s pause or on leaving the field |
| `change` | all | select / checkbox / radio: `field`, `value`, `checked` |
| `mutation` | all | `kind: messages`, `text`: new messages in an open chat (at most one batch per 3 s) |

`watch` also prints `{"type": "bridge", "state": "down" | "up" | "restarted"}` when the bridge goes away or
comes back. Events and Claude's commands are appended to `data/logs/bridge-events.jsonl` (gitignored,
rotated at 20 MB).

### Errors

- `no shared tab`: Yarik has not pressed «раздать доступ» (or the tab was closed).
- `did not take the command ... NOT executed`: safe to send again.
- `took the command but sent no result ... may have run`: check with `tabs` / `text` first; never repeat a navigate.
- `not found: <selector>`: no such element in the top page or any frame.
- `refused: ... looks like a send / submit button`: by design.

Timeouts are short (20 s by default). Commands never run twice and a timed-out command never runs later.

## Screenshots (v3.8, extension 1.1.0)

`screenshot {fullPage?, clip?: {x, y, width, height, scale?}}` (CLI `screenshot`, MCP `screenshot(tab, full_page)`).
A userscript cannot capture a tab, so it hands the command to the Chrome extension `extension/` (BrowserUI Elitra)
through its content script (`window.postMessage {__elitra:'req', cmd:'screenshot', cid: <bridge command id>}`):
1. the extension's service worker asks the bridge `POST /ext/check {id, op}`: is this a command the bridge has just
   delivered? (a page could post the same message; the bridge answers once per id, only for `screenshot` / `ext_reload`);
2. it captures the sender's own tab: the visible tab of the focused window via `chrome.tabs.captureVisibleTab`
   (no debugger), anything else via `chrome.debugger` + CDP `Page.captureScreenshot`;
3. it uploads the PNG itself, `POST /ext/shot {id, data}`; the bridge saves it under `uploads/shots/` and the
   command's answer carries `{path, width, height}` from what the bridge saved (the page never sees the pixels and
   cannot choose the path).
`/ext/*` take only `Origin: chrome-extension://...` (a web page cannot forge it), plain `text/plain` POSTs (no
preflight), bodies up to 80 MB.

Background tabs: a tab that is not the visible one of its window (or whose window is behind other windows) produces
no compositor frames on Windows, so a plain `Page.captureScreenshot` waits forever, and `fromSurface:false` is refused
for extensions. The fix used here: a tiny `Page.startScreencast {maxWidth: 32, maxHeight: 32}` (every frame acked)
for the length of the capture keeps the tab painting without activating it or focusing its window (0.1–1 s per
capture in the reports: Tencent/BrowserSkill#325, ai-ecoverse/slicc-extension#251, yetone/magpie#9008).
Limits: a **minimized** window: one report captured it with the cast (5/5), another says it does not paint; if the
capture times out there, the error says to restore the window (no need to open the tab);
while the debugger is attached (well under a second) Chrome shows «BrowserUI Elitra started debugging this browser»
across its windows, which can nudge the visible page; full page (`captureBeyondViewport`) may fire a `resize` in the
page and is cut at 16384 device px (`truncated: true`); another extension debugging the same tab makes the attach fail.

## Agent cursor (v3.17, reworked in v3.22): what each Claude session does in the tab

Every page op shows on the page as the sending session's own cursor; the session does nothing for it. The MCP server
stamps each page op with `agent: {id, name, hue}` (`elitra_link.agent_info()`: session id, project folder name, the
colour the Elitra server gave the session; ops of `PAGE_OPS` only, raw `command` too); the bridge passes it through
unchanged; the userscript's `execute()` tells the cursor whose op runs (`acBegin` / `acEnd`) and `run()` calls
`actionGlow(target, label)` as before. Ops without `agent` (CLI, old MCP) share one blue cursor. States:

- **frame**: a rounded frame + caption «folder · клик / ввод / выбор / прокрутка / читаю · #step» around the element;
  follows it while it scrolls / moves (also inside scroll boxes: clipped to the box, a marker at its edge when scrolled
  out); off screen: a small marker at the nearest edge with an arrow;
- **slide**: the next element is near (< 380 px): the frame glides there directly (170–320 ms by distance, ease-out),
  so filling a form runs field to field; the field below the fold is first scrolled into view smoothly;
- **flight**: farther: the frame collapses into a glowing dot that flies there along a short curve (350–600 ms by
  distance, homing on a moving target) with a fading comet trail, then opens; a new op mid-flight retargets it keeping
  its speed (no restart, no jump);
- **typing**: `fill` types the value letter by letter (~60 chars/s with jitter; long texts: the first 54 chars one by
  one, the rest in growing chunks; ≤ 1.5 s a field; native value setter + `InputEvent` per step, `execCommand
  insertText` in contenteditable editors), caption «ввод…», then sets the final value the usual way (React / Vue /
  Knockout get exactly what an instant fill gives). Passwords type the same way (the value is never shown). Instant:
  op `instant: true` (MCP `fill(instant=true)`), «подсветка» off, reduced motion, a hidden tab. `select` / `radio` /
  `check` show the choice («выбор · Remote», «отмечено ✓») with a pulse;
- **parallel ops** of one session (ops < 700 ms apart: the MCP's parallel tool calls): one head with the name tag at
  the newest target, the others stay as numbered satellite frames tied to it by thin animated tethers in the session's
  colour; they merge back into the head when the session pauses;
- **dot**: an op without an element (eval «скрипт», script_run, upload, navigate «переход»): the dot with a ripple;
- **scan**: snapshot / text of the whole page: one soft sweep down the viewport;
- **changes**: after click / fill / select / check / radio / eval / script the page is watched 1.8 s (MutationObserver
  on `<body>`; bursts batched 250 ms; tiny, invisible, off-screen changes and our own hosts ignored; changes on /
  around the element acted on are its echo; elements that changed by themselves twice within 20 s — clocks,
  carousels, tickers — are noise and never «изменилось»): the biggest changed region elsewhere gets the cursor with
  «изменилось» (at most one flight per 400 ms; more than 60% of the screen: a sweep instead);
- **thinking**: 1.5 s without an op: a small breathing particle with a turning ring next to the last place and a live
  tag «folder · думает 12 с · ✎◉▾» (the last ops as glyphs); after 5 s it floats (0.9 s) to a dock in the top-right
  corner (one row per session, below / left of the badge and the Elitra console) so it covers nothing; the next op
  flies from there to its element;
- **done**: the bridge's `GET /agents?ids=` (polled every 1.5 s while particles show) reads each session's transcript
  tail (`~/.claude/projects/*/<id>.jsonl`): busy (a tool runs, a prompt / tool result came last, or a background agent
  of the session is writing) keeps the particle (up to 15 min); done (assistant `end_turn`, an interrupt) shows
  «готово ✓» 2.6 s with a ripple, then it goes. Old bridge (404): no polling, the particle fades after 75 s.
- **your events into the agent** (v3.24): an event of the tab that really reaches a session as a `#tab …` line (click,
  selection, submit, dialog, page; not typing) sends a small white particle from where it happened (click point,
  selection, button; the top of the page for a page change) along a short curve into that session's cursor (its dot,
  frame or dock place; no cursor on screen: a brief ghost of it in the dock), which pulses as it takes it in. Who gets
  it comes from the bridge's answer to POST /event (`fwd`: the forwarded events of the batch, `to`: the sessions whose
  followers watch the tab, `on`: «События в консоль»; off or nobody watching: nothing flies). One particle per session
  per 0.9 s (a burst of clicks: one). WAAPI transform / opacity only; reduced motion: just the pulse; top page only.
- **card**: the mouse resting on a particle, its tag or a frame caption (150 ms) shows a small card: the session's
  name (its console tab name if renamed), what it does now and its task (the session's latest request, from
  `/agents`). The overlay stays `pointer-events:none`: a passive, rAF-throttled `pointermove` listener hit-tests the
  particles, so no click on the page is taken.

Colours: one per session everywhere. The server (`server.agent_hue` / `pick_hue`: FNV-1a hash of the session id → hue,
turned by the golden angle while within 40° of another live session's) gives it in the hello answer and in
`/api/origins` / `/api/tabs` (`hue`, `color`); the MCP's `agent.hue` carries it to the cursor; the console's session
tab dot shows it. An older server / MCP: both sides hash the id the same way. Name tags, captions and particles of
different sessions are offset. A reload / navigation within the same origin keeps the cursors as particles
(sessionStorage `cbCursor`). One closed Shadow DOM host under `<html>` (never in text / snapshot), a manual popover in
the top layer (stays above `<dialog>` modals, popovers, fullscreen; re-raised when the page opens one),
`pointer-events:none`, nothing focusable; transform / opacity animations (Web Animations API, CSS `translate`), one
requestAnimationFrame loop that reads all rects first, then writes (only changed styles); `prefers-reduced-motion`: no
flight, float, ripple, typing or sweep, only fades. Hidden during `screenshot`. Off: the badge / dock switch
«подсветка» (GM value `cbGlow`). Pure helpers are tested by `node tests/test_agent_cursor.mjs`; the whole cursor on 52
lab pages by `tests/cursor_lab` (see its README; quick subset: `tests/test_cursor_lab.py`);
`bridge/tests/agent_cursor_demo.html` plays it without Tampermonkey (serve the repo over http and open that page).

### Hover (v3.19): pointing at an element without clicking

Op `hover {selector | text, note, events = true, hold = 4}` (MCP `hover`, CLI `hover <selector> [note]`), for «вот эта
кнопка» moments and for menus / tooltips that open on mouse-over. `selector` follows click's rules (snapshot ref, CSS or
the visible text of a button / link); a hidden element is refused (`not visible`). The page scrolls only when the
element's centre is off screen (smooth, `block: 'nearest'`). The cursor flies there and frames it in its **hover**
look: the `note` as the caption (default «наведение»), a pointer arrow at the point the events aim at (the centre of
the element's visible part) and a soft pulse, no click ripple; it stays `hold` s (0..30) instead of the usual 1.5 s
before turning into the idle particle (the next op of that session ends the hold at once).

`events: true` moves a virtual mouse onto the element: `pointerover`, `pointerenter`, `mouseover`, `mouseenter`,
`pointermove`, `mousemove` at that point (`pointerType: 'mouse'`, no buttons; over / move / out bubble, are cancelable
and composed; enter / leave do none of that and go to every ancestor the pointer newly enters, outer first — body and
html excluded; `relatedTarget` = the previously hovered element). The hover stays like a real mouse until an op on
another element (click, fill, select, check, radio, hover) moves it away: then `pointerout`, `pointerleave`,
`mouseout`, `mouseleave` (an op on the hovered element or inside it keeps it). One hovered element per page / frame.
It never clicks, focuses, presses keys or sends pointerdown / mousedown. **CSS `:hover` and native `title` tooltips
cannot be triggered from JavaScript** (only a real pointer does that): menus that open purely by CSS stay closed;
the result then shows `changed: false`, and the element's `title` is returned instead.

Result (after ~1 s): `hovered {tag, text, rect, type?, title?}` (a field's value is never returned), `events`,
`scrolled`, `at {x, y}`, `changed` (visible DOM changes outside the element itself within that second) and `appeared`
(lines of visible text that were not on the page before, ≤400 chars): a menu or tooltip that opened.

## Tests

- Python side: `python -I bridge/tests/test_elitra_bridge.py -v`.
- Extension (fake chrome.* API, no browser): `node bridge/tests/test_extension_shot.js`.
- Agent cursor helpers: `node tests/test_agent_cursor.mjs`; by eye: `bridge/tests/agent_cursor_demo.html`.
- Scenes and concurrent page scripts in headless Chromium (Playwright): `python -I tests/test_scenes.py -v`.
- Cheap scripts (header, panel kit, `probe`, the MCP `mod` flow, the rewritten mods): `python -I tests/test_cheap_scripts.py -v`.
- The two-way binding in the bridge (bound / another session refused / unbound / no session id, several own tabs, the `bind`
  event): `test_binding_*`, `test_bind_event_*`, `test_several_own_tabs_*` in `bridge/tests/test_elitra_bridge.py`.
- Terminal sessions in the console (termhost, a test host running the fake claude; new session, start question = waiting + the
  keyboard in the terminal, typing, one tab per origin with terminal / chat, registry waiting, a hidden tab drops its poll,
  kill + «Продолжить» = --resume, `/api/projects/add` and the bridge's `launch` op as host sessions, `cb-term-open`):
  `python -I tests/test_console_terminal.py` (`ELITRA_SHOTS=<dir>`); the transport: `node --test tests/test_term_conn.mjs`.
- One console (shared last choice, per-tab place / view since 3.28) + a binding per tab, two tabs on two origins running the real userscript and console in headless
  Chromium against a copy of the server (also the binding's effect on bridge commands and the `open` op's tab inheriting it):
  `python -I tests/test_console_shared.py` (`ELITRA_SHOTS=<dir>`: screenshots);
  per-tab «События в консоль» and «чекни / отпусти вкладку»: `.venv\Scripts\python.exe -I tests/test_user_events.py`.
- Browser: `bridge/tests/bridge_test/` has a test site (React inputs, contenteditable, file input, Send button, pushState,
  dialog, chat messages, cross-origin iframe) that runs the real userscript through a small GM_* shim. See
  `bridge/tests/bridge_test/serve_test.py` and `bridge/tests/bridge_test/scenario.py` (ops plus a series of navigations with a
  command right after each).
