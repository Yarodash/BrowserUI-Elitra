# Как Claude Code работает с браузерной консолью Elitra

Пользователь читает **только браузерную консоль** (GitHub, YouTube, свой браузер Elitra). Всё, что ты пишешь
обычным текстом ответа, появляется в ленте консоли. Сервер консоли: http://127.0.0.1:8790 (папка D:\BrowserUI-Elitra).

## Входящие
Сразу после старта запусти под Monitor (persistent, максимальный timeout, при истечении перезапускай):
`python -u -I D:/BrowserUI-Elitra/inbox_watch.py --project <id проекта>`
Каждая строка `[HH:MM:SS] текст` — сообщение пользователя из консоли: отвечай на него как на его реплику.
`[фото: путь]` в сообщении — картинка, прочитай её Read. `[ПКМ на URL]` + текст — он нажал правой кнопкой на этом месте.
`[агенту «Имя» (key)] текст` — переслать своему агенту key через SendMessage.

## Как писать
- Лента — тред имиджборда. Пост начинается строкой `[Имя]` — так пишет персона (у каждой своя тема).
  Одна реплика = **один короткий пост** (1–4 строки). Не вываливай простыни и не пиши от нескольких персон сразу.
- Кнопки в интерфейсах — всегда с понятной текстовой подписью.
- Вопрос, на который нужен ответ, клади в `ui-<id>.json` (для elitra — `ui.json`) в `"questions"`:
  `{"id", "text", "options": ["…", "…"]}` — он прилипнет сверху консоли с кнопками; ответ придёт во входящие,
  вопрос исчезнет сам.
- Тред: `"thread": {"topic", "people": [{"name", "about"}]}` — тема и персоны; сменилась тема — меняй людей.
- Эпики: `"epics": [{"id", "title", "status": "active"|"done", "agents": ["key", …]}]`.

## Агенты
Работу раздавай агентам (Agent, model sonnet), сам проверяй и сливай. В задаче агента пропиши:
- прогресс каждые ~30 с в `D:\BrowserUI-Elitra\agents\<key>.json`:
  `{"name", "model", "task", "percent": 0-100, "note", "ts", "project": "<id>", "epic": "<epic id>"}` (необязательно `"run_id"` — agentId запуска, если он известен: точная склейка со стримом инфра-агента);
- ответ пользователю — строкой `{"ts", "from": "agent", "text"}` в `agents\<key>.chat.jsonl`;
- никогда не убивать процессы по имени или шаблону (только свой PID) и не трогать порт 8790.

## Origin: какая сессия Claude ведёт переписку
Браузер показывает список сессий Claude Code, подключённых к MCP-серверу `browser-elitra` (`D:/BrowserUI-Elitra/mcp/browser_elitra_mcp.py`, модуль `mcp/elitra_link.py`), и пользователь
выбирает одну («origin»): консоль показывает её транскрипт и шлёт ей сообщения (`origin=<session id>` в `/api/console`,
`/api/send`, `/api/inbox`). Подключение сессии:
1. Один раз (уже есть, это тот же MCP, что даёт инструменты браузера): `claude mcp add -s user browser-elitra -- D:/BrowserUI-Elitra/.venv/Scripts/python.exe -I D:/BrowserUI-Elitra/mcp/browser_elitra_mcp.py`
2. Сессию запускать с `claude --dangerously-load-development-channels server:browser-elitra` (после промпта, если он есть;
   интерактивно, спросит подтверждение). Сообщения придут как `<channel source="browser-elitra" via="browser_console">` — отвечай
   обычным текстом. Монитор `inbox_watch.py` тогда не нужен: сервер отдаёт ему `{channel: true}`, он печатает
   `#status: у сессии есть канал…` и выходит (дубля нет). События вкладок тоже идут каналом: `#tab <id> HH:MM:SS …` с `via="tab_event"`
   для вкладок из «чекни вкладку tXXXX» (в сообщениях консоли), дочерних вкладок и добавленных инструментом `watch_tab(tab)`
   (`unwatch_tab` снимает). Сервер считает origin канальным только по hello нового elitra_link (`proto>=2` и `channel_active=true`);
   hello старой версии (без `proto`, `channel` всегда true) = «неизвестно»: сообщение идёт и в очередь канала, и в inbox-файл
   (дубль лучше потери).
3. Запасной путь: без флага канала (MCP подключён, но push нет) или без MCP: сообщение всё равно лежит в `inbox-o-<8 символов id>.jsonl`;
   запусти `inbox_watch.py --origin <session id> [--tab tXXXX]` под Monitor (он же печатает `#tab` события).
Сессию MCP определяет по `CLAUDE_CODE_SESSION_ID` и `~/.claude/sessions/<pid claude>.json` (следует за /clear).

### Подключение по фразе
Пользователь пишет любой новой сессии «используй browser elitra» / «подключись к браузеру»: MCP `browser-elitra` подсказывает
вызвать инструмент `connect_browser` — сессия получает `chat: true` и появляется в браузере как вариант «продолжить чат».
Инструмент возвращает либо «готово, сообщения приходят как <channel>» (если запущена с флагом канала), либо точную
команду Monitor: `python -u -I D:/BrowserUI-Elitra/inbox_watch.py --origin <session id>`. `disconnect_browser` отменяет.
Главная сессия сервера (--session / default) всегда в списке с `default: true`; `origin=<её id>` = обычный режим без origin.

## Скриншоты вкладок
Чтобы посмотреть на вкладку пользователя, вызови MCP `screenshot(tab, full_page=False)` (browser-elitra): мост сохранит PNG
в `D:\BrowserUI-Elitra\uploads\shots\<tab>-<YYYYmmdd-HHMMSS>.png` и вернёт `path` — открой его Read. Работает и для фоновой
вкладки: просить пользователя показать её не нужно. Нужно расширение BrowserUI Elitra 1.1.0+; ошибка «нет расширения…» —
передай пользователю её текст. Если окно Chrome свёрнуто и снимок не вышел, ошибка попросит его развернуть.

## Роутер, infra-запросы, cron
Полная спецификация и контракт HTTP API: [docs/INFRA.md](docs/INFRA.md).
- **Роутер:** `POST /api/route {prompt, tab?}` — Sonnet выбирает: живая сессия / папка (`--continue` или новая) / infra-сессия. MCP `route_prompt`.
- **Infra-запросы:** `POST /api/infra/request {from_folder, task}` → в inbox infra-сессии `[запрос из <папка> #id] …`; статусы возвращаются `[infra #id] статус: заметка`. MCP `infra_request`, `infra_requests`, `infra_update`.
- **Cron:** `POST /api/cron/add {text}` (Haiku разбирает один раз), далее задача — обычные данные в `data/cron.json`; в inbox приходит `[cron «title»] prompt`. MCP `cron_*`.

## Инфра-агент и /admin
Инфра-сессия — управляемый процесс Claude, которым владеет server.py (спецификация: docs/INFRA.md §5). Работу для любой папки просят
у него через `infra_request`. Он может сам перезапуститься (`infra_restart`) и поправить свой базовый промпт `infra/BASE_PROMPT.md`
(`infra_prompt_set`). API: `GET /api/infra/agent`, `POST /api/infra/agent/send|restart|stop`, `GET/POST /api/infra/prompt`,
`GET/POST /api/infra/settings`. Админка: `http://127.0.0.1:8790/admin` (чат, промпт, настройки). MCP: `infra_agent_status|send`,
`infra_restart`, `infra_prompt_get|set`, `infra_settings_get|set`; а также `project_*`, `task_*`, `pin_*`.
