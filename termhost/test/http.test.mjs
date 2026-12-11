// The HTTP API and the WebSocket of a host started in this process on a free port (never 8790 / 8766 / 8791), running the fake claude.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, test } from 'node:test';
import WebSocket from 'ws';
import { makeHost } from '../host.mjs';
import { projectSlug } from '../lib/transcripts.mjs';
import { FAKE, sleep, tempDir, until } from './helpers.mjs';

const root = tempDir('termhost-root-'); // an Elitra folder: projects.json + data/launchers.json
const home = tempDir('termhost-home-'); // ~/.claude
const work = tempDir('termhost-work-');
const proj = tempDir('termhost-proj-');
let host;
let port;

before(async () => {
  fs.writeFileSync(path.join(root, 'projects.json'), JSON.stringify([{ id: 'elitra', name: 'Elitra', path: proj }]));
  fs.mkdirSync(path.join(root, 'data'));
  fs.writeFileSync(path.join(root, 'data', 'launchers.json'), JSON.stringify([{ id: 'a1', folder: work, label: 'работа' }]));
  const tdir = path.join(home, 'projects', projectSlug(work));
  fs.mkdirSync(tdir, { recursive: true });
  fs.writeFileSync(path.join(tdir, '12345678-aaaa-bbbb-cccc-1234567890ab.jsonl'),
    JSON.stringify({ type: 'user', message: { role: 'user', content: 'прошлая беседа' } }) + '\n');
  host = makeHost({
    ELITRA_TERMHOST_PORT: '0', ELITRA_TERMHOST_COMMAND: JSON.stringify([process.execPath, FAKE]), ELITRA_TERMHOST_STATE: '',
    ELITRA_TERMHOST_CLAUDE_HOME: home, ELITRA_ROOT: root, ELITRA_PORT: '9', // nothing listens on 9: the project list comes from projects.json
  });
  port = await host.start();
});

after(() => {
  host.manager.stopTicking();
  host.manager.killAll();
  host.server.close();
  host.server.wss.close();
});

function request(method, p, { body, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers: { ...(data ? { 'Content-Type': 'application/json' } : {}), ...headers } }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (d) => {
        text += d;
      });
      res.on('end', () => {
        let json = null;
        try {
          json = JSON.parse(text);
        } catch {
          // not JSON
        }
        resolve({ status: res.statusCode, json, text, headers: res.headers });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}
const PAGE = { 'X-Claude-Page-Script': 'test' };
const get = (p) => request('GET', p);
const post = (p, body = {}) => request('POST', p, { body, headers: PAGE });

async function newSession(extra = {}) {
  const r = await post('/api/sessions', { folder: work, cols: 80, rows: 24, ...extra });
  assert.equal(r.status, 200, r.text);
  const id = r.json.session.id;
  await until(async () => (await get(`/api/sessions/${id}/snapshot`)).json.data.includes('FAKE READY'), 'the fake to start');
  return r.json.session;
}

test('GET /health names the app (the autostart tells it from another program on the port)', async () => {
  const r = await get('/health');
  assert.equal(r.status, 200);
  assert.equal(r.json.app, 'elitra-termhost');
  assert.equal(r.json.pid, process.pid);
  assert.equal(r.headers['access-control-allow-origin'], undefined, 'no CORS');
});

test('only Host 127.0.0.1:<port> / localhost:<port> is answered (no DNS rebinding)', async () => {
  for (const host of ['evil.example', `evil.example:${port}`, '127.0.0.1:1']) {
    const r = await request('GET', '/health', { headers: { Host: host } });
    assert.equal(r.status, 403, host);
  }
  assert.equal((await request('GET', '/health', { headers: { Host: `localhost:${port}` } })).status, 200);
});

test('a POST without X-Claude-Page-Script is refused (a web page cannot send it cross-site)', async () => {
  const r = await request('POST', '/api/sessions', { body: { folder: work } });
  assert.equal(r.status, 403);
  assert.equal(host.manager.sessions.size, 0, 'nothing started');
  assert.equal((await request('POST', '/api/shutdown', { body: {} })).status, 403);
  assert.equal((await request('PUT', '/api/sessions', { body: {} })).status, 405);
});

test('the page and its xterm files are served', async () => {
  const page = await get('/');
  assert.equal(page.status, 200);
  assert.match(page.text, /Терминалы Claude/);
  for (const p of ['/app.mjs', '/app.css', '/vendor/xterm.mjs', '/vendor/xterm.css', '/vendor/addon-fit.mjs']) {
    assert.equal((await get(p)).status, 200, p);
  }
  assert.equal((await get('/../host.mjs')).status, 404);
  assert.equal((await get('/vendor/../../host.mjs')).status, 404);
});

test('create, list, output by cursor (long poll), input, keys, resize, snapshot, kill, remove', async () => {
  const s = await newSession({ mode: 'continue', title: 'тест' });
  assert.equal(s.title, 'тест');
  assert.equal(s.mode, 'continue');
  const list = await get('/api/sessions');
  assert.ok(list.json.sessions.some((x) => x.id === s.id));
  // first read without a cursor: the screen (reset) and the cursor to go on from
  const first = await get(`/api/sessions/${s.id}/output`);
  assert.equal(first.json.reset, true);
  assert.match(first.json.data, /FAKE READY/);
  assert.match(first.json.data, /--continue/);
  // a long poll that the input wakes
  const t0 = Date.now();
  const polled = get(`/api/sessions/${s.id}/output?cursor=${first.json.cursor}&wait=10`);
  await sleep(150);
  assert.equal((await post(`/api/sessions/${s.id}/input`, { data: 'hello' })).json.ok, true);
  const next = await polled;
  assert.ok(Date.now() - t0 < 5000, 'woke before the wait ended');
  assert.equal(next.json.reset, undefined);
  assert.match(next.json.data, /IN:"hello"/);
  assert.ok(next.json.cursor > first.json.cursor);
  // named keys; a cursor in the past still reads (kept output)
  await post(`/api/sessions/${s.id}/input`, { keys: ['esc', 'enter'] });
  await until(async () => (await get(`/api/sessions/${s.id}/output?cursor=${next.json.cursor}`)).json.data.includes('IN:"\\u001b\\r"'), 'keys echo');
  assert.equal((await post(`/api/sessions/${s.id}/input`, { keys: ['nope'] })).status, 400);
  assert.equal((await post(`/api/sessions/${s.id}/input`, { data: 5 })).status, 400);
  // resize
  const rs = await post(`/api/sessions/${s.id}/resize`, { cols: 100, rows: 30 });
  assert.deepEqual([rs.json.cols, rs.json.rows], [100, 30]);
  assert.equal((await post(`/api/sessions/${s.id}/resize`, { cols: 'x', rows: 30 })).status, 400);
  await until(async () => (await get(`/api/sessions/${s.id}/snapshot`)).json.data.includes('SIZE 100x30'), 'resize seen');
  const snap = await get(`/api/sessions/${s.id}/snapshot`);
  assert.equal(snap.json.cols, 100);
  assert.equal(snap.json.state, 'starting', 'no registry entry for the fake (no --register)');
  // details, subagents (none), rename
  const one = await get(`/api/sessions/${s.id}`);
  assert.deepEqual(one.json.subagents, []);
  assert.equal((await post(`/api/sessions/${s.id}/rename`, { title: 'новое имя' })).json.session.title, 'новое имя');
  // remove refuses a running session; kill; then remove
  assert.equal((await post(`/api/sessions/${s.id}/remove`)).status, 409);
  assert.equal((await post(`/api/sessions/${s.id}/kill`)).json.ok, true);
  await until(async () => (await get(`/api/sessions/${s.id}`)).json.session.state === 'dead', 'dead');
  const dead = await get(`/api/sessions/${s.id}/output?cursor=0&wait=10`);
  assert.equal(dead.json.alive, false, 'an ended session answers at once');
  assert.equal((await post(`/api/sessions/${s.id}/input`, { data: 'x' })).status, 409);
  assert.equal((await post(`/api/sessions/${s.id}/remove`)).json.ok, true);
  assert.equal((await get(`/api/sessions/${s.id}`)).status, 404);
});

test('the session list long-polls on its rev', async () => {
  const { json } = await get('/api/sessions');
  const t0 = Date.now();
  const waiting = get(`/api/sessions?rev=${json.rev}&wait=10`);
  await sleep(100);
  const s = await post('/api/sessions', { folder: work, cols: 80, rows: 24 });
  const r = await waiting;
  assert.ok(r.json.rev > json.rev);
  assert.ok(Date.now() - t0 < 5000);
  assert.ok(r.json.sessions.some((x) => x.id === s.json.session.id));
  const stale = await get(`/api/sessions?rev=${json.rev}&wait=10`);
  assert.ok(stale.json.rev > json.rev, 'an old rev answers at once');
  await post(`/api/sessions/${s.json.session.id}/kill`);
});

test('bad requests: 400 for a bad folder / mode / json, 404 for an unknown session or path', async () => {
  assert.equal((await post('/api/sessions', { folder: 'not\\absolute' })).status, 400);
  assert.equal((await post('/api/sessions', { folder: work, mode: 'resume', resume: '--x' })).status, 400);
  assert.equal((await request('POST', '/api/sessions', { body: '{oops', headers: PAGE })).status, 400);
  assert.equal((await request('POST', '/api/sessions', { body: '[1]', headers: PAGE })).status, 400);
  assert.equal((await get('/api/sessions/deadbeef')).status, 404);
  assert.equal((await post('/api/sessions/deadbeef/kill')).status, 404);
  assert.equal((await get('/api/nothing')).status, 404);
  const err = await post('/api/sessions', { folder: path.join(work, 'missing') });
  assert.match(err.json.error, /folder/);
});

test('folders: Elitra projects, bound folders and the host\'s own; resumable conversations of a folder', async () => {
  const f = await get('/api/folders');
  const by = Object.fromEntries(f.json.folders.map((x) => [x.source, x]));
  assert.equal(by.project.path, path.resolve(proj));
  assert.equal(by.project.label, 'Elitra');
  assert.equal(by.launcher.path, path.resolve(work));
  assert.equal(by.launcher.label, 'работа');
  assert.equal(f.json.folders.filter((x) => x.path === path.resolve(work)).length, 1, 'no duplicates');
  const r = await get(`/api/resumable?folder=${encodeURIComponent(work)}`);
  assert.deepEqual(r.json.sessions.map((x) => [x.id, x.title]), [['12345678-aaaa-bbbb-cccc-1234567890ab', 'прошлая беседа']]);
  assert.equal((await get('/api/resumable?folder=relative')).status, 400);
  assert.ok(Array.isArray((await get('/api/registry')).json.entries));
});

function wsOpen(id, headers = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?session=${id}`, { headers });
    const msgs = [];
    ws.on('message', (d) => msgs.push(JSON.parse(String(d))));
    ws.once('open', () => resolve({ ws, msgs }));
    ws.once('unexpected-response', (_req, res) => reject(Object.assign(new Error(`HTTP ${res.statusCode}`), { status: res.statusCode })));
    ws.once('error', reject);
  });
}

test('WebSocket: a page of another site cannot open it; this page and a program can', async () => {
  const s = await newSession();
  await assert.rejects(wsOpen(s.id, { Origin: 'https://evil.example' }), (e) => e.status === 403);
  await assert.rejects(wsOpen(s.id, { Origin: `http://127.0.0.1:${port + 1}` }), (e) => e.status === 403);
  await assert.rejects(wsOpen('deadbeef'), (e) => e.status === 404);
  const page = await wsOpen(s.id, { Origin: `http://127.0.0.1:${port}` });
  page.ws.close();
  const prog = await wsOpen(s.id);
  prog.ws.close();
  // the BrowserUI Elitra extension's service worker (the console's fast terminal): a page cannot send this Origin
  const ext = await wsOpen(s.id, { Origin: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop' });
  ext.ws.close();
  await assert.rejects(wsOpen(s.id, { Origin: 'chrome-extension://' }), (e) => e.status === 403);
  await post(`/api/sessions/${s.id}/kill`);
});

test('WebSocket: snapshot first, then live output; input and resize go to the pty; exit is reported', async () => {
  const s = await newSession();
  const { ws, msgs } = await wsOpen(s.id, { Origin: `http://localhost:${port}` });
  await until(() => msgs.find((m) => m.t === 'snapshot'), 'snapshot');
  const snap = msgs.find((m) => m.t === 'snapshot');
  assert.match(snap.data, /FAKE READY/);
  assert.equal(snap.session.id, s.id);
  ws.send(JSON.stringify({ t: 'in', data: 'abc' }));
  await until(() => msgs.some((m) => m.t === 'out' && m.data.includes('IN:"abc"')), 'echo over ws');
  ws.send(JSON.stringify({ t: 'keys', keys: ['tab'] }));
  await until(() => msgs.some((m) => m.t === 'out' && m.data.includes('IN:"\\t"')), 'key over ws');
  ws.send(JSON.stringify({ t: 'resize', cols: 110, rows: 33 }));
  await until(() => msgs.some((m) => m.t === 'resize' && m.cols === 110 && m.rows === 33), 'resize event');
  ws.send(JSON.stringify({ t: 'ping' }));  // the extension's keepalive: no answer
  ws.send('not json');
  ws.send(JSON.stringify({ t: 'resize', cols: 1, rows: 1 }));
  await until(() => msgs.filter((m) => m.t === 'error').length >= 2, 'errors reported');
  assert.ok(!msgs.some((m) => m.t === 'error' && m.error === 'unknown message'), 'ping is not an unknown message');
  // the cursors of the out messages continue the snapshot without a gap
  const outs = msgs.filter((m) => m.t === 'out');
  assert.ok(outs[0].cursor > snap.cursor);
  ws.send(JSON.stringify({ t: 'in', data: 'q' }));
  await until(() => msgs.some((m) => m.t === 'exit' && m.code === 7), 'exit');
  ws.close();
});
