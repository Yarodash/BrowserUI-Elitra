// Аквариум: the page turns into an aquarium. Example page script for the browser bridge (docs/BRIDGE.md, «Page
// scripts»): saved with `script_save` (match github.com), it gets «▶ Аквариум» and «авто» on the badge there.
// The body of an async function run in the page; it returns the function that removes everything (the ■ button).
//  - a WebGL shader over the whole page: water tint (deeper at the bottom), caustics, light rays;
//  - the page itself ripples like seen through water (SVG turbulence + displacement on <body>);
//  - fish that never stop coming (now and then a school), sand, swaying weed and coral, a crab, bubbles.
// Everything ignores the mouse (pointer-events: none). Note: a filter on <body> makes the page's fixed header
// scroll with the page while the aquarium is on.
const root = document.documentElement;
const timers = [];
const anims = new Set();
let stopped = false;
let raf = 0;
let onResize = null;

// ---- the page ripples like seen through water: SVG turbulence + displacement on <body>
const NS = 'http://www.w3.org/2000/svg';
const svg = document.createElementNS(NS, 'svg');
svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
svg.style.position = 'absolute';
const filt = document.createElementNS(NS, 'filter');
filt.setAttribute('id', '__aqf'); filt.setAttribute('x', '-5%'); filt.setAttribute('y', '-5%');
filt.setAttribute('width', '110%'); filt.setAttribute('height', '110%');
filt.setAttribute('color-interpolation-filters', 'sRGB');
const turb = document.createElementNS(NS, 'feTurbulence');
turb.setAttribute('type', 'fractalNoise'); turb.setAttribute('baseFrequency', '0.008 0.016');
turb.setAttribute('numOctaves', '2'); turb.setAttribute('seed', '7'); turb.setAttribute('result', 'n');
const disp = document.createElementNS(NS, 'feDisplacementMap');
disp.setAttribute('in', 'SourceGraphic'); disp.setAttribute('in2', 'n'); disp.setAttribute('scale', '9');
disp.setAttribute('xChannelSelector', 'R'); disp.setAttribute('yChannelSelector', 'G');
filt.appendChild(turb); filt.appendChild(disp); svg.appendChild(filt); root.appendChild(svg);
const FILTER = 'url(#__aqf)';
// SPA sites (GitHub's Turbo) may replace <body>: put the filter back
const applyFilter = () => { if (!stopped && document.body && document.body.style.filter !== FILTER) document.body.style.filter = FILTER; };
applyFilter();
timers.push(setInterval(applyFilter, 1000));

// ---- the aquarium layer: sand, plants, fish, bubbles
const box = document.createElement('div');
Object.assign(box.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '2147483600', overflow: 'hidden' });
root.appendChild(box);
const anim = (el, frames, opts) => {
  const a = el.animate(frames, opts);
  anims.add(a);
  a.addEventListener('finish', () => anims.delete(a));
  return a;
};

const sand = document.createElement('div');
const edge = [];
for (let i = 0; i <= 40; i++) edge.push(`${i * 2.5}% ${18 + 12 * Math.sin(i * 0.7) + 6 * Math.sin(i * 1.9)}%`);
Object.assign(sand.style, {
  position: 'absolute', left: '0', right: '0', bottom: '0', height: '70px',
  background: 'linear-gradient(#f2dfa8, #d4b273 60%, #b8935a)',
  clipPath: `polygon(${edge.join(',')}, 100% 100%, 0 100%)`,
});
box.appendChild(sand);

const deco = (txt, leftPct, size, bottom, sway) => {
  const d = document.createElement('div');
  d.textContent = txt;
  Object.assign(d.style, { position: 'absolute', left: leftPct + '%', bottom: bottom + 'px', fontSize: size + 'px', lineHeight: '1', transformOrigin: '50% 100%' });
  box.appendChild(d);
  if (sway) {
    anim(d, [{ transform: `rotate(${-sway}deg)` }, { transform: `rotate(${sway}deg)` }],
      { duration: 2200 + Math.random() * 1800, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out', delay: -Math.random() * 3000 });
  }
  return d;
};
[[3, '🌿', 86], [11, '🌱', 60], [19, '🪸', 70], [28, '🌿', 100], [41, '🌿', 72], [55, '🪸', 64], [64, '🌿', 92], [76, '🌱', 66], [86, '🌿', 96], [94, '🪸', 58]]
  .forEach(([x, e, s]) => deco(e, x, s, 22, e === '🪸' ? 2 : 9));
[[15, '🐚', 28], [34, '🪨', 34], [48, '⭐', 24], [70, '🐚', 24], [82, '🪨', 30]].forEach(([x, e, s]) => deco(e, x, s, 10, 0));
const crab = deco('🦀', 5, 34, 14, 0);
anim(crab, [{ left: '4%' }, { left: '88%' }], { duration: 38000, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' });

const FISH = ['🐟', '🐟', '🐟', '🐠', '🐠', '🐡', '🐟', '🐠', '🦈', '🐙', '🦑', '🐢'];
let alive = 0;
// one fish across the screen; dir 1: to the right (emoji face left, so they are mirrored)
const swim = (kind, size, dir, y, speed, delay) => {
  if (stopped) return;
  const W = innerWidth;
  const f = document.createElement('div');
  f.textContent = kind;
  const far = size < 40;
  Object.assign(f.style, {
    position: 'absolute', left: '0', top: '0', fontSize: size + 'px', lineHeight: '1',
    opacity: far ? '0.65' : '1', filter: far ? 'blur(1px)' : 'none', willChange: 'transform',
  });
  box.appendChild(f);
  const dist = W + size * 2 + 200;
  const amp = 10 + Math.random() * 25, waves = 1.5 + Math.random() * 2.5, ph = Math.random() * 6.28;
  const frames = [];
  for (let k = 0; k <= 30; k++) {
    const p = k / 30;
    const x = dir > 0 ? -size - 100 + dist * p : W + 100 - dist * p;
    const yy = y + Math.sin(p * 6.283 * waves + ph) * amp;
    const rot = Math.cos(p * 6.283 * waves + ph) * 8 * dir;
    frames.push({ transform: `translate(${x}px, ${yy}px) rotate(${rot}deg) scaleX(${dir > 0 ? -1 : 1})` });
  }
  alive++;
  const a = anim(f, frames, { duration: dist / speed * 1000, delay, easing: 'linear', fill: 'both' });
  a.onfinish = () => { f.remove(); alive--; };
};
const spawnOne = (delay = 0) => {
  const kind = FISH[Math.floor(Math.random() * FISH.length)];
  const big = kind === '🦈' || kind === '🐢';
  const slow = kind === '🐙' || kind === '🐢' || kind === '🐡';
  const size = big ? 70 + Math.random() * 40 : 26 + Math.random() * 50;
  swim(kind, size, Math.random() < 0.5 ? 1 : -1, innerHeight * (0.06 + Math.random() * 0.74), (slow ? 30 : 50) + Math.random() * 80, delay);
};
const spawnSchool = () => {
  const dir = Math.random() < 0.5 ? 1 : -1;
  const y = innerHeight * (0.15 + Math.random() * 0.55), n = 7 + Math.floor(Math.random() * 6), speed = 90 + Math.random() * 50;
  const kind = Math.random() < 0.7 ? '🐟' : '🐠';
  for (let i = 0; i < n; i++) swim(kind, 26 + Math.random() * 14, dir, y + (Math.random() - 0.5) * 120, speed + (Math.random() - 0.5) * 10, Math.random() * 1500);
};
for (let i = 0; i < 14; i++) spawnOne(-Math.random() * 15000);  // already swimming when it starts
timers.push(setInterval(() => { if (alive < 16) spawnOne(0); }, 900));
timers.push(setInterval(() => { if (Math.random() < 0.45) spawnSchool(); }, 8000));

let bubbles = 0;
const bubble = () => {
  if (bubbles > 70 || stopped) return;
  const W = innerWidth, H = innerHeight;
  const b = document.createElement('div');
  const s = 4 + Math.random() * 12;
  Object.assign(b.style, {
    position: 'absolute', left: '0', top: '0', width: s + 'px', height: s + 'px', borderRadius: '50%',
    border: '1px solid rgba(255,255,255,0.75)',
    background: 'radial-gradient(circle at 30% 30%, rgba(255,255,255,0.95), rgba(255,255,255,0.18) 45%, rgba(170,215,255,0.12))',
  });
  box.appendChild(b);
  // most bubbles anywhere, some from the weed
  const x0 = Math.random() < 0.6 ? W * (0.03 + Math.random() * 0.94) : W * [0.03, 0.28, 0.64, 0.86][Math.floor(Math.random() * 4)] + 30;
  const frames = [];
  for (let k = 0; k <= 16; k++) {
    const p = k / 16;
    frames.push({ transform: `translate(${x0 + Math.sin(p * 12 + x0) * 10}px, ${H - 30 - (H + 20) * p}px)`, opacity: p > 0.9 ? 0 : 1 });
  }
  bubbles++;
  const a = anim(b, frames, { duration: 5000 + Math.random() * 6000, easing: 'ease-in' });
  a.onfinish = () => { b.remove(); bubbles--; };
};
timers.push(setInterval(bubble, 220));

// ---- WebGL water over the whole page: tint, caustics, light rays (half resolution, scaled up by CSS)
const cv = document.createElement('canvas');
Object.assign(cv.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: '2147483646' });
root.appendChild(cv);
const gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
if (gl) {
  const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  // caustic(): the well-known "tileable water caustic" iteration
  const FS = `precision mediump float;
uniform vec2 r; uniform float t; uniform float s;
float caustic(vec2 uv, float time){
  vec2 p = mod(uv*6.28318, 6.28318) - 250.0;
  vec2 i = p; float c = 1.0; float inten = 0.005;
  for (int n = 0; n < 5; n++) {
    float tt = time * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
  }
  c /= 5.0;
  c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.0);
}
void main(){
  vec2 n = gl_FragCoord.xy / r;
  float depth = 1.0 - n.y;
  float cst = caustic(gl_FragCoord.xy / (430.0 * s), t * 0.5 + 23.0);
  float rays = pow(max(0.0, sin(n.x * 11.0 + depth * 2.5 + t * 0.25) * sin(n.x * 6.5 - t * 0.17 + 1.3)), 3.0) * (1.0 - depth) * 0.6;
  vec3 tint = mix(vec3(0.12, 0.58, 0.78), vec3(0.0, 0.16, 0.38), depth);
  vec3 col = tint + vec3(0.65, 0.92, 1.0) * cst * 0.6 + vec3(0.75, 0.93, 1.0) * rays;
  float a = clamp(0.16 + 0.30 * depth + cst * 0.22 + rays * 0.35, 0.0, 0.85);
  gl_FragColor = vec4(col * a, a);
}`;
  const compile = (type, src) => {
    const x = gl.createShader(type);
    gl.shaderSource(x, src); gl.compileShader(x);
    if (gl.getShaderParameter(x, gl.COMPILE_STATUS)) return x;
    console.warn('aquarium shader:', gl.getShaderInfoLog(x));
    return null;
  };
  const v = compile(gl.VERTEX_SHADER, VS), f = compile(gl.FRAGMENT_SHADER, FS);
  const pr = v && f ? gl.createProgram() : null;
  if (pr) { gl.attachShader(pr, v); gl.attachShader(pr, f); gl.linkProgram(pr); }
  if (pr && gl.getProgramParameter(pr, gl.LINK_STATUS)) {
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);  // one big triangle
    const loc = gl.getAttribLocation(pr, 'p');
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uR = gl.getUniformLocation(pr, 'r'), uT = gl.getUniformLocation(pr, 't'), uS = gl.getUniformLocation(pr, 's');
    const SCALE = 0.5;
    onResize = () => {
      cv.width = Math.max(1, Math.round(innerWidth * SCALE));
      cv.height = Math.max(1, Math.round(innerHeight * SCALE));
      gl.viewport(0, 0, cv.width, cv.height);
    };
    onResize();
    addEventListener('resize', onResize);
    const t0 = performance.now();
    let lastRipple = 0;
    const frame = (now) => {
      const t = (now - t0) / 1000;
      gl.uniform2f(uR, cv.width, cv.height); gl.uniform1f(uT, t); gl.uniform1f(uS, SCALE);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (now - lastRipple > 50) {  // the page's ripple changes 20 times a second
        lastRipple = now;
        turb.setAttribute('baseFrequency', `${(0.008 + 0.0015 * Math.sin(t / 1.7)).toFixed(5)} ${(0.016 + 0.003 * Math.cos(t / 2.3)).toFixed(5)}`);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }
}

return () => {
  stopped = true;
  cancelAnimationFrame(raf);
  timers.forEach(clearInterval);
  anims.forEach((a) => a.cancel());
  if (onResize) removeEventListener('resize', onResize);
  box.remove(); cv.remove(); svg.remove();
  if (document.body && document.body.style.filter === FILTER) document.body.style.filter = '';
};
