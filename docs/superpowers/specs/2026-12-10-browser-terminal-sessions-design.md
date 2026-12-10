# Сессии Claude в браузере без окон терминала — дизайн (фаза 1)

Дата: 2026-12-10. Ветка: `termhost`. Код: `termhost/`.

## Зачем

Консоль Elitra в браузере должна стать главным «экраном» Claude Code: никаких окон wt/conhost, при этом полный паритет с CLI —
разрешения, вопросы, слэш-команды, Esc, Shift+Tab, сабагенты, `/login`. Поэтому в браузер отдаётся **настоящий** `claude`
(не переписанный UI): он работает в скрытом ConPTY, а браузер рисует его экран через xterm.js.

Фаза 1: отдельный процесс-хост сессий + самостоятельная страница `http://127.0.0.1:8791/`. Фаза 2 (сделана): терминал во
вкладке сессии консоли Elitra через `panel.fetch`, запуски Claude из консоли и бейджа без окон (см. «Фаза 2»).

## Решения

| Вопрос | Решение | Почему |
|---|---|---|
| Где живут сессии | Отдельный Node-процесс `termhost/host.mjs` (127.0.0.1:8791, `ELITRA_TERMHOST_PORT`) | Перезапуск `server.py` (а его перезапускают часто: сборка, правки) не должен убивать сессии. Node — потому что node-pty + xterm headless есть только там |
| PTY | `node-pty` 1.1.0 (стабильный, готовые бинарники win32-x64, сборка не нужна), системный ConPTY | 1.2.0-beta: `pid` приходит асинхронно (сначала 0). conpty.dll не нужна |
| Экран на сервере | `@xterm/headless` 6 + `@xterm/addon-serialize` 0.14: каждая сессия держит свой экран | Переподключение / перезагрузка страницы = снимок экрана + поток после его курсора |
| Курсор потока | Число UTF-16 единиц, выданных сессией с начала; кольцевой лог `OutputLog` (2 МБ) | Клиент просит «всё после N»; если N уже вытеснен — получает снимок (`reset: true`) |
| Снимок без разрывов | `term.write('', cb)` — снимок делается ровно на курсоре лога | Нет потерянных/двойных байт между снимком и потоком |
| Режимы, которые serialize не восстанавливает | Хост отслеживает `?25` (курсор), `?1006/1015/1016` (кодировка мыши), `?1007`, `?2031` через `parser.registerCsiHandler` и дописывает их к снимку | Иначе после перезагрузки страницы мышь/курсор в Claude ломаются |
| Транспорт | WebSocket `/ws` (страница) + HTTP long-poll (`/output?cursor&wait`) и POST для ввода | panel.fetch умеет только GET/POST — фаза 2 пойдёт по long-poll |
| Защита | Как у `server.py`: только `Host: 127.0.0.1:<port>`/`localhost:<port>`, каждый POST требует `X-Claude-Page-Script`, без CORS. WS: Origin отсутствует или равен самой странице | DNS rebinding, CSRF, cross-site WebSocket hijacking |
| Состояние claude | Реестр `~/.claude/sessions/<pid>.json` (status `busy` / `idle` / `waiting`, `waitingFor`) по pid процесса PTY; жив ли — pid + `procStart` | Файлы `.key` не читаются никогда. Хуки в `settings.json` в фазе 1 не ставятся |
| Сабагенты | Только чтение: `~/.claude/projects/<slug>/<sessionId>/subagents/agent-*.jsonl` + `.meta.json` | Статус: `stopped` (`stoppedByUser`), `done` (`finished`), `running` (сессия жива), `unknown` |
| Запуск claude | Абсолютный путь к `claude.exe` (никогда `.cmd`), чистое окружение (без `CLAUDE_*`, `CLAUDECODE`, `NO_COLOR`, `TERM`…, `COLORTERM=truecolor`), режимы new / `--continue` / `--resume <id>`, флаг канала `server.CHANNEL_FLAG` (галочка, по умолчанию вкл) | Сессия не должна думать, что она дочерняя у другой сессии Claude; тест сверяет флаг с `server.py` |
| Время жизни | Хост умирает → его сессии умирают (закрываются их псевдоконсоли). Следующий хост показывает их как «потерянные» (`lost`) с кнопкой `--resume` | Проверено тестом с `taskkill /F` хоста |
| Автозапуск | `termhost/autostart.py`: `server.py` (поток при старте) и `elitra_bridge.py start` вызывают `ensure()`; хост запускается скрытым (`CREATE_NO_WINDOW`), в своей группе, вне job-объекта вызывающего | Время жизни не связано с `server.py` |

### Обход багов node-pty 1.1.0 (`lib/session.mjs`)

1. `kill()` запускает помощника `conpty_console_list_agent` уже после `ClosePseudoConsole` → «AttachConsole failed», а через 5 с
   `process.kill(innerPid)` по голому pid (pid может уже принадлежать другому процессу). Хост подменяет
   `_agent._getConsoleProcessList` на пустой список (закрытие псевдоконсоли и так шлёт CTRL_CLOSE_EVENT всем её процессам), а
   запасной `process.kill` делает сам через 3 с, только если агент ещё не увидел выход.
2. После естественного выхода процесса node-pty теряет хэндл псевдоконсоли без `ClosePseudoConsole`: conhost.exe, worker и
   входной сокет живут до конца хоста. Хост в `onExit` вызывает `release()`: `kill()` (закрывает псевдоконсоль) + `destroy()`
   сокетов. Тест «no conhost.exe is left» проверяет оба пути.
3. У входного сокета и у потока-воркера conout нет слушателя `error`: нажатие в момент выхода процесса или воркер, который
   ещё перекачивает последний вывод, когда сокет уже закрыт, давали бы uncaught exception («This socket has been ended by the
   other party») — хост вешает свои слушатели (тест «output still in flight» проверяет, что они на месте).

Всё это — приватные поля node-pty, поэтому версия закреплена (`1.1.0`, без `^`). При обновлении node-pty — перепроверить.

## API (127.0.0.1:8791)

Все ответы JSON, `Cache-Control: no-store`. Ошибки: `{ok: false, error}` с кодом 400/403/404/405/409/413/500.

| Запрос | Что делает |
|---|---|
| `GET /health` | `{ok, app: "elitra-termhost", version, pid, port, sessions, live, claude}` (по `app` автозапуск отличает хост от чужой программы на порту) |
| `GET /api/sessions[?rev=N&wait=S]` | `{rev, sessions: [info]}`; с `rev` — long-poll до изменения (≤ 30 с) |
| `GET /api/sessions/:id` | `{session: info, subagents}` |
| `GET /api/sessions/:id/snapshot[?scrollback=N]` | `{cursor, cols, rows, data, state}` — снимок экрана (ANSI) |
| `GET /api/sessions/:id/output?cursor=C&wait=S&max=B` | `{cursor, data, state, alive, cols, rows}`; без `cursor` или со старым — `{reset: true, cursor, cols, rows, data, state, alive}` (снимок) |
| `GET /api/sessions/:id/subagents` | `{subagents: [{id, type, name, description, model, background, depth, parentId, status, started, lastActivity}]}` |
| `GET /api/folders` | `{folders}`: проекты Elitra (`GET :8790/api/projects`, иначе `projects.json`), привязанные папки (`data/launchers.json`), недавние папки хоста |
| `GET /api/resumable?folder=` | беседы папки для `--resume`, новые сверху (id, время, первая реплика) |
| `GET /api/registry` | записи реестра `~/.claude/sessions` с вердиктом «жив» (отладка) |
| `POST /api/sessions` | `{folder, mode: new\|continue\|resume, resume, prompt, channel, cols, rows, title}` → `{ok, session}` |
| `POST /api/sessions/:id/input` | `{data?: "текст", keys?: ["enter", "esc", "shift-tab", "ctrl-c", "up", …]}` |
| `POST /api/sessions/:id/resize` | `{cols, rows}` (20..500 × 5..200) |
| `POST /api/sessions/:id/kill` / `remove` / `rename {title}` | завершить / убрать завершённую из списка / переименовать |
| `POST /api/shutdown` | хост завершает все сессии и выходит |
| `WS /ws?session=:id[&scrollback=N]` | сервер → `snapshot`, `out {cursor, data}`, `resize`, `state`, `exit`, `error`; клиент → `in {data}`, `keys {keys}`, `resize {cols, rows}`, `snapshot` |

`info` сессии: `id, folder, title, termTitle, mode, resume, pid, state (starting|busy|idle|waiting|dead), waitingFor,
startPrompt, claudeSessionId, claudeName, created, exitCode, exitedAt, lost, cols, rows, cursor`. `startPrompt` (фаза 2):
`channels` | `trust` | `null` — пока сессии нет в реестре, хост раз в секунду смотрит на видимый экран и называет вопрос при
старте, который ждёт Enter (предупреждение development channels, «доверять папке?»); смена — изменение списка (`rev`). Сам
хост на вопрос никогда не отвечает.

Список сессий хоста сохраняется в `data/termhost/sessions.json` (`ELITRA_TERMHOST_STATE`).

## Страница `http://127.0.0.1:8791/`

Слева — сессии с точкой состояния (ждёт ввода / работает / ждёт разрешения / завершена), «＋ Новая сессия»: папка (поле с
подсказками + чипы проектов и привязанных папок), режим (новая / `--continue` / `--resume` со списком бесед папки), имя,
галочка канала Elitra. Справа — xterm: ввод, вставка (Ctrl+V), копирование (Ctrl+C при выделении / Ctrl+Shift+C),
Shift+Enter = новая строка в промпте, кнопки Esc / Shift+Tab / Ctrl+C, «Имя…», «■ Завершить», после выхода «▶ Продолжить
(--resume)» и «Убрать»; блок сабагентов. Размер терминала подстраивается под окно; после перезагрузки страница
возвращается к той же сессии (`#id`). `?transport=poll` — тот же экран через long-poll (как будет в фазе 2).

## Что взято из better-claude (MrZarak/better-claude, только как справочник)

| better-claude | здесь |
|---|---|
| `env.ts` (очистка окружения) | `termhost/lib/env.mjs` |
| `registry/read.ts`, `registry/liveness.ts` (+ формат `procQuery`) | `termhost/lib/registry.mjs` |
| `transcript/subagents.ts` | `termhost/lib/transcripts.mjs` |
| кейсы и образец из `registry.test.ts` | `termhost/test/registry.test.mjs` |
| раскладка `test/fixtures/agents.ts` (FakeSession) | `termhost/test/transcripts.test.mjs` |
| отчёты спайков (hooks / tui) | сопоставление состояний, чистое окружение, клавиши |

`handoff.ts`, `terminalNewRoutes`, `terminalBridge*` изучены, но не взяты: там вкладки wt.exe, а здесь скрытый ConPTY.

## Тесты

- `cd termhost && npm test` — 51 тест (`node --test`): лог, реестр и живость, транскрипты, аргументы claude, сессии на
  реальном ConPTY с поддельным claude (`test/fixtures/fake_claude.mjs`), HTTP + WebSocket, процесс хоста (shutdown, жёсткое
  убийство хоста, занятый порт). Только свободные порты.
- `npm run smoke` — один запуск настоящего `claude.exe` (папка из `SMOKE_PARENT`, по умолчанию новая в `D:/tmp`): предупреждение
  каналов → Enter → UI Claude → запись в реестре → набор текста (не отправляется, токены не тратятся) → resize → kill.
  `--strict-mcp-config`, так что MCP-серверы не стартуют и живой сервер 8790 об этой сессии не узнаёт.
- `.venv\Scripts\python.exe -I tests/test_termhost_autostart.py` — автозапуск.

## Риски и открытые вопросы

- **Приватные поля node-pty** (см. выше): версия закреплена; при обновлении перепроверить тестом «no conhost.exe is left».
- **Диалог доверия папке**: в новой папке Claude сначала спрашивает «trust this folder»; запись в реестре появляется только
  после ответа, до того состояние — «запускается». Пользователь отвечает в терминале, как обычно.
- **Предупреждение каналов**: с флагом канала при каждом запуске Claude показывает «Loading development channels» — Enter.
- **Ответы на запросы терминала**: Claude шлёт XTVERSION (`CSI > 0 q`), kitty (`CSI ? u`), OSC 7501. Без зрителя на них
  никто не отвечает — Claude работает и так (проверено). Со зрителем отвечает xterm.js браузера; два зрителя — два ответа.
- **Fullscreen-рендерер**: Claude считает «неудачные загрузки» (`fullscreenBootStrikes` в `~/.claude.json`) и после них один
  раз запускается в классическом режиме. Проверено: запуск через хост, убитый через 4 с, страйк не добавляет; удачный запуск
  счётчик сбрасывает.
- **Несколько зрителей**: размер — «последний resize побеждает»; зритель, у которого окно другого размера, догоняет размер
  сессии (`resize`-сообщения).
- **Дочерние процессы** (MCP-серверы claude): закрытие псевдоконсоли шлёт CTRL_CLOSE_EVENT всей консоли; процессы,
  которые от неё отвязались, могут пережить сессию — так же, как при закрытии окна терминала.

## Фаза 2: консоль Elitra (сделано)

- **Терминал в консоли** (`ui/Term.jsx`, транспорт `browser/term.js`): xterm.js 6 + addon-fit в бандле консоли
  (`@xterm/xterm`, `@xterm/addon-fit` в корневом `package.json`; CSS xterm'а импортируется текстом `with { type: 'text' }` и
  вместе со своими стилями ставится в документ консоли отдельной constructable-таблицей). Через `ctx.termFetch` = `panel.fetch`
  на `127.0.0.1:<порт хоста>` (порт сообщает сервер). Long-poll `output?cursor&wait=8`, снимок при подключении (`cursor=-1`) и
  при `reset`; ввод — один POST за раз, набранное в это время уходит следующим; SGR-движения мыши схлопываются; resize —
  только последний. Скрытая вкладка браузера отключается (лимит 6 соединений на хост) и при показе подключается снимком — старый
  вывод с запросами терминала не проигрывается. Размер pty задаёт тот, кто печатает: fit при подключении, фокусе и смене
  размера коробки, пока у страницы фокус; чужой resize — догоняем.
- **Список и состояние** идут обычным опросом консоли: `server.py` держит long-poll `GET /api/sessions?rev&wait=25` к хосту
  (`term_follow`) и отдаёт в `/api/console` и `/api/origins` `terms` (с `origin`) и `termhost {ok, error, port}`; строка origin,
  которую ведёт хост, получает `term`. Связь origin ↔ сессия: pid claude (`claude_pid` из hello = pid из реестра = pid сессии
  хоста), иначе Claude session id (завершённая сессия — только к не живому origin).
- **Вкладки**: origin под хостом — ОДНА вкладка, в ней терминал («>_») или чат («чат»; клик по активной вкладке переключает,
  выбор общий для всех вкладок браузера: prefs `tchat`); сессия хоста без origin (ещё отвечает на вопрос при старте, или
  завершилась ≤ 30 мин назад, или потеряна) — своя вкладка (prefs `term`); получив origin, она переезжает в его вкладку.
  Состояние — точка на вкладке; **waiting** (разрешение, вопрос, вопрос при старте) — оранжевая вкладка, полоса терминала и
  «ждёт тебя: …» рядом с ✳ во всех вкладках браузера (клик — открыть терминал); терминал забирает клавиатуру, если фокус не в
  чужом поле страницы. Полоса: Esc / ⇧Tab / ^C, «Чат», ■ (дважды) = kill; у завершённой — «Продолжить» (`--resume <Claude id>`,
  иначе `--continue`) и «Убрать»; «агенты n/m» — сабагенты (только чтение, раз в 4 с).
- **Новая сессия**: значок «>_» рядом с 🔗/🔔 — папка (`/api/folders` или путь) → «Новая» / `--continue` / `--resume`
  (`/api/resumable`).
- **Запуски без окон**: «+» (новый проект, `POST /api/projects/add`), «▸ Claude» бейджа (op `launch` моста) и MCP
  `terminal_new` создают сессию хоста (`termhost/autostart.py launch()`; хост не отвечает — сначала `ensure()`). Хост недоступен —
  ошибка с причиной и `can_window`: консоль / бейдж предлагают явное «Открыть в окне терминала» (`/api/projects/launch {window}`,
  op `launch {window}`), сами окно не открывают. Сервер на тестовом порту без `ELITRA_TERMHOST_PORT` живой хост не трогает.
- Тесты: `tests/test_console_terminal.py` (тестовый хост + поддельный claude с вопросом при старте, копия сервера, headless
  Chromium с настоящим userscript), `tests/test_term_conn.mjs`, `termhost/test/session.test.mjs` (startPrompt), `npm run smoke`
  (настоящий claude: startPrompt `channels`).

### Исходный план

- Консоль ходит в хост через `panel.fetch` userscript'а: только GET/POST, заголовок `X-Claude-Page-Script` добавляется сам,
  **таймаут 10 с** → long-poll `output` с `wait ≤ 8`, список сессий — `rev` + `wait ≤ 8`. WebSocket из консоли недоступен
  (страница чужого сайта, CSP). Порт 8791 `panel.fetch` уже пускает (он закрыт только для порта моста 8766), правка
  userscript'а не нужна.
- Ввод — последовательные POST `input` (порядок важен); движения мыши (режим 1003) копить и слать пачками, иначе
  POST на каждое движение.
- Снимок + поток — тот же протокол курсоров, что у страницы с `?transport=poll`.
