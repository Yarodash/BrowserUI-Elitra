// BrowserUI-Elitra: renders the Claude Code console into `root` and lets you write to the session.
// api.get(path) -> the server's JSON for a path such as '/api/console?after=5'; api.post(path, obj) -> JSON.
// Text goes in with textContent only (never innerHTML). Returns stop().
//
// Looks: web/console.css, applied as a constructable stylesheet and swapped live when the file changes (no reload).
// Link shelf (under the header): 📌 pinned and 🎯 current-task links from the server (shelf.json); below them,
// links of the conversation that scrolled out of the feed at the top stick there, grouped by category.
// Shared with web/ctxmenu.js (both are parts of one page script): draft = the site has a style draft to save.
const elitraState = { draft: false };

function elitraConsole(root, api, opts) {
  opts = opts || {};
  const MARK = { user: '❯ ', assistant: '● ', tool: '● ', result: '  ⎿ ' };
  const CATS = {  // feed categories ('docs' never sticks: documentation lives in Claude's memory)
    pr: ['Issues и PR', '#a371f7'], gh: ['GitHub', '#58a6ff'], docs: ['Документация', '#3fb950'],
    local: ['Локальное', '#d29922'], img: ['Картинки', '#db61a2'], web: ['Ссылки', '#8b949e'],
  };
  const DOCS_HOST = /^(docs|developer|learn|devdocs|api)\.|\.github\.io$|readthedocs|react\.dev$|python\.org$|nodejs\.org$|npmjs\.com$|esbuild/;
  function catOf(href) {
    let u; try { u = new URL(href); } catch (_) { return 'web'; }
    const h = u.hostname;
    if (h === '127.0.0.1' || h === 'localhost') return 'local';
    if (/\.(png|jpe?g|gif|webp|svg)$/i.test(u.pathname) || /githubusercontent\.com$/.test(h)) return 'img';
    if (/(^|\.)github\.com$/.test(h)) return /\/(pull|issues)(\/|$)/.test(u.pathname) ? 'pr' : 'gh';
    if (DOCS_HOST.test(h)) return 'docs';
    return 'web';
  }
  function shortUrl(href) {
    try {
      const u = new URL(href);
      const p = u.pathname.replace(/\/$/, '');
      return (u.hostname.replace(/^www\./, '') + (p.length > 28 ? '/…' + p.slice(-26) : p)) || href;
    } catch (_) { return href; }
  }
  const keyOf = (href) => {
    try { const u = new URL(href); return (u.origin + u.pathname.replace(/\/+$/, '') + u.search).toLowerCase(); }
    catch (_) { return href; }
  };
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  // ---------------------------------------------------------------- looks: live stylesheet
  let sheet = null, styleHash = null, styleOk = true;
  function applyCss(css) {
    try {
      if (!sheet) sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      ensureSheet();
      styleOk = getComputedStyle(head).display === 'flex';  // false: the page blocked it
    } catch (e) { styleOk = false; }
    root.style.visibility = '';
  }
  function ensureSheet() {  // some pages reassign document.adoptedStyleSheets
    if (sheet && !document.adoptedStyleSheets.includes(sheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }
  async function loadStyle() {
    try {
      const s = await api.get('/api/style?host=' + encodeURIComponent(location.hostname));
      styleHash = s.hash; elitraState.draft = !!s.draft; applyCss(s.css);
    } catch (_) { root.style.visibility = ''; }
  }

  // ---------------------------------------------------------------- rich text: links and pictures
  const TOKEN = new RegExp([
    /!\[([^\]\n]*)\]\((https?:\/\/[^\s)]+)\)/.source,               // 1 alt, 2 src     ![alt](src)
    /\[([^\]\n]{1,300})\]\((https?:\/\/[^\s)]+)\)/.source,          // 3 text, 4 href   [text](href)
    /\[url=(https?:\/\/[^\]\s]+)\]([\s\S]*?)\[\/url\]/.source,      // 5 href, 6 inner  [url=href]inner[/url]
    /\[img\](https?:\/\/[^\s\[\]]+)\[\/img\]/.source,               // 7 src            [img]src[/img]
    /(https?:\/\/[^\s<>"'`\[\]()\\]+[^\s<>"'`\[\]().,;:!?\\])/.source, // 8 bare address
  ].join('|'), 'g');
  function picture(src) {
    const img = el('img', 'ec-pic');
    img.src = src; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
    img.addEventListener('load', () => { if (atBottom) body.scrollTop = body.scrollHeight; });  // a late picture must not lift the feed
    return img;
  }
  function linkTo(href, label) {
    const a = el('a', 'ec-link', label || href);
    a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
    return a;
  }
  function fillRich(parent, text) {
    let last = 0, m;
    TOKEN.lastIndex = 0;
    while ((m = TOKEN.exec(text))) {
      if (m.index > last) parent.appendChild(document.createTextNode(text.slice(last, m.index)));
      if (m[2]) { const img = picture(m[2]); parent.appendChild(img); track(img, m[2], m[1]); }
      else if (m[4]) { const a = linkTo(m[4], m[3]); parent.appendChild(a); track(a, m[4], m[3]); }
      else if (m[5]) {
        const inner = /^\s*\[img\](https?:\/\/[^\s\[\]]+)\[\/img\]\s*$/.exec(m[6]);
        const a = linkTo(m[5], inner ? '' : m[6]);
        if (inner) { a.textContent = ''; a.style.textDecoration = 'none'; a.appendChild(picture(inner[1])); }
        parent.appendChild(a); track(a, m[5], inner ? '' : m[6]);
      } else if (m[7]) { const img = picture(m[7]); parent.appendChild(img); track(img, m[7], ''); }
      else { const a = linkTo(m[8]); parent.appendChild(a); track(a, m[8], ''); }
      last = m.index + m[0].length;
    }
    if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
  }

  // ---------------------------------------------------------------- layout
  root.replaceChildren();
  root.classList.add('ec');
  root.style.visibility = 'hidden';  // until the stylesheet is in (or 2 s pass)
  setTimeout(() => { root.style.visibility = ''; }, 2000);
  const head = el('div', 'ec-head');
  const dot = el('span', 'ec-dot');
  const sub = el('span', 'ec-sub');
  head.append(dot, el('span', 'ec-title', 'Claude Code — консоль'), sub);
  const main = el('div', 'ec-main');
  const shelf = el('div', 'ec-shelf');
  const tasksBar = el('div', 'ec-tasks');  // the session's background commands and monitors
  const body = el('div', 'ec-body');
  if (opts.height) body.style.setProperty('--h', opts.height);
  const form = el('div', 'ec-form');
  const input = el('textarea', 'ec-input');
  input.placeholder = 'Написать Claude… (Ctrl+Enter — отправить, Enter — новая строка)';
  const sendBtn = el('button', 'ec-send', 'Отправить');
  form.append(input, sendBtn);
  const down = el('button', 'ec-down', '↓ вниз');
  main.append(shelf, tasksBar, body, form, down);
  // the browser bridge's badge (tab sharing, page scripts) docks here while the console is on the page
  const dock = el('div', 'ec-dock');
  dock.setAttribute('data-cb-dock', '');
  root.append(head, main, dock);
  head.onclick = () => root.classList.toggle('collapsed');

  // ---------------------------------------------------------------- links that scrolled out of the feed
  const tracked = new Map();  // key -> {href, label, cat, els: Map(element -> 'in' | 'above' | 'below'), at}
  const recOf = new WeakMap();
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const rec = recOf.get(e.target);
      if (!rec) continue;
      const top = e.rootBounds ? e.rootBounds.top : 0;
      const st = e.isIntersecting ? 'in' : (e.boundingClientRect.bottom <= top + 1 ? 'above' : 'below');
      if (st === 'above' && rec.els.get(e.target) !== 'above') rec.at = Date.now();
      rec.els.set(e.target, st);
    }
    scheduleShelf();
  }, { root: body });
  let trackOn = true;  // off while rendering tool calls and their output: only conversation links stick
  function track(node, href, label) {
    if (!trackOn) return;
    const key = keyOf(href);
    let rec = tracked.get(key);
    if (!rec) { rec = { href, label: '', cat: catOf(href), els: new Map(), at: 0 }; tracked.set(key, rec); }
    if (label && label !== href) rec.label = label;  // keep the most readable title
    rec.els.set(node, 'below');
    recOf.set(node, rec);
    io.observe(node);
  }
  function resetTracking() { io.disconnect(); tracked.clear(); scheduleShelf(); }
  function jumpTo(rec) {
    const above = [...rec.els].filter(([, s]) => s === 'above').map(([n]) => n);
    const t = above[above.length - 1] || [...rec.els.keys()].pop();
    if (!t) return;
    body.scrollTop += t.getBoundingClientRect().top - body.getBoundingClientRect().top - 40;
    (t.closest('.ec-row') || t).animate([{ backgroundColor: 'rgba(56,139,253,.35)' }, { backgroundColor: 'transparent' }], { duration: 1400 });
  }

  // ---------------------------------------------------------------- the shelf
  let shelfData = { pinned: [], task: null }, shelfKey = '', shelfQueued = false, shownBefore = new Set();
  function scheduleShelf() {
    if (shelfQueued) return;
    shelfQueued = true;
    requestAnimationFrame(() => { shelfQueued = false; renderShelf(); });
  }
  async function pin(href, label) {
    try { setShelf(await api.post('/api/pin', { href, label })); } catch (e) { flashSub('не закрепилось: ' + e.message); }
  }
  async function unpin(href) {
    try { setShelf(await api.post('/api/unpin', { href })); } catch (e) { flashSub('не открепилось: ' + e.message); }
  }
  function setShelf(d) {
    if (!d || !Array.isArray(d.pinned)) return;
    const k = JSON.stringify(d);
    if (k === shelfKey) return;
    shelfKey = k; shelfData = d; scheduleShelf();
  }
  function chip(item, color, actions) {
    const a = el('a', 'ec-chip');
    a.style.setProperty('--c', color);
    a.href = item.href; a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.title = (item.label ? item.label + '\n' : '') + item.href;
    a.append(el('span', 'ec-chip-dot'), el('span', 'ec-chip-text', item.label || shortUrl(item.href)));
    for (const [sym, tip, fn] of actions) {
      const b = el('span', 'ec-act', sym);
      b.title = tip;
      b.onclick = (e) => { e.preventDefault(); e.stopPropagation(); fn(); };
      a.appendChild(b);
    }
    return a;
  }
  function section(icon, title, color, note, chips) {
    const row = el('div', 'ec-sec');
    row.style.setProperty('--c', color);
    const t = el('div', 'ec-sec-title', (icon ? icon + ' ' : '') + title);
    t.title = title + (note ? ': ' + note : '');
    const box = el('div', 'ec-chips');
    if (note) box.appendChild(el('span', 'ec-note', note));
    chips.forEach((c) => box.appendChild(c));
    row.append(t, box);
    return row;
  }
  const answered = new Map();  // question id -> the option you picked (until Claude takes the question away)
  async function answer(q, opt) {
    answered.set(q.id, opt);
    scheduleShelf();
    try {
      const r = await api.post('/api/send', { text: 'Ответ на вопрос «' + q.text + '»: ' + opt });
      if (!r || !r.id) throw new Error((r && r.error) || 'нет ответа');
    } catch (e) { answered.delete(q.id); scheduleShelf(); flashSub('ответ не ушёл: ' + e.message); }
  }
  function questionRow(q) {
    const row = el('div', 'ec-q');
    row.setAttribute('data-ec-ctx', 'вопрос Claude: «' + q.text + '»');
    row.appendChild(el('div', 'ec-q-text', q.text));
    const opts = el('div', 'ec-q-opts');
    const picked = answered.get(q.id);
    if (picked) opts.appendChild(el('span', 'ec-q-sent', '✓ ответ отправлен: ' + picked));
    else for (const o of q.options || []) {
      const b = el('button', 'ec-q-btn', o);
      b.onclick = () => answer(q, o);
      opts.appendChild(b);
    }
    if (!picked) opts.appendChild(el('span', 'ec-q-hint', 'или напишите ответ ниже'));
    row.appendChild(opts);
    return row;
  }
  function renderShelf() {
    const pinnedSet = new Set(shelfData.pinned.map((p) => keyOf(p.href)));
    const rows = [], keys = new Set();
    const keep = (key, node) => { keys.add(key); if (!shownBefore.has(key)) node.dataset.fresh = '1'; return node; };
    const qs = shelfData.questions || [];
    for (const id of [...answered.keys()]) if (!qs.some((q) => q.id === id)) answered.delete(id);
    if (qs.length) {
      const box = el('div', 'ec-qs');
      box.appendChild(el('div', 'ec-qs-title', '❓ Вопросы к вам · ' + qs.length));
      qs.forEach((q) => box.appendChild(keep('q' + q.id, questionRow(q))));
      rows.push(box);
    }
    if (shelfData.pinned.length) {
      rows.push(section('📌', 'Постоянные', '#e3b341', '', shelfData.pinned.map((p) =>
        keep('p' + p.href, chip(p, '#e3b341', [['✕', 'открепить', () => unpin(p.href)]])))));
    }
    const task = shelfData.task;
    if (task && Array.isArray(task.links) && task.links.length) {
      rows.push(section('🎯', 'Задача', '#f78166', task.title || '', task.links.map((l) =>
        keep('t' + l.href, chip(l, '#f78166', pinnedSet.has(keyOf(l.href)) ? [] : [['📌', 'закрепить', () => pin(l.href, l.label)]])))));
    }
    const groups = {};  // conversation links that scrolled out at the top and are visible nowhere in the feed now
    for (const rec of shelfData.feed === false ? [] : tracked.values()) {  // shelf.json "feed": false turns it off
      const st = [...rec.els.values()];
      if (rec.cat === 'docs' || !st.includes('above') || st.includes('in') || pinnedSet.has(keyOf(rec.href))) continue;
      (groups[rec.cat] = groups[rec.cat] || []).push(rec);
    }
    const newest = (c) => Math.max(...groups[c].map((r) => r.at));
    const cats = Object.keys(groups).sort((a, b) => newest(b) - newest(a));
    if (cats.length && rows.length) rows.push(el('div', 'ec-divider'));
    for (const c of cats) {
      const recs = groups[c].sort((a, b) => b.at - a.at);
      const [title, color] = CATS[c];
      const chips = recs.slice(0, 8).map((r) => keep('f' + r.href, chip(r, color, [
        ['⤴', 'к месту в ленте', () => jumpTo(r)], ['📌', 'закрепить', () => pin(r.href, r.label)]])));
      if (recs.length > 8) chips.push(el('span', 'ec-more', '+' + (recs.length - 8)));
      rows.push(section('', title, color, '', chips));
    }
    shelf.replaceChildren(...rows);
    for (const n of shelf.querySelectorAll('[data-fresh]')) {  // new chips slide in
      n.animate([{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
    }
    shownBefore = keys;
  }

  // ---------------------------------------------------------------- running tasks: ■ stop, ↻ restart (Claude does it)
  let tasksKey = '';
  const taskWait = new Map();  // id -> 'stop' | 'restart' while Claude has not done it yet
  const taskLeft = new Map();  // id -> [element, ends at (ms)] for monitors
  function minutesLeft(end) {
    const m = Math.max(0, Math.round((end - Date.now()) / 60000));
    return m >= 1 ? m + ' мин' : '<1 мин';
  }
  async function taskAction(t, action) {
    taskWait.set(t.id, action);
    tasksKey = '';
    try {
      const r = await api.post('/api/task', { id: t.id, action });
      if (!r || !r.id) throw new Error((r && r.error) || 'нет ответа');
      flashSub((action === 'stop' ? 'стоп' : 'рестарт') + ' ' + t.id + ': передано Claude');
    } catch (e) { taskWait.delete(t.id); tasksKey = ''; flashSub('не вышло: ' + e.message); }
  }
  function renderTasks(list) {
    for (const id of [...taskWait.keys()]) if (!list.some((t) => t.id === id)) taskWait.delete(id);
    const key = JSON.stringify(list.map((t) => [t.id, t.title, taskWait.get(t.id) || ''])) + listening;
    if (key !== tasksKey) {
      tasksKey = key;
      taskLeft.clear();
      const chips = list.map((t) => {
        const kind = t.kind === 'monitor' ? 'монитор' : 'фоновая команда';
        const c = el('span', 'ec-task ' + t.kind + (taskWait.has(t.id) ? ' wait' : ''));
        c.setAttribute('data-ec-ctx', 'задача ' + t.id + ': ' + kind + ' «' + t.title + '» — ' + t.command);
        c.title = kind + ' ' + t.id + '\n' + t.command;
        c.append(el('span', 'ec-task-icon', t.kind === 'monitor' ? '👁' : '⚙'), el('span', 'ec-task-name', t.title));
        if (t.timeout_ms) {
          const left = el('span', 'ec-task-left');
          taskLeft.set(t.id, [left, t.started_s * 1000 + t.timeout_ms]);
          c.appendChild(left);
        }
        const w = taskWait.get(t.id);
        if (w) c.appendChild(el('span', 'ec-task-wait', w === 'stop' ? '⏳ стоп' : '⏳ рестарт'));
        else {
          const stopB = el('button', 'ec-task-btn', '■');
          stopB.title = 'выключить';
          stopB.onclick = () => taskAction(t, 'stop');
          const reB = el('button', 'ec-task-btn', '↻');
          reB.title = 'перезапустить';
          reB.onclick = () => taskAction(t, 'restart');
          c.append(stopB, reB);
        }
        return c;
      });
      if (chips.length) chips.unshift(el('span', 'ec-tasks-label', 'Задачи'));
      tasksBar.replaceChildren(...chips);
    }
    for (const [left, end] of taskLeft.values()) left.textContent = minutesLeft(end);
  }

  // ---------------------------------------------------------------- feed, sending
  let after = -1, session = null, timer = null, stopped = false, listening = null, subNote = '', subNoteUntil = 0;
  const pending = [];  // [{id, row}] messages sent from here, waiting for Claude to pick them up
  const flashSub = (t) => { subNote = t; subNoteUntil = Date.now() + 4000; };
  // atBottom changes only when the feed is scrolled (by you or by scrollDown), not when content grows under it
  let atBottom = true;
  const nearBottom = () => body.scrollHeight - body.scrollTop - body.clientHeight < 60;
  const scrollDown = () => { body.scrollTop = body.scrollHeight; atBottom = true; down.classList.remove('show'); };
  down.onclick = scrollDown;
  body.addEventListener('scroll', () => { atBottom = nearBottom(); if (atBottom) down.classList.remove('show'); });
  function add(it) {
    const row = el('div', 'ec-row ' + (it.error ? 'err' : it.kind));
    row.appendChild(document.createTextNode(MARK[it.kind] || ''));
    body.appendChild(row);  // in the feed before tracking its links, so the observer sees where they are
    trackOn = it.kind === 'user' || it.kind === 'assistant';
    fillRich(row, it.text);
    trackOn = true;
  }
  function note(row, text, color) {
    let n = row.querySelector('.ec-row-note');
    if (!n) { n = el('span', 'ec-row-note'); row.appendChild(n); }
    n.textContent = text; n.style.setProperty('--c', color);
  }
  // the draft survives a page reload (a new build reloads the page): kept per tab in sessionStorage
  const DRAFT = 'elitra-draft';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function send() {
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    try { sessionStorage.removeItem(DRAFT); } catch (_) { /* storage off */ }
    const row = el('div', 'ec-row user mine');
    row.appendChild(document.createTextNode('❯ '));
    body.appendChild(row);
    fillRich(row, text);
    requestAnimationFrame(scrollDown);
    note(row, '… отправка', '#8b949e');
    for (let attempt = 1; ; attempt++) {  // the server may be restarting: retry for about 15 s
      try {
        const r = await api.post('/api/send', { text });
        if (!r || !r.id) throw new Error((r && r.error) || 'нет ответа');
        pending.push({ id: r.id, row });
        note(row, listening ? '⏳ ждёт Claude' : '⏳ в очереди: Claude сейчас не слушает', '#d29922');
        return;
      } catch (e) {
        const msg = String((e && e.message) || e);
        if (attempt < 8 && /no answer|timeout|нет ответа/.test(msg)) {
          note(row, '… сервер не отвечает, повтор ' + attempt, '#d29922');
          await sleep(2000);
          continue;
        }
        note(row, '✗ не отправлено: ' + msg.slice(0, 80), '#f85149');
        if (!input.value) input.value = text;
        return;
      }
    }
  }
  sendBtn.onclick = send;
  try { input.value = sessionStorage.getItem(DRAFT) || ''; } catch (_) { /* storage off */ }
  input.addEventListener('input', () => {
    window.__elitraTyping = Date.now();
    try { sessionStorage.setItem(DRAFT, input.value); } catch (_) { /* storage off */ }
  });
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();  // keep GitHub's keyboard shortcuts out of the text field
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) { e.preventDefault(); send(); }  // Enter = new line
  });
  async function poll() {
    if (stopped) return;
    try {
      const d = await api.get('/api/console?host=' + encodeURIComponent(location.hostname) + '&after=' + after + (after < 0 ? '&tail=200' : ''));
      if (d.style && d.style !== styleHash) loadStyle();  // console.css changed: new looks, no reload
      ensureSheet();
      const first = d.session !== session;
      if (first) { session = d.session; body.replaceChildren(); pending.length = 0; resetTracking(); }
      const stick = first || atBottom;
      const tail = pending.map((p) => p.row);  // keep our not-yet-picked-up messages at the bottom
      d.items.forEach(add);
      tail.forEach((r) => body.appendChild(r));
      for (let i = pending.length - 1; i >= 0; i--) {
        if (d.delivered >= pending[i].id) { note(pending[i].row, '✓ передано Claude', '#3fb950'); pending.splice(i, 1); }
      }
      after = d.next;
      if (d.items.length) {
        if (stick) requestAnimationFrame(scrollDown);
        else down.classList.add('show');  // you scrolled up to read: offer a jump instead of pulling you down
      }
      listening = d.listening;
      if (d.shelf) setShelf(d.shelf);
      renderTasks(d.tasks || []);
      if (opts.onPoll) opts.onPoll(d);
      dot.dataset.state = d.build_error || !styleOk ? 'warn' : 'ok';
      sub.textContent = (Date.now() < subNoteUntil ? subNote + ' · ' : '') +
        (styleOk ? '' : 'стили не применились · ') +
        (d.build_error ? 'ошибка сборки: ' + d.build_error.split('\n')[0].slice(0, 90) + ' · ' : '') +
        (d.session || '').slice(0, 8) + ' · ' + (d.next + 1) + ' строк · ' +
        (d.listening ? 'Claude слушает' : 'Claude не слушает');
      input.placeholder = d.listening ? 'Написать Claude… (Ctrl+Enter — отправить, Enter — новая строка)'
        : 'Claude сейчас не слушает: сообщение подождёт в очереди';
    } catch (e) {
      dot.dataset.state = 'err';
      const msg = String((e && e.message) || e);
      sub.textContent = /fetch is not a function/.test(msg)
        ? 'обнови userscript моста в Tampermonkey до 2.14+'
        : 'нет связи с сервером: ' + msg.slice(0, 80);
    }
    if (!stopped) timer = setTimeout(poll, 1000);
  }
  loadStyle().then(poll);
  return () => {
    stopped = true; clearTimeout(timer); io.disconnect();
    if (sheet) document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
  };
}
