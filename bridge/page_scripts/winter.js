// Зимняя метель: a winter night over the page. Example page script for the browser bridge (docs/BRIDGE.md, «Page
// scripts»); the body of an async function run in the page, it returns the function that removes everything.
//  - night sky with a moon and twinkling stars, snowy hills with fir trees at the bottom;
//  - snow in three depths driven by one wind model: calm spells and gusts; in strong gusts the flakes turn into
//    streaks, blowing snow clouds sweep across and the screen whitens (a blizzard);
//  - snow piles up into a drift at the bottom, the wind blows it along and lifts spindrift from it;
//  - frost slowly grows over the corners of the screen;
//  - the sound of the wind (Web Audio, synthesized: no files): rumble, whoosh, howl and hiss, all following the same
//    wind as the picture. Browsers start sound only after a click on the page, so when it starts by itself («авто»)
//    the sound comes with the first click. The volume is a slider on the bridge badge (widgets in
//    winter.widgets.json), next to the current wind.
// Everything ignores the mouse (pointer-events: none).
const root = document.documentElement;
const cleanups = [];
let stopped = false;
let raf = 0;
const listen = (target, type, fn, opt) => {
  target.addEventListener(type, fn, opt);
  cleanups.push(() => target.removeEventListener(type, fn, opt));
};
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---- the wind: one model for the picture and the sound. ~0.3 calm, ~1 a gust, up to ~1.6 a blizzard gust
const gusts = [];
let nextGust = 2;
let wind = 0.3;
const windAt = (t) => {
  if (t >= nextGust) {
    const strong = Math.random() < 0.3;
    gusts.push({ t0: t, dur: rnd(3, 7) * (strong ? 1.5 : 1), peak: strong ? rnd(0.9, 1.3) : rnd(0.3, 0.7) });
    nextGust = t + rnd(3, 9);
  }
  let w = 0.32 + 0.12 * Math.sin(t * 0.21) + 0.08 * Math.sin(t * 0.53 + 2) + 0.05 * Math.sin(t * 1.7);
  for (let i = gusts.length - 1; i >= 0; i--) {
    const g = gusts[i];
    const p = (t - g.t0) / g.dur;
    if (p >= 1) { gusts.splice(i, 1); continue; }
    const e = p < 0.3 ? Math.sin((p / 0.3) * Math.PI / 2) : Math.cos(((p - 0.3) / 0.7) * Math.PI / 2);  // fast rise, slow fall
    w += g.peak * e * e;
  }
  return Math.max(0.05, w);
};

// ---- the picture: one canvas over the page (frost has its own, below)
const cv = document.createElement('canvas');
Object.assign(cv.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: '2147483640' });
root.appendChild(cv);
const g = cv.getContext('2d');
const frostCv = document.createElement('canvas');
Object.assign(frostCv.style, {
  position: 'fixed', inset: '0', width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: '2147483641',
  opacity: '0', transition: 'opacity 30s linear',
});
root.appendChild(frostCv);

const sprite = (r, core) => {  // a soft white dot, drawn scaled for every flake / cloud
  const c = document.createElement('canvas');
  c.width = c.height = r * 2;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(r, r, 0, r, r, r);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(core, 'rgba(255,255,255,0.75)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, r * 2, r * 2);
  return c;
};
const FLAKE = sprite(16, 0.35);
const FOG = sprite(64, 0.05);

let vw = 0, vh = 0, dpr = 1;
let skyGrad = null, driftGrad = null;
let land = null;          // hills and trees, drawn once per size
let landH = 0;            // how high the hills reach above the bottom
const COL = 6;            // drift: one height per 6 px
let drift = [];
let maxDrift = 120;
let stars = [], fogs = [], flakes = [], spin = [], sparkles = [];

const LAYERS = [
  { share: 0.55, size: [0.8, 1.8], fall: [22, 42], alpha: 0.5, depth: 0.45 },   // far
  { share: 0.33, size: [1.8, 3.2], fall: [45, 80], alpha: 0.8, depth: 0.75 },   // middle
  { share: 0.12, size: [3.5, 6.5], fall: [80, 140], alpha: 0.95, depth: 1.15 }, // near
];
const newFlake = (L, anywhere) => ({
  L, x: rnd(-60, vw + 60), y: anywhere ? rnd(-20, vh) : rnd(-60, -5), r: rnd(L.size[0], L.size[1]),
  fall: rnd(L.fall[0], L.fall[1]), ph: rnd(0, 6.283), sw: rnd(0.6, 1.6),
});

// ---- the landscape, painted once per size on `land`. The moon is up right: lit faces look right, shadows fall left.
const mixC = (a, b, t) => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t));
const rgba = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const HAZE = [178, 198, 232];   // the air between: far things sink into it
const quad = (a, c, b, p) => (1 - p) * (1 - p) * a + 2 * (1 - p) * p * c + p * p * b;

const treeShadow = (x0, x, base, h, depth) => {  // a soft long shadow on the snow, to the lower left
  x0.save();
  x0.translate(x, base);
  x0.scale(1, 0.14);
  const r = h * 0.8;
  const gr = x0.createRadialGradient(-r * 0.4, 0, 0, -r * 0.4, 0, r * 0.8);
  gr.addColorStop(0, `rgba(60,85,145,${0.1 + 0.3 * depth})`);
  gr.addColorStop(1, 'rgba(60,85,145,0)');
  x0.fillStyle = gr;
  x0.beginPath(); x0.ellipse(-r * 0.4, 0, r * 0.8, r * 0.8, 0, 0, 6.283); x0.fill();
  x0.restore();
};

// a fir tree: many drooping branch layers (lower ones first), needle fringes, moonlit right side, snow clumps on
// the branches. depth: 0 far (small, hazy, flat) .. 1 near (rich, detailed)
const fir = (x0, x, base, h, depth) => {
  const fade = (1 - depth) * 0.78;
  const dark = mixC([8, 24, 32], HAZE, fade);
  const mid = mixC([22, 58, 66], HAZE, fade * 0.92);
  const lit = mixC([92, 148, 156], HAZE, fade * 0.75);
  const snowLit = mixC([250, 252, 255], HAZE, fade * 0.25);
  const snowSh = mixC([138, 162, 206], HAZE, fade * 0.55);
  const detail = h > 55;
  // snow heaped at the foot
  x0.fillStyle = rgba(mixC(snowLit, snowSh, 0.25));
  x0.beginPath(); x0.ellipse(x, base, h * 0.2, h * 0.03 + 1, 0, 0, 6.283); x0.fill();
  x0.fillStyle = rgba(mixC([46, 34, 38], HAZE, fade));
  x0.fillRect(x - h * 0.017, base - h * 0.13, h * 0.034, h * 0.13);
  const n = clamp(Math.round(7 + h * 0.06), 7, 22);
  const lean = rnd(-0.025, 0.025) * h;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const y = base - h * 0.08 - t * h * 0.84;
    const cx = x + lean * t;
    const w = (h * 0.31 * Math.pow(1 - t, 0.92) + h * 0.03) * rnd(0.82, 1.12);
    const th = Math.max(1.2, Math.min(h * 0.04, 3 + h * 0.012) * (1 - t * 0.5));  // branch thickness at the trunk
    for (const side of [-1, 1]) {
      const ww = w * rnd(0.72, 1.15);
      const tipX = cx + side * ww, tipY = y + ww * rnd(0.2, 0.36);       // branches droop
      const ux = cx + side * ww * 0.55, uy = y - th * 0.7;                 // upper edge control point
      const lx = cx + side * ww * 0.5, ly = y + th * 1.5;                  // lower edge control point
      const gr = x0.createLinearGradient(cx, 0, tipX, 0);
      const core = mixC(dark, mid, 0.2);
      if (side > 0) { gr.addColorStop(0, rgba(core)); gr.addColorStop(0.4, rgba(mid)); gr.addColorStop(1, rgba(lit)); } else { gr.addColorStop(0, rgba(core)); gr.addColorStop(0.6, rgba(mixC(dark, mid, 0.5))); gr.addColorStop(1, rgba(mixC(dark, lit, 0.3))); }
      // under the branch: occlusion on the layer below
      x0.fillStyle = rgba(dark, 0.35);
      x0.beginPath(); x0.moveTo(cx, y + th); x0.quadraticCurveTo(lx, ly + th * 1.2, tipX, tipY + th * 0.8); x0.lineTo(tipX, tipY); x0.quadraticCurveTo(lx, ly, cx, y + th); x0.fill();
      // the branch
      x0.fillStyle = gr;
      x0.beginPath(); x0.moveTo(cx, y - th); x0.quadraticCurveTo(ux, uy, tipX, tipY); x0.quadraticCurveTo(lx, ly, cx, y + th); x0.closePath(); x0.fill();
      // needles: short strokes hanging from the lower edge and sticking out past the tip
      x0.strokeStyle = gr; x0.lineWidth = Math.max(0.6, h * 0.0055); x0.lineCap = 'round';
      x0.beginPath();
      const steps = Math.ceil(ww / (detail ? 1.8 : 3));
      for (let k = 1; k <= steps; k++) {
        const p = k / steps;
        const px = quad(cx, lx, tipX, p), py = quad(y + th, ly, tipY, p);
        const len = th * rnd(0.5, 1.3) * (0.6 + p);
        x0.moveTo(px, py); x0.lineTo(px + side * len * rnd(0.2, 0.8), py + len);
      }
      for (let k = 0; k < (detail ? 5 : 2); k++) { const a = rnd(-0.6, 0.6); x0.moveTo(tipX, tipY); x0.lineTo(tipX + side * Math.cos(a) * th * 1.6, tipY + Math.sin(a) * th * 1.6 + th * 0.4); }
      x0.stroke();
      if (detail) {  // a few lighter needle tufts on the upper surface catch the moonlight
        x0.strokeStyle = rgba(mixC(lit, [200, 230, 235], side > 0 ? 0.35 : 0), side > 0 ? 0.55 : 0.25);
        x0.beginPath();
        for (let k = 0; k < ww / 4; k++) {
          const p = rnd(0.3, 1);
          const px = quad(cx, ux, tipX, p), py = quad(y - th, uy, tipY, p) + rnd(0, th);
          x0.moveTo(px, py); x0.lineTo(px + side * rnd(2, 5) * (h / 200), py + rnd(1, 4) * (h / 200));
        }
        x0.stroke();
      }
      // snow lying on the branch: a lumpy clump along the upper edge, bluish shadow under it, a bright rim on top
      const p0 = rnd(0.08, 0.22), p1 = rnd(0.7, 0.95), S = 14;
      const top = [], bot = [];
      const ph = rnd(0, 6.28);
      for (let k = 0; k <= S; k++) {
        const p = p0 + ((p1 - p0) * k) / S;
        const bx = quad(cx, ux, tipX, p), by = quad(y - th, uy, tipY, p);
        const swell = Math.sin(((k / S) * Math.PI)) * (0.75 + 0.35 * Math.sin(k * 1.7 + ph));
        top.push([bx, by - th * 1.3 * swell - 0.4]);
        bot.push([bx, by + th * 0.45 * swell]);
      }
      const clump = (dy) => {
        x0.beginPath(); x0.moveTo(top[0][0], top[0][1] + dy);
        for (const [a, b] of top) x0.lineTo(a, b + dy);
        for (let k = bot.length - 1; k >= 0; k--) x0.lineTo(bot[k][0], bot[k][1] + dy);
        x0.closePath();
      };
      x0.fillStyle = rgba(snowSh, 0.9); clump(Math.max(0.8, th * 0.35)); x0.fill();
      const sg = x0.createLinearGradient(0, y - th * 2.2, 0, y + th);
      sg.addColorStop(0, rgba(side > 0 ? snowLit : mixC(snowLit, snowSh, 0.35)));
      sg.addColorStop(1, rgba(mixC(snowLit, snowSh, side > 0 ? 0.45 : 0.7)));
      x0.fillStyle = sg; clump(0); x0.fill();
      if (detail && side > 0) {  // moonlit rim
        x0.strokeStyle = 'rgba(255,255,255,0.85)'; x0.lineWidth = 0.9;
        x0.beginPath(); top.forEach(([a, b], k) => (k ? x0.lineTo(a, b) : x0.moveTo(a, b))); x0.stroke();
      }
      if (Math.random() < 0.35) {  // a lump of snow hanging at the tip
        x0.fillStyle = rgba(side > 0 ? snowLit : mixC(snowLit, snowSh, 0.4));
        x0.beginPath(); x0.ellipse(tipX - side * th * 0.4, tipY - th * 0.2, th * 0.9, th * 0.6, 0, 0, 6.283); x0.fill();
      }
    }
  }
  // the top shoot with a snow cap
  const tx = x + lean, ty = base - h * 0.92;
  x0.strokeStyle = rgba(mid); x0.lineWidth = Math.max(1, h * 0.007);
  x0.beginPath(); x0.moveTo(tx, ty + h * 0.03); x0.lineTo(tx, base - h * 0.95); x0.stroke();
  x0.fillStyle = rgba(snowLit);
  x0.beginPath(); x0.ellipse(tx + h * 0.004, ty - h * 0.005, h * 0.018 + 0.6, h * 0.012 + 0.5, 0, 0, 6.283); x0.fill();
};

// a ridge line across the screen; returns [x, y] every `step` px
const ridgeLine = (y0, parts, step) => {
  const pts = [];
  for (let x = 0; x <= vw + step; x += step) {
    let y = vh - y0;
    for (const [a, f, p] of parts) y -= a * Math.sin(x * f + p);
    pts.push([x, y]);
  }
  return pts;
};
const ridgeAt = (pts, step, x) => pts[clamp(Math.round(x / step), 0, pts.length - 1)][1];
// fill under a ridge, light the faces that look at the moon (descending to the right), shade the others, add a rim
const paintRidge = (x0, pts, topC, botC, alpha, rim, faceLight, faceShade, depthPx) => {
  const minY = Math.min(...pts.map((p) => p[1]));
  const gr = x0.createLinearGradient(0, minY, 0, vh);
  gr.addColorStop(0, rgba(topC, alpha)); gr.addColorStop(1, rgba(botC, alpha));
  x0.beginPath(); x0.moveTo(0, vh);
  for (const [a, b] of pts) x0.lineTo(a, b);
  x0.lineTo(vw + 20, vh); x0.closePath();
  x0.fillStyle = gr; x0.fill();
  // the faces: one horizontal gradient (colour by the smoothed slope), laid in bands that fade with depth below the
  // ridge, so there are no seams between segments
  for (const [c, sign] of [[faceLight, 1], [faceShade, -1]]) {
    const hg = x0.createLinearGradient(0, 0, vw, 0);
    for (let i = 0; i < pts.length - 1; i++) {
      let s = 0, m = 0;
      for (let j = Math.max(0, i - 3); j <= Math.min(pts.length - 2, i + 3); j++) { s += (pts[j + 1][1] - pts[j][1]) / (pts[j + 1][0] - pts[j][0]); m++; }
      const k = clamp((sign * s) / m * 2.2, 0, 1);
      hg.addColorStop(clamp(pts[i][0] / vw, 0, 1), rgba(c, 0.55 * k));
    }
    const B = 8;
    for (let b = 0; b < B; b++) {
      const d0 = (depthPx * b) / B, d1 = (depthPx * (b + 1)) / B;
      x0.globalAlpha = 1 - b / B;
      x0.beginPath();
      pts.forEach(([a, y], i) => (i ? x0.lineTo(a, y + d0) : x0.moveTo(a, y + d0)));
      for (let i = pts.length - 1; i >= 0; i--) x0.lineTo(pts[i][0], pts[i][1] + d1);
      x0.closePath();
      x0.fillStyle = hg; x0.fill();
    }
    x0.globalAlpha = 1;
  }
  if (rim) {
    x0.strokeStyle = rim; x0.lineWidth = 1.3;
    x0.beginPath(); pts.forEach(([a, b], i) => (i ? x0.lineTo(a, b + 0.5) : x0.moveTo(a, b + 0.5))); x0.stroke();
  }
};
const snowTexture = (x0, pts, step, count) => {  // tiny grains and glints on a slope
  for (let i = 0; i < count; i++) {
    const x = rnd(0, vw), y0 = ridgeAt(pts, step, x);
    const y = rnd(y0 + 2, vh);
    x0.fillStyle = Math.random() < 0.55 ? 'rgba(255,255,255,0.55)' : 'rgba(120,145,200,0.18)';
    x0.fillRect(x, y, rnd(0.6, 1.6), rnd(0.6, 1.2));
  }
};

const buildLand = () => {
  land = document.createElement('canvas');
  land.width = Math.round(vw * dpr); land.height = Math.round(vh * dpr);
  const x0 = land.getContext('2d');
  x0.setTransform(dpr, 0, 0, dpr, 0, 0);
  landH = Math.min(vh * 0.22, 205);
  const sc = Math.min(1.15, vh / 850);
  const STEP = 6;
  const drawTrees = (list) => {
    list.sort((a, b) => a.base - b.base || a.h - b.h);  // higher up = farther: drawn first
    for (const t of list) treeShadow(x0, t.x, t.base, t.h, t.depth);
    for (const t of list) fir(x0, t.x, t.base, t.h, t.depth);
  };
  // mountains far away in the haze: jagged, snowy faces toward the moon
  const P = () => rnd(0, 6.28);
  const mtn = ridgeLine(landH * 0.95, [[landH * 0.28, 0.0042, P()], [landH * 0.14, 0.013, P()], [landH * 0.06, 0.037, P()], [landH * 0.025, 0.09, P()]], STEP);
  paintRidge(x0, mtn, [205, 218, 242], [180, 198, 232], 0.5, 'rgba(255,255,255,0.45)', [255, 255, 255], [120, 140, 190], landH * 0.5);
  // far hills with a forest in clumps
  const far = ridgeLine(landH * 0.6, [[landH * 0.16, 0.0033, P()], [landH * 0.06, 0.0105, P()], [landH * 0.02, 0.031, P()]], STEP);
  paintRidge(x0, far, [222, 232, 248], [170, 189, 224], 0.94, 'rgba(255,255,255,0.8)', [255, 255, 255], [125, 148, 200], landH * 0.35);
  snowTexture(x0, far, STEP, vw * 0.6);
  const farTrees = [];
  for (let c = 0; c < vw / 150; c++) {
    const cx = rnd(-40, vw + 40), cnt = 3 + Math.floor(Math.random() * 7), spread = rnd(30, 90);
    for (let k = 0; k < cnt; k++) {
      const x = cx + rnd(-spread, spread);
      farTrees.push({ x, base: ridgeAt(far, STEP, x) + rnd(3, 14), h: rnd(16, 40) * sc, depth: rnd(0.15, 0.35) });
    }
  }
  drawTrees(farTrees);
  // near hills: white, mid-size trees
  const near = ridgeLine(landH * 0.3, [[landH * 0.1, 0.0029, P()], [landH * 0.045, 0.0088, P()], [landH * 0.012, 0.027, P()]], STEP);
  paintRidge(x0, near, [246, 249, 255], [188, 203, 230], 1, 'rgba(255,255,255,1)', [255, 255, 255], [140, 162, 210], landH * 0.3);
  snowTexture(x0, near, STEP, vw * 0.9);
  const nearTrees = [];
  for (let i = 0; i < vw / 120; i++) {
    const x = ((i + rnd(0, 0.9)) / (vw / 120)) * vw;
    if (Math.random() < 0.3) continue;  // clearings
    nearTrees.push({ x, base: ridgeAt(near, STEP, x) + rnd(4, 16), h: rnd(48, 96) * sc, depth: rnd(0.6, 0.8) });
  }
  drawTrees(nearTrees);
  // a few big trees in front, at the sides (the page's margins)
  const big = (fx, f) => ({ x: vw * fx, base: vh + 4, h: Math.min(vh * 0.44, 340) * f, depth: 1 });
  drawTrees([big(rnd(0.005, 0.035), rnd(0.9, 1)), big(rnd(0.05, 0.09), rnd(0.55, 0.7)), big(rnd(0.955, 0.99), rnd(0.85, 1)), big(rnd(0.9, 0.935), rnd(0.5, 0.62))]);
};

const buildFrost = () => {  // ice crystals growing from the corners and edges, drawn once
  frostCv.width = vw; frostCv.height = vh;
  const x0 = frostCv.getContext('2d');
  const corner = (cx, cy) => {
    const gr = x0.createRadialGradient(cx, cy, 0, cx, cy, Math.min(vw, vh) * 0.45);
    gr.addColorStop(0, 'rgba(225,238,255,0.55)'); gr.addColorStop(0.5, 'rgba(225,238,255,0.15)'); gr.addColorStop(1, 'rgba(225,238,255,0)');
    x0.fillStyle = gr; x0.fillRect(0, 0, vw, vh);
  };
  [[0, 0], [vw, 0], [0, vh], [vw, vh]].forEach(([cx, cy]) => corner(cx, cy));
  const lines = [];
  const branch = (x, y, ang, len, w, depth) => {
    if (depth <= 0 || len < 3) return;
    const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
    lines.push([x, y, x2, y2, w]);
    const twigs = 2 + Math.floor(Math.random() * 2);
    for (let k = 0; k < twigs; k++) {
      const p = rnd(0.25, 0.9);
      const side = Math.random() < 0.5 ? -1 : 1;
      branch(x + (x2 - x) * p, y + (y2 - y) * p, ang + side * rnd(0.6, 1.1), len * rnd(0.3, 0.5), w * 0.6, depth - 1);
    }
    branch(x2, y2, ang + rnd(-0.3, 0.3), len * rnd(0.6, 0.8), w * 0.8, depth - 1);
  };
  const seeds = (cx, cy, a0, a1, count) => {
    for (let i = 0; i < count; i++) branch(cx + rnd(-30, 30), cy + rnd(-30, 30), rnd(a0, a1), rnd(50, 120), 1.6, 4);
  };
  const P = Math.PI;
  seeds(0, 0, 0, P / 2, 10); seeds(vw, 0, P / 2, P, 10); seeds(0, vh, -P / 2, 0, 8); seeds(vw, vh, P, P * 1.5, 8);
  for (let i = 0; i < 6; i++) { seeds(rnd(0, vw), 0, P * 0.3, P * 0.7, 1); seeds(0, rnd(0, vh), -P * 0.2, P * 0.2, 1); seeds(vw, rnd(0, vh), P * 0.8, P * 1.2, 1); }
  x0.lineCap = 'round';
  for (const [color, extra] of [['rgba(190,215,245,0.25)', 2], ['rgba(245,250,255,0.75)', 0]]) {  // glow, then the line
    x0.strokeStyle = color;
    for (const [a, b, c, d, w] of lines) { x0.lineWidth = w + extra; x0.beginPath(); x0.moveTo(a, b); x0.lineTo(c, d); x0.stroke(); }
  }
};

const resize = () => {
  dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  vw = innerWidth; vh = innerHeight;
  cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  skyGrad = g.createLinearGradient(0, 0, 0, vh);
  skyGrad.addColorStop(0, 'rgba(10,28,82,0.6)'); skyGrad.addColorStop(0.55, 'rgba(28,58,135,0.26)'); skyGrad.addColorStop(1, 'rgba(60,95,160,0.08)');
  buildLand();
  maxDrift = Math.min(vh * 0.16, 140);
  driftGrad = g.createLinearGradient(0, vh - maxDrift, 0, vh);
  driftGrad.addColorStop(0, '#ffffff'); driftGrad.addColorStop(1, '#c9d8ef');
  const n = Math.ceil(vw / COL) + 2;
  const old = drift;
  drift = [];
  for (let i = 0; i < n; i++) drift.push(old.length ? old[Math.min(old.length - 1, Math.floor((i * old.length) / n))] : 12 + 5 * Math.sin(i * 0.3) + 3 * Math.sin(i * 0.11));
  stars = [];
  for (let i = 0; i < vw * vh / 9000; i++) stars.push({ x: rnd(0, vw), y: rnd(0, vh * 0.5) ** 1.15 / (vh * 0.5) ** 0.15, r: Math.random() < 0.1 ? 1.6 : rnd(0.5, 1.1), ph: rnd(0, 6.28), sp: rnd(1, 3.5) });
  fogs = [];
  for (let i = 0; i < 12; i++) fogs.push({ x: rnd(-400, vw), y: vh * (0.25 + Math.random() * 0.7), w: rnd(300, 750), h: rnd(90, 220), k: rnd(0.7, 1.2) });
  const want = Math.round(clamp((vw * vh) / 850, 700, 2600));
  flakes = [];
  for (const L of LAYERS) for (let i = 0; i < want * L.share; i++) flakes.push(newFlake(L, true));
  sparkles = [];
  for (let i = 0; i < vw / 30; i++) sparkles.push({ i: Math.floor(rnd(0, n)), ph: rnd(0, 6.28), sp: rnd(2, 5), dy: rnd(2, 14) });
  buildFrost();
};
resize();
listen(window, 'resize', resize);
setTimeout(() => { frostCv.style.opacity = '0.8'; }, 50);  // frost grows over 30 s (CSS transition)

const driftAt = (x) => drift[clamp(Math.floor(x / COL), 0, drift.length - 1)];
const addSnow = (x, r) => {
  const i = clamp(Math.floor(x / COL), 0, drift.length - 1);
  drift[i] += r * 0.14 * Math.max(0, 1 - drift[i] / maxDrift);
};

// ---- the sound of the wind: noise through filters, all driven by `wind`
// The volume is the badge's slider (bridge panel: setting `volume`, 0..100); `wind` and `sound` are shown there as
// text. Run outside the bridge (no `panel`), it plays at 60.
const P = typeof panel !== 'undefined' && panel ? panel : null;
let actx = null, master = null, voices = null;
let volume = Number(P && P.get('volume') !== undefined ? P.get('volume') : 60);
const level = () => 1.4 * (clamp(volume, 0, 100) / 100) ** 2;  // a power curve: the slider feels even
const label = () => {
  if (P) P.set('sound', !actx ? '· без звука' : volume <= 0 ? '· 🔇' : actx.state === 'running' ? '' : '· кликни по странице: звук');
};
const AC = window.AudioContext || window.webkitAudioContext;
const noiseBuffer = (kind, sec) => {  // loops without a click: the tail is cross-faded into the head
  const sr = actx.sampleRate, len = Math.floor(sr * sec), F = Math.floor(sr * 0.25);
  const buf = actx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const a = new Float32Array(len + F);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < len + F; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; a[i] = last * 3.5; } else {  // pink (Paul Kellet)
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        a[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
      }
    }
    for (let i = 0; i < F; i++) a[i] = a[i] * (i / F) + a[len + i] * (1 - i / F);
    buf.getChannelData(ch).set(a.subarray(0, len));
  }
  return buf;
};
if (AC) {
  try {
    actx = new AC();
    const brown = noiseBuffer('brown', 6), pink = noiseBuffer('pink', 6);
    const src = (buf) => { const s = actx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, rnd(0, 5)); return s; };
    const filter = (type, f, q) => { const x = actx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
    const gain = (v) => { const x = actx.createGain(); x.gain.value = v; return x; };
    const pan = (v) => { const x = actx.createStereoPanner ? actx.createStereoPanner() : null; if (x) x.pan.value = v; return x; };
    const comp = actx.createDynamicsCompressor();
    master = gain(0);
    master.connect(comp); comp.connect(actx.destination);
    const chain = (...nodes) => { const real = nodes.filter(Boolean); for (let i = 0; i < real.length - 1; i++) real[i].connect(real[i + 1]); return real; };
    voices = {
      rumble: chain(src(brown), filter('lowpass', 300, 0.7), gain(0), master),        // low roar
      whoosh: chain(src(pink), filter('bandpass', 800, 0.7), gain(0), pan(0), master), // the body of a gust
      howl1: chain(src(pink), filter('bandpass', 420, 28), gain(0), pan(-0.5), master), // whistling in the corners
      howl2: chain(src(pink), filter('bandpass', 700, 34), gain(0), pan(0.5), master),
      hiss: chain(src(pink), filter('highpass', 3200, 0.5), gain(0), master),          // snow grains hitting
    };
    master.gain.setTargetAtTime(level(), actx.currentTime, 1.2);  // fade in
    listen(actx, 'statechange', label);
    const wake = () => { if (volume > 0 && actx.state === 'suspended' && !document.hidden) actx.resume(); };
    listen(window, 'pointerdown', wake, true);  // a context made without a click waits for one (autoplay policy)
    listen(window, 'keydown', wake, true);
    listen(document, 'visibilitychange', () => { if (document.hidden) actx.suspend(); else wake(); });
    wake();
  } catch (e) {
    console.warn('winter: no sound', e);
    actx = null;
  }
}
if (P) {
  P.on('volume', (v) => {  // the badge's slider moved
    volume = Number(v);
    if (!actx) return;
    master.gain.setTargetAtTime(level(), actx.currentTime, 0.08);
    if (volume > 0 && actx.state === 'suspended' && !document.hidden) actx.resume();
    label();
  });
}
label();
let lastSound = 0;
const sound = (t) => {
  if (!voices || actx.state !== 'running') return;
  const now = actx.currentTime, k = 0.15, w = wind;
  const set = (param, v) => param.setTargetAtTime(v, now, k);
  set(voices.rumble[1].frequency, 220 + w * 420); set(voices.rumble[2].gain, 0.3 + w * 0.45);
  set(voices.whoosh[1].frequency, 450 + w * 900 + 150 * Math.sin(t * 0.7)); set(voices.whoosh[2].gain, 0.15 + w * w * 0.9);
  if (voices.whoosh[3].pan) set(voices.whoosh[3].pan, 0.5 * Math.sin(t * 0.23));
  const howl = Math.max(0, w - 0.35) ** 1.5;
  set(voices.howl1[1].frequency, 330 + w * 380 + 60 * Math.sin(t * 0.9) + 25 * Math.sin(t * 2.3)); set(voices.howl1[2].gain, howl * 9);
  set(voices.howl2[1].frequency, 560 + w * 520 + 80 * Math.sin(t * 0.61 + 1) + 30 * Math.sin(t * 1.9)); set(voices.howl2[2].gain, howl * 6);
  set(voices.hiss[2].gain, 0.03 + w * 0.12);
};

// ---- the frame
const t0 = performance.now();
let prev = t0;
let windName = '';
const frame = (nowMs) => {
  if (stopped) return;
  const dt = Math.min(0.05, (nowMs - prev) / 1000);
  prev = nowMs;
  const t = (nowMs - t0) / 1000;
  wind = windAt(t);
  if (nowMs - lastSound > 40) { lastSound = nowMs; sound(t); }
  if (P) {  // the wind's name on the badge, when it changes
    const name = wind < 0.45 ? 'тихо' : wind < 0.8 ? 'ветер' : wind < 1.15 ? 'порывы' : 'буран';
    if (name !== windName) { windName = name; P.set('wind', name); }
  }
  const ws = wind * 560;           // px/s to the right at full depth
  const storm = clamp((wind - 0.7) / 0.7, 0, 1);

  g.clearRect(0, 0, vw, vh);
  g.globalAlpha = 1;
  g.fillStyle = skyGrad; g.fillRect(0, 0, vw, vh);

  // stars and the moon fade in the blizzard
  const clear = 1 - storm * 0.85;
  g.fillStyle = '#fff';
  for (const s of stars) {
    g.globalAlpha = clear * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.sp + s.ph)));
    g.fillRect(s.x, s.y, s.r, s.r);
  }
  const mx = vw * 0.83, my = Math.min(vh * 0.15, 120), mr = 34;
  g.globalAlpha = clear;
  const halo = g.createRadialGradient(mx, my, mr * 0.8, mx, my, mr * 5);
  halo.addColorStop(0, 'rgba(220,232,255,0.45)'); halo.addColorStop(1, 'rgba(220,232,255,0)');
  g.fillStyle = halo; g.fillRect(mx - mr * 5, my - mr * 5, mr * 10, mr * 10);
  const moon = g.createRadialGradient(mx - 10, my - 10, 4, mx, my, mr);
  moon.addColorStop(0, '#fffdf3'); moon.addColorStop(1, '#e2e0d2');
  g.fillStyle = moon; g.beginPath(); g.arc(mx, my, mr, 0, 6.283); g.fill();
  g.fillStyle = 'rgba(180,178,165,0.35)';
  for (const [dx, dy, r] of [[-10, -6, 7], [9, 8, 5], [6, -13, 4], [-4, 14, 3.5]]) { g.beginPath(); g.arc(mx + dx, my + dy, r, 0, 6.283); g.fill(); }

  // snow: far layer behind the hills, the rest in front
  const streaks = [[], [], []];
  const drawFlakes = (which) => {
    for (const f of flakes) {
      const L = f.L;
      if (L !== LAYERS[which]) continue;
      const d = L.depth;
      const turb = (Math.sin(f.y * 0.012 + t * 1.1 + f.ph) * 40 + Math.sin(f.x * 0.008 - t * 0.7) * 25) * wind;
      f.vx = ws * d + Math.sin(t * f.sw + f.ph) * 18 * d + turb * d;
      f.vy = f.fall + Math.sin(f.x * 0.005 + t * 1.6 + f.ph) * wind * 60 * d;  // gusts toss flakes up and down
      f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.x > vw + 40) { f.x = -rnd(10, 80); f.y = rnd(-20, vh * 0.9); } else if (f.x < -120) f.x = vw + 30;
      const ground = L === LAYERS[0] ? vh - landH * 0.55 : vh - driftAt(f.x);
      if (f.y > ground) {
        if (L !== LAYERS[0]) addSnow(f.x, f.r);
        f.y = rnd(-40, -5); f.x = rnd(-vw * 0.6 * Math.min(1, wind), vw + 20);
        continue;
      }
      const speed = Math.hypot(f.vx, f.vy);
      if (speed > 260 && L !== LAYERS[0]) { streaks[which].push(f); continue; }
      g.globalAlpha = L.alpha;
      g.drawImage(FLAKE, f.x - f.r * 1.6, f.y - f.r * 1.6, f.r * 3.2, f.r * 3.2);
    }
    if (streaks[which].length) {
      const L = LAYERS[which];
      g.globalAlpha = L.alpha * 0.6; g.strokeStyle = '#fff'; g.lineCap = 'round';
      g.lineWidth = (L.size[0] + L.size[1]) * 0.3;
      g.beginPath();
      for (const f of streaks[which]) { g.moveTo(f.x - f.vx * 0.035, f.y - f.vy * 0.035); g.lineTo(f.x, f.y); }
      g.stroke();
    }
  };
  drawFlakes(0);
  g.globalAlpha = 1;
  g.drawImage(land, 0, 0, vw, vh);

  // blowing snow clouds
  for (const c of fogs) {
    c.x += ws * 0.85 * c.k * dt;
    if (c.x > vw + 50) { c.x = -c.w - rnd(0, 300); c.y = vh * (0.25 + Math.random() * 0.7); }
    g.globalAlpha = 0.04 + Math.max(0, wind - 0.4) * 0.2;
    g.drawImage(FOG, c.x, c.y - c.h / 2, c.w, c.h);
  }
  drawFlakes(1);

  // the drift: the wind carries it along and smooths it
  const carry = Math.max(0, wind - 0.55) * dt * 0.9;
  if (carry > 0) {
    for (let i = drift.length - 2; i >= 0; i--) {
      const m = Math.max(0, drift[i] - 8) * carry * 0.12;
      drift[i] -= m; drift[i + 1] += m;
    }
    drift[drift.length - 1] = Math.min(drift[drift.length - 1], maxDrift * 0.7);
  }
  let left = drift[0];
  for (let i = 1; i < drift.length - 1; i++) {
    const cur = drift[i];
    drift[i] += (left + drift[i + 1] - 2 * cur) * 0.06;
    left = cur;
  }
  g.globalAlpha = 1;
  g.beginPath(); g.moveTo(0, vh);
  for (let i = 0; i < drift.length; i++) g.lineTo(i * COL, vh - drift[i]);
  g.lineTo(vw + 10, vh); g.closePath();
  g.fillStyle = driftGrad; g.fill();
  g.strokeStyle = 'rgba(140,170,215,0.35)'; g.lineWidth = 4; g.stroke();
  g.beginPath();
  for (let i = 0; i < drift.length; i++) g.lineTo(i * COL, vh - drift[i] + 1);
  g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 1.5; g.stroke();
  g.fillStyle = '#fff';
  for (const s of sparkles) {  // glints on the snow
    const a = Math.sin(t * s.sp + s.ph);
    if (a < 0.6) continue;
    g.globalAlpha = (a - 0.6) * 2.5;
    const x = s.i * COL, y = vh - (drift[s.i] || 0) + s.dy;
    g.fillRect(x - 0.5, y - 2.5, 1, 5); g.fillRect(x - 2.5, y - 0.5, 5, 1);
  }

  // spindrift: snow lifted off the drift by strong wind
  if (wind > 0.65 && spin.length < 450) {
    const n = Math.floor((wind - 0.65) * 30);
    for (let k = 0; k < n; k++) {
      const x = rnd(-20, vw);
      spin.push({ x, y: vh - driftAt(x) - 1, vx: ws * rnd(0.7, 1.3), vy: -rnd(5, 45), life: rnd(0.8, 2.2), age: 0, r: rnd(0.8, 2) });
    }
  }
  for (let i = spin.length - 1; i >= 0; i--) {
    const p = spin[i];
    p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 12 * dt;
    if (p.age > p.life || p.x > vw + 20) { spin.splice(i, 1); continue; }
    g.globalAlpha = 0.75 * (1 - p.age / p.life);
    g.drawImage(FLAKE, p.x - p.r * 1.6, p.y - p.r * 1.6, p.r * 3.2, p.r * 3.2);
  }
  drawFlakes(2);

  // whiteout in the strongest gusts
  if (storm > 0) {
    g.globalAlpha = storm * 0.32;
    g.fillStyle = 'rgb(222,234,252)'; g.fillRect(0, 0, vw, vh);
  }
  g.globalAlpha = 1;
  raf = requestAnimationFrame(frame);
};
raf = requestAnimationFrame(frame);

return () => {
  stopped = true;
  cancelAnimationFrame(raf);
  cleanups.forEach((f) => f());
  cv.remove(); frostCv.remove();
  if (actx) {
    try { master.gain.setTargetAtTime(0, actx.currentTime, 0.1); } catch (e) { /* closed */ }
    const ctx = actx;
    setTimeout(() => ctx.close().catch(() => {}), 400);
  }
};
