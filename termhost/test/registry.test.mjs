// Registry parsing and liveness. The cases are ported from better-claude packages/daemon/test/registry.test.ts (its `sample` entry is
// a real ~/.claude/sessions file of CLI 2.1.296).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { LivenessChecker, PidProbe, isClaudeCli, parseProcRow, parseRegistryEntry, procsByPid, readRegistryDir } from '../lib/registry.mjs';
import { tempDir } from './helpers.mjs';

const sample = {
  pid: 11636, sessionId: 'a6d7e0c3-9b93-475a-b22b-75adac5b38fe', cwd: 'C:\\Users\\mrzar\\better-claude',
  startedAt: 1791853229863, procStart: '134363268272391804', version: '2.1.296', kind: 'interactive',
  entrypoint: 'cli', name: 'better-claude-91', status: 'busy', updatedAt: 1791853308167, messagingSocketPath: '\\\\.\\pipe\\x',
};
// a file of CLI 2.1.341 (this machine, 2026-12-10): waitingFor, nameSource, peerProtocol ...
const sample341 = {
  pid: 39748, sessionId: 'fe569403-7e52-470a-a2c5-08c7be6902d6', cwd: 'D:\\BrowserUI-Elitra', startedAt: 1796920253309,
  procStart: '134413938430666685', version: '2.1.341', peerProtocol: 1, peerFeatures: ['notify_idle', 'artifact_yield'], kind: 'interactive',
  entrypoint: 'cli', pidDomain: 'win32:desktop', name: 'Архитектура проекта', nameSource: 'auto', updatedAt: 1796931008185,
  status: 'waiting', waitingFor: 'permission prompt', statusUpdatedAt: 1796931008185,
};

const fixed = (alive) => ({ alive, retain: () => {} });
const facts = (rows) => async () => new Map(rows);

test('parseRegistryEntry maps the known fields and ignores the rest', () => {
  const e = parseRegistryEntry('f.json', JSON.stringify(sample));
  assert.equal(e.pid, 11636);
  assert.equal(e.procStart, '134363268272391804');
  assert.equal(e.status, 'busy');
  assert.equal(e.entrypoint, 'cli');
  assert.equal(e.waitingFor, null);
  const w = parseRegistryEntry('g.json', JSON.stringify(sample341));
  assert.equal(w.status, 'waiting');
  assert.equal(w.waitingFor, 'permission prompt');
  assert.equal(w.nameSource, 'auto');
  assert.equal(w.name, 'Архитектура проекта');
});

test('parseRegistryEntry refuses garbage, a missing sessionId and a pid that is not a positive integer', () => {
  assert.equal(parseRegistryEntry('f', '{oops'), null);
  assert.equal(parseRegistryEntry('f', JSON.stringify({ pid: 1 })), null);
  assert.equal(parseRegistryEntry('f', 'null'), null);
  for (const pid of [0, -4, 1.5, '11636']) assert.equal(parseRegistryEntry('f.json', JSON.stringify({ ...sample, pid })), null);
});

test('readRegistryDir reads only <pid>.json files, never the .key files, and skips broken ones', () => {
  const dir = tempDir('termhost-reg-');
  fs.writeFileSync(path.join(dir, '11636.json'), JSON.stringify(sample));
  fs.writeFileSync(path.join(dir, '11636.abc.key'), 'SECRET');
  fs.writeFileSync(path.join(dir, 'blocklist.json'), '[]');
  fs.writeFileSync(path.join(dir, '999.json'), '{broken');
  const read = [];
  const orig = fs.readFileSync;
  fs.readFileSync = (f, ...a) => {
    read.push(String(f));
    return orig(f, ...a);
  };
  try {
    assert.deepEqual(readRegistryDir(dir).map((e) => e.pid), [11636]);
  } finally {
    fs.readFileSync = orig;
  }
  assert.ok(read.length > 0);
  assert.ok(!read.some((f) => f.endsWith('.key')), 'a .key file was read');
  assert.deepEqual(readRegistryDir(path.join(dir, 'missing')), []);
});

test('LivenessChecker: a dead pid is dead without a process query', async () => {
  let calls = 0;
  const c = new LivenessChecker(fixed(() => false), async () => {
    calls++;
    return new Map();
  });
  assert.equal((await c.check([{ pid: 5, procStart: '1' }])).get(5), false);
  assert.equal(calls, 0);
});

test('LivenessChecker: a reused pid (another start time) is dead, and the verdict is cached', async () => {
  let calls = 0;
  const c = new LivenessChecker(fixed(() => true), async () => {
    calls++;
    return new Map([[5, { procStart: '222', name: 'claude' }]]);
  });
  assert.equal((await c.check([{ pid: 5, procStart: '111' }])).get(5), false);
  assert.equal((await c.check([{ pid: 5, procStart: '111' }])).get(5), false);
  assert.equal(calls, 1);
});

test('LivenessChecker: a dead verdict is final for its start time; a new start time is checked afresh', async () => {
  let alive = true;
  let start = '111';
  let calls = 0;
  const c = new LivenessChecker(fixed(() => alive), async () => {
    calls++;
    return new Map([[5, { procStart: start, name: 'claude' }]]);
  });
  assert.equal((await c.check([{ pid: 5, procStart: '111' }])).get(5), true);
  alive = false;
  assert.equal((await c.check([{ pid: 5, procStart: '111' }])).get(5), false);
  alive = true; // the zombie flip: the probe says alive again
  start = '222';
  assert.equal((await c.check([{ pid: 5, procStart: '111' }])).get(5), false);
  assert.equal(calls, 1);
  assert.equal((await c.check([{ pid: 5, procStart: '222' }])).get(5), true);
  assert.equal(calls, 2);
});

test('LivenessChecker: a matching start time is alive and cached; a pid the query left out has exited', async () => {
  let calls = 0;
  const c = new LivenessChecker(fixed(() => true), async () => {
    calls++;
    return new Map([[5, { procStart: '111', name: 'claude' }]]);
  });
  const r = await c.check([{ pid: 5, procStart: '111' }, { pid: 6, procStart: '333' }]);
  assert.equal(r.get(5), true);
  assert.equal(r.get(6), false);
  await c.check([{ pid: 5, procStart: '111' }, { pid: 6, procStart: '333' }]);
  assert.equal(calls, 1);
});

test('LivenessChecker: without a start time the image name decides (only a Claude CLI holds a session)', async () => {
  const c = new LivenessChecker(fixed(() => true), facts([[5, { procStart: null, name: 'claude' }], [6, { procStart: null, name: 'notepad' }]]));
  const r = await c.check([{ pid: 5, procStart: '1' }, { pid: 6, procStart: '2' }]);
  assert.equal(r.get(5), true);
  assert.equal(r.get(6), false);
});

test('LivenessChecker: a failed query counts its pids alive and is asked again next tick', async () => {
  let calls = 0;
  const warn = console.warn;
  console.warn = () => {};
  try {
    const c = new LivenessChecker(fixed(() => true), async () => {
      calls++;
      throw new Error('powershell broke');
    });
    assert.equal((await c.check([{ pid: 5, procStart: '1' }])).get(5), true);
    assert.equal((await c.check([{ pid: 5, procStart: '1' }])).get(5), true);
    assert.equal(calls, 2);
  } finally {
    console.warn = warn;
  }
});

test('LivenessChecker: an entry without procStart is judged by the probe alone', async () => {
  const c = new LivenessChecker(fixed((pid) => pid === 5), async () => {
    throw new Error('not asked');
  });
  const r = await c.check([{ pid: 5, procStart: null }, { pid: 6, procStart: null }]);
  assert.equal(r.get(5), true);
  assert.equal(r.get(6), false);
});

test('PidProbe: the cheap check answers until the exact check is due; a dead verdict comes from the exact check', () => {
  let now = 0;
  let exact = 0;
  const probe = new PidProbe({ now: () => now, exact: () => (exact++, false), cheap: () => true });
  assert.equal(probe.alive(1), true, 'a new pid: cheap says alive, exact check scheduled');
  now += 10_000;
  assert.equal(probe.alive(1), false, 'due: the exact check decides');
  assert.equal(exact, 1);
  probe.retain(new Set());
  const p2 = new PidProbe({ now: () => now, exact: () => true, cheap: null });
  assert.equal(p2.alive(1), true, 'no cheap check: every call is exact');
});

test('isClaudeCli and parseProcRow read the process query', () => {
  assert.ok(isClaudeCli('claude'));
  assert.ok(isClaudeCli('Claude.exe'));
  assert.ok(!isClaudeCli('claude-helper'));
  assert.deepEqual(parseProcRow('42,134413938430666685,claude'), { pid: 42, procStart: '134413938430666685', name: 'claude' });
  assert.deepEqual(parseProcRow('42,-,System'), { pid: 42, procStart: null, name: 'System' });
  assert.equal(parseProcRow('garbage'), null);
});

test('procsByPid asks PowerShell for real start times (this node process)', { skip: process.platform !== 'win32' }, async () => {
  const rows = await procsByPid([process.pid, 0, -1]);
  const me = rows.get(process.pid);
  assert.ok(me, 'own pid answered');
  assert.match(me.procStart, /^\d{17,19}$/, 'a FILETIME, the registry procStart form');
  assert.match(me.name, /^node$/i);
  const c = new LivenessChecker(fixed(() => true));
  assert.equal((await c.check([{ pid: process.pid, procStart: me.procStart }])).get(process.pid), true);
  assert.equal((await c.check([{ pid: process.pid, procStart: '1' }])).get(process.pid), false);
});
