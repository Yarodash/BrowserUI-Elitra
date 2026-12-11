# Browser Elitra: гайд для агентов

Подробная версия инструкции MCP-сервера `browser-elitra` (короткая часть приходит в каждую сессию и в каждого
подагента, но Claude Code обрезает инструкции MCP-сервера, поэтому всё остальное лежит здесь: прочитай этот файл
Read-ом, когда задача касается вкладок, сайтов-модов или консоли). Глубже: [BRIDGE.md](BRIDGE.md) (мост, страничные
скрипты, виджеты), [SCENES.md](SCENES.md) (сцены), [PARITY.md](PARITY.md) (какая функция есть в UI / MCP / Explorer
Panels), [../PROTOCOL.md](../PROTOCOL.md) (консоль, входящие, выкатка UI), [../README.md](../README.md).
Не дублируй их тексты в ответах: ссылайся.

## 0. Что это
Пользователь (Yarik) сидит в Chrome с Tampermonkey-скриптом «Browser Elitra». На каждой странице снизу слева есть
бейдж «Elitra: раздать доступ к вкладке»; нажатая вкладка становится **расшаренной**, и ты видишь её и управляешь ею
через MCP `browser-elitra`. Сверху живёт **консоль Elitra** (его чат с Claude прямо на странице). Сервер:
`server.py` (консоль 127.0.0.1:8790 + API моста 127.0.0.1:8766 в одном процессе), MCP: `mcp/browser_elitra_mcp.py`.

## 1. Жёсткие правила (всегда)
- **Никогда не убивай процессы по имени или шаблону** (только свой PID), **не перезапускай сервер**, не занимай и не
  трогай порты 8790 / 8766 (8791 принадлежит termhost).
- **Send / Submit жмёт пользователь сам**: `click` отказывается нажимать такие кнопки (проверено в коде моста и в
  описании `click`). **Капчи не трогай.** Пароли приходят как `***`.
- Вспышек на визуальные изменения пользователь не хочет (2026-12-11, `D:\job\CLAUDE.md`): page script `fx` выключен, в
  новые моды не добавляй `data-fx` и `fx()`.
- Не ищи прошлые решения в транскриптах сессий / истории, пока тебя об этом не просили.
- Отчёт пользователю: коротко, по-русски; скажи, что именно проверено (скриншот, тест, сборка), а что нет.
- Сайты и дашборды лежат в `D:\BrowserUI-Elitra` (не в `D:\job`): моды через `script_save`, дашборды (HTML) в
  `D:\BrowserUI-Elitra\dashboards\`.
- Работа раздаётся агентам (Agent tool): главная сессия координирует и проверяет. Не запускай подагента, если задача
  из пары вызовов.

## 2. Вкладки
- `tabs` показывает расшаренные вкладки Chrome: id вида `tXXXX`, url, заголовок, секунды с последнего отклика, frames,
  `bound`, `default`. Не путай с `tab_list` / `tab_rename`: они про вкладки СЕССИЙ внутри консоли Elitra.
- Без параметра `tab` команда идёт в ТВОЮ вкладку: привязанную к тебе (последнюю привязанную / использованную), иначе в
  последнюю вкладку, с которой работал Yarik среди не привязанных к другим сессиям (`default` в ответе `tabs`).
- **Привязка (🔗)**: Yarik привязывает вкладку к одной сессии в консоли. Работать с ней может только она; остальные
  получают отказ (409) с именем владельца: **не повторяй**, попроси Yarik перепривязать на тебя. Непривязанные вкладки
  открыты всем. Подробности: BRIDGE.md «Two-way».
- **«чекни вкладку tXXXX»** (из терминала или консоли): `tabs` → `snapshot` / `text` этой вкладки → `watch_tab(tab)`.
  Живые события вкладки (клики, загрузки, выделения, диалоги, отправки форм, новые вкладки) приходят каналом как
  `<channel source="browser-elitra" via="tab_event" tab="tXXXX">` со строкой `#tab <id> HH:MM:SS …`. Сообщение
  «чекни вкладку» из консоли подписывает само; **«отпусти вкладку tXXXX»** (её привязали к другой сессии или отвязали)
  отписывает само: больше ею не занимайся. `unwatch_tab` снимает руками. Сессия без флага канала вместо этого запускает
  под Monitor команду, которую вернёт `watch_tab` (`python -u -I D:/BrowserUI-Elitra/inbox_watch.py --origin <id> --tab tXXXX`).
- `events(since, level, wait)`: что делал Yarik (страницы, клики, ввод, диалоги, выделенный текст); `since` = последний
  виденный `seq`. Событие `selection` = он выделил текст и, скорее всего, хочет, чтобы ты на него посмотрел.
- `open_tab(url)` открывает новую вкладку (расшаривается сама, если на том же хосте), `navigate(url)` ведёт текущую
  (после таймаута не повторяй: проверь `tabs`). Фреймы: параметр `frame` = top | id фрейма | часть url фрейма.

## 3. Как смотреть на страницу
- **`screenshot(tab?, full_page=False)`**: PNG сохраняется в `D:\BrowserUI-Elitra\uploads\shots\<tab>-<дата-время>.png`,
  ответ `{path, width, height, method}`: **открой путь Read-ом**. Работает и для фоновой вкладки. Нужно расширение
  `extension/` 1.1.0+. Сняв 1920-пиксельный кадр, **не читай его целиком повторно**: обрежь нужный кусок через PIL
  (`Image.open(p).crop((l, t, r, b)).save(...)`, при необходимости уменьши) и читай обрезок: экономит токены.
  `full_page` режется на 16384 px.
- `text(selector?, max)`: видимый текст страницы или элемента. `snapshot`: элементы форм с ref вида
  `[data-cb-ref=r12]`, диалоги, фреймы и начало текста; после действий делай `snapshot` заново (ref'ы меняются).
- `hover(selector, note, hold, events)`: показать Yarik элемент («вот эта кнопка») или открыть hover-меню, ничего не
  нажимая. `click(selector_or_text)` кликает по CSS-селектору / ref / видимому тексту; send / submit отказывает.
- `fill`, `select`, `check`, `radio`, `upload` (файл из `cv/`), `scroll`, `css` (добавить CSS, `persist=true` навсегда),
  `eval_js`, `command(json)` для любой операции моста.
- Твои действия на странице видны как твой цветной курсор с именем папки (автоматически).
- **Много операций подряд — один вызов `chain(steps)`** (форма, путь по кликам, прочитать несколько мест): шаги идут по
  очереди без раунда модели на каждый, ответ — строка на шаг; `wait=false` ставит в очередь, `jobs` собирает. Подробно:
  [CHEAP_SCRIPTS.md «Chains»](CHEAP_SCRIPTS.md).

## 4. Моды сайтов = страничные скрипты (page scripts)

**Дешёвый путь (сначала он):** [docs/CHEAP_SCRIPTS.md](CHEAP_SCRIPTS.md) — шапка `// @name/@match/@auto` + `/* @css */` в одном файле,
помощники `panel.mount/css/loop/canvas/…` (сами чистятся), MCP `mod(file)` = сохранить+запустить+факты+обрезанный скриншот,
`look` = факты о DOM без `eval_js`. Нужен мост 3.34+.
Хранятся мостом: `D:\BrowserUI-Elitra\data\page-scripts\<id>.js` (+ `<id>.css`) и `index.json` (id, name, match, auto,
widgets, css, scene, updated). Бейдж показывает их кнопки на каждой странице подходящего сайта, и в нерасшаренных вкладках тоже.

- **`script_save(name, match, code | file, id, auto, widgets, css, scene)`**:
  - `file` = путь к .js (кладут в `D:\BrowserUI-Elitra\data\page-scripts\<id>.js`); перед сохранением проходит
    `node --check`. Править удобнее файл, затем `script_save(file=…)`.
  - `id`: по умолчанию slug из имени; тот же id заменяет скрипт. `match`: хосты через запятую (`github.com` покрывает
    поддомены, `*` все сайты); при обновлении остаётся как есть.
  - `auto`: запуск на каждой загрузке (`None` = оставить; у нового False).
  - **`css`: не передан = старый CSS остаётся; передан = полная замена (передавай ВЕСЬ CSS), `""` = удалить.** Пока скрипт
    «авто», этот CSS вставляется до первой отрисовки: держи вид в CSS, в коде только логику.
  - `widgets`: кнопки / тумблеры / слайдеры / селекты / статусы / слоты на бейдже (см. BRIDGE.md «The script's panel»).
  - `scene=true`: сцена (§5).
- **Тело = `async function (panel)`**, выполняется в странице (только top frame). Верни **функцию отмены** (undo): её
  вызывает ■ и повторный запуск. (Вариант для сцен: `{dispose, update}`.)
- `script_run(id, action=run|stop, tab, wait=8)`: запуск / остановка в расшаренной вкладке; `wait` секунд ждёт
  setup, состояния `starting` → `running | done | error | stopped`. `scripts(host?)` список (без кода), `script_get(id)` с
  кодом, `script_auto(id, auto)`, `script_remove(id)`.
- **Hot-swap**: пересохранённый скрипт, запущенный в открытой вкладке, подменяется на месте сразу (стоп + старт; сцены
  сохраняют вид и `panel.keep`). Страница, игнорирующая вторую инъекцию (GitHub), попросит перезагрузку.
- `panel.get / set / on / slot / flash`, **`panel.fetch(url, {method, body})`**: GET / POST на `http://127.0.0.1:<port>/…`
  мимо CSP сайта (кроме порта моста), нужен работающий скрипт; **`panel.keep(name, factory, version)`**: дорогие объекты,
  переживающие hot-swap. Полное описание: BRIDGE.md «The script's panel», SCENES.md.
- Страничные скрипты работают параллельно и независимо, ошибка одного не блокирует остальные.

### Типичный цикл мода
1. `scripts(host)` / `script_get`: нет ли уже мода для сайта (правь существующий, не плоди дубли).
2. Написать `…\data\page-scripts\<id>.js` (+ css в параметре `css`), `script_save(file=…, match=…)`.
3. `script_run` в расшаренной вкладке (или она подхватит сама через hot-swap), `screenshot`, при необходимости обрезать и
   посмотреть, поправить, пересохранить.
4. Отладочные временные скрипты после работы убирай `script_remove`.

### Меню объектов (ПКМ на «объекте» страницы): `window.ElitraMenu`
Не пиши своё контекстное меню: общий компонент даёт страничный скрипт `elitra-menu` (match `*`, авто; код
`data/page-scripts/elitra-menu.js`). Скрипты одного сайта делят `window`, поэтому он ставит `window.ElitraMenu` и шлёт событие
`elitra-menu-ready` (порядок старта скриптов не гарантирован, жди готовности, как ниже).
- `ElitraMenu.attach(el, items | (ctx) => items, opts?)` возвращает `{detach(), open(x?, y?), close()}`; `ElitraMenu.open(items, {x, y | anchor})`, `close()`, `isOpen()`.
- Пункт: `{label, icon (эмодзи или '<svg…>'), hint: 'Ctrl+K', checked: true|false (галка; radio: true + group), min/max/step/value/format/unit + onChange(v) (слайдер), items: [...] (подменю), separator: true, type: 'label' (заголовок), disabled, danger, keepOpen, onClick(value, item, ctx)}`. `ctx = {el, x, y, close(), refresh()}`; пункт-галка и слайдер правят `item.checked` / `item.value` сами. `opts`: `anchor` (el | rect | () => rect: рядом с чем стоять), `label`, `onOpen(ctx)`, `onClose(ctx, why)`.
- Поведение: открывает ПКМ по объекту; закрывают ПКМ ещё раз, Esc, клик мимо, выбор пункта (слайдер и `keepOpen` не закрывают), уход объекта с экрана. Встаёт СБОКУ от объекта, где больше места, по вертикали у точки клика; не влезло: другая сторона, затем сверху/снизу, затем у курсора; всегда в пределах окна (max-height + прокрутка). Следует за объектом при прокрутке / resize / движении. Клавиши: стрелки, Home/End, Enter/Пробел, → / ← подменю и слайдер, Esc, буква. Shadow DOM, ARIA menu / menuitem; Shift+ПКМ даёт родное меню.
- Последний пункт у всех объектов: **«Промпт»** (`opts.prompt: false` убирает, `{label, icon, hint}` меняет; `opts.name` = имя предмета). Он открывает окно промпта Elitra про этот объект с УЖЕ выбранным регионом = рамка объекта (событие `elitra-draw-window` с `detail {rect: {x, y, w, h}, label}`; `ui/App.jsx` ContextMenuHost, `ui/Draw.jsx` `startRect`); уходят обе картинки (регион и вся страница со стрелкой), в тексте строка `[предмет: имя]`.
- Радиальное меню Elitra и родное меню на объекте подавлены атрибутом `data-elitra-nomenu` (его ставит `attach`; `ui/App.jsx` `onContext` его уважает); `detach()` и остановка скрипта его снимают.
```js
const EM = window.ElitraMenu || await new Promise((r) => addEventListener('elitra-menu-ready', () => r(window.ElitraMenu), { once: true }));
let size = 1;
const h = EM.attach(canvas, () => [
  { type: 'label', label: 'Аквариум' },
  { label: 'Размер', min: 0.5, max: 3, step: 0.1, value: size, format: (v) => v.toFixed(1) + '×', onChange(v) { size = v; resize(v); } },
  { label: 'Тень', checked: shadow, onClick(on) { shadow = on; } },
  { separator: true },
  { label: 'Покормить', icon: '🍤', hint: 'F', onClick: feed },
  { label: 'Удалить', danger: true, onClick: remove },
]);
return () => h.detach();
```

## 5. Сцены
Страничный скрипт, который перекрашивает всю страницу (залы kinogo). Одна сцена на вкладку, переключение бесшовное.
Сохраняй с `scene=true` (или `// @scene` первой строкой) и следуй `docs/SCENES.md`: `panel.scene.from / quick / shared /
defer`, `panel.keep`, декор в `position: fixed`, восстановление всех изменённых стилей страницы в dispose.

## 6. Известные подводные камни
- **GitHub, Gmail (Tampermonkey)**: `eval_js` часто не работает или срабатывает один раз на страницу (Tampermonkey
  выполняет только первый `<script>`, добавленный `GM_addElement`; BRIDGE.md «Why one runner»). Не долби `eval_js`:
  временный страничный скрипт → `script_run` → `screenshot` → `script_remove`. (Gmail — проверено на практике: там
  `eval_js` не отвечает вовсе.)
- **В скриншотах видно окно консоли Elitra**: её терминал показывает главную сессию и её агентов, в том числе
  **твоего собственного агента со статусом «running»**. Это не другой агент, работающий параллельно: не принимай и не жди его.
- Не повторяй `navigate`, который завершился таймаутом.
- Свёрнутое окно Chrome: скриншот может не получиться (ошибка попросит развернуть); у фонового захвата на секунду появляется
  полоса «started debugging».
- Таймаут / `broken: true` от моста: сервер надо перезапустить, а это делает пользователь, не ты.

## 7. Консоль Elitra и сообщения пользователя
Он читает **только** консоль: всё, что пишешь обычным текстом, видно в ленте. Фраза «используй browser elitra» /
«подключись к браузеру / к Elitra» → сразу `connect_browser` (без вопросов), `disconnect_browser` отменяет,
`console_status` проверяет. Сессия должна быть запущена с `--dangerously-load-development-channels server:browser-elitra`:
тогда сообщения приходят как `<channel source="browser-elitra" via="browser_console">`; без флага
нужен Monitor с `inbox_watch.py --origin <id>` (его точную команду вернёт `connect_browser`).
Форматы в сообщениях (PROTOCOL.md, `ui/App.jsx`, `ui/Draw.jsx`):
- `[фото: path]`: картинка, открой Read-ом.
- `[ПКМ на URL] …`: он нажал правой кнопкой в этом месте страницы.
- `[предмет: имя]` (перед `[рисунок на URL]`): окно открыто пунктом «Промпт» из меню объекта страницы (ElitraMenu, §4); регион на картинке 2 = этот предмет.
- `[рисунок на URL]` в конце: он нарисовал на странице. Картинка 1 (рисунок / его штрихи) и, если есть, **картинка 2:
  вся страница, регион закрашен красным и показан стрелкой** («где регион на странице»). Строка
  `(регион страницы W×H px от xX yY)` даёт размер и положение выделенного региона. Если скриншот не вышел, придёт
  `(скриншот страницы не получился: … — только рисунок)`.
- `[исполнитель: новый подагент haiku|sonnet]` первой строкой: запусти НОВОГО подагента (Agent) с этой моделью, передай ему
  задачу дословно (+ пути картинок и URL страницы), сообщи результат пользователю; без строки делай сам.
- `[агенту «Имя» (key)] текст`: перешли агенту key через SendMessage.
- `[тред ↩N «цитата» …]`: ответ на пост №N, начни ответ с `↩N`.
Как писать в ленту (посты `[Имя]`, 1–4 строки, вопросы в `ui-<id>.json`, эпики, прогресс агентов в `agents\<key>.json`):
PROTOCOL.md.

Остальные инструменты консоли: `project_list / project_add / project_remove`, `task_list / task_control`,
`pin_list / pin_add / pin_remove`, `theme_list / theme_set`, `user_events`, `tab_list / tab_rename` (вкладки сессий),
`terminal_list / terminal_new / terminal_kill` (сессии Claude в терминалах termhost; новая сессия ждёт Enter Yarik на
стартовом вопросе (`waiting`, `startPrompt`): **за него не нажимай**), `bind_folder / unbind_folder / launchers`
(кнопка бейджа «▸ Claude»). Соответствие UI / MCP / Explorer Panels: PARITY.md.

## 8. Где что лежит (`D:\BrowserUI-Elitra`)
| Путь | Что |
|---|---|
| `data/page-scripts/` | моды сайтов (`<id>.js`, `<id>.css`) и `index.json`; `_backup/` |
| `dashboards/` | HTML-дашборды (отдавай их сюда, не в `D:\job`) |
| `uploads/` | фото и рисунки пользователя из консоли (`[фото: path]`) |
| `uploads/shots/` | скриншоты `screenshot` |
| `ui/*.jsx` | интерфейс консоли (`App.jsx`, `Draw.jsx`, `Threads.jsx`, `Term.jsx`, …), `ui/themes/*.css` темы |
| `browser/` | `entry.jsx`, `store.js`, `mount.js`, `term.js`, `build.mjs`, `dist/` (бандл) |
| `bridge/` | `browser-elitra.user.js` (Tampermonkey), `elitra_bridge.py` (мост + CLI), `page_scripts/` (примеры), `tests/` |
| `mcp/` | `browser_elitra_mcp.py` (этот MCP, строка `INSTRUCTIONS`), `elitra_link.py` |
| `server.py` | сервер консоли и хост моста; `build.py` сборка и выкатка |
| `docs/`, `PROTOCOL.md`, `README.md` | документация |
| `data/logs/` | `elitra-server.log`, `bridge-events.jsonl`, `termhost.log` |
| `agents/` | прогресс и чат агентов (`<key>.json`, `<key>.chat.jsonl`) |
| `termhost/`, `extension/`, `desk/`, `tests/` | терминалы, расширение Chrome (скриншоты), окно desk, тесты |

## 9. Правка интерфейса консоли
- Сервер сам пересобирает `ui/*.jsx|js`, `browser/{entry.jsx,store.js,mount.js,term.js}` и выкатывает бандл в открытые
  вкладки (они перезагружаются сами). Сборка стартует после 4 с тишины; упавшая сборка ничего не выкатывает (ошибка в
  `build_error`). Проверка вручную: `node browser/build.mjs` (код 0 = собралось), из `D:\BrowserUI-Elitra`.
- Правка из нескольких файлов / шагов: перед первой правкой создай `browser/.deploy-hold`
  (`echo > D:/BrowserUI-Elitra/browser/.deploy-hold`), в конце проверь `node browser/build.mjs` и удали файл: выкатится
  один раз всё сразу. Забытый hold перестаёт действовать через 30 минут.
- Страница перезагружается на новый бандл только когда пользователь не печатает, не смотрит видео и не держит открытыми
  радиальное меню / окно запроса / окно рисунка.
- Блок CSS в `ui/App.jsx` (`const CSS = /* css */ \`/*@elitra-css*/ …\``) применяется на лету без перезагрузки: сервер берёт
  его текст в точно таком виде, поэтому **внутри не должно быть обратных кавычек и `${}`**.
- Ручная выкатка: `python -I build.py --deploy` (`--force` даже одинаковый бандл).

## 10. Отладка Elitra
Логи `data/logs/elitra-server.log`, `data/logs/bridge-events.jsonl`; здоровье: GET http://127.0.0.1:8790/health; тесты
из `D:\BrowserUI-Elitra`: `.venv/Scripts/python.exe -I bridge/tests/test_elitra_bridge.py`, `-I tests/test_one_channel.py`,
для сцен `-I tests/test_scenes.py -v`. Не убивай процессы и не перезапускай сервер.

## 11. Про эту инструкцию
Короткая часть живёт в `INSTRUCTIONS` в `D:\BrowserUI-Elitra\mcp\browser_elitra_mcp.py`. Claude Code режет инструкции
MCP-сервера примерно на 2048 символах, поэтому держи её короче и самое важное в начале; детали добавляй сюда.
