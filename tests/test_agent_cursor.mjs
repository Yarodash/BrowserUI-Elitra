// Run: node tests/test_agent_cursor.mjs  (the pure helpers of the userscript's «agent cursor», no DOM, no deps)
// The helpers live inside bridge/browser-elitra.user.js between `agent-cursor:pure:begin` and `agent-cursor:pure:end`;
// this test cuts that text out and evaluates it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../bridge/browser-elitra.user.js', import.meta.url), 'utf8');
const dev = readFileSync(new URL('../bridge/dev/browser-elitra.user.js', import.meta.url), 'utf8');
const a = src.indexOf('// agent-cursor:pure:begin'), b = src.indexOf('// agent-cursor:pure:end');
assert.ok(a > 0 && b > a, 'pure block markers not found');
const names = ['AC', 'acHue', 'acPickHue', 'acEase', 'acDist', 'acFlightMs', 'acControl', 'acPoint', 'acTrail', 'acPhase', 'acCanFly',
  'acCenter', 'acArea', 'acClip', 'acUnion', 'acOverlap', 'acNear', 'acCluster', 'acEcho', 'acRest', 'acShown',
  'acHoldMs', 'acAim', 'acHoverChains'];
const H = new Function(src.slice(a, b) + `\nreturn { ${names.join(', ')} };`)();  // eslint-disable-line no-new-func
const { AC } = H;

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok', name); };
const near = (x, y, eps = 1e-6) => assert.ok(Math.abs(x - y) <= eps, `${x} != ${y}`);

test('both userscript copies are identical', () => assert.equal(src, dev));

test('hue: stable per id, 0..359, spread, no id = the old blue', () => {
  assert.equal(H.acHue('abc'), H.acHue('abc'));
  assert.equal(H.acHue(''), AC.HUE);
  assert.equal(H.acHue(undefined), AC.HUE);
  const hues = new Set();
  for (let i = 0; i < 50; i++) {
    const h = H.acHue('session-' + i);
    assert.ok(Number.isInteger(h) && h >= 0 && h < 360);
    hues.add(Math.floor(h / 30));
  }
  assert.ok(hues.size >= 8, 'hues should spread over the colour wheel');
});

test('several agents get clearly different colours', () => {
  const gap = (x, y) => Math.min(Math.abs(x - y), 360 - Math.abs(x - y));
  assert.equal(H.acPickHue('abc', []), H.acHue('abc'));  // alone: its own hue
  for (let k = 0; k < 40; k++) {
    const used = [];
    for (let i = 0; i < 3; i++) used.push(H.acPickHue(`s${k}-${i}`, used));
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) assert.ok(gap(used[i], used[j]) >= 40, `${used}`);
  }
  // the two real session ids of the demo hashed to nearby greens: now apart
  const a = H.acPickHue('0c39462d-3162-4b31-932c-2fe0014d940b', []);
  assert.ok(gap(a, H.acPickHue('7f046415-1111-4222-8333-944455556666', [a])) >= 40);
});

test('ease in-out: 0 → 0, 1 → 1, symmetric, monotone, clamped', () => {
  near(H.acEase(0), 0); near(H.acEase(1), 1); near(H.acEase(0.5), 0.5);
  near(H.acEase(-3), 0); near(H.acEase(7), 1);
  for (let t = 0; t < 1; t += 0.05) {
    assert.ok(H.acEase(t + 0.05) >= H.acEase(t));
    near(H.acEase(t) + H.acEase(1 - t), 1, 1e-9);
  }
  assert.ok(H.acEase(0.1) < 0.1 && H.acEase(0.9) > 0.9, 'slow start, slow end');
});

test('flight time: 350..600 ms, longer for longer distances, capped', () => {
  const o = { x: 0, y: 0 };
  assert.equal(H.acFlightMs(o, o), AC.FLY_MIN);
  assert.ok(H.acFlightMs(o, { x: 300, y: 0 }) > H.acFlightMs(o, { x: 100, y: 0 }));
  assert.equal(H.acFlightMs(o, { x: 5000, y: 4000 }), AC.FLY_MAX);
  for (const d of [0, 10, 200, 800, 3000]) {
    const ms = H.acFlightMs(o, { x: d, y: d / 2 });
    assert.ok(ms >= 350 && ms <= 600, String(ms));
  }
});

test('curve: starts at a, ends at b, bulges upwards by at most BEND_MAX', () => {
  const a = { x: 100, y: 400 }, b = { x: 700, y: 400 };
  const c = H.acControl(a, b);
  near(H.acPoint(a, c, b, 0).x, a.x); near(H.acPoint(a, c, b, 0).y, a.y);
  near(H.acPoint(a, c, b, 1).x, b.x); near(H.acPoint(a, c, b, 1).y, b.y);
  assert.ok(H.acPoint(a, c, b, 0.5).y < 400, 'left → right: arcs up');
  const back = H.acControl(b, a);
  assert.ok(H.acPoint(b, back, a, 0.5).y < 400, 'right → left: arcs up too');
  // the control point lies on the perpendicular through the middle, at most BEND_MAX away
  near(c.x, 400);
  assert.ok(400 - c.y <= AC.BEND_MAX + 1e-9);
  const far = H.acControl({ x: 0, y: 0 }, { x: 10000, y: 0 });
  near(-far.y, AC.BEND_MAX);
  const short = H.acControl({ x: 0, y: 0 }, { x: 100, y: 0 });
  near(-short.y, 100 * AC.BEND);
  const same = H.acControl(a, a);  // no NaN for a zero-length flight
  assert.ok(Number.isFinite(same.x) && Number.isFinite(same.y));
});

test('trail: head first, then back along the path, never before the start', () => {
  const a = { x: 0, y: 0 }, b = { x: 500, y: 0 }, c = H.acControl(a, b);
  const pts = H.acTrail(a, c, b, 0.6);
  assert.equal(pts.length, AC.TRAIL);
  assert.deepEqual(pts[0], H.acPoint(a, c, b, 0.6));
  for (let i = 1; i < pts.length; i++) assert.ok(pts[i].x <= pts[i - 1].x + 1e-9, 'tail behind the head');
  const start = H.acTrail(a, c, b, 0.05);
  assert.deepEqual(start[start.length - 1], H.acPoint(a, c, b, 0));
});

test('phases: busy → active; quiet 1.5 s → particle; quiet 75 s → gone', () => {
  const t = 1_000_000;
  assert.equal(H.acPhase(t + 999999, { busy: true, endAt: t }), 'active');
  assert.equal(H.acPhase(t + 100, { busy: false, endAt: t }), 'active');
  assert.equal(H.acPhase(t + AC.IDLE_MS - 1, { endAt: t }), 'active');
  assert.equal(H.acPhase(t + AC.IDLE_MS, { endAt: t }), 'idle');
  assert.equal(H.acPhase(t + 60_000, { endAt: t }), 'idle');
  assert.equal(H.acPhase(t + AC.FADE_MS, { endAt: t }), 'gone');
  // a change shown later keeps the frame up: quiet counts from the later of the two
  assert.equal(H.acPhase(t + 2000, { endAt: t, changeAt: t + 1200 }), 'active');
  assert.ok(AC.FADE_MS >= 60_000 && AC.FADE_MS <= 90_000);
});

test('at most one change flight per 400 ms', () => {
  assert.equal(H.acCanFly(1000, 700), false);
  assert.equal(H.acCanFly(1100, 700), true);
  assert.equal(H.acCanFly(5, 0), false);
  assert.equal(H.acCanFly(500, undefined), true);
});

test('changes: near rects merge, tiny / invisible / off-screen ones are ignored, the biggest group wins', () => {
  const vw = 1000, vh = 800;
  const rects = [
    { l: 100, t: 100, w: 200, h: 40 },   // 0: a list item
    { l: 100, t: 150, w: 200, h: 40 },   // 1: the next one (10 px apart: merged with 0)
    { l: 700, t: 600, w: 3, h: 3 },      // 2: tiny
    { l: 0, t: 900, w: 500, h: 300 },    // 3: below the screen
    { l: 600, t: 300, w: 100, h: 50 },   // 4: alone, smaller than 0 + 1
    { l: 10, t: 10, w: 0, h: 0 },        // 5: invisible
  ];
  const g = H.acCluster(rects, vw, vh);
  assert.deepEqual(g.idx.sort(), [0, 1]);
  assert.deepEqual(g.rect, { l: 100, t: 100, w: 200, h: 90 });
  assert.equal(H.acCluster([rects[2], rects[3], rects[5], null], vw, vh), null);
  // transitive merge: a bridges b and c that were separate groups
  const t = H.acCluster([{ l: 0, t: 0, w: 50, h: 50 }, { l: 200, t: 0, w: 50, h: 50 }, { l: 60, t: 0, w: 130, h: 50 }], vw, vh);
  assert.equal(t.idx.length, 3);
  // clipped to the viewport
  const big = H.acCluster([{ l: -100, t: -100, w: 3000, h: 3000 }], vw, vh);
  assert.deepEqual(big.rect, { l: 0, t: 0, w: vw, h: vh });
});

test('echo: a change on / around the element just acted on does not fly', () => {
  const btn = { l: 100, t: 100, w: 80, h: 30 };
  assert.equal(H.acEcho({ l: 95, t: 95, w: 90, h: 40 }, [btn]), true);
  assert.equal(H.acEcho({ l: 100, t: 400, w: 300, h: 200 }, [btn]), false);  // a dialog elsewhere
  assert.equal(H.acEcho({ l: 100, t: 135, w: 200, h: 300 }, [btn]), false);  // a dropdown right under it
  assert.equal(H.acEcho({ l: 1, t: 1, w: 10, h: 10 }, []), false);
  assert.equal(H.acEcho({ l: 1, t: 1, w: 10, h: 10 }, undefined), false);
});

test('rest point: off the top-right corner, kept on screen, offset per agent', () => {
  const p = H.acRest({ l: 100, t: 100, w: 50, h: 20 }, 1000, 800, 0);
  assert.deepEqual(p, { x: 158, y: 92 });
  assert.equal(H.acRest({ l: 100, t: 100, w: 50, h: 20 }, 1000, 800, 2).x, 158 + 32);
  const edge = H.acRest({ l: 950, t: 0, w: 200, h: 20 }, 1000, 800, 0);
  assert.deepEqual(edge, { x: 988, y: 12 });
});

test('shown rect: off-screen marker with direction, visible part, tiny grows', () => {
  const vw = 1000, vh = 800;
  assert.equal(H.acShown({ l: 10, t: -300, w: 50, h: 20 }, vw, vh).out, 'up');
  assert.equal(H.acShown({ l: 10, t: 2000, w: 50, h: 20 }, vw, vh).out, 'down');
  assert.equal(H.acShown({ l: 2000, t: 10, w: 50, h: 20 }, vw, vh).out, 'right');
  assert.equal(H.acShown({ l: -200, t: 10, w: 50, h: 20 }, vw, vh).out, 'left');
  const m = H.acShown({ l: 10, t: 2000, w: 50, h: 20 }, vw, vh);
  assert.ok(m.t + m.h <= vh && m.w === 40);
  assert.deepEqual(H.acShown({ l: -50, t: 100, w: 2000, h: 50 }, vw, vh), { l: 3, t: 100, w: vw - 6, h: 50, out: '' });
  const tiny = H.acShown({ l: 100, t: 100, w: 2, h: 2 }, vw, vh);
  assert.ok(tiny.w >= 8 && tiny.h >= 8);
});

test('hover hold: the frame stays `hold` s, then the particle; a new op ends it', () => {
  const t = 1_000_000;
  assert.equal(H.acHoldMs(undefined), AC.HOLD * 1000);
  assert.equal(H.acHoldMs(''), AC.HOLD * 1000);
  assert.equal(H.acHoldMs('abc'), AC.HOLD * 1000);
  assert.equal(H.acHoldMs(2.5), 2500);
  assert.equal(H.acHoldMs('10'), 10000);
  assert.equal(H.acHoldMs(0), 0);
  assert.equal(H.acHoldMs(-5), 0);
  assert.equal(H.acHoldMs(999), AC.HOLD_MAX * 1000);
  const s = { endAt: t, holdUntil: t + H.acHoldMs(8) };
  assert.equal(H.acPhase(t + AC.IDLE_MS + 100, s), 'active');  // the usual 1.5 s would already be idle
  assert.equal(H.acPhase(t + 7999, s), 'active');
  assert.equal(H.acPhase(t + 8000, s), 'idle');
  assert.equal(H.acPhase(t + AC.IDLE_MS + 100, { endAt: t, holdUntil: 0 }), 'idle');
});

test('hover aim: the centre of the visible part of the element', () => {
  assert.deepEqual(H.acAim({ l: 100, t: 100, w: 50, h: 20 }, 1000, 800), { x: 125, y: 110 });
  assert.deepEqual(H.acAim({ l: -100, t: 700, w: 300, h: 200 }, 1000, 800), { x: 100, y: 750 });  // partly off screen
  assert.deepEqual(H.acAim({ l: 10, t: 2000, w: 40, h: 20 }, 1000, 800), { x: 30, y: 2010 });  // off screen: its centre
});

test('hover chains: leave / enter only where the pointer really leaves / enters, in browser order', () => {
  // body > nav > li1 > a1, li1 > ul > li2 > a2; paths: the element first, up to (not including) body
  const nav = 'nav', li1 = 'li1', a1 = 'a1', ul = 'ul', li2 = 'li2', a2 = 'a2', main = 'main', btn = 'btn';
  const pA1 = [a1, li1, nav], pA2 = [a2, li2, ul, li1, nav], pBtn = [btn, main];
  assert.deepEqual(H.acHoverChains([], pA1), { leave: [], enter: [nav, li1, a1] });  // from nowhere: outer first
  assert.deepEqual(H.acHoverChains(pA1, []), { leave: [a1, li1, nav], enter: [] });
  assert.deepEqual(H.acHoverChains(pA1, pA2), { leave: [a1], enter: [ul, li2, a2] });  // into the submenu: li1 stays entered
  assert.deepEqual(H.acHoverChains(pA2, pBtn), { leave: [a2, li2, ul, li1, nav], enter: [main, btn] });
  assert.deepEqual(H.acHoverChains(pA1, pA1), { leave: [], enter: [] });
  assert.deepEqual(H.acHoverChains([a2, li2, ul, li1], [li1]), { leave: [a2, li2, ul], enter: [] });  // child → parent
  assert.deepEqual(H.acHoverChains(undefined, undefined), { leave: [], enter: [] });
});

console.log(`${n} tests passed`);
