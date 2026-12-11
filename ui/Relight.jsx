// Relight: a theme that IS a picture (ui/themes/new-theme.css: the MODEL 8800 monitor) is drawn live in WebGL2 behind the console's content,
// lit by a lamp fixed at the middle of the window's top edge: shadows marched over the depth map, the normal map, AO, roughness and a metal
// highlight. The console moves / resizes -> the light on it changes. The theme switches it on with custom properties on .ec:
//   --fx-relight: 1                      on (anything else / missing: off, everything is torn down)
//   --fx-id: <name>                      changes when the pictures or the numbers change: the effect is rebuilt
//   --fx-aspect: <w/h>                   the window keeps this aspect while it is resized (browser/mount.js)
//   --fx-cfg: '{...json...}'             {theme, assets: {albedo|depth|metal|normal|aor: [file, upload name]}, hs, lampz, lamptop}
// The pictures come through store.asset (cached in IndexedDB). While they load, or without WebGL2, the theme's own CSS background shows.
// (The earlier 3D-mesh version of this file: data/tmp/Relight.mesh.bak.jsx.)
import { useEffect, useRef } from 'react';

const VERT = '#version 300 es\nin vec2 a; out vec2 uv; void main(){ uv = vec2(a.x * .5 + .5, .5 - a.y * .5); gl_Position = vec4(a, 0., 1.); }';
const FRAG = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D u_alb, u_dep, u_met, u_nrm, u_aor; uniform vec2 u_size; uniform vec3 u_lamp; uniform float u_hs;
float H(vec2 q) { return texture(u_dep, q).r * u_hs; }
void main() {
  vec4 al = texture(u_alb, uv);
  if (al.a < .003) { o = vec4(0.); return; }
  vec2 p = uv * u_size;
  vec3 P = vec3(p, H(uv));
  vec3 Lv = u_lamp - P; vec3 L = normalize(Lv);
  // the shadow: march toward the lamp over the depth map
  float dxy = length(Lv.xy), lit = 1.;
  if (dxy > 1.) {
    float D = min(dxy, u_size.x * .5);
    for (int i = 1; i <= 64; i++) {
      float s = D * float(i) / 64.;
      vec3 Q = P + Lv * (s / dxy);
      vec2 qu = Q.xy / u_size;
      if (qu.x < 0. || qu.y < 0. || qu.x > 1. || qu.y > 1.) break;
      float over = H(qu) - Q.z;
      lit = min(lit, 1. - smoothstep(0., 2.5 + s * .04, over));   // softer the farther the blocker
    }
  }
  vec2 e = 1.5 / u_size;
  float gx = (H(uv + vec2(e.x, 0.)) - H(uv - vec2(e.x, 0.))) / 3., gy = (H(uv + vec2(0., e.y)) - H(uv - vec2(0., e.y))) / 3.;
  vec3 nm = texture(u_nrm, uv).rgb * 2. - 1.;
  vec3 N = normalize(mix(vec3(-gx, -gy, 1.), vec3(nm.x, -nm.y, max(nm.z, .05)), .8));   // the normal map (OpenGL, +y up), a little of the depth's slope
  float lam = clamp(dot(N, L) / max(L.z, .25), 0., 1.);
  vec2 aor = texture(u_aor, uv).rg;
  float ao = aor.r, rough = aor.g;
  float k = (.45 + .55 * lit * lam) * mix(1., ao, .85);
  float m = texture(u_met, uv).r;
  vec3 Hh = normalize(L + vec3(0., 0., 1.));
  float shin = exp2(mix(10., 2.5, rough));
  float sp = pow(max(dot(N, Hh), 0.), shin) * (shin + 8.) / 40.;
  float refl = mix(.05, 1., m);
  vec3 tint = mix(vec3(1., .95, .85), al.rgb * 1.6 + .25, .35 * m);
  vec3 col = al.rgb * k + lit * sp * refl * tint * mix(.5, 1., ao);
  o = vec4(min(col, 1.) * al.a, al.a);
}`;
const KEYS = ['albedo', 'depth', 'metal', 'normal', 'aor'];   // texture units 0..4
const bitmap = (blob) => createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });

function createController(root, canvas, store) {
  const doc = root.ownerDocument, win = doc.defaultView || window;
  let gl = null, res = null;   // res: { id, cfg, prog, u, tex[] } | { id, loading } | { id, failed }
  let token = 0, raf = 0, tick = 0, dead = false, lastKey = '', lost = false, active = false;

  const setOn = (on) => {
    if (on === active) return;
    active = on;
    if (on) {
      canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;z-index:0;pointer-events:none;display:block';
      root.setAttribute('data-fx', '1');
    } else {
      canvas.style.cssText = 'display:none';
      root.removeAttribute('data-fx');
    }
  };
  const freeRes = () => {
    if (res && res.prog && gl && !lost) { res.tex.forEach((t) => gl.deleteTexture(t)); gl.deleteProgram(res.prog); }
    res = null;
  };
  const onLost = (e) => { e.preventDefault(); lost = true; };
  const onRestored = () => { lost = false; res = null; lastKey = ''; };   // rebuilt by check()
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  async function build(id, cs) {
    const my = ++token;
    let cfg = {};
    try { cfg = JSON.parse(cs.getPropertyValue('--fx-cfg').trim().replace(/^(['"])([\s\S]*)\1$/, '$2')) || {}; } catch (_) { /* defaults */ }
    try {
      if (!store || !store.asset || !cfg.assets) throw new Error('no asset loader');
      const blobs = await Promise.all(KEYS.map((k) => store.asset(cfg.theme, cfg.assets[k][0], cfg.assets[k][1])));
      const bms = await Promise.all(blobs.map(bitmap));
      if (my !== token || dead) { bms.forEach((b) => b.close()); return; }
      if (!gl) gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false });
      if (!gl) throw new Error('no WebGL2');
      freeRes();
      const sh = (t, src) => { const o = gl.createShader(t); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const al = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(al); gl.vertexAttribPointer(al, 2, gl.FLOAT, false, 0, 0);
      const tex = bms.map((bm, unit) => {
        const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bm); gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        bm.close();
        return t;
      });
      const U = (n) => gl.getUniformLocation(prog, n);
      ['u_alb', 'u_dep', 'u_met', 'u_nrm', 'u_aor'].forEach((n, i) => gl.uniform1i(U(n), i));
      res = { id, cfg, prog, tex, u: { size: U('u_size'), lamp: U('u_lamp'), hs: U('u_hs') } };
      setOn(true); lastKey = '';
    } catch (e) {
      if (my !== token) return;
      res = { id, failed: true };   // keep the CSS look; no retry until the theme changes
      setOn(false);
      try { console.warn('Relight:', e); } catch (_) { /* ignore */ }
    }
  }

  function draw() {
    const r = root.getBoundingClientRect();
    const dpr = Math.min(win.devicePixelRatio || 1, 2);
    const bw = Math.max(1, Math.round(r.width * dpr)), bh = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
    const c = res.cfg;
    gl.viewport(0, 0, bw, bh);
    gl.uniform2f(res.u.size, r.width, r.height);
    // the lamp: the middle of the window's top edge, lampz css px in front of the page
    gl.uniform3f(res.u.lamp, win.innerWidth / 2 - r.left, (c.lamptop != null ? c.lamptop : 10) - r.top, c.lampz || 260);
    gl.uniform1f(res.u.hs, r.width * (c.hs || 0.05));
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function check() {
    const cs = win.getComputedStyle(root);
    const on = cs.getPropertyValue('--fx-relight').trim() === '1';
    const id = cs.getPropertyValue('--fx-id').trim();
    if (!on) { if (res || active) { token++; freeRes(); setOn(false); lastKey = ''; } return; }
    if ((!res && !lost) || (res && res.id !== id)) { res = { id, loading: true }; build(id, cs); }
  }

  function loop() {
    if (dead) return;
    raf = win.requestAnimationFrame(loop);
    if (tick++ % 15 === 0) check();   // the theme can change at any time (the stylesheet is swapped live)
    if (res && res.prog && !lost && active) {   // draw ONLY when the console moved / resized or the viewport changed
      const r = root.getBoundingClientRect();
      const key = r.left + ',' + r.top + ',' + r.width + ',' + r.height + ',' + win.innerWidth + ',' + win.devicePixelRatio;
      if (key !== lastKey) { lastKey = key; draw(); }
    }
  }
  check();
  raf = win.requestAnimationFrame(loop);

  return {
    destroy() {
      dead = true; token++; win.cancelAnimationFrame(raf);
      canvas.removeEventListener('webglcontextlost', onLost); canvas.removeEventListener('webglcontextrestored', onRestored);
      freeRes(); setOn(false);
      if (gl) { const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
      gl = null;
    },
  };
}

export default function Relight({ rootRef, store }) {
  const cvs = useRef(null);
  useEffect(() => {
    const root = rootRef.current, canvas = cvs.current;
    if (!root || !canvas) return undefined;
    const c = createController(root, canvas, store);
    return () => c.destroy();
  }, [rootRef, store]);
  return <canvas ref={cvs} className="ec-relight" aria-hidden="true" style={{ display: 'none' }} />;
}
