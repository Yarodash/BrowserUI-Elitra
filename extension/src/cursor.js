import { clip, on, onStop, sleep } from './core.js';
import { api, kvGet } from './rpc.js';

// Every Claude session working in this tab has its own living cursor, so Yarik sees what it does; the session does
// nothing for it. The MCP server stamps each op with `agent: {id, name, hue?}` (session id, folder name, the colour
// the Elitra server gave the session — the same as its console tab; see elitra_link.agent_info), execute() tells the
// cursor whose op runs (acBegin / acEnd), run() calls actionGlow(target, label). States, all from the ops:
//   frame    a rounded frame + caption («имя · клик #7»: the op and the session's step number) around the element
//            acted on; it follows the element (scrolling, moving; clipped by scroll boxes: a marker at the box's
//            edge when the element is scrolled out of its box);
//   hover    op hover (pointing at an element without clicking): the frame with the op's note, a pointer arrow at
//            the point the mouse events aim at and a soft pulse; it stays `hold` s (AC.HOLD) before the particle;
//   slide    the next op is near (≤ AC.MORPH_PX, both on screen: a form's next field): the frame glides there;
//   flight   the next op is farther: the frame collapses into a glowing dot that flies there along a short curve
//            (350-600 ms, ease-in-out) leaving a fading comet trail, then opens into the new frame; a new op during
//            a flight retargets it mid-air, keeping its speed (no stop-and-go when ops come fast);
//   burst    ops of one session less than AC.BURST_MS apart (parallel tool calls): the earlier places stay as small
//            numbered satellites tied to the session's frame by thin flowing threads of its colour; they merge back
//            into it when the burst is over;
//   typing   fill types the value letter by letter (acType: ~60 chars/s, ≤ AC.TYPE_MAX ms a field, long texts
//            speed up); select / check / radio: the caption names the choice with a short pulse;
//   dot      an op without an element (eval, script, upload, navigate): the dot with a ripple;
//   scan     snapshot / text of the whole page: one soft sweep down the viewport, no giant frame;
//   changes  after click / fill / select / check / radio / eval / script the page is watched ~1.8 s
//            (MutationObserver on <body>, batched, tiny / invisible changes, our own hosts and the page's own
//            «noise» — elements that keep changing by themselves: clocks, carousels, tickers — ignored): a region that
//            changed elsewhere gets the cursor with «изменилось» (at most one flight per 400 ms);
//   thinking ~1.5 s without an op: a breathing particle with a turning ring next to the last place and the tag
//            «имя · думает 12 с ✎✎▾» (seconds since the last op, glyphs of the last ops). While the session's turn
//            is still going (the bridge's /agents reads its transcript) it stays; when the turn is over: «готово ✓»
//            for AC.DONE_MS, then gone. Without that signal (an old bridge): gone after ~75 s.
// Each agent: its own colour (agent.hue, else a hash of the id → hue) and name tag; tags of several agents are
// offset. One closed Shadow DOM host under <html> (never in <body>, so never in text / snapshot), in the top layer
// (popover=manual, raised again above a modal <dialog> / popover / fullscreen element opened later),
// pointer-events:none, no focusable parts; animations on transform / translate / opacity (Web Animations API), one
// requestAnimationFrame loop for all cursors (all reads first, then the writes; styles written only when changed).
// prefers-reduced-motion: no flight, slide, float, ripple, sweep or typing, only fades. Hidden during screenshots
// (glowHide). A reload / navigation within the same origin keeps it as a particle (sessionStorage cbCursor). Off
// switch: the badge's «подсветка» (stored as cbGlow): no cursor, fill inserts the value at once.
// agent-cursor:pure:begin  (no DOM here: tests/test_agent_cursor.mjs runs the text between the two markers)
export const AC = {
  FLY_MIN: 350, FLY_MAX: 600, FLY_PX: 0.3,  // flight: 350 ms + 0.3 ms per px, at most 600 ms
  BEND: 0.22, BEND_MAX: 120,                // the curve bulges sideways by 22% of the distance, at most 120 px
  IDLE_MS: 400, FADE_MS: 75000,             // no op for 0.4 s: particle; for 75 s (no turn signal): gone
  BUSY_MAX: 15 * 60000, DONE_MS: 2600,      // the session's turn still going: kept up to 15 min; turn over: «готово» 2.6 s
  TURN_POLL: 1500,                          // ask the bridge for the sessions' turn state every 1.5 s (while a cursor is up)
  WATCH_MS: 1800, FLY_GAP: 400,             // page changes are watched 1.8 s after an op; one flight per 400 ms
  SCAN_MS: 950, TRAIL: 9, TRAIL_LEN: 0.32,  // the read sweep; the comet trail: points, length (share of the path)
  MIN_AREA: 64, NEAR: 24, BIG: 0.6,         // changes: smaller ignored, closer merged, bigger share of the screen = sweep
  NOISE_MS: 20000,                          // an element that changed by itself twice within 20 s is the page's noise
  HUE: 214,                                 // no agent id: the old blue
  HOLD: 4, HOLD_MAX: 30, HOVER_WAIT: 1000,  // hover: the frame stays `hold` s (default / max); changes watched 1 s
  MORPH_PX: 380, MORPH_MIN: 170, MORPH_MAX: 320,  // the frame slides to a place at most 380 px away, in 170-320 ms
  BURST_MS: 700, SAT_MAX: 4,                // ops of one session < 0.7 s apart: one burst; at most 4 satellites
  TYPE_CPS: 60, TYPE_MAX: 1500, TYPE_VISIBLE: 54, TYPE_TAIL: 10,  // typing: ~60 chars/s, ≤1.5 s a field; long texts:
  TYPE_TAIL_MS: 45,                         //   the first 54 chars one by one, the rest in 10 growing chunks 45 ms apart
  DOCK_MS: 400, FLOAT_MS: 900,              // 0.4 s after the op (was 5 s): the particle floats (0.9 s) to the top-right dock
  TIP_MS: 150,                              // the mouse rests on a particle / caption: its card after 150 ms
};
function acHue(id) {  // a stable hue per agent id (FNV-1a)
  if (!id) return AC.HUE;
  let h = 2166136261;
  for (const ch of String(id)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h % 360;
}
function acPickHue(id, used) {  // the id's hue, turned by the golden angle while within 40° of a hue in use
  let h = acHue(id);
  const close = (u) => Math.min(Math.abs(u - h), 360 - Math.abs(u - h)) < 40;
  for (let i = 0; i < 8 && (used || []).some(close); i++) h = Math.round(h + 137.508) % 360;
  return h;
}
// the hue the Elitra server gave the session (agent.hue, also the colour of its console tab), else picked here
function acAgentHue(agent, used) {
  const h = agent && agent.hue !== undefined && agent.hue !== null && agent.hue !== '' ? Number(agent.hue) : NaN;
  return Number.isInteger(h) && h >= 0 && h < 360 ? h : acPickHue(agent && agent.id, used);
}
function acEase(t) { t = Math.min(1, Math.max(0, t)); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
function acEaseOut(t) { t = Math.min(1, Math.max(0, t)); return 1 - Math.pow(1 - t, 3); }
function acDist(a, b) { return Math.hypot(b.x - a.x, b.y - a.y); }
function acFlightMs(a, b) { return Math.round(Math.min(AC.FLY_MAX, AC.FLY_MIN + acDist(a, b) * AC.FLY_PX)); }
function acControl(a, b) {  // the control point of the quadratic curve a → b: off its middle, bulging upwards
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
  const off = Math.min(AC.BEND_MAX, d * AC.BEND) * (dx >= 0 ? -1 : 1);
  return { x: (a.x + b.x) / 2 - (dy / d) * off, y: (a.y + b.y) / 2 + (dx / d) * off };
}
// a flight that starts with speed v (px/ms; a retarget mid-air): the control point keeps that speed at the start of
// an ease-out flight of `ms` (the curve's start derivative 2(c - a)/ms × ease-out'(0) = 3 equals v), at most 0.8 × the
// distance away (no loops); without speed: the usual upward bulge
function acControlV(a, b, v, ms) {
  if (!v || !(Math.hypot(v.x, v.y) > 0.05)) return acControl(a, b);
  let x = v.x * ms / 6, y = v.y * ms / 6;
  const len = Math.hypot(x, y), max = 0.8 * acDist(a, b);
  if (len > max) { x *= max / len; y *= max / len; }
  return { x: a.x + x, y: a.y + y };
}
function acPoint(a, c, b, t) { const u = 1 - t; return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y }; }
function acTrail(a, c, b, p) {  // the comet: AC.TRAIL points from the head (progress p) back along the path
  const out = [];
  for (let i = 0; i < AC.TRAIL; i++) out.push(acPoint(a, c, b, Math.max(0, p - AC.TRAIL_LEN * i / (AC.TRAIL - 1))));
  return out;
}
function acMorphMs(a, b) { return Math.round(Math.min(AC.MORPH_MAX, Math.max(AC.MORPH_MIN, 140 + acDist(a, b) * 0.45))); }
function acLerpRect(a, b, p) {
  return { l: a.l + (b.l - a.l) * p, t: a.t + (b.t - a.t) * p, w: a.w + (b.w - a.w) * p, h: a.h + (b.h - a.h) * p, out: b.out };
}
// s: {busy, endAt, changeAt, holdUntil, turn: 'busy' | 'done' | '', doneAt} → 'active' | 'idle' (the thinking
// particle) | 'done' («готово», then gone) | 'gone'. turn: what the bridge read from the session's transcript
function acPhase(now, s) {
  if (s.busy || now < (s.holdUntil || 0)) return 'active';  // holdUntil: a hover keeps its frame that long
  const quiet = now - Math.max(s.endAt || 0, s.changeAt || 0);
  if (quiet < AC.IDLE_MS) return 'active';
  if (s.turn === 'done') return now - (s.doneAt || now) < AC.DONE_MS ? 'done' : 'gone';
  return quiet < (s.turn === 'busy' ? AC.BUSY_MAX : AC.FADE_MS) ? 'idle' : 'gone';
}
function acAgo(ms) {  // 12 с, 3 мин 05 с
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? s + ' с' : Math.floor(s / 60) + ' мин ' + String(s % 60).padStart(2, '0') + ' с';
}
const AC_GLYPH = { fill: '✎', type: '✎', click: '◉', select: '▾', check: '☑', radio: '◉', hover: '☞', snapshot: '◎', text: '◎',
  scroll: '↕', eval: '⚙', script: '⚙', upload: '⇪', navigate: '➜' };
function acIdleTag(name, phase, quietMs, glyphs) {  // the particle's tag while the session thinks / when it is done
  const who = name ? name + ' · ' : '', g = (glyphs || []).slice(-5).join('');
  if (phase === 'done') return who + 'готово ✓';
  return who + 'думает ' + acAgo(quietMs) + (g ? ' · ' + g : '');
}
function acBurst(now, s) { return !!s.endAt && now - s.endAt < AC.BURST_MS; }  // the next op of a burst (parallel calls)
// when to type the chars of a value of length n: [{k: chars typed after this step, d: ms to wait before it}];
// ~AC.TYPE_CPS chars/s with jitter (rnd: () => 0..1), at most AC.TYPE_MAX ms in all; long texts: the first
// TYPE_VISIBLE chars one by one, the rest in TYPE_TAIL growing chunks
function acTypePlan(n, rnd) {
  const r = typeof rnd === 'function' ? rnd : Math.random, steps = [];
  if (!(n > 0)) return steps;
  const vis = n > AC.TYPE_VISIBLE + AC.TYPE_TAIL ? AC.TYPE_VISIBLE : n;
  for (let k = 1; k <= vis; k++) steps.push({ k, d: k === 1 ? 0 : (1000 / AC.TYPE_CPS) * (0.7 + 0.6 * r()) });
  for (let i = 1, rest = n - vis; rest > 0 && i <= AC.TYPE_TAIL; i++) steps.push({ k: vis + Math.round(rest * (i / AC.TYPE_TAIL) ** 1.6), d: AC.TYPE_TAIL_MS });
  const tot = steps.reduce((a, x) => a + x.d, 0);
  if (tot > AC.TYPE_MAX) for (const x of steps) x.d *= AC.TYPE_MAX / tot;
  return steps.filter((x, i) => i === 0 || x.k > steps[i - 1].k);
}
function acCanFly(now, last) { return now - (last || 0) >= AC.FLY_GAP; }
function acCenter(r) { return { x: r.l + r.w / 2, y: r.t + r.h / 2 }; }
function acArea(r) { return r ? Math.max(0, r.w) * Math.max(0, r.h) : 0; }
function acClip(r, vw, vh) {
  const l = Math.max(0, r.l), t = Math.max(0, r.t), rr = Math.min(vw, r.l + r.w), b = Math.min(vh, r.t + r.h);
  return rr > l && b > t ? { l, t, w: rr - l, h: b - t } : null;
}
function acMeet(a, b) {  // the intersection of two rects, or null
  const l = Math.max(a.l, b.l), t = Math.max(a.t, b.t), r = Math.min(a.l + a.w, b.l + b.w), bo = Math.min(a.t + a.h, b.t + b.h);
  return r > l && bo > t ? { l, t, w: r - l, h: bo - t } : null;
}
function acUnion(a, b) {
  const l = Math.min(a.l, b.l), t = Math.min(a.t, b.t);
  return { l, t, w: Math.max(a.l + a.w, b.l + b.w) - l, h: Math.max(a.t + a.h, b.t + b.h) - t };
}
function acOverlap(a, b) {
  const w = Math.min(a.l + a.w, b.l + b.w) - Math.max(a.l, b.l), h = Math.min(a.t + a.h, b.t + b.h) - Math.max(a.t, b.t);
  return w > 0 && h > 0 ? w * h : 0;
}
function acNear(a, b, g) { return a.l - g < b.l + b.w && b.l - g < a.l + a.w && a.t - g < b.t + b.h && b.t - g < a.t + a.h; }
// changed rects (viewport px) → {rect, idx} of the biggest group of rects close to each other, clipped to the
// viewport (idx: which of `rects`); null when nothing visible is big enough to show
export function acCluster(rects, vw, vh) {
  const groups = [];
  rects.forEach((r0, i) => {
    const r = r0 && acClip(r0, vw, vh);
    if (!r || r.w < 4 || r.h < 4 || acArea(r) < AC.MIN_AREA) return;
    let g = { rect: r, idx: [i] }, k;
    while ((k = groups.findIndex((o) => acNear(o.rect, g.rect, AC.NEAR))) >= 0) {
      g = { rect: acUnion(groups[k].rect, g.rect), idx: groups[k].idx.concat(g.idx) };
      groups.splice(k, 1);
    }
    groups.push(g);
  });
  return groups.reduce((best, g) => (!best || acArea(g.rect) > acArea(best.rect) ? g : best), null);
}
// the change lies on / around a place just shown (the element acted on, the last change): its echo, no flight
export function acEcho(r, places) {
  const n = AC.NEAR;
  return (places || []).some((p) => p && acOverlap(r, { l: p.l - n, t: p.t - n, w: p.w + 2 * n, h: p.h + 2 * n }) >= 0.8 * acArea(r));
}
// noise memory: rec {n, at} of an element that changed outside any op's watch; one more change at `now`
function acNoiseNext(rec, now) {
  if (!rec) return { n: 1, at: now };
  if (now - rec.at < 250) return rec;  // the same burst of mutations
  return { n: now - rec.at < AC.NOISE_MS ? rec.n + 1 : 1, at: now };
}
function acIsNoise(rec, now) { return !!rec && rec.n >= 2 && now - rec.at < AC.NOISE_MS; }
// where a long-thinking particle parks: the top-right corner, one row per agent (slot), its tag to the left; moved
// below / left of our own panels there (obs: rects of the badge, the scripts dock, the Elitra console)
function acDockPos(vw, vh, slot, obs) {
  const k = slot || 0;
  let x = vw - 18, y = 20 + k * 26;
  for (let i = 0; i < 6; i++) {
    const box = { l: x - 230, t: y - 12, w: 244, h: 24 }, o = (obs || []).find((r) => r && acOverlap(box, r) > 0);
    if (!o) break;
    if (o.t + o.h < vh * 0.6) y = o.t + o.h + 16 + k * 26; else x = o.l - 16;
  }
  return { x: Math.min(vw - 12, Math.max(12, x)), y: Math.min(vh - 12, Math.max(12, y)) };
}
function acRest(r, vw, vh, slot) {  // where the particle rests: off the top-right corner of the last place, on screen
  return { x: Math.min(vw - 12, Math.max(12, r.l + r.w + 8 + (slot || 0) * 16)), y: Math.min(vh - 12, Math.max(12, r.t - 8)) };
}
// the rect as drawn: outside the box (the viewport, or `box`: the visible part of the element's scroll boxes) → a
// 40×20 marker at the box's nearest edge (out: up / down / left / right), partly outside → its visible part, tiny
// → at least 8 px
function acShown(r, vw, vh, box) {
  const B = (box && acClip(box, vw, vh)) || { l: 0, t: 0, w: vw, h: vh }, bl = B.l, bt = B.t, br = B.l + B.w, bb = B.t + B.h;
  if (r.l + r.w < bl || r.t + r.h < bt || r.l > br || r.t > bb) {
    const out = r.t + r.h < bt ? 'up' : r.t > bb ? 'down' : r.l > br ? 'right' : 'left';
    return { l: Math.max(bl, Math.min(Math.max(r.l, bl + 6), br - 46)), t: Math.max(bt, Math.min(Math.max(r.t, bt + 6), bb - 26)), w: 40, h: 20, out };
  }
  if (r.w < 8 || r.h < 8) return { l: r.l - 2, t: r.t - 2, w: Math.max(r.w, 8) + 4, h: Math.max(r.h, 8) + 4, out: '' };
  const l = Math.max(r.l, bl + 3), t = Math.max(r.t, bt + 3);
  return { l, t, w: Math.max(8, Math.min(r.l + r.w, br - 3) - l), h: Math.max(8, Math.min(r.t + r.h, bb - 3) - t), out: '' };
}
function acHoldMs(hold) {  // hover's `hold` (seconds; missing / bad: AC.HOLD) → ms, 0..AC.HOLD_MAX s
  const s = hold === undefined || hold === null || hold === '' ? NaN : Number(hold);
  return Math.round(1000 * (Number.isFinite(s) ? Math.min(AC.HOLD_MAX, Math.max(0, s)) : AC.HOLD));
}
export function acAim(r, vw, vh) {  // where the virtual mouse points: the centre of the element's visible part
  return acCenter(acClip(r, vw, vh) || r);
}
// the pointer moves from a to b; aPath / bPath: the element and its ancestors, the element first ([] = from / to
// nothing). leave: the elements that get pointerleave / mouseleave (a's side, inner first); enter: those that get
// pointerenter / mouseenter (b's side, outer first) — what a browser does when a real mouse moves
export function acHoverChains(aPath, bPath) {
  const a = aPath || [], b = bPath || [], inA = new Set(a), inB = new Set(b);
  return { leave: a.filter((e) => !inB.has(e)), enter: b.filter((e) => !inA.has(e)).reverse() };
}
// agent-cursor:pure:end
const AC_FONT = 'system-ui,-apple-system,Segoe UI,sans-serif';
const AC_CSS = [
  '.c{--h:214;--c:hsl(var(--h) 92% 58%);--g:hsl(var(--h) 92% 58% / .5);position:fixed;left:0;top:0;width:0;height:0;pointer-events:none}',
  '.fr,.sat{position:fixed;left:0;top:0;box-sizing:border-box;border:2px solid var(--c);border-radius:7px;opacity:0;',
  'box-shadow:0 0 0 3px hsl(var(--h) 92% 58% / .22),0 0 18px 3px var(--g);will-change:transform,translate,opacity}',
  '.sat{border-width:1.5px;border-style:dashed;box-shadow:0 0 0 2px hsl(var(--h) 92% 58% / .16),0 0 10px 1px var(--g);opacity:.85}',
  '.sat i{position:absolute;right:-7px;top:-7px;min-width:14px;height:14px;border-radius:7px;background:var(--c);color:#fff;',
  'font:700 9px/14px ' + AC_FONT + ';font-style:normal;text-align:center;box-shadow:0 0 0 1.5px #fff}',
  '.lb{position:absolute;left:-2px;bottom:100%;margin-bottom:4px;white-space:nowrap;font:600 11px/1.35 ' + AC_FONT + ';color:#fff;',
  'background:hsl(var(--h) 80% 34%);padding:1px 6px;border-radius:4px;box-shadow:0 0 0 1px rgba(255,255,255,.55),0 1px 4px rgba(0,0,0,.35)}',
  '.lb.u{bottom:auto;top:100%;margin:4px 0 0}',
  '.lb b{font-weight:500;opacity:.85;margin-right:5px}.lb i{font-style:normal;font-weight:500;opacity:.7;margin-left:5px}',
  '.pu{position:absolute;inset:-2px;border:2px solid var(--c);border-radius:8px;opacity:0}',
  '.hd{position:fixed;left:0;top:0;width:0;height:0;opacity:0;transition:opacity .25s ease;will-change:transform,opacity}',
  '.hd.fly,.hd.dot,.hd.done{opacity:1}.hd.idle{opacity:.9}',
  '.pt{position:absolute;left:-6px;top:-6px;width:12px;height:12px;border-radius:50%;',
  'background:radial-gradient(circle,#fff 0 22%,var(--c) 52%,hsl(var(--h) 92% 58% / 0) 74%);box-shadow:0 0 0 1px rgba(255,255,255,.35),0 0 14px 4px var(--g)}',
  '.hd.idle .pt{animation:acf 3.4s ease-in-out infinite}',
  '.ob{position:absolute;left:-11px;top:-11px;width:22px;height:22px;box-sizing:border-box;border-radius:50%;opacity:0;',
  'border:1.5px solid hsl(var(--h) 92% 62% / .9);border-right-color:transparent;border-bottom-color:transparent;transition:opacity .3s ease}',
  '.hd.idle .ob{opacity:1;animation:acr 1.4s linear infinite}',
  '.rp{position:absolute;left:-9px;top:-9px;width:18px;height:18px;box-sizing:border-box;border:2px solid var(--c);border-radius:50%;opacity:0}',
  '.nm{position:absolute;left:15px;top:-8px;white-space:nowrap;font:600 10px/1.3 ' + AC_FONT + ';color:#fff;',
  'background:hsl(var(--h) 70% 26%);padding:0 5px;border-radius:3px;opacity:0;transition:opacity .25s ease;box-shadow:0 0 0 1px rgba(255,255,255,.5)}',
  '.nm.l{left:auto;right:15px}.hd.dot .nm,.hd.idle .nm,.hd.done .nm{opacity:1}.nm:empty{display:none}',
  '.tr,.tt{position:fixed;left:0;top:0;width:100vw;height:100vh;overflow:visible;opacity:0}',
  '.tr line{stroke:var(--c);stroke-linecap:round}',
  '.tt{opacity:1}.tt path{fill:none;stroke:var(--c);stroke-width:1.5;stroke-opacity:.75;stroke-dasharray:5 5;stroke-linecap:round;animation:acd .6s linear infinite}',
  '.sc{position:fixed;left:0;top:0;width:100vw;height:84px;opacity:0;',
  'background:linear-gradient(hsl(var(--h) 92% 60% / 0),hsl(var(--h) 92% 60% / .16));',
  'border-bottom:2px solid hsl(var(--h) 92% 60% / .75);box-shadow:0 6px 16px -6px var(--g)}',
  '.sc.rm{left:3px;top:3px;width:calc(100vw - 6px);height:calc(100vh - 6px);box-sizing:border-box;background:none;',
  'border:2px solid hsl(var(--h) 92% 60% / .6);border-radius:8px;box-shadow:none}',
  '.fr.hv{border-radius:9px}',
  '.fr.hv::before{content:"";position:absolute;inset:-2px;border-radius:9px;animation:acpu 1.8s ease-out infinite}',
  '.ar{position:absolute;left:50%;top:50%;width:16px;height:22px;display:none;overflow:visible;filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))}',
  '.fr.hv .ar{display:block}.ar path{fill:var(--c);stroke:#fff;stroke-width:1.4;stroke-linejoin:round}',
  '@keyframes acpu{0%{box-shadow:0 0 0 0 hsl(var(--h) 92% 58% / .55)}100%{box-shadow:0 0 0 12px hsl(var(--h) 92% 58% / 0)}}',
  '@keyframes acf{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(0,-4px) scale(1.22)}}',
  '@keyframes acr{to{transform:rotate(360deg)}}@keyframes acd{to{stroke-dashoffset:-10}}',
  '.uf{position:fixed;left:-4px;top:-4px;width:8px;height:8px;border-radius:50%;background:#fff;opacity:0;will-change:transform,opacity;',
  'box-shadow:0 0 0 1.5px rgba(40,44,52,.45),0 0 8px 2px rgba(255,255,255,.85)}',
  '.gh{position:fixed;left:-8px;top:-8px;width:16px;height:16px;box-sizing:border-box;border-radius:50%;border:2px solid var(--c);opacity:0;',
  'box-shadow:0 0 10px 2px var(--g)}',
  '.tip{position:fixed;left:0;top:0;max-width:340px;padding:7px 10px 8px;border-radius:9px;background:rgba(22,24,30,.95);color:#eef1f6;',
  'font:12px/1.4 ' + AC_FONT + ';border:1px solid hsl(var(--h) 92% 58% / .85);box-shadow:0 8px 24px rgba(0,0,0,.35);opacity:0;',
  'transition:opacity .15s ease;white-space:normal;overflow-wrap:anywhere}',
  '.tip.on{opacity:1}.tip b{display:flex;align-items:center;gap:6px;font-weight:600;color:#fff}',
  '.tip b::before{content:"";flex:none;width:9px;height:9px;border-radius:50%;background:var(--c);box-shadow:0 0 6px var(--g)}',
  '.tip div{color:#c9d1dc;margin-top:3px}.tip .tk{color:#fff;margin-top:5px}',
  '@media (prefers-reduced-motion:reduce){.hd.idle .pt,.hd.idle .ob,.tt path{animation:none}.hd,.nm,.ob{transition:none}.fr.hv::before{animation:none}}',
].join('');
const AC_KEY = 'cbCursor';                                    // sessionStorage: the particles across a reload
const AC_SKIP = '[data-cb-glow],[data-cb-badge],[data-cb-scripts]';  // our own hosts: never «изменилось»
const AC_TAGS = /^(SCRIPT|STYLE|LINK|META|NOSCRIPT|TEMPLATE|BR)$/;
const AC_CHANGE_OPS = /^(click|fill|type|select|check|radio|eval|script)$/;
const AC_ARROWS = { up: '↑ ', down: '↓ ', left: '← ', right: '→ ' };
const SVGNS = 'http://www.w3.org/2000/svg';
const acCursors = new Map();  // agent id ('' = an op without the agent field) → its cursor
let acHost = null, acRoot = null, acCur = null, acRaf = 0, acTimer = 0, acDirty = false, glowHidden = false;
let acObs = null, acObsOn = false, acW = null, acOp = null;  // one MutationObserver: an op's changes (acOp while it runs, then
// the watch acW {c, els, flushT, stopT, dead}), between ops the page's own noise
const acNoise = new WeakMap();  // element → {n, at}: it changed by itself (see acNoiseNext)
let acTopSig = '', acTurnAt = 0, acTurnBusy = false, acTurnOff = false;
export const glowOn = () => { return kvGet('glow') !== false; };
export const acReduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
const acVw = () => document.documentElement.clientWidth, acVh = () => document.documentElement.clientHeight;
function acEnsureHost() {
  const de = document.documentElement;
  if (!de) return false;
  if (!acHost) {
    acHost = document.createElement('div');
    acHost.setAttribute('data-cb-glow', '');
    acHost.setAttribute('popover', 'manual');  // the top layer: above modal dialogs, popovers and max z-index overlays
    acHost.style.cssText = 'all:initial;position:fixed;left:0;top:0;width:0;height:0;margin:0;padding:0;border:0;overflow:visible;'
      + 'background:transparent;z-index:2147483646;pointer-events:none;will-change:transform;';  // own compositing layer: our moving parts never re-raster the page under them
    acRoot = acHost.attachShadow({ mode: 'closed' });
    const st = document.createElement('style'); st.textContent = AC_CSS; acRoot.appendChild(st);
    const moved = () => { acDirty = true; acLoop(); };
    on(window, 'scroll', moved, { capture: true, passive: true });  // capture: inner scrollers too
    on(window, 'resize', moved, { passive: true });
    on(document, 'toggle', () => acTop(), { capture: true, passive: true });  // a popover opened
    on(document, 'fullscreenchange', () => acTop(), { passive: true });
    on(document, 'pointermove', acOnPtr, { capture: true, passive: true });  // the card (acHit); never blocks
    on(document, 'pointerout', (e) => { if (!e.relatedTarget) { acPtr = null; acTipFor(null); } }, { capture: true, passive: true });
  }
  if (acHost.parentNode !== de) { de.appendChild(acHost); acTopSig = ''; }
  acHost.style.visibility = glowHidden ? 'hidden' : '';
  acTop();
  return true;
}
function acTop() {  // keep the host above a modal <dialog>, popover or fullscreen element opened after it
  if (!acHost || typeof acHost.showPopover !== 'function' || !acHost.isConnected) return;
  let sig = '';
  try {
    const o = [...document.querySelectorAll(':modal, :popover-open')].filter((e) => e !== acHost);
    sig = o.length + ':' + (o.length ? o[o.length - 1].tagName + (o[o.length - 1].id || '') : '') + (document.fullscreenElement ? ':f' : '');
    const open = acHost.matches(':popover-open');
    if (open && sig === acTopSig) return;
    acTopSig = sig;
    if (open && (o.length || document.fullscreenElement)) acHost.hidePopover();
    if (!acHost.matches(':popover-open')) acHost.showPopover();
  } catch (e) { /* no popover support: z-index only */ }
}
function acMake(id, name, hue) {
  const mk = (cls, parent, tag) => { const e = document.createElement(tag || 'div'); e.className = cls; parent.appendChild(e); return e; };
  const root = document.createElement('div');
  root.className = 'c';
  root.style.setProperty('--h', String(hue));
  const tr = document.createElementNS(SVGNS, 'svg'), tt = document.createElementNS(SVGNS, 'svg');
  tr.setAttribute('class', 'tr'); tt.setAttribute('class', 'tt');
  const lines = [];
  for (let i = 0; i < AC.TRAIL - 1; i++) {  // the comet: thick and bright at the head, thin and faint at the tail
    const l = document.createElementNS(SVGNS, 'line'), k = 1 - i / (AC.TRAIL - 1);
    l.setAttribute('stroke-width', String(1 + 4 * k));
    l.setAttribute('stroke-opacity', String(0.08 + 0.7 * k));
    tr.appendChild(l); lines.push(l);
  }
  root.appendChild(tt); root.appendChild(tr);
  const fr = mk('fr', root), lb = mk('lb', fr), pu = mk('pu', fr), hd = mk('hd', root), rp = mk('rp', hd), ob = mk('ob', hd), pt = mk('pt', hd), nm = mk('nm', hd);
  const ar = document.createElementNS(SVGNS, 'svg'), ap = document.createElementNS(SVGNS, 'path');  // hover: a mouse pointer
  ar.setAttribute('class', 'ar'); ar.setAttribute('viewBox', '0 0 16 22');
  ap.setAttribute('d', 'M1 1V17.5L5.2 13.6L8.1 20.4L11 19.2L8.2 12.6H14Z');  // its tip (1,1) is the aim point
  ar.style.margin = '-1px 0 0 -1px';
  ar.appendChild(ap); fr.appendChild(ar);
  acRoot.appendChild(root);
  return { id, name, hue, root, tr, tt, lines, fr, lb, pu, hd, rp, ob, pt, nm, state: 'off', target: null, rect: null, shown: null, acts: [],
    label: '', pos: null, vel: null, posAt: 0, busy: false, endAt: 0, changeAt: 0, holdUntil: 0, lastFlyAt: 0, fl: null, mv: null,
    slot: 0, lbKey: '', frKey: '', clips: null, sats: [], steps: 0, glyphs: [], turn: '', doneAt: 0, tagAt: -1, docked: false,
    task: '', title: '', tip: null };
}
function acSlots() {  // several agents: name tags and captions offset by the agent's slot
  let i = 0;
  for (const c of acCursors.values()) { c.slot = i++; c.nm.style.top = (c.docked ? -8 : c.slot * 15 - 8) + 'px'; c.lbKey = ''; }
}
function acFor(agent) {
  const id = String((agent && agent.id) || ''), name = String((agent && agent.name) || '').slice(0, 40);
  let c = acCursors.get(id);
  if (!c) { c = acMake(id, name, acAgentHue(agent, [...acCursors.values()].map((o) => o.hue))); acCursors.set(id, c); acSlots(); }
  else {
    if (name && name !== c.name) { c.name = name; c.lbKey = ''; }
    const h = agent && Number.isInteger(Number(agent.hue)) && agent.hue !== '' && agent.hue !== null ? Number(agent.hue) : null;
    if (h !== null && h >= 0 && h < 360 && h !== c.hue) { c.hue = h; c.root.style.setProperty('--h', String(h)); }
    if (!c.root.isConnected) acRoot.appendChild(c.root);
  }
  if (!acTimer) acTimer = setInterval(acTick, 250);
  acObserve();
  return c;
}
// the scroll boxes around an element (ancestors that clip it), found once per target
function acClipsOf(el) {
  const out = [];
  if (!el || Array.isArray(el) || el.nodeType !== 1) return out;
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') out.push(p);
    if (cs.position === 'fixed') break;
    if (out.length >= 6) break;
  }
  return out;
}
function acBoxOf(clips) {  // the visible part of the scroll boxes, or null (no box: the viewport)
  let box = null;
  for (const p of clips || []) {
    if (!p.isConnected) continue;
    const b = p.getBoundingClientRect(), r = { l: b.left, t: b.top, w: b.width, h: b.height };
    box = box ? (acMeet(box, r) || { l: r.l, t: r.t, w: 0, h: 0 }) : r;
  }
  return box;
}
export function acRectOf(t) {  // an element or a list of them → their box in the viewport now, or null
  if (!t) return null;
  let r = null;
  for (const e of Array.isArray(t) ? t : [t]) {
    if (!e || !e.isConnected) continue;
    const b = e.getBoundingClientRect();
    if (!b.width && !b.height) continue;
    const x = { l: b.left, t: b.top, w: b.width, h: b.height };
    r = r ? acUnion(r, x) : x;
  }
  return r;
}
const acSame = (a, b) => a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((e, i) => e === b[i]));
function acLabel(c) {  // the frame's caption «name · action #step» (an arrow while the place is off screen), above or under
  const s = c.shown, arrow = (s && AC_ARROWS[s.out]) || '';
  const under = !s || s.t < 26 + c.slot * 18;
  const key = [arrow, c.name, c.label, under, c.slot, c.steps].join('|');
  if (key === c.lbKey) return;
  c.lbKey = key;
  c.lb.className = under ? 'lb u' : 'lb';
  c.lb.style.marginBottom = under ? '' : (4 + c.slot * 18) + 'px';
  c.lb.style.marginTop = under ? (4 + c.slot * 18) + 'px' : '';
  c.lb.replaceChildren();
  if (c.name) { const b = document.createElement('b'); b.textContent = c.name + ' ·'; c.lb.appendChild(b); }
  c.lb.append(arrow + c.label);
  if (c.steps > 1) { const i = document.createElement('i'); i.textContent = '#' + c.steps; c.lb.appendChild(i); }
}
function acDraw(el, s, key0) {  // put a frame / satellite on the shown rect s; returns the style key (written only when changed)
  const key = Math.round(s.l * 2) + ',' + Math.round(s.t * 2) + ',' + Math.round(s.w * 2) + ',' + Math.round(s.h * 2);
  if (key === key0) return key;
  const st = el.style;
  st.translate = (s.l - 3).toFixed(1) + 'px ' + (s.t - 3).toFixed(1) + 'px';
  st.width = (s.w + 6).toFixed(1) + 'px'; st.height = (s.h + 6).toFixed(1) + 'px';
  return key;
}
// measure (reads only): the target's rect and its shown rect now
function acMeasure(c, vw, vh) {
  const r = acRectOf(c.target);
  if (r) c.rect = r;
  c.box = c.clips && c.clips.length ? acBoxOf(c.clips) : null;
  for (const s of c.sats) { const sr = acRectOf(s.el); if (sr) s.rect = sr; s.box = s.clips.length ? acBoxOf(s.clips) : null; }
  return !!c.rect;
}
function acPlace(c, now, vw, vh) {  // the frame on its target now (follows scrolling, resizing, moving); writes only
  if (!c.rect) return;
  let s = acShown(c.rect, vw, vh, c.box);
  if (c.mv) {  // sliding from the previous place
    const p = acEaseOut((now - c.mv.t0) / c.mv.ms);
    if (p >= 1) c.mv = null; else s = acLerpRect(c.mv.from, s, p);
  }
  c.shown = s;
  c.frKey = acDraw(c.fr, s, c.frKey);
  acLabel(c);
}
function acSatsPlace(c, vw, vh) {  // satellites on their elements, threads from the session's frame / dot to each
  if (!c.sats.length) return;
  const h = c.state === 'frame' && c.shown ? acCenter(c.shown) : c.pos;
  for (const s of c.sats) {
    if (!s.rect) continue;
    s.shown = acShown(s.rect, vw, vh, s.box);
    s.key = acDraw(s.fr, s.shown, s.key);
    if (!h) continue;
    const b = acCenter(s.shown), k = acControl(h, b);
    const d = `M${h.x.toFixed(1)} ${h.y.toFixed(1)}Q${k.x.toFixed(1)} ${k.y.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
    if (d !== s.d) { s.d = d; s.path.setAttribute('d', d); }
  }
}
function acHeadAt(c, p) {
  const now = performance.now();
  if (c.pos && now - c.posAt > 1 && now - c.posAt < 80) c.vel = { x: (p.x - c.pos.x) / (now - c.posAt), y: (p.y - c.pos.y) / (now - c.posAt) };
  else c.vel = null;
  c.pos = p; c.posAt = now;
  c.hd.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`;
}
function acHeadMode(c, mode, tag) {  // '' (hidden) | fly | dot | idle | done; tag: the text next to the dot
  const cls = 'hd' + (mode ? ' ' + mode : '');
  if (c.hd.className !== cls) c.hd.className = cls;
  const t = tag || '';
  if (c.nm.textContent !== t) c.nm.textContent = t;
  const nc = c.pos && c.pos.x > acVw() - 200 ? 'nm l' : 'nm';  // near the right edge: the tag on the left
  if (c.nm.className !== nc) c.nm.className = nc;
}
function acShrink(el, s, to, ms) {  // a frame / satellite (a copy, so the original is free at once) shrinks into `to`
  const g = el.cloneNode(true);
  g.style.opacity = '0';
  g.style.transformOrigin = to ? `${to.x - (s.l - 3)}px ${to.y - (s.t - 3)}px` : '50% 50%';
  el.parentNode.appendChild(g);
  const a = acReduced()
    ? g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 })
    : g.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.04)', opacity: 0 }], { duration: ms || 200, easing: 'cubic-bezier(.5,0,.75,0)' });
  const rm = () => g.remove();
  a.onfinish = rm; a.oncancel = rm;
}
function acCollapse(c, to) {  // the frame shrinks into the dot at `to`
  if (c.fr.style.opacity !== '1' || !c.shown) return;
  c.fr.style.opacity = '0';
  c.mv = null;
  acShrink(c.fr, c.shown, to);
}
function acOpen(c) {  // the frame opens out of the dot (a slight overshoot)
  c.fr.style.opacity = '1';
  c.fr.style.transformOrigin = '50% 50%';
  c.fr.getAnimations().forEach((a) => a.cancel());
  if (acReduced()) c.fr.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
  else c.fr.animate([{ transform: 'scale(.06)', opacity: 0.4 }, { transform: 'scale(1)', opacity: 1 }], { duration: 240, easing: 'cubic-bezier(.2,.9,.25,1.15)' });
}
function acPulse(c) {  // a short ring around the frame: the choice is made (select / check / radio)
  if (acReduced() || c.fr.style.opacity !== '1') return;
  c.pu.animate([{ transform: 'scale(1)', opacity: 0.9 }, { transform: 'scale(1.08, 1.25)', opacity: 0 }], { duration: 480, easing: 'ease-out' });
}
function acLand(c) { acHeadMode(c, ''); acMeasure(c); acPlace(c, performance.now(), acVw(), acVh()); acOpen(c); c.state = 'frame'; acLoop(); }
function acTrailOff(c) {
  if (c.tr.style.opacity !== '1') return;
  c.tr.style.opacity = '0';
  c.tr.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280, easing: 'ease-out' });
}
// the dot flies from `from` to the centre of the target (homing: it follows a moving target); v: its speed when a
// flight is retargeted mid-air (then an ease-out flight that starts with that speed)
function acFly(c, from, v) {
  const ms = acFlightMs(from, acCenter(c.shown));
  c.fl = { a: from, t0: performance.now(), ms, v: v || null };
  acHeadAt(c, from);
  acHeadMode(c, 'fly', '');
  c.tr.getAnimations().forEach((a) => a.cancel());
  c.tr.style.opacity = '1';
  c.state = 'fly';
  acLoop();
}
function acFlyStep(c, now, vw, vh) {
  const f = c.fl;
  if (f.float) {  // the thinking particle floats to the dock (no trail, it stays a particle)
    const raw = (now - f.t0) / f.ms;
    acHeadAt(c, raw >= 1 ? f.to : acPoint(f.a, acControl(f.a, f.to), f.to, acEase(raw)));
    if (raw >= 1) c.fl = null;
    return;
  }
  const b = acCenter(acShown(c.rect, vw, vh, c.box)), raw = (now - f.t0) / f.ms;
  const ctl = f.v ? acControlV(f.a, b, f.v, f.ms) : acControl(f.a, b), p = f.v ? acEaseOut(raw) : acEase(raw);
  acHeadAt(c, acPoint(f.a, ctl, b, p));
  const pts = acTrail(f.a, ctl, b, p);
  c.lines.forEach((l, i) => {
    l.setAttribute('x1', pts[i].x.toFixed(1)); l.setAttribute('y1', pts[i].y.toFixed(1));
    l.setAttribute('x2', pts[i + 1].x.toFixed(1)); l.setAttribute('y2', pts[i + 1].y.toFixed(1));
  });
  if (raw >= 1) { c.fl = null; acTrailOff(c); acLand(c); }
}
function acSatellite(c) {  // a burst: the current frame stays on its element as a numbered satellite, tied by a thread
  if (c.state !== 'frame' || !c.target || !c.shown || c.shown.out || c.fr.style.opacity !== '1') return false;
  if (c.sats.length >= AC.SAT_MAX) acMerge(c, c.sats.shift());
  const fr = document.createElement('div'), n = document.createElement('i'), path = document.createElementNS(SVGNS, 'path');
  fr.className = 'sat';
  n.textContent = String(c.sats.length + 1);
  fr.appendChild(n);
  c.root.insertBefore(fr, c.fr);
  c.tt.appendChild(path);
  const s = { el: c.target, clips: c.clips || [], rect: c.rect, box: c.box, fr, path, key: '', d: '', shown: null };
  c.sats.push(s);
  acSatsPlace(c, acVw(), acVh());
  return true;
}
function acMerge(c, s) {  // a satellite flows back into the session's frame / dot
  if (!s) return;
  const to = c.state === 'frame' && c.shown ? acCenter(c.shown) : c.pos;
  if (s.shown) acShrink(s.fr, s.shown, to, 260);
  s.fr.remove(); s.path.remove();
}
function acMergeAll(c) { while (c.sats.length) acMerge(c, c.sats.shift()); }
// show `target` (an element or a list): blink, slide, fly there, or just appear; mode 'hover': the pointing look
// (.fr.hv); op: an op's own place (a burst keeps the previous place as a satellite), else a change
function acUndock(c) {
  if (c.fl && c.fl.float) c.fl = null;
  if (c.docked) { c.docked = false; c.nm.style.top = (c.slot * 15 - 8) + 'px'; }
}
function acGo(c, target, label, mode, op) {
  const r = acRectOf(target);
  if (!r) return acPing(c, label);
  acUndock(c);
  const now = Date.now(), prev = c.state, same = prev === 'frame' && acSame(c.target, target);
  const burst = op && !same && acBurst(now, c) && acSatellite(c);
  if (op && !burst && !same) acMergeAll(c);
  const from = prev === 'frame' && c.shown ? acCenter(c.shown) : prev !== 'off' ? c.pos : null;
  const old = prev === 'frame' && c.shown && !c.shown.out && !burst ? Object.assign({}, c.shown) : null;
  c.target = target; c.rect = r; c.label = String(label || ''); c.lastFlyAt = now; c.lbKey = '';
  c.clips = acClipsOf(target); c.box = acBoxOf(c.clips);
  if (same) {  // the same place again
    c.fr.classList.toggle('hv', mode === 'hover');
    acPlace(c, performance.now(), acVw(), acVh()); c.fr.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 220 });
    return;
  }
  const vw = acVw(), vh = acVh(), to = acShown(r, vw, vh, c.box);
  if (old && !to.out && !acReduced() && acDist(acCenter(old), acCenter(to)) <= AC.MORPH_PX) {  // near: the frame slides
    c.fr.classList.toggle('hv', mode === 'hover');
    c.mv = { from: old, t0: performance.now(), ms: acMorphMs(acCenter(old), acCenter(to)) };
    c.fl = null; acTrailOff(c);
    acLoop();
    return;
  }
  if (prev === 'frame' && !burst) acCollapse(c, from);  // the old frame (its own look) collapses as a copy
  else if (burst) c.fr.style.opacity = '0';
  c.fr.classList.toggle('hv', mode === 'hover');
  c.mv = null;
  const v = prev === 'fly' && c.fl ? c.vel : null;  // a flight in progress: the new one starts where the dot is, at its speed
  c.fl = null;
  c.shown = to;
  if (!from || acReduced() || acDist(from, acCenter(c.shown)) < 6) { acTrailOff(c); acLand(c); return; }
  acFly(c, from, v);
}
function acPing(c, label) {  // an op without an element: the dot shows it where it is (or top right) with a ripple
  const vw = acVw(), vh = acVh();
  acUndock(c);
  let p = c.state === 'frame' && c.shown ? acRest(c.shown, vw, vh, c.slot) : c.pos;
  if (c.state === 'frame') acCollapse(c, p);
  if (!p) p = { x: vw - 40 - c.slot * 16, y: 40 };
  c.fl = null; acTrailOff(c);
  c.label = String(label || ''); c.state = 'dot';
  acHeadAt(c, { x: Math.min(vw - 12, Math.max(12, p.x)), y: Math.min(vh - 12, Math.max(12, p.y)) });
  acHeadMode(c, 'dot', (c.name ? c.name + ' · ' : '') + c.label);
  if (!acReduced()) c.rp.animate([{ transform: 'scale(.5)', opacity: 0.9 }, { transform: 'scale(2.6)', opacity: 0 }], { duration: 700, easing: 'ease-out' });
  acLoop();
}
function acScan(c, label) {  // reading the whole page: one soft sweep down the viewport (reduced motion: an outline fades)
  acPing(c, label);
  for (const old of c.root.querySelectorAll('.sc')) old.remove();
  const sc = document.createElement('div'), still = acReduced();
  sc.className = still ? 'sc rm' : 'sc';
  c.root.appendChild(sc);
  const a = still
    ? sc.animate([{ opacity: 0 }, { opacity: 1 }, { opacity: 0 }], { duration: 700 })
    : sc.animate([{ transform: 'translateY(-84px)', opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.8 },
      { transform: `translateY(${acVh()}px)`, opacity: 0 }], { duration: AC.SCAN_MS, easing: 'cubic-bezier(.45,0,.55,1)' });
  const rm = () => sc.remove();
  a.onfinish = rm; a.oncancel = rm;
}
function acIdlePos(c) {
  const vw = acVw(), vh = acVh(), r = acRectOf(c.target) || (c.state === 'frame' ? c.rect : null);
  return r ? acRest(acShown(r, vw, vh, c.box), vw, vh, c.slot) : (c.pos || { x: vw - 40 - c.slot * 16, y: 40 });
}
function acIdle(c) {  // thinking: a small breathing particle with a turning ring next to the last place
  const p = acIdlePos(c);
  acUndock(c);
  acMergeAll(c);
  if (c.state === 'frame') acCollapse(c, p);
  c.fl = null; c.mv = null; acTrailOff(c);
  c.state = 'idle';
  acHeadAt(c, p);
  c.tagAt = -1;
  acIdleTagNow(c, Date.now(), 'idle');
}
function acIdleTagNow(c, now, phase) {  // the live tag: «имя · думает 12 с · ✎✎▾» (once a second) / «готово ✓»
  const q = now - Math.max(c.endAt || 0, c.changeAt || 0), sec = phase === 'done' ? -2 : Math.floor(q / 1000);
  if (sec === c.tagAt) return;
  c.tagAt = sec;
  acHeadMode(c, phase === 'done' ? 'done' : 'idle', acIdleTag(c.name, phase, q, c.glyphs));
}
function acDone(c) {  // the session's turn is over: «готово ✓» with a last ripple, then gone (acTick)
  if (c.state === 'frame') acCollapse(c, acIdlePos(c));
  acMergeAll(c);
  c.fl = null; c.mv = null; acTrailOff(c);
  if (c.state !== 'idle') acHeadAt(c, acIdlePos(c));
  c.state = 'done';
  acIdleTagNow(c, Date.now(), 'done');
  if (!acReduced()) c.rp.animate([{ transform: 'scale(.6)', opacity: 0.9 }, { transform: 'scale(2.2)', opacity: 0 }], { duration: 650, easing: 'ease-out' });
}
// the docks' obstacles: our own panels in the top-right area
const AC_OBST = '[data-cb-badge],[data-cb-scripts],#elitra-root,#elitra-console';
function acObstacles() {
  const out = [];
  try {
    for (const e of document.querySelectorAll(AC_OBST)) {
      const b = e.getBoundingClientRect();
      if (b.width > 0 && b.height > 0) out.push({ l: b.left, t: b.top, w: b.width, h: b.height });
    }
  } catch (e) { /* ignore */ }
  return out;
}
function acDock(c) {  // a long think: the particle floats to the top-right dock, out of the page's way
  const to = acDockPos(acVw(), acVh(), c.slot, acObstacles());
  c.docked = true;
  c.nm.style.top = '-8px';
  if (!c.pos || acReduced()) { acHeadAt(c, to); c.hd.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 }); return; }
  c.fl = { a: c.pos, to, t0: performance.now(), ms: AC.FLOAT_MS, float: true };
  acLoop();
}
function acPlaceIdle(c) {
  if (c.fl) return;
  const vw = acVw(), vh = acVh();
  if (c.docked) {
    const to = acDockPos(vw, vh, c.slot, acObstacles());
    if (!c.pos || acDist(c.pos, to) > 1) acHeadAt(c, to);
    return;
  }
  const r = acRectOf(c.target);
  if (!r) return;
  acHeadAt(c, acRest(acShown(r, vw, vh, c.clips && c.clips.length ? acBoxOf(c.clips) : null), vw, vh, c.slot));
}
function acGone(c) {
  if (acTipC === c) acTipFor(null);
  c.state = 'off';
  acMergeAll(c);
  acHeadMode(c, '');
  c.fr.style.opacity = '0';
  acCursors.delete(c.id);
  acSlots();
  setTimeout(() => c.root.remove(), 400);
}
function acFrame(now) {  // one rAF loop for all cursors: flights, slides, frames following their element, satellites
  acRaf = 0;
  if (glowHidden) return;
  let more = false;
  const vw = acVw(), vh = acVh(), list = [...acCursors.values()];
  for (const c of list) {  // reads first …
    c.live = (c.state === 'fly' && c.fl) || c.state === 'frame' || c.sats.length > 0;
    if (c.live) acMeasure(c, vw, vh);
  }
  for (const c of list) {  // … then the writes
    if (c.fl && c.fl.float) { acFlyStep(c, now, vw, vh); more = true; }
    else if (c.state === 'fly' && c.fl) { if (c.rect) acFlyStep(c, now, vw, vh); more = true; }
    else if (c.state === 'frame') { acPlace(c, now, vw, vh); more = true; }
    else if ((c.state === 'idle' || c.state === 'done') && acDirty) acPlaceIdle(c);
    if (c.sats.length) { acSatsPlace(c, vw, vh); more = true; }
  }
  acDirty = false;
  if (more) acRaf = requestAnimationFrame(acFrame);
}
function acLoop() { if (!acRaf && acCursors.size && !glowHidden) acRaf = requestAnimationFrame(acFrame); }
function acTick() {  // every 250 ms while a cursor exists: frame → particle → «готово» → gone; the live tag; the top layer
  if (!glowOn()) { acClear(); return; }
  const now = Date.now();
  for (const c of [...acCursors.values()]) {
    const ph = acPhase(now, c);
    if (ph === 'gone') acGone(c);
    else if (ph === 'done' && c.state !== 'done') acDone(c);
    else if (ph === 'idle' && (c.state === 'frame' || c.state === 'dot' || c.state === 'done')) acIdle(c);
    else if (c.state === 'idle') {
      if (!c.docked && !c.fl && now - Math.max(c.endAt || 0, c.changeAt || 0) >= AC.DOCK_MS) acDock(c);
      else acPlaceIdle(c);
      acIdleTagNow(c, now, 'idle');
    }
    if (c === acTipC && c.tip) acTipFill(c);
  }
  if (acCursors.size) { acTop(); acTurnPoll(now); }
  else { clearInterval(acTimer); acTimer = 0; acObsOff(); }
}
// the sessions' turn state (the bridge reads their transcripts): still working → the particle stays; over → «готово»
function acTurnPoll(now) {
  if (acTurnOff || acTurnBusy || now - acTurnAt < AC.TURN_POLL || typeof api !== 'function') return;
  const list = [...acCursors.values()].filter((c) => c.id && c.state !== 'off');
  if (!list.length) return;
  acTurnAt = now; acTurnBusy = true;
  api('GET', '/agents?ids=' + encodeURIComponent(list.map((c) => c.id).join(',')), null, 5000).then((r) => {
    acTurnBusy = false;
    const all = (r && r.agents) || {};
    for (const c of list) {
      const t = all[c.id];
      if (!t || acCursors.get(c.id) !== c) continue;
      if (typeof t.task === 'string') c.task = t.task.slice(0, 300);
      if (typeof t.label === 'string') c.title = t.label.slice(0, 60);
      if (t.turn === 'done' && Number(t.at) * 1000 >= Math.max(c.endAt, c.changeAt) - 2000) {
        if (c.turn !== 'done' && !c.busy) { c.turn = 'done'; c.doneAt = Date.now(); }
      } else c.turn = t.turn === 'busy' ? 'busy' : '';
    }
  }, () => { acTurnBusy = false; });
}
onStop(() => { acClear(); if (acHost) acHost.remove(); acHost = null; });
function acClear() {
  acUnwatch(false);
  for (const c of acCursors.values()) c.root.remove();
  acCursors.clear();
  clearInterval(acTimer); acTimer = 0;
  if (acRaf) cancelAnimationFrame(acRaf);
  acRaf = 0;
  acObsOff();
}
// ---- page changes after an op; between ops the same observer learns the page's own noise
export const AC_MUT = { subtree: true, childList: true, characterData: true, attributes: true,
  attributeFilter: ['class', 'style', 'hidden', 'open', 'aria-expanded', 'aria-hidden', 'aria-selected', 'aria-busy', 'disabled'] };
function acObserve() {
  if (acObsOn || !document.body || typeof MutationObserver !== 'function') return;
  acObs = acObs || new MutationObserver(acOnMut);
  acObs.observe(document.body, AC_MUT);
  acObsOn = true;
}
function acObsOff() { if (acObs && acObsOn) { acObs.disconnect(); acObsOn = false; } }
function acWatch(c, pre) {  // pre: the elements the op itself changed while it ran (acOp)
  if (!document.body || typeof MutationObserver !== 'function') return;
  acUnwatch(false);
  const w = acW = { c, els: (pre && pre.els) || new Set(), flushT: 0, stopT: 0, dead: false };
  w.stopT = setTimeout(() => acUnwatch(true), AC.WATCH_MS);
  acObserve();
  if (w.els.size) w.flushT = setTimeout(() => { w.flushT = 0; acFlush(w); }, 250);
}
function acUnwatch(flush) {  // flush: the watch time is up (show what is left); else a new op starts (drop it)
  const w = acW;
  if (!w) return;
  if (acObs && acObsOn && flush) acOnMut(acObs.takeRecords());
  acW = null;
  clearTimeout(w.stopT);
  if (!flush) { w.dead = true; clearTimeout(w.flushT); }
  else if (w.els.size && !w.flushT) acFlush(w);
}
function acKeep(w, el) {
  if (el && el.nodeType === 1 && el !== document.body && el !== document.documentElement && !AC_TAGS.test(el.tagName) && !el.closest(AC_SKIP)) w.els.add(el);
}
export function acCollect(w, recs) {  // mutation records → the changed elements in w.els (also used by the hover op)
  for (const m of recs) {
    if (w.els.size > 400) break;
    if (m.type === 'childList') {
      for (const n of m.addedNodes) acKeep(w, n.nodeType === 1 ? n : n.parentElement);
      if (m.removedNodes.length) acKeep(w, m.target);
    } else acKeep(w, m.type === 'characterData' ? m.target.parentElement : m.target);
  }
}
function acOnMut(recs) {
  if (recs.some((r) => r.attributeName === 'open')) acTop();  // a <dialog> opened: back on top before it paints
  const w = acW;
  if (w) {
    acCollect(w, recs);
    if (w.els.size && !w.flushT) w.flushT = setTimeout(() => { w.flushT = 0; acFlush(w); }, 250);  // a burst = one look
  } else if (acOp) acCollect(acOp, recs);  // an op is running: its own effects
  else {  // no op: these elements change by themselves
    const n = { els: new Set() }, now = Date.now();
    acCollect(n, recs);
    for (const e of n.els) acNoise.set(e, acNoiseNext(acNoise.get(e), now));
  }
}
function acNoisy(el, now) {  // the element or one of its near ancestors keeps changing by itself
  for (let e = el, i = 0; e && i < 6 && e !== document.body; e = e.parentElement, i++) if (acIsNoise(acNoise.get(e), now)) return true;
  return false;
}
function acFlush(w) {
  const c = w.c;
  if (w.dead || acCursors.get(c.id) !== c || !glowOn() || document.visibilityState === 'hidden') return;
  const now = Date.now();
  if (!acCanFly(now, c.lastFlyAt)) {
    w.flushT = setTimeout(() => { w.flushT = 0; acFlush(w); }, AC.FLY_GAP - (now - c.lastFlyAt) + 10);
    return;
  }
  const els = [...w.els].filter((e) => e.isConnected && !acNoisy(e, now));
  w.els.clear();
  const vw = acVw(), vh = acVh();
  const g = acCluster(els.map((e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, w: b.width, h: b.height }; }), vw, vh);
  if (!g || acEcho(g.rect, c.acts)) return;
  c.changeAt = now;
  c.acts.push(g.rect);  // later changes in the same region do not fly again
  if (acArea(g.rect) > AC.BIG * vw * vh) { c.lastFlyAt = now; acScan(c, 'изменилось'); return; }
  const tgt = g.idx.map((i) => els[i]).slice(0, 40);
  acGo(c, tgt.length === 1 ? tgt[0] : tgt, 'изменилось');
}
// ---- typing (op fill): the value appears letter by letter, the way a person types it
function acTypeable(el) {
  return !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && /^(text|search|email|url|tel|password)$/.test(el.type)));
}
// type visibly? Not with instant: true, «подсветка» off, reduced motion, a hidden tab or an empty value
export function acTypes(cmd, el) {
  const v = cmd.instant;
  const instant = v === true || v === 1 || /^(1|true|yes)$/i.test(String(v ?? ''));
  return acTypeable(el) && !instant && glowOn() && !glowHidden && !acReduced() && document.visibilityState !== 'hidden' && String(cmd.value ?? '').length > 0;
}
export async function acIntoView(el, block) {  // a field / button not fully visible: scroll it into view smoothly and wait
  const b = el.getBoundingClientRect(), box = acBoxOf(acClipsOf(el)), vw = acVw(), vh = acVh();
  const vis = acMeet({ l: b.left, t: b.top, w: b.width, h: b.height }, box ? (acMeet(box, { l: 0, t: 0, w: vw, h: vh }) || { l: 0, t: 0, w: 0, h: 0 }) : { l: 0, t: 0, w: vw, h: vh });
  if (vis && vis.w >= b.width - 1 && vis.h >= Math.min(b.height, vh) - 1) return false;
  el.scrollIntoView({ behavior: acReduced() ? 'auto' : 'smooth', block: block || 'center', inline: 'nearest' });
  let last = '', still = 0;
  for (let i = 0; i < 24 && still < 2; i++) {
    await sleep(50);
    const r = el.getBoundingClientRect(), k = Math.round(r.left) + ',' + Math.round(r.top);
    still = k === last ? still + 1 : 0; last = k;
  }
  return true;
}
// types `value` into an input / textarea (the native value setter + keydown / input(insertText) / keyup per step,
// what setValue does for the whole value) or a contenteditable (execCommand insertText per step). The caller then
// sets the final value the usual way (setValue / setEditable), so the result is exactly what an instant fill gives.
export async function acType(el, value) {
  const steps = acTypePlan(value.length);
  if (!steps.length) return;
  const c = acCursors.get(String((acCur && acCur.id) || ''));
  const label = (t) => { if (c) { c.label = t; c.lbKey = ''; } };
  label('ввод…');
  let at = 0;
  if (el.isContentEditable) {
    el.focus();
    const sel = window.getSelection(), range = document.createRange();
    range.selectNodeContents(el); sel.removeAllRanges(); sel.addRange(range);
    for (const s of steps) {
      if (s.d) await sleep(s.d);
      if (document.visibilityState === 'hidden' || !el.isConnected) break;
      let ok = false;
      try { ok = document.execCommand('insertText', false, value.slice(at, s.k)); } catch (e) { ok = false; }
      if (!ok) break;
      at = s.k;
    }
  } else {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const set = Object.getOwnPropertyDescriptor(proto, 'value').set;
    const key = (type) => el.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, key: 'Unidentified' }));
    el.focus();
    for (const s of steps) {
      if (s.d) await sleep(s.d);
      if (document.visibilityState === 'hidden' || !el.isConnected) break;
      key('keydown');
      set.call(el, value.slice(0, s.k));
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value.slice(at, s.k) }));
      key('keyup');
      at = s.k;
    }
  }
  label('ввод');
}
export function acNote(text) {  // the op's caption names what it did (select / check / radio), with a short pulse
  try {
    const c = acCursors.get(String((acCur && acCur.id) || ''));
    if (!c || c.state === 'off') return;
    c.label = clip(String(text || ''), 60); c.lbKey = '';
    acPulse(c);
  } catch (e) { /* never breaks the op */ }
}
// ---- the card: the mouse resting on a session's particle, dot or frame caption shows who it is, what it does now and
// its task (the session's latest request, from the bridge's /agents). The overlay stays pointer-events:none: a passive
// pointermove listener hit-tests the particles (rAF-throttled), so no click on the page is ever taken
let acPtr = null, acPtrRaf = 0, acTipC = null, acTipT = 0;
function acOnPtr(e) {
  acPtr = { x: e.clientX, y: e.clientY };
  if (!acPtrRaf && acCursors.size && !glowHidden) acPtrRaf = requestAnimationFrame(acHit);
}
const acIn = (p, b, m) => p.x >= b.left - m && p.x <= b.right + m && p.y >= b.top - m && p.y <= b.bottom + m;
function acHit() {
  acPtrRaf = 0;
  let hit = null;
  if (acPtr) {
    for (const c of acCursors.values()) {
      const head = /^(idle|done|dot)$/.test(c.state) && c.pos;
      if ((head && Math.hypot(acPtr.x - c.pos.x, acPtr.y - c.pos.y) < 16) || (head && c.nm.textContent && acIn(acPtr, c.nm.getBoundingClientRect(), 3))
        || (c.state === 'frame' && c.fr.style.opacity === '1' && c.lb.textContent && acIn(acPtr, c.lb.getBoundingClientRect(), 3))) { hit = c; break; }
    }
  }
  acTipFor(hit);
}
function acTipFor(c) {
  if (c === acTipC) { if (c && c.tip && c.tip.classList.contains('on')) acTipPlace(c); return; }
  clearTimeout(acTipT);
  if (acTipC && acTipC.tip) acTipC.tip.classList.remove('on');
  acTipC = c;
  if (c) acTipT = setTimeout(() => { if (acTipC === c && c.state !== 'off') { acTipFill(c); acTipPlace(c); c.tip.classList.add('on'); } }, AC.TIP_MS);
}
function acTipFill(c) {
  if (!c.tip) { c.tip = document.createElement('div'); c.tip.className = 'tip'; c.root.appendChild(c.tip); }
  const now = Date.now(), q = now - Math.max(c.endAt || 0, c.changeAt || 0);
  const doing = c.state === 'done' ? 'готово ✓' : c.state === 'idle' ? 'думает ' + acAgo(q) : (c.label || '…');
  const parts = [c.title || c.name || 'Claude', doing + (c.steps ? ' · шаг ' + c.steps : ''), c.task ? 'Задача: ' + c.task : ''];
  const key = parts.join('|');
  if (c.tip.dataset.k === key) return;
  c.tip.dataset.k = key;
  const b = document.createElement('b'), d = document.createElement('div');
  b.textContent = parts[0]; d.textContent = parts[1];
  c.tip.replaceChildren(b, d);
  if (parts[2]) { const t = document.createElement('div'); t.className = 'tk'; t.textContent = clip(parts[2], 220); c.tip.appendChild(t); }
}
function acTipPlace(c) {
  if (!c.tip || !acPtr) return;
  const vw = acVw(), vh = acVh(), w = c.tip.offsetWidth || 240, h = c.tip.offsetHeight || 60;
  const x = Math.min(vw - w - 8, Math.max(8, acPtr.x + 14)), y = acPtr.y + 18 + h > vh - 8 ? Math.max(8, acPtr.y - 14 - h) : acPtr.y + 18;
  c.tip.style.translate = Math.round(x) + 'px ' + Math.round(y) + 'px';
}
// ---- the user's own events into the agent: an event of this tab the bridge forwards to a session (a `#tab …` line:
// click, selection, submit, dialog, page) sends a small white particle from where it happened along a short curve into
// that session's cursor (its dot / frame / dock place; no cursor on screen: a brief ghost of it in the dock), which
// takes it in with a pulse. One particle per session per FEED_MS (a burst of clicks: one); «События в консоль» off or
// nobody watching: nothing flies. WAAPI transform / opacity only; reduced motion: just the pulse.
const AC_FEED_MS = 900;
const acFeedAt = new Map();
const acFeedLog = [];
export function acFed(ats, r) {
  if (!r || !Array.isArray(r.fwd) || !Array.isArray(r.to) || !r.to.length || r.on === false) return;
  if (!glowOn() || glowHidden || document.visibilityState === 'hidden') return;
  const vw = acVw(), vh = acVh();
  const idx = r.fwd.filter((i) => Number.isInteger(i) && i >= 0 && i < (ats || []).length);
  if (!idx.length) return;
  const at = ats[idx[idx.length - 1]] || { x: vw / 2, y: 6 };  // the newest one; a page event: the top of the page
  const now = Date.now();
  for (const id of r.to.slice(0, 4).map(String)) {
    if (now - (acFeedAt.get(id) || 0) < AC_FEED_MS) continue;
    acFeedAt.set(id, now);
    acFeed({ x: Math.min(vw - 4, Math.max(4, at.x)), y: Math.min(vh - 4, Math.max(4, at.y)) }, id);
  }
}
function acFeedDest(id) {  // -> {p, c (the cursor) | null, hue}
  const c = acCursors.get(id);
  if (c && c.state !== 'off') {
    if (c.state === 'frame' && c.shown) return { p: acCenter(c.shown), c, hue: c.hue };
    if (c.pos) return { p: c.pos, c, hue: c.hue };
  }
  const used = [...acCursors.values()].map((x) => x.hue);
  return { p: acDockPos(acVw(), acVh(), acCursors.size, acObstacles()), c: null, hue: acAgentHue({ id }, used) };
}
function acFeed(from, id) {
  if (!acEnsureHost()) return;
  const d = acFeedDest(id), to = d.p;
  acFeedLog.push({ t: Date.now(), id, from, to, ghost: !d.c });
  if (acFeedLog.length > 50) acFeedLog.shift();
  const done = () => acAbsorb(d, id);
  if (acReduced()) { done(); return; }
  const u = document.createElement('div');
  u.className = 'uf';
  acRoot.appendChild(u);
  const dist = acDist(from, to), ms = Math.round(Math.min(700, Math.max(380, 300 + dist * 0.35)));
  const k = acControl(from, to), frames = [];
  for (let i = 0; i <= 10; i++) {
    const q = acPoint(from, k, to, i / 10);
    frames.push({ transform: `translate(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px) scale(${(1 - 0.45 * (i / 10)).toFixed(2)})`,
      opacity: i === 0 ? 0 : i === 10 ? 0.2 : 1 });
  }
  const a = u.animate(frames, { duration: ms, easing: 'cubic-bezier(.4,0,.6,1)' });
  a.onfinish = () => { u.remove(); done(); };
  a.oncancel = () => u.remove();
}
function acAbsorb(d, id) {  // the session's cursor takes the user's event in: a pulse (or its ghost in the dock)
  const c = d.c && acCursors.get(id) === d.c ? d.c : null;
  if (c && c.state === 'frame') { if (c.fr.style.opacity === '1') c.pu.animate([{ transform: 'scale(1)', opacity: 0.9 }, { transform: 'scale(1.06, 1.18)', opacity: 0 }], { duration: 420, easing: 'ease-out' }); return; }
  if (c && c.pt) {
    c.pt.animate([{ scale: '1' }, { scale: '1.7' }, { scale: '1' }], { duration: 420, easing: 'ease-out' });
    return;
  }
  const g = document.createElement('div');
  g.className = 'gh';
  g.style.setProperty('--c', `hsl(${d.hue} 92% 58%)`);
  g.style.setProperty('--g', `hsl(${d.hue} 92% 58% / .45)`);
  acRoot.appendChild(g);
  const t = `translate(${d.p.x.toFixed(1)}px,${d.p.y.toFixed(1)}px)`;
  const a = g.animate([{ transform: t + ' scale(.4)', opacity: 0 }, { transform: t + ' scale(1.2)', opacity: 0.9, offset: 0.35 },
    { transform: t + ' scale(1)', opacity: 0 }], { duration: 900, easing: 'ease-out' });
  a.onfinish = () => g.remove(); a.oncancel = () => g.remove();
}
// ---- hooks
export function acBegin(cmd) {  // execute(): an op starts; cmd.agent ({id, name, hue}, from the MCP server) says whose it is
  try {
    acCur = cmd && cmd.agent && typeof cmd.agent === 'object' ? cmd.agent : null;
    acUnwatch(false);  // changes from now on belong to this op
    if (acObsOn) acOnMut(acObs.takeRecords());  // what changed before it: noise
    acOp = { els: new Set() };
    const c = acCursors.get(String((acCur && acCur.id) || ''));
    if (c) { c.busy = true; c.holdUntil = 0; c.turn = ''; c.doneAt = 0; }  // a new op ends a hover's hold and a «готово»
    if (cmd && cmd.op === 'navigate') actionGlow(null, 'переход', undefined, 'navigate');
  } catch (e) { /* the cursor never breaks an op */ }
}
export function acEnd(cmd, ok) {  // execute(): the op is done (its result is being sent)
  try {
    if (acObsOn) acOnMut(acObs.takeRecords());
    const pre = acOp;
    acOp = null;
    const c = acCursors.get(String((acCur && acCur.id) || ''));
    if (!c) return;
    c.busy = false;
    c.endAt = Date.now();
    c.holdUntil = ok && cmd && cmd.op === 'hover' && c.state !== 'dot' ? c.endAt + acHoldMs(cmd.hold) : 0;
    if (ok && cmd && AC_CHANGE_OPS.test(cmd.op) && glowOn()) {
      c.acts = c.state !== 'dot' && c.rect ? [c.rect].concat(c.sats.map((s) => s.rect)) : [];
      acWatch(c, pre);
    }
  } catch (e) { /* ignore */ }
}
// target: the element the op acts on, or null (the page); mode 'hover': the pointing look (op hover)
export function actionGlow(target, label, mode, op) {
  try {
    if (!glowOn() || document.visibilityState === 'hidden' || !acEnsureHost()) return;
    const c = acFor(acCur);
    if (c.state === 'done' || c.state === 'idle') c.tagAt = -1;
    c.busy = true; c.turn = ''; c.doneAt = 0;
    c.steps++;
    const g = AC_GLYPH[op || ({ 'ввод': 'fill', 'ввод…': 'fill', 'клик': 'click', 'выбор': 'select', 'читаю страницу': 'snapshot', 'читаю': 'text', 'прокрутка': 'scroll', 'скрипт': 'eval', 'загружаю файл': 'upload', 'переход': 'navigate' })[label] || (mode === 'hover' ? 'hover' : '')];
    if (g) { c.glyphs.push(g); if (c.glyphs.length > 12) c.glyphs.shift(); }
    if (target) acGo(c, target, label, mode, true);
    else if (label === 'читаю страницу') acScan(c, label);
    else acPing(c, label);
  } catch (e) { /* a highlight must never break an action */ }
}
export function glowHide(on) { glowHidden = on; if (acHost) acHost.style.visibility = on ? 'hidden' : ''; if (!on) acLoop(); }
on(window, 'pagehide', () => {  // keep the cursors for the next page of this tab (same origin)
  try {
    const vw = acVw(), vh = acVh();
    const list = [...acCursors.values()].filter((c) => c.state !== 'off').map((c) => {
      const p = c.state === 'frame' && c.shown ? acRest(c.shown, vw, vh, c.slot) : (c.pos || { x: vw - 40, y: 40 });
      return { id: c.id, name: c.name, hue: c.hue, x: Math.round(p.x), y: Math.round(p.y), at: Math.max(c.endAt, c.changeAt) || Date.now(),
        steps: c.steps, glyphs: c.glyphs.slice(-5), turn: c.turn };
    });
    if (list.length) sessionStorage.setItem(AC_KEY, JSON.stringify(list));
  } catch (e) { /* storage off */ }
  acUnwatch(false);
  if (acRaf) cancelAnimationFrame(acRaf);
  acRaf = 0;
});
setTimeout(() => {  // the previous page of this tab had cursors: they come back as particles
  let list = null;
  try { list = JSON.parse(sessionStorage.getItem(AC_KEY) || 'null'); sessionStorage.removeItem(AC_KEY); } catch (e) { return; }
  if (!Array.isArray(list) || !list.length || !glowOn() || !acEnsureHost()) return;
  const vw = acVw(), vh = acVh(), now = Date.now();
  for (const s of list) {
    if (!s || !(now - Number(s.at) < (s.turn === 'busy' ? AC.BUSY_MAX : AC.FADE_MS) - 1000)) continue;
    const c = acFor({ id: s.id, name: s.name, hue: s.hue });
    if (c.state !== 'off') continue;  // an op of this page already drew it
    c.endAt = Number(s.at);
    c.steps = Number(s.steps) || 0;
    c.glyphs = Array.isArray(s.glyphs) ? s.glyphs.map(String).slice(-5) : [];
    c.turn = s.turn === 'busy' ? 'busy' : '';
    c.pos = { x: Math.min(vw - 12, Math.max(12, Number(s.x) || vw - 40)), y: Math.min(vh - 12, Math.max(12, Number(s.y) || 40)) };
    acIdle(c);
  }
}, 60);

export { acVh, acVw };
export { acCursors, acFeedLog, acHost, acHue, acRoot };  // the cursor lab looks at them (tests/cursor_lab)
