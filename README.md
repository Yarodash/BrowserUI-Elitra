# Browser Elitra

Claude Code прямо в браузере, одной системой: **консоль сессии и React-компоненты на страницах сайтов** (Elitra) +
**мост к вкладкам Chrome** (Claude видит и ведёт вкладки, которыми ты поделился). Раньше это были два проекта
(`browser_bridge` и `BrowserUI-Elitra`), теперь это одно целое в этой папке.

## Запуск
Один процесс: `python -u server.py` (в Проводнике: сервис «console», кнопка ▶) поднимает
- `127.0.0.1:8790` — консоль Elitra (`/api/...`, веб-страница консоли);
- `127.0.0.1:8766` — API моста (потоком в том же процессе; порт тот же, что у userscript).
Порты: `ELITRA_PORT`, `ELITRA_BRIDGE_PORT`; `ELITRA_NO_BRIDGE=1` — без моста; `ELITRA_NO_WATCH=1` — без сборки на лету.
Если сервер лежит, CLI моста и MCP сами запускают этот `server.py`.

## Что где
- `server.py` — сервер (консоль, сообщения в сессию, сборка, хостинг моста). `build.py` — сборка `browser/` + `ui/` в страничный скрипт `elitra-console`.
- `ui/`, `browser/`, `web/`, `sites/`, `desk/`, `extension/` — интерфейс консоли (см. README в `desk/`, `extension/`).
- `bridge/elitra_bridge.py` — код моста и CLI (`python -I bridge/elitra_bridge.py tabs|snapshot|watch ...`);
  `bridge/browser-elitra.user.js` — Tampermonkey-скрипт «Browser Elitra»; `bridge/page_scripts/` — примеры страничных скриптов;
  `bridge/tests/` — тесты. Подробно: [docs/BRIDGE.md](docs/BRIDGE.md), протокол консоли: [PROTOCOL.md](PROTOCOL.md).
- `mcp/browser_elitra_mcp.py` + `mcp/elitra_link.py` — MCP-сервер `browser-elitra` (инструменты браузера + связь с консолью, канал `claude/channel`).
- `data/` (не в git) — страничные скрипты, привязанные папки, логи, `cv/`. `.venv/` — Python с пакетом `mcp` (`requirements.txt`).
- `inbox_watch.py` — запасной путь (Monitor) только для сессии Claude без флага канала: сообщения из консоли и события вкладок. С флагом всё приходит каналом (`mcp/elitra_link.py`, `mcp/tab_events.py`), монитор не нужен и сам выходит.

## MCP
`claude mcp add -s user browser-elitra -- D:/BrowserUI-Elitra/.venv/Scripts/python.exe -I D:/BrowserUI-Elitra/mcp/browser_elitra_mcp.py`
Сессию запускать с `--dangerously-load-development-channels server:browser-elitra` (единый флаг: `infra.CHANNEL_FLAG`): сообщения из консоли и события вкладок (`#tab …`, `watch_tab`) придут каналом, один путь доставки.
Фраза «используй browser elitra» → инструмент `connect_browser`.

## Userscript
Открыть http://127.0.0.1:8766/browser-elitra.user.js → Install (обновление с прежнего «Claude browser bridge»: см. docs/BRIDGE.md, «Install / update»).
Страничный скрипт консоли приходит в браузер через мост (`build.py --deploy`); страница общается с сервером через `panel.fetch` (GitHub CSP не пускает её к localhost).

## Скриншоты вкладок
MCP `screenshot(tab, full_page)` / CLI `python -I bridge/elitra_bridge.py screenshot --tab <id>`: PNG расшаренной вкладки,
также фоновой (держать её на экране не надо) → `uploads/shots/<tab>-<дата-время>.png`. Снимает расширение `extension/`
(1.1.0+): видимую вкладку через `captureVisibleTab`, фоновую через `chrome.debugger` + крошечный screencast. Свёрнутое
окно — не гарантированно. Подробно: docs/BRIDGE.md, «Screenshots».

## Локальные файлы (.html, .pdf)
Бейдж и консоль работают и на `file://`: нужны `@match file:///*` (userscript 3.10+) и переключатель «Разрешить доступ к URL файлов»
у Tampermonkey и у BrowserUI Elitra (`chrome://extensions` → Подробнее). Для .pdf встроенный просмотрщик Chrome недоступен скриптам,
поэтому расширение (1.2.0+) перенаправляет `file:///….pdf` на вьюер pdf.js нашего сервера: `http://127.0.0.1:8790/pdf/web/viewer.html?file=/pdf/file?path=…`
(ставится один раз: `.venv\Scripts\python.exe -I tools/install_pdfjs.py` → `vendor/pdfjs`, в git не лежит). `/pdf/file` отдаёт только `.pdf` по абсолютному пути.
Значение `file` в `match` страничного скрипта = «локальные файлы». Тесты: `tests/test_pdf.py`.

## Тесты
`.venv\Scripts\python.exe -I bridge/tests/test_elitra_bridge.py` (без браузера); `node bridge/tests/test_extension_shot.js` (расширение); `bridge/tests/bridge_test/scenario.py --badge` — со стендом `serve_bridge.py` + `serve_test.py` (см. docs/BRIDGE.md).

## Компоненты консоли
- `server.py` — 127.0.0.1:8790: журнал сессии (`/api/console`), сообщения в сессию (`/api/send`, `/api/inbox`),
  следит за исходниками и пересобирает (`build.py --deploy`). Запуск: `python server.py [--session ID]`.
- `components/*.jsx` — React-компоненты (export default). Сохранил файл → сборка → скрипт в мосту → страница
  перезагружается сама (черновик в поле ввода сохраняется). Ошибка сборки видна в заголовке окна консоли.
- `web/console.js` — окно консоли; `browser/mount.js` — куда всё ставится (дашборд GitHub или кнопка «Claude» сбоку на других сайтах); `browser/entry.jsx` —
  корень React (компоненты в shadow DOM, у каждого свой ErrorBoundary).
- `inbox_watch.py` — запасной путь для сессии без флага канала, под Monitor: каждая строка — сообщение из окна. Для сессии с каналом выходит сам.
- Связь со страницей — через `panel.fetch` userscript Browser Elitra (мост, userscript 2.14+).

## Роутер, infra-сессия, cron, автозапуск
Подробно: [docs/INFRA.md](docs/INFRA.md) (там же таблица паритета «кнопка ⋮ = панель Проводника = MCP-инструмент»).
- **Роутер:** промпт с любого сайта (⋮ «Открыть Claude…») → Sonnet решает, в какую сессию/папку он пойдёт. MCP `route_prompt`.
- **Infra-запросы:** любая сессия просит главную сессию Elitra сделать работу (`infra_request`), исправления Elitra коммитятся с запросом на ревью.
- **Cron:** `cron_add("каждый будний день в 9:00 …")` → расписание хранится в `data/cron.json`.
- **Автозапуск:** сервер стартует при входе в Windows (скрытый ярлык в Startup → `elitra_bridge.py start`).
- **Из Проводника / командной строки:** `python -I tools/elitra_api.py route|infra|cron|summary ...`; в панели — меню «Infra» (текст берётся из буфера обмена).

### Инфра-агент и админка
Инфра-сессия запускается сервером как управляемый процесс; управление: страница `http://127.0.0.1:8790/admin`, секция «Инфра-агент»
в меню ⋮, меню «Infra» панели Проводника, MCP-инструменты `infra_agent_*`, `infra_restart`, `infra_prompt_*`, `infra_settings_*`,
CLI `python -I tools/elitra_api.py agent|prompt|settings|project|task|pin ...`. Базовый промпт: `infra/BASE_PROMPT.md`.
