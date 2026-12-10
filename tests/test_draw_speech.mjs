// Run: node tests/test_draw_speech.mjs  (synthetic timings, no deps)
import assert from 'node:assert/strict';
import { groupStrokes, assignWords } from '../ui/drawSpeech.js';

const st = (x, y, t0, t1, w = 40) => ({ pts: [{ x, y }, { x: x + w, y: y + w }], t0, t1 });
const words = (arr) => arr.map(([w, t]) => ({ w, t }));
const O = { lag: 0 };
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok', name); };

test('one object + phrase', () => {
  const ob = groupStrokes([st(10, 10, 1000, 1500), st(30, 30, 1600, 2000)]);
  assert.equal(ob.length, 1);
  const r = assignWords(ob, words([['это', 1100], ['дом', 1700]]), O);
  assert.equal(r.summary, '1: это дом');
});

test('two objects, one phrase splits at the switch', () => {
  const ob = groupStrokes([st(10, 10, 1000, 2000), st(500, 400, 3000, 4000)]);
  assert.equal(ob.length, 2);
  const r = assignWords(ob, words([['тут', 1200], ['дом', 1800], ['а', 3100], ['тут', 3400], ['дерево', 3800]]), O);
  assert.equal(r.summary, '1: тут дом, 2: а тут дерево');
});

test('word in a pause goes to the nearest object in time', () => {
  const ob = groupStrokes([st(10, 10, 1000, 2000), st(500, 400, 5000, 6000)]);
  const r = assignWords(ob, words([['раз', 2900], ['два', 4100]]), O);
  assert.equal(r.texts[1], 'раз');
  assert.equal(r.texts[2], 'два');
});

test('close in place, far in time = different objects', () => {
  const ob = groupStrokes([st(10, 10, 1000, 1500), st(20, 20, 6000, 6500)]);
  assert.equal(ob.length, 2);
});

test('far in place, close in time = different objects', () => {
  const ob = groupStrokes([st(10, 10, 1000, 1500), st(600, 500, 1600, 2000)]);
  assert.equal(ob.length, 2);
});

test('ids follow first appearance; erasers ignored; lag shifts words', () => {
  const ob = groupStrokes([st(500, 400, 3000, 3500), { ...st(0, 0, 100, 200), erase: true }, st(10, 10, 1000, 1500)]);
  assert.deepEqual(ob.map((o) => [o.id, o.t0]), [[1, 1000], [2, 3000]]);
  const r = assignWords(ob, words([['слово', 3600]]), { lag: 400 });  // said at 3200: while drawing 2
  assert.equal(r.texts[2], 'слово');
});

test('no objects: words are loose; objects without words are skipped in summary', () => {
  assert.equal(assignWords([], words([['привет', 1]]), O).loose, 'привет');
  const ob = groupStrokes([st(10, 10, 1000, 1500), st(500, 400, 3000, 3500)]);
  assert.equal(assignWords(ob, words([['а', 1100]]), O).summary, '1: а');
});
console.log(n + ' passed');
