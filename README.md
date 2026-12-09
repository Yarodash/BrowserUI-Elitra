# BrowserUI-Elitra

Claude Code прямо в браузере: живая консоль сессии и React-компоненты на страницах сайта (сейчас — github.com).

- `server.py` — 127.0.0.1:8790: журнал сессии (`/api/console`), сообщения в сессию (`/api/send`, `/api/inbox`),
  следит за исходниками и пересобирает (`build.py --deploy`). Запуск: `python server.py [--session ID]`.
- `components/*.jsx` — React-компоненты (export default). Сохранил файл → сборка → скрипт в мосту → страница
  перезагружается сама (черновик в поле ввода сохраняется). Ошибка сборки видна в заголовке окна консоли.
- `web/console.js` — окно консоли; `browser/github-mount.js` — куда всё ставится на GitHub; `browser/entry.jsx` —
  корень React (компоненты в shadow DOM, у каждого свой ErrorBoundary).
- `inbox_watch.py` — запускается в сессии Claude под Monitor: каждая строка — сообщение из окна.
- Связь со страницей — через `panel.fetch` браузерного моста (D:\browser_bridge, userscript 2.14+): GitHub CSP не
  пускает страницу к localhost.
