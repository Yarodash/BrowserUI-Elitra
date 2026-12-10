# Parity: browser UI = Explorer Panels = MCP

Rule of parity: **every action exists three times with the same meaning** — a button in the browser UI (⋮ menu,
console, userscript badge), an Explorer Panels action (`.explorer_components/panel.json`, the API for other Claudes and
the user in File Explorer) and an MCP tool (`browser-elitra`). The HTTP API of `server.py` is the single
implementation; the three faces only call it. A function that is deliberately present in fewer faces says so in the
table (`—` = intentionally absent, with the reason).

Legend: UI = browser (⋮ menu, console, userscript badge), MCP = `browser-elitra` tool, Panel = Explorer Panels
(`.explorer_components/panel.json`; CLI helper `tools/elitra_api.py`). Explorer Panels has no free-text input, so
panel actions that need text take it from the **Windows clipboard** (copy text, press the menu item; the result is
shown in a terminal window).

| Function | UI | MCP | Panel |
|---|---|---|---|
| Start / stop server | — | `status` (starts it) | ▶ / ■ / restart (built-in) |
| Open console | ✳ button | `connect_browser` | «консоль» button, desk button |
| Connect session to console / list sessions | badge «Консоль ▾»; the console's 🔗 list (below) | `connect_browser`, `disconnect_browser`, `console_status` | — (needs a live session; list: `/api/origins`) |
| Switch the console's viewed session / project: UI only | session tabs at the top of the console window (one per main / live / chat-ready session and per project; unread dot). A click only VIEWS that session (transcript + composer target): no share, no «чекни вкладку». ONE console for all browser tabs (userscript 3.25+): the view, the window's place / size / open state and full screen are the same in every tab and site (GM storage `cbConsole`, docs/BRIDGE.md «One console, a binding per tab») | — | — (a view choice of the browser console) |
| Bind this browser tab to a session («which session is responsible for the tab»), or unbind it: UI only, page-bound | console icon button 🔗 at the right end of the session tabs, in the bound session's colour (+ a line in that colour along the console's top edge, the blue mark on that session's tab): a list of the sessions + «Отвязать». Binding shares the tab and sends the session «чекни вкладку tXXXX (url)» (userscript `cb-connect`); the session bound before gets «отпусти вкладку tXXXX» (it stops watching the tab); «Отвязать» (`cb-unbind`) releases the session and takes the tab back (= «Забрать»). Kept per browser tab by the userscript (`GM_saveTab`, `<html data-cb-bind>`). The badge menu «Консоль ▾» binds the same way and also switches the view. Two-way (userscript 3.26+): the bridge lets only the bound session work with the tab (another session's ops get 409 naming the owner; its ops without `tab` go to its own bound tab); unbound tabs are open to all | — (the session side has `watch_tab` / `unwatch_tab`; «чекни / отпусти вкладку» apply them by themselves; `tabs` shows `bound` per tab and the session's own `default`) | — (needs the live browser tab) |
| Share a tab / list tabs | badge «раздать доступ», value `tabs` | `tabs`, `status` | value `tabs` (read only); sharing is a human click by design |
| Read / drive tab (snapshot, text, fill, click, hover, select, check, radio, upload, scroll, navigate, open_tab, eval_js, css, screenshot, command) | — | same names (only on unbound tabs and the tabs bound to this session; without `tab`: the session's own bound tab, else the unbound one used last) | — (agent-only by design) |
| Point at an element without clicking (show Yarik «вот эта кнопка», open JS hover menus / tooltips) | — (Yarik has his own mouse; he sees it as the session's cursor in its hover look) | `hover` (selector, note, events, hold) | — (agent-only, page op); CLI twin `bridge/elitra_bridge.py hover <selector> [note]` (`tools/elitra_api.py` has no page ops) |
| Tab events | — | `events`, `watch_tab` / `unwatch_tab` (channel) | «Лог событий вкладок» |
| «События в консоль»: the user's actions in shared tabs pushed live to Claude sessions / the console as `#tab …` lines, on / off (global: all tabs, all sessions; kept by the server in `data/user_events.json`, `GET / POST /api/user_events`) | ⋮ tile «События в консоль» 🔔 вкл / 🔕 выкл | `user_events(on)` (no `on` = get). Off: nothing is pushed; `events` still returns the log on request | menu «Консоль» → «События юзера: вкл» / «События юзера: выкл», value «события: вкл / выкл» on the panel; CLI `tools/elitra_api.py events on\|off\|status` |
| «События в консоль» of ONE tab: on / off for that browser tab only (`off_tabs` in the same file, `GET /api/user_events?tab=tX`, `POST {on, tab}`; the global switch keeps the list) | console icon button 🔔 / 🔕 next to 🔗 (this tab) | `user_events(on, tab)` (no `on` = get; -> `tab_on`) | menu «Консоль» → «События вкладки: вкл / выкл (id вкладки из буфера)»; CLI `tools/elitra_api.py events on\|off\|status <tab>` |
| Page scripts: list / get / save / auto / remove / run | badge «▶», «авто», «■» | `scripts`, `script_get`, `script_save`, `script_auto`, `script_remove`, `script_run` | — (per-site, lives on the page) |
| Bound folders («▸ Claude») | badge, Alt+Shift+C | `launchers`, `bind_folder`, `unbind_folder` | «Claude здесь» (current folder) |
| Projects: list / add / remove | console tabs (one per project) and «+» (add; remove the current one) | `project_list` / `project_add` / `project_remove` | menu «Консоль» → «Проекты: список / добавить (путь из буфера) / убрать (id из буфера)» |
| Background tasks: list / stop / restart | ⋮ «Задачи» | `task_list` / `task_control` | menu «Консоль» → «Задачи: список / остановить / перезапустить (id из буфера)» |
| Rename a session tab (list with names) | double click or F2 on a console session tab: inline field, Enter / leaving it saves, Esc cancels, empty or the folder name = the folder name again (max 40 chars); stored by the server (`data/tab_labels.json`, `POST /api/tabs/rename`), so every browser tab shows it; the tooltip keeps the session title + folder path | `tab_list` / `tab_rename(id_or_folder, label)` | menu «Консоль» → «Вкладки сессий: список» / «Переименовать вкладку (текст из буфера: id=имя)»; CLI `tools/elitra_api.py tab list \| tab rename <id\|folder> [name]` |
| Pin / unpin links | ⋮ chips | `pin_list` / `pin_add` / `pin_remove` | menu «Консоль» → «Ссылки: закреплённые / закрепить / открепить» (URL from clipboard) |
| Console theme (looks): list / set | ⋮ «Тема» (groups «Светлые» / «Тёмные»): light: Windows XP / Осень 98 / XP Зефир / XP Небо; dark: Claude (base look) / XP Сахарная вата / XP Сакура / XP Закат / XP Y2K / XP Лаванда / XP Персик / XP Мята / XP Пудра (= `ui/themes/*.css`, live, no reload; the pastel XP ones `xp-*` are generated by `tools/gen_xp_dark.py`) | `theme_list` / `theme_set` | menu «Консоль» → «Тема: Claude / Windows XP / Осень 98 / XP Лаванда / XP Персик / XP Мята / XP Пудра / XP Сахарная вата / XP Зефир / XP Сакура / XP Закат / XP Небо / XP Y2K»; CLI `tools/elitra_api.py theme [list\|set <name>]` |
| Claude terminal sessions without terminal windows (termhost, phase 1): list with states, new (folder, new / --continue / --resume, channel flag), type, keys, resize, kill, resume, subagents | standalone page http://127.0.0.1:8791/ (`termhost/`, HTTP API + WebSocket there); a console tab via `panel.fetch` is phase 2 | — (phase 1: the sessions are for Yarik to drive; a session's own tools stay its MCP) | — (phase 1; the host is started by `server.py` / `elitra_bridge.py start`, see `termhost/autostart.py`) |
| Voice auto-record | ⋮ «Автозапись голоса», mic in context menu | — | — (needs the browser microphone) |
| Agent chat (watch / send to a background agent) | ⋮ «Задачи» → agent chat | — | — |
| Answer a UI question (`/api/answer`) | question buttons in the menu | — | — |
| Site draft: save / discard | ⋮ «Сохранить правку» / «Отменить» | — | — (page-bound) |
| Agent cursor on the page (what each session does): UI only, page-bound, per browser | userscript badge / dock switch «подсветка» (on / off, GM value `cbGlow`; each session's page ops drive its own cursor: frame, flight, «изменилось», idle particle; see docs/BRIDGE.md) | — (automatic: page ops carry `agent`) | — (a setting of the browser's userscript) |
| Pen drawing: UI only, page-bound | «Рисовать» (composer + ⋮): pen overlay, sent as a photo (`/api/draw/shot` gives the tab screenshot) | — | — |
| Drawing + voice (captions of objects) | the same «Рисовать» sheet: microphone on while open (`/api/voice/start {partials:true}`), words bound to drawn objects, numbered markers + text in the PNG, «1: …, 2: …» in the message | — | — |
| Drawing from the right-click window: UI only | «✏ Рисовать» in the right-click window: same sheet, «Готово» attaches the PNG + «1: …» captions to the element message (sent via `sendContext`) | — | — |
| Local files: Elitra on `file://` .html and .pdf | automatic: userscript `@match file:///*` (match `file` of a page script), the extension sends `file:///….pdf` to the pdf.js viewer `http://127.0.0.1:8790/pdf/web/viewer.html?file=/pdf/file?path=…` | — (open_tab / navigate with a `file:///` URL; `screenshot` works there) | — (no action; pdf.js is installed by `tools/install_pdfjs.py`) |
| Install userscript | — | — | «userscript» button |
| Build + deploy | automatic watcher | — | «Собрать и отправить в мост» |
| Tests | — | — | «Тесты моста», «Тесты доставки (канал / inbox)» |
| Logs | — | — | server log, events log, `/health` |

Gaps left on purpose:
- Voice, site drafts, share-tab click, page scripts: need the live page or the microphone (a human click or page-bound).
- Choosing the console's viewed session: a view choice of the browser console, nothing to do for an agent or a panel.
- Binding a browser tab to a session: needs the live tab (and a click); a session takes / leaves a tab's events with `watch_tab` / `unwatch_tab`, which do not bind it (a tab bound to another session still refuses its ops: only Yarik's 🔗 moves it).
- Agent chat and UI-question answers: tied to one session's conversation; Claude itself is the other party, an MCP twin would be circular.
- Panel text input: Explorer Panels has no free-text field, so text actions read the clipboard.
