// The host's HTTP API and WebSocket on 127.0.0.1, and the standalone page. Protection mirrors server.py: only Host 127.0.0.1:<port> /
// localhost:<port> is answered (no DNS rebinding); every POST needs the header X-Claude-Page-Script, which a web page cannot send to
// 127.0.0.1 without a CORS preflight that is never answered (the Browser Elitra userscript's panel.fetch sends it, so the console can);
// no CORS headers, so no other site can read an answer. A WebSocket cannot carry that header, so /ws takes only a request without an
// Origin (a program), with this page's own Origin, or with a chrome-extension:// one (the BrowserUI Elitra extension's service
// worker carries the Elitra console's terminal, browser/term.js): a page of another site cannot open it (cross-site WebSocket
// hijacking), since a page cannot send another Origin.
// Every mutation is a POST (panel.fetch has only GET and POST).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { folderChoices } from './folders.mjs';
import { HttpError } from './session.mjs';
import { resumableSessions, projectsRoot } from './transcripts.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(HERE, '..', 'public');
const MODULES = path.join(HERE, '..', 'node_modules');
const MAX_BODY = 1024 * 1024;
const EXT_ORIGIN = /^chrome-extension:\/\/[a-p]{32}$/; // a Chrome extension id: 32 letters a-p
const WS_LAG = 4 * 1024 * 1024; // a WebSocket client this far behind gets no more chunks, then a fresh snapshot once it drained

const STATIC = {
  '/': [path.join(PUBLIC, 'index.html'), 'text/html; charset=utf-8'],
  '/app.mjs': [path.join(PUBLIC, 'app.mjs'), 'text/javascript; charset=utf-8'],
  '/app.css': [path.join(PUBLIC, 'app.css'), 'text/css; charset=utf-8'],
  '/vendor/xterm.mjs': [path.join(MODULES, '@xterm', 'xterm', 'lib', 'xterm.mjs'), 'text/javascript; charset=utf-8'],
  '/vendor/xterm.css': [path.join(MODULES, '@xterm', 'xterm', 'css', 'xterm.css'), 'text/css; charset=utf-8'],
  '/vendor/addon-fit.mjs': [path.join(MODULES, '@xterm', 'addon-fit', 'lib', 'addon-fit.mjs'), 'text/javascript; charset=utf-8'],
};

// /api/media: local pictures and videos by absolute path (the page shows what Claude reads under its tool line). Read-only, these extensions only.
const MEDIA = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif',
  ico: 'image/x-icon', tif: 'image/tiff', tiff: 'image/tiff', svg: 'image/svg+xml',
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska', ogv: 'video/ogg',
};

const num = (v, dflt, lo, hi) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.floor(n))) : dflt;
};

/**
 * @param {object} o manager (SessionManager), port, root (the Elitra folder), elitraPort, claudeHome, version, onShutdown
 * @returns {http.Server} not listening yet
 */
export function createServer(o) {
  const { manager } = o;
  const hosts = () => new Set([`127.0.0.1:${o.port()}`, `localhost:${o.port()}`]);
  const origins = () => new Set([`http://127.0.0.1:${o.port()}`, `http://localhost:${o.port()}`]);

  const send = (res, code, body, type = 'application/json; charset=utf-8') => {
    const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
    res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(data);
  };

  const readBody = (req) => new Promise((resolve, reject) => {
    let n = 0;
    const parts = [];
    req.on('data', (d) => {
      n += d.length;
      if (n > MAX_BODY) {
        reject(new HttpError(413, 'слишком большой запрос'));
        req.destroy();
      } else parts.push(d);
    });
    req.on('end', () => {
      const text = Buffer.concat(parts).toString('utf8');
      if (!text) return resolve({});
      try {
        const j = JSON.parse(text);
        if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error();
        resolve(j);
      } catch {
        reject(new HttpError(400, 'bad json'));
      }
    });
    req.on('error', reject);
  });

  /** An AbortSignal that fires when the client goes away (a long poll then ends at once). */
  const gone = (req, res) => {
    const ac = new AbortController();
    res.on('close', () => ac.abort());
    return ac.signal;
  };

  /** A local picture / video, with Range (206) so a video seeks and a big file is not read whole. No listing, no other extensions. */
  function media(req, res, file) {
    const type = MEDIA[path.extname(file).slice(1).toLowerCase()];
    if (!path.isAbsolute(file) || /^[\\/]{2}/.test(file) || !type) throw new HttpError(400, 'path: an absolute local path of a picture or video');
    if (req.headers['sec-fetch-site'] === 'cross-site') throw new HttpError(403, 'forbidden'); // another site's <img>/<video>
    let st;
    try {
      st = fs.statSync(file);
    } catch {
      throw new HttpError(404, 'file not found');
    }
    if (!st.isFile()) throw new HttpError(404, 'file not found');
    const head = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache', 'Last-Modified': st.mtime.toUTCString(),
      'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'" }; // an svg opened in a tab runs no script
    const since = Date.parse(req.headers['if-modified-since'] || '');
    if (since >= Math.floor(st.mtimeMs / 1000) * 1000) return void res.writeHead(304, head).end();
    let start = 0;
    let end = st.size - 1;
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
    if (m && (m[1] || m[2])) {
      if (m[1]) {
        start = Number(m[1]);
        if (m[2]) end = Math.min(end, Number(m[2]));
      } else start = Math.max(0, st.size - Number(m[2])); // bytes=-N: the last N
      if (start > end || start >= st.size) return void res.writeHead(416, { ...head, 'Content-Range': `bytes */${st.size}` }).end();
    }
    const partial = !!m && (start > 0 || end < st.size - 1);
    res.writeHead(partial ? 206 : 200, { ...head, 'Content-Length': st.size ? end - start + 1 : 0, ...(partial ? { 'Content-Range': `bytes ${start}-${end}/${st.size}` } : {}) });
    if (req.method === 'HEAD' || !st.size) return void res.end();
    const rs = fs.createReadStream(file, { start, end });
    rs.on('error', () => res.destroy());
    res.on('close', () => rs.destroy());
    rs.pipe(res);
  }

  async function get(req, res, url) {
    const p = url.pathname;
    const q = url.searchParams;
    if (p === '/health') {
      return send(res, 200, { ok: true, app: 'elitra-termhost', version: o.version, pid: process.pid, port: o.port(),
        sessions: manager.sessions.size, live: manager.list().filter((s) => s.state !== 'dead').length, claude: o.claudeExe() });
    }
    if (STATIC[p]) {
      const [file, type] = STATIC[p];
      try {
        return send(res, 200, fs.readFileSync(file), type);
      } catch {
        return send(res, 404, 'not found', 'text/plain');
      }
    }
    if (p === '/api/sessions') {
      if (q.has('rev')) await manager.waitChange(num(q.get('rev'), 0, 0, Number.MAX_SAFE_INTEGER), num(q.get('wait'), 0, 0, 30) * 1000, gone(req, res));
      return send(res, 200, { rev: manager.rev, sessions: manager.list() });
    }
    if (p === '/api/folders') {
      const recent = [...new Set([...manager.sessions.values()].map((s) => s.folder))];
      return send(res, 200, { folders: await folderChoices({ root: o.root, elitraPort: o.elitraPort, recent }) });
    }
    if (p === '/api/resumable') {
      const folder = q.get('folder') || '';
      if (!path.isAbsolute(folder)) throw new HttpError(400, 'folder: an absolute path');
      return send(res, 200, { folder, sessions: resumableSessions(folder, projectsRoot(o.claudeHome)) });
    }
    if (p === '/api/media') return media(req, res, q.get('path') || '');
    if (p === '/api/registry') return send(res, 200, { entries: manager.registryInfo() });
    const m = /^\/api\/sessions\/([0-9a-f]{8})(?:\/(output|snapshot|subagents))?$/.exec(p);
    if (!m) throw new HttpError(404, 'not found');
    const s = manager.get(m[1]);
    if (!m[2]) return send(res, 200, { session: s.info(), subagents: manager.subagents(s.id) });
    if (m[2] === 'subagents') return send(res, 200, { subagents: manager.subagents(s.id) });
    if (m[2] === 'snapshot') return send(res, 200, { ...(await s.snapshot(num(q.get('scrollback'), 1000, 0, 10000))), state: s.state });
    // output: from `cursor` on; no cursor or one older than the log keeps: the snapshot (reset: true), and the cursor to go on from
    const cursor = q.has('cursor') ? num(q.get('cursor'), -1, -1, Number.MAX_SAFE_INTEGER) : -1;
    if (cursor < 0 || !s.log.has(cursor)) {
      return send(res, 200, { reset: true, ...(await s.snapshot(num(q.get('scrollback'), 1000, 0, 10000))), state: s.state, alive: s.alive });
    }
    await s.waitOutput(cursor, num(q.get('wait'), 0, 0, 30) * 1000, gone(req, res));
    const r = s.log.read(cursor, num(q.get('max'), 512 * 1024, 1024, 4 * 1024 * 1024));
    if (!r) return send(res, 200, { reset: true, ...(await s.snapshot()), state: s.state, alive: s.alive });
    return send(res, 200, { cursor: r.cursor, data: r.data, state: s.state, alive: s.alive, cols: s.cols, rows: s.rows });
  }

  async function post(req, res, url) {
    const body = await readBody(req);
    const p = url.pathname;
    if (p === '/api/sessions') {
      const s = manager.create({ folder: body.folder, mode: body.mode, resume: body.resume, prompt: body.prompt ?? '',
        channel: body.channel, cols: body.cols ?? 120, rows: body.rows ?? 32, title: body.title ?? '' });
      return send(res, 200, { ok: true, session: s.info() });
    }
    if (p === '/api/shutdown') {
      send(res, 200, { ok: true });
      return setImmediate(() => o.onShutdown?.());
    }
    const m = /^\/api\/sessions\/([0-9a-f]{8})\/(input|resize|kill|remove|rename|restart)$/.exec(p);
    if (!m) throw new HttpError(404, 'not found');
    const s = manager.get(m[1]);
    if (m[2] === 'input') {
      if (body.data !== undefined && typeof body.data !== 'string') throw new HttpError(400, 'data: text');
      if (body.keys !== undefined && !(Array.isArray(body.keys) && body.keys.length <= 200)) throw new HttpError(400, 'keys: a list of key names');
      if (body.data) s.write(body.data);
      if (body.keys?.length) s.keys(body.keys);
      return send(res, 200, { ok: true });
    }
    if (m[2] === 'resize') {
      s.resize(body.cols, body.rows);
      return send(res, 200, { ok: true, cols: s.cols, rows: s.rows });
    }
    if (m[2] === 'kill') return send(res, 200, { ok: s.kill() });
    if (m[2] === 'restart') return send(res, 200, { ok: true, session: (await manager.restart(s.id)).info() });
    if (m[2] === 'remove') {
      manager.remove(s.id);
      return send(res, 200, { ok: true });
    }
    manager.rename(s.id, body.title);
    return send(res, 200, { ok: true, session: s.info() });
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (!hosts().has(String(req.headers.host || '').toLowerCase())) throw new HttpError(403, 'forbidden');
      const url = new URL(req.url, 'http://127.0.0.1');
      if (req.method === 'GET' || req.method === 'HEAD') return await get(req, res, url);
      if (req.method === 'POST') {
        if (!req.headers['x-claude-page-script']) throw new HttpError(403, 'forbidden');
        return await post(req, res, url);
      }
      throw new HttpError(405, 'method not allowed');
    } catch (e) {
      const code = e instanceof HttpError ? e.code : 500;
      if (code === 500) console.error('termhost: request failed', req.method, req.url, e);
      if (!res.headersSent) send(res, code, { ok: false, error: e.message || String(e) });
    }
  });

  // --- WebSocket: /ws?session=<id>[&scrollback=N]
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_BODY });
  server.on('upgrade', (req, socket, head) => {
    const refuse = (code, text) => {
      socket.write(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\n\r\n`);
      socket.destroy();
    };
    socket.on('error', () => {});
    const origin = req.headers.origin;
    const okOrigin = origin === undefined || origins().has(origin) || EXT_ORIGIN.test(origin);
    if (!hosts().has(String(req.headers.host || '').toLowerCase()) || !okOrigin) return refuse(403, 'Forbidden');
    const url = new URL(req.url, 'http://127.0.0.1');
    const s = url.pathname === '/ws' ? manager.sessions.get(url.searchParams.get('session') || '') : null;
    if (!s) return refuse(404, 'Not Found');
    wss.handleUpgrade(req, socket, head, (ws) => attach(ws, s, num(url.searchParams.get('scrollback'), 1000, 0, 10000)));
  });

  function attach(ws, s, scrollback) {
    let synced = false; // the snapshot went out: chunks after its cursor follow
    let cursor = 0;
    let lagging = false;
    const json = (obj) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj));
    };
    const resync = async () => {
      synced = false;
      const snap = await s.snapshot(scrollback);
      cursor = snap.cursor;
      json({ t: 'snapshot', ...snap, session: s.info() });
      synced = true;
      // chunks that arrived while the snapshot was being made
      const r = s.log.read(cursor);
      if (r?.data) {
        json({ t: 'out', cursor: r.cursor, data: r.data });
        cursor = r.cursor;
      }
    };
    const onData = (data, end) => {
      if (!synced || lagging) return;
      if (ws.bufferedAmount > WS_LAG) {
        lagging = true;
        return;
      }
      const r = s.log.read(cursor);
      if (!r) return void resync();
      if (r.data) json({ t: 'out', cursor: r.cursor, data: r.data });
      cursor = r.cursor ?? end;
    };
    const onResize = (cols, rows) => json({ t: 'resize', cols, rows });
    const onExit = (code) => json({ t: 'exit', code, session: s.info() });
    const onChange = () => json({ t: 'state', session: s.info() });
    const drain = setInterval(() => {
      if (lagging && ws.bufferedAmount < WS_LAG / 4) {
        lagging = false;
        void resync();
      }
    }, 250);
    const alive = setInterval(() => {
      if (ws.isAlive === false) return ws.terminate();
      ws.isAlive = false;
      ws.ping();
    }, 30_000);
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });
    s.on('data', onData);
    s.on('resize', onResize);
    s.on('exit', onExit);
    manager.on('change', onChange);
    ws.on('close', () => {
      clearInterval(drain);
      clearInterval(alive);
      s.off('data', onData);
      s.off('resize', onResize);
      s.off('exit', onExit);
      manager.off('change', onChange);
    });
    ws.on('error', () => {});
    ws.on('message', (raw) => {
      let m;
      try {
        m = JSON.parse(String(raw));
      } catch {
        return json({ t: 'error', error: 'bad json' });
      }
      try {
        if (m.t === 'in' && typeof m.data === 'string') s.write(m.data);
        else if (m.t === 'keys' && Array.isArray(m.keys)) s.keys(m.keys);
        else if (m.t === 'resize') s.resize(m.cols, m.rows);
        else if (m.t === 'snapshot') void resync();
        else if (m.t === 'ping') return;  // a keepalive (the extension's service worker lives while its socket talks)
        else json({ t: 'error', error: 'unknown message' });
      } catch (e) {
        json({ t: 'error', error: e.message });
      }
    });
    void resync();
  }

  server.wss = wss;
  return server;
}
