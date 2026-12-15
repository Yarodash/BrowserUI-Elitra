// The host's standalone page: the session list (long-poll /api/sessions), a «new session» form and one xterm.js view of the selected
// session. Transport: a WebSocket (/ws) by default; `?transport=poll` uses the HTTP long-poll API instead (GET .../output?cursor=&wait=,
// POST .../input, .../resize): the path the Elitra console will take through panel.fetch, so it can be tried here.
import { Terminal } from '/vendor/xterm.mjs';
import { FitAddon } from '/vendor/addon-fit.mjs';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HEADERS = { 'X-Claude-Page-Script': 'termhost-page', 'Content-Type': 'application/json' };
const POLL = new URLSearchParams(location.search).get('transport') === 'poll';
const STATE_RU = { busy: 'работает', waiting: 'ждёт тебя', idle: 'ждёт ввода', starting: 'запускается', dead: 'завершена' };
const AGENT_RU = { running: 'работает', done: 'готово', stopped: 'остановлен', unknown: '?' };

async function api(path, body) {
  const r = await fetch(path, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: HEADERS, body: JSON.stringify(body) });
  let j = {};
  try {
    j = await r.json();
  } catch {
    // not JSON
  }
  if (!r.ok || j.ok === false) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

// ---------------------------------------------------------------- terminal
const term = new Terminal({
  cursorBlink: true,
  fontFamily: '"Cascadia Mono", Consolas, "Courier New", monospace',
  fontSize: 14,
  scrollback: 5000,
  allowProposedApi: true,
  theme: { background: '#101014', foreground: '#e6e3dc', cursor: '#d97757', selectionBackground: '#d9775755' },
});
const fit = new FitAddon();
term.loadAddon(fit);
term.open($('term'));

// ---------------------------------------------------------------- pictures and videos under tool lines
// A tool line that names a local media file (`Read(D:\x.png)`, a path in `Bash(...)`, `[фото: path]`) gets the file shown right under it,
// as an overlay (xterm decoration) anchored to the line below, so it scrolls with the history. The files come from GET /api/media (host
// restart needed once for that route; until then a failed load just shows nothing). The picture is fetched only when its line is on screen.
const MEDIA_EXT = 'png|jpe?g|gif|webp|bmp|svg|avif|ico|tiff?|mp4|webm|mov|m4v|mkv|ogv';
const MEDIA_RE = new RegExp(`\\.(?:${MEDIA_EXT})$`, 'i');
const VIDEO_RE = /\.(?:mp4|webm|mov|m4v|mkv|ogv)$/i;
const ABS_RE = /^(?:[A-Za-z]:[\\/]|\\\\|\/)/;
const TOOL_LINE = /^\s*[^\w\s]{0,2}\s*[A-Za-z_][\w.:-]*\(/; // `● Read(`, `▸ Bash(`, `mcp__x__y(`
const PATH_ARG = new RegExp(`[A-Za-z]:[\\\\/][^\\s"'<>|?*()\\[\\]]*?\\.(?:${MEDIA_EXT})(?![\\w.])`, 'gi');
const media = []; // { marker (the line below the tool line), deco, text, paths, box }
let mediaTimer = null;
let mediaFull = true; // the next scan covers the whole buffer (after a reset); else only the lines near the bottom

function mediaPaths(text) {
  const out = [];
  const add = (raw, rel) => {
    let p = raw.trim().replace(/^["']|["']$/g, '');
    if (!MEDIA_RE.test(p)) return;
    if (!ABS_RE.test(p)) { // Claude shows a path inside the session folder relative to it
      const dir = rel && sel()?.folder;
      p = dir ? `${dir.replace(/[\\/]+$/, '')}\\${p}` : '';
    }
    if (p && !out.includes(p)) out.push(p);
  };
  for (const m of text.matchAll(/\[фото:\s*([^\]]+)\]/g)) add(m[1], false);
  if (TOOL_LINE.test(text)) {
    const r = /\bRead\((.+?)\)(?:\s|$)/.exec(text);
    if (r) add(r[1], true);
    for (const m of text.matchAll(PATH_ARG)) add(m[0], false);
  }
  return out.slice(0, 3);
}

function mediaBox(e) {
  const box = document.createElement('div');
  box.className = 'media-box';
  box.hidden = true; // shown once something loaded: no broken icons, nothing for a file that is gone
  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'media-x';
  x.textContent = '×';
  x.title = 'Скрыть';
  x.onclick = () => {
    e.deco?.dispose();
    box.remove();
  };
  box.append(x);
  for (const ev of ['mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu']) box.addEventListener(ev, (a) => a.stopPropagation());
  const shown = () => {
    box.hidden = false;
  };
  for (const p of e.paths) {
    const url = `/api/media?path=${encodeURIComponent(p)}`;
    const video = VIDEO_RE.test(p);
    const el = document.createElement(video ? 'video' : 'img');
    el.className = 'media';
    if (video) {
      Object.assign(el, { controls: true, muted: true, preload: 'metadata', src: url });
      el.onloadedmetadata = shown;
    } else {
      el.alt = '';
      el.onload = shown;
      el.src = url;
    }
    el.onerror = () => {
      el.remove();
      // a file the browser cannot show (tiff, mkv, mov...) but the host has: a link instead; a missing file: nothing
      if (!/\.(?:tiff?|mkv|mov|m4v)$/i.test(p)) return;
      fetch(url, { method: 'HEAD', cache: 'no-store' }).then((r) => {
        if (!r.ok) return;
        const a = document.createElement('a');
        a.className = 'media-link';
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener';
        a.textContent = p.split(/[\\/]/).pop();
        box.append(a);
        shown();
      }, () => {});
    };
    if (video) box.append(el);
    else {
      const a = document.createElement('a');
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener';
      a.title = p;
      a.append(el);
      el.addEventListener('error', () => a.remove());
      box.append(a);
    }
  }
  return box;
}

function dropMedia(e) {
  e.deco?.dispose();
  e.marker.dispose();
  media.splice(media.indexOf(e), 1);
}

function clearMedia() {
  for (const e of media.slice()) dropMedia(e);
  mediaFull = true;
}

function scanMedia() {
  const buf = term.buffer.active;
  const from = mediaFull ? 0 : Math.max(0, buf.length - term.rows - 300);
  mediaFull = false;
  for (const e of media.slice()) if (e.marker.isDisposed) dropMedia(e);
  const byLine = new Map(media.map((e) => [e.marker.line, e]));
  for (let y = from; y < buf.length; y++) {
    const line = buf.getLine(y);
    if (!line || line.isWrapped) continue;
    let text = line.translateToString(true);
    let rows = 1;
    if (buf.getLine(y + 1)?.isWrapped) { // a wrapped line is one line of text
      text = line.translateToString(false);
      for (let l; (l = buf.getLine(y + rows))?.isWrapped; rows++) text += l.translateToString(!buf.getLine(y + rows + 1)?.isWrapped);
    }
    const old = byLine.get(y + rows);
    if (old && old.text === text) {
      y += rows - 1;
      continue;
    }
    if (old) dropMedia(old); // the line was rewritten
    const paths = mediaPaths(text);
    if (paths.length && y + rows < buf.length) {
      const marker = term.registerMarker(y + rows - (buf.baseY + buf.cursorY));
      const e = { marker, text, paths, deco: null, box: null };
      e.deco = marker && term.registerDecoration({ marker, x: 0, width: 1, height: 1, layer: 'top' });
      if (!e.deco) marker?.dispose();
      else {
        media.push(e);
        e.deco.onRender((el) => {
          e.box ??= mediaBox(e); // built (and its files fetched) the first time the line is on screen
          el.append(e.box);
        });
      }
    }
    y += rows - 1;
  }
}

term.onWriteParsed(() => {
  clearTimeout(mediaTimer);
  mediaTimer = setTimeout(scanMedia, 150);
});

let sessions = [];
let rev = 0;
let current = null; // selected session id
let conn = null; // its connection

const sel = () => sessions.find((s) => s.id === current) || null;

term.onData((data) => conn?.input(data));
term.onBinary((data) => conn?.input(data));
term.onResize(({ cols, rows }) => conn?.resize(cols, rows));
term.attachCustomKeyEventHandler((e) => {
  // Shift+Enter: a new line in Claude's input (ESC CR, what /terminal-setup binds), not a send
  if (e.key === 'Enter' && e.shiftKey && !e.ctrlKey && !e.altKey) {
    if (e.type === 'keydown') conn?.input('\x1b\r');
    return false;
  }
  if (e.type !== 'keydown') return true;
  // Ctrl+C with a selection (or Ctrl+Shift+C) copies; without one it goes to Claude as an interrupt
  if (e.ctrlKey && e.code === 'KeyC' && (e.shiftKey || term.hasSelection())) {
    navigator.clipboard?.writeText(term.getSelection());
    term.clearSelection();
    return false;
  }
  // Ctrl+V: the browser pastes (xterm takes the paste event, bracketed when Claude asked for it)
  if (e.ctrlKey && !e.altKey && e.code === 'KeyV') return false;
  return true;
});
term.textarea?.addEventListener('focus', () => claimSize());

/** Fits the view to its box; the size goes to the host through onResize (the client that types decides the pty size). */
function claimSize() {
  if (!current) return;
  try {
    fit.fit();
  } catch {
    // not laid out yet
  }
}
let fitTimer = null;
new ResizeObserver(() => {
  clearTimeout(fitTimer);
  fitTimer = setTimeout(claimSize, 80);
}).observe($('term-wrap'));

/** Writes a snapshot into a reset terminal at the snapshot's size, then fits to this page (which may resize the pty). */
function applySnapshot(snap) {
  clearMedia();
  term.reset();
  if (snap.cols !== term.cols || snap.rows !== term.rows) term.resize(snap.cols, snap.rows);
  term.write(snap.data, () => claimSize());
}

/** Another client resized the pty: follow it, so the screen is drawn at the size Claude draws for. */
function follow(cols, rows) {
  if (cols !== term.cols || rows !== term.rows) term.resize(cols, rows);
  const s = sessions.find((x) => x.id === current);
  if (s && (s.cols !== cols || s.rows !== rows)) {
    Object.assign(s, { cols, rows }); // a resize is not a list change: keep the bar's size current here
    renderBar();
  }
}

class WsConn {
  constructor(id) {
    this.id = id;
    this.closed = false;
    this.open();
  }

  open() {
    this.ws = new WebSocket(`ws://${location.host}/ws?session=${this.id}&scrollback=3000`);
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.t === 'snapshot') applySnapshot(m);
      else if (m.t === 'out') term.write(m.data);
      else if (m.t === 'resize') follow(m.cols, m.rows);
      else if (m.t === 'error') console.warn('termhost:', m.error);
    };
    this.ws.onclose = () => {
      if (!this.closed) setTimeout(() => !this.closed && this.open(), 1000);
    };
  }

  send(obj) {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(obj));
  }

  input(data) {
    this.send({ t: 'in', data });
  }

  keys(keys) {
    this.send({ t: 'keys', keys });
  }

  resize(cols, rows) {
    this.send({ t: 'resize', cols, rows });
  }

  close() {
    this.closed = true;
    this.ws.close();
  }
}

/** The long-poll client (the panel.fetch way): one GET waits for output, input goes out in order, one POST at a time. */
class PollConn {
  constructor(id) {
    this.id = id;
    this.closed = false;
    this.cursor = -1;
    this.pending = '';
    this.sending = false;
    void this.loop();
  }

  async loop() {
    while (!this.closed) {
      try {
        const r = await api(`/api/sessions/${this.id}/output?cursor=${this.cursor}&wait=8&scrollback=3000`);
        if (this.closed) return;
        if (r.reset) applySnapshot(r);
        else {
          if (r.cols && r.rows) follow(r.cols, r.rows);
          if (r.data) term.write(r.data);
        }
        this.cursor = r.cursor;
        if (!r.alive && !r.data) await sleep(3000);
      } catch {
        await sleep(1500);
      }
    }
  }

  async flush() {
    if (this.sending) return;
    this.sending = true;
    while (this.pending && !this.closed) {
      const data = this.pending;
      this.pending = '';
      try {
        await api(`/api/sessions/${this.id}/input`, { data });
      } catch (e) {
        console.warn('termhost input:', e.message);
      }
    }
    this.sending = false;
  }

  input(data) {
    this.pending += data;
    void this.flush();
  }

  keys(keys) {
    void api(`/api/sessions/${this.id}/input`, { keys }).catch(() => {});
  }

  resize(cols, rows) {
    void api(`/api/sessions/${this.id}/resize`, { cols, rows }).catch(() => {});
  }

  close() {
    this.closed = true;
  }
}

function select(id) {
  if (id === current && conn) return;
  conn?.close();
  conn = null;
  current = id;
  history.replaceState(null, '', id ? `#${id}` : location.pathname + location.search);
  clearMedia();
  term.reset();
  $('empty').hidden = !!id;
  $('term').style.visibility = id ? 'visible' : 'hidden';
  if (id) {
    conn = POLL ? new PollConn(id) : new WsConn(id);
    term.focus();
  }
  renderList();
  renderBar();
  void loadAgents();
}

// ---------------------------------------------------------------- list and bar
function renderList() {
  const ul = $('list');
  ul.replaceChildren(...sessions.slice().reverse().map((s) => {
    const li = document.createElement('li');
    li.className = s.id === current ? 'sel' : '';
    li.title = `${s.folder}\n${s.termTitle || ''}`;
    const dot = document.createElement('span');
    dot.className = `dot ${s.state}`;
    const t = document.createElement('span');
    t.className = 't';
    t.textContent = s.title;
    const sub = document.createElement('span');
    sub.className = 's';
    sub.textContent = `${STATE_RU[s.state] || s.state}${s.waitingFor ? ` · ${s.waitingFor}` : ''} · ${s.folder}`;
    li.append(dot, t, sub);
    li.onclick = () => select(s.id);
    return li;
  }));
  if (!sessions.length) {
    const li = document.createElement('li');
    li.className = 's';
    li.textContent = 'Сессий пока нет.';
    ul.append(li);
  }
}

function renderBar() {
  const s = sel();
  $('bar').hidden = !s;
  if (!s) return;
  $('dot').className = `dot ${s.state}`;
  $('title').textContent = s.title;
  $('state').textContent = (STATE_RU[s.state] || s.state) + (s.waitingFor ? ` (${s.waitingFor})` : '') +
    (s.state === 'dead' && s.exitCode !== null ? `, код ${s.exitCode}` : '') + (s.lost ? ', вместе с прежним хостом' : '');
  $('meta').textContent = [s.pid && `pid ${s.pid}`, s.claudeSessionId && `claude ${s.claudeSessionId.slice(0, 8)}`, `${s.cols}×${s.rows}`]
    .filter(Boolean).join(' · ');
  const dead = s.state === 'dead';
  $('kill').hidden = dead;
  $('remove').hidden = !dead;
  $('resume').hidden = !dead;
  $('resume').textContent = s.claudeSessionId ? '▶ Продолжить (--resume)' : '▶ Заново (--continue)';
  for (const b of document.querySelectorAll('#actions [data-key]')) b.disabled = dead;
}

async function listLoop() {
  for (;;) {
    try {
      const r = await api(`/api/sessions?rev=${rev}&wait=25`);
      rev = r.rev;
      sessions = r.sessions;
      if (current && !sessions.some((s) => s.id === current)) select(null);
      renderList();
      renderBar();
    } catch {
      $('hostinfo').textContent = 'хост не отвечает…';
      await sleep(2000);
      void health();
    }
  }
}

async function health() {
  try {
    const h = await api('/health');
    $('hostinfo').textContent = `хост ${h.version} · pid ${h.pid}${POLL ? ' · long-poll' : ' · WebSocket'}${h.claude ? '' : ' · claude.exe не найден!'}`;
  } catch {
    $('hostinfo').textContent = 'хост не отвечает…';
  }
}

async function loadAgents() {
  const s = sel();
  if (!s) {
    $('agents').hidden = true;
    return;
  }
  try {
    const r = await api(`/api/sessions/${s.id}/subagents`);
    const list = r.subagents || [];
    $('agents').hidden = list.length === 0;
    $('agents-count').textContent = `${list.filter((a) => a.status === 'running').length} работают / ${list.length}`;
    $('agents-list').replaceChildren(...list.slice().reverse().map((a) => {
      const li = document.createElement('li');
      const dot = document.createElement('span');
      dot.className = `dot ${a.status === 'running' ? 'busy' : a.status === 'done' ? 'idle' : 'dead'}`;
      const k = document.createElement('span');
      k.className = 'k';
      k.textContent = a.name || a.type;
      const d = document.createElement('span');
      d.textContent = `${a.description} · ${AGENT_RU[a.status] || a.status}`;
      li.append(dot, k, d);
      return li;
    }));
  } catch {
    $('agents').hidden = true;
  }
}
setInterval(() => void loadAgents(), 4000);

// ---------------------------------------------------------------- actions
for (const b of document.querySelectorAll('#actions [data-key]')) {
  b.onclick = () => {
    conn?.keys([b.dataset.key]);
    term.focus();
  };
}
$('kill').onclick = async () => {
  const s = sel();
  if (s && confirm(`Завершить claude в «${s.title}»?`)) await api(`/api/sessions/${s.id}/kill`, {}).catch((e) => alert(e.message));
};
$('remove').onclick = async () => {
  const s = sel();
  if (s) await api(`/api/sessions/${s.id}/remove`, {}).catch((e) => alert(e.message));
};
$('rename').onclick = async () => {
  const s = sel();
  const title = s && prompt('Название сессии', s.title);
  if (title !== null && s) await api(`/api/sessions/${s.id}/rename`, { title }).catch((e) => alert(e.message));
};
$('resume').onclick = async () => {
  const s = sel();
  if (!s) return;
  const dims = fit.proposeDimensions() || { cols: 120, rows: 32 };
  try {
    const r = await api('/api/sessions', { folder: s.folder, mode: s.claudeSessionId ? 'resume' : 'continue', resume: s.claudeSessionId,
      title: s.title, cols: dims.cols, rows: dims.rows });
    select(r.session.id);
  } catch (e) {
    alert(e.message);
  }
};

// ---------------------------------------------------------------- new session
const dlg = $('dlg');
const modeOf = () => document.querySelector('input[name="mode"]:checked').value;
let folderTimer = null;

async function loadResumable() {
  const box = $('resume-id');
  box.disabled = modeOf() !== 'resume';
  const folder = $('folder').value.trim();
  if (box.disabled) return;
  if (!folder) {
    box.replaceChildren(new Option('— выбери папку —', ''));
    return;
  }
  try {
    const r = await api(`/api/resumable?folder=${encodeURIComponent(folder)}`);
    const opts = r.sessions.map((x) => new Option(`${new Date(x.modified).toLocaleString('ru')} — ${x.title || x.id}`, x.id));
    box.replaceChildren(...(opts.length ? opts : [new Option('в этой папке бесед нет', '')]));
  } catch (e) {
    box.replaceChildren(new Option(e.message, ''));
  }
}

$('new').onclick = async () => {
  $('form-error').textContent = '';
  dlg.showModal();
  try {
    const r = await api('/api/folders');
    $('folders').replaceChildren(...r.folders.map((f) => new Option(f.label, f.path)));
    $('folder-chips').replaceChildren(...r.folders.slice(0, 12).map((f) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = f.source;
      b.textContent = f.label;
      b.title = `${f.path} (${f.source === 'project' ? 'проект Elitra' : f.source === 'launcher' ? '▸ Claude' : 'недавняя'})`;
      b.onclick = () => {
        $('folder').value = f.path;
        void loadResumable();
      };
      return b;
    }));
  } catch {
    // the list is a convenience: a typed path works without it
  }
};
$('cancel').onclick = () => dlg.close();
$('folder').addEventListener('input', () => {
  clearTimeout(folderTimer);
  folderTimer = setTimeout(loadResumable, 300);
});
for (const r of document.querySelectorAll('input[name="mode"]')) r.addEventListener('change', loadResumable);
$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const mode = modeOf();
  const dims = fit.proposeDimensions() || { cols: 120, rows: 32 };
  try {
    const r = await api('/api/sessions', {
      folder: $('folder').value.trim(), mode, resume: mode === 'resume' ? $('resume-id').value : null, title: $('name').value.trim(),
      channel: $('channel').checked, cols: Math.max(20, dims.cols || 120), rows: Math.max(5, dims.rows || 32),
    });
    dlg.close();
    select(r.session.id);
  } catch (err) {
    $('form-error').textContent = err.message;
  }
});

// ---------------------------------------------------------------- start
void health();
api('/api/sessions').then((r) => {
  sessions = r.sessions;
  rev = r.rev;
  const want = location.hash.slice(1);
  select(sessions.some((s) => s.id === want) ? want : null);
  void listLoop();
}, () => void listLoop());
// a link to another session of this page (#id) changes only the hash, not the page
window.addEventListener('hashchange', () => {
  const id = location.hash.slice(1);
  if (id !== current && sessions.some((s) => s.id === id)) select(id);
});
