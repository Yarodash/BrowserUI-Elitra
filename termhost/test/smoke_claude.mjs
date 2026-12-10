// One real run (not part of `npm test`): the host starts the real claude.exe in a fresh folder with the Elitra channel flag, the screen
// shows the development-channels warning (the host reports it as startPrompt "channels"), Enter confirms it (as the user does in the
// browser), Claude Code's UI comes up, the registry
// entry appears (a clean environment: the session lands in ~/.claude/sessions with entrypoint cli), typing reaches the prompt (nothing is
// sent: no tokens), a resize is seen, then the session is killed. claude runs with --strict-mcp-config, so no MCP server starts and the
// live Elitra server (8790) never hears of this session. Run: npm run smoke (from termhost/).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { findClaudeExe } from '../lib/claude.mjs';
import { readRegistryDir, registryDir } from '../lib/registry.mjs';
import { HERE, pidAlive, screenText, sleep, until } from './helpers.mjs';

const require = createRequire(import.meta.url);
const { Terminal } = require('@xterm/headless');
const log = (...a) => console.log(`[smoke ${new Date().toISOString().slice(11, 19)}]`, ...a);

// A folder Claude Code already trusts (its trust dialog would otherwise wait for an answer the smoke never gives, and the session
// registers only after it): SMOKE_PARENT (default D:/tmp when it exists) gets a fresh subfolder.
const parent = process.env.SMOKE_PARENT || (fs.existsSync('D:/tmp') ? 'D:/tmp' : os.tmpdir());
const folder = fs.mkdtempSync(path.join(parent, 'termhost-smoke-'));
const child = spawn(process.execPath, [path.join(HERE, '..', 'host.mjs')], {
  env: { ...process.env, ELITRA_TERMHOST_PORT: '0', ELITRA_TERMHOST_STATE: path.join(folder, 'host-sessions.json'),
    ELITRA_TERMHOST_COMMAND: JSON.stringify([findClaudeExe(), '--strict-mcp-config']) },
  stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
});
let out = '';
child.stdout.on('data', (d) => (out += d));
child.stderr.on('data', (d) => (out += d));
const exited = new Promise((r) => child.once('exit', r));
const port = Number((await until(() => /on http:\/\/127\.0\.0\.1:(\d+)\//.exec(out), 'host'))[1]);
log('host', out.trim());

const call = (method, p, body) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, method, path: p, headers: { 'X-Claude-Page-Script': 'smoke', 'Content-Type': 'application/json' } }, (res) => {
    let t = '';
    res.on('data', (d) => (t += d));
    res.on('end', () => resolve(JSON.parse(t)));
  });
  req.on('error', reject);
  if (body) req.write(JSON.stringify(body));
  req.end();
});

async function screen(id) {
  const snap = await call('GET', `/api/sessions/${id}/snapshot`);
  const t = new Terminal({ cols: snap.cols, rows: snap.rows, allowProposedApi: true });
  await new Promise((r) => t.write(snap.data, r));
  return { lines: screenText(t), snap };
}

let id;
try {
  assert.ok(findClaudeExe(), 'claude.exe found');
  log('claude.exe', findClaudeExe());
  const created = await call('POST', '/api/sessions', { folder, cols: 110, rows: 32 });
  assert.ok(created.ok, JSON.stringify(created));
  id = created.session.id;
  const pid = created.session.pid;
  log('session', id, 'pid', pid, 'folder', folder);
  let last = null;
  const ui = await until(async () => {
    last = await screen(id);
    return /Claude Code|trust this folder|channels/i.test(last.lines.join('\n')) ? last : null;
  }, 'Claude Code UI on the screen', 30_000, 300).catch((e) => {
    log('screen at the timeout:\n' + (last?.lines ?? []).map((l) => '  | ' + l).join('\n'));
    log('raw snapshot:', JSON.stringify(last?.snap.data.slice(0, 1500)));
    throw e;
  });
  log('screen after start:\n' + ui.lines.filter((l) => l.trim()).map((l) => '  | ' + l).join('\n'));
  const text = ui.lines.join('\n');
  if (/trust this folder/i.test(text)) throw new Error(`${folder} is not trusted: set SMOKE_PARENT to a trusted folder`);
  assert.match(text, /Loading development channels/, 'the channel flag reached claude');
  assert.match(text, /server:browser-elitra/);
  // the host names the question (the console shows the session as «waiting for you» and focuses its terminal); it never answers it
  const asked = await until(async () => {
    const r = await call('GET', `/api/sessions/${id}`);
    return r.session.startPrompt ? r.session : null;
  }, 'startPrompt in the session info', 10_000, 300);
  log('start question seen by the host:', asked.startPrompt, 'state', asked.state);
  assert.equal(asked.startPrompt, 'channels');
  await call('POST', `/api/sessions/${id}/input`, { keys: ['enter'] }); // «I am using this for local development»
  const main = await until(async () => {
    const s = await screen(id);
    return /Claude Code/.test(s.lines.join('\n')) && !/Loading development channels/.test(s.lines.join('\n')) ? s : null;
  }, 'the main UI after the confirmation', 30_000, 300);
  log('screen after Enter:\n' + main.lines.filter((l) => l.trim()).map((l) => '  | ' + l).join('\n'));
  const entry = await until(() => readRegistryDir(registryDir()).find((e) => e.pid === pid), 'the registry entry of the session', 30_000, 300);
  log('registry', JSON.stringify({ sessionId: entry.sessionId, status: entry.status, entrypoint: entry.entrypoint, cwd: entry.cwd }));
  assert.equal(entry.entrypoint, 'cli');
  assert.equal(path.resolve(entry.cwd).toLowerCase(), path.resolve(folder).toLowerCase());
  const info = await until(async () => {
    const r = await call('GET', `/api/sessions/${id}`);
    return r.session.claudeSessionId ? r.session : null;
  }, 'the host to map the registry entry', 10_000, 300);
  log('host sees', JSON.stringify({ state: info.state, claudeSessionId: info.claudeSessionId, termTitle: info.termTitle, startPrompt: info.startPrompt }));
  assert.equal(info.startPrompt, null, 'answered: no start question any more');
  await call('POST', `/api/sessions/${id}/input`, { data: '/hel' }); // typed, never sent
  const typed = await until(async () => ((await screen(id)).lines.join('\n').includes('/hel') ? true : null), 'typed text on the prompt', 10_000, 200);
  log('typing reaches the prompt:', typed);
  await call('POST', `/api/sessions/${id}/input`, { keys: ['backspace', 'backspace', 'backspace', 'backspace'] });
  await call('POST', `/api/sessions/${id}/resize`, { cols: 96, rows: 28 });
  await sleep(8000); // ~10 s in all before the kill: a fullscreen boot killed at once could count as a failed one
  const after = await screen(id);
  assert.equal(after.snap.cols, 96);
  log(`screen at 96x28 (${after.snap.data.length} chars of snapshot):\n` + after.lines.filter((l) => l.trim()).map((l) => '  | ' + l).join('\n'));
  const killed = await call('POST', `/api/sessions/${id}/kill`, {});
  assert.equal(killed.ok, true);
  await until(async () => (await call('GET', `/api/sessions/${id}`)).session.state === 'dead', 'dead', 15_000, 200);
  await until(() => !pidAlive(pid), 'claude.exe to end', 10_000, 200);
  const dead = (await call('GET', `/api/sessions/${id}`)).session;
  log('killed: state', dead.state, 'exit code', dead.exitCode, 'pid alive', pidAlive(pid));
  log('SMOKE OK');
} finally {
  await call('POST', '/api/shutdown', {}).catch(() => {});
  await exited;
  fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); // its transcript stays in ~/.claude/projects
}
