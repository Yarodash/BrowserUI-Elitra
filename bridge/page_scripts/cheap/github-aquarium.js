// @name GitHub: аквариум
// @match github.com
// @auto
/* @css
#elitra-aquarium { margin: 40px 0 44px 11px; padding: 0; border-radius: 12px; overflow: visible; border: 1px solid rgba(150,215,255,.28); box-shadow: 0 0 0 3px #161d27, 0 0 0 4px rgba(150,215,255,.22), 0 10px 26px rgba(0,0,0,.55); width: 290px; max-width: calc(100% - 11px); box-sizing: border-box; cursor: pointer; }
#elitra-aquarium canvas { display: block; width: 100% !important; height: auto !important; aspect-ratio: 290 / 285; border-radius: 12px; }
#elitra-aquarium::before { content: ''; position: absolute; left: -8px; right: -8px; top: -17px; height: 17px; box-sizing: border-box; pointer-events: none; z-index: 3;
  border: 1px solid rgba(150,215,255,.25); border-radius: 7px 7px 2px 2px;
  background: linear-gradient(90deg, transparent 10%, #e6f8ff 10%, #e6f8ff 90%, transparent 90%) bottom 2px left 0 / 100% 3px no-repeat, linear-gradient(180deg, #313a47, #151b24);
  box-shadow: 0 7px 14px rgba(185,238,255,.28), 0 -2px 6px rgba(0,0,0,.35); }
#elitra-aquarium::after { content: ''; position: absolute; left: -8px; right: -8px; top: calc(100% + 4px); height: 30px; pointer-events: none; z-index: 0;
  background: linear-gradient(180deg, #6b4a33, #3b261a) top 0 left 0 / 100% 10px no-repeat, linear-gradient(90deg, #4a3223, #2a1a11) top 10px left 14px / 14px 20px no-repeat, linear-gradient(90deg, #4a3223, #2a1a11) top 10px right 14px / 14px 20px no-repeat;
  border-radius: 3px 3px 0 0; filter: drop-shadow(0 8px 6px rgba(0,0,0,.5)); }
*/
// GitHub: an aquarium in the left sidebar of the dashboard, under «Top repositories» (Yarik drew it there).
// Canvas, low-poly style (a reference picture): deep-blue water with a light fan and surface glints, tall faceted weed, golden sand
// with stones, a faceted rock cave, faceted fish that wander (and turn at the glass), glossy bubbles. Crab and filter are separate scripts.
// Feeding: a click drops flakes (on a fish: right at its mouth); hungry fish swim for them and chomp, a full fish ignores food,
// the rest sinks to the sand and dissolves. box.dataset.eaten / .food / .full expose the state. Paused while off screen / the tab is hidden; reduced motion = one still frame.
const W = 290, H = 285;
const cv = panel.canvas(W, H), g = cv.g;
// after the «Top repositories» block (outside GitHub's React root, so its re-renders leave it alone)
const more = () => panel.find('Show more', 'nav button, nav a');
const box = panel.mount(panel.el('div', { id: 'elitra-aquarium', title: 'Клик — покормить рыбок (клик по рыбке — кормить с руки)' }),
  () => more()?.closest('react-partial') || more()?.closest('nav'), 'after');
box.append(cv);

// ---- the tank's contents
const rnd = (a, b) => a + Math.random() * (b - a);
const SAND = H - 26;
const FISH_KINDS = [
  { body: '#ff7a14', fin: '#e85a00', stripe: '#fff', len: 38, hr: 0.62 },   // clown
  { body: '#2f7de6', fin: '#1a4fb0', stripe: null, len: 30, hr: 0.95 },     // blue tang
  { body: '#ffd21f', fin: '#f0a800', stripe: null, len: 28, hr: 0.9 },      // yellow
  { body: '#ff4f9a', fin: '#d02a74', stripe: null, len: 22, hr: 0.62 },     // small pink
  { body: '#8fdc3a', fin: '#4fae22', stripe: null, len: 26, hr: 0.55 },     // green
];
const fish = FISH_KINDS.map((k, i) => ({ ...k, fed: 0, sat: 0, chomp: 0, pulse: 0, x: rnd(30, W - 30), y: rnd(30, SAND - 30), vx: rnd(0.3, 0.7) * (i % 2 ? 1 : -1), vy: 0, phase: rnd(0, 6), ty: rnd(30, SAND - 30) }));
const GREENS = ['#2f8f4e', '#3fae5f', '#237a45', '#58c26e', '#34a05a'];
// tall faceted blades: two clusters (left, right of the cave); front ones are drawn over the fish
const weeds = [[10, 120], [21, 92], [33, 138], [46, 78], [58, 56], [246, 84], [257, 112], [268, 68], [280, 96]]
  .map(([x, h], i) => ({ x, h, w: rnd(7, 10), c: GREENS[i % GREENS.length], ph: rnd(0, 6), lean: rnd(-5, 5), front: i % 3 === 2 }));
const STONES = ['#8b8f93', '#6f7478', '#a79d86', '#b9a77d'];
const pebbles = Array.from({ length: 24 }, () => {
  const r = rnd(2, 5.5), rot = rnd(0, 1);
  return { x: rnd(0, W), y: rnd(SAND + 6, H - 4), r, c: STONES[Math.floor(rnd(0, STONES.length))], v: Array.from({ length: 6 }, (_, k) => { const a = (k + rot) * Math.PI / 3; const rr = r * rnd(0.8, 1.15); return [Math.cos(a) * rr, Math.sin(a) * rr * 0.66]; }) };
});
let bubbles = Array.from({ length: 12 }, () => ({ x: rnd(10, W - 10), y: rnd(10, SAND - 10), r: rnd(1.5, 4.5), ph: rnd(0, 6) }));
let food = [];
let hearts = [];
let eaten = 0, hint = 1;  // hint: the «покорми» caption fades after the first feeding
const MAXFOOD = 70;

panel.listen(cv, 'click', (e) => {
  const r = cv.getBoundingClientRect();
  const x = (e.clientX - r.left) * (W / r.width), y = (e.clientY - r.top) * (H / r.height);
  hint = 0;
  const hit = fish.find((f) => Math.abs(x - f.x) < f.len * 0.7 && Math.abs(y - f.y) < f.len * 0.45);
  const n = hit ? 3 : 7;
  for (let i = 0; i < n && food.length < MAXFOOD; i++) {
    if (hit) { const dir = hit.vx >= 0 ? 1 : -1; food.push({ x: hit.x + dir * hit.len * 0.62 + rnd(-3, 3), y: hit.y + rnd(-5, 2), vy: rnd(0.2, 0.35), life: 700, hand: hit }); }
    else food.push({ x: x + rnd(-12, 12), y: rnd(2, 10), vy: rnd(0.25, 0.5), life: 900 });
  }
});

const _sh = new Map();
function shade(hex, a) {  // a in -1..1: toward black / white (cached)
  const key = hex + a;
  let v = _sh.get(key);
  if (!v) {
    const n = parseInt(hex.slice(1), 16), t = a < 0 ? 0 : 255, k = Math.abs(a);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map((x) => Math.round(x + (t - x) * k));
    v = `rgb(${c[0]},${c[1]},${c[2]})`; _sh.set(key, v);
  }
  return v;
}
function tri(a, b, c, fill) { g.fillStyle = fill; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.closePath(); g.fill(); }
function fan(P, V, base, lights) {  // a faceted polygon: triangles from the centre P, each shaded by lights[i]
  for (let i = 0; i < V.length; i++) tri(P, V[i], V[(i + 1) % V.length], shade(base, lights[i % lights.length]));
}

function drawWater(t) {
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#2a9cc4'); gr.addColorStop(0.22, '#167eae'); gr.addColorStop(0.5, '#0c5588'); gr.addColorStop(0.8, '#07325e'); gr.addColorStop(1, '#041f40');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.save(); g.globalCompositeOperation = 'lighter';
  const glow = g.createRadialGradient(W * 0.42, -10, 4, W * 0.42, -10, W * 0.8);  // the light pouring in from above
  glow.addColorStop(0, 'rgba(210,248,255,.55)'); glow.addColorStop(0.45, 'rgba(120,205,235,.18)'); glow.addColorStop(1, 'rgba(120,205,235,0)');
  g.fillStyle = glow; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 6; i++) {  // a fan of rays, shimmering
    const sx = W * 0.26 + i * W * 0.075, bx = sx + (sx - W * 0.42) * 1.5 + 14, hw = 5 + (i % 3) * 3, bw = 22 + (i % 3) * 16;
    const a = 0.12 + 0.07 * Math.sin(t * 0.0007 + i * 1.7);
    const rg = g.createLinearGradient(0, 0, 0, H * 0.92);
    rg.addColorStop(0, `rgba(190,240,255,${a + 0.08})`); rg.addColorStop(1, 'rgba(190,240,255,0)');
    g.fillStyle = rg;
    g.beginPath(); g.moveTo(sx - hw, 0); g.lineTo(sx + hw, 0); g.lineTo(bx + bw, H * 0.92); g.lineTo(bx - bw, H * 0.92); g.closePath(); g.fill();
  }
  for (let x = -12; x < W; x += 26) {  // surface glints: faceted caustics
    const k = Math.sin(t * 0.0011 + x * 0.09);
    tri([x, 0], [x + 26, 0], [x + 13 + k * 6, 22 + k * 8], `rgba(200,245,255,${0.07 + 0.05 * k})`);
    tri([x + 13, 0], [x + 39, 0], [x + 26 - k * 5, 16 + k * 6], 'rgba(200,245,255,.05)');
  }
  g.restore();
}
function drawSand(t) {
  const gr = g.createLinearGradient(0, SAND - 4, 0, H);
  gr.addColorStop(0, '#ecdcae'); gr.addColorStop(1, '#b49b69');
  g.fillStyle = gr;
  g.beginPath(); g.moveTo(0, H);
  for (let x = 0; x <= W; x += 10) g.lineTo(x, SAND + Math.sin(x * 0.045) * 3 + Math.sin(x * 0.13) * 1.2);
  g.lineTo(W, H); g.closePath(); g.fill();
  g.save(); g.globalCompositeOperation = 'lighter';  // light patches on the sand
  for (const [x, w] of [[40, 40], [118, 52], [228, 36]]) {
    const k = 0.5 + 0.5 * Math.sin(t * 0.0009 + x);
    g.fillStyle = `rgba(255,244,205,${0.10 + 0.10 * k})`; g.beginPath(); g.ellipse(x, SAND + 8, w, 5, 0, 0, Math.PI * 2); g.fill();
  }
  g.restore();
  for (const p of pebbles) {
    const P = [p.x, p.y], V = p.v.map(([dx, dy]) => [p.x + dx, p.y + dy]);
    fan(P, V, p.c, [-0.12, -0.2, -0.05, 0.12, 0.25, 0.18]);
  }
}
function drawRock() {  // a faceted grey cave, bottom centre-right
  const B = SAND + 4, P = [196, B - 30];
  const V = [[146, B], [150, B - 20], [162, B - 38], [180, B - 54], [202, B - 60], [224, B - 52], [238, B - 34], [244, B - 14], [246, B]];
  const lights = [-0.08, 0.04, 0.18, 0.28, 0.16, 0.02, -0.12, -0.2];
  for (let i = 0; i < V.length - 1; i++) tri(P, V[i], V[i + 1], shade('#7d8791', lights[i]));
  tri(P, V[V.length - 1], V[0], shade('#7d8791', -0.25));
  tri([180, B - 54], [202, B - 60], [196, B - 44], 'rgba(255,255,255,.14)');  // top highlight
  const og = g.createLinearGradient(0, B - 30, 0, B);  // the dark mouth
  og.addColorStop(0, '#07111d'); og.addColorStop(1, '#143049');
  g.fillStyle = og;
  g.beginPath(); g.moveTo(176, B); g.lineTo(178, B - 18); g.lineTo(188, B - 29); g.lineTo(204, B - 29); g.lineTo(214, B - 17); g.lineTo(216, B); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(177, B); g.lineTo(179, B - 18); g.lineTo(188, B - 30); g.lineTo(204, B - 30); g.stroke();
}
function drawWeed(w, t) {  // a tapered faceted blade: dark left half, light right half, alternating facets
  const B = SAND + 4, N = 8, sway = Math.sin(t * 0.0011 + w.ph) * (6 + w.h * 0.08);
  const sp = [];
  for (let i = 0; i <= N; i++) { const s = i / N; sp.push([w.x + w.lean * s + sway * s * s, B - w.h * s, (w.w * 0.5) * Math.pow(1 - s, 0.8) + (i < N ? 0.3 : 0)]); }
  for (let i = 0; i < N; i++) {
    const a = sp[i], b = sp[i + 1], alt = i % 2 ? 0.08 : -0.04;
    g.fillStyle = shade(w.c, -0.28 + alt);  // left half
    g.beginPath(); g.moveTo(a[0] - a[2], a[1]); g.lineTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(b[0] - b[2], b[1]); g.closePath(); g.fill();
    g.fillStyle = shade(w.c, 0.12 + alt);  // right half
    g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(a[0] + a[2], a[1]); g.lineTo(b[0] + b[2], b[1]); g.lineTo(b[0], b[1]); g.closePath(); g.fill();
  }
}
// a fish in «L units»: nose at +x, a 9-vertex body fanned from the middle, split tail, dorsal and side fins, ringed eye
const FV = [[0.5, 0.1], [0.3, -0.7], [0.0, -1.0], [-0.25, -0.75], [-0.45, -0.25], [-0.45, 0.25], [-0.2, 0.8], [0.1, 1.0], [0.34, 0.7]];
const FL = [0.22, 0.3, 0.12, 0, -0.05, -0.12, -0.22, -0.18, -0.05];
function drawFish(f, t) {
  const dir = f.vx >= 0 ? 1 : -1, L = f.len, hy = f.hr * 0.5;
  const pu = 1 + f.pulse * 0.12;
  g.save(); g.translate(f.x, f.y); g.scale(dir * pu * L, pu * L); g.rotate(Math.max(-0.4, Math.min(0.4, f.vy * 0.6)));
  const wag = Math.sin(t * 0.012 + f.phase) * 0.3, lw = 1 / L;
  g.save(); g.translate(-0.42, 0); g.rotate(wag);  // tail: two facets
  tri([0, 0], [-0.4, -hy * 1.6], [-0.3, 0], shade(f.fin, 0.12));
  tri([0, 0], [-0.3, 0], [-0.4, hy * 1.6], shade(f.fin, -0.18));
  g.restore();
  tri([-0.2, -hy * 0.8], [0.06, -hy * 1.75], [0.26, -hy * 0.8], shade(f.fin, 0.05));  // dorsal fin
  tri([0.06, -hy * 1.75], [0.26, -hy * 0.8], [0.12, -hy * 0.8], shade(f.fin, -0.2));
  const V = FV.map(([x, y]) => [x, y * hy]);
  fan([0.05, 0], V, f.body, FL);
  if (f.stripe) {  // clown: white bands with a thin dark edge
    g.save(); g.beginPath(); g.moveTo(V[0][0], V[0][1]); for (const v of V) g.lineTo(v[0], v[1]); g.closePath(); g.clip();
    for (const [sx, sw] of [[-0.2, 0.1], [0.14, 0.09]]) {
      g.fillStyle = 'rgba(40,16,8,.55)'; g.fillRect(sx - sw / 2 - lw * 1.2, -hy * 1.1, sw + lw * 2.4, hy * 2.2);
      g.fillStyle = f.stripe; g.fillRect(sx - sw / 2, -hy * 1.1, sw, hy * 2.2);
    }
    g.restore();
  }
  tri([0.14, hy * 0.15], [-0.08, hy * 0.85], [0.0, hy * 0.1], shade(f.fin, -0.05));  // side fin
  if (f.chomp > 0) { g.fillStyle = '#5a1a12'; g.beginPath(); g.moveTo(0.5, 0.05); g.lineTo(0.34, -0.04 - f.chomp * 0.004); g.lineTo(0.34, 0.1 + f.chomp * 0.004); g.closePath(); g.fill(); }
  g.fillStyle = '#fff'; g.beginPath(); g.arc(0.29, -hy * 0.28, 0.085, 0, Math.PI * 2); g.fill();  // eye
  g.fillStyle = '#0c1018'; g.beginPath(); g.arc(0.305, -hy * 0.28, 0.05, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(0.318, -hy * 0.28 - 0.02, 0.016, 0, Math.PI * 2); g.fill();
  g.restore();
}
function step() {
  for (const f of fish) {
    f.sat = Math.max(0, f.sat - 0.0015); f.chomp = Math.max(0, f.chomp - 1); f.pulse = Math.max(0, f.pulse - 0.06);
    const dir = f.vx >= 0 ? 1 : -1, mx = f.x + dir * f.len * 0.5;
    let target = null, best = 1e9;
    if (f.sat < 4) for (const p of food) { const d = Math.hypot(p.x - mx, p.y - f.y); if (p.life > 0 && d < best && d < 190) { best = d; target = p; } }
    if (target) {  // swim to the flake, open the mouth and eat it
      const dx = target.x - mx, dy = target.y - f.y, d = Math.hypot(dx, dy) || 1;
      f.vx += (dx / d) * 0.07; f.vy += (dy / d) * 0.07;
      if (d < 14) f.chomp = Math.max(f.chomp, 6);
      if (d < 6 + f.len * 0.12) {
        target.life = 0; f.sat++; f.fed++; f.chomp = 10; f.pulse = 1; eaten++;
        bubbles.push({ x: mx + dir * 2, y: f.y - 2, r: rnd(1, 2), ph: rnd(0, 6) });
        if (f.sat >= 4) hearts.push({ x: f.x, y: f.y - f.len * 0.4, life: 70 });  // full: happy
      }
    } else {
      if (Math.random() < 0.005) f.ty = rnd(24, SAND - 24);
      f.vy += (f.ty - f.y) * 0.0006;
      if (Math.abs(f.vx) < 0.25) f.vx += f.vx >= 0 ? 0.02 : -0.02;
    }
    const sp = Math.hypot(f.vx, f.vy), max = target ? 1.6 : 0.8;
    if (sp > max) { f.vx *= max / sp; f.vy *= max / sp; }
    f.vy *= 0.97;
    f.x += f.vx; f.y += f.vy;
    const m = f.len * 0.7;
    if (f.x < m) { f.x = m; f.vx = Math.abs(f.vx); }   // the glass: turn round
    if (f.x > W - m) { f.x = W - m; f.vx = -Math.abs(f.vx); }
    if (f.y < 14) { f.y = 14; f.vy = Math.abs(f.vy); }
    if (f.y > SAND - 10) { f.y = SAND - 10; f.vy = -Math.abs(f.vy); }
  }
  if (Math.random() < 0.05) bubbles.push({ x: Math.random() < 0.4 ? rnd(8, 62) : rnd(10, W - 10), y: SAND - 6, r: rnd(1.5, 5), ph: rnd(0, 6) });
  for (const b of bubbles) { b.y -= 0.6 + b.r * 0.12; b.x += Math.sin(b.y * 0.08 + b.ph) * 0.3; }
  bubbles = bubbles.filter((b) => b.y > -6);
  for (const p of food) {
    const floor = SAND - 2;
    if (p.y < floor) { p.y = Math.min(floor, p.y + p.vy); p.x += Math.sin(p.y * 0.1) * 0.15; p.life--; } else p.life -= 2.5;  // on the sand it dissolves faster
  }
  food = food.filter((p) => p.life > 0);
  for (const h of hearts) { h.y -= 0.5; h.life--; }
  hearts = hearts.filter((h) => h.life > 0);
  box.dataset.eaten = String(eaten); box.dataset.food = String(food.length); box.dataset.full = String(fish.filter((f) => f.sat >= 4).length);
}
function draw(t) {
  drawWater(t);
  for (const w of weeds) if (!w.front) drawWeed(w, t);
  drawRock();
  drawSand(t);
  for (const p of food) { g.fillStyle = p.life % 2 < 1 ? '#d98a3a' : '#c8742b'; g.fillRect(p.x - 2, p.y - 2, 4, 3); }
  for (const f of fish) drawFish(f, t);
  for (const w of weeds) if (w.front) drawWeed(w, t);
  for (const b of bubbles) {  // glossy bubbles: a faint body, a bright rim and a highlight
    g.fillStyle = 'rgba(190,235,255,.10)'; g.beginPath(); g.arc(b.x, b.y, b.r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(220,245,255,.7)'; g.lineWidth = 1; g.stroke();
    g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(b.x - b.r * 0.35, b.y - b.r * 0.35, Math.max(0.6, b.r * 0.22), 0, Math.PI * 2); g.fill();
  }
  g.font = '14px sans-serif'; g.textAlign = 'center';
  for (const h of hearts) { g.globalAlpha = Math.min(1, h.life / 30); g.fillText('❤️', h.x, h.y); }
  g.globalAlpha = 1;
  if (hint > 0) { g.font = '12px sans-serif'; g.fillStyle = 'rgba(255,255,255,.8)'; g.fillText('\u{1F41F} клик — покормить', W / 2, 18); }
  const vg = g.createRadialGradient(W / 2, H * 0.45, W * 0.35, W / 2, H * 0.5, W * 0.85);  // dark edges
  vg.addColorStop(0, 'rgba(0,10,30,0)'); vg.addColorStop(1, 'rgba(0,10,30,.38)');
  g.fillStyle = vg; g.fillRect(0, 0, W, H);
  const gl = g.createLinearGradient(0, 0, W, 0);  // the glass: a soft sheen
  gl.addColorStop(0, 'rgba(255,255,255,.08)'); gl.addColorStop(0.12, 'rgba(255,255,255,0)'); gl.addColorStop(0.88, 'rgba(255,255,255,0)'); gl.addColorStop(1, 'rgba(255,255,255,.06)');
  g.fillStyle = gl; g.fillRect(0, 0, W, H);
}

panel.loop((dt, t) => { if (dt) step(); draw(t * 1000); }, box);  // only while visible; reduced motion: a still frame
