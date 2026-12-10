# Elitra infra: router, infra session, task requests, cron

Elitra is the core that every Claude Code session on this machine shares. One session is the **infra session**:
the main Elitra session (`projects.json` → project `elitra`, `default: true` in `/api/origins`, cwd
`D:\BrowserUI-Elitra`). It owns Elitra, watches other sessions' requests, runs agents for them and reviews fixes.

Rule of parity: **every action exists three times with the same meaning** — a button in the browser UI (⋮ menu),
an Explorer Panels action (`.explorer_components/panel.json`, the API for other Claudes and the user in File
Explorer) and an MCP tool (`browser-elitra`). The HTTP API below is the single implementation; the three faces
only call it.

## 1. Prompt router («Открыть Claude» from any site)

User types a prompt (any site: ⋮ menu field «Открыть Claude…», or Alt+Shift+C opens the same field).
`POST /api/route {prompt, tab?, url?, title?}` → server:
1. Collects candidates: live origins from `/api/origins` (id, cwd, title, last activity, default flag) + bound
   folders (`data/launchers.json`) + registered projects (`/api/projects`).
2. Asks **Sonnet** once, headless: `claude -p --model sonnet --output-format json --json-schema <schema>`
   (no tools, cwd = a temp dir), with the prompt, the page url/title and the candidate list. Answer schema:
   `{"action": "send"|"continue"|"new"|"infra", "origin": "<session id>|null", "folder": "<path>|null", "reason": "<one line>"}`
   - `send` — deliver to a live session that already works on this (same project/topic).
   - `continue` — no live session, but a folder fits: open `claude --continue` there with the prompt.
   - `new` — fresh session in `folder`.
   - `infra` — the request is about Elitra itself (browser console, bridge, MCP, panels, cron) or nothing fits:
     send to the infra session (or `--continue` in D:\BrowserUI-Elitra if it is not live).
3. Executes: `send`/`infra` live → same path as `/api/send` with `origin`; otherwise spawn like
   `/api/projects/add` does (`wt.exe -w new -d <folder> claude [--continue] "<prompt + tab hint>" --dangerously-load-development-channels server:browser-elitra`).
   The flag comes from the single `infra.CHANNEL_FLAG` / `infra.terminal_cmd` (also used by `/api/projects/add`; the badge launcher
   in the bridge and `.explorer_components/panel.json` carry the same text, checked by `tests/test_one_channel.py`).
   If a tab is given, the prompt gets the suffix «(вкладка tXXXX: url)» and the tab is shared first.
4. Returns `{ok, decision, delivered_to | spawned_pid}` and appends a line to `data/route.jsonl`.
   On a router failure (claude missing, timeout 60 s, bad JSON) → fall back to `infra`.

## 2. Infra requests (other folders ask the infra session for work)

Any session (any folder) asks the infra session to do a task:
`POST /api/infra/request {from_origin?, from_folder, task, priority?: "normal"|"urgent"}` →
stored in `data/infra_requests.jsonl` as `{id, ts, from_origin, from_folder, task, status: "new"}` and delivered to
the infra session inbox as `[запрос из <folder> #<id>] <task>`.
- `GET /api/infra/requests?status=` — list. `POST /api/infra/update {id, status: "accepted"|"in_progress"|"done"|"rejected", note, agent?}`.
- Status changes are sent back to the requester origin's inbox as `[infra #<id>] <status>: <note>` (if live).
The infra session answers each request by starting a background Agent (model sonnet) in the requester's folder
context, records `agent` in the request, and reports done/rejected.

Bug reports and fixes in Elitra itself: any session may edit D:\BrowserUI-Elitra and **commit** a focused fix
(`git add <files>; git commit -m "fix(<area>): ..."`, never `git add -A`, never amend/force/reset others' work),
then `POST /api/infra/request` with `task: "review commit <sha>: <what/why>"`. The infra session reviews
`git log` periodically (every ~30 min) and on each such request.

## 3. Cron from a prompt (Haiku, once)

`POST /api/cron/add {text}` — free text like «каждый будний день в 9:00 проверь почту и напиши в сессию job».
Server asks **Haiku** once: `claude -p --model haiku --output-format json --json-schema <schema>` →
`{"cron": "<5-field cron, local time>", "title": "<short>", "prompt": "<what to send/run>", "target": {"kind": "origin"|"folder"|"infra", "origin": "...", "folder": "..."}, "summary_ru": "<human readable schedule>"}`.
Stored in `data/cron.json` as `{id, created, source_text, cron, title, prompt, target, enabled, last_run, next_run, last_result}`.
After that the job is plain data: Haiku is never called again for it.
- Scheduler thread in server.py (checks every 20 s, local time, no catch-up of missed runs except one run if the
  server was down at the scheduled minute and it is < 10 min late). Cron parsing: use `croniter` (add to
  requirements.txt) — do not hand-roll.
- Firing: target live origin → deliver to its inbox as `[cron «title»] prompt`; folder/infra not live → spawn
  `claude --continue` in the folder (infra → D:\BrowserUI-Elitra) with the prompt.
- `GET /api/cron` list · `POST /api/cron/update {id, enabled?, cron?, prompt?, target?}` · `POST /api/cron/remove {id}` · `POST /api/cron/run {id}` (run now).

## 4. Elitra always on

Elitra (server.py: console 8790 + bridge 8766) starts at Windows logon, hidden: a Startup shortcut / .vbs that runs
`D:\BrowserUI-Elitra\.venv\Scripts\pythonw.exe -I D:\BrowserUI-Elitra\bridge\elitra_bridge.py start`
(that command is idempotent: it does nothing if the server runs).

## Debugging Elitra (for any session)

- Server log: `data/logs/elitra-server.log`; bridge events: `data/logs/bridge-events.jsonl`; route/cron/infra: `data/route.jsonl`, `data/cron.json`, `data/infra_requests.jsonl`.
- Health: `GET http://127.0.0.1:8790/health`; bridge: `python -I bridge/elitra_bridge.py status`.
- Tests: `.venv\Scripts\python.exe -I bridge/tests/test_elitra_bridge.py`, `.venv\Scripts\python.exe -I tests/test_infra.py`.
- Never kill processes by name or pattern, never take port 8790/8766 for something else. Restart the server only
  through Explorer Panels («restart» of service console) or by asking the infra session.

## 5. Infra agent (managed by the server) and the admin page — phase 2

The infra session is a **managed Claude process owned by server.py**, not a manually started terminal:
- Started by the server (and at server start if `data/infra/settings.json` → `autostart: true`, default true):
  `claude -p --input-format stream-json --output-format stream-json --verbose --permission-mode <settings.permission_mode, default "auto"> --model <settings.model, default opus> --append-system-prompt-file infra/BASE_PROMPT.md -n "Elitra infra"`
  in D:\BrowserUI-Elitra, with `--continue` (restart mode "continue") or without (mode "fresh"). The server keeps
  its PID, writes user turns to its stdin, reads its stream-json stdout into `data/infra/transcript.jsonl`, and
  registers it as the default origin (messages to infra/default go to its stdin).
- Base prompt: `infra/BASE_PROMPT.md` (in git). Every change via API also copies the old version to
  `data/infra/prompt_history/<ts>.md`.
- API: `GET /api/infra/agent` (status: pid, alive, started, mode, model, permission_mode, last output ts) ·
  `POST /api/infra/agent/send {text}` · `GET /api/infra/agent/transcript?since=` · `POST /api/infra/agent/restart {mode: "continue"|"fresh"}` ·
  `POST /api/infra/agent/stop` · `GET/POST /api/infra/prompt {text}` · `GET /api/infra/prompt/history` ·
  `GET/POST /api/infra/settings {model, permission_mode, autostart, review_every_min}`.
- The agent itself can call `infra_restart(mode)`, `infra_prompt_get()`, `infra_prompt_set(text)` (MCP tools).
  Restart from inside: the server waits ~2 s after the API reply, then kills **only that PID** and starts it again.
- Background agents of the infra agent (`infra_agents.py`): `GET /api/infra/agents` → `{agents: [{key, name, model, task, percent,
  note, updated_ago_s, request, status, source}], active}`; sources: `agents/<key>.json` (progress the agent writes) + the infra
  agent's stream (`agent_start` / `agent_event` records in `data/infra/transcript.jsonl`; key = `agents\<key>.json` found in the
  Agent prompt). Stream records also carry `agent_launch` (tool_use id → agentId), `agent_resume` (SendMessage to an agentId) and `agent_event`
  as JSON `{task_id, status, summary, raw}`; a launch is glued to `agents/<key>.json` by key, json `run_id` (agentId), description
  words, then time, so one agent = one row (`source` shows `stream+file`). status: running · stuck (live run — started after the
  last infra-agent process start — with no update > 5 min) · done (task-notification completed, or percent 100) · stopped
  (stopped/killed/failed, text in note; a SendMessage resume makes it live again) · interrupted («оборван перезапуском»: launched
  before the last process start/stop marker `запущен pid …` in the stream, not finished; grey, not counted as active) · stale
  (file only, silent > 1 h); done/stopped/interrupted/stale kept 24 h.
  `POST /api/infra/agents/message {key, text}` / `/stop {key}` do not touch processes: the infra agent gets
  `[агенту <key>] <text>` / `[остановить агента <key>]` on stdin and does SendMessage / TaskStop itself.
- Admin page `http://127.0.0.1:8790/admin` (and a «Инфра-агент» section in the ⋮ menu linking to it): status,
  chat with the agent (transcript + input), base prompt editor with Save / history / revert, buttons with text
  labels «Перезапустить (с историей)», «Новая сессия», «Остановить», settings form.
- Same functions in Explorer Panels (status value + actions) and MCP (`infra_agent_status`, `infra_agent_send`,
  `infra_restart`, `infra_prompt_get/set`).
- All agent work is dispatched through the infra agent: `/api/infra/request` items are fed to it; it runs Agents.

## Parity table

Legend: UI = browser (⋮ menu, console, userscript badge), MCP = `browser-elitra` tool, Panel = Explorer Panels
(`.explorer_components/panel.json`; CLI helper `tools/elitra_api.py`). Explorer Panels has no free-text input, so
panel actions that need text take it from the **Windows clipboard** (copy text, press the menu item; the result is
shown in a terminal window). `—` = intentionally absent.

| Function | UI | MCP | Panel |
|---|---|---|---|
| Route a prompt (router) | ⋮ «Открыть Claude…» / Alt+Shift+C | `route_prompt` | Infra menu → «Роутер» (clipboard) |
| Infra request: create | ⋮ «Запросы к инфре» (field + «Отправить») | `infra_request` | Infra → «Infra: запрос» (clipboard) |
| Infra requests: list | ⋮ «Запросы к инфре» (open ones) | `infra_requests` | Infra → «Infra: список»; value `infra` counter |
| Infra request: set status | — (infra agent's job) | `infra_update` | Infra → «Infra: статус» (clipboard «id статус заметка») |
| Cron: add / list | ⋮ «Cron» («Создать» + list) | `cron_add` / `cron_list` | Infra → «Cron: добавить» (clipboard) / «список» |
| Cron: enable / disable | ⋮ «Cron» «Вкл / Выкл» | `cron_update` | Infra → «включить / выключить» (id from clipboard); cron/prompt/target edits: MCP / API only |
| Cron: remove / run now | ⋮ «Cron» «Удалить» / «Запустить сейчас» | `cron_remove` / `cron_run` | Infra → «удалить» / «запустить сейчас» (id from clipboard) |
| Infra agent: status | ⋮ «Инфра-агент» status line; `/admin` | `infra_agent_status` | value `infra-agent`; CLI `agent status` |
| Infra agent: restart (continue) / new session / stop / start | ⋮ «Перезапустить» / «Новая сессия»; `/admin` (+ «Остановить») | `infra_restart(mode)` | Infra → «Инфра-агент: Перезапустить / Новая сессия / Остановить / Запустить» |
| Background agents: list (status, %, note) | `/admin` «Агенты» (refresh 5 s); ⋮ «Инфра-агент» (count + active list) | `infra_agents` | value `agents` + widget; Infra → «Агенты: список»; CLI `agents list|line` |
| Background agent: message / stop (via the infra agent) | `/admin` «Написать агенту» / «Остановить»; ⋮ same buttons | `infra_agent_message` / `infra_agent_stop` | Infra → «Агенты: написать / остановить» (clipboard «ключ текст» / «ключ»); CLI `agents message|stop` |
| Infra agent: write to it | `/admin` chat | `infra_agent_send` | Infra → «Написать (текст из буфера)» |
| Infra agent: base prompt get / set / history | `/admin` editor | `infra_prompt_get` / `infra_prompt_set` | «Базовый промпт (файл)» (opens infra/BASE_PROMPT.md), «Показать промпт»; set / history: CLI `prompt set|history` |
| Infra agent: settings | `/admin` form | `infra_settings_get` / `infra_settings_set` | «Настройки» (get); set: CLI `settings set k=v` |
| Open admin page | ⋮ «Открыть админку» | — (URL `http://127.0.0.1:8790/admin`) | Infra → «Инфра-агент: Админка» |
| Start / stop server | — | `status` (starts it) | ▶ / ■ / restart (built-in) |
| Open console | ✳ button | `connect_browser` | «консоль» button, desk button |
| Connect session to console / list sessions | ⋮ session list, badge «Консоль ▾» | `connect_browser`, `disconnect_browser`, `console_status` | — (needs a live session; list: `/api/origins`) |
| Share a tab / list tabs | badge «раздать доступ», value `tabs` | `tabs`, `status` | value `tabs` (read only); sharing is a human click by design |
| Read / drive tab (snapshot, text, fill, click, select, check, radio, upload, scroll, navigate, open_tab, eval_js, css, screenshot, command) | — | same names | — (agent-only by design) |
| Tab events | — | `events` | «Лог событий вкладок» |
| Page scripts: list / get / save / auto / remove / run | badge «▶», «авто», «■» | `scripts`, `script_get`, `script_save`, `script_auto`, `script_remove`, `script_run` | — (per-site, lives on the page) |
| Bound folders («▸ Claude») | badge, Alt+Shift+C | `launchers`, `bind_folder`, `unbind_folder` | «Claude здесь» (current folder) |
| Projects: list / add / remove | ⋮ ProjectsBar | `project_list` / `project_add` / `project_remove` | Infra → «Проекты: список / добавить (путь из буфера) / убрать (id из буфера)» |
| Background tasks: list / stop / restart | ⋮ «Задачи» | `task_list` / `task_control` | Infra → «Задачи: список / остановить / перезапустить (id из буфера)» |
| Pin / unpin links | ⋮ chips | `pin_list` / `pin_add` / `pin_remove` | Infra → «Ссылки: закреплённые / закрепить / открепить» (URL from clipboard) |
| Voice auto-record | ⋮ «Автозапись голоса», mic in context menu | — | — (needs the browser microphone) |
| Agent chat (watch / send to a background agent) | ⋮ «Задачи» → agent chat | — | — |
| Answer a UI question (`/api/answer`) | question buttons in the menu | — | — |
| Site draft: save / discard | ⋮ «Сохранить правку» / «Отменить» | — | — (page-bound) |
| Подсветка действий Claude на странице: UI only, per browser | userscript badge / dock button «подсветка» (on / off, GM value `cbGlow`; each snapshot / text / fill / click / select / scroll / eval lights the place ~5 s) | — | — (a setting of the browser's userscript) |
| Рисование: UI only, page-bound | «Рисовать» (composer + ⋮): pen overlay, sent as a photo (`/api/draw/shot` gives the tab screenshot) | — | — |
| Рисование + голос (подписи объектов) | the same «Рисовать» sheet: microphone on while open (`/api/voice/start {partials:true}`), words bound to drawn objects, numbered markers + text in the PNG, «1: …, 2: …» in the message | — | — |
| Рисование из ПКМ-окна: UI only | «✏ Рисовать» in the right-click window: same sheet, «Готово» attaches the PNG + «1: …» captions to the element message (sent via `sendContext`) | — | — |
| Локальные файлы: Elitra на `file://` .html и .pdf | automatic: userscript `@match file:///*` (match `file` of a page script), the extension sends `file:///….pdf` to the pdf.js viewer `http://127.0.0.1:8790/pdf/web/viewer.html?file=/pdf/file?path=…` | — (open_tab / navigate with a `file:///` URL; `screenshot` works there) | — (no action; pdf.js is installed by `tools/install_pdfjs.py`) |
| Install userscript | — | — | «userscript» button |
| Build + deploy | automatic watcher | — | «Собрать и отправить в мост» |
| Tests | — | — | «Тесты моста», «Тесты infra» |
| Logs | — | — | server log, events log, route log, infra log, cron file, `/health` |

Phase-2 audit (2026-12-10): phase 1 wrongly said cron and infra requests had no browser UI; InfraMenu has «Открыть Claude…»,
«Инфра-агент», «Cron», «Запросы к инфре». Closed gaps: projects, tasks, pins, infra agent (all three faces).

Gaps left on purpose:
- Voice, site drafts, share-tab click, page scripts: need the live page or the microphone (a human click or page-bound).
- Agent chat and UI-question answers: tied to one session's conversation; Claude itself is the other party, MCP twin would be circular.
- Panel text input: Explorer Panels has no free-text field, so text actions read the clipboard; long edits (base prompt set, settings set, cron edits) are CLI/MCP/`/admin` only.
- Infra requests status change in the browser: infra agent's job, no human button on purpose.
