// The host as its own process (node host.mjs, as the autostart runs it): its sessions end when it ends, by /api/shutdown or by a hard
// kill (taskkill /F), and a new host lists the sessions that died with the old one as lost.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { FAKE, HERE, pidAlive, tempDir, until } from './helpers.mjs';

const work = tempDir('termhost-work-');
const stateFile = path.join(tempDir('termhost-state-'), 'sessions.json');

function startHost() {
  const child = spawn(process.execPath, [path.join(HERE, '..', 'host.mjs')], {
    env: { ...process.env, ELITRA_TERMHOST_PORT: '0', ELITRA_TERMHOST_COMMAND: JSON.stringify([process.execPath, FAKE]),
      ELITRA_TERMHOST_STATE: stateFile, ELITRA_TERMHOST_CLAUDE_HOME: tempDir('termhost-home-'), ELITRA_ROOT: tempDir('termhost-root-'), ELITRA_PORT: '9' },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  let out = '';
  child.stdout.on('data', (d) => {
    out += d;
  });
  child.stderr.on('data', (d) => {
    out += d;
  });
  const exited = new Promise((r) => child.once('exit', (code) => r(code)));
  return until(() => /on http:\/\/127\.0\.0\.1:(\d+)\//.exec(out), 'the host to listen').then((m) => ({ child, port: Number(m[1]), exited, log: () => out }));
}

function call(port, method, p, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers: { 'X-Claude-Page-Script': 'test', 'Content-Type': 'application/json' } }, (res) => {
      let t = '';
      res.on('data', (d) => {
        t += d;
      });
      res.on('end', () => resolve(JSON.parse(t)));
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function sessionPid(port) {
  const r = await call(port, 'POST', '/api/sessions', { folder: work, cols: 80, rows: 24, channel: false });
  assert.ok(r.ok, JSON.stringify(r));
  await until(async () => (await call(port, 'GET', `/api/sessions/${r.session.id}/snapshot`)).data.includes('FAKE READY'), 'fake ready');
  return { id: r.session.id, pid: r.session.pid };
}

test('POST /api/shutdown ends the host and its sessions', async () => {
  const h = await startHost();
  const { pid } = await sessionPid(h.port);
  assert.ok(pidAlive(pid));
  assert.deepEqual(await call(h.port, 'POST', '/api/shutdown', {}), { ok: true });
  assert.equal(await h.exited, 0);
  await until(() => !pidAlive(pid), 'the session process to end', 10_000);
});

test('a hard kill of the host ends its sessions too; the next host lists them as lost', { skip: process.platform !== 'win32' }, async () => {
  const h = await startHost();
  const a = await sessionPid(h.port);
  const b = await sessionPid(h.port);
  execFileSync('taskkill', ['/F', '/PID', String(h.child.pid)], { windowsHide: true, stdio: 'ignore' });
  await h.exited;
  await until(() => !pidAlive(a.pid) && !pidAlive(b.pid), 'the sessions to end with their host', 15_000, 200);
  const h2 = await startHost();
  const list = await call(h2.port, 'GET', '/api/sessions');
  const lost = list.sessions.filter((s) => s.id === a.id || s.id === b.id);
  assert.equal(lost.length, 2);
  assert.ok(lost.every((s) => s.state === 'dead' && s.lost));
  await call(h2.port, 'POST', '/api/shutdown', {});
  await h2.exited;
});

test('a second host on a taken port exits with code 3 (EADDRINUSE) and leaves the first alone', async () => {
  const h = await startHost();
  const second = spawn(process.execPath, [path.join(HERE, '..', 'host.mjs')], {
    env: { ...process.env, ELITRA_TERMHOST_PORT: String(h.port), ELITRA_TERMHOST_STATE: '' }, stdio: 'ignore', windowsHide: true,
  });
  const code = await new Promise((r) => second.once('exit', r));
  assert.equal(code, 3);
  assert.equal((await call(h.port, 'GET', '/health')).app, 'elitra-termhost');
  await call(h.port, 'POST', '/api/shutdown', {});
  await h.exited;
});
