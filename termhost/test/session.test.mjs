// Sessions on a real ConPTY (node-pty), running test/fixtures/fake_claude.mjs instead of claude.exe: spawn, output, input, resize,
// snapshot + reattach, registry state, exit, kill, the sessions file, and that no conhost.exe is left behind.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, test } from 'node:test';
import { claudeArgs } from '../lib/claude.mjs';
import { scrubEnv } from '../lib/env.mjs';
import { LivenessChecker } from '../lib/registry.mjs';
import { SessionManager, keySequence } from '../lib/session.mjs';
import { FAKE, childrenOf, pidAlive, screenText, tempDir, until } from './helpers.mjs';

const require = createRequire(import.meta.url);
const { Terminal } = require('@xterm/headless');

const home = tempDir('termhost-home-');
const regDir = path.join(home, 'sessions');
const work = tempDir('termhost-work-');
process.env.CLAUDECODE = '1'; // as under a Claude Code session: the child must not see it

function manager(extra = {}) {
  return new SessionManager({
    command: () => [process.execPath, FAKE, '--register', regDir],
    env: () => scrubEnv(process.env),
    claudeArgs,
    claudeHome: home,
    liveness: new LivenessChecker(undefined, async () => new Map()),
    ...extra,
  });
}

const text = (s) => s.log.read(0).data;
const managers = [];
after(() => {
  for (const m of managers) m.killAll();
});

test('a session runs its command in the folder, with the mode\'s arguments and a clean environment', async () => {
  const m = manager();
  managers.push(m);
  const s = m.create({ folder: work, mode: 'continue', cols: 90, rows: 25 });
  assert.match(s.id, /^[0-9a-f]{8}$/);
  assert.ok(s.pid > 0, 'pid known at once (node-pty 1.1.0)');
  await until(() => text(s).includes('FAKE READY'), 'the fake to start');
  const out = text(s);
  assert.match(out, /FAKE ARGS \[.*"--continue","--dangerously-skip-permissions","--dangerously-load-development-channels","server:browser-elitra"\]/);
  assert.ok(out.includes(`FAKE CWD ${work}`), out);
  assert.match(out, /CLAUDECODE=- COLORTERM=truecolor/);
  assert.match(out, /SIZE 90x25/);
  s.write('q');
});

test('input, named keys, resize; the registry gives the claude state (idle, busy, waiting)', async () => {
  const m = manager();
  managers.push(m);
  const s = m.create({ folder: work, cols: 80, rows: 24 });
  await until(() => text(s).includes('FAKE READY'), 'ready');
  assert.equal(s.state, 'starting');
  await m.tick();
  assert.equal(s.state, 'idle');
  assert.equal(s.info().claudeSessionId, 'fake-session-0001');
  s.write('hi');
  await until(() => text(s).includes('IN:"hi"'), 'echo of hi');
  s.keys(['enter', 'shift-tab', 'up']);
  await until(() => text(s).includes('IN:"\\r\\u001b[Z\\u001b[A"'), 'echo of the keys');
  s.write('b');
  await until(async () => (await m.tick(), s.state === 'busy'), 'busy');
  s.write('w');
  await until(async () => (await m.tick(), s.state === 'waiting'), 'waiting');
  assert.equal(s.info().waitingFor, 'permission prompt');
  const rev = m.rev;
  assert.equal(s.resize(100, 30), true);
  assert.equal(s.resize(100, 30), false, 'the same size again is no change');
  await until(() => text(s).includes('SIZE 100x30'), 'the fake to see the resize');
  assert.equal(s.term.cols, 100);
  assert.ok(m.rev >= rev);
  assert.throws(() => s.resize(5, 5), /cols/);
  s.write('q');
  await until(() => s.state === 'dead', 'exit');
  assert.equal(s.exitCode, 7);
  assert.throws(() => s.write('x'), /ended/);
  assert.equal(s.kill(), false);
});

test('a start question (development channels / folder trust) shows as startPrompt until Enter; the host never answers it', async () => {
  for (const kind of ['channels', 'trust']) {
    const m = manager({ env: () => ({ ...scrubEnv(process.env), FAKE_CLAUDE_PROMPT: kind }) });
    managers.push(m);
    const s = m.create({ folder: work, cols: 80, rows: 24 });
    await until(() => text(s).includes('Enter to confirm'), 'the question');
    const rev = m.rev;
    await until(async () => (await m.tick(), s.info().startPrompt === kind), `startPrompt ${kind}`);
    assert.equal(s.state, 'starting', 'not registered while it asks');
    assert.ok(m.rev > rev, 'a new start question is a list change (long polls wake up)');
    await new Promise((r) => setTimeout(r, 300));
    await m.tick();
    assert.equal(s.info().startPrompt, kind, 'still asking: nothing pressed Enter');
    s.keys(['enter']);
    await until(async () => (await m.tick(), s.state === 'idle'), 'registered after Enter');
    assert.equal(s.info().startPrompt, null);
    s.write('q');
  }
  const { startPromptOf } = await import('../lib/session.mjs');
  assert.equal(startPromptOf(['', ' WARNING: Loading development channels', '']), 'channels');
  assert.equal(startPromptOf(['Do you trust the files in this folder?']), 'trust');
  assert.equal(startPromptOf(['> ', '? for shortcuts']), null);
});

test('a snapshot rebuilds the same screen in a fresh terminal; output after its cursor continues it (reattach)', async () => {
  const m = manager();
  managers.push(m);
  const s = m.create({ folder: work, cols: 80, rows: 24 });
  await until(() => text(s).includes('FAKE READY'), 'ready');
  s.write('one');
  await until(() => text(s).includes('IN:"one"'), 'echo');
  const snap = await s.snapshot();
  assert.equal(snap.cols, 80);
  assert.equal(snap.cursor, s.log.end);
  const viewer = new Terminal({ cols: snap.cols, rows: snap.rows, allowProposedApi: true });
  await new Promise((r) => viewer.write(snap.data, r));
  const want = await new Promise((r) => s.term.write('', () => r(screenText(s.term))));
  assert.deepEqual(screenText(viewer), want);
  s.write('two');
  await until(() => text(s).includes('IN:"two"'), 'echo two');
  const next = s.log.read(snap.cursor);
  assert.match(next.data, /IN:"two"/);
  assert.doesNotMatch(next.data, /IN:"one"/);
  await new Promise((r) => viewer.write(next.data, r));
  const want2 = await new Promise((r) => s.term.write('', () => r(screenText(s.term))));
  assert.deepEqual(screenText(viewer), want2);
  s.write('q');
});

test('a snapshot restores the private modes the serialize addon misses (SGR mouse, hidden cursor)', async () => {
  const m = manager();
  managers.push(m);
  const s = m.create({ folder: work, cols: 80, rows: 24 });
  await until(() => text(s).includes('FAKE READY'), 'ready');
  s.output('\x1b[?1003h\x1b[?1006h\x1b[?25l\x1b[?2004h');
  const snap = await s.snapshot();
  assert.ok(snap.data.includes('\x1b[?1003h'), 'mouse tracking (serialize addon)');
  assert.ok(snap.data.includes('\x1b[?2004h'), 'bracketed paste (serialize addon)');
  assert.ok(snap.data.endsWith('\x1b[?25l\x1b[?1006h') || (snap.data.includes('\x1b[?1006h') && snap.data.includes('\x1b[?25l')), 'SGR + cursor');
  s.output('\x1b[?1006l');
  assert.ok((await s.snapshot()).data.includes('\x1b[?1006l'));
  s.write('q');
});

test('waitOutput: resolves on output, on exit, on timeout and on abort', async () => {
  const m = manager();
  managers.push(m);
  const s = m.create({ folder: work, cols: 80, rows: 24 });
  await until(() => text(s).includes('FAKE READY'), 'ready');
  let t = Date.now();
  await s.waitOutput(s.log.end, 150);
  assert.ok(Date.now() - t >= 140, 'timed out');
  const ac = new AbortController();
  t = Date.now();
  setTimeout(() => ac.abort(), 50);
  await s.waitOutput(s.log.end, 5000, ac.signal);
  assert.ok(Date.now() - t < 1000, 'aborted');
  const cur = s.log.end;
  setTimeout(() => s.write('x'), 50);
  await s.waitOutput(cur, 5000);
  assert.ok(s.log.end > cur, 'woke on output');
  assert.equal(await Promise.race([s.waitOutput(0, 5000).then(() => 'now'), new Promise((r) => setTimeout(() => r('late'), 100))]), 'now',
    'old output: at once');
  const exited = new Promise((r) => s.once('exit', r));
  s.write('q');
  await exited;
  t = Date.now();
  await s.waitOutput(s.log.end, 5000);
  assert.ok(Date.now() - t < 100, 'an ended session: at once');
});

test('waitOutput: right after typing the answer goes at once (echo), else a short settle gathers a burst', async () => {
  const m = manager();
  managers.push(m);
  const s = m.create({ folder: work, cols: 80, rows: 24 });
  await until(() => text(s).includes('FAKE READY'), 'ready');
  const wake = async () => {  // ms from an output chunk to waitOutput resolving
    const cur = s.log.end;
    let t = 0;
    setTimeout(() => { t = performance.now(); s.output('.'); }, 10);
    await s.waitOutput(cur, 5000);
    return performance.now() - t;
  };
  assert.ok(await wake() >= 15, 'nothing typed: settles');
  s.write('z');
  await until(() => text(s).includes('IN:"z"'), 'echo');
  assert.ok(await wake() < 8, 'typed just now: at once');
  s.write('q');
});

test('kill ends the process; remove forgets only a dead session', async () => {
  const m = manager();
  managers.push(m);
  const s = m.create({ folder: work, cols: 80, rows: 24 });
  await until(() => text(s).includes('FAKE READY'), 'ready');
  assert.throws(() => m.remove(s.id), /running/);
  const pid = s.pid;
  assert.equal(s.kill(), true);
  await until(() => s.state === 'dead', 'dead after kill');
  await until(() => !pidAlive(pid), 'the process gone');
  m.remove(s.id);
  assert.throws(() => m.get(s.id), /no such session/);
});

test('restart runs the same session again: --resume <claude id> (else --continue), same host id, size and channel; works when dead', async () => {
  const m = manager();
  managers.push(m);
  const s = m.create({ folder: work, title: 'T', cols: 90, rows: 25 });
  await until(() => text(s).includes('FAKE READY'), 'ready');
  await m.tick();
  assert.equal(s.info().claudeSessionId, 'fake-session-0001');
  const id = s.id;
  const before = text(s).length;
  const r = await m.restart(id);
  assert.equal(r, s, 'the same session object');
  assert.equal(r.id, id);
  await until(() => text(s).slice(before).includes('FAKE READY'), 'ready again');
  const out = text(s).slice(before);
  assert.match(out, /FAKE ARGS \[.*"--resume","fake-session-0001","--dangerously-skip-permissions","--dangerously-load-development-channels","server:browser-elitra"\]/);
  assert.match(out, /SIZE 90x25/);
  assert.equal(s.alive, true);
  assert.equal(s.title, 'T');
  assert.equal(s.info().mode, 'resume');
  // dead session without a known claude id: --continue
  const s2 = m.create({ folder: work, cols: 80, rows: 24 });
  await until(() => text(s2).includes('FAKE READY'), 'ready 2');
  s2.write('q');
  await until(() => s2.state === 'dead', 'dead');
  s2.claude = null;
  s2.claudeIds = [];
  const before2 = text(s2).length;
  await m.restart(s2.id);
  await until(() => text(s2).slice(before2).includes('FAKE READY'), 'ready again 2');
  assert.match(text(s2).slice(before2), /FAKE ARGS \[.*"--continue","--dangerously-skip-permissions","--dangerously-load/);
  assert.equal(s2.alive, true);
  assert.equal(s2.exitCode, null);
});

test('create refuses a bad folder, size, mode or resume id', () => {
  const m = manager();
  managers.push(m);
  assert.throws(() => m.create({}), (e) => e.code === 400);
  assert.throws(() => m.create({ folder: 'relative\\dir' }), (e) => e.code === 400);
  assert.throws(() => m.create({ folder: path.join(work, 'missing') }), (e) => e.code === 400);
  assert.throws(() => m.create({ folder: FAKE }), (e) => e.code === 400, 'a file is not a folder');
  assert.throws(() => m.create({ folder: work, cols: 3 }), (e) => e.code === 400);
  assert.throws(() => m.create({ folder: work, mode: 'resume', resume: 'x' }), (e) => e.code === 400);
  assert.throws(() => m.create({ folder: work, mode: 'resume', resume: '--help' }), (e) => e.code === 400);
  assert.throws(() => m.create({ folder: work, mode: 'nope' }), (e) => e.code === 400);
  const none = manager({ command: () => null });
  assert.throws(() => none.create({ folder: work }), (e) => e.code === 500 && /claude\.exe/.test(e.message));
  assert.equal(m.sessions.size, 0, 'nothing was started');
});

test('the sessions file: a session that was running when the host ended comes back as lost, resumable by its claude id', async () => {
  const stateFile = path.join(tempDir('termhost-state-'), 'sessions.json');
  const m = manager({ stateFile });
  managers.push(m);
  const s = m.create({ folder: work, cols: 80, rows: 24, title: 'моя вкладка' });
  await until(() => text(s).includes('FAKE READY'), 'ready');
  await m.tick();
  const rows = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  assert.equal(rows[0].id, s.id);
  assert.equal(rows[0].alive, true);
  assert.deepEqual(rows[0].claudeIds, ['fake-session-0001']);
  const m2 = manager({ stateFile }); // a new host: the old one "died" with this session running
  m2.load();
  const lost = m2.get(s.id);
  assert.equal(lost.state, 'dead');
  assert.equal(lost.lost, true);
  assert.equal(lost.title, 'моя вкладка');
  assert.equal(lost.info().claudeSessionId, 'fake-session-0001');
  assert.match(text(lost), /прежним хостом/);
  s.write('q');
  await until(() => s.state === 'dead', 'exit');
});

test('keySequence follows the cursor-key mode and refuses unknown names', () => {
  assert.equal(keySequence('up'), '\x1b[A');
  assert.equal(keySequence('up', true), '\x1bOA');
  assert.equal(keySequence('Enter'), '\r');
  assert.equal(keySequence('2'), '2');
  assert.throws(() => keySequence('hyper-x'), /unknown key/);
});

test('a process that ends with its output still in flight leaves no uncaught error (node-pty conout worker, input pipe)', async () => {
  // node:test fails the file on an uncaught exception, also one after this test ended: the wait at the end keeps it in here
  const flood = 'for (let i = 0; i < 300; i++) process.stdout.write("y".repeat(3000) + "\\n"); process.exit(0)';
  for (let i = 0; i < 10; i++) {
    const m = manager({ command: () => [process.execPath, '-e', flood, '--'] }); // `--`: the claude arguments are not node's
    managers.push(m);
    const s = m.create({ folder: work, cols: 120, rows: 30 });
    if (i === 0) { // the private node-pty parts the guards hang on (a node-pty update that renames them fails here)
      assert.ok(s.pty._agent._inSocket.listenerCount('error') >= 1, 'input pipe guarded');
      assert.ok(s.pty._agent._conoutSocketWorker._worker.listenerCount('error') >= 1, 'conout worker guarded');
    }
    const typing = setInterval(() => {
      try {
        s.pty.write('k'); // keystrokes racing the exit
      } catch {
        // the pty is gone
      }
    }, 2);
    await new Promise((r) => (s.alive ? s.once('exit', r) : r()));
    clearInterval(typing);
  }
  await new Promise((r) => setTimeout(r, 1500));
});

test('no conhost.exe is left after the sessions ended (exit and kill release the pseudo console)', { skip: process.platform !== 'win32' }, async () => {
  for (const m of managers) m.killAll();
  await until(() => managers.every((m) => [...m.sessions.values()].every((s) => !s.alive)), 'all sessions to end', 15_000);
  await until(() => !childrenOf(process.pid).some((c) => /^conhost\.exe$/i.test(c.name)), 'no conhost.exe child', 15_000, 500);
});
