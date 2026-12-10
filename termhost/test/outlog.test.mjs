import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OutputLog } from '../lib/outlog.mjs';

test('cursors count UTF-16 units; a read returns everything after a cursor and where to go on', () => {
  const log = new OutputLog(100);
  assert.equal(log.append('hello '), 6);
  assert.equal(log.append('wörld'), 11);
  assert.deepEqual(log.read(0), { data: 'hello wörld', cursor: 11 });
  assert.deepEqual(log.read(6), { data: 'wörld', cursor: 11 });
  assert.deepEqual(log.read(3), { data: 'lo wörld', cursor: 11 });
  assert.deepEqual(log.read(11), { data: '', cursor: 11 });
  assert.deepEqual(log.read(50), { data: '', cursor: 11 }, 'a cursor past the end reads nothing');
  assert.equal(log.append(''), 11, 'an empty chunk changes nothing');
});

test('the log keeps the newest chunks within the limit; an older cursor cannot be continued from', () => {
  const log = new OutputLog(10);
  log.append('aaaa'); // 0..4
  log.append('bbbb'); // 4..8
  log.append('cccc'); // 8..12: 12 > 10, the oldest chunk goes
  assert.equal(log.start, 4);
  assert.equal(log.has(3), false);
  assert.equal(log.read(3), null);
  assert.deepEqual(log.read(4), { data: 'bbbbcccc', cursor: 12 });
  log.append('x'.repeat(50)); // bigger than the limit: only it stays
  assert.equal(log.chunks.length, 1);
  assert.equal(log.start, 12);
  assert.deepEqual(log.read(12), { data: 'x'.repeat(50), cursor: 62 });
});

test('a read is capped at whole chunks, but always takes the first one', () => {
  const log = new OutputLog(1000);
  for (const c of ['1111', '2222', '3333']) log.append(c);
  assert.deepEqual(log.read(0, 9), { data: '11112222', cursor: 8 });
  assert.deepEqual(log.read(8, 1), { data: '3333', cursor: 12 });
  assert.deepEqual(log.read(2, 1), { data: '11', cursor: 4 });
});
