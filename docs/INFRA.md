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
- Admin page `http://127.0.0.1:8790/admin` (and a «Инфра-агент» section in the ⋮ menu linking to it): status,
  chat with the agent (transcript + input), base prompt editor with Save / history / revert, buttons with text
  labels «Перезапустить (с историей)», «Новая сессия», «Остановить», settings form.
- Same functions in Explorer Panels (status value + actions) and MCP (`infra_agent_status`, `infra_agent_send`,
  `infra_restart`, `infra_prompt_get/set`).
- All agent work is dispatched through the infra agent: `/api/infra/request` items are fed to it; it runs Agents.
