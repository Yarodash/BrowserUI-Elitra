// browser/term.js, the console's terminal transport (panel.fetch long polls), against a fake host API. Run: node --test tests/test_term_conn.mjs
//  - attach: the first output poll has no cursor (cursor -1) and its snapshot resets the view; the next ones go on from its cursor;
//  - input: one POST at a time, in order; what is typed meanwhile goes in the next one; mouse motion reports collapse;
//  - resize: only the newest size goes out; a 404 (the session was removed) ends the connection.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTermConn, queueInput } from '../browser/term.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, what, ms = 2000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (fn()) return; await sleep(5); }
  assert.fail('timed out: ' + what);
};

function fakeApi() {
  const calls = [];
  const gets = [];
  let release = null;
  const api = {
    calls, gets,
    slowPost: false,
    async get(p) {
      gets.push(p);
      if (gets.length === 1) return { reset: true, cursor: 10, data: 'SNAP', cols: 80, rows: 24, state: 'idle', alive: true };
      if (gets.length === 2) return { cursor: 14, data: 'more', state: 'busy', alive: true, cols: 100, rows: 30 };
      await new Promise((r) => { release = r; });
      throw new Error('HTTP 404: not found');
    },
    async post(p, body) {
      calls.push([p, body]);
      if (api.slowPost) await sleep(30);
      return { ok: true };
    },
    end: () => release && release(),
  };
  return api;
}

test('mouse motion reports collapse; clicks and text stay', () => {
  const move = (x, y) => `\x1b[<35;${x};${y}M`;
  let p = queueInput('', move(1, 1));
  p = queueInput(p, move(2, 2));
  assert.equal(p, move(2, 2));
  p = queueInput(p, '\x1b[<0;3;3M');  // a press: kept
  p = queueInput(p, move(4, 4));
  p = queueInput(p, move(5, 5));
  assert.equal(p, move(2, 2) + '\x1b[<0;3;3M' + move(5, 5));
  assert.equal(queueInput('ab', 'c'), 'abc');
  assert.equal(queueInput(move(1, 1), 'x'), move(1, 1) + 'x');
});

test('attach with a snapshot, then output from its cursor; input in order, batched; newest size only; 404 ends it', async () => {
  const api = fakeApi();
  const seen = { reset: [], data: [], size: [], state: [], gone: false };
  const c = createTermConn(api, 'abcd1234', {
    onReset: (r) => seen.reset.push(r.data), onData: (d) => seen.data.push(d), onSize: (a, b) => seen.size.push([a, b]),
    onState: (s, alive) => seen.state.push([s, alive]), onError: () => {}, onGone: () => { seen.gone = true; },
  });
  await until(() => api.gets.length >= 3, 'three polls');
  assert.match(api.gets[0], /\/api\/sessions\/abcd1234\/output\?cursor=-1&wait=8/);
  assert.match(api.gets[1], /cursor=10&/);
  assert.match(api.gets[2], /cursor=14&/);
  assert.deepEqual(seen.reset, ['SNAP']);
  assert.deepEqual(seen.data, ['more']);
  assert.deepEqual(seen.size, [[100, 30]]);
  assert.deepEqual(seen.state, [['idle', true], ['busy', true]]);
  api.slowPost = true;
  c.input('h'); c.input('e'); c.input('l'); c.input('lo');
  await until(() => api.calls.filter(([p]) => p.endsWith('/input')).length === 2, 'two input posts');
  await sleep(50);
  const inputs = api.calls.filter(([p]) => p.endsWith('/input')).map(([, b]) => b.data);
  assert.deepEqual(inputs, ['h', 'ello'], 'the first goes at once, the rest typed meanwhile in one POST');
  c.resize(90, 20); c.resize(91, 21); c.resize(92, 22);
  await until(() => api.calls.filter(([p]) => p.endsWith('/resize')).length === 2, 'two resizes');
  await sleep(50);
  assert.deepEqual(api.calls.filter(([p]) => p.endsWith('/resize')).map(([, b]) => b), [{ cols: 90, rows: 20 }, { cols: 92, rows: 22 }]);
  api.end();
  await until(() => seen.gone, 'gone after a 404');
  assert.equal(c.closed, true);
});

test('close stops polling and input', async () => {
  const api = fakeApi();
  const c = createTermConn(api, 'abcd1234', { onReset() {}, onData() {} });
  await until(() => api.gets.length >= 3, 'polls');
  c.close();
  c.input('x');
  api.end();
  await sleep(30);
  assert.equal(api.calls.length, 0);
  assert.equal(api.gets.length, 3);
});
