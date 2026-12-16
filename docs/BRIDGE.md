# Browser Elitra: bridge (Claude in Yarik's Chrome)

Part of Browser Elitra (see ../README.md). Yarik browses LinkedIn, Djinni, DOU, NoFluffJobs, JustJoin and career
pages himself. In a tab he shares, Claude sees what happens (pages, clicks, typing, dialogs, new messages) and can
read the page, fill fields and attach a CV. **Claude sends / submits only when Yarik explicitly asked for it**
(a rule for Claude: a plain `click` does not check; a command with `nosend`, like every step of a chain, refuses such
buttons) and never touches captchas.

Parts (all in this one project):
- `server.py`: THE server process. It hosts the Elitra console (`127.0.0.1:8790`) and, in a thread, the bridge HTTP
  API (`127.0.0.1:8766`, `bridge/elitra_bridge.py`).
- `bridge/elitra_bridge.py`: the bridge server code plus the CLI Claude uses (`tabs`, `snapshot`, `watch`, ...).
- `extension/`: the Chrome extension «BrowserUI Elitra», everything that runs in the browser: the badge, sharing and binding, the
  event stream, page ops, page scripts, the console's window, screenshots (how it is built: `extension/README.md`).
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

## Install the extension

1. `chrome://extensions` → «Режим разработчика» → «Загрузить распакованное» → `D:\BrowserUI-Elitra\extension`.
2. On its «Подробнее» page switch on **«Разрешить пользовательские скрипты»** (Chrome 138+; page scripts, the console and
   `eval` need it: the badge says so and opens the page while it is off) and «Разрешить доступ к URL файлов» (local files).
3. After a change of its files: ⟳ on the card or the bridge op `ext_reload`. Open pages get the new copy by themselves.

## How it works

```
page: content.js (badge, events, ops, cursor) ──runtime messages / a port──► service worker (extension/bg/)
page: runner.js + page scripts (the page's world) ◄──chrome.userScripts──────┘      │ one long poll  POST /next
                                                                                     ▼
Claude ──MCP / CLI──► POST /cmd ► bridge 127.0.0.1:8766 (elitra_bridge.py) ► the command for (tab, frame) ► its result
```
- The service worker keeps each tab's state (`bg/tabs.js`, `chrome.storage.local`, cleared when the browser starts): its id `t…`, shared, bound, the console's view.
- ONE long poll for all shared tabs and frames (`bg/link.js`): `POST /next {link, seq, wait, clients: [{tab, frame, page, url, title,
  bind, bindl}], srev}` → `{cmds: [{tab, frame, cmd, ttl}], srev}`. It is also held while any page runs a page script, so a saved
  script reaches every open page at once. Nothing shared and no script running = no requests at all.
- A command for a page that is just loading waits in the worker up to its `ttl`; a command never runs twice, a late one never runs.
- Results: `POST /result`; events: `POST /event`; a closed tab is reported at once (`gone`).
- Reads (`text`, `snapshot`, `probe`, `screenshot`, `script`, `wait`, `eval`) run alongside, input ops (click, fill, …) one at a time.
- The bridge answers only the extension's origin and local programs; a web page cannot reach it.

## Use

Bottom-right on every page, shown while the mouse is near (150 px): **✳** opens the console, **🔗** binds the tab to a session, **⋮** is the
menu («Раздать вкладку», the site's scripts, …). The first press in a tab loads the console; until then the extension draws the
buttons itself (`extension/src/corner.js`), at once, without waiting for its worker. When the console cannot run, plain controls show
above them. Nothing is sent from a tab until it is shared. A shared tab shows the status, its id (`t…`, the id Claude uses with `--tab`; a
click copies it) (подключена / выполняю / мост выключен / подключаюсь…) and
**«Забрать»**. Access stays with the tab through reloads, links, SPA navigation, other domains and
back/forward, until the tab is closed or access is taken back. Frames inside a shared tab (Greenhouse, Lever,
Workable forms) work too; they have no badge of their own. Passwords and card fields are always sent as `***`.

A tab opened **from** a shared tab is shared at once, on any domain: a `target=_blank` link, a middle /
Ctrl / Shift click, "Open link in new tab", or a button that calls `window.open` (an ATS "Apply"), also from an iframe and with `rel=noopener`: Chrome tells the extension the real opener
(`webNavigation.onCreatedNavigationTarget`). It also takes the opener's **binding** (🔗): the new tab belongs to the same session, which
starts watching it at once (a `bind` event). A tab Yarik opens himself (Ctrl+T, a bookmark) takes nothing. Its event is `share` with
`reason: child` and `from: <opener tab id>`. A tab opened with the `open` op is shared and bound the same way.

## «▸ Claude»: open Claude Code in a folder to check the tab

The badge's ▾ menu has **«▸ Claude: <папка>»** and **«▾»**. The button (or **Alt+Shift+C** on the page)
shares the tab and has the bridge start
`claude --continue "Чекни вкладку браузера <tab id> ..., потом вызови watch_tab(<tab id>)" --dangerously-load-development-channels server:browser-elitra` (without `--continue` if that folder has no conversation in
`~/.claude/projects` yet) in the bound folder as a session of the terminal host (`termhost/`, no terminal window): the
Elitra console of that page opens its terminal (`cb-term-open`), where Claude's start question (the development-channels
warning) waits for Yarik's Enter. When the host is unavailable the badge says why and offers **«открыть в окне терминала»**
(op `launch` with `window: true`: Windows Terminal); it never falls back to a window by itself. «▾» lists the bound folders: pick one, «×» unbinds, «+ привязать папку…» asks for a path.
Bindings live in `data/launchers.json`. From any Claude session: the MCP tool `bind_folder` (default: that
session's folder), or `python -I bridge/elitra_bridge.py bind <folder> [label]` / `unbind <id>` / `launchers` /
`launch <id> [--tab ID]`. Only the fixed prompt and the tab id go on the command line, never the page's url or title.

## Page scripts: «▶ name» and «авто» on the badge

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
- **Cheap scripts: see [CHEAP_SCRIPTS.md](CHEAP_SCRIPTS.md).** A header (`// @name`, `// @match`, `// @auto`,
  `/* @css */`) replaces the script_save parameters, the `panel` kit (`mount`, `watch`, `css`, `patch`, `move`, `loop`,
  `canvas`, `listen`…) re-attaches on SPA re-renders and undoes itself on stop (no undo function), and the MCP `mod`
  (save + run + DOM facts + a cropped shot, inline) / `look` tools make a mod 2-3 calls. The `probe` op reads DOM facts
  from the content script; `navigate {reload: true}` reloads; a `script` run on a page that
  ignored new code answers `stale: …` instead of running the old copy.

### The script's panel: widgets, like Explorer Panels

Each script declares its own controls on the badge (`widgets`, left to right); the extension only draws them and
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
Settings (`slider`, `toggle`, `select`) are kept per script in the extension's storage, across reloads.

In the script: `panel.get(name)` (current setting), `panel.values`, `panel.on(name, fn)` (`fn(value)` when a
setting changes, `fn()` for a button's action; returns an unsubscribe), `panel.set(name, value)` (show a value in
text / status widgets; for a setting it also moves the control and saves it), `panel.slot(name)` (an element in the
badge for anything the widgets do not cover; removed when the script stops), `panel.flash(text)`,
`panel.fetch(url, {method, body})` (GET or POST with a JSON body to a local server `http://127.0.0.1:<port>/…` past
the site's CSP, through the extension, with the header `X-Claude-Page-Script: <script id>` that a plain web page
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
- The code runs in the page's own world through `chrome.userScripts` (past any CSP, GitHub and Gmail included; as often as needed). Only
  the scripts that start are loaded into a page. `extension/runner.js` is the page's side: `panel`, the kit, scenes.
- A static `css` (`data/page-scripts/<id>.css`; `script_save` op / CLI `--css-file` / MCP `css`, `""` removes it) of an «авто» or running
  script is in the page before its body is drawn, so a navigation never flashes the unstyled page.
- The extension keeps a copy of the scripts: the buttons and auto-run work in unshared tabs and with the bridge down. A saved script
  reaches every open page that runs a script at once and is swapped in place; other pages take it with the next load.
- Scenes (one per tab, switching without a flash) and scripts running side by side: [SCENES.md](SCENES.md).
- **The console is loaded lazily**: the page script `elitra-console` goes into a browser tab only once Yarik opened it there («Консоль» on
  the badge, right Ctrl alone — also inside an iframe — or ` / ё). Reloads and other sites in that tab keep it.

## MCP server

`mcp/browser_elitra_mcp.py` exposes the bridge as MCP tools (`tabs`, `events`, `snapshot`, `text`, `fill`, `click`, `hover`,
`press_key`, `type_text`, `drag`, `dialog`, `page_console`, `network`, `wait_for`, `history`, `show_tab`, `video_frames`, `listen`, `save_file`, `files`,
`select`, `check`, `radio`, `upload`, `scroll`, `navigate`, `open_tab`, `close_tabs`, `group_tabs`, `eval_js`, `css`, `screenshot`, `command`, `status`,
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

### One console, a binding per tab
The Elitra console is the page script `elitra-console` (`browser/mount.js` + `browser/store.js` + `ui/App.jsx`). Its settings
(`{open, geo: {right, top, width, height}, full, pinned, quake, origin, originLabel, proj, term, font, tchat, order}`) are kept by the extension
(`extension/src/console.js`), published as `<html data-cb-console>` (JSON) and changed by the page with the window event
`cb-console-set` (detail: a JSON patch, `null` removes a key). Every key belongs to the browser tab, except `tchat` (which sessions'
terminals show the chat) and `order` (of the session tabs): those are common to all tabs. A new tab (Ctrl+T) starts from the last choice
made anywhere, a tab opened from another one takes that one's view. Without that attribute (the desk app) the console keeps them
per site in localStorage.
The console shows the chat in every tab, bound or not.
What differs per tab is its **binding**: the Claude session responsible for the tab, `{id, label}` (id `''` = the main one) or none,
kept with the tab (survives reloads and navigations to other sites) and published as `<html data-cb-bind>` (JSON; no
attribute = not bound). Two icon buttons:
- 🔗 in the bottom-right corner, shown when the mouse comes near (in the bound session's colour, the same as its tab dot and its agent cursor; the console's top edge gets a line in that colour):
  a list of the sessions to bind the tab to, and «Отвязать». Binding = `cb-connect {id, label}`: the tab is shared, the session
  gets «чекни вкладку tXXXX (url)» (its `elitra_link` watches the tab = `watch_tab`), the session bound before gets
  «отпусти вкладку tXXXX (…)» (`mcp/tab_events.py` drops the tab = `unwatch_tab`). «Отвязать» = `cb-unbind`: the session is
  released and the tab is taken back (= «Забрать», which also clears the binding). The badge's ▾ menu binds the same way.
  The tab is in the session's Chrome tab group exactly as long as it is bound («Claude's own tabs» below).
  Binding does not change what the console shows; a click on a session tab only views that session (in this browser tab).
- 🔔 at the right end of the session tabs: this tab's «События в консоль» (above); the switch for all tabs stays the ⋮ tile.
The binding is about the tab, both ways (the tab's user events go to the session; only that session works with the tab, see
below); writing is not: from any tab the console (also its right-click menu) writes to whichever session it shows. A hidden tab
polls the console every 5 s (at once when shown again).

#### Two-way: only the bound session works with the tab
The bridge knows each tab's binding (the extension reports it with every poll and at once as a `bind` event: `tabs[tab].owner`, `owner_label`, `bound_at`; a bridge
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
`tabs` lists `bound: {session, label, yours}` per bound tab and `default` = where this session's commands without `tab` go.

## Claude's own tabs

A session opens tabs itself, nothing has to be shared for it: MCP `open_tab(url, active, group)`, `close_tabs(tabs)`, `group_tabs(tabs, group)`
(bridge ops `open`, `close`, `group`). The extension's worker does them (`extension/bg/browser.js`), no page takes part.

- **Open**: the tab is shared, bound to the session and joins the **Chrome tab group named after it**: its name in the console's tab (a
  renamed tab's name, else the folder), in the Chrome colour nearest to the session's. It opens in the background, in the window where the
  session's tabs are, else in the one used last; `active` brings it to the front. The answer `{tab, url, title, group, loaded}` comes once the page is there, so the next
  command can use it; `loaded: false`: it did not load within 15 s (the tab is there and can be closed). Only `http(s)://` and `file:///`.
- **Close**: only tabs bound to the session, all or none of the list. A page that asks whether to leave it stays open until Yarik answers (`left`).
- **The binding decides** (`settle()` in `browser.js`): a tab bound to a session is in that session's group, always and only then, whoever bound it
  (🔗, `open_tab`, a link from a bound tab). No group yet: it is made. «Отвязать» / «Забрать»: the tab leaves the group and stays open. Moved by
  hand against this, it goes back (a bound tab dragged out, another tab dropped in). A group lives in one window, so a session has one in each
  window with its tabs. Only a pinned tab is outside: Chrome has none in groups; unpinned it joins. After a browser start nothing is bound, so
  the groups Chrome restores are dissolved, their tabs stay.
- **Group** (op): `group` = a further group, titled «session: group», for the tabs given. A group Yarik renamed keeps that name.
- Groups belong to the session id, so two sessions of one folder have a group each (same name, usually another colour).
- The CLI has no session: its `open` gives a shared tab bound to nobody, in no group.
- For this the worker keeps its long poll while the server runs, also with nothing shared (one request to 127.0.0.1 per 20 s). Without a server it
  looks every 30 s (`chrome.alarms`).

## Bound tabs stay awake

Chrome slows a tab nobody looks at: timers once a second (after 5 minutes once a minute), no frames, in the end it is frozen or discarded. For a
tab bound to a session `extension/bg/awake.js` prevents it: `autoDiscardable: false`, and the debugger's `Emulation.setFocusEmulationEnabled`,
which counts as a capture of the tab (Playwright keeps its pages awake the same way). That alone leaves a page that draws at 1 frame per second,
as its frames are shown nowhere; so while Yarik is not in the tab a 32x32 `Page.startScreencast` takes them (`paint` in `bg/debugger.js`; its
frames are not acked: no traffic, and Chrome draws on). Measured in Chromium, a page that draws all the time: not bound 1 timer tick and 0 frames per
second, bound 100 and 112-160, also on another site, in a covered and in a minimized window. Released: it ends at once. A page that is
still costs nothing; one that animates costs as much as a visible one.

- **The bar**: while a debugger is attached Chrome shows «BrowserUI Elitra started debugging this browser» in every window. Only the switch
  `--silent-debugger-extension-api` on Chrome's command line (its shortcut) turns that off. Without it the worker notices the bar (the pages
  lose its height), lets go after a few seconds and keeps nothing awake until Chrome is started again (`barred` in `storage.session`); bound tabs
  are then only never discarded. «Cancel» on the bar does the same.
- **The page thinks Yarik is looking at it**: `visibilityState` 'visible', `hasFocus()` true. A messenger may mark messages read or not notify.
- **Our own code must not ask the page**: the worker tells the truth, `<html data-cb-away>` = `hidden` | `blurred` | absent, event `cb-away` on
  `window`. Console: `isSeen` / `isUsed` / `onSeen` of `ui/seen.js`; content script: `hidden()` / `onHidden()` of `src/away.js`; page scripts: `loop`
  knows it already.
- One extension can attach to a tab only once: every use of `chrome.debugger` goes through `bg/debugger.js` (`hold` / `release`).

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
| `upload [selector] <cv/...pdf>` | attaches a file from `data/cv/` to a file input (without a selector: the CV-looking one); any other file: see «DevTools ops» |
| `click <selector or text>` | a send / submit button only when Yarik explicitly asked to send; with `nosend` (chains) it is refused, buttons that add an item to the form («Add skill», «Додати») are allowed |
| `hover <selector or text> [note] [--events false] [--hold S]` | point at an element without clicking: the cursor frames it with the note, JS hover menus / tooltips open; see «Hover» |
| `press <key> [selector]`, `keys <selector> <text>`, `drag <from> <to>`, `history <back\|forward\|reload>`, `dialog <true\|false> [text]` and more | see «DevTools ops» |
| `scroll [selector] [--dy 400]`, `wait <ms>`, `eval <js>` | misc |
| `navigate <url>` | answers first, then leaves; the next command reaches the new page |
| `open <url> [--active 1]`, `close <ids>` | a new tab, closing tabs; see «Claude's own tabs» |
| `autofill-plan <url>` | the plan for that URL from `data/autofill.json` (Claude runs its steps as commands) |
| `cmd '<json>'` | any op as JSON, e.g. `cmd '{"op":"radio","name":"lvl","text":"B2"}'` |
| `cmd '{"op":"css","css":"...","persist":true}'` | add CSS to the page; `persist` keeps it for this site on every load, `"css":""` with persist clears it |
| `screenshot [--full_page 1]` | PNG of the tab, also a background one → `uploads/shots/<tab>-<YYYYmmdd-HHMMSS>.png`, answers `{path, width, height, method, truncated?}`; see «Screenshots» |
| `ext_reload` | reload the Chrome extension (applies changed files in `extension/`; it re-injects its content script into open tabs) |

Long values from a file (no quoting trouble in PowerShell): `--value-file path` (also `--js-file`), e.g.
`python -I bridge/elitra_bridge.py fill "[data-cb-ref=r7]" --value-file outreach-style/drafts/<id>/post.txt`.

Element ops without `--frame` try the top page first, then each frame of the tab. A result carries `frame`.

### Events (`watch`)

One JSON per line: `seq`, `ts`, `type`, `tab`, `frame` (`top` or a frame id plus `frame_url`), and:

| type | level | fields |
|---|---|---|
| `share` / `page` | key | `url`, `title`, `summary` (h1 + start of the main text, ≤500 chars), `reason`: share, child (+ `from`), load, spa, bfcache, reconnect, frame |
| `active` | key | Yarik came back to this tab after at least a minute away: `away_s` |
| `unshare`, `gone` | key | access taken back; tab closed |
| `submit` | key | a form was submitted: `form`, `button` |
| `file` | key | Yarik chose a file: `field`, `files` |
| `dialog` | key | a visible modal, alert, error or toast appeared: `kind`, `text`. Not reported: hidden modals, media-player notices (Play, Mute), and "alerts" whose box is a page wrapper (longer than 500 chars or holding main / nav) |
| `dialog` with `kind` alert, confirm, prompt, beforeunload | key | the page asks with Chrome's own dialog and stands still until somebody answers (op `dialog`); only in a tab kept awake |
| `download` | key | a download of the tab: `url`, `state` (started, complete, interrupted), `path` (full when complete) |
| `dom` | all | only after op `listen`: `event`, `el`, `key`, `trusted` |
| `selection` | key | Yarik selected text (sent 0.7 s after the selection stops changing): `text`, `context` (the paragraph / block around it), `path`, or `field` when selected inside an input; never from password fields |
| `click` | all | `el`: tag, text, name, href, short CSS path; only clickable things (links, buttons, inputs, roles, pointer cursor), not empty space |
| `input` | all | `field` (label, name, path) and the final `value`, after a 1.5 s pause or on leaving the field |
| `change` | all | select / checkbox / radio: `field`, `value`, `checked` |
| `mutation` | all | `kind: messages`, `text`: new messages in an open chat (at most one batch per 3 s) |

`watch` also prints `{"type": "bridge", "state": "down" | "up" | "restarted"}` when the bridge goes away or
comes back. Events and Claude's commands are appended to `data/logs/bridge-events.jsonl` (gitignored,
rotated at 20 MB).

### Errors

- `no shared tab`: Yarik has not pressed «Раздать вкладку» (or the tab was closed).
- `did not take the command ... NOT executed`: safe to send again.
- `took the command but sent no result ... may have run`: check with `tabs` / `text` first; never repeat a navigate.
- `not found: <selector>`: no such element in the top page or any frame.
- `refused: a send / submit button ...`: by design, chains and `save` never send.

Timeouts are short (20 s by default). Commands never run twice and a timed-out command never runs later.

## DevTools ops

What Claude does with the debugger (`chrome.debugger`, shared: `extension/bg/debugger.js`): all of it works in a tab nobody looks at.
`bg/input.js` + `src/real.js`: input; `bg/inspect.js`: the rest, done by the worker itself, so it works while the page stands still.

| Op (MCP tool) | What |
|---|---|
| `click {selector, real}`, also `button: right \| middle`, `double`, `modifiers: [Control…]`, `x` + `y` instead of the selector (`click`) | a real mouse: `isTrusted`, user activation, `:hover`. Waits ≤ 2.5 s until the element stands still and is on top, else `covered: …`. The plain click stays `el.click()` |
| `press {key, selector?}` (`press_key`), `keys {text, selector?, slowly?, submit?}` (`type_text`) | real keys (US layout; `Control+a`, `Shift+Tab`); text goes in after what the field holds |
| `drag {from, to \| dx, dy}` (`drag`) | HTML5 drag and drop and plain mouse drags (sliders, canvas) |
| `upload {selector, paths}` (`upload`) | any files by full path, through the page's own file chooser; `selector` may be the button that opens it. The bridge refuses keys and password files (`SECRET_FILE`). Needs «Разрешить доступ к URL файлов» |
| `scroll {dx, dy, selector?}`, `select {values}` | by pixels; `<select multiple>` |
| `dialog {accept, text?}` (`dialog`) | answers alert / confirm / prompt / «leave the page?». The op that made the page ask returns `dialog: {kind, text}` at once; until the answer page ops are refused. Nothing is answered by itself: Yarik can do it in Chrome, too |
| `console {level?, limit?, clear?}` (`page_console`) | messages, uncaught errors, failed loads since the page was loaded (Chrome keeps them), iframes too. Nothing runs between the calls |
| `network {filter?, request?, all?, reload?, limit?, clear?, off?}` (`network`) | requests; recording starts with the first call and ends 10 min after the last. `request`: the body of one (text ≤ 100 KB). `reload`: load the page again with the record on. Tokens, passwords, cookies: `***` |
| `idle {timeout}` (`wait_for(network_idle)`) | the page is loaded and nothing has been on its way for 0.5 s (not counting WebSocket / EventSource) |
| `tree {grep?, selector?, depth?}` (`snapshot(tree=true)`) | the accessibility tree with refs `[data-cb-ref=a12]`, iframes and open shadow roots included, Elitra's own UI left out; ≤ 50 KB |
| `history {go}` (`history`), `show` (`show_tab`) | back, forward, reload (answers when it is there); bring the tab to the front |
| `save {selector \| url, all, name, to}` (`save_file`), `files {limit}` (`files`) | files of the site, see below |
| `video {frames, interval, selector?}` (`video_frames`) | a burst of JPEGs (≤ 640 px) of the playing video, each with its time |
| `listen {events, selector?, off?}` (`listen`) | further DOM events of the tab as events `dom`, also on its next pages. Letters typed into a field come as `•`, a password's value as `***` |

### Files of a site (`save_file`, `files`)

`save {selector | url, all?, name?, to?}` (MCP `save_file`) answers the full path of each file: a picture (the very bytes the page has loaded),
a video file, canvas, svg, a linked file; anything else is pressed with a real click and the download it starts is caught. Default place:
`uploads/files/<session>/`; `to`: a folder or a file name (MCP: relative to the session's project). Nothing is overwritten («name (2)»).

Chrome's own way would end in its downloads folder, or, with «Спрашивать, куда сохранять» on, in a window that waits for Yarik (no extension can
switch that off). So a download that an op of Claude starts (`click`, `press`, `keys`, `eval`, `navigate`, `save`; 8 s) is taken over in
`bg/files.js`: while Chrome waits for a name (`downloads.onDeterminingFilename`), the extension fetches the file itself with the site's
cookies, then cancels Chrome's download. What cannot be fetched a second time (a form's answer, a one-time address, a blob the page threw
away) stays Chrome's. Yarik's own downloads are not touched; those in a bound tab are only noted.

`files {limit, all, wait}`: everything saved (these files, downloads, screenshots) with full paths, newest first, the session's own
(`data/files.jsonl`). A file that came by itself is also told in the next result for that tab: `saved: [{path, …}]`.

In chains Enter is refused where it would send (a form with a send button, a chat's field), like the click on that button.
Not possible from an extension: a separate profile or a headless window (the claude-browser MCP has them).

## Screenshots

`screenshot {fullPage?, clip?: {x, y, width, height, scale?}}` (CLI `screenshot`, MCP `screenshot(tab, full_page)`).
The content script passes the command to the service worker (`extension/bg/capture.js`), which captures that tab: the visible tab of the
focused window with `chrome.tabs.captureVisibleTab` (no debugger), anything else with `chrome.debugger` + CDP `Page.captureScreenshot`. The
worker uploads the PNG itself (`POST /shot`, once per command); the bridge saves it under `uploads/shots/` and answers with `{path, width,
height}`. The page never sees the pixels and cannot choose the path.

Background tabs: a tab that is not the visible one of its window (or whose window is behind other windows) produces
no compositor frames on Windows, so a plain `Page.captureScreenshot` waits forever, and `fromSurface:false` is refused
for extensions. The fix used here: a tiny `Page.startScreencast {maxWidth: 32, maxHeight: 32}` (feature `paint` in `bg/debugger.js`)
for the length of the capture keeps the tab painting without activating it or focusing its window (0.1–1 s per
capture in the reports: Tencent/BrowserSkill#325, ai-ecoverse/slicc-extension#251, yetone/magpie#9008).
Limits: a **minimized** window: one report captured it with the cast (5/5), another says it does not paint; if the
capture times out there, the error says to restore the window (no need to open the tab);
while the debugger is attached (well under a second) Chrome shows «BrowserUI Elitra started debugging this browser»
across its windows, which can nudge the visible page; full page (`captureBeyondViewport`) may fire a `resize` in the
page and is cut at 16384 device px (`truncated: true`); another extension debugging the same tab makes the attach fail.

## Agent cursor: what each Claude session does in the tab

Every page op shows on the page as the sending session's own cursor; the session does nothing for it. The MCP server
stamps each page op with `agent: {id, name, hue}` (`elitra_link.agent_info()`: session id, project folder name, the
colour the Elitra server gave the session; ops of `PAGE_OPS` only, raw `command` too); the bridge passes it through
unchanged; `extension/src/client.js` tells the cursor (`extension/src/cursor.js`) whose op runs (`acBegin` / `acEnd`) and `run()` calls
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
- **thinking**: 0.4 s without an op: a small breathing particle with a turning ring next to the last place and a live
  tag «folder · думает 12 с · ✎◉▾» (the last ops as glyphs); 0.4 s later it floats (0.9 s) to a dock in the top-right
  corner (one row per session, below / left of the badge and the Elitra console) so it covers nothing; the next op
  flies from there to its element;
- **done**: the bridge's `GET /agents?ids=` (polled every 1.5 s while particles show) reads each session's transcript
  tail (`~/.claude/projects/*/<id>.jsonl`): busy (a tool runs, a prompt / tool result came last, or a background agent
  of the session is writing) keeps the particle (up to 15 min); done (assistant `end_turn`, an interrupt) shows
  «готово ✓» 2.6 s with a ripple, then it goes. No answer: the particle fades after 75 s.
- **your events into the agent** : an event of the tab that really reaches a session as a `#tab …` line (click,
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
tab dot shows it. Name tags, captions and particles of
different sessions are offset. A reload / navigation within the same origin keeps the cursors as particles
(sessionStorage `cbCursor`). One closed Shadow DOM host under `<html>` (never in text / snapshot), a manual popover in
the top layer (stays above `<dialog>` modals, popovers, fullscreen; re-raised when the page opens one),
`pointer-events:none`, nothing focusable; transform / opacity animations (Web Animations API, CSS `translate`), one
requestAnimationFrame loop that reads all rects first, then writes (only changed styles); `prefers-reduced-motion`: no
flight, float, ripple, typing or sweep, only fades. Hidden during `screenshot`. Off: the badge / dock switch
«подсветка» . Pure helpers are tested by `node tests/test_agent_cursor.mjs`; the whole cursor on 52
lab pages by `tests/cursor_lab` (see its README; quick subset: `tests/test_cursor_lab.py`).

### Hover: pointing at an element without clicking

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

`npm test` (= `python tests/run_all.py`, optionally with a part of a name) runs everything. The browser suites use the REAL extension in
headless Chromium with a throw-away server and bridge (`tests/ext_harness.py`; needs Playwright, else they are skipped):

| Suite | What |
|---|---|
| `bridge/tests/test_elitra_bridge.py` | the bridge without a browser: the poll, commands, binding, events, scripts |
| `tests/test_extension.py` | sharing, what a new tab inherits, ops, CSP, worker stop / server restart / extension reload, the lazy console |
| `tests/test_awake.py` | a hidden bound tab runs at full speed, an unbound one does not; screenshots, another site (Chromium without Playwright) |
| `tests/test_devtools.py` | real mouse and keys, drag, files, dialogs, console, requests, accessibility tree, history, video, saved files and downloads, `listen` (Chromium without Playwright) |
| `tests/test_forms.py` | forms: React, contenteditable, comboboxes, uploads, frames, refused «Send», notices, the dock |
| `tests/test_scenes.py`, `tests/test_cheap_scripts.py` | page scripts: scenes, hot swap, the panel kit, `probe`, the MCP `mod` flow |
| `tests/test_console_shared.py` | the real console in two tabs: view per tab, binding, 🔔, font, pin, hotkeys |
| `tests/test_console_terminal.py` | Claude sessions in the console's terminal (a test host, a fake claude) |
| `tests/test_bridge_latency.py` | how fast ops are; a slow op holds up nothing; the MCP `chain` |
| `tests/test_cursor_lab.py`, `tests/test_agent_cursor.mjs`, `tests/test_agent_hue.py` | the agent cursor |
