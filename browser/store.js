// Data and logic of the Elitra console, no rendering (ui/App.jsx draws it): polling, actions, state.
// createStore(ctx) with ctx = {api, onPoll, height, state}: api.get(path) / api.post(path, obj) talk to server.py.
// React reads it with useSyncExternalStore(store.subscribe, store.getState); getState() returns a new object per change.
// Looks: the server extracts `const CSS` from ui/App.jsx (GET /api/style); the store applies it as a constructable
// stylesheet and swaps it live, so a CSS edit never reloads the page.
// Terminal sessions (termhost, 127.0.0.1:8791): their list and state come with /api/console (`terms`, `termhost`, origin rows
// carry `term`); the terminal itself talks to the host through its WebSocket via the extension, else ctx.termFetch (panel.fetch;
// browser/term.js). The view: an origin
// run by the host shows its terminal or its chat (termChat: the term ids switched to the chat), a host session without an origin
// yet (it asks its start questions) is a tab of its own (termView). Both are shared by all tabs like the viewed session.
import { extSocket } from './term.js';

const DRAFT_KEY = 'elitra-draft';
const MAX_PHOTO = 10 * 1024 * 1024;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errText = (e) => String((e && e.message) || e);

export function createStore(ctx) {
  const api = ctx.api;
  // ONE console for all tabs (browser/mount.js): with a userscript that keeps the console's shared settings (ctx.prefs.on(),
  // userscript 3.25+) the viewed session and project are the same in every tab and on every site (prefs origin / originLabel
  // / proj); each browser tab has only its own binding (data-cb-bind, see `watcher`). Older userscript: per tab, as below.
  const prefs = ctx.prefs && ctx.prefs.on() ? ctx.prefs : null;
  const prefsOn = () => !!(ctx.prefs && ctx.prefs.on());
  let applyingPrefs = false;  // following another tab's change: nothing is written back
  let projectId = 'elitra';  // the current project (global, not per site)
  try { projectId = localStorage.getItem('elitra-project') || 'elitra'; } catch (_) { /* storage off */ }
  if (prefs && typeof prefs.get('proj') === 'string' && prefs.get('proj')) projectId = prefs.get('proj');
  let gen = 0;  // grows with every project switch: answers of the old project are dropped
  let originId = '';  // a chosen Claude session (the «Сессия» row of the ⋮ panel); '' = the default one of the project
  // the chosen session is kept PER TAB (sessionStorage: survives reloads and same-tab navigations); a fresh choice of the bridge
  // (the data-cb-origin attribute) wins over it; the old global localStorage value is dropped
  // Two separate things per browser tab: the VIEWED session (elitra-origin: whose transcript the console shows and where the
  // composer sends; a click on a session tab changes only this) and the WATCHING session (elitra-watch = JSON {id, label}, id ''
  // = the main one: the session this browser tab was handed to with «Следить за вкладкой» or the badge menu, i.e. the tab was
  // shared and that session got «чекни вкладку tXXXX»). Before they were one key: an old elitra-origin of a shared tab is
  // taken over as its watcher once (see the migration below).
  const OKEY = 'elitra-origin', OLABEL = 'elitra-origin-label', WKEY = 'elitra-watch';
  let originCheck = false, originNotice = '';  // originCheck: the restored session still has to be confirmed by the first /api/origins
  let watcher = null;  // {id, label} or null
  try {
    localStorage.removeItem(OKEY);
    const fresh = (ctx.doc || document).documentElement.getAttribute('data-cb-origin');
    const old = sessionStorage.getItem(OKEY) || '';
    originId = fresh || old;
    if (fresh) sessionStorage.setItem(OKEY, fresh);
    originCheck = !!originId;
    const w = sessionStorage.getItem(WKEY);
    if (w !== null) watcher = JSON.parse(w);  // 'null' = nobody (kept, so the migration below runs only once)
    else if (fresh || old) {  // migration: the old single key meant «connected to», i.e. watching
      watcher = { id: fresh || old, label: sessionStorage.getItem(OLABEL) || fresh || old };
      sessionStorage.setItem(WKEY, JSON.stringify(watcher));
    }
    if (fresh) { watcher = { id: fresh, label: sessionStorage.getItem(OLABEL) || fresh }; sessionStorage.setItem(WKEY, JSON.stringify(watcher)); }
    if (!watcher || typeof watcher !== 'object' || typeof watcher.id !== 'string') watcher = null;
  } catch (_) { watcher = null; /* storage off or a bad value */ }
  // the tab's binding kept by the userscript (3.25+): <html data-cb-bind="{id, label}">, no attribute = not bound
  const bindAttr = () => {
    try { const b = JSON.parse(document.documentElement.getAttribute('data-cb-bind') || 'null'); return b && typeof b === 'object' && typeof b.id === 'string' ? { id: b.id, label: String(b.label || '') } : null; } catch (_) { return null; }
  };
  if (prefs) watcher = bindAttr();
  // The tab's share state (the bridge userscript sets documentElement[data-cb-shared] = "1" / "0" and keeps it up to date) is
  // `shared`; the console itself is connected in every tab (ctx.alwaysConnected: browser/mount.js and the standalone page), so it
  // shows the chat also in a tab bound to no session. Without alwaysConnected an unshared tab would get only the ⋮ panel.
  const shareRoot = document.documentElement;  // the PAGE's root also for the Picture-in-Picture store
  const isShared = () => !!ctx.alwaysConnected || shareRoot.getAttribute('data-cb-shared') === '1';
  const LKEY = 'elitra-last:' + location.hostname;
  const setLast = (v) => { try { if (v) localStorage.setItem(LKEY, v); } catch (_) { /* storage off */ } };
  try {
    const last = localStorage.getItem(LKEY);
    if (!originId && last && last !== 'main') originId = last;
    if (originId) originCheck = true;
  } catch (_) { /* storage off */ }
  if (prefs && typeof prefs.get('origin') === 'string') { originId = prefs.get('origin'); originCheck = !!originId; }  // the one console's session
  const saveOrigin = (id, label) => {
    try { if (id) { sessionStorage.setItem(OKEY, id); sessionStorage.setItem(OLABEL, label || id); } else { sessionStorage.removeItem(OKEY); sessionStorage.removeItem(OLABEL); } } catch (_) { /* storage off */ }
    if (prefsOn() && !applyingPrefs && (ctx.prefs.get('origin') !== (id || '') || (id && ctx.prefs.get('originLabel') !== (label || id)))) ctx.prefs.set({ origin: id || '', originLabel: id ? label || id : null });
  };
  const originLabel = () => (prefsOn() && originId && ctx.prefs.get('origin') === originId && ctx.prefs.get('originLabel')) || (() => { try { return sessionStorage.getItem(OLABEL) || originId; } catch (_) { return originId; } })();
  if (prefs && prefs.get('origin') === undefined) { saveOrigin(originId, originLabel()); if (!prefs.get('proj')) prefs.set({ proj: projectId }); }  // the first tab with the shared console seeds it
  const P = (o) => (originId ? { ...o, origin: originId } : { ...o, project: projectId });
  // the page the user writes from goes with each message (Claude must know which site a request is about)
  // the page the user is on, for «где я»: a local PDF opened in the Elitra pdf.js viewer (127.0.0.1:<port>/pdf/web/viewer.html?file=/pdf/file?path=X)
  // is reported as the file itself (file:///X); the console's own pages on 127.0.0.1 report nothing
  const pageUrl = () => {
    if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) {
      if (!location.pathname.startsWith('/pdf/web/')) return '';
      try {
        const f = new URL(new URLSearchParams(location.search).get('file') || '', location.origin);
        const path = f.pathname === '/pdf/file' ? f.searchParams.get('path') : '';
        return path ? 'file:///' + path.replace(/\\/g, '/').replace(/^\//, '') : '';
      } catch (_) { return ''; }
    }
    return location.href.slice(0, 400);
  };
  const PAGE = () => { const page = pageUrl(); return page ? { page, title: document.title.slice(0, 120) } : {}; };
  const pq = () => (originId ? '&origin=' + encodeURIComponent(originId) : '&project=' + encodeURIComponent(projectId));
  const host = location.hostname;
  let state = {
    ready: false,        // false until the first stylesheet is in (or 2 s pass): the console stays hidden
    net: '',             // text of the last connection error, '' when fine
    styleOk: true,
    buildError: '',
    session: '', next: -1, listening: null, delivered: 0, draft: false,
    rec: (() => { try { return localStorage.getItem('elitra-autorec') === '1'; } catch (_) { return false; } })(),  // always-listening voice mode
    recLive: false,      // the microphone is on right now
    recNote: '',         // short notice (the mode switched itself off)
    watcher,             // {id, label}: the session this browser tab is bound to (id '' = the main one), null = none; see WKEY / data-cb-bind
    shared: shareRoot.getAttribute('data-cb-shared') === '1',  // the tab itself is shared with Claude (the userscript's switch)
    tabEv: null,         // this tab's «События в консоль» (the 🔔 button): {on: global, tabOn: this tab (undefined: an old server)} | null
    cprefs: prefs ? prefs.all() : null,  // the console's settings shared by all tabs (ctx.prefs), null = an older userscript
    bindNote: '',        // a short note under the tab's 🔗 / 🔔 buttons
    sharedTabs: null,    // the Chrome tabs shared with Claude (the «Вкладки N» button): {tabs: [{id, url, host, title, seen_s, bound: {session, label} | null}], bridge, old?} | null = not asked yet; old = the server has no /api/shared_tabs (restart it)
    ui: { title: '', pinned: [], task: null, questions: [], thread: null },
    tasks: [],
    inbox: [],           // [{id, ts, text}] the user's own messages from the server
    feed: [],            // [{key, kind: 'user'|'assistant'|'system', i, ts, text, mine?, lid?, status?, color?}]
    local: [],           // own messages not yet picked up by Claude (shown below the feed)
    subs: [],            // [{key, agent, kind: 'text'|'tool', text, ts}] what the session's subagents wrote (shown in the feed, by time)
    subMeta: {},         // agent id -> {desc, model, running}
    toasts: [],          // [{i, text, ts}] unread assistant messages to pop up while the console is closed (max 3)
    bump: 0,             // grows when a toast opens the console: the feed jumps to the bottom
    sendSeq: 0,          // grows with every message sent from here: the feed scrolls down
    note: '',            // short-lived status text
    answered: {},        // question id -> option picked here
    taskWait: {},        // task id -> 'stop' | 'restart'
    agents: {},          // key -> {name, model, task, percent, note, updated_s, lines, next, local, seq, error}
    height: ctx.height,
    proj: projectId,     // current project id
    connected: isShared(),  // the tab is shared (else only the ⋮ panel: dock + «Подключить вкладку к Claude»)
    origin: originId,    // chosen session id, '' = default
    origins: [],         // [{id, cwd, folder, name, title, last_activity, live, term?, ...}], live first
    projects: [],        // [{id, name, path, has_session, listening}]
    terms: [],           // the termhost's sessions: [{id, folder, title, state, waitingFor, startPrompt, claudeSessionId, lost, origin, ...}]
    termhost: null,      // {ok, error, port}: the host as the server sees it (null: an old server)
    termView: prefs && typeof prefs.get('term') === 'string' ? prefs.get('term') : '',  // a host session without an origin shown in its own tab
    termChat: prefs && Array.isArray(prefs.get('tchat')) ? prefs.get('tchat') : [],  // term ids whose origin tab shows the chat, not the terminal
    termFocus: 0,        // when (ms) the shown terminal was asked to take the keyboard (a session opened from the badge / the forms)
  };
  const listeners = new Set();
  const set = (patch) => {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  };
  const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
  const getState = () => state;

  let toastTop = -1, readNow = -1, readPosted = -1, newestA = -1, readTimer = null;  // toasts: newest item considered, read marker, newest assistant item
  const plain = (t) => String(t || '').replace(/```[\s\S]*?```/g, ' ').replace(/`([^`]*)`/g, '$1').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '').replace(/[*_~]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);
  let inboxAfter = -1;  // the user's own messages (inbox) come back with the poll, so they survive reloads
  let stopped = false, pollTimer = null, after = -1, sessionId = null, styleHash = null;
  const doc = ctx.doc || document;  // the page, or the Picture-in-Picture document
  let sheet = null, lid = 0, sysSeq = 0, lastPeople = null, noteTimer = null;
  const pending = [];  // [{id, lid}] sent from here, waiting for delivery

  const flash = (text) => {
    set({ note: text });
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => set({ note: '' }), 4000);
  };
  let bindNoteTimer = null;
  const bindFlash = (text) => {  // a short note under the tab's 🔗 / 🔔 buttons (TabBind)
    set({ bindNote: text });
    clearTimeout(bindNoteTimer);
    bindNoteTimer = setTimeout(() => set({ bindNote: '' }), 4000);
  };

  // ---------------------------------------------------------------- looks: live stylesheet
  const readyTimer = setTimeout(() => { if (!state.ready) set({ ready: true }); }, 2000);
  function ensureSheet() {  // some pages reassign document.adoptedStyleSheets
    if (sheet && !doc.adoptedStyleSheets.includes(sheet)) doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet];
  }
  function checkStyle() {  // the header got its CSS (display: flex)? Otherwise the page blocked the stylesheet
    if (!sheet) return;
    const head = doc.querySelector('.ec:not(.ec-dotsroot)');
    if (!head) return;
    const ok = getComputedStyle(head).display === 'flex';
    if (ok !== state.styleOk) set({ styleOk: ok });
  }
  async function loadStyle() {
    try {
      const s = await api.get('/api/style?host=' + encodeURIComponent(host));
      styleHash = s.hash;
      if (!!s.draft !== state.draft) { set({ draft: !!s.draft }); ctx.state && (ctx.state.draft = !!s.draft); }
      if (!sheet) sheet = new (doc.defaultView || window).CSSStyleSheet();  // a sheet cannot be shared between documents
      sheet.replaceSync(s.css);
      ensureSheet();
      set({ ready: true });
      setTimeout(checkStyle, 50);
    } catch (e) {
      if (sheet) set({ styleOk: false });
      set({ ready: true });
    }
  }

  // ---------------------------------------------------------------- polling
  function diffPeople(people) {  // thread members that came or left since the last poll become system lines
    const names = (people || []).map((p) => p.name);
    if (lastPeople) {
      const lines = [];
      for (const n of names) if (!lastPeople.includes(n)) lines.push('→ ' + n + ' зашёл в тред');
      for (const n of lastPeople) if (!names.includes(n)) lines.push('← ' + n + ' вышел из треда');
      return lines.map((text) => ({ key: 'y' + ++sysSeq, kind: 'system', text }));
    }
    return [];
  }
  // a hidden tab (another tab is in front: the same console is there) polls every 5 s; shown again, it polls at once
  let polling = false;
  let originTerm = '';  // the host session of the viewed origin (it stays in view when that origin goes away)
  const hiddenTab = () => doc.visibilityState === 'hidden' && !ctx.poppedOut;
  async function poll() {
    if (stopped || !state.connected) return;
    const g = gen;
    polling = true;
    try {
      const sentAfter = after;
      const subTs = sessionId && after >= 0 ? state.subs.reduce((m, x) => (x.ts && x.ts > m ? x.ts : m), '') : '';  // subagent items newer than the ones held
      const d = await api.get('/api/console?host=' + encodeURIComponent(host) + '&after=' + after + (after < 0 ? '&tail=200' : '') + '&tools=1&ia=' + inboxAfter + (subTs ? '&sa=' + encodeURIComponent(subTs) : '') + pq());
      if (g !== gen) return;  // the project was switched meanwhile: a new poll loop is running
      if (!d || d.error || !d.ui) throw new Error((d && d.error) || 'HTTP 404');
      if (sentAfter >= 0 && sessionId && d.session !== sessionId) {  // the cursor belonged to another transcript (a cached view, /clear): ask again from the end
        after = -1; sessionId = null; inboxAfter = -1;
        pollTimer = setTimeout(poll, 0);
        return;
      }
      if (originCheck && originId && d.origins) {  // the restored session must still exist and be running, else the main one
        originCheck = false;
        const o = d.origins.find((x) => x.id === originId);
        if (!o || !o.live) { originNotice = 'сессия ' + (o ? (o.folder || o.name || o.id) : originLabel()) + ' закрыта — переключил на главную'; originCheck = false; originId = ''; saveOrigin(''); setLast('main'); resetFeed({ origin: '' }); return; }
      }
      if (d.style && d.style !== styleHash) loadStyle();  // the looks changed: new CSS, no reload
      ensureSheet();
      checkStyle();
      const first = d.session !== sessionId;
      let feed = state.feed, local = state.local;
      if (first) { sessionId = d.session; feed = []; local = []; pending.length = 0; lastPeople = null; toastTop = -1; newestA = -1; readNow = -1; readPosted = -1; }
      const people = d.ui && d.ui.thread ? d.ui.thread.people : null;
      const sys = first ? [] : diffPeople(people);
      lastPeople = (people || []).map((p) => p.name);
      const incoming = (d.items || []).map((it) => ({ key: 's' + d.session + '-' + it.i, kind: it.kind, i: it.i, ts: it.ts, text: it.text }));
      const inboxOn = d.inbox_next != null;
      let moved = [];
      for (let k = pending.length - 1; k >= 0; k--) {  // delivered
        if (d.delivered >= pending[k].id) {
          const l = local.find((x) => x.lid === pending[k].lid);
          if (l && inboxOn) local = local.map((x) => (x.lid === l.lid ? { ...x, status: 'delivered' } : x));  // the inbox item replaces it soon
          else if (l) moved.unshift({ ...l, status: 'delivered' });  // no inbox on this server: the message joins the feed
          pending.splice(k, 1);
        }
      }
      let inbox = state.inbox;
      if (inboxOn) {
        const have = new Set(inbox.map((m) => m.id));
        const fresh = (d.inbox || []).filter((m) => !have.has(m.id));
        if (fresh.length) {
          inbox = inbox.concat(fresh);
          const ids = new Set(fresh.map((m) => m.id));
          local = local.filter((l) => !ids.has(l.sendId));  // our just-sent post is replaced, no duplicate
        }
        inboxAfter = d.inbox_next;
      }
      if (moved.length) local = local.filter((l) => !moved.some((m) => m.lid === l.lid));
      if (incoming.length || sys.length || moved.length || first) feed = [...feed, ...incoming, ...sys, ...moved];
      let subs = first ? [] : state.subs;
      const freshSubs = (d.subs || []).map((x) => ({ key: 'a' + x.agent + '-' + x.n, agent: x.agent, kind: x.kind, text: x.text, ts: x.ts }));
      if (freshSubs.length) {
        const haveSub = new Set(subs.map((x) => x.key));
        const add = freshSubs.filter((x) => !haveSub.has(x.key));
        if (add.length) subs = subs.concat(add).slice(-600);
      }
      const subMeta = d.subagents ? { ...(first ? {} : state.subMeta), ...d.subagents } : (first ? {} : state.subMeta);
      if (originNotice && !originId) { feed = [...feed, { key: 'on' + Date.now(), kind: 'system', text: originNotice }]; originNotice = ''; }
      const aIn = incoming.filter((x) => x.kind === 'assistant');
      if (aIn.length) newestA = Math.max(newestA, ...aIn.map((x) => x.i));
      readNow = Math.max(readNow, d.read == null ? -1 : d.read);
      let cand = aIn.filter((x) => x.i > toastTop && x.i > readNow && String(x.text || '').trim());
      if (first) cand = cand.slice(-1).filter((x) => !x.ts || Date.now() - Date.parse(x.ts) < 600000);  // on load only the newest unread one, and a fresh one
      if (aIn.length) toastTop = Math.max(toastTop, ...aIn.map((x) => x.i));
      const toasts = (first ? [] : state.toasts).concat(cand.map((x) => ({ i: x.i, text: plain(x.text), ts: x.ts }))).filter((t) => t.i > readNow).slice(-3);
      after = d.next;
      const ui = JSON.stringify(d.ui) === JSON.stringify(state.ui) ? state.ui : d.ui;
      const tasks = JSON.stringify(d.tasks || []) === JSON.stringify(state.tasks) ? state.tasks : (d.tasks || []);
      const taskWait = { ...state.taskWait };
      for (const id of Object.keys(taskWait)) if (!tasks.some((t) => t.id === id)) delete taskWait[id];
      const answered = { ...state.answered };
      for (const id of Object.keys(answered)) if (!(ui.questions || []).some((q) => q.id === id)) delete answered[id];
      if (ctx.state) ctx.state.draft = state.draft;
      set({
        net: '', session: d.session || '', next: d.next, listening: d.listening, delivered: d.delivered,
        buildError: d.build_error || '', toasts, ui, tasks, feed, local, subs, subMeta, inbox, projects: d.projects || state.projects, origins: d.origins || state.origins, taskWait, answered,
        ...termsPatch(d),
      });
      if (Array.isArray(d.origins)) { const me = d.origins.find((o) => o.id === originId); if (me) originTerm = me.term ? me.term.id : ''; }
      followTerm();
      syncRead();
      if (ctx.onPoll) ctx.onPoll(d);
      warmSoon();
    } catch (e) {
      if (g !== gen) return;
      if (originId && /404|origin|нет такого/i.test(errText(e)) && originTerm) setTermView(originTerm);  // its Claude ended: its terminal stays in view
      if (originId && /404|origin|нет такого/i.test(errText(e))) { originNotice = 'сессия ' + originLabel() + ' закрыта — переключил на главную'; originCheck = false; originId = ''; saveOrigin(''); setLast('main'); resetFeed({ origin: '' }); return; }  // the chosen session is gone: back to the default one
      set({ net: errText(e) });
    } finally { if (g === gen) polling = false; }
    if (!stopped && g === gen) pollTimer = setTimeout(poll, hiddenTab() ? 5000 : 1000);
  }
  // Per-session cache of the console view (stale-while-revalidate): switching to a session shows its last feed at once and the
  // poll then only asks for what came after (`after` / `inboxAfter` are restored with it). Everything the view of one session
  // owns (feed, own posts, inbox, cursors, read markers, toasts) is kept together, so nothing mixes between sessions.
  // Keys: the session id, or 'p:<project>' for the project's default session. The sessions of the other tabs are filled in the
  // background, one at a time, a moment after the first poll (warm).
  const SNAP_FIELDS = ['feed', 'local', 'subs', 'subMeta', 'inbox', 'toasts', 'agents', 'tasks', 'taskWait', 'answered', 'session', 'next', 'listening', 'delivered', 'ui'];
  const SNAP_MAX = 8;
  const snaps = new Map();  // key -> {sessionId, after, inboxAfter, lastPeople, pending, toastTop, newestA, readNow, readPosted, st}
  const viewKey = () => originId || 'p:' + projectId;
  const putSnap = (key, sn) => {
    snaps.delete(key);
    snaps.set(key, sn);
    while (snaps.size > SNAP_MAX) snaps.delete(snaps.keys().next().value);
  };
  function saveSnap() {  // the view being left
    if (!sessionId || !state.connected) return;
    const st = {};
    for (const k of SNAP_FIELDS) st[k] = state[k];
    putSnap(viewKey(), { sessionId, after, inboxAfter, lastPeople, pending: pending.slice(), toastTop, newestA, readNow, readPosted, st });
  }
  function restoreSnap(sn, extra) {  // -> the view of that session shown at once; a poll for what is new follows
    gen++;
    sessionId = sn.sessionId; after = sn.after; inboxAfter = sn.inboxAfter; lastPeople = sn.lastPeople;
    pending.length = 0; pending.push(...sn.pending);
    toastTop = sn.toastTop; newestA = sn.newestA; readNow = sn.readNow; readPosted = sn.readPosted;
    clearTimeout(pollTimer);
    set({ ...extra, ...sn.st });
    poll();
  }
  let warmTimer = null, warming = false, warmFailed = new Set();
  function warmSoon() {  // one background fetch per other live session tab that has no snapshot yet
    if (warmTimer || warming || stopped) return;
    warmTimer = setTimeout(async () => {
      warmTimer = null;
      if (stopped || hiddenTab() || !state.connected) return;
      const keyOf = (x) => (x.default ? 'p:elitra' : x.id);  // the default session is the elitra project's own view
      const o = state.origins.find((x) => x.live && keyOf(x) !== viewKey() && !snaps.has(keyOf(x)) && !warmFailed.has(keyOf(x)));
      if (!o) return;
      const key = keyOf(o);
      warming = true;
      try {
        const d = await api.get('/api/console?host=' + encodeURIComponent(host) + '&after=-1&tail=200&tools=1&ia=-1' + (o.default ? '&project=elitra' : '&origin=' + encodeURIComponent(o.id)));
        if (!d || d.error || !d.ui || !d.session || snaps.has(key)) { warmFailed.add(key); return; }
        const items = (d.items || []).map((it) => ({ key: 's' + d.session + '-' + it.i, kind: it.kind, i: it.i, ts: it.ts, text: it.text }));
        const top = items.reduce((m, x) => (x.kind === 'assistant' ? Math.max(m, x.i) : m), -1);
        const rd = d.read == null ? -1 : d.read;
        const inboxOn = d.inbox_next != null;
        putSnap(key, {
          sessionId: d.session, after: d.next, inboxAfter: inboxOn ? d.inbox_next : -1,
          lastPeople: ((d.ui.thread && d.ui.thread.people) || []).map((p) => p.name), pending: [],
          toastTop: top, newestA: top, readNow: rd, readPosted: -1,
          st: {
            feed: items, local: [], subs: (d.subs || []).map((x) => ({ key: 'a' + x.agent + '-' + x.n, agent: x.agent, kind: x.kind, text: x.text, ts: x.ts })), subMeta: d.subagents || {}, inbox: inboxOn ? d.inbox || [] : [], toasts: [], agents: {}, tasks: d.tasks || [], taskWait: {}, answered: {},
            session: d.session, next: d.next, listening: d.listening, delivered: d.delivered, ui: d.ui,
          },
        });
      } catch (_) { warmFailed.add(key); } finally { warming = false; }
      warmSoon();
    }, 1500);
  }
  const pollNow = () => {  // the tab is shown again: no waiting for the slow timer
    if (stopped || !state.connected || polling || hiddenTab()) return;
    clearTimeout(pollTimer);
    poll();
  };

  // ---------------------------------------------------------------- sending
  // photos: blob: URLs (GitHub's CSP allows blob: and data: images, not 127.0.0.1); all revoked in stop()
  const urls = new Set();
  const hold = (url) => { urls.add(url); return url; };
  const photoCache = new Map();  // file name -> Promise<blob URL>
  function photo(name) {
    let p = photoCache.get(name);
    if (!p) {
      p = api.get('/api/upload?file=' + encodeURIComponent(name) + pq()).then((r) => {
        const bin = atob(r.data);
        const u8 = Uint8Array.from(bin, (c) => c.charCodeAt(0));
        return hold(URL.createObjectURL(new Blob([u8], { type: r.type || 'image/png' })));
      });
      p.catch(() => photoCache.delete(name));
      photoCache.set(name, p);
    }
    return p;
  }
  // a picture of a relit theme (ui/Relight.jsx): -> Promise<Blob>. Content-addressed names, so it is cached in IndexedDB for good and a page
  // load after the first one transfers nothing. GET /api/theme/asset (needs a server that has it), else GET /api/upload under the copy's name.
  const assetCache = new Map();
  const idb = (mode, fn) => new Promise((resolve) => {
    try {
      const rq = indexedDB.open('elitra-assets', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('f');
      rq.onerror = () => resolve(null);
      rq.onsuccess = () => {
        const tx = rq.result.transaction('f', mode);
        const r = fn(tx.objectStore('f'));
        tx.oncomplete = () => { resolve(r ? r.result : null); rq.result.close(); };
        tx.onerror = tx.onabort = () => { resolve(null); rq.result.close(); };
      };
    } catch (_) { resolve(null); }
  });
  const toBlob = (r) => { const bin = atob(r.data); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return new Blob([u8], { type: r.type || 'image/png' }); };
  function asset(theme, file, upName) {
    const key = theme + '/' + file;
    let p = assetCache.get(key);
    if (!p) {
      p = (async () => {
        const hit = await idb('readonly', (st) => st.get(key));
        if (hit instanceof Blob) return hit;
        let r;
        try { r = await api.get('/api/theme/asset?theme=' + encodeURIComponent(theme) + '&file=' + encodeURIComponent(file) + pq()); if (!r || !r.data) throw new Error('no asset'); }
        catch (_) { r = await api.get('/api/upload?file=' + encodeURIComponent(upName) + pq()); }
        const blob = toBlob(r);
        idb('readwrite', (st) => st.put(blob, key));
        return blob;
      })();
      p.catch(() => assetCache.delete(key));
      assetCache.set(key, p);
    }
    return p;
  }
  function readBase64(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result).replace(/^data:[^,]*,/, ''));
      fr.onerror = () => reject(new Error('не прочитался файл'));
      fr.readAsDataURL(file);
    });
  }
  async function upload(file) {  // -> {ok, file, path}
    if (file.size > MAX_PHOTO) throw new Error('слишком большое');
    const data = await readBase64(file);
    const r = await api.post('/api/upload', P({ name: file.name || 'image.png', type: file.type || 'image/png', data }));
    if (!r || !r.ok) throw new Error((r && r.error) || 'нет ответа');
    return r;
  }

  // screenshot of this tab for the drawing overlay (server: bridge screenshot op) -> {ok, data: base64 PNG, width, height} | {ok: false, error}
  async function drawShot() {
    const tab = (ctx.doc || document).documentElement.getAttribute('data-cb-tab') || '';
    return api.post('/api/draw/shot', P(tab ? { tab } : {}));
  }

  function ownPost(text, status, color, images) {
    const l = { key: 'l' + ++lid, kind: 'user', mine: true, lid, i: 1000000 + lid, ts: new Date().toISOString(), text, status, color, images };
    set({ local: [...state.local, l], sendSeq: state.sendSeq + 1 });
    return l;
  }
  const patchLocal = (id, patch) => set({ local: state.local.map((l) => (l.lid === id ? { ...l, ...patch } : l)) });
  // atts = [{file: name on the server, url: blob URL of the thumbnail}]
  async function send(text, restore, atts) {
    text = text.trim();
    atts = atts || [];
    if (!text && !atts.length) return;
    atts.forEach((a) => hold(a.url));
    const files = atts.map((a) => a.file);
    const l = ownPost(text, '… отправка', '#8b949e', atts.map((a) => a.url));
    for (let attempt = 1; ; attempt++) {  // the server may be restarting: retry for about 15 s
      try {
        const r = await api.post('/api/send', P({ ...(files.length ? { text, files } : { text }), ...PAGE() }));
        if (!r || !r.id) throw new Error((r && r.error) || 'нет ответа');
        pending.push({ id: r.id, lid: l.lid });
        if (state.inbox.some((m) => m.id === r.id)) { set({ local: state.local.filter((x) => x.lid !== l.lid) }); return; }
        patchLocal(l.lid, { sendId: r.id });
        if (stopped) return;
        if (state.delivered >= r.id) { patchLocal(l.lid, { status: 'delivered' }); return; }
        patchLocal(l.lid, state.listening ? { status: '⏳ ждёт Claude', color: '#d29922' } : { status: '⏳ в очереди: Claude сейчас не слушает', color: '#d29922' });
        return;
      } catch (e) {
        const msg = errText(e);
        if (attempt < 8 && /no answer|timeout|нет ответа/.test(msg)) {
          patchLocal(l.lid, { status: '… сервер не отвечает, повтор ' + attempt, color: '#d29922' });
          await sleep(2000);
          continue;
        }
        patchLocal(l.lid, { status: '✗ не отправлено: ' + msg.slice(0, 80), color: '#f85149' });
        if (restore) restore(text);
        return;
      }
    }
  }

  // ---------------------------------------------------------------- shelf and tasks
  async function answer(q, option) {
    set({ answered: { ...state.answered, [q.id]: option } });  // the question disappears at once
    try {
      const r = await api.post('/api/answer', P({ id: q.id, option }));
      if (!r || !r.ok) throw new Error((r && r.error) || 'нет ответа');
      set({ ui: { ...state.ui, questions: (state.ui.questions || []).filter((x) => x.id !== q.id) } });
    } catch (e) {
      const a = { ...state.answered }; delete a[q.id];
      set({ answered: a });
      flash('ответ не ушёл: ' + errText(e));
    }
  }
  async function pin(href, label) {
    try { set({ ui: await api.post('/api/pin', P({ href, label })) }); } catch (e) { flash('не закрепилось: ' + errText(e)); }
  }
  async function unpin(href) {
    try { set({ ui: await api.post('/api/unpin', P({ href })) }); } catch (e) { flash('не открепилось: ' + errText(e)); }
  }
  async function taskAction(t, action) {
    set({ taskWait: { ...state.taskWait, [t.id]: action } });
    try {
      const r = await api.post('/api/task', P({ id: t.id, action }));
      if (!r || !r.id) throw new Error((r && r.error) || 'нет ответа');
      flash((action === 'stop' ? 'стоп ' : 'рестарт ') + t.id + ': передано Claude');
    } catch (e) {
      const w = { ...state.taskWait }; delete w[t.id];
      set({ taskWait: w });
      flash('не вышло: ' + errText(e));
    }
  }
  async function themes() {  // -> {theme, themes}: the looks of ui/themes (the ⋮ menu «Тема»)
    return api.get('/api/theme');
  }
  async function themePreviews() {  // -> {name: data URI}: small screenshots of the looks for the «Тема» flyout ("claude" = the base look)
    const r = await api.get('/api/theme/previews');
    return r && typeof r === 'object' ? r : {};
  }
  async function setTheme(name) {  // '' = the base Claude look; the CSS is swapped right away (other tabs follow by the style hash)
    const r = await api.post('/api/theme', { theme: name });
    if (!r || r.ok === false) throw new Error((r && r.error) || 'тема не сменилась');
    await loadStyle();
    return r;
  }
  async function userEvents() {  // -> {on}: «События в консоль» (the ⋮ menu), one global switch on the server
    return api.get('/api/user_events');
  }
  async function setUserEvents(on) {  // -> the new state; failures flash and keep the old one
    try {
      const r = await api.post('/api/user_events', { on: !!on });
      if (!r || typeof r.on !== 'boolean') throw new Error((r && r.error) || 'нет ответа (перезапусти сервер)');
      flash('События в консоль: ' + (r.on ? 'вкл' : 'выкл'));
      return r.on;
    } catch (e) { flash('не переключилось: ' + errText(e)); throw e; }
  }
  async function siteDraft(keep) {
    try {
      await api.post(keep ? '/api/site/save' : '/api/site/discard', { host });
      set({ draft: false });
      if (ctx.state) ctx.state.draft = false;
      return keep ? '💾 Сохранено: так будет всегда' : '↩ Правка отменена';
    } catch (e) { return 'не вышло: ' + errText(e); }
  }
  async function sendContext(text, files, target) {  // from the context menu; throws on failure. target {origin}|{project}: the chat picked in the menu (else the console's)
    if (ctxBusy) throw new Error('уже отправляется');  // never two posts for one action
    ctxBusy = true;
    try {
      const body = { ...(files && files.length ? { text, files } : { text }), ...PAGE() };
      const r = await api.post('/api/send', target && (target.origin || target.project) ? { ...body, ...target } : P(body));
      if (!r || !r.id) throw new Error((r && r.error) || 'нет ответа');
    } finally { ctxBusy = false; }
  }
  let ctxBusy = false;

  // ---------------------------------------------------------------- microphone (dictation by server.py)
  // h = {status(text), text(phrase, rawPhrase), end(), [partial(words)]}; opts.partials asks for word timing (phrase.words = [{w,t}], partial(words) = the phrase being spoken); returns stop().
  const OWNER = Math.random().toString(36).slice(2) + Date.now().toString(36);  // this tab's id for the server's microphone ownership
  function startMic(h, opts) {
    let on = true, timer = null, vafter = 0;
    async function tick() {
      if (!on) return;
      try {
        const s = await api.get('/api/voice?after=' + vafter + '&owner=' + OWNER);
        if (!on) return;
        if (s.owner && s.owner !== OWNER) { on = false; (h.lost || h.end)(); return; }  // another tab took the microphone over
        for (const p of s.phrases || []) { h.text(p.text, p); vafter = p.id; }
        if (h.partial && s.partial) h.partial(s.partial);
        if (!s.on) { on = false; h.status('🎙 ' + (s.status || 'выключен')); h.end(); return; }
        if (h.wait) h.wait(!!s.wait);
        h.status(s.wait ? '🎙 слушаю дальше…' : '🎙 говорите · ' + (s.status || ''));
      } catch (e) { h.status('нет связи с сервером: ' + errText(e)); }
      if (on) timer = setTimeout(tick, 300);
    }
    h.status('🎙 включаю микрофон…');
    api.post('/api/voice/start', { language: 'ru', owner: OWNER, ...(opts && opts.partials ? { partials: true } : {}) }).then((s) => {
      if (!on) return;
      vafter = s.next;
      if (h.on) h.on();
      tick();
    }, (e) => {
      if (!on) return;
      on = false;
      h.status('микрофон не включился: ' + errText(e));
      h.end();
    });
    return (keepProcess) => {  // keepProcess: only stop polling (another consumer takes the microphone over)
      if (!on) return;
      on = false;
      clearTimeout(timer);
      if (!keepProcess) api.post('/api/voice/stop', { owner: OWNER }).catch(() => {});
    };
  }

  // ---------------------------------------------------------------- always-listening voice mode («автозапись»)
  // The same server-side recognition as the right-click mic (dictate.py via /api/voice). While the mode is ON and THIS tab is
  // visible, every finished phrase (~1.2 s of silence) goes to Claude as «[голос] …». Hidden tab: the
  // microphone is switched off; one tab listens at a time because only the focused one polls. A menu that is open holds it.
  const REC_KEY = 'elitra-autorec';
  let recStop = null, recHeld = 0, recFail = 0, recRetry = null, recNoteT = null;
  const recWin = doc.defaultView || window;
  const recWant = () => !stopped && state.connected && state.rec && !recHeld && doc.visibilityState === 'visible';  // a visible tab, focus inside a video iframe included
  function recNote(text) { set({ recNote: text }); clearTimeout(recNoteT); recNoteT = setTimeout(() => set({ recNote: '' }), 6000); }
  function recSync(force) {  // force: a focus / visibility event of this tab: it may take the microphone over; otherwise only a focused tab starts
    clearTimeout(recRetry);
    if (force && force.type) force = true; else force = force === true;
    if (!recWant()) {
      if (recStop) { const f = recStop; recStop = null; f(recHeld > 0); }
      if (state.recLive) set({ recLive: false });
      return;
    }
    if (recStop) return;
    if (!force && !doc.hasFocus()) return;
    let buf = [], flushT = null, got = false;
    const t0 = Date.now();
    const flush = () => { clearTimeout(flushT); flushT = null; const t = buf.join(' ').replace(/\s+/g, ' ').trim(); buf = []; if (t.length >= 2) send('[голос] ' + t); };
    const arm = () => { clearTimeout(flushT); flushT = setTimeout(flush, 1200); };
    const stopMic = startMic({
      status: () => {},
      on: () => { if (recStop === me) set({ recLive: true }); },
      wait: (w) => { if (w) clearTimeout(flushT); else if (buf.length && !flushT) arm(); },  // the speaker is continuing: hold the phrase
      text: (t) => { got = true; recFail = 0; buf.push(t); arm(); },
      lost: () => {  // another tab owns the microphone now: this one goes quiet until it is focused or shown again
        if (recStop !== me) return;
        recStop = null; flush();
        if (state.recLive) set({ recLive: false });
      },
      end: () => {  // the recognizer ended or did not start: retry with a growing pause, give up after a few tries
        if (recStop !== me) return;
        recStop = null; flush();
        if (state.recLive) set({ recLive: false });
        recFail = got || Date.now() - t0 > 10000 ? 0 : recFail + 1;
        if (recFail >= 4) { recFail = 0; setAutoRec(false); recNote('микрофон не включился: автозапись выключена'); return; }
        recRetry = setTimeout(recSync, Math.min(15000, 1000 * 2 ** recFail));
      },
    });
    const me = (keep) => { flush(); stopMic(keep); };
    recStop = me;
  }
  function setAutoRec(v) {
    try { localStorage.setItem(REC_KEY, v ? '1' : '0'); } catch (_) { /* storage off */ }
    recFail = 0;
    set({ rec: !!v });
    recSync(true);  // switched on here: this tab owns the microphone
  }
  const recHold = (v) => { recHeld = Math.max(0, recHeld + (v ? 1 : -1)); recSync(); };
  const onStorage = (e) => { if (e.key === REC_KEY) { set({ rec: e.newValue === '1' }); recSync(); } };
  doc.addEventListener('visibilitychange', recSync);
  recWin.addEventListener('focus', recSync);
  recWin.addEventListener('storage', onStorage);

  // ---------------------------------------------------------------- agent chats
  const patchAgent = (key, fn) => {
    const cur = state.agents[key] || { lines: [], next: -1, local: [], seq: 0, error: '' };
    set({ agents: { ...state.agents, [key]: { ...cur, ...fn(cur) } } });
  };
  function watchAgent(key) {  // polls GET /api/agent every 2 s until stop() is called
    let off = false, timer = null;
    const g = gen;
    const loop = async () => {
      if (off || stopped || g !== gen) return;
      const cur = state.agents[key];
      try {
        const d = await api.get('/api/agent?key=' + encodeURIComponent(key) + '&after=' + (cur ? cur.next : -1) + pq());
        if (g !== gen) return;
        const seen = new Set(((cur && cur.lines) || []).map((l) => l.n));
        const fresh = (d.lines || []).filter((l) => !seen.has(l.n));
        patchAgent(key, (c) => {
          const users = fresh.filter((l) => l.from === 'user').length;  // our message came back: it is no longer "passing"
          let n = users;
          const local = c.local.filter((x) => { if (n > 0 && !x.status.startsWith('✗')) { n--; return false; } return true; });
          return {
            name: d.name, model: d.model, task: d.task, percent: d.percent, note: d.note, updated_s: d.updated_s,
            lines: fresh.length ? c.lines.concat(fresh) : c.lines, next: d.next != null ? d.next : c.next,
            local, error: '',
          };
        });
      } catch (e) { patchAgent(key, () => ({ error: errText(e) })); }
      if (!off && !stopped) timer = setTimeout(loop, 2000);
    };
    loop();
    return () => { off = true; clearTimeout(timer); };
  }
  async function agentSend(key, text, restore, atts) {
    text = text.trim();
    atts = atts || [];
    if (!text && !atts.length) return;
    atts.forEach((a) => hold(a.url));
    const files = atts.map((a) => a.file);
    const l = { key: 'al' + ++lid, kind: 'user', mine: true, lid, i: 1000000 + lid, ts: new Date().toISOString(), text,
      status: '⏳ передаю агенту', color: '#d29922', images: atts.map((a) => a.url) };
    patchAgent(key, (c) => ({ local: [...c.local, l], seq: c.seq + 1 }));
    const mark = (patch) => patchAgent(key, (c) => ({ local: c.local.map((x) => (x.lid === l.lid ? { ...x, ...patch } : x)) }));
    try {
      const r = await api.post('/api/agent/send', P(files.length ? { key, text, files } : { key, text }));
      if (!r || !r.ok) throw new Error((r && r.error) || 'нет ответа');
    } catch (e) {
      mark({ status: '✗ не передано: ' + errText(e).slice(0, 80), color: '#f85149' });
      if (restore) restore(text);
    }
  }

  // ---------------------------------------------------------------- projects
  const originOf = (id) => state.origins.find((x) => x.id === id) || (!id && state.origins.find((x) => x.default)) || null;
  const labelOf = (id, o) => (o ? (o.label || (o.default ? 'главная' : (o.folder || o.name || id))) : id || 'главная');
  function setWatcher(w) {
    if (prefsOn()) { w = bindAttr(); if (JSON.stringify(w) !== JSON.stringify(state.watcher)) { watcher = w; set({ watcher: w }); } return; }  // the userscript keeps the binding
    watcher = w;
    try { sessionStorage.setItem(WKEY, JSON.stringify(w || null)); } catch (_) { /* storage off */ }
    set({ watcher: w });
  }
  // VIEW a session: the console shows its transcript and the composer writes to it. Nothing changes for the browser tab
  // (no share, no «чекни вкладку»). bridge: the badge menu already handed the tab to that session, so it watches it now.
  function switchOrigin(id, bridge) {
    id = id || '';
    if (state.termView && !applyingPrefs) setTermView('');  // a session / project tab replaces the host session's own tab
    const was = state.connected;
    const o = originOf(id);
    const label = labelOf(id, o);
    if (bridge) setWatcher({ id, label });
    if (was && id === originId) return;
    if (was) saveSnap();
    originId = id;
    originCheck = false;
    saveOrigin(id, label);
    setLast(id || 'main');
    const sn = was && snaps.get(viewKey());
    if (sn) { snaps.delete(viewKey()); restoreSnap(sn, { origin: id }); } else if (was) resetFeed({ origin: id }); else set({ origin: id });
  }
  // Bind THIS browser tab to the viewed session (or `id`; the console's bind button, the old «Следить за вкладкой»): cb-connect
  // makes the userscript share the tab, send that session «чекни вкладку tXXXX (url)», release the one bound before
  // («отпусти вкладку …») and keep the binding (data-cb-bind). An older userscript: the watcher is set here when it answers ok.
  let pendingWatch = null;
  function watchTab(id) {
    id = id == null ? originId : id || '';
    const o = originOf(id);
    pendingWatch = { id, label: labelOf(id, o) };
    try { recWin.dispatchEvent(new CustomEvent('cb-connect', { detail: JSON.stringify({ id: id || (o && o.id) || '', label: pendingWatch.label }) })); } catch (_) { pendingWatch = null; }  // main included
  }
  // «Отвязать»: no session is responsible for this tab any more; the userscript (3.25+) releases the session and takes the tab
  // back (= «Забрать»). -> Promise<bool>
  function unbindTab() {
    return new Promise((resolve) => {
      let done = false;
      const fin = (ok, msg) => { if (done) return; done = true; recWin.removeEventListener('cb-unbind-result', on); clearTimeout(t); if (msg) bindFlash(msg); resolve(ok); };
      const on = (e) => { let d = null; try { d = JSON.parse(e.detail); } catch (_) { /* bad detail */ } fin(!!(d && d.ok), d && d.ok ? 'вкладка отвязана' : 'не отвязалась: ' + ((d && d.error) || '?')); };
      const t = setTimeout(() => fin(false, prefsOn() ? 'userscript не ответил' : 'обнови userscript моста (⋮ → «⬆ обновить мост»): нужен 3.25+'), prefsOn() ? 15000 : 2500);
      recWin.addEventListener('cb-unbind-result', on);
      try { recWin.dispatchEvent(new CustomEvent('cb-unbind', { detail: '{}' })); } catch (_) { fin(false, 'не вышло'); }
    });
  }
  // the tab's own «События в консоль» (the 🔔 button next to the binding): GET / POST /api/user_events with the tab id
  const tabId = () => shareRoot.getAttribute('data-cb-tab') || '';
  async function refreshTabEvents() {
    const tab = tabId();
    if (!tab || stopped) return;
    try {
      const r = await api.get('/api/user_events?tab=' + encodeURIComponent(tab));
      if (!stopped && tab === tabId()) set({ tabEv: { on: r.on !== false, tabOn: typeof r.tab_on === 'boolean' ? r.tab_on : undefined } });  // no tab_on: the server is older (restart it)
    } catch (_) { /* the button keeps its last state */ }
  }
  async function setTabEvents(on) {  // -> the new state; failures flash
    const tab = tabId();
    if (!tab) return null;
    try {
      const r = await api.post('/api/user_events', { on: !!on, tab });
      if (!r || typeof r.tab_on !== 'boolean') throw new Error((r && r.error) || 'перезапусти сервер консоли');
      set({ tabEv: { on: r.on !== false, tabOn: r.tab_on } });
      bindFlash('События этой вкладки: ' + (on ? 'вкл' : 'выкл') + (on && r.on === false ? ' (но «События в консоль» выключены для всех)' : ''));
      return r.tab_on;
    } catch (e) { bindFlash('не переключилось: ' + errText(e)); refreshTabEvents(); return null; }
  }
  function applyShare() {  // data-cb-shared / data-cb-bind flipped
    const sh = shareRoot.getAttribute('data-cb-shared') === '1';
    if (sh !== state.shared) {
      set({ shared: sh });
      if (!sh && !prefsOn()) setWatcher(null);  // an older userscript: the tab was taken back («Забрать»), nobody watches it
    }
    if (prefsOn()) setWatcher(null);  // re-read data-cb-bind
    const on = isShared();
    if (on === state.connected || stopped) return;
    if (on) { resetFeed({ connected: true }); recSync(); return; }
    if (!ctx.alwaysConnected) setWatcher(null);  // the tab was taken back («Забрать»): nobody watches it
    gen++;
    clearTimeout(pollTimer);
    after = -1; sessionId = null; inboxAfter = -1; lastPeople = null; pending.length = 0;
    toastTop = newestA = readNow = readPosted = -1;
    snaps.clear();
    set({ connected: false, feed: [], local: [], subs: [], subMeta: {}, inbox: [], toasts: [], agents: {}, tasks: [], taskWait: {}, answered: {}, session: '', next: -1, listening: null, delivered: 0, net: '' });
    if (ctx.setShown) ctx.setShown(false);  // the console (page or Picture-in-Picture window) closes
    recSync();
    refreshOrigins();
  }
  // GET /api/shared_tabs: which browser tabs are shared and which session each is bound to. A server started before this endpoint
  // existed answers 404 / not JSON: then `old` is set and the button says so instead of breaking.
  async function refreshSharedTabs() {
    try {
      const d = await api.get('/api/shared_tabs');
      if (stopped) return;
      if (!d || !Array.isArray(d.tabs)) throw new Error('old');
      set({ sharedTabs: { tabs: d.tabs, bridge: d.bridge !== false, error: d.ok === false ? String(d.error || 'ошибка моста') : '' } });
    } catch (e) {
      if (!stopped) set({ sharedTabs: { tabs: (state.sharedTabs && state.sharedTabs.tabs) || [], bridge: true, old: true, error: '' } });
    }
  }
  async function refreshOrigins() {  // the light fetch behind the ⋮ session list while not connected
    try {
      const d = await api.get('/api/origins');
      if (stopped || !d || !d.origins) throw new Error((d && d.error) || 'нет ответа');
      set(state.connected ? { origins: d.origins, ...termsPatch(d) } : { origins: d.origins, ...termsPatch(d), net: '' });
    } catch (e) { if (!stopped && !state.connected) set({ net: errText(e) }); }
  }
  function resetFeed(extra) {
    gen++;
    after = -1; sessionId = null; inboxAfter = -1; lastPeople = null; pending.length = 0;
    clearTimeout(pollTimer);
    set({
      ...extra, feed: [], local: [], subs: [], subMeta: {}, inbox: [], toasts: [], agents: {}, tasks: [], taskWait: {}, answered: {}, session: '', next: -1,
      listening: null, delivered: 0, ui: { title: '', pinned: [], task: null, questions: [], thread: null, epics: [] },
    });
    poll();
  }
  function switchProject(id) {
    if (state.termView && !applyingPrefs) setTermView('');
    if (id === projectId) return;
    projectId = id;
    try { localStorage.setItem('elitra-project', id); } catch (_) { /* storage off */ }
    if (prefsOn() && !applyingPrefs && ctx.prefs.get('proj') !== id) ctx.prefs.set({ proj: id });
    saveOrigin(''); originCheck = false;
    originId = '';  // choosing a project leaves the chosen session
    gen++;
    after = -1; sessionId = null; inboxAfter = -1; lastPeople = null; pending.length = 0;
    clearTimeout(pollTimer);
    set({
      proj: id, origin: '', feed: [], local: [], subs: [], subMeta: {}, inbox: [], toasts: [], agents: {}, tasks: [], taskWait: {}, answered: {}, session: '', next: -1,
      listening: null, delivered: 0, ui: { title: '', pinned: [], task: null, questions: [], thread: null, epics: [] },
    });
    poll();
  }
  const pickFolder = async () => { const r = await api.post('/api/projects/pick', {}); return r && r.path ? r.path : null; };
  // -> the server's answer: {ok, project, term?} or {ok: false, project, error, can_window} (registered, but Claude did not start:
  // the termhost is unavailable; the form offers «open in a terminal window», launchProject(id, true))
  async function addProject(path, name) {
    const r = await api.post('/api/projects/add', name ? { path, name } : { path });
    if (!r || !r.project) throw new Error((r && r.error) || 'нет ответа');
    set({ projects: state.projects.some((p) => p.id === r.project.id) ? state.projects : [...state.projects, { ...r.project, has_session: false, listening: false }] });
    switchProject(r.project.id);
    if (r.term && r.term.id) openTerm(r.term.id);
    return r;
  }
  async function launchProject(id, window) {
    const r = await api.post('/api/projects/launch', { id, window: !!window });
    if (r && r.term && r.term.id) openTerm(r.term.id);
    return r || { ok: false, error: 'нет ответа' };
  }

  // ---------------------------------------------------------------- terminal sessions (termhost)
  const termPort = () => (state.termhost && state.termhost.port) || 8791;
  async function tcall(p, opt) {
    const r = await ctx.termFetch('http://127.0.0.1:' + termPort() + p, opt);
    let j = null;
    try { j = r.json(); } catch (_) { /* not JSON */ }
    if (r.status !== 200 || !j || j.ok === false) throw new Error((j && j.error) || 'HTTP ' + r.status);
    return j;
  }
  // the host's API for browser/term.js and the forms (null on a page without panel.fetch: the standalone page links to the host's own)
  const termApi = ctx.termFetch ? { get: (p) => tcall(p), post: (p, body) => tcall(p, { method: 'POST', body }) } : null;
  // the fast way to it: its WebSocket through the BrowserUI Elitra extension (browser/term.js extSocket; the poll way without it)
  const termSocket = termApi && typeof window !== 'undefined' ? extSocket(window, termPort) : null;
  function termsPatch(d) {
    const patch = {};
    if (Array.isArray(d.terms)) patch.terms = JSON.stringify(d.terms) === JSON.stringify(state.terms) ? state.terms : d.terms;
    if (d.termhost) patch.termhost = JSON.stringify(d.termhost) === JSON.stringify(state.termhost) ? state.termhost : d.termhost;
    return patch;
  }
  function setTermView(id) {
    id = id || '';
    if (id !== state.termView) set({ termView: id });
    if (prefsOn() && !applyingPrefs && (ctx.prefs.get('term') || '') !== id) ctx.prefs.set({ term: id || null });
  }
  // the origin tab of a host session: its terminal (default) or its chat
  function setTermChat(termId, chat) {
    const has = state.termChat.includes(termId);
    if (has === !!chat) return;
    const next = chat ? [...state.termChat, termId].slice(-50) : state.termChat.filter((x) => x !== termId);
    set({ termChat: next });
    if (prefsOn() && !applyingPrefs) ctx.prefs.set({ tchat: next.length ? next : null });
  }
  // views the origin of a session (the main one: the elitra project's default session)
  function viewOrigin(id) {
    const o = state.origins.find((x) => x.id === id);
    if (o && o.default) { if (projectId !== 'elitra') switchProject('elitra'); else switchOrigin(''); } else switchOrigin(id);
  }
  // shows a host session's terminal: in its origin's tab when it has one, else in a tab of its own; focus: take the keyboard
  function openTerm(id, focus = true) {
    const t = state.terms.find((x) => x.id === id);
    if (t && t.origin) { viewOrigin(t.origin); setTermChat(id, false); } else setTermView(id);
    if (focus) set({ termFocus: Date.now() });
    if (ctx.setShown && isOpen() === false) ctx.setShown(true);
  }
  // the session shown in its own tab got its origin (it answered its start questions and registered): its origin tab takes over
  let killed = '';  // a session ■ just ended: its tab stays until the list says it is dead (no jump back to its origin's chat)
  function followTerm() {
    if (!state.termView) return;
    const t = state.terms.find((x) => x.id === state.termView);
    if (t && t.origin && !(t.id === killed && t.state !== 'dead')) { const id = t.id; viewOrigin(t.origin); setTermChat(id, false); }
  }
  // a new session in the host: {folder, mode: new | continue | resume, resume?, title?} -> its info; opened at once
  async function newTerm(o) {
    const r = await termApi.post('/api/sessions', { folder: o.folder, mode: o.mode || 'new', ...(o.resume ? { resume: o.resume } : {}), title: o.title || '', cols: 120, rows: 32 });
    set({ terms: [...state.terms.filter((x) => x.id !== r.session.id), { ...r.session, origin: null }] });
    openTerm(r.session.id);
    return r.session;
  }
  // a session that ended (or was lost with the host): again, --resume its Claude session when it is known, else --continue
  const resumeTerm = (t) => newTerm({ folder: t.folder, mode: t.claudeSessionId ? 'resume' : 'continue', resume: t.claudeSessionId || '', title: t.title });
  async function termAction(id, action) {  // kill | remove
    await termApi.post('/api/sessions/' + id + '/' + action, {});
    if (action === 'kill') { killed = id; setTermView(id); }  // the ended terminal stays in view (in its origin's tab once that one is not live)
    if (action === 'remove') {
      set({ terms: state.terms.filter((x) => x.id !== id) });
      if (state.termView === id) setTermView('');
    }
  }
  // stop this tab's Claude and start it again in the same host session, continuing the same conversation (--resume / --continue)
  async function restartTerm(id) {
    try { await termApi.post('/api/sessions/' + id + '/restart', {}); }
    catch (e) { flash('не перезапустилось: ' + errText(e)); }
  }
  const termFolders = () => termApi.get('/api/folders');
  const termResumable = (folder) => termApi.get('/api/resumable?folder=' + encodeURIComponent(folder));
  const termSubagents = (id) => termApi.get('/api/sessions/' + id + '/subagents');
  const onTermOpen = (e) => {  // the badge's «▸ Claude» started a session here (userscript 3.27+): show its terminal
    try { const d = JSON.parse(e.detail); if (d && typeof d.id === 'string' && /^[0-9a-f]{8}$/.test(d.id)) { openTerm(d.id); pollNow(); } } catch (_) { /* bad detail */ }
  };
  document.addEventListener('cb-term-open', onTermOpen);
  // a session / project tab's own name (server: data/tab_labels.json, same for every browser tab and the badge); '' = the folder name
  async function renameTab(kind, id, label) {
    const key = kind === 'project' ? 'projects' : 'origins';
    set({ [key]: state[key].map((x) => (x.id === id ? { ...x, label } : x)) });  // at once; the answer brings the server's view
    try {
      const r = await api.post('/api/tabs/rename', { kind, id, label });
      if (!r || !r.ok) throw new Error((r && r.error) || 'нет ответа');
      set({ origins: r.origins || state.origins, projects: r.projects || state.projects });
    } catch (e) { flash('не переименовалось: ' + errText(e)); refreshOrigins(); }
  }
  async function removeProject(id) {
    await api.post('/api/projects/remove', { id });
    if (id === projectId) switchProject('elitra');
    set({ projects: state.projects.filter((p) => p.id !== id) });
  }
  // a session tab's ✕: stop that Claude session and drop the tab ({kind: origin | term | project, id, on})
  async function closeTab(t) {
    if (t.kind === 'term') {
      try { await termApi.post('/api/sessions/' + t.id + '/kill', {}); } catch (_) { /* already ended */ }
      for (let i = 0; i < 20; i++) {  // remove takes only an ended session
        try { await termApi.post('/api/sessions/' + t.id + '/remove', {}); break; } catch (_) { await new Promise((r) => setTimeout(r, 250)); }
      }
      set({ terms: state.terms.filter((x) => x.id !== t.id) });
      if (state.termView === t.id) setTermView('');
      return;
    }
    if (t.kind === 'project') { await removeProject(t.id); return; }
    const r = await api.post('/api/origins/stop', { session_id: t.id });
    if (r && r.ok === false) throw new Error(r.error || 'не остановилась');
    set({ origins: state.origins.map((o) => (o.id === t.id ? { ...o, live: false, chat: false, term: null } : o)) });
    if (t.on) { if (state.termView) setTermView(''); if (projectId !== 'elitra') switchProject('elitra'); else switchOrigin(''); }
    refreshOrigins();
  }

  // ---------------------------------------------------------------- toasts + read marker (shared across tabs by the server)
  const isOpen = () => (ctx.isShown ? ctx.isShown() !== false : true);
  const canSee = () => isOpen() && doc.visibilityState === 'visible' && (ctx.poppedOut || !doc.hasFocus || doc.hasFocus());  // the user is looking at the open console
  function markRead(upto) {
    readNow = Math.max(readNow, upto);
    if (state.toasts.some((t) => t.i <= readNow)) set({ toasts: state.toasts.filter((t) => t.i > readNow) });
    if (upto > readPosted && sessionId) {
      const was = readPosted;
      readPosted = upto;
      Promise.resolve().then(() => api.post('/api/read', P({ session: sessionId, upto }))).then((r) => { if (!r || r.error) readPosted = was; }, () => { readPosted = was; });
    }
  }
  function syncRead() {
    if (stopped || !canSee() || newestA <= readPosted) return;
    clearTimeout(readTimer);
    readTimer = setTimeout(() => { if (!stopped && canSee()) markRead(newestA); }, 300);
  }
  const dismissToast = (i) => markRead(i);
  const expireToast = (i) => set({ toasts: state.toasts.filter((t) => t.i !== i) });  // timed out: gone, but still unread
  function openToast() {
    markRead(newestA);
    if (ctx.setShown) { ctx.setShown(true); set({ shownAt: Date.now() }); }
    set({ bump: state.bump + 1 });
  }
  const onConnectResult = (e) => {  // the userscript answers cb-connect
    try {
      const d = e && typeof e.detail === 'string' ? JSON.parse(e.detail) : e && e.detail;
      if (d && d.ok === false) bindFlash('не удалось привязать вкладку к сессии' + (d.error === 'needs a click' ? ': нужен клик' : ''));
      else if (d && d.ok && pendingWatch) setWatcher(pendingWatch);
      pendingWatch = null;
    } catch (_) { /* bad detail */ }
  };
  // another tab changed the one console's session / project (or full screen: App reads cprefs): this one follows
  function applyPrefs() {
    if (!prefsOn() || stopped) return;
    const all = ctx.prefs.all();
    if (JSON.stringify(all) !== JSON.stringify(state.cprefs)) set({ cprefs: all });
    const proj = typeof all.proj === 'string' && all.proj ? all.proj : null;
    applyingPrefs = true;
    try {
      if (proj && proj !== projectId) switchProject(proj);
      if (typeof all.origin === 'string' && all.origin !== originId) switchOrigin(all.origin);
      const tv = typeof all.term === 'string' ? all.term : '';
      if (tv !== state.termView) set({ termView: tv });
      const tc = Array.isArray(all.tchat) ? all.tchat : [];
      if (JSON.stringify(tc) !== JSON.stringify(state.termChat)) set({ termChat: tc });
    } finally { applyingPrefs = false; }
  }
  const shareObs = new MutationObserver((recs) => {
    if (recs.some((r) => r.attributeName === 'data-cb-console')) applyPrefs();
    if (recs.some((r) => r.attributeName === 'data-cb-shared' || r.attributeName === 'data-cb-bind')) applyShare();
    if (recs.some((r) => r.attributeName === 'data-cb-tab')) refreshTabEvents();
  });
  shareObs.observe(shareRoot, { attributes: true, attributeFilter: ['data-cb-shared', 'data-cb-bind', 'data-cb-console', 'data-cb-tab'] });
  const onShown = () => { if (doc.visibilityState === 'visible') { pollNow(); refreshTabEvents(); } };
  doc.addEventListener('visibilitychange', onShown);
  recWin.addEventListener('cb-connect-result', onConnectResult);
  doc.addEventListener('visibilitychange', syncRead);
  recWin.addEventListener('focus', syncRead);

  // ---------------------------------------------------------------- start / stop
  loadStyle(); if (state.connected) poll();  // not chained: a slow or hung /api/style must not hold back the first poll
  recSync();
  refreshTabEvents();
  function stop() {
    stopped = true;
    clearTimeout(warmTimer);
    if (recStop) { const f = recStop; recStop = null; f(false); }
    clearTimeout(recRetry); clearTimeout(recNoteT);
    doc.removeEventListener('visibilitychange', recSync); recWin.removeEventListener('focus', recSync); recWin.removeEventListener('storage', onStorage);
    shareObs.disconnect(); doc.removeEventListener('visibilitychange', onShown); document.removeEventListener('cb-term-open', onTermOpen); recWin.removeEventListener('cb-connect-result', onConnectResult); doc.removeEventListener('visibilitychange', syncRead); recWin.removeEventListener('focus', syncRead); clearTimeout(readTimer);
    clearTimeout(pollTimer); clearTimeout(readyTimer); clearTimeout(noteTimer); clearTimeout(bindNoteTimer);
    if (sheet) doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((s) => s !== sheet);
    urls.forEach((u) => URL.revokeObjectURL(u));
    urls.clear();
    listeners.clear();
  }
  return {
    subscribe, getState, stop, flash, onCollapse: ctx.onCollapse, expand: ctx.expand, startMove: ctx.startMove, resetDock: ctx.resetDock, popOut: ctx.popOut, minimize: ctx.minimize, refit: ctx.refit, autohide: ctx.autohide, quake: ctx.quake, popBack: ctx.popBack, poppedOut: !!ctx.poppedOut, docked: !!ctx.docked, doc, sized: ctx.sized, isShown: ctx.isShown, setShown: ctx.setShown && ((v) => { ctx.setShown(v); set({ shownAt: Date.now() }); syncRead(); }), dismissToast, expireToast, openToast, setWindowHeight: ctx.setWindowHeight,
    send, upload, drawShot, photo, asset, hold, answer, pin, unpin, taskAction, siteDraft, themes, themePreviews, setTheme, userEvents, setUserEvents, sendContext, startMic,
    setAutoRec, recHold, watchAgent, agentSend, switchProject, switchOrigin, watchTab, unbindTab, refreshTabEvents, setTabEvents, refreshOrigins, refreshSharedTabs, pickFolder, addProject, launchProject, removeProject, closeTab, renameTab,
    termApi, termSocket, openTerm, setTermView, setTermChat, newTerm, resumeTerm, termAction, restartTerm, termFolders, termResumable, termSubagents,
    prefs: ctx.prefs && ctx.prefs.on() ? ctx.prefs : null,
    draftKey: DRAFT_KEY,
  };
}
