// The terminal of a termhost session in the Elitra console: the transport, no rendering (ui/Term.jsx draws it with xterm.js).
// Pages may not open a WebSocket to 127.0.0.1, so everything goes through panel.fetch (GET / POST, 10 s timeout), as the host's
// own page does with ?transport=poll (termhost/public/app.mjs PollConn):
//  - output: one long poll at a time, GET /api/sessions/<id>/output?cursor=&wait=8; no cursor (attach) or one the host no longer
//    keeps gives a snapshot (reset: the screen rebuilt in a fresh xterm), else the bytes after the cursor;
//  - input: what is typed while a POST is on its way goes out with the next one (one POST at a time, in order); mouse motion
//    reports (SGR 1006, button code with bit 32) replace the motion report still waiting, so a moving mouse is one report per POST;
//  - resize: the newest size only.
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
export function createTermConn(api, id, cb) {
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
