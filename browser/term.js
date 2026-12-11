// The terminal of a termhost session in the Elitra console: the transport, no rendering (ui/Term.jsx draws it with xterm.js).
// Two ways to the host (127.0.0.1:8791), the first that works:
//  - socket (fast: output is pushed the moment the pty writes it, a key goes out at once): the host's WebSocket /ws through the
//    BrowserUI Elitra extension (1.3.0+), since a page may not open a WebSocket to 127.0.0.1 itself: page --window.postMessage-->
//    extension/content.js --port--> extension/background.js --WebSocket--> host (extSocket below). Its messages are the host's
//    own (termhost/lib/server.mjs attach): snapshot | out | resize | state | exit | error; we send in | keys | resize | snapshot.
//    No extension (or an old one), no answer in OPEN_MS, or the socket closes before its snapshot: the poll way, and the socket is
//    not tried again for SOCKET_RETRY_MS in this page;
//  - poll: everything through panel.fetch (GET / POST, 10 s timeout), as the host's own page does with ?transport=poll
//    (termhost/public/app.mjs PollConn):
//    - output: one long poll at a time, GET /api/sessions/<id>/output?cursor=&wait=8; no cursor (attach) or one the host no longer
//      keeps gives a snapshot (reset: the screen rebuilt in a fresh xterm), else the bytes after the cursor;
//    - input: what is typed while a POST is on its way goes out with the next one (one POST at a time, in order); mouse motion
//      reports (SGR 1006, button code with bit 32) replace the motion report still waiting, so a moving mouse is one report per POST;
//    - resize: the newest size only.
// A hidden browser tab closes its connection (Chrome allows 6 connections per host; the console of a hidden tab must not hold
// one) and attaches again with a snapshot when shown: old output is never replayed (it holds terminal queries xterm would answer).

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// one SGR mouse report: ESC [ < code ; x ; y M|m
const SGR_MOUSE = /^\x1b\[<(\d+);\d+;\d+[Mm]$/;
const isMotion = (s) => { const m = SGR_MOUSE.exec(s); return !!m && (Number(m[1]) & 32) !== 0; };

/** Appends input to the pending text; a motion report replaces a motion report it follows. */
export function queueInput(pending, data) {
  if (isMotion(data)) {
    const i = pending.lastIndexOf('\x1b[<');
    if (i >= 0 && isMotion(pending.slice(i))) return pending.slice(0, i) + data;
  }
  return pending + data;
}

/**
 * api: {get(path), post(path, body)} of the host (JSON; throws on failure). Callbacks: onReset({data, cols, rows, state,
 * alive}), onData(data), onSize(cols, rows), onState(state, alive), onError(text | ''), onGone() (the session is no more).
 */
function createPollConn(api, id, cb) {
  let closed = false, cursor = -1, pending = '', sending = false, size = null, sizing = false, fails = 0;
  const base = '/api/sessions/' + id;
  async function loop() {
    while (!closed) {
      try {
        const r = await api.get(base + '/output?cursor=' + cursor + '&wait=8&scrollback=3000');
        if (closed) return;
        fails = 0;
        cb.onError && cb.onError('');
        if (r.reset) cb.onReset(r);
        else {
          if (r.cols && r.rows && cb.onSize) cb.onSize(r.cols, r.rows);
          if (r.data) cb.onData(r.data);
        }
        cursor = r.cursor;
        if (cb.onState) cb.onState(r.state, r.alive);
        if (!r.alive && !r.data) await sleep(3000);  // an ended session: nothing more will come, look again now and then
      } catch (e) {
        if (closed) return;
        const msg = String((e && e.message) || e);
        if (/404|not found|no such session/i.test(msg)) { closed = true; if (cb.onGone) cb.onGone(); return; }
        fails++;
        if (cb.onError && fails > 1) cb.onError(msg);
        await sleep(Math.min(5000, 700 * fails));
      }
    }
  }
  async function flush() {
    if (sending) return;
    sending = true;
    while (pending && !closed) {
      const data = pending;
      pending = '';
      try { await api.post(base + '/input', { data }); } catch (e) { if (cb.onError) cb.onError('ввод не дошёл: ' + String((e && e.message) || e)); }
    }
    sending = false;
  }
  async function flushSize() {
    if (sizing) return;
    sizing = true;
    while (size && !closed) {
      const s = size;
      size = null;
      try { await api.post(base + '/resize', s); } catch (_) { /* the next resize or attach sets it again */ }
    }
    sizing = false;
  }
  void loop();
  return {
    input(data) { if (closed || !data) return; pending = queueInput(pending, data); void flush(); },
    keys(list) { if (!closed) api.post(base + '/input', { keys: list }).catch((e) => cb.onError && cb.onError(String((e && e.message) || e))); },
    resize(cols, rows) { if (closed) return; size = { cols, rows }; void flushSize(); },
    close() { closed = true; },
    get closed() { return closed; },
  };
}

// ------------------------------------------------------------------ the socket way
const OPEN_MS = 2500;  // the extension answers an open (opened or refused) well within this
const SOCKET_RETRY_MS = 60000;

/**
 * The socket way through the BrowserUI Elitra extension in window `win`: returns open(session id, scrollback, handlers) ->
 * {send(obj), close()}; handlers: onOpen(), onMessage(obj), onClose(reason). port(): the host's port (8791).
 */
export function extSocket(win, port) {
  const conns = new Map();  // cid -> handlers
  let seq = 0;
  const post = (m) => win.postMessage(Object.assign({ __elitra: 'term' }, m), win.location.origin && win.location.origin !== 'null' ? win.location.origin : '*');
  win.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== win || !d || d.__elitra !== 'term-ev') return;
    const h = conns.get(d.cid);
    if (!h) return;
    if (d.ev === 'open') h.onOpen();
    else if (d.ev === 'msg') { let m = null; try { m = JSON.parse(d.raw); } catch (_) { /* not JSON */ } if (m) h.onMessage(m); }
    else if (d.ev === 'close') { conns.delete(d.cid); h.onClose(d.reason || 'закрыто'); }
  });
  return (session, scrollback, h) => {
    const cid = 't' + Date.now().toString(36) + '-' + (++seq);
    conns.set(cid, h);
    post({ op: 'open', cid, port: port(), session, scrollback });
    return {
      send: (m) => { if (conns.has(cid)) post({ op: 'send', cid, raw: JSON.stringify(m) }); },
      close: () => { if (conns.delete(cid)) post({ op: 'close', cid }); },
    };
  };
}

let socketDownUntil = 0;  // the socket failed to open in this page: the poll way until then
/** Forgets an earlier socket failure (tests). */
export function resetSocketWay() { socketDownUntil = 0; }

/**
 * One session's terminal connection: the socket way when `sock` (extSocket) is given and works, else the poll way. api: {get(path),
 * post(path, body)} of the host (JSON; throws on failure). Callbacks: onReset({data, cols, rows, state, alive}), onData(data),
 * onSize(cols, rows), onState(state, alive), onError(text | ''), onGone() (the session is no more).
 */
export function createTermConn(api, id, cb, sock) {
  let closed = false, conn = null, s = null, opened = false, synced = false, timer = null, way = '';
  let early = '', earlyKeys = [];  // typed before the socket's snapshot: sent after it (or by the poll way)
  const stateOf = (info) => (info && info.state) || 'starting';
  const usePoll = () => {
    if (closed || conn) return;
    clearTimeout(timer);
    if (s) { s.close(); s = null; }
    way = 'poll';
    conn = createPollConn(api, id, cb);
    if (early) conn.input(early);
    if (earlyKeys.length) conn.keys(earlyKeys);
    early = ''; earlyKeys = [];
  };
  const fail = () => {  // never opened or no snapshot yet: this page polls for a while
    socketDownUntil = Date.now() + SOCKET_RETRY_MS;
    usePoll();
  };
  const openSocket = () => {
    opened = false; synced = false; way = 'socket';
    s = sock(id, 3000, {
      onOpen: () => { opened = true; },
      onMessage: (m) => {
        if (closed) return;
        if (m.t === 'snapshot') {
          synced = true;
          clearTimeout(timer);
          cb.onError && cb.onError('');
          const state = stateOf(m.session);
          cb.onReset({ data: m.data, cols: m.cols, rows: m.rows, cursor: m.cursor, state, alive: state !== 'dead' });
          if (cb.onState) cb.onState(state, state !== 'dead');
          if (early) s.send({ t: 'in', data: early });
          if (earlyKeys.length) s.send({ t: 'keys', keys: earlyKeys });
          early = ''; earlyKeys = [];
        } else if (m.t === 'out') { if (m.data) cb.onData(m.data); }
        else if (m.t === 'resize') { if (cb.onSize) cb.onSize(m.cols, m.rows); }
        else if (m.t === 'state' || m.t === 'exit') { const st = stateOf(m.session); if (cb.onState) cb.onState(st, st !== 'dead'); }
        else if (m.t === 'error' && m.error !== 'unknown message') { if (cb.onError) cb.onError(String(m.error)); }
      },
      onClose: () => {
        if (closed) return;
        s = null;
        if (!synced) return fail();  // refused (no such session, an old host or extension): the poll way says which
        openSocket();  // it worked and broke (the host or the extension restarted): once more, from a fresh snapshot
        timer = setTimeout(() => { if (!synced) fail(); }, OPEN_MS);
      },
    });
  };
  if (sock && Date.now() >= socketDownUntil) {
    openSocket();
    timer = setTimeout(() => { if (!synced && !closed) fail(); }, OPEN_MS);
  } else usePoll();
  return {
    input(data) {
      if (closed || !data) return;
      if (conn) conn.input(data); else if (s && synced) s.send({ t: 'in', data }); else early += data;
    },
    keys(list) {
      if (closed) return;
      if (conn) conn.keys(list); else if (s && synced) s.send({ t: 'keys', keys: list }); else earlyKeys = earlyKeys.concat(list);
    },
    resize(cols, rows) {
      if (closed) return;
      if (conn) conn.resize(cols, rows); else if (s && synced) s.send({ t: 'resize', cols, rows });
    },
    close() { closed = true; clearTimeout(timer); if (conn) conn.close(); if (s) s.close(); s = null; },
    get closed() { return closed || !!(conn && conn.closed); },
    get way() { return way; },
  };
}
