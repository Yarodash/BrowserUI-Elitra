// @name YouTube: магия (павильон-кинотеатр 3D)
// @match youtube.com
// @auto
/* @css
#magic-btn{position:fixed;left:220px;top:12px;height:32px;box-sizing:border-box;z-index:2147482200;cursor:pointer;border:0;border-radius:8px;padding:0 12px;margin:0;background:var(--yt-spec-badge-chip-background,rgba(255,255,255,.1));color:var(--yt-spec-text-primary,#f1f1f1);font:500 14px/32px Roboto,Arial,sans-serif;white-space:nowrap;letter-spacing:0;text-shadow:none;box-shadow:none}
#magic-btn:hover{background:var(--yt-spec-button-chip-background-hover,rgba(255,255,255,.2))}
#magic-btn.on{background:var(--yt-spec-text-primary,#f1f1f1);color:var(--yt-spec-base-background,#0f0f0f)}
#magic-house{position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:2147482100;background:#05060c;overflow:hidden;cursor:crosshair}
#magic-house canvas{position:absolute;left:0;top:0;width:100%;height:100%;display:block;outline:none}
#magic-house .mh-video{position:absolute;left:0;top:0;width:1280px;height:720px;border:0;margin:0;pointer-events:none}
#magic-house .mh-vig{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 58%,rgba(0,0,0,.5) 100%)}
#magic-house .mh-dot{transition:opacity .4s;position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px 0 0 -2px;border-radius:50%;background:rgba(255,240,215,.95);box-shadow:0 0 0 1px rgba(0,0,0,.75);pointer-events:none;z-index:5}
#magic-house.mh-vfull .mh-dot,#magic-house.mh-vfull .mh-vig,#magic-house.mh-vfull .mh-fps{display:none}
#magic-house .mh-fps{position:absolute;right:24px;top:10px;font:700 16px/1 Consolas,"Courier New",monospace;color:#30d158;text-shadow:0 0 3px #000,0 1px 2px #000;pointer-events:none;z-index:6}
html.elx-vfull #magic-house{visibility:hidden!important}
html.elx-vfull #magic-btn,html.elx-vfull #gate-btn{display:none!important}
#magic-house .mh-dot.hot{width:8px;height:8px;margin:-4px 0 0 -4px;background:transparent;border:2px solid rgba(255,200,80,.9);box-sizing:border-box}
#magic-house .mh-use{position:absolute;left:50%;top:calc(50% + 30px);transform:translateX(-50%);padding:5px 12px;border-radius:6px;background:rgba(18,12,4,.66);color:#ffd77a;font:600 14px/1.3 Roboto,Arial,sans-serif;pointer-events:none;white-space:nowrap;display:none}
#magic-house .mh-hud{position:absolute;left:22px;bottom:22px;padding:8px 14px;border-radius:8px;background:rgba(0,0,0,.38);color:#ffc84a;font:700 13px/1.4 Roboto,Arial,sans-serif;letter-spacing:.03em;pointer-events:none;max-width:44vw;white-space:pre-line;display:none}
#magic-house .mh-hint{position:absolute;left:50%;bottom:28px;transform:translateX(-50%);padding:9px 16px;border-radius:10px;background:rgba(10,8,16,.74);color:#f3e3c0;font:15px/1.35 Roboto,system-ui,sans-serif;pointer-events:none;transition:opacity .8s;text-align:center;max-width:80vw}
#magic-house .mh-lib{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(560px,90vw);box-sizing:border-box;padding:18px 20px;background:rgba(14,9,6,.97);border:1px solid #7a5a2a;border-radius:6px;color:#ffc060;font:14px/1.4 Consolas,"Courier New",monospace;cursor:default;box-shadow:0 10px 40px rgba(0,0,0,.6)}
#magic-house .mh-lib-h{font-weight:700;font-size:15px;letter-spacing:.08em;margin-bottom:12px;color:#ffb040}
#magic-house .mh-lib-tabs{display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap}
#magic-house .mh-lib button{cursor:pointer;border:1px solid #7a5a2a;background:#20160c;color:#ffc060;font:600 13px Consolas,"Courier New",monospace;padding:6px 12px;border-radius:4px}
#magic-house .mh-lib button:hover{background:#3a2810}
#magic-house .mh-lib button.on{background:#ffb040;color:#1a1008;border-color:#ffb040}
#magic-house .mh-lib input{display:block;width:100%;box-sizing:border-box;margin:0 0 10px;padding:7px 10px;background:#0a0704;border:1px solid #7a5a2a;border-radius:4px;color:#ffd890;font:14px Consolas,"Courier New",monospace;outline:none}
#magic-house .mh-lib-row{display:flex;gap:8px}
#magic-house .mh-lib-row .mh-lib-x{margin-left:auto}
#magic-house .mh-lib-st{margin-top:10px;color:#d8a860;min-height:1.4em}
#magic-house .mh-err{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);color:#ffb0b0;font:16px system-ui,sans-serif;text-align:center;max-width:70vw}
*/

if (window !== window.top) return;                    // внутри iframe кинозала (страница /watch) — не запускаемся
// ---------------------------------------------------------------- кнопка
const btn = panel.el('button', { id: 'magic-btn', type: 'button', text: 'магия', title: 'Павильон-кинотеатр (3D)' });
let session = null;
btn.addEventListener('click', () => { session ? closeHouse() : openHouse(); });
panel.mount(btn);
panel.cleanup(() => closeHouse());

function closeHouse() {
  if (!session) return;
  const s = session; session = null;
  try { s.dispose(); } catch (e) { console.warn('[magic-cinema]', e); }
  btn.textContent = 'магия'; btn.classList.remove('on'); btn.style.display = '';
}

function openHouse() {
  const root = panel.el('div', { id: 'magic-house' });
  const canvas = panel.el('canvas', { tabindex: '-1' });
  const vig = panel.el('div', { class: 'mh-vig' });
  const dot = panel.el('div', { class: 'mh-dot' });
  const use = panel.el('div', { class: 'mh-use' });
  const hud = panel.el('div', { class: 'mh-hud' });
  const fps = panel.el('div', { class: 'mh-fps' });   // счётчик FPS справа сверху (2026-12-12)
  const hint = panel.el('div', { class: 'mh-hint', text: 'Павильон видеофонда. Клик — мышь, WASD — ходить, Shift — бег, Пробел — прыжок, E (или клик) — взять / использовать, P — пауза фильма, M — звук (по умолчанию выкл). Возьмите диск у понравившегося видео, вставьте его в проектор в фойе и садитесь в зале. Esc — отпустить мышь, «выйти» — закрыть.' });
  root.append(canvas, vig, dot, use, hud, hint, fps);
  hint.style.display = 'none';   // подсказки внизу экрана убраны по просьбе пользователя (остаются рамка VotV, прицел, спидометр)
  document.body.appendChild(root);
  btn.textContent = 'магия'; btn.classList.add('on'); btn.style.display = 'none';   // кнопки «выйти» нет: из игры выходят через дверь «ВЫХОД» (2026-12-12)
  try { document.activeElement && document.activeElement.blur(); } catch (_) {}
  let world = null;
  try {
    world = createCinema(canvas, { root, dot, use, hud, hint, fps }, { onEsc: () => closeHouse() });
  } catch (e) {
    console.warn('[magic-cinema]', e);
    root.append(panel.el('div', { class: 'mh-err', text: 'Не вышло запустить 3D: ' + (e && e.message || e) }));
  }
  const hintT = setTimeout(() => { hint.style.opacity = '0'; }, 14000);
  session = { dispose() { clearTimeout(hintT); if (world) world.dispose(); root.remove(); } };
}

// ---------------------------------------------------------------- видео из ленты
function collectVideos(max) {
  const seen = new Set(), out = [];
  const BOX = 'ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, yt-lockup-view-model, ytd-grid-video-renderer, ytd-playlist-panel-video-renderer, ytd-playlist-video-renderer';
  for (const a of document.querySelectorAll('a[href*="/watch?v="]')) {
    let id = '';
    try { id = new URL(a.href, location.href).searchParams.get('v') || ''; } catch (_) { continue; }
    if (!/^[\w-]{11}$/.test(id) || seen.has(id)) continue;
    const box = a.closest(BOX);
    if (!box) continue;
    const tEl = box.querySelector('#video-title, .yt-lockup-metadata-view-model__title, h3');
    const title = ((tEl && (tEl.getAttribute('title') || tEl.textContent)) || a.getAttribute('title') || '').trim().replace(/\s+/g, ' ');
    if (!title) continue;
    const chEl = box.querySelector('ytd-channel-name #text, ytd-channel-name a, .yt-content-metadata-view-model__metadata-text');
    const ch = chEl ? chEl.textContent.trim().replace(/\s+/g, ' ') : '';
    seen.add(id); out.push({ id, title, ch });
    if (out.length >= max) break;
  }
  return out;
}

// The video open on this page (/watch?v=… or /shorts/…), or null. Asked 2026-12-11: «если я смотрю ролик, то при нажатии
// магия этот ролик оказывается первым же слева» — see pinCurrent().
function currentVideo() {
  let id = '';
  try {
    const u = new URL(location.href);
    id = u.pathname === '/watch' ? (u.searchParams.get('v') || '') : ((/^\/shorts\/([\w-]{11})/.exec(u.pathname) || [])[1] || '');
  } catch (_) { return null; }
  if (!/^[\w-]{11}$/.test(id)) return null;
  const tEl = document.querySelector('ytd-watch-metadata h1 yt-formatted-string, ytd-watch-metadata h1, h1.ytd-watch-metadata, ytd-reel-video-renderer[is-active] h2');
  const title = ((tEl && tEl.textContent) || document.title.replace(/\s*-\s*YouTube\s*$/, '')).trim().replace(/\s+/g, ' ');
  const chEl = document.querySelector('ytd-watch-metadata ytd-channel-name a, #owner ytd-channel-name a, ytd-video-owner-renderer ytd-channel-name a');
  return { id, title: title || id, ch: chEl ? chEl.textContent.trim().replace(/\s+/g, ' ') : '' };
}
// The watched video goes to slot 1: the first stand on the LEFT from the entrance (slots alternate x −4.5 / +4.5; the player
// starts at z 2.6 facing +z, so +x is the left hand side).
const LEFT_FIRST = 1;
function pinCurrent(list) {
  const cv = currentVideo();
  if (!cv) return list;
  const rest = list.filter((v) => v.id !== cv.id);
  rest.splice(Math.min(LEFT_FIRST, rest.length), 0, cv);
  return rest;
}

// ---------------------------------------------------------------- движок
function createCinema(canvas, ui, hooks) {
  // preserveDrawingBuffer: the last frame stays readable, so the Elitra drawing tool can take a picture of the game itself
  // (event «elitra-page-snapshot» below) when its usual tab screenshot is unavailable (tab not shared) — no white sheet (2026-12-12)
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  const onSnap = () => { try { document.documentElement.setAttribute('data-elitra-snap', canvas.toDataURL('image/jpeg', 0.92)); } catch (_) {} };
  if (!gl) throw new Error('нет WebGL2');
  const undo = [];
  const on = (t, type, fn, o) => { t.addEventListener(type, fn, o); undo.push(() => t.removeEventListener(type, fn, o)); };
  on(document, 'elitra-page-snapshot', onSnap);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hx = (s) => [parseInt(s.slice(1, 3), 16) / 255, parseInt(s.slice(3, 5), 16) / 255, parseInt(s.slice(5, 7), 16) / 255];
  const mulberry = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const rng = mulberry(20261211);

  // ------- матрицы (column-major)
  const m4 = {
    persp(fovy, asp, n, f) { const t = 1 / Math.tan(fovy / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; },
    look(e, c, u) {
      let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2]; let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
      let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx; l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
    },
    mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
    id() { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); },
    T(x, y, z) { const o = m4.id(); o[12] = x; o[13] = y; o[14] = z; return o; },
    S(x, y, z) { const o = m4.id(); o[0] = x; o[5] = y === undefined ? x : y; o[10] = z === undefined ? x : z; return o; },
    rx(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); },
    ry(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); },
    rz(a) { const c = Math.cos(a), s = Math.sin(a); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); },
    chain(...ms) { return ms.reduce((a, b) => m4.mul(a, b)); },
  };

  // ------- видео и слои текстур
  let vids = pinCurrent(collectVideos(26)).slice(0, 26);                     // текущая библиотека (меняется терминалом — SECTION: library)
  const NV = 26;                                      // постаментов (и слоёв под них) всегда 26
  const SIGN_LAYERS = 3, L_SIGN0 = NV, L_CONSOLE = NV + SIGN_LAYERS, L_IDLE = L_CONSOLE + 1, L_LIB = L_IDLE + 1, NLAYERS = L_LIB + 1;
  const TS = 512;

  // ------- геометрия
  const M = { MARB: 0, PLAS: 1, STAT: 2, FAB: 3, CARP: 4, EMIT: 5, METAL: 6, TEX: 7, WOOD: 8, SCREEN: 9, DISC: 10, CEIL: 11 };
  const stat = [], props = [];
  let cur = stat;
  const colliders = [], inter = [];
  const push = (p, n, uv, col, mat) => cur.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], col[0], col[1], col[2], mat);
  const AX = [[1, 2], [2, 0], [0, 1]];
  function B(x0, y0, z0, x1, y1, z1, mat, col, o = {}) {
    const a = [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)], b = [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)];
    for (let ax = 0; ax < 3; ax++) for (const s of [1, -1]) {
      const [t1, t2] = AX[ax], pl = s > 0 ? b[ax] : a[ax], n = [0, 0, 0]; n[ax] = s;
      const cs = [[a[t1], a[t2]], [b[t1], a[t2]], [b[t1], b[t2]], [a[t1], b[t2]]];
      if (s < 0) cs.reverse();
      const vs = cs.map(([c1, c2]) => { const p = [0, 0, 0]; p[ax] = pl; p[t1] = c1; p[t2] = c2; return { p, uv: [c1, c2] }; });
      for (const i of [0, 1, 2, 0, 2, 3]) push(vs[i].p, n, vs[i].uv, col, mat);
    }
    if (o.solid) colliders.push({ x0: a[0], z0: a[2], x1: b[0], z1: b[2], y1: o.top !== undefined ? o.top : b[1] });   // y1 — верх (опора, на неё можно встать)
  }
  // вертикальный четырёхугольник, смотрит в сторону (nx, nz); u слева→направо для смотрящего, v сверху→вниз
  function VQ(cx, cy, cz, nx, nz, w, h, u0, v0, u1, v1, mat, col) {
    const rx = nz, rz = -nx, hw = w / 2, hh = h / 2;
    const TL = [cx - rx * hw, cy + hh, cz - rz * hw], TR = [cx + rx * hw, cy + hh, cz + rz * hw];
    const BR = [cx + rx * hw, cy - hh, cz + rz * hw], BL = [cx - rx * hw, cy - hh, cz - rz * hw];
    const P = [TL, TR, BR, BL], U = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], n = [nx, 0, nz];
    for (const i of [0, 1, 2, 0, 2, 3]) push(P[i], n, U[i], col, mat);
  }
  const wall = (x0, z0, x1, z1, y0, y1, col = PLASTER) => B(x0, y0, z0, x1, y1, z1, M.PLAS, col, { solid: true });
  const addInter = (mn, mx, kind, ref, extra) => { const it = { mn, mx, kind, ref, ...extra }; inter.push(it); return it; };
  // == SECTION: geo-helpers == (полировка: процедурные детали для архитектуры и проектора; всё пишется в тот же статический буфер)
  // ось ax: 'y' — вертикальная, 'x'/'z' — горизонтальная; (u, v) — координаты в плоскости, перпендикулярной оси
  const axP = (c, ax, u, v, h) => ax === 'y' ? [c[0] + u, c[1] + h, c[2] + v] : ax === 'x' ? [c[0] + h, c[1] + u, c[2] + v] : [c[0] + u, c[1] + v, c[2] + h];
  const axN = (ax, u, v, h) => ax === 'y' ? [u, h, v] : ax === 'x' ? [h, u, v] : [u, v, h];
  // тело вращения: prof = [[r, h], ...] (радиус, положение вдоль оси); flute = { n, d } — каннелюры (n желобков глубиной d·r)
  function LATHE(c, ax, prof, seg, mat, col, flute) {
    const rf = (a) => flute ? 1 - flute.d * Math.pow(Math.abs(Math.sin(a * flute.n / 2)), 0.6) : 1;
    for (let i = 0; i + 1 < prof.length; i++) {
      const [r0, h0] = prof[i], [r1, h1] = prof[i + 1], dr = r1 - r0, dh = h1 - h0, l = Math.hypot(dr, dh) || 1;
      for (let j = 0; j < seg; j++) {
        const A = [j / seg * Math.PI * 2, (j + 1) / seg * Math.PI * 2];
        const v = [[r0, h0, A[0]], [r1, h1, A[0]], [r1, h1, A[1]], [r0, h0, A[1]]].map(([r, h, a]) => ({ p: axP(c, ax, r * rf(a) * Math.cos(a), r * rf(a) * Math.sin(a), h), n: axN(ax, dh / l * Math.cos(a), dh / l * Math.sin(a), -dr / l) }));
        for (const k of [0, 1, 2, 0, 2, 3]) push(v[k].p, v[k].n, [v[k].p[0] + v[k].p[2], v[k].p[1]], col, mat);
      }
    }
  }
  // кольцевой сегмент (арка, архивольт, обод окна): центр c, ось ax (нормаль лицевой плоскости), s — куда смотрит лицо (±1),
  // радиусы rIn..rOut, глубина выступа dep, углы a0..a1 (в плоскости u,v; 0 — по +u, π/2 — по +v)
  function RING(c, ax, s, rIn, rOut, dep, a0, a1, seg, mat, col) {
    for (let j = 0; j < seg; j++) {
      const t0 = a0 + (a1 - a0) * j / seg, t1 = a0 + (a1 - a0) * (j + 1) / seg;
      const P = (r, t, h) => axP(c, ax, r * Math.cos(t), r * Math.sin(t), h);
      const quad = (p, n) => { for (const k of [0, 1, 2, 0, 2, 3]) push(p[k], n, [p[k][0] + p[k][2], p[k][1]], col, mat); };
      quad([P(rIn, t0, s * dep), P(rOut, t0, s * dep), P(rOut, t1, s * dep), P(rIn, t1, s * dep)], axN(ax, 0, 0, s));          // лицо
      const tm = (t0 + t1) / 2;
      if (rIn > 0) quad([P(rIn, t0, 0), P(rIn, t0, s * dep), P(rIn, t1, s * dep), P(rIn, t1, 0)], axN(ax, -Math.cos(tm), -Math.sin(tm), 0));   // внутренняя (интрадос)
      quad([P(rOut, t0, 0), P(rOut, t0, s * dep), P(rOut, t1, s * dep), P(rOut, t1, 0)], axN(ax, Math.cos(tm), Math.sin(tm), 0));               // внешняя
    }
  }
  // карниз вдоль оси: профиль = ступени [[y0, y1, вынос], ...] от плоскости стены (ось 'x' — стена вдоль z на x=w, s — внутрь помещения)
  function CORNICE(w, s, z0, z1, prof, mat, col, dent) {
    for (const [y0, y1, o] of prof) B(w, y0, z0, w + s * o, y1, z1, mat, col);
    if (dent) for (let z = z0 + dent.step / 2; z < z1 - dent.w; z += dent.step) B(w, dent.y0, z, w + s * dent.o, dent.y1, z + dent.w, mat, col);   // сухарики
  }

  const PLASTER = hx('#6a3532'), PLASTER2 = hx('#553232'), MARBW = hx('#f2efe8'), MARBD = hx('#a9a49b'), STEEL = hx('#5d636b'), DARKM = hx('#24272c');
  const WALNUT = hx('#5b3a22'), VELVET = hx('#7d0f18'), SEATC = hx('#8c1520'), GOLD = hx('#c49a3c'), CEILC = hx('#4a3030');

  const lights = [];                 // {pos, col, k, rad, zone, hall}
  const Z = {
    ATR: [[-6.02, -0.5, -0.02], [6.02, 10.02, 47.02]],
    GW: [[-14.02, -0.5, 7.98], [-6.98, 6.02, 48.02]],
    GE: [[6.98, -0.5, 7.98], [14.02, 6.02, 48.02]],
    FOY: [[-14.02, -0.5, 47.98], [14.02, 6.02, 60.02]],
    HALL: [[-14.02, -9.5, 60.58], [14.02, 10.02, 84.04]],      // зал после перестройки 2026-12-12: пол до −7,1, торец z=83,86
  };
  const light = (pos, col, k, rad, zone, o = {}) => lights.push({ pos, col, k, rad, zone, ...o });

  // == SECTION: geo-atrium ==
  // ===== АТРИУМ x∈[-6,6] z∈[0,47], потолок 10
  B(-7, -0.3, -1, 7, 0, 48, M.MARB, [0.82, 0.6, 0.56]);
  B(-6, 10, 0, 6, 10.3, 47, M.CEIL, CEILC);
  wall(-7, -1, 7, 0, 0, 10);                                     // юг
  wall(-7, 47, -4, 48, 0, 10); wall(4, 47, 7, 48, 0, 10);         // север с порталом 8×6
  B(-4, 6, 47, 4, 10, 48, M.PLAS, PLASTER);
  // выход из павильона: двустворчатая дверь в южной стене за точкой старта (E — выйти из игры)
  B(-1.45, 0, 0, 1.45, 3.15, 0.08, M.METAL, DARKM);                                   // наличник
  for (const s of [-1, 1]) {
    const xa = s < 0 ? -1.3 : 0.015, xb = s < 0 ? -0.015 : 1.3;
    B(xa, 0.02, 0.08, xb, 2.95, 0.14, M.WOOD, WALNUT);                                 // створка
    B(xa + 0.12, 1.75, 0.14, xb - 0.12, 2.75, 0.16, M.WOOD, hx('#3a2414'));            // филёнка
    B(xa + 0.12, 0.25, 0.14, xb - 0.12, 1.45, 0.16, M.WOOD, hx('#3a2414'));
    B(s < 0 ? -0.95 : 0.1, 1.02, 0.14, s < 0 ? -0.1 : 0.95, 1.08, 0.2, M.METAL, STEEL); // штанга «антипаника»
  }
  addInter([-1.45, 0, 0], [1.45, 3.15, 0.6], 'exit');
  for (const s of [-1, 1]) {                                     // стены к галереям, проём z∈[22,26]
    const xa = s < 0 ? -7 : 6, xb = s < 0 ? -6 : 7;
    wall(xa, 0, xb, 22, 0, 10); wall(xa, 26, xb, 47, 0, 10);
    B(xa, 4, 22, xb, 10, 26, M.PLAS, PLASTER);
    // деревянные панели понизу
    const xp = s < 0 ? -6 : 6, xq = s < 0 ? -5.94 : 5.94;
    B(xp, 0, 0, xq, 1.1, 22, M.WOOD, WALNUT); B(xp, 0, 26, xq, 1.1, 47, M.WOOD, WALNUT);
    B(xp, 1.1, 0, s < 0 ? -5.9 : 5.9, 1.16, 21.747, M.METAL, STEEL); B(xp, 1.1, 26.253, s < 0 ? -5.9 : 5.9, 1.16, 47, M.METAL, STEEL); // z-fight A4
    // колонны
    for (const z of [3, 8.5, 13.5, 19, 29, 34.5, 39.5, 44.5]) {
      const x0 = s < 0 ? -5.95 : 5.25, x1 = s < 0 ? -5.25 : 5.95;
      // полировка: круглая колонна — плинт, аттическая база, ствол с энтазисом и каннелюрами, капитель с абакой, импост до потолка
      const cx = (x0 + x1) / 2, CS = hx('#857a6d'), CB = hx('#5e554b');
      colliders.push({ x0, z0: z - 0.35, x1, z1: z + 0.35 });
      B(cx - 0.43, 0, z - 0.43, cx + 0.43, 0.22, z + 0.43, M.STAT, CB);
      LATHE([cx, 0.22, z], 'y', [[0.4, 0], [0.4, 0.06], [0.36, 0.12], [0.37, 0.18], [0.33, 0.24], [0.33, 0.28]], 14, M.STAT, CB);
      LATHE([cx, 0.5, z], 'y', [[0.33, 0], [0.335, 2.6], [0.32, 5.4], [0.29, 8.1]], 16, M.STAT, CS, { n: 16, d: 0.07 });
      LATHE([cx, 8.6, z], 'y', [[0.29, 0], [0.32, 0.05], [0.32, 0.09], [0.29, 0.12], [0.29, 0.16], [0.4, 0.36], [0.44, 0.4]], 16, M.STAT, CB);
      B(cx - 0.46, 9.0, z - 0.46, cx + 0.46, 9.14, z + 0.46, M.STAT, CB);
      B(cx - 0.4, 9.14, z - 0.4, cx + 0.4, 10, z + 0.4, M.STAT, CS);
      LATHE([cx, 6.2, z], 'y', [[0.355, 0], [0.355, 0.12]], 16, M.METAL, hx('#4a3a2a'));          // латунный пояс
      // бра на колоннах через одну (тусклые тёплые, свет вниз-вверх по колонне), вместо холодных потолочных ламп
      if ([8.5, 19, 29, 39.5].includes(z)) {
        const xf = s < 0 ? x1 : x0, d = -s;                                                 // грань колонны, смотрящая в атриум
        B(xf, 3.05, z - 0.05, xf + d * 0.22, 3.12, z + 0.05, M.METAL, hx('#2a2420'));       // кронштейн
        B(xf + d * 0.12, 3.12, z - 0.17, xf + d * 0.36, 3.5, z + 0.17, M.EMIT, [0.3, 0.12, 0.045]);   // абажур
        B(xf + d * 0.1, 3.08, z - 0.19, xf + d * 0.38, 3.13, z + 0.19, M.METAL, hx('#4a3a2a'));
        B(xf + d * 0.1, 3.49, z - 0.19, xf + d * 0.38, 3.53, z + 0.19, M.METAL, hx('#4a3a2a'));
        light([xf + d * 0.5, 3.3, z], [1.0, 0.5, 0.26], 5.5, 7.5, Z.ATR);
      }
    }
  }
  B(-7, 0, -0.06, 7, 1.1, 0.002, M.WOOD, WALNUT); B(-4, 0, 47, -7, 1.1, 46.94, M.WOOD, WALNUT); B(4, 0, 47, 7, 1.1, 46.94, M.WOOD, WALNUT); // z-fight A3
  // полировка: архитектура атриума (только геометрия, свет прежний) — глухие арки с архивольтами между колоннами, филёнки панелей,
  // карниз с сухариками, кессонный потолок, фонари на цепях, северный портал с пилястрами и розой-окном
  { const CB = hx('#5e554b'), CS = hx('#857a6d'), WD = hx('#3b2618'), BRS = hx('#4a3a2a');
    const COLS = [3, 8.5, 13.5, 19, 29, 34.5, 39.5, 44.5];
    for (const s of [-1, 1]) {
      const xw = 6 * s, d = -s;                                                       // плоскость стены и направление в атриум
      for (let i = 0; i + 1 < COLS.length; i++) {
        const za = COLS[i], zb = COLS[i + 1]; if (za === 19) continue;               // между 19 и 29 — проём в галерею
        const zc = (za + zb) / 2, r = (zb - za) / 2 - 0.62, yc = 6.35;
        B(xw, 1.16, zc - r, xw + d * 0.012, yc, zc + r, M.PLAS, PLASTER2);           // ниша (тёмная штукатурка)
        RING([xw, yc, zc], 'x', d, 0, r, 0.012, -Math.PI / 2, Math.PI / 2, 14, M.PLAS, PLASTER2);
        RING([xw, yc, zc], 'x', d, r, r + 0.24, 0.08, -Math.PI / 2, Math.PI / 2, 14, M.STAT, CB);   // архивольт
        RING([xw, yc, zc], 'x', d, r + 0.24, r + 0.32, 0.05, -Math.PI / 2, Math.PI / 2, 14, M.STAT, CS);
        for (const e of [-1, 1]) {                                                   // пилястры-косяки и импосты
          B(xw, 1.16, zc + e * r, xw + d * 0.07, yc, zc + e * (r + 0.24), M.STAT, CS);
          B(xw, yc - 0.14, zc + e * (r - 0.04), xw + d * 0.11, yc, zc + e * (r + 0.28), M.STAT, CB);
        }
        B(xw, yc + r - 0.06, zc - 0.15, xw + d * 0.13, yc + r + 0.36, zc + 0.15, M.STAT, CS);   // замковый камень
        for (let zp = za + 0.6; zp + 1.0 < zb - 0.5; zp += 1.25)                      // филёнки деревянной панели
          B(xw + d * 0.06, 0.22, zp, xw + d * 0.085, 0.92, zp + 1.0, M.WOOD, hx('#4e301b'));
      }
      // карниз под потолком: полочка, фриз, сухарики, венчающая полка
      const cor = [[8.9, 9.05, 0.07], [9.05, 9.2, 0.1], [9.28, 9.4, 0.26], [9.4, 9.48, 0.32]];
      for (const [z0, z1] of [[0, 22], [26, 47]]) CORNICE(xw, d, z0, z1, cor, M.STAT, CS, { y0: 9.2, y1: 9.28, o: 0.18, step: 0.24, w: 0.12 });
      // наличник проёма в галерею
      B(xw, 0, 21.75, xw + d * 0.1, 4.2, 22, M.STAT, CS); B(xw, 0, 26, xw + d * 0.1, 4.2, 26.25, M.STAT, CS); B(xw, 4, 21.75, xw + d * 0.1, 4.2, 26.25, M.STAT, CS);
      B(xw, 4.2, 21.6, xw + d * 0.13, 4.28, 26.4, M.STAT, CB);                       // ниже вывески «ГАЛЕРЕЯ» (её низ 4.3)
    }
    // кессонный потолок: продольные и промежуточные поперечные балки (дерево), рамки кессонов
    for (const x of [-2, 2]) B(x - 0.18, 9.55, 0, x + 0.18, 10, 47, M.WOOD, WD);
    for (let z = 8; z < 47; z += 8) B(-6, 9.6, z - 0.15, 6, 10, z + 0.15, M.WOOD, WD);
    for (const [xa, xb] of [[-6, -2], [2, 6]]) for (let z = 0; z < 47; z += 4) {
      const za = z + 0.3, zb = Math.min(z + 4, 47) - 0.3, xa_ = xa + 0.35, xb_ = xb - 0.35;
      B(xa_, 9.86, za, xb_, 10, za + 0.1, M.WOOD, WD); B(xa_, 9.86, zb - 0.1, xb_, 10, zb, M.WOOD, WD);
      B(xa_, 9.86, za, xa_ + 0.1, 10, zb, M.WOOD, WD); B(xb_ - 0.1, 9.86, za, xb_, 10, zb, M.WOOD, WD);
      LATHE([(xa + xb) / 2, 9.9, (za + zb) / 2], 'y', [[0.22, 0.1], [0.16, 0.02], [0.06, 0], [0, 0]], 8, M.WOOD, hx('#5b3a22'));   // розетка
    }
    // карнизы торцевых стен (юг/север)
    for (const [z, d] of [[0, 1], [47, -1]]) {
      B(-6, 8.9, z, 6, 9.05, z + d * 0.07, M.STAT, CS); B(-6, 9.28, z, 6, 9.4, z + d * 0.26, M.STAT, CS); B(-6, 9.4, z, 6, 9.48, z + d * 0.32, M.STAT, CS);
      for (let x = -5.88; x < 5.9; x += 0.24) B(x, 9.2, z, x + 0.12, 9.28, z + d * 0.18, M.STAT, CS);
    }
    // фонари на цепях над осью атриума (под прежними верхними источниками z 9/25/41 — источники света не трогаем)
    for (const z of [9, 25, 41]) {
      LATHE([0, 10, z], 'y', [[0.16, 0], [0.12, -0.06], [0.03, -0.1]], 8, M.METAL, BRS);
      for (let k = 0, y = 9.9; y > 8.5; k++, y -= 0.085)
        B(k & 1 ? -0.012 : -0.035, y - 0.08, k & 1 ? -0.035 + z : -0.012 + z, k & 1 ? 0.012 : 0.035, y, k & 1 ? 0.035 + z : 0.012 + z, M.METAL, BRS);
      LATHE([0, 0, z], 'y', [[0, 7.52], [0.05, 7.58], [0.17, 7.72], [0.2, 7.76]], 6, M.METAL, BRS);        // поддон с шишкой
      LATHE([0, 0, z], 'y', [[0.17, 7.76], [0.2, 8.16]], 6, M.EMIT, [0.3, 0.12, 0.045]);                   // стекло (тусклое, как у бра)
      LATHE([0, 0, z], 'y', [[0.23, 8.14], [0.25, 8.18], [0.1, 8.42], [0.04, 8.48], [0.04, 8.56]], 6, M.METAL, BRS);   // крыша и кольцо
      for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2, x = Math.cos(a) * 0.195, zz = z + Math.sin(a) * 0.195; B(x - 0.012, 7.74, zz - 0.012, x + 0.012, 8.18, zz + 0.012, M.METAL, BRS); }
    }
    // северный портал: пилястры, антаблемент, роза-окно (тусклое приглушённо-красное стекло, геометрия — не источник света)
    for (const e of [-1, 1]) {
      B(e * 4, 0, 46.86, e * 4.55, 0.3, 47, M.STAT, CB); B(e * 4.05, 0.3, 46.9, e * 4.5, 5.75, 47, M.STAT, CS); B(e * 4, 5.75, 46.86, e * 4.55, 6.0, 47, M.STAT, CB);
    }
    B(-4.6, 6.0, 46.88, 4.6, 6.12, 47, M.STAT, CS);
    for (let x = -4.5; x < 4.5; x += 0.22) B(x, 6.12, 46.86, x + 0.11, 6.2, 46.95, M.STAT, CS);
    const RC = [0, 8.15, 47];                                                           // между вывеской (верх 7.4) и карнизом (8.9)
    RING(RC, 'z', -1, 0, 0.53, 0.01, 0, Math.PI * 2, 24, M.EMIT, [0.17, 0.045, 0.025]);
    RING(RC, 'z', -1, 0.533, 0.65, 0.08, 0, Math.PI * 2, 24, M.STAT, CB); // z-fight A5
    RING(RC, 'z', -1, 0.65, 0.7, 0.05, 0, Math.PI * 2, 24, M.STAT, CS);
    RING(RC, 'z', -1, 0.18, 0.23, 0.05, 0, Math.PI * 2, 16, M.STAT, CB);
    RING(RC, 'z', -1, 0, 0.06, 0.06, 0, Math.PI * 2, 8, M.STAT, CB);
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; RING(RC, 'z', -1, 0.23, 0.53, 0.045, a - 0.05, a + 0.05, 1, M.STAT, CB); }
    for (let k = 0; k < 6; k++) { const a = (k + 0.5) / 6 * Math.PI * 2; RING(RC, 'z', -1, 0.06, 0.18, 0.045, a - 0.1, a + 0.1, 1, M.STAT, CB); }
  }
  // парадные двери на юге (декор)
  B(-1.8, 0, -0.08, 1.8, 3.6, 0.005, M.WOOD, hx('#3e2716')); B(-1.95, 0, -0.12, -1.8, 3.75, 0.005, M.METAL, STEEL); B(1.8, 0, -0.12, 1.95, 3.75, 0.005, M.METAL, STEEL); B(-1.95, 3.6, -0.12, 1.95, 3.75, 0.005, M.METAL, STEEL); // z-fight A1 A2
  B(-0.04, 0, -0.1, 0.04, 3.6, -0.02, M.METAL, DARKM);
  // балки и световые полосы под потолком
  for (let z = 4; z < 47; z += 8) B(-6, 9.4, z - 0.25, 6, 10, z + 0.25, M.WOOD, hx('#3b2618'));   // главные балки кессонного потолка (дерево)
  for (let z = 1; z < 46; z += 8) { B(-0.35, 9.9, z + 0.6, 0.35, 9.98, z + 6.4, M.EMIT, [0.13, 0.045, 0.03]); B(-0.42, 9.86, z + 0.53, 0.42, 9.9, z + 6.47, M.METAL, DARKM); }   // плафоны почти погашены
  for (const z of [9, 25, 41]) light([0, 9.0, z], [1.0, 0.4, 0.28], 4, 12, Z.ATR);       // слабая заливка сверху — глубокие тени
  light([0, 5.5, 24], [1.0, 0.55, 0.36], 6, 7, Z.ATR);                                     // подсветка монумента-диска

  // == SECTION: geo-galleries ==
  // ===== ГАЛЕРЕИ x∈[7,14] (и зеркально) z∈[8,48], потолок 5
  for (const s of [-1, 1]) {
    const xi = 7 * s, xo = 14 * s, zone = s < 0 ? Z.GW : Z.GE;
    B(xi, -0.3, 7, xo, 0, 48, M.MARB, [0.75, 0.55, 0.52]);
    B(xi, 5, 8, xo, 5.3, 47.8, M.CEIL, CEILC);   // z-fight A6: потолок галереи кончается у перемычки (нижние грани y=5 не совпадают)
    B(xi, 5, 47.8, xo, 6, 48.004, M.PLAS, PLASTER2); // z-fight A6
    wall(xo, 7, xo + s, 60, 0, 10, PLASTER2);                     // внешняя (идёт и в фойе) // z-fight A7
    wall(xi - s * 0, 7, xo + s, 8, 0, 6, PLASTER2);               // южный торец
    const wp = xo - s * 0.06;
    B(xo, 0, 8, wp, 1.2, 47.8, M.WOOD, WALNUT);
    B(xo, 1.2, 8, xo - s * 0.1, 1.26, 47.8, M.METAL, STEEL);
    B(xi, 0, 8, xi + s * 0.06, 1.2, 22, M.WOOD, WALNUT); B(xi, 0, 26, xi + s * 0.06, 1.2, 47, M.WOOD, WALNUT);
    // трубы под потолком (как в Black Mesa)
    B(xo - s * 0.25, 4.55, 8, xo - s * 0.45, 4.75, 48, M.METAL, hx('#6b6f55'));
    B(xo - s * 0.6, 4.62, 8, xo - s * 0.72, 4.74, 48, M.METAL, hx('#8a5a3a'));
    for (let z = 10; z < 48; z += 6) B(xo - s * 0.18, 4.5, z, xo - s * 0.75, 4.82, z + 0.12, M.METAL, DARKM);
    // светильники
    for (const z of [13, 23, 33, 43]) {
      B(s * 10.2, 4.94, z - 0.9, s * 10.8, 5, z + 0.9, M.EMIT, [0.45, 0.14, 0.09]);
      B(s * 10.1, 4.9, z - 1.0, s * 10.9, 4.94, z + 1.0, M.METAL, DARKM);
      light([s * 10.5, 4.6, z], [1.0, 0.4, 0.28], 6, 8, zone);
    }
    // скамьи
    for (const z of [19.5, 34.5]) B(s * 9.25, 0, z - 1.1, s * 9.75, 0.45, z + 1.1, M.STAT, hx('#6f6458'), { solid: true });
    // полировка: пилястры между стелами (внешняя и внутренняя стены) и карниз с сухариками под трубами
    { const PC = hx('#857a6d'), PB = hx('#5e554b');
      for (const [w, d] of [[xo, -s], [xi, s]]) {
        for (const z of [9.5, 14.5, 19.5, 24.5, 29.5, 34.5, 39.5, 44.5]) {
          if (w === xi && z > 21.5 && z < 26.5) continue;                              // проём в атриум
          if (w === xo && z > 44) continue;                                            // там табличка «КИНОЗАЛ 1 · ФОЙЕ»
          B(w, 0, z - 0.3, w + d * 0.1, 0.3, z + 0.3, M.STAT, PB);
          B(w, 0.3, z - 0.24, w + d * 0.07, 3.95, z + 0.24, M.STAT, PC);
          for (const zz of [-0.12, 0, 0.12]) B(w + d * 0.07, 0.4, z + zz - 0.02, w + d * 0.08, 3.85, z + zz + 0.02, M.STAT, PB);   // каннелюры
          B(w, 3.95, z - 0.3, w + d * 0.11, 4.15, z + 0.3, M.STAT, PB);
        }
        const segs = w === xi ? [[8, 21.75], [26.25, 47.8]] : [[8, 47.8]];
        for (const [z0, z1] of segs) CORNICE(w, d, z0, z1, [[4.15, 4.24, 0.06], [4.3, 4.4, 0.17], [4.4, 4.46, 0.21]], M.STAT, PC, { y0: 4.24, y1: 4.3, o: 0.12, step: 0.2, w: 0.1 });
      }
    }
  }

  // == SECTION: geo-foyer ==
  // ===== ФОЙЕ x∈[-14,14] z∈[48,60], потолок 6
  B(-14, -0.3, 48, 14, 0, 60, M.MARB, [0.78, 0.56, 0.52]);
  B(-4.5, 0, 49, 4.5, 0.012, 59.6, M.CARP, [1, 1, 1]);
  B(-14, 6, 48, 14, 6.3, 60, M.CEIL, CEILC);
  wall(-15, 60, -2, 60.6, 0, 10, PLASTER); wall(2, 60, 15, 60.6, 0, 10, PLASTER);
  B(-2, 3.2, 60, 2, 10, 60.6, M.PLAS, PLASTER);
  B(-2.3, -0.3, 59.9, 2.3, 0, 60.6, M.MARB, [0.7, 0.7, 0.7]); // z-fight B4
  B(-14, 0, 59.94, -2.3, 1.2, 60, M.WOOD, WALNUT); B(2.3, 0, 59.94, 14, 1.2, 60, M.WOOD, WALNUT);
  // рама дверей
  B(-2.3, 0, 59.85, -2, 3.5, 60.75, M.METAL, DARKM); B(2, 0, 59.85, 2.3, 3.5, 60.75, M.METAL, DARKM); B(-2.3, 3.2, 59.85, 2.3, 3.5, 60.75, M.METAL, DARKM);
  for (const [x, z] of [[0, 51], [-8, 54], [8, 54], [0, 57.5]]) {
    B(x - 0.6, 5.94, z - 0.6, x + 0.6, 6, z + 0.6, M.EMIT, [0.5, 0.16, 0.1]);
    light([x, 5.4, z], [1.0, 0.4, 0.26], 9, 10, Z.FOY);
  }
  light([0, 2.6, 51.3], [1.0, 0.62, 0.36], 1.5, 4.2, Z.FOY);                      // тёплая подсветка проекторной стойки (редизайн 2026-12-12)
  // проектор-дисковод
  // полировка: узнаваемый 35-мм кинопроектор (только меш; логика/зона клика/слот диска — прежние).
  // Тумба-пьедестал → плита с турнтейблом-слотом (диск рисуется в T(0,1.032,54)) → механизм с объективом на +z (в зал),
  // ламповый домик с рёбрами охлаждения и вытяжной трубой, две бобины со спицами на кронштейнах, боковой пульт.
  { const BODY = hx('#4a4f57'), LAMP = hx('#5c5249'), BRS = hx('#8a6a3c'), FILM = hx('#17120f'), RX = -0.16;
    B(-0.92, 0, 53.4, 0.92, 0.08, 55.25, M.METAL, DARKM, { solid: true, top: 1.0 });       // цоколь (опора — верх плиты 1.0)
    colliders.push({ x0: RX - 0.1, z0: 54.15, x1: RX + 0.1, z1: 55.45, y1: 2.38 }, { x0: 0.1, z0: 54.52, x1: 0.36, z1: 54.78, y1: 2.02 });   // бобины, труба
    // редизайн (2026-12-12): тумба — лакированное красное дерево с латунью; лицо, экран-консоль, шильдик и лампы — ниже (после блока)
    const MAH = hx('#5c2a1c'), MAH2 = hx('#6e3524'), MAH3 = hx('#4a2016'), BR2 = hx('#b8913f'), BRD = hx('#7c5f2c');
    B(-0.935, 0.035, 53.385, 0.935, 0.05, 55.265, M.METAL, BR2);                              // латунный пояс цоколя
    B(-0.85, 0.08, 53.45, 0.85, 0.93, 55.2, M.WOOD, MAH);                                    // тумба
    B(-0.87, 0.08, 53.435, 0.87, 0.16, 55.215, M.WOOD, MAH2);                                // плинтус
    for (const s of [-1, 1]) {                                                               // боковые филёнки: рамка-обвязка + утопленное поле, латунная линия
      for (const [za, zb] of [[53.6, 54.3], [54.4, 55.05]]) {
        B(s * 0.85, 0.2, za, s * 0.862, 0.84, zb, M.WOOD, MAH2);
        B(s * 0.85, 0.235, za + 0.035, s * 0.868, 0.805, zb - 0.035, M.WOOD, MAH3);
        B(s * 0.85, 0.22, za + 0.012, s * 0.871, 0.82, za + 0.02, M.METAL, BRD);              // латунная вставка-линия
      }
    }
    B(-0.9, 0.93, 53.395, 0.9, 0.95, 55.25, M.WOOD, MAH2);                                   // карниз тумбы
    B(-0.905, 0.93, 53.39, 0.905, 0.937, 55.255, M.METAL, BR2);                              // латунный поясок под плитой
    B(-0.95, 0.95, 53.35, 0.95, 1.0, 55.3, M.METAL, STEEL);                                 // плита
    B(-0.96, 0.955, 53.34, 0.96, 0.995, 53.36, M.METAL, BR2);                                // латунная кромка плиты спереди
    for (const [x0, z0, x1, z1] of [[-0.95, 53.35, 0.95, 53.37], [-0.95, 55.28, 0.95, 55.3], [-0.95, 53.35, -0.93, 55.3], [0.93, 53.35, 0.95, 55.3]])
      B(x0, 0.99, z0, x1, 1.006, z1, M.METAL, BR2);                                          // приподнятый латунный бортик плиты
    LATHE([0, 1.0, 54], 'y', [[0.29, 0], [0.29, 0.012], [0.262, 0.012]], 28, M.METAL, BR2);  // латунное кольцо слота диска
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; LATHE([Math.cos(a) * 0.335, 1.0, 54 + Math.sin(a) * 0.335], 'y', [[0.012, 0], [0.012, 0.008], [0.006, 0.012], [0, 0.013]], 6, M.METAL, BR2); }   // заклёпки
    LATHE([0, 1.0, 54], 'y', [[0.24, 0], [0.24, 0.025], [0.03, 0.025]], 28, M.METAL, hx('#9aa0a8'));   // турнтейбл-слот
    LATHE([0, 1.0, 54], 'y', [[0.016, 0.025], [0.016, 0.045], [0, 0.05]], 8, M.METAL, STEEL);           // шпиндель
    // механизм (головка) и боковая дверца
    B(-0.34, 1.0, 54.4, 0.02, 1.52, 55.2, M.METAL, BODY, { solid: true });
    B(-0.355, 1.08, 54.5, -0.34, 1.44, 55.1, M.METAL, hx('#25282c')); B(-0.375, 1.24, 55.0, -0.355, 1.3, 55.05, M.METAL, BRS);
    // редизайн: фланец-подошва механизма, ручки фокуса/кадрировки и шильдик на лице механизма, жалюзи и ручка на лицевой стенке лампового домика
    B(-0.37, 1.0, 54.37, 0.47, 1.018, 55.23, M.METAL, BR2);
    B(-0.3, 1.4, 54.392, -0.04, 1.47, 54.4, M.METAL, BRD); B(-0.27, 1.425, 54.386, -0.07, 1.445, 54.392, M.METAL, BR2);
    for (const x of [-0.27, -0.12]) { LATHE([x, 1.2, 54.4], 'z', [[0.034, 0], [0.034, -0.012], [0.026, -0.016], [0.026, -0.034], [0, -0.034]], 14, M.METAL, hx('#b8bcc2'), { n: 12, d: 0.05 }); LATHE([x, 1.2, 54.4], 'z', [[0.045, 0], [0.045, -0.006]], 14, M.METAL, BR2); }
    for (let k = 0; k < 5; k++) B(0.08, 1.18 + k * 0.055, 54.335, 0.38, 1.196 + k * 0.055, 54.35, M.METAL, hx('#3b352f'));
    B(0.17, 1.46, 54.325, 0.19, 1.54, 54.35, M.METAL, BR2); B(0.27, 1.46, 54.325, 0.29, 1.54, 54.35, M.METAL, BR2); B(0.17, 1.52, 54.31, 0.29, 1.54, 54.325, M.METAL, BR2);   // ручка-скоба
    // объектив на +z: тубус с кольцами фокусировки, бленда, стекло
    LATHE([RX, 1.26, 55.2], 'z', [[0.105, 0], [0.105, 0.05], [0.085, 0.06], [0.085, 0.2], [0.1, 0.21], [0.1, 0.25], [0.075, 0.27]], 16, M.METAL, hx('#15171a'));
    for (const h of [0.09, 0.14]) LATHE([RX, 1.26, 55.2], 'z', [[0.093, h], [0.093, h + 0.03]], 16, M.METAL, STEEL);
    RING([RX, 1.26, 55.47], 'z', 1, 0, 0.072, 0.002, 0, Math.PI * 2, 16, M.EMIT, [0.9, 0.95, 1.0]);
    // ламповый домик: корпус, рёбра охлаждения, глазок, вытяжная труба с колпаком
    B(0.02, 1.0, 54.35, 0.44, 1.58, 54.95, M.METAL, LAMP, { solid: true });
    for (let k = 0; k < 7; k++) B(0.44, 1.08, 54.41 + k * 0.08, 0.5, 1.5, 54.43 + k * 0.08, M.METAL, STEEL);
    for (let k = 0; k < 4; k++) B(0.06, 1.58, 54.4 + k * 0.15, 0.4, 1.6, 54.44 + k * 0.15, M.METAL, STEEL);
    B(0.015, 1.0, 54.33, 0.455, 1.04, 54.97, M.METAL, BRS); B(-0.355, 1.0, 54.38, 0.03, 1.04, 55.22, M.METAL, BRS);   // латунные пояски
    B(0.2, 1.3, 54.95, 0.3, 1.38, 54.96, M.EMIT, [0.35, 0.1, 0.03]);                        // смотровое окошко дуги
    LATHE([0.23, 1.58, 54.65], 'y', [[0.1, 0], [0.1, 0.3], [0.135, 0.32], [0.135, 0.38], [0.07, 0.43], [0, 0.44]], 12, M.METAL, STEEL);
    LATHE([0.23, 1.68, 54.65], 'y', [[0.108, 0], [0.108, 0.035]], 12, M.METAL, BRS);
    // бобины: кронштейны, рулон плёнки, щёчки с ободом и 5 спицами, ступица
    for (const z of [54.45, 55.15]) {
      B(RX - 0.025, 1.52, z - 0.02, RX + 0.025, 2.08, z + 0.02, M.METAL, STEEL);
      LATHE([RX, 2.08, z], 'x', [[0.06, -0.045], [0.2, -0.045], [0.2, 0.045], [0.06, 0.045]], 20, M.FAB, FILM);
      LATHE([RX, 2.08, z], 'x', [[0.025, -0.09], [0.025, 0.09]], 8, M.METAL, STEEL);
      for (const s of [-1, 1]) {
        const c = [RX + s * 0.05, 2.08, z];
        RING(c, 'x', s, 0.27, 0.3, 0.012, 0, Math.PI * 2, 24, M.METAL, STEEL);
        RING(c, 'x', s, 0.03, 0.08, 0.012, 0, Math.PI * 2, 12, M.METAL, STEEL);
        for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 + (z > 55 ? 0.3 : 0); RING(c, 'x', s, 0.075, 0.275, 0.01, a - 0.08, a + 0.08, 1, M.METAL, STEEL); }
      }
    }
    B(RX - 0.008, 1.52, 55.36, RX + 0.008, 2.0, 55.38, M.FAB, FILM);                         // плёнка с бобины в механизм
    // боковой пульт управления (слева), кнопки и тумблеры
    B(-0.55, 1.0, 54.45, -0.34, 1.32, 54.95, M.METAL, hx('#25282c'));
    for (const [z, c] of [[54.55, [0.5, 0.08, 0.04]], [54.68, [0.1, 0.35, 0.08]], [54.81, [0.5, 0.3, 0.05]]]) B(-0.565, 1.2, z - 0.025, -0.55, 1.25, z + 0.025, M.EMIT, c);
    for (const z of [54.6, 54.75, 54.9]) B(-0.58, 1.07, z - 0.012, -0.55, 1.12, z + 0.012, M.METAL, BRS);
  }
  // табличка из нижней половины слоя консоли (рисуется в drawConsole → drawPlaques): uv-прямоугольники [u0, v0, u1, v1]
  const LBLUV = { plaque: [0, 0.5, 1, 0.625], leg: (i) => [i / 4, 0.625, (i + 1) / 4, 0.703125], pause: [0, 0.78125, 0.375, 0.8828125], sound: [0.375, 0.78125, 0.75, 0.8828125] };
  const LBL = (cx, cy, cz, w, h, uv) => VQ(cx, cy, cz, 0, -1, w, h, uv[0], uv[1], uv[2], uv[3], M.TEX, [L_CONSOLE, 3, 0]);
  // лицо тумбы проектора (2026-12-12): рамка-обвязка, экран-консоль в бакелитовой раме с латунной окантовкой, решётки-жалюзи, шильдик, сигнальные лампы
  { const BR2 = hx('#b8913f'), BRD = hx('#7c5f2c'), BAKE = hx('#17110e'), MAH2 = hx('#6e3524'), ZF = 53.45;
    for (const s of [-1, 1]) {
      B(s * 0.76, 0.16, 53.425, s * 0.85, 0.93, ZF, M.WOOD, MAH2);                            // стойки рамки лица
      B(s * 0.805 - 0.004, 0.2, 53.421, s * 0.805 + 0.004, 0.9, 53.43, M.METAL, BRD);          // латунная линия по стойке
      B(s * 0.575, 0.22, 53.437, s * 0.745, 0.84, ZF, M.WOOD, hx('#4a2016'));                   // утопленное поле-филёнка лица
      B(s * 0.575, 0.22, 53.434, s * 0.745, 0.228, 53.44, M.METAL, BRD); B(s * 0.575, 0.832, 53.434, s * 0.745, 0.84, 53.44, M.METAL, BRD);
    }
    B(-0.76, 0.16, 53.425, 0.76, 0.185, ZF, M.WOOD, MAH2);                                    // нижний ригель
    // экран: бакелитовая рама (выступ 5 см), внутри — латунная окантовка; сам экран утоплен на 1,5 см от лица тумбы
    B(-0.54, 0.31, 53.4, 0.54, 0.355, ZF, M.METAL, BAKE); B(-0.54, 0.855, 53.4, 0.54, 0.9, ZF, M.METAL, BAKE);
    B(0.5, 0.355, 53.4, 0.54, 0.855, ZF, M.METAL, BAKE); B(-0.54, 0.355, 53.4, -0.5, 0.855, ZF, M.METAL, BAKE);
    B(-0.5, 0.355, 53.396, 0.5, 0.367, 53.44, M.METAL, BR2); B(-0.5, 0.843, 53.396, 0.5, 0.855, 53.44, M.METAL, BR2);
    B(0.488, 0.367, 53.396, 0.5, 0.843, 53.44, M.METAL, BR2); B(-0.5, 0.367, 53.396, -0.488, 0.843, 53.44, M.METAL, BR2);
    // вместо экрана — вентиляционная решётка с латунными жалюзи (текст консоли переехал на наклонный монитор на плите: его не закрывает дека)
    B(-0.488, 0.367, 53.443, 0.488, 0.843, 53.452, M.METAL, BAKE);
    for (let k = 0; k < 14; k++) B(-0.478, 0.382 + k * 0.034, 53.428, 0.478, 0.392 + k * 0.034, 53.443, M.METAL, BRD);
    // янтарная световая щель над рамой экрана (вместо прежней широкой белой полосы)
    B(-0.45, 0.906, 53.436, 0.45, 0.918, ZF, M.EMIT, [0.95, 0.45, 0.12]);
    B(-0.468, 0.9, 53.43, -0.45, 0.924, ZF, M.METAL, BR2); B(0.45, 0.9, 53.43, 0.468, 0.924, ZF, M.METAL, BR2);
    // шильдик под экраном
    B(-0.38, 0.19, 53.438, 0.38, 0.285, ZF, M.METAL, BRD);
    LBL(0, 0.2375, 53.434, 0.72, 0.09, LBLUV.plaque);
    // сигнальные лампы (латунное кольцо + линза) справа от шильдика, замок слева
    for (const [x, c] of [[0.47, [0.9, 0.45, 0.1]], [0.57, [0.25, 0.8, 0.25]], [0.67, [0.85, 0.12, 0.08]]]) {
      LATHE([x, 0.24, ZF], 'z', [[0.03, 0], [0.03, -0.012], [0.02, -0.012]], 14, M.METAL, BR2);
      LATHE([x, 0.24, ZF], 'z', [[0.02, -0.006], [0.02, -0.011], [0.012, -0.017], [0, -0.019]], 12, M.EMIT, c);
    }
    LATHE([-0.52, 0.24, ZF], 'z', [[0.032, 0], [0.032, -0.01], [0, -0.012]], 14, M.METAL, BR2);   // замок-накладка
    B(-0.524, 0.225, 53.434, -0.516, 0.255, 53.439, M.METAL, BAKE);
    LATHE([-0.64, 0.24, ZF], 'z', [[0.022, 0], [0.022, -0.014], [0.016, -0.018], [0, -0.018]], 12, M.METAL, hx('#b8bcc2'), { n: 12, d: 0.05 });   // ручка
  }
  // терминал проектора (2026-12-12): наклонный бакелитовый монитор на плите справа от слота (для смотрящего — слева), лицо отклонено назад на 20°.
  // Здесь, а не на лице тумбы, потому что дека пульта перекрывает лицо тумбы почти с любого места. Текст — слой L_CONSOLE (drawConsole).
  { const BAKE = hx('#17110e'), BR2 = hx('#b8913f'), BRD = hx('#7c5f2c'), th = 20 * Math.PI / 180, ct = Math.cos(th), sn = Math.sin(th);
    const CX = 0.6, CY = 1.17, CZ = 53.6, up = [0, ct, sn], nn = [0, sn, -ct];              // центр лица; «вверх по лицу»; «наружу» (к игроку)
    const Pm = (x, v, d) => [CX + x, CY + up[1] * v + nn[1] * d, CZ + up[2] * v + nn[2] * d];  // x — мировой, v — вверх по лицу, d — наружу от лица
    const q4 = (a, b, c, d, n, col, mat, uv) => { const p = [a, b, c, d]; for (const i of [0, 1, 2, 0, 2, 3]) push(p[i], n, uv ? uv[i] : [p[i][0] + p[i][2], p[i][1]], col, mat); };
    const obx = (x0, x1, v0, v1, d0, d1, col, mat = M.METAL) => {
      q4(Pm(x0, v1, d1), Pm(x1, v1, d1), Pm(x1, v0, d1), Pm(x0, v0, d1), nn, col, mat);                          // лицо
      q4(Pm(x0, v1, d0), Pm(x1, v1, d0), Pm(x1, v1, d1), Pm(x0, v1, d1), up, col, mat);                          // верх
      q4(Pm(x0, v0, d0), Pm(x1, v0, d0), Pm(x1, v0, d1), Pm(x0, v0, d1), [-up[0], -up[1], -up[2]], col, mat);    // низ
      q4(Pm(x0, v0, d0), Pm(x0, v1, d0), Pm(x0, v1, d1), Pm(x0, v0, d1), [-1, 0, 0], col, mat);                  // бока
      q4(Pm(x1, v0, d0), Pm(x1, v1, d0), Pm(x1, v1, d1), Pm(x1, v0, d1), [1, 0, 0], col, mat);
    };
    colliders.push({ x0: 0.26, z0: 53.5, x1: 0.94, z1: 53.9, y1: 1.344 });
    obx(-0.335, 0.335, -0.185, 0.185, -0.3, 0, BAKE);                                        // корпус
    obx(-0.335, 0.335, -0.185, -0.15, 0, 0.03, BAKE); obx(-0.335, 0.335, 0.15, 0.185, 0, 0.03, BAKE);   // рама экрана (выступ 3 см)
    obx(-0.335, -0.3, -0.15, 0.15, 0, 0.03, BAKE); obx(0.3, 0.335, -0.15, 0.15, 0, 0.03, BAKE);
    obx(-0.3, 0.3, -0.15, -0.142, 0, 0.034, BR2); obx(-0.3, 0.3, 0.142, 0.15, 0, 0.034, BR2);          // латунная окантовка проёма
    obx(-0.3, -0.292, -0.142, 0.142, 0, 0.034, BR2); obx(0.292, 0.3, -0.142, 0.142, 0, 0.034, BR2);
    q4(Pm(0.3, 0.15, 0.006), Pm(-0.3, 0.15, 0.006), Pm(-0.3, -0.15, 0.006), Pm(0.3, -0.15, 0.006), nn, [L_CONSOLE, 4, 0], M.TEX, [[0, 0], [1, 0], [1, 0.5], [0, 0.5]]);   // текст консоли
    obx(-0.29, -0.265, -0.178, -0.158, 0.03, 0.037, [0.2, 0.85, 0.3], M.EMIT);               // индикатор питания
    for (const k of [0, 1, 2, 3, 4]) obx(0.14 + k * 0.03, 0.155 + k * 0.03, 0.186, 0.19, -0.26, -0.06, BRD);   // прорези вентиляции на крыше
    for (const sx of [-1, 1]) LATHE(Pm(sx * 0.335, 0, -0.14), 'x', [[0.03, 0], [0.03, sx * 0.012], [0.02, sx * 0.016], [0, sx * 0.018]], 12, M.METAL, BR2);   // поворотные винты
  }
  addInter([-1.0, 0, 53.25], [1.0, 2.05, 55.5], 'player');
  // == SECTION: player-keys == (пульт-клавиатура перед проектором: ⏮ В НАЧАЛО, −10, ⏯ ПАУЗА/ПУСК, +10)
  // Статика (стойка, наклонная дека) — здесь; колпачки клавиш — меши props (рисуются с утапливанием в render); действия — pressKey().
  const PK = { y: 1.025, z: 52.575, s: [0, 0.394, 0.919], n: [0, 0.919, -0.394],     // центр деки, вдоль ската (вверх-от игрока), нормаль к игроку
    // игрок смотрит на пульт вдоль +z, у него справа — мировой −x: слева направо В НАЧАЛО, −10, ПАУЗА/ПУСК, +10
    keys: [{ x: 0.33, act: 'start', name: 'Клавиша «В начало»', label: 'в начало' }, { x: 0.11, act: 'back', name: 'Клавиша «−10 с»', label: 'назад на 10 с' },
      { x: -0.11, act: 'pause', name: 'Клавиша «Пауза / пуск»', label: '' }, { x: -0.33, act: 'fwd', name: 'Клавиша «+10 с»', label: 'вперёд на 10 с' }] };
  { const BAK = hx('#2a201b'), BRS = hx('#8a6a3c');
    const P = (x, v, h) => [x, PK.y + PK.s[1] * v + PK.n[1] * h, PK.z + PK.s[2] * v + PK.n[2] * h];   // v — вдоль ската, h — по нормали
    const quad = (a, b, c, d, col, mat) => {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      let nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...nn) || 1; nn = nn.map((q) => q / l);
      for (const p of [a, b, c, a, c, d]) push(p, nn, [p[0] + p[2], p[1]], col, mat);
    };
    // редизайн 2026-12-12: круглое чугунное основание с латунным кольцом, конусная колонна с латунными воротниками, вилка под деку
    const BR2 = hx('#b8913f'), BRD2 = hx('#7c5f2c'), SZ = 52.605;
    LATHE([0, 0, SZ], 'y', [[0.27, 0], [0.27, 0.022], [0.22, 0.05], [0.12, 0.078], [0.065, 0.1], [0.05, 0.14]], 22, M.METAL, DARKM);
    LATHE([0, 0, SZ], 'y', [[0.282, 0.012], [0.282, 0.03], [0.24, 0.03]], 22, M.METAL, BR2);
    LATHE([0, 0.14, SZ], 'y', [[0.05, 0], [0.042, 0.3], [0.038, 0.7]], 14, M.METAL, STEEL);
    for (const hy of [0.3, 0.76]) LATHE([0, hy, SZ], 'y', [[0.044, 0], [0.056, 0], [0.056, 0.022], [0.044, 0.022]], 14, M.METAL, BR2);
    B(-0.17, 0.86, 52.5, 0.17, 0.93, 52.7, M.METAL, DARKM);                                // вилка-кронштейн деки
    B(-0.175, 0.856, 52.5, 0.175, 0.866, 52.703, M.METAL, BR2); // z-fight B1
    const obox = (x0, x1, v0, v1, h0, h1, col) => {                                        // коробка в осях деки (латунные кромки, заклёпки)
      quad(P(x0, v1, h1), P(x1, v1, h1), P(x1, v0, h1), P(x0, v0, h1), col, M.METAL);
      quad(P(x0, v0, h0), P(x1, v0, h0), P(x1, v0, h1), P(x0, v0, h1), col, M.METAL);
      quad(P(x0, v1, h1), P(x1, v1, h1), P(x1, v1, h0), P(x0, v1, h0), col, M.METAL);
      for (const x of [x0, x1]) quad(P(x, v0, h0), P(x, v1, h0), P(x, v1, h1), P(x, v0, h1), col, M.METAL);
    };
    const quadU = (a, b, c, d, uv, col, mat) => {                                          // то же с uv (подписи клавиш): a-b — верх подписи, a — левый для смотрящего
      const U = [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]], pts = [a, b, c, d];
      for (const i of [0, 1, 2, 0, 2, 3]) push(pts[i], PK.n, U[i], col, mat);
    };
    // дека: наклонный ящик из бакелита (верх по скату v∈[-0.19,0.19], толщина 0.06 вниз по нормали), латунная рамка
    const X0 = -0.47, X1 = 0.47, V0 = -0.19, V1 = 0.19, T = -0.07;
    quad(P(X0, V1, 0), P(X1, V1, 0), P(X1, V0, 0), P(X0, V0, 0), BAK, M.METAL);
    quad(P(X0, V0, T), P(X1, V0, T), P(X1, V1, T), P(X0, V1, T), BAK, M.METAL);
    quad(P(X0, V0, 0), P(X1, V0, 0), P(X1, V0, T), P(X0, V0, T), BAK, M.METAL);
    quad(P(X0, V1, T), P(X1, V1, T), P(X1, V1, 0), P(X0, V1, 0), BAK, M.METAL);
    for (const x of [X0, X1]) quad(P(x, V0, 0), P(x, V1, 0), P(x, V1, T), P(x, V0, T), BAK, M.METAL);
    for (const [a, b] of [[V0, V0 + 0.018], [V1 - 0.018, V1]]) obox(X0, X1, a, b, -0.004, 0.008, BR2);   // приподнятая латунная рамка деки
    for (const [a, b] of [[X0, X0 + 0.018], [X1 - 0.018, X1]]) obox(a, b, V0 + 0.018, V1 - 0.018, -0.004, 0.008, BR2);
    for (const x of [-0.455, -0.23, 0, 0.23, 0.455]) for (const v of [V0 + 0.009, V1 - 0.009]) obox(x - 0.006, x + 0.006, v - 0.006, v + 0.006, 0.008, 0.0125, BRD2);   // заклёпки
    // подписи под клавишами (из атласа консоли): ячейка 0.2 × 0.0625, слева направо для смотрящего (мировой +x → −x)
    PK.keys.forEach((k, i) => quadU(P(k.x + 0.1, -0.1055, 0.003), P(k.x - 0.1, -0.1055, 0.003), P(k.x - 0.1, -0.168, 0.003), P(k.x + 0.1, -0.168, 0.003), LBLUV.leg(i), [L_CONSOLE, 3, 0], M.TEX));
    for (const k of PK.keys) quad(P(k.x - 0.085, 0.08, 0.002), P(k.x + 0.085, 0.08, 0.002), P(k.x + 0.085, -0.08, 0.002), P(k.x - 0.085, -0.08, 0.002), hx('#120d0b'), M.METAL);   // гнёзда
    colliders.push({ x0: -0.48, z0: 52.38, x1: 0.48, z1: 52.76, y1: 1.12 });            // на пульт можно и запрыгнуть
    for (const k of PK.keys) {
      k.press = 0; k.t = -1;
      k.it = addInter([k.x - 0.09, 0.97, 52.47], [k.x + 0.09, 1.1, 52.68], 'pkey', k);
    }
  }
  // матрица клавиши: оси деки, утапливание по нормали (0→14 мм за 70 мс, возврат за 150 мс)
  const pkDepth = (k) => { if (k.t < 0) return 0; const d = performance.now() - k.t; return d < 70 ? d / 70 : d < 220 ? 1 - (d - 70) / 150 : 0; };
  // локальный +x клавиши → вправо для смотрящего (мировой −x)
  const pkM = (x, v, h) => { const n = PK.n, s = PK.s; return new Float32Array([-1, 0, 0, 0, 0, n[1], n[2], 0, 0, s[1], s[2], 0, x, PK.y + s[1] * v + n[1] * h, PK.z + s[2] * v + n[2] * h, 1]); };
  const keyM = (k) => pkM(k.x, 0, -0.014 * pkDepth(k));
  // действия — через существующие функции/плеер первого агента: togglePause, loadVideo, vid/mp (как стрелки ←/→ сидя)
  function pressKey(k) {
    k.t = performance.now(); audio.click();
    if (st.proj < 0) return;
    if (k.act === 'pause') { togglePause(); return; }
    if (!ifr) { if (k.act === 'start') { loadVideo(st.proj, true); consoleState(); } return; }   // фильм окончен: «в начало» — заново, на паузе, с первым кадром
    const cur = vid ? vid.currentTime : mp && mp.getCurrentTime ? mp.getCurrentTime() : 0;
    const to = k.act === 'start' ? 0 : Math.max(0, cur + (k.act === 'back' ? -10 : 10));
    try { if (vid) vid.currentTime = to; else if (mp && mp.seekTo) mp.seekTo(to, true); } catch (_) {}
  }
  function drawKeys(drawProp) {
    for (const k of PK.keys) drawProp(keyM(k), k.p0, k.pn, -1);
    const lit = st.proj >= 0 && !userPause && !!ifr;                                     // лампочка над «ПАУЗА/ПУСК»: горит, пока фильм идёт (2026-12-12)
    drawProp(pkM(PK.keys[2].x, 0.125, 0.002), lit ? PK.lampOn : PK.lampOff, lit ? PK.lampOnN : PK.lampOffN, -1);
  }
  // == END SECTION: player-keys ==
  // афиши у входа в зал (первые два видео)
  for (const [x, i] of [[-6.5, 0], [6.5, 1]]) {
    B(x - 1.45, 1.35, 59.86, x + 1.45, 3.15, 60, M.METAL, DARKM);
    if (i < NV) VQ(x, 2.25, 59.85, 0, -1, 2.64, 1.485, 0, 0, 1, 0.5625, M.TEX, [i, 0, 0]);
  }
  // скамьи фойе
  for (const x of [-10, 10]) B(x - 1.2, 0, 51.5, x + 1.2, 0.45, 52.1, M.STAT, MARBD, { solid: true });
  // == SECTION: foyer-polish == (2026-12-12): фойе в стиле атриума — пилястры, карниз с сухариками, шпонированный цоколь, бра, потолочные балки,
  // обрамление двери и афиш, мягкие скамьи. Только меш (+ 4 тусклых бра-источника), логика/коллайдеры не тронуты.
  { const PC = hx('#857a6d'), PB = hx('#5e554b'), BR2 = hx('#b8913f'), BRD = hx('#7c5f2c'), MAH = hx('#5c2a1c'), WD = hx('#3b2618');
    for (const s of [-1, 1]) {
      const xw = 14 * s, d = -s;
      B(xw, 0, 48, xw + d * 0.06, 1.2, 60, M.WOOD, WALNUT);                                  // цоколь-панель
      B(xw, 1.2, 48, xw + d * 0.1, 1.26, 60, M.METAL, STEEL);
      for (const z of [49.5, 52.5, 55.5, 58.5]) {                                            // пилястры
        B(xw, 0, z - 0.3, xw + d * 0.1, 0.3, z + 0.3, M.STAT, PB);
        B(xw, 0.3, z - 0.24, xw + d * 0.07, 5.2, z + 0.24, M.STAT, PC);
        for (const zz of [-0.12, 0, 0.12]) B(xw + d * 0.07, 0.4, z + zz - 0.02, xw + d * 0.08, 5.1, z + zz + 0.02, M.STAT, PB);
        B(xw, 5.2, z - 0.3, xw + d * 0.11, 5.4, z + 0.3, M.STAT, PB);
      }
      CORNICE(xw, d, 48, 60, [[5.4, 5.5, 0.06], [5.62, 5.72, 0.17], [5.72, 5.8, 0.21], [5.8, 6, 0.24]], M.STAT, PC, { y0: 5.5, y1: 5.62, o: 0.12, step: 0.2, w: 0.1 });
      for (const z of [51, 57]) {                                                            // бра между пилястрами
        const xf = xw;
        B(xf, 2.55, z - 0.05, xf + d * 0.22, 2.62, z + 0.05, M.METAL, hx('#2a2420'));
        B(xf + d * 0.12, 2.62, z - 0.17, xf + d * 0.36, 3.0, z + 0.17, M.EMIT, [0.3, 0.12, 0.045]);
        B(xf + d * 0.1, 2.58, z - 0.19, xf + d * 0.38, 2.63, z + 0.19, M.METAL, hx('#4a3a2a'));
        B(xf + d * 0.1, 2.99, z - 0.19, xf + d * 0.38, 3.03, z + 0.19, M.METAL, hx('#4a3a2a'));
        light([xf + d * 0.5, 2.8, z], [1.0, 0.5, 0.26], 2.4, 4.8, Z.FOY);
      }
    }
    // северная стена (с дверями в зал): латунный кант цоколя, карниз
    B(-14, 1.2, 59.88, -2.3, 1.26, 60, M.METAL, STEEL); B(2.3, 1.2, 59.88, 14, 1.26, 60, M.METAL, STEEL);
    for (const [y0, y1, o] of [[5.4, 5.5, 0.06], [5.62, 5.72, 0.17], [5.72, 5.8, 0.21], [5.8, 6, 0.24]]) B(-14, y0, 60 - o, 14, y1, 60, M.STAT, PC);
    // обрамление двери в зал: наличники из красного дерева с латунной линией, перемычка-карниз, латунный порожек
    for (const s of [-1, 1]) {
      B(s * 2.3, 0, 59.88, s * 2.52, 3.62, 60, M.WOOD, MAH);
      B(s * 2.41 - 0.006, 0.15, 59.874, s * 2.41 + 0.006, 3.5, 59.88, M.METAL, BRD);
      B(s * 2.3, 0, 59.86, s * 2.56, 0.16, 60, M.STAT, PB);                                    // плинтус наличника
    }
    B(-2.6, 3.5, 59.8, 2.6, 3.62, 60, M.WOOD, MAH); B(-2.62, 3.62, 59.78, 2.62, 3.68, 60, M.METAL, BR2);
    B(-2.0, 0, 59.78, 2.0, 0.012, 59.86, M.METAL, BR2);
    // потолок: балки поперёк фойе (между плафонами) и латунные рамки плафонов
    for (const z of [49, 52.5, 56, 59]) { B(-14, 5.86, z - 0.12, 14, 6, z + 0.12, M.WOOD, WD); B(-14, 5.84, z - 0.14, 14, 5.86, z + 0.14, M.METAL, BRD); }
    for (const [x, z] of [[0, 51], [-8, 54], [8, 54], [0, 57.5]]) {
      B(x - 0.66, 5.9, z - 0.66, x + 0.66, 5.96, z - 0.6, M.METAL, BR2); B(x - 0.66, 5.9, z + 0.6, x + 0.66, 5.96, z + 0.66, M.METAL, BR2);
      B(x - 0.66, 5.9, z - 0.6, x - 0.6, 5.96, z + 0.6, M.METAL, BR2); B(x + 0.6, 5.9, z - 0.6, x + 0.66, 5.96, z + 0.6, M.METAL, BR2);
    }
    // афиши: латунная рамка по краю картины, табличка и ламповый светильник сверху
    for (const x of [-6.5, 6.5]) {
      const w = 1.37;
      B(x - w, 2.9825, 59.82, x + w, 3.0425, 59.86, M.METAL, BR2); B(x - w, 1.4575, 59.82, x + w, 1.5175, 59.86, M.METAL, BR2);
      B(x - w, 1.5175, 59.82, x - w + 0.06, 2.9825, 59.86, M.METAL, BR2); B(x + w - 0.06, 1.5175, 59.82, x + w, 2.9825, 59.86, M.METAL, BR2);
      B(x - 0.35, 1.38, 59.835, x + 0.35, 1.44, 59.86, M.METAL, BRD);
      B(x - 0.02, 3.16, 59.76, x + 0.02, 3.3, 59.8, M.METAL, BR2); B(x - 0.5, 3.3, 59.7, x + 0.5, 3.4, 59.8, M.METAL, BR2);
      B(x - 0.46, 3.24, 59.74, x + 0.46, 3.3, 59.78, M.EMIT, [0.5, 0.25, 0.08]);
    }
    // скамьи: мягкая подушка с латунным кантом и ножки-подставки (каркас-плита прежний, коллайдер не менялся)
    for (const x of [-10, 10]) {
      B(x - 1.2, 0.45, 51.5, x + 1.2, 0.5, 52.1, M.METAL, BR2);
      B(x - 1.16, 0.5, 51.54, x + 1.16, 0.6, 52.06, M.FAB, VELVET);
      B(x - 1.22, 0.04, 51.48, x + 1.22, 0.1, 52.12, M.METAL, BRD);
    }
  }

  // == SECTION: geo-hall ==
  // ===== КИНОЗАЛ x∈[-14,14] z∈[60.6,92]
  // перестройка зала (2026-12-12, «чуть вертикальнее»): круче рейк (0,5 м на ряд вместо 0,35), экран по центру 4-го от экрана ряда — там глаз
  // на высоте центра экрана, и прямоугольник не искажается. Ряд r=0 — у входа (выше всех), r=NROWS−1 — ближний к экрану («ряд 1» для игрока).
  // Ряды → три ступени (0,7 м) вниз в «яму» сцены → сцена (STAGEY). Игрок ходит по гладкой рампе (rampY), диски лежат по ступеням (floorAt).
  const ROW0 = 65.6, ROWD = 1.25, STEP = 0.5, NROWS = 10, FRONTY = -STEP * NROWS, HB = -9.4;
  const ZR1 = ROW0 + NROWS * ROWD, SD = 1.1, SH = 0.7, NST = 3, ZR2 = ZR1 + NST * SD, STAGEY = FRONTY - NST * SH;   // ряды до ZR1, ступени до ZR2, сцена за ней
  const ZS = 83.7, ZE = ZS + 0.16;                                                      // плоскость экрана и торцевая стена зала
  const rampY = (z) => z <= ROW0 ? 0 : z <= ZR1 ? -(z - ROW0) / ROWD * STEP : z <= ZR2 ? FRONTY - (z - ZR1) / (ZR2 - ZR1) * (NST * SH) : STAGEY;
  const floorAt = (x, z) => {
    if (z < 60.6 || x < -14 || x > 14) return 0;
    if (z < ROW0) return 0;
    if (z < ZR1) return -(Math.floor((z - ROW0) / ROWD) + 1) * STEP;
    if (z < ZR2) return FRONTY - (Math.floor((z - ZR1) / SD) + 1) * SH;
    return STAGEY;
  };
  const stageTread = '#2a1a10';
  B(-14, HB, 60.6, 14, 0, ROW0, M.CARP, [1, 1, 1]);
  for (let r = 0; r < NROWS; r++) B(-14, HB, ROW0 + r * ROWD, 14, -(r + 1) * STEP, ROW0 + (r + 1) * ROWD, M.CARP, [1, 1, 1]);
  for (let i = 0; i < NST; i++) {                                                       // ступени к сцене: дерево + латунный носик
    B(-14, HB, ZR1 + i * SD, 14, FRONTY - (i + 1) * SH, ZR1 + (i + 1) * SD, M.WOOD, hx(stageTread));
    B(-14, FRONTY - (i + 1) * SH - 0.01, ZR1 + (i + 1) * SD - 0.08, 14, FRONTY - (i + 1) * SH + 0.006, ZR1 + (i + 1) * SD + 0.003, M.METAL, GOLD);  // z-fight C4
  }
  B(-14, HB, ZR2, 14, STAGEY, ZE, M.WOOD, hx(stageTread));                               // сцена
  B(-14, 10, 60.6, 14, 10.3, ZE, M.CEIL, hx('#221416'));
  wall(-15, 60, -14, ZE + 1, HB, 10, hx('#2a1214')); wall(14, 60, 15, ZE + 1, HB, 10, hx('#2a1214'));
  wall(-15, ZE, 15, ZE + 1, HB, 10, hx('#1c1a1c'));
  const hallSegs = [[60.6, ROW0, 0]];                                                    // участки боковой стены: [z0, z1, уровень пола]
  for (let r = 0; r < NROWS; r++) hallSegs.push([ROW0 + r * ROWD, ROW0 + (r + 1) * ROWD, -(r + 1) * STEP]);
  for (let i = 0; i < NST; i++) hallSegs.push([ZR1 + i * SD, ZR1 + (i + 1) * SD, FRONTY - (i + 1) * SH]);
  hallSegs.push([ZR2, ZE, STAGEY]);
  for (const s of [-1, 1]) {
    const xw = 14 * s, xp = xw - s * 0.08;
    for (const [za, zb, fy] of hallSegs) {                                               // деревянная панель и латунный кант — ступенями вслед за полом
      const zc = zb - (Math.abs(zb - 80.3) < 1e-6 ? 0.003 : 0);                         // z-fight C2/C3: торец у пилястры z=80.3 — панель и рейка на 3 мм короче
      B(xw, HB, za, xp, fy + 1.6, zc, M.WOOD, WALNUT);                                     // z-fight C3
      B(xw, fy + 1.6, za, xw - s * 0.12, fy + 1.68, zc, M.METAL, GOLD);                    // z-fight C2
    }
    for (let z = 61.5; z + 2.8 < ZE - 0.3; z += 3.2) B(xw, z + 2.8 > ZR2 - 0.5 ? STAGEY + 3.3 : floorAt(0, z + 2.8) + 2.0, z, xw - s * 0.14, 8.8, z + 2.8, M.FAB, hx('#3a0c12'));   // над сценой — выше рычага и таблички
    for (const z of [66, 71.5, 77, 82]) {
      const fy = floorAt(0, z) + 3.4;
      B(xw - s * 0.02, fy - 0.25, z - 0.18, xw - s * 0.2, fy + 0.25, z + 0.18, M.EMIT, [0.55, 0.2, 0.08]);
      light([xw - s * 0.7, fy, z], [1, 0.4, 0.2], 9, 10, Z.HALL, { hall: true });   // бра ярче (2026-12-12: зал был почти чёрным)
    }
  }
  B(-14, 0, 60.6, -2.3, 1.2, 60.66, M.WOOD, WALNUT); B(2.3, 0, 60.6, 14, 1.2, 60.66, M.WOOD, WALNUT);
  B(-2, 6.6, 60.6, 2, 7.6, 60.64, M.EMIT, [0.25, 0.27, 0.3]);    // окно аппаратной
  B(-2.1, 6.5, 60.6, 2.1, 6.6, 60.7, M.METAL, DARKM);
  // верхний свет зала: 3 ряда × 2 (было 2 тусклых по центру) — кресла, проходы, колонки и сцена видны
  for (const z of [66, 73, 80]) for (const x of [-6.5, 6.5]) light([x, 8.6, z], [1, 0.45, 0.32], 45, 18, Z.HALL, { hall: true });
  for (const z of [72, 78]) for (const x of [-5, 5]) light([x, floorAt(0, z) + 4.5, z], [1, 0.45, 0.32], 22, 12, Z.HALL, { hall: true });   // низкие плафоны над рядами (пол ушёл вниз — потолочные далеко)
  const SCR = { cx: 0, cy: -(NROWS - 3) * STEP + 1.12, z: ZS, w: 16, h: 9 };             // центр — на уровне глаз в 4-м от экрана ряду (сидя: EYE 1,62 − 0,5 = 1,12 над полом ряда)
  const screenLight = { pos: [0, SCR.cy, ZS - 2], col: [1, 1, 1], k: 0, rad: 30, zone: Z.HALL, screen: true };
  lights.push(screenLight);
  // сцена, экран, рамка
  // (пол сцены и ступени — выше, в начале секции; игрок ходит по rampY)
  VQ(SCR.cx, SCR.cy, SCR.z, 0, -1, SCR.w, SCR.h, 0, 0, 1, 1, M.SCREEN, [1, 1, 1]);
  { const sb = SCR.cy - SCR.h / 2, st_ = SCR.cy + SCR.h / 2;
    B(-9.6, STAGEY, ZS + 0.02, 9.6, sb, ZS + 0.06, M.FAB, hx('#050505')); B(-9.6, st_, ZS + 0.02, 9.6, st_ + 0.9, ZS + 0.06, M.FAB, hx('#050505'));
    B(-9.6, sb, ZS + 0.02, -8, st_, ZS + 0.06, M.FAB, hx('#050505')); B(8, sb, ZS + 0.02, 9.6, st_, ZS + 0.06, M.FAB, hx('#050505'));
    B(-9.8, st_ + 0.7, ZS - 0.94, 9.8, st_ + 1.8, ZS - 0.39, M.FAB, VELVET);              // ламбрекен
    B(-9.85, st_ + 0.65, ZS - 0.98, 9.85, st_ + 0.75, ZS - 0.39, M.METAL, GOLD);
    // торцевая стена: бархатные складки выше экрана и по бокам (стена выросла вместе с рейком)
    for (let x = -14; x < 14 - 1e-6; x += 1.4) { const xm = x + 0.7, y0 = Math.abs(xm) < 9.7 ? st_ + 0.95 : STAGEY; B(x + 0.1, y0, ZE - 0.12, x + 1.3, 9.6, ZE - 0.004, M.FAB, hx('#2a0a10')); } }
  // колонки по бокам экрана (2026-12-12): напольные кабинеты на сцене; звук фильма идёт из них стерео (SECTION film-acoustics).
  // Смотрим в +z, поэтому ЛЕВАЯ колонка — на +x, ПРАВАЯ — на −x.
  const SPK = { y: STAGEY, h: 4.6, z0: ZS - 1.8, z1: ZS - 0.6, w: 1.5, x: 11.7 };
  for (const s of [-1, 1]) {
    const xc = s * SPK.x, x0 = xc - SPK.w / 2, x1 = xc + SPK.w / 2, y0 = SPK.y, y1 = SPK.y + SPK.h, zf = SPK.z0;
    B(x0, y0, zf, x1, y1, SPK.z1, M.WOOD, hx('#1a1210'), { solid: true });                  // корпус
    B(x0 - 0.04, y0, zf - 0.04, x1 + 0.04, y0 + 0.14, SPK.z1 + 0.04, M.METAL, DARKM);        // цоколь
    B(x0 - 0.03, y1 - 0.08, zf - 0.03, x1 + 0.03, y1 + 0.004, SPK.z1 + 0.03, M.METAL, GOLD);         // латунный кант сверху // z-fight C1
    B(x0 + 0.08, y0 + 0.22, zf - 0.012, x1 - 0.08, y1 - 0.16, zf, M.FAB, hx('#0c0a0a'));     // ткань-решётка
    const cz = zf - 0.012;
    for (const [cy, r] of [[y0 + 1.05, 0.52], [y0 + 2.25, 0.52]]) {                          // басовики: обод + диффузор + колпачок
      RING([xc, cy, cz], 'z', -1, r - 0.06, r, 0.035, 0, Math.PI * 2, 24, M.METAL, hx('#2c2a28'));
      RING([xc, cy, cz], 'z', -1, 0.1, r - 0.06, 0.012, 0, Math.PI * 2, 24, M.FAB, hx('#151313'));
      RING([xc, cy, cz], 'z', -1, 0, 0.1, 0.05, 0, Math.PI * 2, 12, M.METAL, hx('#3a3633'));
    }
    B(xc - 0.55, y0 + 3.15, cz - 0.2, xc + 0.55, y0 + 3.85, cz, M.METAL, hx('#24211f'));     // рупор ВЧ
    B(xc - 0.42, y0 + 3.25, cz - 0.21, xc + 0.42, y0 + 3.75, cz - 0.2, M.FAB, hx('#080707'));
    B(xc - 0.12, y0 + 0.3, cz - 0.03, xc + 0.12, y0 + 0.36, cz, M.EMIT, [0.6, 0.12, 0.05]);   // огонёк питания
    // редизайн 2026-12-12: латунные рамки решётки и рупора, кольца вокруг диффузоров, шильдик, угловые накладки
    { const gx0 = x0 + 0.06, gx1 = x1 - 0.06, gy0 = y0 + 0.2, gy1 = y1 - 0.14;
      B(gx0, gy0, zf - 0.02, gx1, gy0 + 0.025, zf - 0.003, M.METAL, GOLD); B(gx0, gy1 - 0.025, zf - 0.02, gx1, gy1, zf - 0.003, M.METAL, GOLD);
      B(gx0, gy0 + 0.025, zf - 0.02, gx0 + 0.025, gy1 - 0.025, zf - 0.003, M.METAL, GOLD); B(gx1 - 0.025, gy0 + 0.025, zf - 0.02, gx1, gy1 - 0.025, zf - 0.003, M.METAL, GOLD); }
    for (const cy of [y0 + 1.05, y0 + 2.25]) RING([xc, cy, cz], 'z', -1, 0.455, 0.47, 0.043, 0, Math.PI * 2, 24, M.METAL, GOLD);
    B(xc - 0.57, y0 + 3.8, cz - 0.225, xc + 0.57, y0 + 3.87, cz - 0.19, M.METAL, GOLD); B(xc - 0.57, y0 + 3.13, cz - 0.225, xc + 0.57, y0 + 3.2, cz - 0.19, M.METAL, GOLD);
    B(xc - 0.57, y0 + 3.2, cz - 0.225, xc - 0.5, y0 + 3.8, cz - 0.19, M.METAL, GOLD); B(xc + 0.5, y0 + 3.2, cz - 0.225, xc + 0.57, y0 + 3.8, cz - 0.19, M.METAL, GOLD);
    B(xc - 0.2, y0 + 0.42, cz - 0.025, xc + 0.2, y0 + 0.5, cz - 0.004, M.METAL, GOLD);
    for (const [ex, ez] of [[x0, zf], [x1, zf], [x0, SPK.z1], [x1, SPK.z1]]) B(ex - 0.05, y0 + 0.14, ez - 0.05, ex + 0.05, y1 - 0.08, ez + 0.05, M.METAL, hx('#2c2a28'));   // угловые накладки
  }
  // ступени-подсветка в проходах (по стояку каждого ряда): два боковых прохода между центральным и боковыми блоками + пристенные
  for (let r = 0; r < NROWS; r++) for (const x of [-4.26, -2.89, 2.84, 4.21, -13.95, 13.9]) B(x, -(r + 1) * STEP + STEP - 0.09, ROW0 + r * ROWD - 0.01, x + 0.05, -(r + 1) * STEP + STEP - 0.03, ROW0 + r * ROWD + 0.01, M.EMIT, [0.4, 0.6, 1.0]);
  // кресла: три блока — центральный из 9 мест (место в x=0 ровно на оси экрана) и два боковых по 11; проходы ±(2,79…3,7)
  const seats = [];
  const SEAT_BLOCKS = [[-2.79, 2.79], [4.3, 11.12], [-11.12, -4.3]];   // проходы шире: 2,79…4,3 (≈1,5 м, 2026-12-12)
  // ковровые дорожки в проходах — от входа по всем ступеням рядов и сцены до самого низа (2026-12-12)
  { const RUG = hx('#5a0e14');
    const rug = (x0, x1, y, za, zb) => { B(x0, y, za, x1, y + 0.01, zb, M.FAB, RUG); B(x0, y + 0.01, za, x0 + 0.04, y + 0.014, zb, M.METAL, GOLD); B(x1 - 0.04, y + 0.01, za, x1, y + 0.014, zb, M.METAL, GOLD); };
    const riser = (x0, x1, yTop, yBot, z) => B(x0, yBot + 0.01, z, x1, yTop + 0.01, z + 0.01, M.FAB, RUG);   // по вертикальной грани ступени
    for (const [xa, xb] of [[2.99, 4.1], [-4.1, -2.99]]) {
      rug(xa, xb, 0, 60.62, ROW0);
      for (let r = 0; r < NROWS; r++) { const za = ROW0 + r * ROWD, y = -(r + 1) * STEP; riser(xa, xb, -r * STEP, y, za); rug(xa, xb, y, za + 0.01, za + ROWD); }
      for (let i = 0; i < NST; i++) { const za = ZR1 + i * SD, y = FRONTY - (i + 1) * SH; riser(xa, xb, FRONTY - i * SH, y, za); rug(xa, xb, y + 0.007, za + 0.01, za + SD); }
      rug(xa, xb, STAGEY, ZR2 + 0.01, ZR2 + 1.2);
    }
  }
  for (let r = 0; r < NROWS; r++) {
    const z0 = ROW0 + r * ROWD, fy = -(r + 1) * STEP, rowSeats = [];
    for (const [xa, xb] of SEAT_BLOCKS) {
      B(xa, fy, z0 + 0.3, xb, fy + 0.36, z0 + 0.6, M.METAL, DARKM);
      // полировка: ряд — две опоры с верхом (на сиденья и спинки можно запрыгнуть): сиденья и спинка
      colliders.push({ x0: xa, z0: z0 + 0.24, x1: xb, z1: z0 + 0.7, y1: fy + 0.5 });
      colliders.push({ x0: xa, z0: z0 + 0.08, x1: xb, z1: z0 + 0.24, y1: fy + 1.1 });
      // торцевые панели у проходов (красное дерево + латунная накладка) и латунная нить по верху спинок блока
      for (const [xp0, xp1, xpl0, xpl1] of [[xa - 0.045, xa, xa - 0.049, xa - 0.045], [xb, xb + 0.045, xb + 0.045, xb + 0.049]]) {
        B(xp0, fy, z0 + 0.08, xp1, fy + 1.14, z0 + 0.72, M.WOOD, WALNUT);
        B(xp0 - 0.005, fy + 1.14, z0 + 0.07, xp1 + 0.005, fy + 1.16, z0 + 0.73, M.METAL, GOLD);
        B(xpl0, fy + 0.62, z0 + 0.32, xpl1, fy + 0.7, z0 + 0.48, M.METAL, GOLD);
      }
      B(xa + 0.2, fy + 1.1, z0 + 0.085, xb - 0.2, fy + 1.114, z0 + 0.115, M.METAL, GOLD);
      const n = Math.round((xb - xa) / 0.62);
      for (let k = 0; k < n; k++) {
        const xc = xa + 0.31 + k * 0.62;
        B(xc - 0.28, fy + 0.36, z0 + 0.22, xc + 0.28, fy + 0.5, z0 + 0.7, M.FAB, SEATC);
        B(xc - 0.28, fy + 0.4, z0 + 0.12, xc + 0.28, fy + 1.08, z0 + 0.24, M.FAB, SEATC);
        B(xc - 0.29, fy + 0.95, z0 + 0.08, xc + 0.29, fy + 1.1, z0 + 0.13, M.WOOD, WALNUT);
        B(xc - 0.31, fy + 0.36, z0 + 0.2, xc - 0.27, fy + 0.66, z0 + 0.68, M.WOOD, WALNUT);
        if (k === n - 1) B(xc + 0.27, fy + 0.36, z0 + 0.2, xc + 0.31, fy + 0.66, z0 + 0.68, M.WOOD, WALNUT);
        const seat = { row: NROWS - r, num: 0, x: Math.abs(xc) < 1e-9 ? 0 : xc, z: z0 + 0.45, fy };   // ряд 1 — ближний к экрану
        seats.push(seat); rowSeats.push(seat);
        addInter([xc - 0.3, fy, z0 + 0.1], [xc + 0.3, fy + 1.1, z0 + 0.75], 'seat', seat);
      }
    }
    rowSeats.sort((a, b) => a.x - b.x).forEach((q, i) => { q.num = i + 1; });
  }
  // пульты занавеса
  B(2.6, 0.8, 60.6, 3.5, 1.95, 60.72, M.METAL, DARKM); B(2.7, 1.75, 60.72, 2.8, 1.85, 60.76, M.EMIT, [1, 0.2, 0.1]); B(3.3, 1.75, 60.72, 3.4, 1.85, 60.76, M.EMIT, [0.2, 1, 0.3]);
  addInter([2.5, 0.6, 60.5], [3.6, 2.4, 61.1], 'curtain');
  B(-3.5, 0.8, 60.6, -2.6, 1.95, 60.72, M.METAL, DARKM); B(-3.2, 1.2, 60.72, -2.9, 1.5, 60.8, M.EMIT, [0.9, 0.5, 0.1]);
  addInter([-3.6, 0.6, 60.5], [-2.5, 2.4, 61.1], 'pause');
  // выключатель света зала (2026-12-12): латунная накладка на стене у входа изнутри, левее пульта паузы; тумблер — prop P_SW
  B(-4.9, 1.22, 60.6, -4.3, 1.78, 60.635, M.METAL, GOLD);
  B(-4.84, 1.28, 60.635, -4.36, 1.72, 60.65, M.STAT, hx('#2a2420'));
  B(-4.66, 1.64, 60.65, -4.54, 1.67, 60.656, M.EMIT, [0.9, 0.5, 0.15]);   // огонёк над тумблером
  addInter([-5.0, 1.1, 60.55], [-4.2, 1.9, 61.0], 'hlight');
  // боковые стойки у проектора (пауза / звук + громкость) убраны по просьбе 2026-12-12: пауза — на деке клавиш, звук и громкость — на пульте у входа в зал
  // звук и громкость — на самих колонках у экрана (2026-12-12): E — вкл/выкл (обе сразу), колесо — громкость ±5%; пульт звука со стены убран
  for (const s of [-1, 1]) addInter([s * SPK.x - SPK.w / 2 - 0.05, SPK.y, SPK.z0 - 0.3], [s * SPK.x + SPK.w / 2 + 0.05, SPK.y + SPK.h, SPK.z1 + 0.05], 'sound', 'spk');
  // пульты у двери зала (редизайн 2026-12-12): латунные рамы, заклёпки, бакелитовые кольца ламп, подложка рычага и ручки; панели/зоны/лампы прежние
  { const BR2 = hx('#b8913f'), BRD = hx('#7c5f2c'), BAKE = hx('#17110e');
    for (const [x0, x1] of [[2.6, 3.5], [-3.5, -2.6]]) {
      const y0 = 0.8, y1 = 1.95, f = 0.04;
      B(x0 - f, y0 - f, 60.6, x1 + f, y0, 60.745, M.METAL, BR2); B(x0 - f, y1, 60.6, x1 + f, y1 + f, 60.745, M.METAL, BR2);
      B(x0 - f, y0, 60.6, x0, y1, 60.745, M.METAL, BR2); B(x1, y0, 60.6, x1 + f, y1, 60.745, M.METAL, BR2);
      for (const [rx, ry] of [[x0 + 0.05, y0 + 0.05], [x1 - 0.05, y0 + 0.05], [x0 + 0.05, y1 - 0.05], [x1 - 0.05, y1 - 0.05]]) LATHE([rx, ry, 60.72], 'z', [[0.014, 0], [0.014, 0.006], [0.008, 0.009], [0, 0.01]], 6, M.METAL, BRD);   // заклёпки
      B(x0 + 0.1, y0 + 0.08, 60.72, x1 - 0.1, y0 + 0.095, 60.727, M.METAL, BRD);              // нижняя планка-накладка
    }
    for (const x of [2.75, 3.35]) LATHE([x, 1.8, 60.72], 'z', [[0.075, 0], [0.075, 0.012], [0.062, 0.012]], 14, M.METAL, BR2);   // кольца сигнальных ламп занавеса
    B(2.78, 1.05, 60.72, 3.32, 1.55, 60.727, M.METAL, BAKE);                                 // подложка рычага
    LATHE([3.05, 1.3, 60.727], 'z', [[0.06, 0], [0.06, 0.006]], 14, M.METAL, BR2);
    B(-3.25, 1.15, 60.72, -2.85, 1.55, 60.728, M.METAL, BR2);                                // латунная рамка большой лампы паузы
    for (const lx of [-3.05, 3.6]) light([lx, 2.4, 61.5], [1.0, 0.5, 0.28], 3.2, 3.8, Z.HALL, { hall: true });   // тёплый дежурный свет над пультами у входа в зал
  }
  const fy2 = STAGEY;
  const LVZ = 82.4;                                                                       // рычаг занавеса на боковой стене сцены (после перестройки зала — z=82,4, пол сцены STAGEY)
  B(-14, fy2 + 0.9, LVZ - 0.45, -13.86, fy2 + 2.05, LVZ + 0.45, M.METAL, DARKM);
  addInter([-14.1, fy2 + 0.7, LVZ - 0.55], [-13.4, fy2 + 2.5, LVZ + 0.55], 'curtain');
  const levers = [
    { pivot: [3.05, 1.3, 60.76], axis: 'x' },
    { pivot: [-13.84, fy2 + 1.45, LVZ], axis: 'z' },
  ];

  // == SECTION: signs ==
  // ===== ВЫВЕСКИ (слои L_SIGN0..: по 4 таблички 512×128 на слой)
  const SIGNS = [
    { t: 'ПАВИЛЬОН ВИДЕОФОНДА', s: 'gold' },
    { t: 'ГАЛЕРЕЯ A' }, { t: 'ГАЛЕРЕЯ B' },
    { t: 'КИНОЗАЛ 1 · ФОЙЕ  ▲' },
    { t: 'КИНОЗАЛ 1' }, { t: 'ВЫХОД', s: 'exit' },
    { t: 'ЗАНАВЕС', s: 'small' }, { t: 'ПРОЕКТОР · ВСТАВЬТЕ ДИСК', s: 'small' },
    { t: 'ГАЛЕРЕЯ A · СЕКТОР ВИДЕО' }, { t: 'ГАЛЕРЕЯ B · СЕКТОР ВИДЕО' }, { t: 'ПУСК / ПАУЗА', s: 'small' },
  ];
  const signUV = (k) => { const L = L_SIGN0 + (k >> 2), r = k & 3; return { L, v0: r * 0.25, v1: r * 0.25 + 0.25 }; };
  const sign = (k, cx, cy, cz, nx, nz, w) => { const u = signUV(k); VQ(cx, cy, cz, nx, nz, w, w / 4, 0, u.v0, 1, u.v1, M.TEX, [u.L, 3, 0]); };
  sign(0, 0, 7.6, 0.02, 0, 1, 8);
  sign(1, -6 + 0.02, 4.7, 24, 1, 0, 3.2); sign(2, 6 - 0.02, 4.7, 24, -1, 0, 3.2);
  sign(3, 0, 6.8, 46.98, 0, -1, 4.8);
  sign(5, 0, 3.45, 0.1, 0, 1, 1.6);   // над дверью выхода из павильона
  sign(4, 0, 4.2, 59.84, 0, -1, 3.6); sign(5, 0, 3.9, 60.62, 0, 1, 1.6);
  sign(6, 3.05, 2.2, 60.62, 0, 1, 1.0); sign(10, -3.05, 2.2, 60.62, 0, 1, 1.0); sign(6, -13.98, fy2 + 2.35, LVZ, 1, 0, 1.0);
  sign(8, -10.5, 3.6, 8.02, 0, 1, 4); sign(9, 10.5, 3.6, 8.02, 0, 1, 4);
  sign(3, -13.97, 3.6, 46, 1, 0, 3.2); sign(3, 13.97, 3.6, 46, -1, 0, 3.2);

  // == SECTION: exhibits ==
  // ===== ЭКСПОНАТЫ: мраморные стелы с превью, гравировкой и подставкой с диском
  const slots = [];
  for (const z of [6, 11, 16, 32, 37, 42]) { slots.push({ x: -4.5, z, nx: 1, nz: 0, zone: Z.ATR }); slots.push({ x: 4.5, z, nx: -1, nz: 0, zone: Z.ATR }); }
  for (const z of [12, 17, 22, 27, 32, 37, 42]) { slots.push({ x: -13.45, z, nx: 1, nz: 0, zone: Z.GW }); slots.push({ x: 13.45, z, nx: -1, nz: 0, zone: Z.GE }); }
  const exhibits = [];
  for (let i = 0; i < Math.min(NV, slots.length); i++) {
    const sl = slots[i], n = [sl.nx, sl.nz], r = [sl.nz, -sl.nx];
    const W = (lr, lf) => [sl.x + r[0] * lr + n[0] * lf, sl.z + r[1] * lr + n[1] * lf];
    const LB = (lr0, y0, lf0, lr1, y1, lf1, mat, col, o) => { const a = W(lr0, lf0), b = W(lr1, lf1); B(a[0], y0, a[1], b[0], y1, b[1], mat, col, o); };
    // полировка: состаренный тёплый камень (был почти белый мрамор — светился в бордовом полумраке)
    LB(-1.25, 0, -0.55, 1.25, 0.2, 0.55, M.STAT, hx('#7d7164'), { solid: true });
    LB(-1.1, 0.2, -0.4, 1.1, 0.38, 0.4, M.STAT, hx('#968a7b'), { solid: true });
    LB(-1.0, 0.38, -0.16, 1.0, 2.75, 0.16, M.STAT, hx('#b8aa97'), { solid: true, top: 2.97 });
    // полировка: эдикула — пилястры с базой и капителью, антаблемент с сухариками, фронтон
    const CAPC = hx('#9a8d7c'), DENT = hx('#857a6d');
    for (const s of [-1, 1]) {
      LB(s * 0.93, 0.38, 0.12, s * 1.03, 2.62, 0.21, M.STAT, CAPC);
      LB(s * 0.9, 0.38, 0.1, s * 1.06, 0.52, 0.24, M.STAT, DENT); LB(s * 0.9, 2.56, 0.1, s * 1.06, 2.66, 0.24, M.STAT, DENT);
    }
    LB(-1.1, 2.66, -0.2, 1.1, 2.75, 0.22, M.STAT, CAPC);                                    // архитрав
    LB(-1.08, 2.75, -0.2, 1.08, 2.83, 0.2, M.STAT, hx('#b8aa97'));                          // фриз
    for (let k = -8; k <= 8; k++) LB(k * 0.125 - 0.035, 2.76, 0.2, k * 0.125 + 0.035, 2.83, 0.25, M.STAT, DENT);   // сухарики
    LB(-1.16, 2.83, -0.24, 1.16, 2.9, 0.28, M.STAT, CAPC);                                  // карниз
    { // фронтон: треугольная призма (тимпан) + наклонные карнизы
      const P3 = (lr, y, lf) => { const w = W(lr, lf); return [w[0], y, w[1]]; };
      const face = (pts, col) => {
        const [a, b, c] = pts, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        let nn = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...nn) || 1; nn = nn.map((q) => q / l);
        for (let t = 1; t + 1 < pts.length; t++) for (const p of [pts[0], pts[t], pts[t + 1]]) push(p, nn, [p[0] + p[2], p[1]], col, M.STAT);
      };
      const prism = (hw, y0, y1, f0, f1, col) => {
        face([P3(-hw, y0, f1), P3(hw, y0, f1), P3(0, y1, f1)], col); face([P3(-hw, y0, f0), P3(0, y1, f0), P3(hw, y0, f0)], col);
        face([P3(-hw, y0, f0), P3(-hw, y0, f1), P3(0, y1, f1), P3(0, y1, f0)], col); face([P3(hw, y0, f0), P3(0, y1, f0), P3(0, y1, f1), P3(hw, y0, f1)], col);
      };
      prism(1.12, 2.9, 3.36, -0.2, 0.22, hx('#b8aa97'));                                    // тимпан
      prism(1.18, 2.9, 3.4, 0.22, 0.29, CAPC);                                              // наклонный карниз (рамка спереди)
      prism(1.0, 2.93, 3.3, 0.22, 0.295, hx('#a99c8a'));                                    // поле тимпана чуть утоплено рамкой
    }
    // рамка-барельеф вокруг превью (латунь)
    LB(-0.92, 2.49, 0.16, 0.92, 2.55, 0.2, M.METAL, hx('#6e5432')); LB(-0.92, 1.45, 0.16, 0.92, 1.51, 0.2, M.METAL, hx('#6e5432'));
    LB(-0.92, 1.45, 0.16, -0.86, 2.55, 0.2, M.METAL, hx('#6e5432')); LB(0.86, 1.45, 0.16, 0.92, 2.55, 0.2, M.METAL, hx('#6e5432'));
    const ci = W(0, 0.165), cp = W(0, 0.162);
    VQ(ci[0], 2.0, ci[1], n[0], n[1], 1.72, 0.9675, 0, 0, 1, 0.5625, M.TEX, [i, 1, 0]);
    VQ(cp[0], 0.98, cp[1], n[0], n[1], 1.8, 0.7875, 0, 0.5625, 1, 1, M.TEX, [i, 2, 0]);
    // подставка для диска
    // полировка: каменная колонка-пьедестал с базой, каннелюрами и капителью (верх и плита — прежние 0.95–0.99)
    LB(-0.2, 0, 0.75, 0.2, 0.08, 1.15, M.STAT, hx('#7d7164'), { solid: true, top: 0.99 });
    { const pc = W(0, 0.95), C0 = [pc[0], 0, pc[1]];
      LATHE(C0, 'y', [[0.16, 0.08], [0.16, 0.11], [0.13, 0.15], [0.105, 0.17]], 12, M.STAT, hx('#857a6d'));
      LATHE(C0, 'y', [[0.1, 0.17], [0.098, 0.5], [0.088, 0.8]], 12, M.STAT, hx('#968a7b'), { n: 12, d: 0.1 });
      LATHE(C0, 'y', [[0.088, 0.8], [0.104, 0.82], [0.104, 0.845], [0.09, 0.86], [0.155, 0.92]], 12, M.STAT, hx('#857a6d')); }
    LB(-0.19, 0.92, 0.76, 0.19, 0.95, 1.14, M.STAT, hx('#7d7164'));
    LB(-0.22, 0.95, 0.74, 0.22, 0.99, 1.16, M.METAL, STEEL);
    // подвесной светильник
    const lp = W(0, 1.4);
    const ceil = sl.zone === Z.ATR ? 10 : 5;
    B(lp[0] - 0.012, 4.55, lp[1] - 0.012, lp[0] + 0.012, ceil, lp[1] + 0.012, M.METAL, DARKM);
    B(lp[0] - 0.13, 4.45, lp[1] - 0.13, lp[0] + 0.13, 4.6, lp[1] + 0.13, M.METAL, DARKM);
    B(lp[0] - 0.1, 4.42, lp[1] - 0.1, lp[0] + 0.1, 4.45, lp[1] + 0.1, M.EMIT, [0.8, 0.45, 0.25]);
    light([lp[0], 4.3, lp[1]], [1, 0.62, 0.42], 6, 6.5, sl.zone);
    const dp = W(0, 0.95);
    const ex = { i, get v() { return vids[i]; }, where: 'stand', disc: m4.chain(m4.T(dp[0], 1.03, dp[1]), m4.ry(Math.atan2(n[0], n[1])), m4.rx(0.5), m4.S(0.15)) };
    const a = W(-1.25, -0.4), b = W(1.25, 1.25);
    addInter([Math.min(a[0], b[0]), 0, Math.min(a[1], b[1])], [Math.max(a[0], b[0]), 3.0, Math.max(a[1], b[1])], 'exhibit', ex);
    exhibits.push(ex);
  }
  // монумент в центре атриума: большой полированный диск (меш P_MONO в props, рисуется в render) на архитектурном постаменте:
  // трёхступенчатый цоколь → профилированный плинт → тумба с филёнками и латунными табличками → карниз с сухариками → латунная опора-шпиндель
  { const S0 = hx('#6f6458'), S1 = hx('#857a6d'), S2 = hx('#9a8d7c'), S3 = hx('#b8aa97'), BR = hx('#6e5432'), cz = 24;
    const sq = (h0, h1, r, mat, col, o) => B(-r, h0, cz - r, r, h1, cz + r, mat, col, o);
    sq(0, 0.16, 1.95, M.STAT, S0, { solid: true });                 // ступени
    sq(0.16, 0.32, 1.7, M.STAT, S1, { solid: true });
    sq(0.32, 0.46, 1.45, M.STAT, S1, { solid: true });
    sq(0.46, 0.54, 1.2, M.STAT, S2, { solid: true }); sq(0.54, 0.6, 1.12, M.STAT, S2);   // плинт: полка + выкружка
    sq(0.6, 1.3, 1.0, M.STAT, S3, { solid: true, top: 1.5 });        // тумба (опора — верх карниза 1.5)
    colliders.push({ x0: -0.3, z0: cz - 0.3, x1: 0.3, z1: cz + 0.3, y1: 5 });   // ось диска — сквозь вращающийся диск не пройти
    for (const s of [-1, 1]) {                                        // филёнки и таблички на четырёх гранях
      B(-0.72, 0.7, cz + s * 1.0 - (s > 0 ? 0 : 0.03), 0.72, 1.2, cz + s * 1.0 + (s > 0 ? 0.03 : 0), M.STAT, S2);
      B(-0.62, 0.78, cz + s * 1.03 - (s > 0 ? 0 : 0.015), 0.62, 1.12, cz + s * 1.03 + (s > 0 ? 0.015 : 0), M.STAT, S3);
      B(-0.42, 0.86, cz + s * 1.045 - (s > 0 ? 0 : 0.012), 0.42, 1.04, cz + s * 1.045 + (s > 0 ? 0.012 : 0), M.METAL, BR);
      B(s * 1.0 - (s > 0 ? 0 : 0.03), 0.7, cz - 0.72, s * 1.0 + (s > 0 ? 0.03 : 0), 1.2, cz + 0.72, M.STAT, S2);
      B(s * 1.03 - (s > 0 ? 0 : 0.015), 0.78, cz - 0.62, s * 1.03 + (s > 0 ? 0.015 : 0), 1.12, cz + 0.62, M.STAT, S3);
    }
    sq(1.3, 1.36, 1.08, M.STAT, S2);                                 // карниз: архитрав, фриз-сухарики, полка
    for (let i = -7; i <= 7; i++) for (const s of [-1, 1]) {
      B(i * 0.14 - 0.035, 1.36, cz + s * 1.14 - 0.035, i * 0.14 + 0.035, 1.42, cz + s * 1.14 + 0.035, M.STAT, S1);
      B(s * 1.14 - 0.035, 1.36, cz + i * 0.14 - 0.035, s * 1.14 + 0.035, 1.42, cz + i * 0.14 + 0.035, M.STAT, S1);
    }
    sq(1.36, 1.42, 1.1, M.STAT, S2);
    sq(1.42, 1.5, 1.22, M.STAT, S3);
    sq(1.5, 1.54, 0.5, M.METAL, BR);                                  // латунная опора под диск
    B(-0.12, 1.54, cz - 0.12, 0.12, 1.66, cz + 0.12, M.METAL, BR);
  }

  // == SECTION: library-geo == (терминал библиотеки в вестибюле, справа от входа)
  B(2.85, 0, 1.9, 3.45, 1.0, 3.1, M.METAL, DARKM, { solid: true });
  B(2.9, 1.0, 1.95, 3.45, 1.75, 3.05, M.METAL, hx('#2c2f34'));
  B(2.78, 0.95, 1.897, 2.9, 1.02, 3.103, M.METAL, STEEL); // z-fight B3
  VQ(2.895, 1.38, 2.5, -1, 0, 1.0, 0.5, 0, 0, 1, 0.5, M.TEX, [L_LIB, 4, 0]);
  B(2.815, 0.915, 2.2, 2.9, 0.935, 2.8, M.EMIT, [0.42, 0.2, 0.05]);                       // тусклая янтарная подсветка под полкой
  light([2.1, 2.3, 2.5], [1.0, 0.55, 0.3], 2.2, 3.6, Z.ATR);                               // лампа над терминалом библиотеки
  addInter([2.6, 0, 1.8], [3.5, 1.9, 3.2], 'library');
  // редизайн 2026-12-12: терминал библиотеки — тумба из красного дерева с латунью, бакелитовая рама экрана, клавиатура, карниз (зона клика/коллайдер прежние)
  { const MAH = hx('#5c2a1c'), MAH2 = hx('#6e3524'), BR2 = hx('#b8913f'), BRD = hx('#7c5f2c'), BAKE = hx('#17110e');
    B(2.82, 0, 1.88, 3.45, 0.08, 3.12, M.METAL, DARKM); B(2.812, 0.06, 1.87, 3.45, 0.075, 3.13, M.METAL, BR2);   // цоколь + латунный поясок
    B(2.83, 0.08, 1.92, 3.45, 0.9, 3.08, M.WOOD, MAH);                                       // облицовка тумбы
    B(2.82, 0.2, 2.02, 2.83, 0.82, 2.48, M.WOOD, MAH2); B(2.82, 0.2, 2.52, 2.83, 0.82, 2.98, M.WOOD, MAH2);     // филёнки лица
    B(2.818, 0.2, 2.02, 2.83, 0.215, 2.98, M.METAL, BRD); B(2.818, 0.805, 2.02, 2.83, 0.82, 2.98, M.METAL, BRD);
    for (const z of [2.2, 2.8]) LATHE([2.83, 0.5, z], 'x', [[0.03, 0], [0.03, -0.012], [0.022, -0.016], [0, -0.016]], 12, M.METAL, BR2);   // ручки ящиков
    B(2.86, 1.08, 1.95, 2.9, 1.13, 3.05, M.METAL, BAKE); B(2.86, 1.63, 1.95, 2.9, 1.7, 3.05, M.METAL, BAKE);   // рама экрана
    B(2.86, 1.13, 1.95, 2.9, 1.63, 2.0, M.METAL, BAKE); B(2.86, 1.13, 3.0, 2.9, 1.63, 3.05, M.METAL, BAKE);
    B(2.852, 1.122, 2.0, 2.9, 1.133, 3.0, M.METAL, BR2); B(2.852, 1.627, 2.0, 2.9, 1.638, 3.0, M.METAL, BR2);   // латунная окантовка проёма // z-fight B2
    B(2.852, 1.13, 2.0, 2.9, 1.63, 2.008, M.METAL, BR2); B(2.852, 1.13, 2.992, 2.9, 1.63, 3.0, M.METAL, BR2);
    B(2.86, 1.75, 1.93, 3.47, 1.8, 3.07, M.WOOD, MAH2); B(2.855, 1.8, 1.92, 3.48, 1.815, 3.08, M.METAL, BR2);   // карниз головы
    for (let r = 0; r < 2; r++) for (let k = 0; k < 12; k++) B(2.74 + r * 0.075 + 0.04, 1.02, 1.99 + k * 0.088, 2.74 + r * 0.075 + 0.105, 1.036, 1.99 + k * 0.088 + 0.07, M.METAL, hx('#1c1612'));   // клавиши
    B(2.76, 0.99, 1.9, 2.78, 1.05, 3.1, M.METAL, BR2);                                        // латунный бортик полки спереди
  }
  // == END SECTION: library-geo ==
  // == SECTION: props ==
  // ===== props: диск, створка двери, рычаг
  cur = props;
  // тело вращения (lathe): prof = [[r, y, part], ...] — замкнутый профиль в плоскости (r, y); part → vCol.g (часть диска для шейдера),
  // tag → vCol.b (1 — обычный диск, 0 — монумент). Нормаль = касательная профиля, повёрнутая на +90°; uv = проекция сверху, как у старого квада.
  const lathe = (prof, seg, tag) => {
    for (let i = 0; i + 1 < prof.length; i++) {
      const [r0, y0, part] = prof[i], [r1, y1] = prof[i + 1], tr = r1 - r0, ty = y1 - y0, tl = Math.hypot(tr, ty) || 1, nr = -ty / tl, ny = tr / tl;
      for (let j = 0; j < seg; j++) {
        const a0 = j / seg * Math.PI * 2, a1 = (j + 1) / seg * Math.PI * 2, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const P = (r, y, c, s) => [r * c, y, r * s], N = (c, s) => [nr * c, ny, nr * s], UV = (p) => [(p[0] + 1) / 2, (p[2] + 1) / 2];
        const q = [[P(r0, y0, c0, s0), N(c0, s0)], [P(r1, y1, c0, s0), N(c0, s0)], [P(r1, y1, c1, s1), N(c1, s1)], [P(r0, y0, c1, s1), N(c1, s1)]];
        for (const k of [0, 1, 2, 0, 2, 3]) push(q[k][0], q[k][1], UV(q[k][0]), [1, part, tag], M.DISC);
      }
    }
  };
  // диск: шайба толщиной 0.04 (×0.15 = 6 мм), отверстие r 0.1, фаска по кромке; верх — этикетка-превью, низ/торец — металл
  const DT = 0.02;
  const P_DISC = props.length / 12;
  lathe([[0.1, -DT, 0.66], [0.1, DT, 1], [0.96, DT, 0.66], [1, 0, 0.66], [0.96, -DT, 0.33], [0.1, -DT, 0]], 48, 1);
  const P_DISC_N = props.length / 12 - P_DISC;
  // монумент атриума: толстый полированный диск со ступицей (латунь), фаской и дорожками; радиус 1 (масштаб в render)
  const P_MONO = props.length / 12;
  lathe([[0.09, -0.1, 0.66], [0.09, 0.1, 0.8], [0.26, 0.1, 0.8], [0.29, 0.05, 1], [0.93, 0.05, 0.66], [0.985, 0.03, 0.66], [1, 0, 0.66], [0.985, -0.03, 0.66],
    [0.93, -0.05, 1], [0.29, -0.05, 0.8], [0.26, -0.1, 0.8], [0.09, -0.1, 0]], 96, 0);
  const P_MONO_N = props.length / 12 - P_MONO;
  // клавиши пульта (SECTION: player-keys): колпачок + гравировка-пиктограмма (светлая латунь), в локальных осях клавиши
  // (x — вправо, y — нормаль деки, z — вверх по скату = «вверх» пиктограммы для смотрящего)
  { const INK = hx('#d8c49a'), CAP = hx('#3a2c24'), Y = 0.047;
    const tri = (a, b, c) => { for (const [u, w] of [a, b, c]) push([u, Y, w], [0, 1, 0], [0, 0], INK, M.METAL); };
    const bar = (u0, w0, u1, w1) => B(u0, Y - 0.002, w0, u1, Y + 0.001, w1, M.METAL, INK);
    const ten = (w0) => { bar(-0.02, w0, -0.012, w0 + 0.03); bar(0.0, w0, 0.026, w0 + 0.006); bar(0.0, w0 + 0.024, 0.026, w0 + 0.03); bar(0.0, w0, 0.006, w0 + 0.03); bar(0.02, w0, 0.026, w0 + 0.03); };
    const sym = {
      start: () => { bar(-0.036, -0.024, -0.028, 0.024); tri([-0.026, 0], [0.004, 0.022], [0.004, -0.022]); tri([0.004, 0], [0.034, 0.022], [0.034, -0.022]); },
      back: () => { tri([-0.03, 0.022], [0, 0.04], [0, 0.004]); tri([0, 0.022], [0.03, 0.04], [0.03, 0.004]); bar(-0.038, -0.024, -0.026, -0.02); ten(-0.038); },
      pause: () => { tri([-0.034, 0.022], [-0.034, -0.022], [-0.002, 0]); bar(0.008, -0.022, 0.017, 0.022); bar(0.025, -0.022, 0.034, 0.022); },
      fwd: () => { tri([0, 0.022], [-0.03, 0.04], [-0.03, 0.004]); tri([0.03, 0.022], [0, 0.04], [0, 0.004]); bar(-0.038, -0.024, -0.026, -0.02); bar(-0.035, -0.027, -0.029, -0.017); ten(-0.038); },
    };
    for (const k of PK.keys) {
      k.p0 = props.length / 12;
      B(-0.078, 0, -0.07, 0.078, 0.045, 0.07, M.METAL, CAP);                               // колпачок (бакелит)
      B(-0.07, 0.045, -0.062, 0.07, 0.046, 0.062, M.METAL, hx('#4a382d'));                // слегка вогнутая площадка
      sym[k.act]();
      k.pn = props.length / 12 - k.p0;
    }
    PK.lampOn = props.length / 12; LATHE([0, 0, 0], 'y', [[0.018, 0], [0.018, 0.012], [0.012, 0.02], [0, 0.022]], 10, M.EMIT, [1, 0.3, 0.08]); PK.lampOnN = props.length / 12 - PK.lampOn;
    PK.lampOff = props.length / 12; LATHE([0, 0, 0], 'y', [[0.018, 0], [0.018, 0.012], [0.012, 0.02], [0, 0.022]], 10, M.METAL, hx('#3a1410')); PK.lampOffN = props.length / 12 - PK.lampOff;
  }
  const P_DOOR = props.length / 12;
  B(0, 0, -0.05, 2, 3.2, 0.05, M.WOOD, hx('#4a2d18'));
  B(0.02, 0, -0.06, 1.98, 0.28, 0.06, M.METAL, STEEL);
  B(1.15, 1.0, 0.05, 1.9, 1.07, 0.1, M.METAL, hx('#b8bcc2')); B(1.15, 1.0, -0.1, 1.9, 1.07, -0.05, M.METAL, hx('#b8bcc2'));
  B(0.5, 2.1, -0.06, 1.5, 2.8, 0.06, M.FAB, hx('#5c1015'));
  const P_DOOR_N = props.length / 12 - P_DOOR;
  const P_LEV = props.length / 12;
  B(-0.025, 0, -0.025, 0.025, 0.42, 0.025, M.METAL, hx('#b8bcc2'));
  B(-0.06, 0.4, -0.06, 0.06, 0.52, 0.06, M.FAB, hx('#a01010'));
  B(-0.08, -0.06, -0.08, 0.08, 0.06, 0.08, M.METAL, DARKM);
  const P_LEV_N = props.length / 12 - P_LEV;
  const P_SW = props.length / 12;                                                     // тумблер выключателя света зала
  B(-0.025, 0, -0.025, 0.025, 0.11, 0.025, M.METAL, hx('#d9d2c4'));
  B(-0.035, 0.1, -0.035, 0.035, 0.13, 0.035, M.STAT, hx('#1c1714'));
  const P_SW_N = props.length / 12 - P_SW;
  cur = stat;

  // == SECTION: curtain ==
  // ===== занавес (динамическая сетка)
  const CK = 64, CUR_Z = ZS - 0.54, CUR_Y0 = STAGEY, CUR_Y1 = SCR.cy + SCR.h / 2 + 0.7;
  const curtainBuf = new Float32Array(2 * CK * 6 * 12);
  function buildCurtain(o, t, moving) {
    let k = 0;
    const put = (x, y, z, nx, nz, u, v) => { curtainBuf.set([x, y, z, nx, 0, nz, u, v, VELVET[0], VELVET[1], VELVET[2], M.FAB], k); k += 12; };
    for (const s of [-1, 1]) {
      const outer = 9.6 * s, inner = s * 8.4 * o;              // внутренний край: 0 (закрыт) → 8.4 (открыт)
      const amp = 0.05 + 0.2 * o, pleats = 16;
      const col = [];
      for (let i = 0; i <= CK; i++) {
        const f = i / CK, x = outer + (inner - outer) * f;
        const ph = f * pleats * Math.PI * 2 + (moving ? Math.sin(t * 3 + f * 9) * 0.6 : 0);
        const z = CUR_Z - amp * (0.5 + 0.5 * Math.cos(ph));
        col.push([x, z, f]);
      }
      for (let i = 0; i < CK; i++) {
        const [xa, za, fa] = col[i], [xb, zb, fb] = col[i + 1];
        const pa = i > 0 ? col[i - 1] : col[i], pn = i + 2 <= CK ? col[i + 2] : col[i + 1];
        const nA = (() => { const dx = xb - pa[0], dz = zb - pa[1], L = Math.hypot(dx, dz) || 1; return [-dz / L, dx / L]; })();
        const nB = (() => { const dx = pn[0] - xa, dz = pn[1] - za, L = Math.hypot(dx, dz) || 1; return [-dz / L, dx / L]; })();
        const ua = fa * 9.6, ub = fb * 9.6;
        put(xa, CUR_Y0, za, nA[0], nA[1], ua, CUR_Y0); put(xb, CUR_Y0, zb, nB[0], nB[1], ub, CUR_Y0); put(xb, CUR_Y1, zb, nB[0], nB[1], ub, CUR_Y1);
        put(xa, CUR_Y0, za, nA[0], nA[1], ua, CUR_Y0); put(xb, CUR_Y1, zb, nB[0], nB[1], ub, CUR_Y1); put(xa, CUR_Y1, za, nA[0], nA[1], ua, CUR_Y1);
      }
    }
  }

  // == SECTION: shaders ==
  // ------- шейдеры
  const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s)); return s; };
  const program = (vs, fs) => { const p = gl.createProgram(); gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p)); return p; };
  const uni = (p) => { const c = {}; return (n) => (n in c ? c[n] : (c[n] = gl.getUniformLocation(p, n))); };
  // источников света в шейдере: раньше 24 ближайших — дальние зоны (фойе из атриума) оставались чёрными (2026-12-12);
  // теперь до 96, сколько позволяет GPU (по 5 uniform-векторов на источник + запас)
  const MAXL = Math.max(24, Math.min(96, Math.floor(((gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS) || 224) - 120) / 5)));
  const NOISE = `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+vec2(17.1,9.7); a*=.5; } return s; }
`;
  const VS_MAIN = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aUv; layout(location=3) in vec3 aCol; layout(location=4) in float aMat;
uniform mat4 uVP; uniform mat4 uModel;
out vec3 vPos; out vec3 vNor; out vec2 vUv; out vec3 vCol; flat out int vMat; out float vFragDepth;
void main(){ vec4 wp=uModel*vec4(aPos,1.0); vPos=wp.xyz; vNor=mat3(uModel)*aNor; vUv=aUv; vCol=aCol; vMat=int(aMat+0.5); gl_Position=uVP*wp; vFragDepth=1.0+gl_Position.w; }`;
  const FS_MAIN = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
in vec3 vPos; in vec3 vNor; in vec2 vUv; in vec3 vCol; flat in int vMat; in float vFragDepth; uniform float uLogDepthFC;
out vec4 oCol;
uniform vec3 uCam; uniform float uTime; uniform float uExp;
uniform int uNL; uniform vec3 uLPos[${MAXL}]; uniform vec3 uLCol[${MAXL}]; uniform float uLRad[${MAXL}]; uniform vec3 uLMin[${MAXL}]; uniform vec3 uLMax[${MAXL}];
uniform vec3 uAmb; uniform vec3 uAmbHall; uniform float uHouse; uniform float uFogD; uniform vec3 uFogC;
uniform sampler2D uVid; uniform float uVidOn; uniform float uVidAsp;
uniform vec3 uScrL[12]; uniform float uScrK; uniform vec4 uScrR; uniform float uScrZ; uniform int uScrN;   // экран как area light: 4×3 зоны кадра
uniform sampler2DArray uTex; uniform float uObjLayer; uniform float uScreenLayer; uniform float uScreenOn; uniform float uIdleLayer;
${NOISE}
vec3 bumpN(vec3 n, vec3 p, float h){
  vec3 dpx=dFdx(p), dpy=dFdy(p); float dhx=dFdx(h), dhy=dFdy(h);
  vec3 r1=cross(dpy,n), r2=cross(n,dpx); float det=dot(dpx,r1);
  vec3 grad=sign(det)*(dhx*r1+dhy*r2);
  return normalize(abs(det)*n-grad);
}
vec3 hue(float h){ return clamp(abs(fract(h+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.); }
vec3 lin(vec3 c){ return pow(c,vec3(2.2)); }
void main(){ gl_FragDepth=log2(vFragDepth)*uLogDepthFC*0.5;   // logarithmic depth (as three.js logarithmicDepthBuffer): no z-fighting at any distance
  vec3 p=vPos; vec3 Ng=normalize(vNor); vec3 Vd=uCam-p; float dist=length(Vd); vec3 V=Vd/dist;
  bool front=dot(Ng,V)>0.;
  if(!front) Ng=-Ng;
  vec3 alb=lin(vCol); float spec=0.04, shin=24., h=0., wrap=0., sheen=0.; vec3 emis=vec3(0.);
  int m=vMat; bool flat_=false;
  vec2 wuv = abs(Ng.y)>0.5 ? p.xz : vec2(abs(Ng.x)>0.5 ? p.z : p.x, p.y);
  // == SECTION: materials == (m: 0 мрамор пола, 1 бетон, 2 статуя, 3 ткань, 4 ковёр, 5 свет, 6 металл, 7 текстуры, 8 дерево, 9 экран, 10 диск, 11 потолок)
  if(m==0){
    vec2 q=p.xz/1.2; vec2 id=floor(q); vec2 f=fract(q);
    float chk=mod(id.x+id.y,2.);
    float n=fbm(p.xz*1.3+id*3.1);
    float vein=smoothstep(0.94,1.,1.-abs(sin((p.x*0.7+p.z*1.1)*2.+n*7.+id.x*1.7)));
    float tv=h21(id*0.37+5.1);                                            // полировка: разброс тона плиток, потёртости, затирка
    vec3 a=mix(vec3(0.5,0.47,0.44),vec3(0.085,0.08,0.08),chk)*(0.85+0.22*n)*(0.9+0.2*tv);
    a=mix(a, chk>0.5?vec3(0.22):vec3(0.26,0.24,0.22), vein*0.6);
    float wear=smoothstep(0.45,0.8,fbm(p.xz*0.35+vec2(3.7,1.1)));
    a*=mix(1.,0.75,wear);
    float g=smoothstep(0.,0.006,f.x)*smoothstep(0.,0.006,f.y)*smoothstep(0.,0.006,1.-f.x)*smoothstep(0.,0.006,1.-f.y);
    alb=lin(a*vCol)*mix(0.16,1.,g); spec=(0.5-0.32*wear)*g+0.02; shin=mix(140.,50.,wear); h=-(1.-g)*0.002;
  } else if(m==1){
    vec2 q=wuv/vec2(2.4,1.2); vec2 f=fract(q); vec2 id=floor(q);
    float seam=smoothstep(0.,0.008,f.x)*smoothstep(0.,0.008,1.-f.x)*smoothstep(0.,0.016,f.y)*smoothstep(0.,0.016,1.-f.y);
    float n=fbm(wuv*1.7+id*5.); float n2=vn(wuv*14.);
    vec2 hp=(fract(q*2.)-0.5)*vec2(2.4,1.2); float hole=smoothstep(0.03,0.018,length(hp));
    alb*=(0.78+0.3*n)*(0.93+0.1*n2)*mix(0.5,1.,seam)*(1.-hole*0.7);
    h=n2*0.0012+seam*0.002-hole*0.003; spec=0.05; shin=12.;
  } else if(m==2){
    float n=fbm(p.xy*1.5+p.zx*1.2+vec2(p.y*0.7,0.));
    float v=1.-abs(sin((p.x+p.y*1.6+p.z)*2.6+n*6.));
    alb*=(0.92+0.1*n)*mix(1.,0.7,smoothstep(0.93,1.,v));
    spec=0.32; shin=80.; wrap=0.35; h=n*0.0008;
  } else if(m==3){
    float n=vn(wuv*vec2(160.,90.)); alb*=0.8+0.3*n; spec=0.02; shin=6.; sheen=0.6; h=n*0.0004;
  } else if(m==4){
    vec2 q=p.xz*1.3; vec2 f=fract(q)-0.5; float dia=step(abs(f.x)+abs(f.y),0.16);
    float edge=step(0.46,max(abs(f.x),abs(f.y)));
    vec3 c=mix(vec3(0.30,0.045,0.06),vec3(0.72,0.52,0.18),max(dia*0.8,edge*0.25));
    float n=vn(p.xz*70.);
    alb=lin(c)*(0.8+0.35*n); spec=0.01; shin=4.; sheen=0.25; h=n*0.0006;
  } else if(m==5){
    emis=vCol*2.6; alb=vec3(0.); flat_=true;
    if(p.z>60.55) emis*=max(uHouse,0.3);
  } else if(m==6){
    alb*=0.85+0.2*vn(vec2(wuv.x*300.,wuv.y*3.)); spec=0.7; shin=90.;
  } else if(m==7){
    float L=vCol.r, mode=vCol.g; vec4 tx=texture(uTex,vec3(vUv,L));
    if(mode<0.5){ alb=lin(tx.rgb); emis=alb*0.55; spec=0.25; shin=80.; }
    else if(mode<1.5){
      vec3 c=lin(tx.rgb); float lum=dot(tx.rgb,vec3(0.3,0.59,0.11));
      vec3 mar=lin(vec3(0.72,0.66,0.58))*(0.28+0.8*lum);
      float k=smoothstep(8.,3.5,dist);
      alb=mix(mar,c,k); emis=c*0.4*k; h=lum*0.006*(1.-k); spec=mix(0.3,0.2,k); shin=80.; wrap=0.3*(1.-k);
    } else if(mode<2.5){
      float msk=tx.r; vec3 mar=lin(vec3(0.72,0.66,0.58))*(0.9+0.12*fbm(vUv*40.));
      vec3 gold=lin(vec3(0.8,0.6,0.25));
      alb=mix(mar,gold,msk); h=-msk*0.003; spec=mix(0.3,0.9,msk); shin=mix(80.,40.,msk); wrap=0.3;
    } else if(mode<3.5){ alb=lin(tx.rgb); emis=alb*0.3; spec=0.15; shin=40.; }
    else { emis=lin(tx.rgb)*1.8; alb=vec3(0.01); spec=0.5; shin=120.; flat_=true; }
  } else if(m==8){
    float g=fbm(vec2(wuv.x*26.,wuv.y*1.4)); float ring=sin(wuv.x*80.+g*9.)*.5+.5;
    float pl=fract(wuv.x/0.6); float seam=smoothstep(0.,0.02,pl)*smoothstep(0.,0.02,1.-pl);
    alb*=(0.72+0.55*g)*(0.88+0.18*ring)*mix(0.45,1.,seam); h=0.002*g-(1.-seam)*0.003; spec=0.18; shin=60.;
  } else if(m==9){
    flat_=true;
    if(uVidOn>0.5){
      float sa=16./9.; vec2 sc=uVidAsp>sa?vec2(1.,sa/uVidAsp):vec2(uVidAsp/sa,1.);
      vec2 q=(vUv-0.5)/sc+0.5; vec3 c=(q.x<0.||q.x>1.||q.y<0.||q.y>1.)?vec3(0.):texture(uVid,q).rgb;
      emis=lin(c)*1.6*uScreenOn; alb=vec3(0.02);
    } else if(uScreenLayer>=0.){ vec4 tx=texture(uTex,vec3(vUv.x,vUv.y*0.5625,uScreenLayer)); emis=lin(tx.rgb)*1.3*uScreenOn; alb=vec3(0.05); }
    else { vec4 tx=texture(uTex,vec3(vUv.x,vUv.y*0.5625,uIdleLayer)); alb=lin(tx.rgb)*0.8; emis=lin(tx.rgb)*0.12; }
    spec=0.0;
  } else if(m==10){
    // диск — нейтральный металл без радужных переливов; сверху у обычного диска — превью-этикетка кольцом, по кромке узкий ободок.
    // part (vCol.g): 1 — плоская сторона (верх у диска / обе стороны у монумента), 0.8 — ступица, 0.66 — торец/фаска, 0.33 — низ.
    float part=vCol.g; bool mono=vCol.b<0.5;
    vec2 d2=vUv-0.5; float r=length(d2)*2.;
    flat_=true;
    float nearK=smoothstep(mono?9.:3.5,mono?1.5:0.6,dist);                  // тонкие дорожки только вблизи — без муара на полуразрешении
    float groove=0.5+0.5*sin(r*(mono?240.:420.));
    vec3 R=reflect(-V,Ng);
    vec3 env=mix(vec3(0.02,0.009,0.008),vec3(0.1,0.045,0.03),smoothstep(-0.3,0.8,R.y))     // «отражение» тёплого тёмного зала
      +vec3(0.3,0.13,0.07)*smoothstep(0.02,0.12,R.y)*smoothstep(0.42,0.22,R.y);             // + полоса отражённых бра — читается как полировка
    alb=lin(vec3(0.66,0.66,0.68))*(0.93+0.07*groove*nearK); spec=1.1; shin=mix(80.,150.,groove*nearK);
    if(mono && part>0.75 && part<0.9){ alb=lin(vec3(0.64,0.47,0.24)); spec=1.0; shin=60.; }          // латунная ступица монумента
    else if(mono && part>0.9) alb*=0.9+0.1*step(0.5,fract(r*7.));                                  // широкие дорожки на монументе
    emis=alb*env*(0.7+0.6*pow(1.-max(dot(Ng,V),0.),3.));
    if(!mono && part>0.9){
      if(uObjLayer>=0. && r>0.3 && r<0.93){
        vec2 tuv=vec2(0.5+d2.x*0.5625,(d2.y+0.5)*0.5625);
        vec4 tx=texture(uTex,vec3(tuv,uObjLayer)); alb=lin(tx.rgb); spec=0.3; shin=70.; emis=alb*0.3;
      } else if(r>0.24 && r<0.3) { alb*=0.4; emis*=0.4; }                                        // канавка у ступицы
    }
  } else if(m==11){
    vec2 f=fract(p.xz/0.6); float g=smoothstep(0.,0.03,f.x)*smoothstep(0.,0.03,1.-f.x)*smoothstep(0.,0.03,f.y)*smoothstep(0.,0.03,1.-f.y);
    float n=vn(p.xz*50.); alb*=mix(0.45,1.,g)*(0.85+0.2*n); spec=0.03; shin=8.; h=n*0.0008;
    alb*=mix(1.,0.7,smoothstep(0.55,0.8,fbm(p.xz*0.25+vec2(9.,2.))));       // разводы на плитках потолка
  }
  // полировка: фейковый AO, как запечённые лайтмапы HL — темнеют стыки пол/стена/потолок, углы комнат, основания колонн и стел.
  // Расстояние до стен = SDF объединения прямоугольников комнат (+ проёмы), только вне кинозала.
  if(p.z<60.55 && m!=5 && m!=7 && m!=9 && m!=10){
    const vec4 RM[8]=vec4[8](vec4(-6.,0.,6.,47.),vec4(-14.,8.,-7.,60.),vec4(7.,8.,14.,60.),vec4(-14.,48.,14.,60.),
      vec4(-10.,22.,-3.,26.),vec4(3.,22.,10.,26.),vec4(-4.,44.,4.,51.),vec4(-2.,57.,2.,63.));
    bool wallF=abs(Ng.y)<0.5;
    vec2 q=p.xz+(wallF?Ng.xz*0.6:vec2(0.));                               // для стен — точка в 0.6 м перед ними: у угла она упирается в соседнюю стену
    float dm=-1e3; for(int i=0;i<8;i++){ vec4 r=RM[i]; dm=max(dm,min(min(q.x-r.x,r.z-q.x),min(q.y-r.y,r.w-q.y))); }
    float ceilY=(abs(q.x)<6.&&q.y<47.)?10.:(q.y<48.?5.:6.);
    float ao=1.;
    if(m==0) ao=mix(0.42,1.,smoothstep(0.,1.3,dm));
    else if(m==11) ao=mix(0.4,1.,smoothstep(0.,1.6,dm));
    else if(wallF){
      ao=mix(0.5,1.,smoothstep(0.05,0.6,dm));                              // вертикальные углы
      ao*=mix(0.55,1.,smoothstep(0.,0.45,p.y));                            // у пола
      ao*=mix(0.6,1.,smoothstep(0.,0.9,ceilY-p.y));                        // под потолком
      if(m==1) alb*=mix(1.,0.82,smoothstep(0.5,0.9,vn(vec2(wuv.x*2.3,wuv.y*0.12)))*smoothstep(1.5,5.,p.y));   // потёки
    } else if(m==2 || m==6) ao=mix(0.6,1.,smoothstep(0.,0.3,p.y));         // основания
    alb*=ao; spec*=ao;
  }
  // == END SECTION: materials ==
  // == SECTION: lighting ==
  vec3 N=flat_?Ng:bumpN(Ng,p,h);
  vec3 amb=(p.z>60.55?uAmbHall:uAmb)*(0.65+0.35*N.y);
  vec3 col=alb*amb;
  for(int i=0;i<${MAXL};i++){
    if(i>=uNL) break;
    if(any(lessThan(p,uLMin[i]))||any(greaterThan(p,uLMax[i]))) continue;
    vec3 Ld=uLPos[i]-p; float d2=dot(Ld,Ld); float R=uLRad[i]; if(d2>R*R) continue;
    float d=sqrt(d2); vec3 Lv=Ld/d; float nl=dot(N,Lv);
    float ndl=wrap>0.?max((nl+wrap)/(1.+wrap),0.):max(nl,0.);
    float x=d/R; float x2=x*x; float fall=(1.-x2*x2); fall=fall*fall/(d2+1.);
    vec3 H=normalize(Lv+V); float sp=pow(max(dot(N,H),0.),shin)*spec*(shin+8.)/25.;
    col+=uLCol[i]*fall*(alb*ndl+vec3(sp)*max(nl,0.));
  }
  // свет от экрана: 12 зон кадра — маленькие площадные источники (левая часть кадра красит левую сторону зала);
  // cos к плоскости экрана × cos к нормали / (d²+4) — мягкий кламп вблизи; спекуляр — блики на полу и ступенях
  if(uScrK>0. && p.z>60.55 && p.z<uScrZ-0.05){
    for(int k=0;k<12;k++){
      if(k>=uScrN) break;                                     // граница-uniform: цикл не разворачивается (быстрая компиляция на D3D)
      int zx=k-(k/4)*4, zy=k/4;
      vec3 zc=vec3(uScrR.x-(float(zx)+0.5)*uScrR.z*0.25, uScrR.y-(float(zy)+0.5)*uScrR.w/3., uScrZ);
      vec3 Ld=zc-p; float d2=dot(Ld,Ld); vec3 Lv=Ld*inversesqrt(d2);
      float cs=max(Lv.z,0.);                                  // экран смотрит в -z: cos излучения = Lv.z
      float nl=dot(N,Lv);
      float ndl=wrap>0.?max((nl+wrap)/(1.+wrap),0.):max(nl,0.);
      vec3 H=normalize(Lv+V); float sp=pow(max(dot(N,H),0.),shin)*spec*(shin+8.)/25.;
      float side=1.+0.6*clamp(zc.x*p.x/40.,-1.,1.);           // своя половина кадра — сильнее (левая часть кадра красит левую сторону зала)
      col+=uScrL[k]*(uScrK*side*cs/(d2+4.))*(alb*ndl+vec3(sp)*max(nl,0.));
    }
  }
  if(sheen>0.) col+=alb*sheen*pow(1.-max(dot(N,V),0.),3.)*(amb*4.+0.02);
  col+=emis;
  float fg=1.-exp(-dist*uFogD); col=mix(col,uFogC,fg);
  col*=uExp;
  col=(col*(2.51*col+0.03))/(col*(2.43*col+0.59)+0.14);
  col=pow(clamp(col,0.,1.),vec3(1./2.2));
  col+=(h21(gl_FragCoord.xy+uTime)-0.5)/255.;
  oCol=vec4(col,(m==9 && uVidOn>0.5 && uScreenOn>0.5)?0.:1.);   // alpha 0 = «здесь кадр фильма»: postfx рисует его в полном разрешении
}`;
  const VS_BEAM = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec2 aAt;
uniform mat4 uVP; out vec3 vPos; out vec2 vAt; out float vFragDepth;
void main(){ vPos=aPos; vAt=aAt; gl_Position=uVP*vec4(aPos,1.0); vFragDepth=1.0+gl_Position.w; }`;
  // == SECTION: beam == (объёмный луч проектора: луч камеры клипуется выпуклой пирамидой «объектив → экран», внутри —
  // марш по 16 точкам; цвет каждой точки — тот участок кадра, куда она проецируется (мип-уровень видео-текстуры ≈ 24×13),
  // вуаль: приглушённый цвет, широкие мягкие края, крупные медленные слои 3D-шума; ярче у объектива, к экрану растворяется)
  const FS_BEAM = `#version 300 es
precision highp float; in vec3 vPos; in vec2 vAt; out vec4 o; in float vFragDepth; uniform float uLogDepthFC;
uniform vec3 uCam; uniform float uTime; uniform float uBeam; uniform float uFlick;
uniform vec4 uPl[5]; uniform vec3 uAp; uniform float uScrZ; uniform vec4 uScr;
uniform sampler2D uVid; uniform float uVidLod; uniform float uVidAsp;
${NOISE}
float h31(vec3 p){ p=fract(p*0.3183099+vec3(.11,.17,.13)); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vn3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
vec3 frameAt(vec3 X){                                       // какой участок кадра светит в точку X
  float k=(uScrZ-uAp.z)/max(X.z-uAp.z,1e-3);
  vec2 s=uAp.xy+(X.xy-uAp.xy)*k;
  vec2 uv=vec2((uScr.x-s.x)/uScr.z,(uScr.y-s.y)/uScr.w);   // как на экране: u слева направо для зрителя, v сверху вниз
  float m=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
  float edge=smoothstep(-0.04,0.32,m); edge*=edge;           // вуаль: широкий размытый спад по сечению, без чёткой кромки
  float sa=uScr.z/uScr.w; vec2 sc=uVidAsp>sa?vec2(1.,sa/uVidAsp):vec2(uVidAsp/sa,1.);
  vec2 q=(uv-0.5)/sc+0.5;
  if(q.x<0.||q.x>1.||q.y<0.||q.y>1.) return vec3(0.);
  vec3 c=textureLod(uVid,q,uVidLod+1.5).rgb;                // ещё мельче мип — без «нитей» от деталей кадра
  c=mix(vec3(dot(c,vec3(0.3,0.59,0.11))),c,0.5);            // приглушённый цвет: −50 % насыщенности
  return c*c*edge;                                          // ~в линейное: тёмные сцены дают тусклый луч, вспышки — ярче
}
void main(){ gl_FragDepth=log2(vFragDepth)*uLogDepthFC*0.5;   // logarithmic depth (as three.js logarithmicDepthBuffer): no z-fighting at any distance
  vec3 rd=vPos-uCam; float tf=length(rd); rd/=tf;
  float t0=-1e9, t1=1e9;
  for(int i=0;i<5;i++){
    vec3 n=uPl[i].xyz; float den=dot(n,rd), dist=uPl[i].w-dot(n,uCam);
    if(abs(den)<1e-6){ if(dist<0.) discard; }
    else { float t=dist/den; if(den>0.) t1=min(t1,t); else t0=max(t0,t); }
  }
  if(t1<=t0) discard;
  if(t0>0. && tf>t0+0.02+tf*0.003) discard;                 // снаружи — считаем только по передней грани (без двойного счёта)
  float a0=max(t0,0.), dt=(t1-a0)/16.;
  float j=h21(gl_FragCoord.xy+fract(uTime*7.31)*97.);       // дрожание шага — без полос
  vec3 acc=vec3(0.);
  for(int i=0;i<16;i++){
    vec3 X=uCam+rd*(a0+(float(i)+j)*dt);
    float r=distance(X,uAp);
    vec3 dp=X*vec3(0.16,0.22,0.08)+vec3(0.012,0.006,0.02)*uTime;         // кисея: крупные слои, колышутся очень медленно
    float smoke=0.7+0.3*vn3(dp)+0.15*vn3(dp*2.1+vec3(5.2,1.3,7.7));
    float along=clamp((X.z-uAp.z)/(uScrZ-uAp.z),0.,1.);
    float fade=1.-0.92*smoothstep(0.35,1.,along);                        // ярче у объектива, к экрану почти растворяется
    acc+=frameAt(X)*smoke*fade/(1.+0.02*r*r)*dt;
  }
  float grain=1.+0.05*(h21(gl_FragCoord.xy*0.37+floor(uTime*24.)*17.13)-0.5);   // зерно и мерцание — едва заметны
  vec3 c=min(acc*0.06*uBeam*mix(1.,uFlick,0.25)*grain,vec3(0.16));
  o=vec4(c,0.);
}`;
  const pMain = program(VS_MAIN, FS_MAIN), uM = uni(pMain);
  const pBeam = program(VS_BEAM, FS_BEAM), uB = uni(pBeam);

  // ------- буферы
  const mkVao = (data, usage) => {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    [[0, 3, 0], [1, 3, 3], [2, 2, 6], [3, 3, 8], [4, 1, 11]].forEach(([loc, n, off]) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 48, off * 4); });
    return { vao, vbo, count: data.length / 12 };
  };
  const gStat = mkVao(new Float32Array(stat), gl.STATIC_DRAW);
  const gProps = mkVao(new Float32Array(props), gl.STATIC_DRAW);
  buildCurtain(0, 0, false);
  const gCur = mkVao(curtainBuf, gl.DYNAMIC_DRAW);
  // луч проектора: пирамида от окна аппаратной к углам экрана
  const AP = [0, 7.1, 60.66];
  const SC = [[SCR.w / 2, SCR.cy + SCR.h / 2], [-SCR.w / 2, SCR.cy + SCR.h / 2], [-SCR.w / 2, SCR.cy - SCR.h / 2], [SCR.w / 2, SCR.cy - SCR.h / 2]].map(([x, y]) => [x, y, SCR.z - 0.6]);
  const bd = [];
  for (let i = 0; i < 4; i++) { const a = SC[i], b = SC[(i + 1) % 4]; bd.push(...AP, 0, 0.5, ...a, 1, 0, ...b, 1, 1); }
  for (const i of [0, 1, 2, 0, 2, 3]) bd.push(...SC[i], 1, 0.5);           // «дно» у экрана — чтобы изнутри луча было где считать выход
  const BEAM_N = bd.length / 5;
  // плоскости выпуклой пирамиды (наружные нормали, n·x <= d внутри) — для клипа лучей в шейдере
  const beamPl = new Float32Array(20);
  {
    const cen = [0, 1, 2].map((k) => (AP[k] * 4 + SC[0][k] + SC[1][k] + SC[2][k] + SC[3][k]) / 8);
    for (let i = 0; i < 4; i++) {
      const a = SC[i], b = SC[(i + 1) % 4], u = a.map((v, k) => v - AP[k]), w = b.map((v, k) => v - AP[k]);
      let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const l = Math.hypot(...n); n = n.map((v) => v / l);
      if (n[0] * (cen[0] - AP[0]) + n[1] * (cen[1] - AP[1]) + n[2] * (cen[2] - AP[2]) > 0) n = n.map((v) => -v);
      beamPl.set([...n, n[0] * AP[0] + n[1] * AP[1] + n[2] * AP[2]], i * 4);
    }
    beamPl.set([0, 0, 1, SC[0][2]], 16);
  }
  const BEAM_SCR = [SCR.cx + SCR.w / 2, SCR.cy + SCR.h / 2, SCR.w, SCR.h];   // левый-верхний угол для зрителя (+x), размеры
  let beamS = 0, beamLastT = 0, flickV = 1, flickF = -1, scrLastT = 0;
  const vaoBeam = gl.createVertexArray(); gl.bindVertexArray(vaoBeam);
  const vboBeam = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vboBeam); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(bd), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
  gl.bindVertexArray(null);

  // ------- массив текстур (превью, гравировки, вывески, дисплей)
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
  const MIPS = Math.log2(TS) + 1;
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, MIPS, gl.RGBA8, TS, TS, NLAYERS);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  const cv = document.createElement('canvas'); cv.width = TS; cv.height = TS;
  const ctx = cv.getContext('2d', { willReadFrequently: false });
  let texDirty = false;
  const upload = (layer) => { gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, TS, TS, 1, gl.RGBA, gl.UNSIGNED_BYTE, cv); texDirty = true; };
  const FONT = 'Roboto, "YouTube Sans", Arial, sans-serif';
  function wrap(text, maxW, maxLines) {
    const words = text.split(' '), lines = []; let line = '';
    for (let wi = 0; wi < words.length; wi++) {
      const w = words[wi], test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width <= maxW || !line) line = test;
      else { lines.push(line); line = w; if (lines.length === maxLines) { line = ''; break; } }
    }
    if (line && lines.length < maxLines) lines.push(line);
    const used = lines.join(' ').split(' ').length;
    if (used < words.length && lines.length) {
      let l = lines[lines.length - 1];
      while (l && ctx.measureText(l + '…').width > maxW) l = l.slice(0, -1);
      lines[lines.length - 1] = l.trim() + '…';
    }
    for (let i = 0; i < lines.length; i++) while (ctx.measureText(lines[i]).width > maxW && lines[i].length > 2) lines[i] = lines[i].slice(0, -2) + '…';
    return lines;
  }
  const avgCol = Array.from({ length: NV }, () => [0.6, 0.65, 0.8]);
  function drawExhibit(i, img) {
    const v = vids[i] || { title: 'ПУСТОЙ ПОСТАМЕНТ', ch: 'смените библиотеку в вестибюле', empty: true };
    ctx.clearRect(0, 0, TS, TS);
    if (img) {
      const nw = img.naturalWidth, nh = img.naturalHeight;
      const sh = Math.min(nh, nw * 9 / 16), sy = (nh - sh) / 2;
      ctx.drawImage(img, 0, sy, nw, sh, 0, 0, TS, 288);
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, 288); g.addColorStop(0, '#3a3a40'); g.addColorStop(1, '#15151a');
      ctx.fillStyle = g; ctx.fillRect(0, 0, TS, 288);
      ctx.fillStyle = '#9a9aa4'; ctx.font = `500 30px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(v.empty ? '—' : '▶', TS / 2, 144);
    }
    ctx.fillStyle = '#000'; ctx.fillRect(0, 288, TS, 224);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `700 34px ${FONT}`;
    const lines = wrap(v.title.toUpperCase(), 470, 3);
    const lh = 40, top = 288 + 18 + (3 - lines.length) * lh / 2;
    lines.forEach((l, k) => ctx.fillText(l, TS / 2, top + lh / 2 + k * lh));
    ctx.fillRect(176, 288 + 152, 160, 3);
    if (v.ch) { ctx.font = `500 26px ${FONT}`; ctx.fillText(wrap(v.ch, 440, 1)[0] || '', TS / 2, 288 + 186); }
    upload(i);
  }
  const SIGNSTY = {
    def: { bg: '#23262b', fg: '#eceae4', bar: '#f0a020' },
    gold: { bg: '#1b1a17', fg: '#e8c878', bar: '#c49a3c' },
    exit: { bg: '#0f5a2a', fg: '#f4fff4', bar: '#0f5a2a' },
    small: { bg: '#23262b', fg: '#ffd060', bar: '#f0a020' },
  };
  for (let L = 0; L < SIGN_LAYERS; L++) {
    ctx.clearRect(0, 0, TS, TS);
    for (let r = 0; r < 4; r++) {
      const k = L * 4 + r, sg = SIGNS[k]; if (!sg) continue;
      const st = SIGNSTY[sg.s || 'def'], y = r * 128;
      ctx.fillStyle = st.bg; ctx.fillRect(0, y, TS, 128);
      ctx.fillStyle = st.bar; ctx.fillRect(0, y, 16, 128); ctx.fillRect(0, y + 120, TS, 8);
      ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fillRect(16, y, TS - 16, 4);
      let fs = 62; ctx.font = `700 ${fs}px ${FONT}`;
      while (ctx.measureText(sg.t).width > 460 && fs > 20) { fs -= 2; ctx.font = `700 ${fs}px ${FONT}`; }
      ctx.fillStyle = st.fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(sg.t, TS / 2 + 8, y + 62);
    }
    upload(L_SIGN0 + L);
  }
  // экран без диска
  ctx.clearRect(0, 0, TS, TS);
  ctx.fillStyle = '#d8d8d4'; ctx.fillRect(0, 0, TS, 288);
  ctx.fillStyle = '#8a8a86'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `700 26px ${FONT}`; ctx.fillText('ВСТАВЬТЕ ДИСК В ПРОЕКТОР', TS / 2, 128);
  ctx.font = `500 18px ${FONT}`; ctx.fillText('фойе · перед входом в зал', TS / 2, 164);
  upload(L_IDLE);
  function drawConsole(lines, color = '#59ff8a') {
    ctx.clearRect(0, 0, TS, TS);
    ctx.fillStyle = '#020604'; ctx.fillRect(0, 0, TS, 256);
    ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.font = `700 26px Consolas, "Courier New", monospace`;
    ctx.save(); ctx.globalAlpha = 0.5; ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.strokeRect(10, 10, TS - 20, 236);   // экранная рамка
    ctx.globalAlpha = 0.9; ctx.fillRect(10, 52, TS - 20, 2); ctx.restore();                                                  // разделитель под заголовком
    let y = 18, first = true;
    for (const [txt, big] of lines) {
      ctx.font = `${big ? 700 : 500} ${big ? 37 : 29}px Consolas, "Courier New", monospace`;
      for (const l of wrap(txt, 450, 2)) { ctx.fillText(l, 28, y); y += big ? 46 : 35; }
      if (first) { y += 10; first = false; }
    }
    ctx.fillStyle = 'rgba(0,0,0,.28)'; for (let yy = 0; yy < 256; yy += 4) ctx.fillRect(0, yy, TS, 2);
    const vg = ctx.createRadialGradient(TS / 2, 128, 120, TS / 2, 128, 330); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)');   // виньетка ЭЛТ
    ctx.fillStyle = vg; ctx.fillRect(0, 0, TS, 256);
    drawPlaques();
    upload(L_CONSOLE);
  }
  // нижняя половина слоя консоли — латунные таблички (uv в LBLUV): шильдик, подписи клавиш пульта, подписи боковых стоек
  function drawPlaques() {
    const FN = 'Roboto Condensed, "Arial Narrow", Roboto, Arial, sans-serif';
    const plate = (x, y, w, h, lines, fs) => {
      ctx.fillStyle = '#1c130e'; ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = '#a07c36'; ctx.lineWidth = 2; ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
      ctx.fillStyle = '#e8c274'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const lh = h / (lines.length + 0.0);
      lines.forEach((t, i) => {
        let f = fs; ctx.font = `700 ${f}px ${FN}`;
        while (ctx.measureText(t).width > w - 14 && f > 8) { f -= 1; ctx.font = `700 ${f}px ${FN}`; }
        ctx.fillText(t, x + w / 2, y + lh * (i + 0.5) + 1);
      });
    };
    plate(0, 256, 512, 64, ['КИНОПРОЕКТОР  «КП-35»'], 36);
    ['В НАЧАЛО', 'НАЗАД 10 С', 'ПАУЗА / ПУСК', 'ВПЕРЁД 10 С'].forEach((t, i) => plate(i * 128, 320, 128, 40, [t], 19));
    plate(0, 400, 192, 52, ['ПАУЗА'], 30);
    plate(192, 400, 192, 52, ['ЗВУК', 'ГРОМКОСТЬ'], 22);
  }
  for (let i = 0; i < NV; i++) drawExhibit(i, null);
  let imgs = [], thumbGen = 0;
  function loadThumbs() {
    const gen = ++thumbGen;
    imgs.forEach((im) => { im.onload = null; }); imgs = [];
    vids.forEach((v, i) => {
    const im = new Image(); im.crossOrigin = 'anonymous'; im.decoding = 'async';
    im.onload = () => {
      if (disposed || gen !== thumbGen) return;
      try {
        drawExhibit(i, im);
        const c1 = document.createElement('canvas'); c1.width = c1.height = 1; const x1 = c1.getContext('2d');
        x1.drawImage(im, 0, im.naturalHeight * 0.125, im.naturalWidth, im.naturalHeight * 0.75, 0, 0, 1, 1);
        const d = x1.getImageData(0, 0, 1, 1).data; avgCol[i] = [d[0] / 255, d[1] / 255, d[2] / 255];
      } catch (e) { console.warn('[magic-cinema] thumb', e); }
    };
    im.src = `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`;
    imgs.push(im);
    });
  }
  loadThumbs();

  // ------- состояние мира
  const st = { hand: -1, proj: -1, curT: 0, curO: 0, doorT: 0, doorA: 0, hallLight: true, seat: null, house: 1, msg: '', msgT: 0 };
  // двери зала — две отдельные створки (2026-12-12): каждая подсвечивается и открывается сама, в любую сторону — от игрока
  // (стоишь в фойе — толкаешь в зал, стоишь в зале — в фойе). a: 0…1 открытость, t: цель, dir: +1 в зал / −1 в фойе.
  // Створка 0 — на петлях x = −2 (закрывает x −2…0), створка 1 — на x = +2. Угол со знаком: s = dir·a·1.75 (рад).
  const doors = [{ i: 0, a: 0, t: 0, dir: 1 }, { i: 1, a: 0, t: 0, dir: 1 }];
  for (const d of doors) d.it = addInter(d.i ? [0, 0, 59.8] : [-2, 0, 59.8], d.i ? [2, 3.2, 60.8] : [0, 3.2, 60.8], 'door', d);
  const doorM = (d) => d.i ? m4.chain(m4.T(2, 0, 60.3), m4.ry(d.dir * d.a * 1.75), m4.S(-1, 1, 1)) : m4.chain(m4.T(-2, 0, 60.3), m4.ry(-d.dir * d.a * 1.75));
  const doorShut = (d) => d.a < 0.6;
  const doorBlocks = () => doors.filter(doorShut).map((d) => (d.i ? { x0: 0, z0: 60, x1: 2, z1: 60.6 } : { x0: -2, z0: 60, x1: 0, z1: 60.6 }));
  function consoleState() {
    if (st.proj >= 0) {
      const v = vids[st.proj];
      drawConsole([['ПРОЕКТОР: ЗАРЯЖЕН', true], [v.title, false], [(userPause ? '> ПАУЗА' : '> ИДЁТ ПОКАЗ') + (st.curT ? ' · ЗАНАВЕС ОТКРЫТ' : ' · ЗАНАВЕС ЗАКРЫТ'), false]]);
    } else drawConsole([['ПРОЕКТОР ГОТОВ', true], ['> ВСТАВЬТЕ ДИСК', false], ['диски — в галереях', false]], '#ffb040');
  }
  consoleState();

  // == SECTION: video ==
  // ------- видео: плеер самой страницы YouTube (см. pagePlayer); кадры его <video> идут в текстуру экрана
  let soundOn = false, masterVol = 0, volT = 0;              // по умолчанию звук выключен и громкость 0
  try { soundOn = localStorage.getItem('elx-cinema-sound') === '1'; const mv = parseFloat(localStorage.getItem('elx-cinema-vol')); if (mv >= 0 && mv <= 1) masterVol = mv; } catch (_) {}
  function changeVol(dv) {
    masterVol = Math.round(clamp(masterVol + dv, 0, 1) * 20) / 20; volT = 2;
    try { localStorage.setItem('elx-cinema-vol', String(masterVol)); } catch (_) {}
    if (!soundOn && dv > 0) toggleSound();
  }
  function toggleSound() {
    soundOn = !soundOn; try { localStorage.setItem('elx-cinema-sound', soundOn ? '1' : '0'); } catch (_) {}
    applyAudio();
    say(soundOn ? 'Звук включён' : 'Звук выключен', 2.5);
  }
  // Плеер YouTube сам сохраняет громкость / mute / качество в localStorage/sessionStorage (yt-player-*), а это общие
  // настройки пользователя. Поэтому: управляем только через API плеера (playVideo/pauseVideo/mute/unMute/setVolume),
  // а не через сам <video> (иначе плеер и мы перещёлкиваем mute друг у друга); настройки yt-player-* снимаем перед
  // показом и возвращаем после; по окончании фильма плеер останавливаем, чтобы автоплей не увёл его дальше.
  const YT_PREF = /^yt-player-/;
  let ytSnap = null;
  function snapYtPrefs() {
    if (ytSnap) return;
    ytSnap = [];
    for (const get of [() => localStorage, () => sessionStorage]) {
      try { const s = get(), m = new Map(); for (let k = 0; k < s.length; k++) { const key = s.key(k); if (YT_PREF.test(key)) m.set(key, s.getItem(key)); } ytSnap.push([s, m]); } catch (_) {}
    }
  }
  function restoreYtPrefs(snap) {
    for (const [s, m] of snap || []) {
      try {
        const keys = []; for (let k = 0; k < s.length; k++) { const key = s.key(k); if (YT_PREF.test(key)) keys.push(key); }
        keys.forEach((key) => { if (!m.has(key)) s.removeItem(key); });
        m.forEach((val, key) => { if (s.getItem(key) !== val) s.setItem(key, val); });
      } catch (_) {}
    }
  }
  let discAng = 0, discT0 = -1;   // угол диска в проекторе (крутится только при показе)
  let stallT = -1, stallAt = 0;
  let adopted = null;                                      // {muted, vol}: the page's own /watch video taken over as the film (SECTION: adopt)
  let pageSnd = null;                                      // the same record, kept after the film ends / a restart: leaving still gives the page its sound back
  let qPref = null;                                        // the player's quality preference before we pinned hd1080 (restored on unload)
  let prime = 0;                                           // performance.now() while a disc waits on its first frame: play muted, pause as soon as it shows (no sound, no autostart)
  let vfcEl = null, vfcId = 0, vfcDirty = true, vfcAt = 0, upAt = 0;   // requestVideoFrameCallback: «видео показало новый кадр» → pumpVideo заливает текстуру
  let mp = null;                                           // #movie_player вложенной страницы (API плеера)
  // with the film acoustics graph (SECTION: film-acoustics) the distance / walls are its job: the player's volume is just the knob
  const filmOkSafe = () => { try { return filmGraphOk(); } catch (_) { return false; } };   // defined further down (TDZ-safe)
  const zoneVol = () => masterVol * (filmOkSafe() ? 1 : cam.z > 60.6 ? 1 : cam.z > 47.5 ? 0.4 : 0.08);
  function applyAudio() {
    if (!mp || typeof mp.isMuted !== 'function') return;
    try {
      if (!soundOn || prime) { if (!mp.isMuted()) mp.mute(); return; }   // prime: диск ждёт первого кадра — тихо
      if (mp.isMuted()) mp.unMute();
      const want = Math.round(zoneVol() * 100);
      if (Math.abs(mp.getVolume() - want) >= 1) mp.setVolume(want);
    } catch (_) {}
  }
  let showT = 0, ifr = null, vid = null, userPause = false, findT = 0, vidW = 16, vidH = 9, lastVT = -1, vidHas = false, avgT = 0, playAt = 0;
  const vidAvg = [1, 1, 1];
  const vtex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, vtex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  // мипмапы: верхние уровни = уменьшенная копия кадра для луча проектора (без чтения кадра в CPU)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.generateMipmap(gl.TEXTURE_2D);
  const avgCv = document.createElement('canvas'); avgCv.width = 16; avgCv.height = 9;
  const scrTgt = new Float32Array(36), scrL = new Float32Array(36);   // 4×3 зоны кадра, линейный цвет: цель и сглаженное
  const SRGB = Float32Array.from({ length: 256 }, (_, i) => Math.pow(i / 255, 2.2));
  let zoneVT = -1;
  const avgCtx = avgCv.getContext('2d', { willReadFrequently: true });
  const zr = { fbo: null, pbo: null, fence: null, w: 0, h: 0, buf: null };   // асинхронное чтение зон света экрана (pumpVideo)

  // == SECTION: film-acoustics == (asked 2026-12-12: «эхо по кинозалу от видео + с закрытыми дверьми меняется акустика … эхо
  // реалистичное, звук слышно с разных сторон, если так идёт акустика»). The film's own <video> (the page's YouTube player) is
  // routed through Web Audio (createMediaElementSource — the standard way to process a media element):
  //   direct: HRTF PannerNode at the screen (inside the hall) or at the hall doors (outside: the sound comes from the doorway),
  //           then a low-pass = wall / door occlusion;
  //   reverb: ConvolverNode with a synthesized stereo hall impulse (early reflections + exponential tail, T60 ≈ 1.7 s);
  //   the listener follows the camera every frame (position + orientation), so turning the head moves the sound.
  // Closed doors: outside — quiet and muffled (strong low-pass, little reverb); inside — a bit more reverb (the energy stays in).
  // A media element can be connected to ONE graph for its whole life, so the graph lives on window (survives closing / hot swaps)
  // and, with the scene closed, a plain bypass (gain 1, nothing else) keeps the page's sound exactly as before.
  function filmGraph(v) {
    const G = window.__elxFilmAudio || (window.__elxFilmAudio = { ac: null, els: new WeakMap() });
    if (!v) return null;
    let g = G.els.get(v);
    if (g) { if (G.ac.state !== 'running') G.ac.resume().catch(() => {}); return g; }
    try {
      if (!G.ac) {
        G.ac = new AudioContext();
        const wake = () => { if (G.ac.state !== 'running') G.ac.resume().catch(() => {}); };   // never leave the page's video silent
        document.addEventListener('pointerdown', wake, true); document.addEventListener('keydown', wake, true);
      }
      const ac = G.ac, src = ac.createMediaElementSource(v);
      const bypass = ac.createGain(), direct = ac.createGain(), occl = ac.createBiquadFilter(), conv = ac.createConvolver(),
        wet = ac.createGain(), wetLP = ac.createBiquadFilter(), out = ac.createGain();
      // stereo: the film's LEFT channel plays from the left speaker, RIGHT from the right one (each its own HRTF panner);
      // a mono video is upmixed (explicit 2 channels, 'speakers') so both speakers play it
      const mkPan = () => new PannerNode(ac, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 7, rolloffFactor: 0.8, maxDistance: 120 });
      const panL = mkPan(), panR = mkPan();
      const up = new GainNode(ac, { channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers' });
      const split = ac.createChannelSplitter(2);
      occl.type = 'lowpass'; occl.frequency.value = 20000; occl.Q.value = 0.5;
      wetLP.type = 'lowpass'; wetLP.frequency.value = 9000;
      // impulse: 2 decorrelated channels, a few early reflections (walls ~6–20 m away), then a dense exponential tail
      const sr = ac.sampleRate, len = Math.floor(sr * 2.2), ir = ac.createBuffer(2, len, sr), T60 = 1.7;
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const t = i / sr; lp += (Math.random() * 2 - 1 - lp) * (0.55 - 0.35 * Math.min(1, t / 1.2));   // tail gets darker
          d[i] = t < 0.012 ? 0 : lp * Math.exp(-6.91 * t / T60) * 0.6;
        }
        for (const [ms, a] of [[19, 0.5], [31, 0.38], [47, 0.3], [63, 0.24], [86, 0.18], [112, 0.13]]) {
          const k = Math.floor((ms + (ch ? 3.7 : 0)) * sr / 1000); if (k < len) d[k] += (ch ? -a : a);
        }
      }
      conv.buffer = ir;
      src.connect(bypass); bypass.connect(out);
      src.connect(direct); direct.connect(up); up.connect(split);
      split.connect(panL, 0); split.connect(panR, 1); panL.connect(occl); panR.connect(occl); occl.connect(out);
      src.connect(conv); conv.connect(wetLP); wetLP.connect(wet); wet.connect(out);
      out.connect(ac.destination);
      bypass.gain.value = 1; direct.gain.value = 0; wet.gain.value = 0;
      g = { ac, bypass, direct, occl, wet, wetLP, panL, panR };
      G.els.set(v, g);
      return g;
    } catch (e) { console.warn('[magic-cinema] acoustics off', e); return null; }
  }
  let filmG = null;
  const filmGraphOk = () => !!(filmG && vid && window.__elxFilmAudio && window.__elxFilmAudio.els.get(vid) === filmG);
  function filmNeutral(g) {   // the scene is not using this video: the page sounds exactly as without us
    if (!g) return; const t = g.ac.currentTime;
    g.bypass.gain.setTargetAtTime(1, t, 0.05); g.direct.gain.setTargetAtTime(0, t, 0.05); g.wet.gain.setTargetAtTime(0, t, 0.05);
  }
  function filmSound() {
    if (!vid) { if (filmG) { filmNeutral(filmG); filmG = null; } return; }
    const g = filmGraph(vid);
    if (g !== filmG) { if (filmG) filmNeutral(filmG); filmG = g; }
    if (!g) return;
    const ac = g.ac, t = ac.currentTime, k = 0.12;
    const e = eyePos(), f = fwd(), L = ac.listener;
    if (L.positionX) {
      L.positionX.setTargetAtTime(e[0], t, 0.03); L.positionY.setTargetAtTime(e[1], t, 0.03); L.positionZ.setTargetAtTime(e[2], t, 0.03);
      L.forwardX.setTargetAtTime(f[0], t, 0.03); L.forwardY.setTargetAtTime(f[1], t, 0.03); L.forwardZ.setTargetAtTime(f[2], t, 0.03);
      L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else { L.setPosition(e[0], e[1], e[2]); L.setOrientation(f[0], f[1], f[2], 0, 1, 0); }
    const inHall = cam.z > 60.6, open = clamp(st.doorA, 0, 1);
    // the sources: the two speakers by the screen inside (left = +x); outside — the two halves of the doorway
    const put = (pn, x, y, z) => { pn.positionX.setTargetAtTime(x, t, 0.08); pn.positionY.setTargetAtTime(y, t, 0.08); pn.positionZ.setTargetAtTime(z, t, 0.08); };
    if (inHall) { put(g.panL, SPK.x, SPK.y + 2.4, SPK.z0); put(g.panR, -SPK.x, SPK.y + 2.4, SPK.z0); }
    else { put(g.panL, 1.4, 1.6, 60.3); put(g.panR, -1.4, 1.6, 60.3); }
    const mix = (a, b, x) => a + (b - a) * x;
    let dir, cut, wv, wcut;
    if (inHall) { dir = 1; cut = 18000; wv = mix(0.34, 0.26, open); wcut = 8000; }
    else {
      const far = clamp((60.6 - cam.z) / 14, 0, 1);         // foyer → galleries: farther from the doors
      dir = mix(0.1, 0.75, open) * mix(1, 0.45, far);
      cut = mix(450, 5200, open) * mix(1, 0.55, far);
      wv = mix(0.07, 0.3, open) * mix(1, 0.6, far);
      wcut = mix(380, 3500, open);
    }
    g.bypass.gain.setTargetAtTime(0, t, 0.05);
    g.direct.gain.setTargetAtTime(dir, t, k); g.occl.frequency.setTargetAtTime(cut, t, k);
    g.wet.gain.setTargetAtTime(wv, t, k); g.wetLP.frequency.setTargetAtTime(wcut, t, k);
  }
  undo.push(() => { if (filmG) filmNeutral(filmG); filmG = null; });
  // Источник кадров — собственный плеер страницы YouTube (#movie_player — плеер /watch, на главной он простаивает;
  // запасной — inline-preview-player, но его перехватывает менеджер превью). Раньше брали /watch в скрытом same-origin iframe, но второе приложение
  // YouTube в той же вкладке роняет её («Aw, Snap! STATUS_BREAKPOINT») через 1–6 с после старта видео в видимой
  // вкладке — воспроизводится и без сцены, с голым фреймом. Плеер страницы — штатный путь: второго приложения нет.
  const pagePlayer = () => ['movie_player', 'inline-preview-player'].map((id) => document.getElementById(id))
    .find((p) => p && typeof p.loadVideoById === 'function' && typeof p.getPlayerState === 'function') || null;
  const findVideo = (p) => { try { return p.querySelector('video'); } catch (_) { return null; } };
  function loadVideo(i, paused) {                          // paused: показать первый кадр и ждать на паузе (диск в проекторе, «в начало»)
    unloadVideo();
    const p = pagePlayer();
    if (!p) { say('Проектор не нашёл плеер YouTube на этой странице — откройте главную YouTube и вставьте диск снова', 8); return; }
    snapYtPrefs();
    document.querySelectorAll('video').forEach((v) => { try { if (!v.paused && !p.contains(v)) v.pause(); } catch (_) {} });
    ifr = mp = p;                                          // ifr — «показ заряжен» (здесь это плеер страницы, его не удаляем)
    showT = 0;
    userPause = !!paused; prime = paused ? performance.now() : 0; vidHas = false; lastVT = -1;
    try {
      p.mute();                                            // звук включается только по M (applyAudio)
      p.loadVideoById(vids[i].id);
      // экран сцены пикселизован — 480p хватает; меньше декодер и копирование кадра в текстуру (настройка вернётся в unloadVideo)
      pinQuality(p);                                       // экран теперь в полном разрешении (2026-12-12) — нужен чёткий кадр
    } catch (e) { say('Видео не запустилось — попробуйте другой диск', 6); console.warn('[magic-cinema] load', e); return; }
    let tries = 0;
    findT = setInterval(() => {
      if (mp !== p) { clearInterval(findT); return; }
      if (++tries > 120) { clearInterval(findT); say('Видео не запустилось — попробуйте другой диск', 6); return; }
      const v = findVideo(p); if (!v) return;
      clearInterval(findT); vid = v; lastVT = -1;
      applyAudio();
      syncVideo();
    }, 250);
  }
  const syncT = setInterval(() => { if (!disposed) syncVideo(); }, 400);   // и в фоне (rAF во вкладке-фоне стоит)
  undo.push(() => clearInterval(syncT));
  function pinQuality(p) {                                 // hd1080; the earlier preference (getPreferredQuality: 'auto' or a pinned level) is kept for unpinQuality
    try {
      if (qPref === null) { const q = p.getPreferredQuality ? p.getPreferredQuality() : 'auto'; qPref = typeof q === 'string' && q ? q : 'auto'; }
      if (p.setPlaybackQualityRange) p.setPlaybackQualityRange('hd1080', 'hd1080');
    } catch (_) {}
  }
  function unpinQuality() {                                // before restoreYtPrefs: the call rewrites yt-player-quality, which the snapshot then puts back
    if (qPref === null) return;
    const q = qPref; qPref = null;
    try { if (mp && mp.setPlaybackQualityRange) mp.setPlaybackQualityRange(q, q); } catch (_) {}
  }
  function giveSound(a) { try { if (mp && a) { mp.setVolume(a.vol); if (a.muted) mp.mute(); else mp.unMute(); } } catch (_) {} }   // volume first: it is the page's own, even if it was muted
  function stopFrames() {                                  // rVFC of the old <video> is cancelled (element changed / film unloaded)
    if (vfcEl && vfcId) { try { vfcEl.cancelVideoFrameCallback(vfcId); } catch (_) {} }
    vfcEl = null; vfcId = 0;
  }
  function watchFrames(v) {                                // MDN pattern: the callback marks «new frame» and re-registers itself
    stopFrames(); vfcDirty = true; vfcAt = performance.now();
    if (!v || !v.requestVideoFrameCallback) return;        // no support: pumpVideo keeps the old per-currentTime upload
    vfcEl = v;
    const cb = () => { vfcDirty = true; vfcAt = performance.now(); if (vfcEl === v) vfcId = v.requestVideoFrameCallback(cb); };
    vfcId = v.requestVideoFrameCallback(cb);
  }
  function unloadVideo(ended) {
    clearInterval(findT); stopFrames(); prime = 0;
    if (adopted) {                                         // the user's own /watch video (SECTION: adopt): leave it as it is, give its sound back
      const a = adopted; adopted = null;
      giveSound(a);
      // фильм кончился: YouTube через ~8 с сам включил бы «следующее» (смена URL) — stopVideo отменяет автопереход (проверено на /watch); при выходе плеер не трогаем
      if (ended) { try { if (mp && mp.stopVideo) mp.stopVideo(); } catch (_) {} }
      unpinQuality();
      vid = null; mp = null; ifr = null; vidHas = false;
      if (ytSnap) { const snap = ytSnap; ytSnap = null; restoreYtPrefs(snap); setTimeout(() => restoreYtPrefs(snap), 400); }
      return;
    }
    try { if (mp && mp.stopVideo) mp.stopVideo(); else if (vid) vid.pause(); } catch (_) {}
    if (pageSnd) giveSound(pageSnd); else try { if (mp && mp.mute) mp.mute(); } catch (_) {}   // превью главной и так беззвучные; плееру /watch — его звук
    unpinQuality();
    vid = null; mp = null; ifr = null; vidHas = false;
    if (ytSnap) { const snap = ytSnap; ytSnap = null; restoreYtPrefs(snap); setTimeout(() => restoreYtPrefs(snap), 400); }
  }
  function endVideo() {                                    // фильм кончился: оставляем последний кадр, плеер останавливаем (иначе автоплей)
    const keep = vidHas; unloadVideo(true); vidHas = keep;
    userPause = true; consoleState(); say('Фильм окончен — «В начало» на пульте: смотреть заново', 5);
  }
  function syncVideo() {
    if (!ifr) return;
    if (vid && !vid.isConnected) { vid = findVideo(ifr); lastVT = -1; }
    if (!vid || !mp) return;
    let s = -1; try { s = mp.getPlayerState(); } catch (_) {}
    if (s === 0) { endVideo(); return; }
    // плеер страницы мог перехватить сам YouTube (превью, переход) — возвращаем свой фильм
    const want_id = st.proj >= 0 && vids[st.proj] ? vids[st.proj].id : '';
    let cur = ''; try { const vd = mp.getVideoData && mp.getVideoData(); cur = (vd && vd.video_id) || ''; } catch (_) {}
    if (want_id && cur && cur !== want_id && performance.now() - playAt > 3000) {
      playAt = performance.now(); try { mp.mute(); mp.loadVideoById(want_id, showT); } catch (_) {} return;
    }
    if (cur === want_id && vid.currentTime > 0) showT = vid.currentTime;   // где остановились — для возврата
    const now = performance.now();                         // занавес на воспроизведение не влияет — только пауза
    const want = !userPause && !document.hidden;           // вкладка в фоне — фильм ждёт (не жжём декодер и память)
    if (prime && (!userPause || now - prime > 10000)) prime = 0;   // пуск раньше первого кадра / кадр не пришёл — обычная логика
    if (prime) { if (s === 1 && vid.readyState >= 2) { prime = 0; try { mp.pauseVideo(); } catch (_) {} } }   // первый кадр есть (звук был выключен) — на паузу; pauseVideo пока грузится ломает загрузку (-1)
    else if (want && s !== 1 && s !== 3 && now - playAt > 1200) { playAt = now; try { mp.playVideo(); } catch (_) {} }
    else if (want && s === 3) {                            // stuck «buffering» without progress (seen on a /watch page after a reload): nudge it
      if (vid.currentTime !== stallT) { stallT = vid.currentTime; stallAt = now; }
      else if (now - stallAt > 4000) { stallAt = now; try { mp.playVideo(); mp.seekTo(mp.getCurrentTime(), true); } catch (_) {} }
    }
    else if (!want && (s === 1 || s === 3)) { try { mp.pauseVideo(); } catch (_) {} }
    applyAudio();                                          // звук по умолчанию выключен (M / кнопка у проектора)
  }
  function pumpVideo(t) {
    if (!vid || vid.readyState < 2 || cam.z < 47.5) return;
    const vt = vid.currentTime, nowP = performance.now();
    let up = vt !== lastVT;
    if (vid.requestVideoFrameCallback) {                   // заливаем только когда видео показало новый кадр (а не каждый кадр экрана: 165 Гц × 1080p)
      if (vid !== vfcEl) watchFrames(vid);
      up = !vidHas || vfcDirty || (up && nowP - Math.max(vfcAt, upAt) > 250);   // страховка: колбэков нет, а время идёт — картинка не замёрзнет
    }
    if (up) {
      vfcDirty = false; upAt = nowP;
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, vtex);
      try {
        const w = vid.videoWidth || 16, h = vid.videoHeight || 9;
        // одна и та же текстура: память переразмечаем только при смене размера кадра, дальше — texSubImage2D
        if (!vidHas || w !== vidW || h !== vidH) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, vid);
        else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, vid);
        gl.generateMipmap(gl.TEXTURE_2D);
        vidW = w; vidH = h; vidHas = true;
      } catch (e) { vidHas = false; }
      lastVT = vt;
      gl.activeTexture(gl.TEXTURE0);
    }
    // зоны света экрана (~12 раз/с): раньше кадр рисовался в 2D-canvas и читался getImageData — это синхронно тянет
    // ВЕСЬ кадр видео с GPU в память (на 1080p — заметная просадка FPS, 2026-12-12). Теперь читаем крошечный мип-уровень
    // уже загруженной текстуры (~16×9) асинхронно: readPixels в PIXEL_PACK_BUFFER + fenceSync, данные забираем кадром позже.
    if (zr.fence) {
      const stt = gl.clientWaitSync(zr.fence, 0, 0);
      if (stt !== gl.TIMEOUT_EXPIRED && stt !== gl.WAIT_FAILED) {
        gl.deleteSync(zr.fence); zr.fence = null;
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, zr.pbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, zr.buf, 0, zr.w * zr.h * 4); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        const d = zr.buf, rw = zr.w, rh = zr.h, cnt = new Float32Array(12);
        scrTgt.fill(0); let r = 0, g = 0, b = 0;
        for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
          const o = (y * rw + x) * 4, zi = Math.min(2, Math.floor(y * 3 / rh)) * 4 + Math.min(3, Math.floor(x * 4 / rw)), z = zi * 3;   // без FLIP_Y: строка 0 — верх кадра, как было с getImageData
          r += d[o]; g += d[o + 1]; b += d[o + 2]; cnt[zi]++;
          scrTgt[z] += SRGB[d[o]]; scrTgt[z + 1] += SRGB[d[o + 1]]; scrTgt[z + 2] += SRGB[d[o + 2]];
        }
        for (let k = 0; k < 12; k++) { const c = cnt[k] || 1; scrTgt[k * 3] /= c; scrTgt[k * 3 + 1] /= c; scrTgt[k * 3 + 2] /= c; }
        const n = rw * rh || 1; vidAvg[0] = r / n / 255; vidAvg[1] = g / n / 255; vidAvg[2] = b / n / 255;
      }
    } else if (vidHas && vt !== zoneVT && t - avgT > 0.08) {
      avgT = t; zoneVT = vt;
      try {
        const L = Math.max(0, Math.ceil(Math.log2(Math.max(vidW / 16, vidH / 9, 1)))), w = Math.max(1, vidW >> L), h = Math.max(1, vidH >> L);
        if (!zr.fbo) { zr.fbo = gl.createFramebuffer(); zr.pbo = gl.createBuffer(); }
        if (zr.w !== w || zr.h !== h) { zr.w = w; zr.h = h; zr.buf = new Uint8Array(w * h * 4); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, zr.pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, w * h * 4, gl.STREAM_READ); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); }
        const prev = gl.getParameter(gl.FRAMEBUFFER_BINDING);
        gl.bindFramebuffer(gl.FRAMEBUFFER, zr.fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, vtex, L);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, zr.pbo);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
          zr.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, prev);
      } catch (_) {}
    }
  }
  // свет экрана по времени: сглаживание ~0.1 с (без мерцания); пауза — застывший кадр светит тускло; нет кадра — тьма
  function stepScreenLight(dt) {
    const show = st.proj >= 0 && vidHas ? (vid && !vid.paused && !userPause ? 1 : 0.35) : 0;
    const a = 1 - Math.exp(-dt / 0.1);
    for (let k = 0; k < 36; k++) scrL[k] += (scrTgt[k] * show - scrL[k]) * a;
  }

  // ------- игрок
  const cam = { x: 0, feet: 0, z: 2.6, yaw: 0, pitch: -0.04, vy: 0, step: 0 };
  const EYE = 1.62, R = 0.3;
  const keys = new Set();
  let locked = false, dragging = false, walk = 0;
  const say = (m, sec = 4) => { st.msg = m; st.msgT = sec; };
  // Keys typed into the Elitra console (or any page field outside the scene) belong to it, not to the game (asked 2026-12-12:
  // «консоль поверх игры … печатал — персонаж не бегал, ввод шёл в консоль»): such events are left alone (no preventDefault /
  // stopPropagation, no movement). The scene's own library terminal is handled by the libOpen branch.
  const UI_SEL = '#elitra-root, .ec-pagehost, #elitra-fsdlg, #elitra-drag';
  const isField = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || ''));
  const notGame = (e) => {
    const t = (e.composedPath && e.composedPath()[0]) || e.target;
    if (!t || t === window || t === document || !t.closest) return false;
    if (libEl && libEl.contains(t)) return false;
    return !!t.closest(UI_SEL) || (isField(t) && !ui.root.contains(t));
  };
  on(window, 'keydown', (e) => {
    if (notGame(e)) return;
    if (e.code === 'BracketRight' && !e.ctrlKey && !e.metaKey && !e.altKey) {   // ] — выйти из кинотеатра сразу (2026-12-12), как дверь «ВЫХОД»
      e.preventDefault(); e.stopPropagation();
      if (!e.repeat && hooks.onEsc) { if (st.vfull) setVFull(false); setTimeout(() => hooks.onEsc(), 0); }
      return;
    }
    if (st.vfull) {                                          // фулскрин YouTube: все клавиши — плееру (пробел, стрелки, …), кроме F и E
      if (e.ctrlKey || e.metaKey || e.altKey || (e.code !== 'KeyF' && e.code !== 'KeyE' && e.code !== 'Escape')) return;
      e.preventDefault(); e.stopPropagation(); if (e.repeat) return;
      if (e.code === 'KeyE') use(); else setVFull(false);   // F / Esc — назад в зал, E — назад и встать
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key)) return;
    if (libOpen) {
      if (e.code === 'Escape') { e.preventDefault(); e.stopPropagation(); closeLib(); return; }
      if (libEl && libEl.contains(e.target)) return;          // печать в поле терминала
      e.stopPropagation(); return;
    }
    if (e.code === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      return;   // Esc в игре ничего не делает (2026-12-12): игра всегда во весь экран, выход — только через дверь «ВЫХОД»
    }
    e.preventDefault(); e.stopPropagation();
    if (e.repeat) return;
    if (e.code === 'KeyF') {                               // F сидя в кресле — фильм во весь экран / обратно (2026-12-12)
      if (st.vfull) setVFull(false);
      else if (st.seat) { if (vidHas && st.proj >= 0) setVFull(true); else say('Фильм не идёт — нечего разворачивать', 3); }
      return;
    }
    if (st.seat && /^Arrow(Left|Right|Up|Down)$/.test(e.code)) {   // сидя в кресле, как на YouTube: ←/→ — перемотка ±5 с, ↑/↓ — громкость ±5% (2026-12-12)
      if (e.code === 'ArrowUp' || e.code === 'ArrowDown') { changeVol(e.code === 'ArrowUp' ? 0.05 : -0.05); return; }
      if (st.proj < 0 || !ifr) return;
      try {
        const cur = vid ? vid.currentTime : mp && mp.getCurrentTime ? mp.getCurrentTime() : 0;
        const dur = vid && isFinite(vid.duration) ? vid.duration : mp && mp.getDuration ? mp.getDuration() : 1e9;
        const to = clamp(cur + (e.code === 'ArrowLeft' ? -5 : 5), 0, Math.max(0, dur - 0.5));
        if (vid) vid.currentTime = to; else if (mp && mp.seekTo) mp.seekTo(to, true);
        say(`${e.code === 'ArrowLeft' ? '« −5 с' : '+5 с »'}  ${Math.floor(to / 60)}:${String(Math.floor(to % 60)).padStart(2, '0')}`, 1.5);
      } catch (_) {}
      return;
    }
    if (st.seat && e.code === 'KeyM') {                    // M сидя в кресле — звук фильма выкл/вкл, как на YouTube (asked 2026-12-12)
      if (!soundOn && masterVol === 0) changeVol(0.25);    // громкость была на нуле — включаем сразу слышимым (changeVol сам включит звук)
      else toggleSound();
      return;
    }
    keys.add(e.code);
    if (e.code === 'KeyE') use();
    // only WASD, Space, E, Ctrl, Shift + the mouse (asked 2026-12-12); curtain / pause / sound / volume / seek are the in-world
    // lever, console keys and knobs
    else if (e.code === 'Space') { if (st.seat) { togglePause(); } else jumpQueued = true; }
  }, true);
  on(window, 'keyup', (e) => { keys.delete(e.code); if (st.vfull || notGame(e) || (libOpen && libEl && libEl.contains(e.target))) return; if (!(e.ctrlKey || e.metaKey || e.altKey) && e.code !== 'Escape') { e.preventDefault(); e.stopPropagation(); } }, true);
  on(window, 'blur', () => keys.clear());
  const look = (dx, dy) => { cam.yaw -= dx * 0.0022; cam.pitch = clamp(cam.pitch - dy * 0.0022, -1.45, 1.45); };
  // no «cursor visible, drag to look» mode any more (asked 2026-12-12): a click without the lock just grabs the mouse again
  on(canvas, 'mousedown', (e) => { if (e.button === 0) { if (locked) { if (st.hand >= 0 && !st.seat) releaseDisc(9); else use(); } else lockMouse(); } });
  on(window, 'mouseup', () => { dragging = false; });
  // Mouse look without jumps (asked 2026-12-12): raw mouse input (requestPointerLock({unadjustedMovement: true}), Chrome 88+,
  // web.dev «disable mouse acceleration»; falls back to the plain lock), the stale first deltas right after the lock / drag start
  // are dropped, and a single delta far above the recent ones (a browser glitch, not a real flick) is ignored.
  let skipMoves = 0, avgMove = 8;
  on(window, 'mousemove', (e) => {
    if (!(locked || dragging)) return;
    const dx = e.movementX || 0, dy = e.movementY || 0, m = Math.hypot(dx, dy);
    if (skipMoves > 0) { skipMoves--; return; }
    if (m > 250 && m > avgMove * 12) return;
    avgMove = avgMove * 0.85 + Math.min(m, 400) * 0.15;
    look(dx, dy);
  });
  const lockMouse = () => {
    if (document.pointerLockElement === canvas) return;
    const plain = () => { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (_) {} };
    try {
      const r = canvas.requestPointerLock({ unadjustedMovement: true });
      if (r && r.catch) r.catch((err) => { if (err && err.name === 'NotSupportedError') plain(); });
    } catch (_) { plain(); }
  };
  // Ctrl+W in the game = crouch + forward, not «close the tab» (asked 2026-12-12). A page can't stop Ctrl+W normally; the
  // standard way is the Keyboard Lock API, which works only in JS-initiated fullscreen (developer.chrome.com «Keyboard Lock»):
  // the click that grabs the mouse also puts the scene full screen and locks the game keys (W/A/S/D/E/Space/Ctrl/Shift, so
  // Ctrl+W & co. come to the game). Esc is NOT locked: it leaves full screen / the mouse as usual. Without fullscreen (refused,
  // old browser) a «leave the page?» guard stays while a movement key is held with Ctrl.
  // Escape is locked too: Esc with the Elitra menu open only closes the menu (the console's own handler stops it), otherwise the
  // game handles it (frees the mouse and leaves fullscreen; the scene itself closes only through the «ВЫХОД» door at the start).
  const GAME_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'Space', 'ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'Escape'];
  const sceneRoot = canvas.parentElement;
  const goFull = () => {
    if (!sceneRoot || document.fullscreenElement === sceneRoot || !sceneRoot.requestFullscreen) return;
    sceneRoot.requestFullscreen({ navigationUI: 'hide' }).then(() => {
      try { if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock(GAME_KEYS).catch(() => {}); } catch (_) {}
      if (document.pointerLockElement !== canvas) lockMouse();   // the fullscreen switch may drop the lock
    }).catch(() => {});
  };
  on(canvas, 'click', () => lockMouse());
  // fullscreen is F11 only, not a click (asked 2026-12-12): F11 keydown is a user gesture, its default (the browser's own
  // fullscreen) is cancelled and the scene goes element-fullscreen instead (needed for the Keyboard Lock: Ctrl+W in the game);
  // F11 again / Esc leaves it (Chrome may keep F11 to itself while fullscreen — Esc always works)
  on(window, 'keydown', (e) => {
    if (e.key !== 'F11' || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault(); e.stopPropagation();
    if (document.fullscreenElement !== sceneRoot) goFull();   // F11 doesn't leave the game's fullscreen (2026-12-12); only brings it back
  }, true);
  // The game always has the mouse (asked 2026-12-12: «если игра запущена я всегда управляю камерой, кроме когда открыто ПКМ-меню,
  // промпт или консоль»). Free cursor only while an Elitra menu / prompt / drawing / region pick (.ecr .ecm .ecz [data-ec-draw]),
  // the console window (.elitra-win shown), the library terminal or another page field has it; when they close, the lock comes back.
  // Pointer Lock without a user gesture is allowed after the page itself released it (exitPointerLock) — the menu / console case;
  // after the browser dropped it (Esc without the keyboard lock) the next click / key press takes it back.
  const consoleOpen = () => { const w = document.querySelector('.elitra-win'); return !!(w && w.getClientRects().length); };
  // the console only blocks while it has the focus (typing in it), not just by being shown (2026-12-12: «как только в кинотеатр входишь — сразу управляешь камерой»)
  const uiBlocked = () => libOpen || !!st.vfull || !!document.querySelector('.ecr, .ecm, .ecz, [data-ec-draw]') || consoleOpen() || (() => {
    const a = document.activeElement; return !!(a && a !== document.body && !ui.root.contains(a) && (isField(a) || (a.closest && a.closest(UI_SEL))));
  })();
  let holdLock = 0, lastTry = 0;   // holdLock: a right click was just pressed (its menu is about to open)
  const wantLock = () => !locked && !document.hidden && document.hasFocus() && performance.now() > holdLock && !uiBlocked();
  const relockTimer = setInterval(() => {
    if (!wantLock() || performance.now() - lastTry < 700) return;
    lastTry = performance.now(); lockMouse();
  }, 150);
  undo.push(() => clearInterval(relockTimer));
  // entering the cinema = full screen + the camera at once (2026-12-12): the «магия» click is still a fresh user gesture here.
  // If the browser takes the fullscreen away (holding Esc 2 s — a page can't forbid that), the next click / key brings it back.
  // an open console would keep the cursor free (asked: «курсор доступен, когда открыта консоль»), so entering folds it (right Ctrl opens it again)
  setTimeout(() => {
    if (consoleOpen()) document.dispatchEvent(new CustomEvent('elitra-console-toggle'));
    goFull(); setTimeout(() => { if (wantLock()) { lastTry = performance.now(); lockMouse(); } }, 80);
  }, 0);
  on(window, 'pointerdown', (e) => {   // any press (a real user gesture) while the game should have the mouse: take it back
    if (e.button === 2) return;
    const t = e.target; if (t && t.closest && t.closest(UI_SEL)) return;
    if (document.fullscreenElement !== sceneRoot && !uiBlocked() && !vfLeaving) goFull();
    if (wantLock()) { lastTry = performance.now(); lockMouse(); }
  }, true);
  on(window, 'keydown', (e) => {
    if (notGame(e) || e.code === 'Escape' || e.key === 'F11') return;
    if (document.fullscreenElement !== sceneRoot && !uiBlocked() && !vfLeaving) goFull();   // vfLeaving: идёт выход из фулскрина плеера — фулскрин сцены вернёт setVFull
    if (wantLock()) { lastTry = performance.now(); lockMouse(); }
  }, true);

  on(window, 'beforeunload', (e) => {
    if (document.fullscreenElement === sceneRoot) return;     // keyboard-locked: Ctrl+W never gets here
    // Chrome handles Ctrl+W before the page (no keydown W reaches us), so the old «Ctrl + a move key held» check never fired:
    // while the game is open (and not keyboard-locked in F11 fullscreen) leaving the page always asks first (2026-12-12)
    e.preventDefault(); e.returnValue = '';
  });
  undo.push(() => {
    try { if (navigator.keyboard && navigator.keyboard.unlock) navigator.keyboard.unlock(); } catch (_) {}
    if (document.fullscreenElement === sceneRoot) { try { document.exitFullscreen().catch(() => {}); } catch (_) {} }
  });
  on(document, 'pointerlockchange', () => { locked = document.pointerLockElement === canvas; skipMoves = 2; avgMove = 8; });
  // the Elitra console (or another page field) took the focus — e.g. right Ctrl opened it: stop walking and free the mouse so it can be clicked
  on(document, 'focusin', (e) => {
    if (!notGame(e)) return;
    keys.clear(); dragging = false;
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  }, true);
  on(canvas, 'wheel', (e) => e.preventDefault(), { passive: false });
  on(ui.root, 'wheel', (e) => {
    const t = target(); if (!t || (t.kind !== 'volume' && t.kind !== 'sound')) return;   // колесо над колонкой — громкость ±5%
    e.preventDefault(); e.stopPropagation(); changeVol(e.deltaY < 0 ? 0.05 : -0.05);
  }, { capture: true, passive: false });
  // RMB is not a game button: it opens the Elitra menu (asked 2026-12-12). Free the mouse and stop walking so the menu can be used;
  // the contextmenu event itself is left to Elitra (its radial menu, window capture) / the browser.
  on(canvas, 'mousedown', (e) => {
    if (e.button !== 2) return;
    keys.clear(); dragging = false; holdLock = performance.now() + 600;
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  });
  undo.push(() => { if (document.pointerLockElement === canvas) document.exitPointerLock(); });

  // == SECTION: library == (источник экспонатов: лента / канал / подписки / поиск; HTML страницы → ytInitialData)
  const LIB_SRC = { page: 'С текущей страницы', home: 'Главная', channel: 'Канал', subs: 'Подписки', search: 'Поиск' };   // page — видео, что сейчас видны на странице под сценой (рекомендации, лента, плейлист), 2026-12-12
  let lib = { src: 'home', q: '' }, libOpen = false, libBusy = false, libEl = null;
  try { const sv = JSON.parse(localStorage.getItem('elx-cinema-lib') || 'null'); if (sv && LIB_SRC[sv.src]) lib = { src: sv.src, q: String(sv.q || '') }; } catch (_) {}
  const cut = (t, n) => (t.length > n ? t.slice(0, n - 1) + '…' : t);
  const libLabel = () => LIB_SRC[lib.src] + (lib.q && (lib.src === 'channel' || lib.src === 'search') ? ': ' + cut(lib.q, 24) : '');
  function libUrl(src, q) {
    if (src === 'home') return '/';
    if (src === 'subs') return '/feed/subscriptions';
    if (src === 'search') return '/results?search_query=' + encodeURIComponent(q) + '&sp=EgIQAQ%253D%253D';
    let path = '';
    q = q.trim();
    if (/^https?:\/\//i.test(q)) { try { path = new URL(q).pathname; } catch (_) { path = ''; } }
    else if (q.startsWith('/')) path = q;
    else if (/^UC[\w-]{22}$/.test(q)) path = '/channel/' + q;
    else path = '/' + (q.startsWith('@') ? q : '@' + q);
    path = path.replace(/\/(videos|featured|streams|shorts|playlists|community|about)\/?$/, '').replace(/\/$/, '');
    return path + '/videos';
  }
  function parseInitialData(html) {
    const k = html.search(/(?:var |window\[["'])ytInitialData["']?\]?\s*=\s*\{/);
    if (k < 0) return null;
    const start = html.indexOf('{', k), end = html.indexOf(';</script>', start);
    if (end < 0) return null;
    try { return JSON.parse(html.slice(start, end)); } catch (_) { return null; }
  }
  function extractVideos(data, max) {
    const out = [], seen = new Set();
    const chDef = (data.metadata && data.metadata.channelMetadataRenderer && data.metadata.channelMetadataRenderer.title) || '';
    const txt = (t) => (!t ? '' : t.simpleText || t.content || (t.runs || []).map((r) => r.text).join('') || '');
    const add = (id, title, ch) => { if (!/^[\w-]{11}$/.test(id || '') || seen.has(id) || !title) return; seen.add(id); out.push({ id, title: title.replace(/\s+/g, ' ').trim(), ch: (ch || chDef || '').trim() }); };
    const stack = [data];
    while (stack.length && out.length < max) {
      const o = stack.pop();
      if (!o || typeof o !== 'object') continue;
      if (Array.isArray(o)) { for (let i = o.length - 1; i >= 0; i--) stack.push(o[i]); continue; }
      const vr = o.videoRenderer || o.gridVideoRenderer || o.compactVideoRenderer;
      if (vr && vr.videoId) { add(vr.videoId, txt(vr.title), txt(vr.ownerText || vr.longBylineText || vr.shortBylineText)); continue; }
      const lv = o.lockupViewModel;
      if (lv && lv.contentId) {
        if (!lv.contentType || /VIDEO/.test(lv.contentType)) {
          const md = lv.metadata && lv.metadata.lockupMetadataViewModel;
          let ch = '';
          try { ch = md.metadata.contentMetadataViewModel.metadataRows[0].metadataParts[0].text.content; } catch (_) {}
          add(lv.contentId, md && md.title && md.title.content, ch);
        }
        continue;
      }
      const ks = Object.keys(o);
      for (let i = ks.length - 1; i >= 0; i--) { const v = o[ks[i]]; if (v && typeof v === 'object') stack.push(v); }
    }
    return out;
  }
  function drawLibScreen(extra) {
    ctx.clearRect(0, 0, TS, TS);
    ctx.fillStyle = '#060402'; ctx.fillRect(0, 0, TS, 256);
    ctx.fillStyle = '#ffb040'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.font = '700 30px Consolas, "Courier New", monospace'; ctx.fillText('БИБЛИОТЕКА', 26, 22);
    ctx.font = '500 24px Consolas, "Courier New", monospace';
    let y = 70;
    for (const l of wrap('> ' + libLabel(), 460, 2)) { ctx.fillText(l, 26, y); y += 32; }
    ctx.fillText(`> экспонатов: ${vids.length}`, 26, y); y += 32;
    ctx.fillStyle = '#ffd88a'; ctx.fillText(extra || '[E] сменить источник', 26, y + 8);
    ctx.fillStyle = 'rgba(0,0,0,.28)'; for (let yy = 0; yy < 256; yy += 4) ctx.fillRect(0, yy, TS, 2);
    upload(L_LIB);
  }
  function applyLibrary(list) {
    const film = st.proj >= 0 && vids[st.proj] ? vids[st.proj].id : '', cv = currentVideo();
    const readopt = !!cv && film === cv.id;               // the watched video was the film: it stays the film with the new library
    unloadVideo(); userPause = false;
    st.hand = -1; st.proj = -1; exhibits.forEach((e) => { e.where = 'stand'; dropPhys(e); });
    vids = pinCurrent(list).slice(0, NV);  // the watched video stays first on the left with any library
    for (let i = 0; i < NV; i++) { avgCol[i] = [0.6, 0.65, 0.8]; drawExhibit(i, null); }
    loadThumbs(); consoleState(); drawLibScreen();
    if (readopt) adoptWatched();
  }
  async function buildLibrary(src, q, quiet) {
    if (libBusy) return false;
    if ((src === 'channel' || src === 'search') && !q.trim()) { libStatus(src === 'channel' ? 'Введите @канал или ссылку на канал' : 'Введите поисковый запрос'); return false; }
    libBusy = true; libStatus('Собираю библиотеку…'); drawLibScreen('> загрузка…');
    let list = [];
    if (src === 'page') list = collectVideos(NV);            // с текущей страницы: без запроса в сеть, как при входе в «магию»
    else try {
      const r = await fetch(libUrl(src, q), { credentials: 'include' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = parseInitialData(await r.text());
      if (data) list = extractVideos(data, NV);
    } catch (e) { console.warn('[magic-cinema] library', e); }
    if (disposed) return false;
    if (!list.length && src === 'home') list = collectVideos(NV);
    libBusy = false;
    if (!list.length) { libStatus('Ничего не нашлось — проверьте канал или запрос'); drawLibScreen('> пусто, [E] ещё раз'); if (!quiet) say('Библиотека не собрана: видео не найдены', 4); return false; }
    lib = { src, q: q.trim() };
    try { localStorage.setItem('elx-cinema-lib', JSON.stringify(lib)); } catch (_) {}
    applyLibrary(list);
    libStatus(`Готово: ${list.length} видео в галереях`);
    if (!quiet) say(`Библиотека «${libLabel()}»: ${list.length} видео расставлены по галереям`, 5);
    return true;
  }
  function libStatus(t) { if (libEl) libEl.querySelector('.mh-lib-st').textContent = t; }
  function openLib() {
    if (libOpen) return;
    libOpen = true; keys.clear();
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    let cur = lib.src;
    const el = document.createElement('div'); el.className = 'mh-lib';
    const h = document.createElement('div'); h.className = 'mh-lib-h'; h.textContent = 'ТЕРМИНАЛ БИБЛИОТЕКИ · ВИДЕОФОНД';
    const tabs = document.createElement('div'); tabs.className = 'mh-lib-tabs';
    const inp = document.createElement('input'); inp.type = 'text'; inp.spellcheck = false;
    const row = document.createElement('div'); row.className = 'mh-lib-row';
    const go = document.createElement('button'); go.type = 'button'; go.textContent = 'Собрать библиотеку';
    const cl = document.createElement('button'); cl.type = 'button'; cl.textContent = 'Закрыть'; cl.className = 'mh-lib-x';
    const stl = document.createElement('div'); stl.className = 'mh-lib-st'; stl.textContent = `Сейчас: ${libLabel()} · ${vids.length} видео`;
    const tb = {};
    const sel = (k) => {
      cur = k; for (const kk in tb) tb[kk].classList.toggle('on', kk === k);
      const needQ = k === 'channel' || k === 'search';
      inp.style.display = needQ ? '' : 'none';
      inp.placeholder = k === 'channel' ? '@канал или ссылка на канал' : 'поисковый запрос';
      if (needQ) { inp.value = lib.src === k ? lib.q : ''; setTimeout(() => inp.focus(), 0); }
    };
    for (const k of Object.keys(LIB_SRC)) { const b = document.createElement('button'); b.type = 'button'; b.textContent = LIB_SRC[k]; b.addEventListener('click', () => sel(k)); tb[k] = b; tabs.appendChild(b); }
    go.addEventListener('click', async () => { if (await buildLibrary(cur, inp.value)) closeLib(); });
    cl.addEventListener('click', () => closeLib());
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go.click(); } });
    row.append(go, cl);
    el.append(h, tabs, inp, row, stl);
    ui.root.appendChild(el); libEl = el;
    sel(cur);
  }
  function closeLib() {
    if (!libOpen) return;
    libOpen = false; if (libEl) { libEl.remove(); libEl = null; }
    try { canvas.focus(); } catch (_) {}
  }
  undo.push(() => closeLib());
  drawLibScreen();
  if (lib.src !== 'home' && lib.src !== 'page') buildLibrary(lib.src, lib.q, true);   // «с текущей страницы» и так собрано при входе
  // == END SECTION: library ==

  // == SECTION: disc-physics == (брошенные диски: гравитация, отскоки от пола и стен, затухание; поднимаются на E)
  const pvel = [0, 0, 0];
  function dropPhys(ex) {
    if (ex.phInter) { const k = inter.indexOf(ex.phInter); if (k >= 0) inter.splice(k, 1); ex.phInter = null; }
    ex.ph = null;
  }
  function releaseDisc(speed) {
    if (st.hand < 0) return;
    const ex = exhibits[st.hand], e = eyePos(), f = fwd(), yaw = cam.yaw;
    const rt = [-Math.cos(yaw), 0, Math.sin(yaw)];
    const p = speed > 0 ? [e[0] + f[0] * 0.45 + rt[0] * 0.12, e[1] - 0.12 + f[1] * 0.45, e[2] + f[2] * 0.45 + rt[2] * 0.12]
                        : [e[0] + Math.sin(yaw) * 0.55, e[1] - 0.45, e[2] + Math.cos(yaw) * 0.55];
    const v = speed > 0 ? [f[0] * speed + pvel[0], f[1] * speed + 1.2 + Math.max(0, pvel[1]) * 0.5, f[2] * speed + pvel[2]] : [pvel[0] * 0.5, 0, pvel[2] * 0.5];
    dropPhys(ex);
    ex.ph = { p, v, yaw, tilt: speed > 0 ? 0.15 : 0, spin: 0, w: speed > 0 ? 14 : 0, rest: false };
    ex.phInter = addInter([0, 0, 0], [0, 0, 0], 'disc', ex);
    ex.where = 'world'; st.hand = -1;
    // сам предмет не должен мешать прицелу сразу после броска — рамка обновится в stepDiscs
    stepDiscs(0);
  }
  function pickDisc(ex) {
    if (st.hand >= 0) releaseDisc(0);
    dropPhys(ex); ex.where = 'hand'; st.hand = ex.i;
    say(`В руке: «${short(ex.v ? ex.v.title : '', 60)}»`, 2.5);
  }
  // уровень покоя диска: пол по floorAt (ступени зала) + ковровая дорожка фойе (её верх 12 мм — раньше диск лежал ровно в её плоскости
  // и мерцал) + полтолщины диска 3 мм + зазор 3 мм
  const discFloor = (x, z) => floorAt(x, z) + (Math.abs(x) < 4.5 && z > 49 && z < 59.6 ? 0.012 : 0) + 0.006;
  function stepDiscs(dt) {
    const RD = 0.15;
    for (const ex of exhibits) {
      const ph = ex.ph; if (!ph || ex.where !== 'world') continue;
      if (dt > 0 && !ph.rest) {
        const sub = 3, h = dt / sub;
        for (let k = 0; k < sub; k++) {
          ph.v[1] -= 13 * h;
          ph.p[0] += ph.v[0] * h; ph.p[1] += ph.v[1] * h; ph.p[2] += ph.v[2] * h;
          const fl = discFloor(ph.p[0], ph.p[2]);                 // пол (с дорожкой фойе) + полтолщины диска + зазор — без z-fight

          if (ph.p[1] < fl) {
            ph.p[1] = fl;
            if (ph.v[1] < -1.2) ph.v[1] = -ph.v[1] * 0.32; else ph.v[1] = 0;
            ph.v[0] *= 0.62; ph.v[2] *= 0.62; ph.w *= 0.6;
          }
          const list = colliders.concat(doorBlocks());
          for (const b of list) {
            if (ph.p[0] < b.x0 - RD || ph.p[0] > b.x1 + RD || ph.p[2] < b.z0 - RD || ph.p[2] > b.z1 + RD) continue;
            const o = [[ph.p[0] - (b.x0 - RD), 0, -1], [(b.x1 + RD) - ph.p[0], 0, 1], [ph.p[2] - (b.z0 - RD), 2, -1], [(b.z1 + RD) - ph.p[2], 2, 1]].sort((a, c) => a[0] - c[0])[0];
            ph.p[o[1]] += o[2] * o[0];
            if (ph.v[o[1]] * o[2] < 0) { ph.v[o[1]] = -ph.v[o[1]] * 0.45; ph.v[0] *= 0.85; ph.v[2] *= 0.85; ph.w = -ph.w * 0.6; }
          }
        }
        const onFloor = ph.p[1] <= discFloor(ph.p[0], ph.p[2]) + 0.001;
        ph.spin += ph.w * dt;
        ph.tilt += ((onFloor ? 0 : 0.15) - ph.tilt) * Math.min(1, dt * 8);
        if (onFloor && Math.hypot(ph.v[0], ph.v[1], ph.v[2]) < 0.06) { ph.rest = true; ph.v = [0, 0, 0]; ph.w = 0; ph.tilt = 0; }
      }
      if (ex.phInter) { ex.phInter.mn = [ph.p[0] - 0.28, ph.p[1] - 0.12, ph.p[2] - 0.28]; ex.phInter.mx = [ph.p[0] + 0.28, ph.p[1] + 0.25, ph.p[2] + 0.28]; }
    }
  }
  // == END SECTION: disc-physics ==
  // == SECTION: interaction ==
  // ------- взаимодействие
  const fwd = () => { const cp = Math.cos(cam.pitch); return [Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp]; };
  const eyePos = () => [cam.x, cam.feet + EYE + cam.step, cam.z];
  function hitBox(o, d, b) {
    let t0 = 0, t1 = 1e9;
    for (let a = 0; a < 3; a++) {
      if (Math.abs(d[a]) < 1e-9) { if (o[a] < b.mn[a] || o[a] > b.mx[a]) return -1; continue; }
      let ta = (b.mn[a] - o[a]) / d[a], tb = (b.mx[a] - o[a]) / d[a];
      if (ta > tb) { const t = ta; ta = tb; tb = t; }
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) return -1;
    }
    return t0;
  }
  function target() {
    if (st.seat) return null;
    const o = eyePos(), d = fwd();
    let best = null, bt = 1e9;
    for (const it of inter) {
      const t = hitBox(o, d, it);
      const maxT = it.kind === 'seat' ? 3.2 : it.kind === 'exhibit' ? 3.0 : it.ref === 'spk' ? 4.5 : 2.6;   // колонки — большие, дотягиваемся издалека
      if (t >= 0 && t < maxT && t < bt) { bt = t; best = it; }
    }
    return best;
  }
  const short = (s, n = 42) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  function hintFor(it) {
    if (!it) return '';
    if (it.kind === 'exhibit') {
      const ex = it.ref;
      if (!ex.v) return 'Пустой постамент — смените библиотеку на терминале в вестибюле';
      if (st.hand === ex.i) return 'E — поставить диск обратно';
      if (ex.where === 'player') return `«${short(ex.v.title)}» — диск сейчас в проекторе`;
      if (ex.where === 'world') return `«${short(ex.v.title)}» — диск брошен где-то в павильоне`;
      return st.hand >= 0 ? `E — взять «${short(ex.v.title)}» (ваш диск вернётся на место)` : `E — взять диск «${short(ex.v.title)}»`;
    }
    if (it.kind === 'player') {
      if (st.hand >= 0 && st.proj >= 0) return 'E — поменять диски в проекторе';
      if (st.hand >= 0) return 'E — вставить диск в проектор';
      if (st.proj >= 0) return 'E — извлечь диск';
      return 'Проектор пуст — возьмите диск в галерее';
    }
    if (it.kind === 'library') return `E — терминал библиотеки (сейчас: ${libLabel()})`;
    if (it.kind === 'exit') return 'E — выйти из кинотеатра';
    if (it.kind === 'hlight') return st.hallLight ? 'E — выключить свет в зале' : 'E — включить свет в зале';
    if (it.kind === 'door') return `E — ${it.ref.t ? 'закрыть' : 'открыть'} ${it.ref.i ? 'правую' : 'левую'} дверь зала`;
    if (it.kind === 'curtain') return st.curT ? 'E — закрыть занавес' : 'E — открыть занавес';
    if (it.kind === 'volume') return `Громкость ${Math.round(masterVol * 100)}%${soundOn ? '' : ' (звук выкл)'} · колесо или E — менять`;
    if (it.kind === 'sound') return `${soundOn ? 'E — выключить звук' : 'E — включить звук'} · колесо — громкость ${Math.round(masterVol * 100)}%`;
    if (it.kind === 'pause') return st.proj < 0 ? 'Пульт показа: проектор пуст' : userPause ? 'E — пуск (P)' : 'E — пауза (P)';
    if (it.kind === 'seat') return `E — сесть: ряд ${it.ref.row}, место ${it.ref.num}`;
    if (it.kind === 'pkey') return st.proj < 0 ? 'Проектор пуст — вставьте диск' : `E — ${it.ref.act === 'pause' ? (userPause ? 'пуск' : 'пауза') : it.ref.label}`;
    if (it.kind === 'disc') return `E — поднять диск «${short(it.ref.v ? it.ref.v.title : '')}»`;
    return '';
  }
  function putBack(i) { if (i >= 0) exhibits[i].where = 'stand'; }
  function togglePause() {
    if (st.proj < 0) { say('Проектор пуст — сначала вставьте диск', 3); return; }
    if (!ifr) { loadVideo(st.proj); say('Пуск', 2); consoleState(); return; }   // после конца фильма — заново
    userPause = !userPause; say(userPause ? 'Пауза' : 'Пуск', 2); consoleState();
  }
  function toggleCurtain() {
    st.curT = st.curT ? 0 : 1;
    if (st.curT && st.proj < 0) say('Занавес открыт, но проектор пуст — вставьте диск в фойе');
    consoleState();
  }
  function use() {
    if (st.seat) {                                         // встать (и выйти из полноэкранного фильма, если он был)
      setVFull(false);
      const s = st.seat; st.seat = null;
      cam.x = s.x; cam.z = s.z + 0.55; cam.feet = s.fy; cam.vy = 0; collide();
      return;
    }
    const it = target();
    if (!it) { if (st.hand >= 0) releaseDisc(0); return; }   // E в пустоту — отпустить диск
    if (it.kind === 'disc') { pickDisc(it.ref); return; }
    if (it.kind === 'exhibit') {
      const ex = it.ref;
      if (!ex.v) return;
      if (st.hand === ex.i) { putBack(ex.i); st.hand = -1; return; }
      if (ex.where !== 'stand') return;
      putBack(st.hand); ex.where = 'hand'; st.hand = ex.i;
      say(`В руке: «${short(ex.v.title, 60)}». Отнесите в фойе к проектору`);
    } else if (it.kind === 'player') {
      if (st.hand >= 0) {
        const old = st.proj;
        exhibits[st.hand].where = 'player'; st.proj = st.hand; st.hand = -1;
        if (old >= 0) { exhibits[old].where = 'hand'; st.hand = old; }
        loadVideo(st.proj, true);                          // без автозапуска: первый кадр на экране и пауза, пуск — клавишей «ПАУЗА/ПУСК» / P / Пробел
        consoleState();
        say('Диск в проекторе. Откройте занавес, садитесь в зале: Пробел — пуск');
      } else if (st.proj >= 0) {
        exhibits[st.proj].where = 'hand'; st.hand = st.proj; st.proj = -1;
        unloadVideo(); consoleState();
      }
    } else if (it.kind === 'library') openLib();
    else if (it.kind === 'hlight') { st.hallLight = !st.hallLight; say(st.hallLight ? 'Свет в зале включён' : 'Свет в зале выключен', 2); }
    else if (it.kind === 'exit') { if (hooks.onEsc) setTimeout(() => hooks.onEsc(), 0); }
    else if (it.kind === 'door') { const d = it.ref; if (d.t) d.t = 0; else { if (d.a < 0.05) d.dir = cam.z < 60.3 ? 1 : -1; d.t = 1; } }
    else if (it.kind === 'curtain') toggleCurtain();
    else if (it.kind === 'pause') togglePause();
    else if (it.kind === 'pkey') pressKey(it.ref);                 // клавиши пульта перед проектором (SECTION: player-keys)
    else if (it.kind === 'sound') toggleSound();
    else if (it.kind === 'volume') changeVol(masterVol >= 1 ? -1 : 0.1);
    else if (it.kind === 'seat') {
      st.seat = it.ref;
      const ex = it.ref.x, ez = it.ref.z, ey = it.ref.fy + 1.12;
      cam.yaw = Math.atan2(SCR.cx - ex, SCR.z - ez); cam.pitch = Math.atan2(SCR.cy - ey, Math.hypot(SCR.cx - ex, SCR.z - ez));
      say('E — встать · Пробел — пауза · M — звук', 6);
    }
  }

  // ------- движение и столкновения
  // lim — высота, до которой опоры не мешают (игрок над ними / может на них шагнуть): такие коробки — пол, а не стена
  function collide(lim = cam.feet + 0.005) {
    const list = colliders.concat(doorBlocks());
    for (let pass = 0; pass < 2; pass++) for (const b of list) {
      if (b.y1 !== undefined && b.y1 <= lim) continue;
      const cx = clamp(cam.x, b.x0, b.x1), cz = clamp(cam.z, b.z0, b.z1), dx = cam.x - cx, dz = cam.z - cz, d = Math.hypot(dx, dz);
      if (d < R && d > 1e-5) { cam.x = cx + dx / d * R; cam.z = cz + dz / d * R; }
      else if (d <= 1e-5) {
        const o = [[cam.x - b.x0 + R, -1, 0], [b.x1 - cam.x + R, 1, 0], [cam.z - b.z0 + R, 0, -1], [b.z1 - cam.z + R, 0, 1]].sort((p, q) => p[0] - q[0])[0];
        cam.x += o[1] * o[0]; cam.z += o[2] * o[0];
      }
    }
  }
  let moving = false;
  function update(dt, t) {
    // анимации
    const cs = 0.45 * dt; st.curO += clamp(st.curT - st.curO, -cs, cs);
    const ds = 1.6 * dt;
    for (const d of doors) d.a += clamp(d.t - d.a, -ds, ds);
    st.doorA = (doors[0].a + doors[1].a) / 2; st.doorT = doors[0].t || doors[1].t ? 1 : 0;   // для акустики / прочих: средняя открытость
    const film = st.proj >= 0 && st.curO > 0.5;
    st.house += clamp((!st.hallLight ? 0.015 : film ? 0.12 : 1) - st.house, -0.5 * dt, 0.5 * dt);   // во время фильма — приглушённый дежурный свет, не полная тьма
    if (st.msgT > 0) st.msgT -= dt;
    // интерактивная зона дверей
    for (const d of doors) {                                // зона клика — вокруг створки в её текущем положении
      const sg = d.dir * d.a * 1.75, hx0 = d.i ? 2 : -2, ex = hx0 + (d.i ? -2 : 2) * Math.cos(sg), ez = 60.3 + 2 * Math.sin(sg);
      d.it.mn = [Math.min(hx0, ex) - 0.2, 0, Math.min(60.3, ez) - 0.45]; d.it.mx = [Math.max(hx0, ex) + 0.2, 3.2, Math.max(60.3, ez) + 0.45];
    }
    if (st.seat) { const s = st.seat; cam.x = s.x; cam.z = s.z; cam.feet = s.fy; cam.step = -0.5; moving = false; return; }
    const px = cam.x, pz = cam.z, pf = cam.feet;
    stepPlayer(dt, readInput(dt));
    if (dt > 0) { pvel[0] = (cam.x - px) / dt; pvel[1] = cam.vy || (cam.feet - pf) / dt; pvel[2] = (cam.z - pz) / dt; }
  }
  // == SECTION: input == (клавиши → намерение игрока; прыжок — флаг jump, ставится в keydown) · полировка: Ctrl/C — присед, колесо вниз — прыжок, H — спидометр, B — режим bhop
  let jumpQueued = false, jumpPulse = 0;
  const MOVE_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight']);
  // основной keydown пропускает всё с Ctrl — присед на Ctrl и движение с зажатым Ctrl ловим здесь
  on(window, 'keydown', (e) => {
    if (e.metaKey || e.altKey || notGame(e)) return;
    audio.wake();
    const c = e.code;
    // Ctrl-сочетания браузера (Ctrl+W, Ctrl+T, …) НЕ перехватываем: никаких preventDefault — только отмечаем клавиши для приседа/движения
    if (c === 'ControlLeft' || c === 'ControlRight') { keys.add(c); return; }
    if (e.ctrlKey && MOVE_CODES.has(c)) { if (document.fullscreenElement === sceneRoot) e.preventDefault(); if (!e.repeat) { keys.add(c); if (c === 'Space' && !st.seat) jumpQueued = true; } return; }
    if (e.ctrlKey || e.repeat) return;
    if (c === 'KeyE') { const tg = target(); if (!tg || tg.kind !== 'pkey') audio.use(useSig() !== pm.sig); }   // у клавиш пульта свой щелчок
  }, true);
  on(window, 'keyup', (e) => { if (e.code === 'ControlLeft' || e.code === 'ControlRight') keys.delete(e.code); }, true);
  on(window, 'blur', () => { keys.delete('ControlLeft'); keys.delete('ControlRight'); });   // Ctrl+T/Ctrl+Tab увели фокус — не залипнуть в приседе
  // CS-скроллбинд: каждый щелчок колеса вниз = «+jump; -jump» на один тик физики
  on(canvas, 'wheel', (e) => { if (e.deltaY > 0 && !st.seat) jumpPulse = 1; }, { passive: true });
  const hudSpeed = document.createElement('div');
  hudSpeed.style.cssText = 'position:absolute;left:50%;bottom:84px;transform:translateX(-50%);pointer-events:none;display:none;text-align:center;'
    + 'font:700 30px/1 "Trebuchet MS",Verdana,sans-serif;color:rgba(255,160,0,.82);text-shadow:0 0 6px rgba(255,110,0,.35),0 1px 0 rgba(0,0,0,.6);letter-spacing:.04em';
  ui.root.appendChild(hudSpeed); undo.push(() => hudSpeed.remove());
  function readInput(dt) {
    let f = 0, r = 0;
    if (keys.has('KeyW')) f += 1; if (keys.has('KeyS')) f -= 1;
    if (keys.has('KeyD')) r += 1; if (keys.has('KeyA')) r -= 1;
    const pulse = jumpQueued || jumpPulse > 0; jumpQueued = false; jumpPulse = 0;
    return { f, r, run: keys.has('ShiftLeft') || keys.has('ShiftRight'), jump: keys.has('Space'), pulse,
      duck: keys.has('ControlLeft') || keys.has('ControlRight') };
  }
  // == SECTION: movement == (GoldSrc / CS 1.6: pm_shared PM_Friction / PM_Accelerate / PM_AirAccelerate / PM_Jump, 100 тиков/с)
  // Всё в метрах: 1 м = 39.37 ед. Hammer (1 ед = 2.54 см). Константы — cvar'ы CS 1.6 по умолчанию.
  const U = 0.0254;
  const PM = {
    maxspeed: 250 * U,        // нож/пистолет: 250 ед/с = 6.35 м/с
    accelerate: 5,            // sv_accelerate (CS 1.6: 5; HL1: 10)
    airaccelerate: 10,        // sv_airaccelerate 10 — классический CS-стрейф
    friction: 4,              // sv_friction
    stopspeed: 75 * U,        // sv_stopspeed (CS 1.6: 75; HL1: 100)
    gravity: 800 * U,         // sv_gravity
    jump: Math.sqrt(2 * 800 * 45) * U,   // 268.3 ед/с → 45 ед высоты
    aircap: 30 * U,           // wishspeed в воздухе режется до 30 — отсюда air-strafe
    stepsize: 18 * U,         // sv_stepsize
    walkmul: 0.52,            // Shift = тихий шаг (cl_movespeedkey)
    duckmul: 0.333,           // PLAYER_DUCKING_MULTIPLIER
    cmdspeed: 400 * U,        // cl_forwardspeed / cl_sidespeed
    duckEye: 1.04, duckLift: 18 * U, duckTime: 0.4,      // присед: глаза 1.62 → 1.04 м; в воздухе ноги поднимаются на 18 ед (duck-jump)
    tick: 0.01,               // fps_max 100
  };
  // B — автобанихоп (как sv_autobunnyhopping: держите Пробел — прыжок в тик приземления, без трения; по умолчанию вкл, хранится в localStorage)
  // N — лимит CS 1.6 (PM_PreventMegaBunnyJumping: > 300 ед/с при прыжке → ×0.8 от 300); по умолчанию выкл, как sv_enablebunnyhopping 1
  const AUTO_KEY = 'elx-cinema-autobhop';
  let autoSaved = '1'; try { autoSaved = localStorage.getItem(AUTO_KEY) ?? '1'; } catch (_) {}
  const pm = { vx: 0, vz: 0, vy: 0, x: cam.x, z: cam.z, feet: cam.feet, px: cam.x, pz: cam.z, pfeet: cam.feet, ground: true, oldJump: false, pend: false, pulsed: false,
    stamina: 0, ducked: false, duckF: 0, acc: 0, out: null, stair: 0, land: 0, landV: 0, stepT: 0, auto: true, cap: false, speedo: false, hops: 0, told: false, sig: '', spdShown: -1 };
  window.__elxMove = { pm, PM }; undo.push(() => { if (window.__elxMove && window.__elxMove.pm === pm) delete window.__elxMove; });   // для автотестов
  const useSig = () => `${st.hand}|${st.proj}|${!!st.seat}|${doors[0].t}${doors[1].t}|${st.hallLight}|${st.curT}|${PK.keys.map((k) => k.t).join(',')}`;
  const clipVel = (nx, nz) => { const d = pm.vx * nx + pm.vz * nz; if (d < 0) { pm.vx -= nx * d; pm.vz -= nz * d; } };
  // пол для ИГРОКА: ряды зала — гладкая рампа по линии кромок ступеней (как clip-brush на лестницах в CS-картах).
  // Визуально ступени остаются; уклон 0.5/1.25 (ряды; normal.y ≈ 0.93) и 0.7/1.1 (ступени к сцене; ≈ 0.84) ≥ 0.7 — ходибельно. rampY — единый профиль. Диски/предметы лежат по floorAt (по ступеням).
  // + опоры: коробки-коллайдеры с верхом y1 (тумбы, стелы, постамент, скамьи, кресла, проектор, сцена…). Коробка — пол, если её верх
  // не выше lim (на земле lim = ноги + stepsize 18 ед — авто-подъём; в воздухе — ноги) и круг игрока (R) над ней; иначе — стена (collide).
  function pmFloor(x, z, lim = pm.feet + 0.005) {
    let f = (x < -14 || x > 14) ? floorAt(x, z) : rampY(z);
    for (const b of colliders) {
      if (b.y1 === undefined || b.y1 <= f || b.y1 > lim) continue;
      const dx = x - clamp(x, b.x0, b.x1), dz = z - clamp(z, b.z0, b.z1);
      if (dx * dx + dz * dz < (R - 0.01) * (R - 0.01)) f = b.y1;
    }
    return f;
  }
  // ход по горизонтали со скольжением по стенам (collide() выталкивает, по смещению — нормаль, PM_ClipVelocity overbounce 1) и ступеньками
  function slideMove(h) {
    const ox = pm.x, oz = pm.z, lim = pm.ground ? pm.stepsizeOk : pm.feet + 0.05;
    for (const [ax, az] of [[1, 0], [0, 1]]) {                // по осям: упёрлись в слишком высокую ступень — гасим эту ось
      const nx = pm.x + pm.vx * h * ax, nz = pm.z + pm.vz * h * az;
      const fl = pmFloor(nx, nz, lim);
      if (fl > lim) { if (ax) pm.vx = 0; else pm.vz = 0; continue; }
      pm.x = nx; pm.z = nz;
    }
    cam.x = pm.x; cam.z = pm.z; collide(lim);                  // опоры ниже lim не мешают (на них шагаем/приземляемся), выше — стены
    const dx = cam.x - pm.x, dz = cam.z - pm.z, d = Math.hypot(dx, dz);
    if (d > 1e-7) clipVel(dx / d, dz / d);
    pm.x = cam.x; pm.z = cam.z;
    if (pmFloor(pm.x, pm.z, lim) > lim) { pm.x = ox; pm.z = oz; }
  }
  function pmTick(h, inp, pulse) {
    // присед (PM_Duck): на земле — за 0.4 с, в воздухе — сразу, ноги поднимаются (duck-jump)
    if (inp.duck && !pm.ducked) {
      if (!pm.ground) { pm.ducked = true; pm.duckF = 1; pm.feet += PM.duckLift; pm.pfeet += PM.duckLift; }
      else { pm.duckF = Math.min(1, pm.duckF + h / PM.duckTime); if (pm.duckF >= 1) pm.ducked = true; }
    } else if (!inp.duck) {
      if (pm.ducked && !pm.ground) { const fl = pmFloor(pm.x, pm.z, pm.feet), nf = Math.max(fl, pm.feet - PM.duckLift); pm.pfeet += nf - pm.feet; pm.feet = nf; }
      pm.ducked = false; pm.duckF = Math.max(0, pm.duckF - h / 0.12);
    }
    // желаемое направление (PM_CheckParamters: cl_forwardspeed 400 → обрезка до maxspeed)
    const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
    const mul = (inp.duck || pm.ducked) ? PM.duckmul : 1;
    const wx = (sy * inp.f - cy * inp.r) * PM.cmdspeed * mul, wz = (cy * inp.f + sy * inp.r) * PM.cmdspeed * mul;
    let wishspeed = Math.hypot(wx, wz);
    const dirx = wishspeed > 1e-6 ? wx / wishspeed : 0, dirz = wishspeed > 1e-6 ? wz / wishspeed : 0;
    wishspeed = Math.min(wishspeed, PM.maxspeed);
    if (inp.run) wishspeed = Math.min(wishspeed, PM.maxspeed * PM.walkmul);
    // PM_Jump: нужен новый нажим (oldbuttons), в воздухе нажатие «сгорает»
    const jumpDown = inp.jump || pulse;
    if (!jumpDown) pm.oldJump = false;
    else if (!pm.ground) pm.oldJump = true;
    else if (!pm.oldJump || pm.auto) {
      pm.ground = false;
      const spd = Math.hypot(pm.vx, pm.vz, pm.vy);
      if (pm.cap && spd > 1.2 * PM.maxspeed) { const k = (1.2 * PM.maxspeed / spd) * 0.8; pm.vx *= k; pm.vz *= k; }   // PM_PreventMegaBunnyJumping
      pm.vy = PM.jump;
      if (pm.stamina > 0) pm.vy *= (100 - pm.stamina * 0.001 * 19) * 0.01;                                           // fuser2: штраф серии прыжков
      pm.stamina = 1315.789429;
      pm.oldJump = true;
      if (Math.hypot(pm.vx, pm.vz) >= 150 * U) audio.step(pm, 0.55, pm.hops & 1, true);   // толчок при прыжке
      pm.hops++;
    }
    if (pm.ground) {
      pm.vy = 0;
      // PM_Friction
      const speed = Math.hypot(pm.vx, pm.vz);
      if (speed > 0.1 * U) {
        const control = speed < PM.stopspeed ? PM.stopspeed : speed;
        const ns = Math.max(0, speed - control * PM.friction * h) / speed; pm.vx *= ns; pm.vz *= ns;
      }
      // PM_WalkMove: штраф выносливости после прыжка, PM_Accelerate
      if (pm.stamina > 0) { const k = (100 - pm.stamina * 0.001 * 19) * 0.01; pm.vx *= k; pm.vz *= k; }
      const cur = pm.vx * dirx + pm.vz * dirz, add = wishspeed - cur;
      if (add > 0 && wishspeed > 0) { const a = Math.min(PM.accelerate * h * wishspeed, add); pm.vx += a * dirx; pm.vz += a * dirz; }
      if (Math.hypot(pm.vx, pm.vz) < 1 * U) { pm.vx = 0; pm.vz = 0; }
      pm.stepsizeOk = pm.feet + PM.stepsize;
      slideMove(h);
      // стоим на земле: по рампе — точно по плоскости (без сглаживания, камера идёт ровно по уклону);
      // настоящие ступени (перепад > 6 см за тик) — «прилипание» вниз / подъём с плавным доводом камеры (pm.stair)
      const fl = pmFloor(pm.x, pm.z, pm.feet + PM.stepsize), dfl = fl - pm.feet;
      if (Math.abs(dfl) <= 0.06) pm.feet = fl;
      else if (dfl < 0 && -dfl <= PM.stepsize + 0.01) { pm.stair -= dfl; pm.feet = fl; }
      else if (dfl > 0) { pm.stair -= dfl; pm.feet = fl; }
      else pm.ground = false;
      pm.hops = 0;
    } else {
      // PM_AirMove: PM_AirAccelerate с обрезкой wishspeed до 30 ед/с
      const wishspd = Math.min(wishspeed, PM.aircap);
      const cur = pm.vx * dirx + pm.vz * dirz, add = wishspd - cur;
      if (add > 0 && wishspeed > 0) { const a = Math.min(PM.airaccelerate * wishspeed * h, add); pm.vx += a * dirx; pm.vz += a * dirz; }
      pm.vy -= PM.gravity * h * 0.5;                               // PM_AddCorrectGravity (половина до хода)
      pm.stepsizeOk = pm.feet + 0.005;
      slideMove(h);
      const f0 = pm.feet;
      pm.feet += pm.vy * h;
      pm.vy -= PM.gravity * h * 0.5;                               // PM_FixupGravityVelocity
      const fl = pmFloor(pm.x, pm.z, Math.max(f0, pm.feet) + 0.05); // опоры, мимо верха которых пролетели за тик, ловят приземление
      if (pm.feet <= fl && pm.vy > 0) pm.feet = fl;               // взлетаем вдоль поднимающейся рампы — не проваливаемся в неё
      else if (pm.feet <= fl) {                                    // приземление (и на наклон): горизонтальная скорость сохраняется целиком
        const fall = -pm.vy;
        pm.feet = fl; pm.vy = 0; pm.ground = true;
        // «присадка» камеры — импульсом скорости пружины (плавно вниз-вверх, без скачка в кадре приземления)
        if (fall > 3) { pm.landV = Math.max(pm.landV, Math.min(1.4, (fall - 3) * 0.16)); audio.land(pm, Math.min(1, fall / 9)); }
      }
    }
    if (pm.stamina > 0) pm.stamina = Math.max(0, pm.stamina - h * 1000);   // PM_ReduceTimers
    // звук шагов (PM_UpdateStepSound): тихий шаг (Shift) и присед — беззвучно, бег — шаг раз в 0.3 с
    // (сами шаги — в stepPlayer, синхронно с фазой view-bob)
  }
  function stepPlayer(dt, inp) {
    // внешние правки позиции (телепорт, встать с кресла) — сбрасываем симуляцию
    const o = pm.out;
    if (!o || Math.abs(cam.x - o[0]) > 1e-6 || Math.abs(cam.z - o[1]) > 1e-6 || Math.abs(cam.feet - o[2]) > 1e-6) {
      pm.x = pm.px = cam.x; pm.z = pm.pz = cam.z; pm.feet = pm.pfeet = cam.feet;
      pm.vx = pm.vz = 0; pm.vy = cam.vy || 0; pm.ground = cam.feet <= pmFloor(cam.x, cam.z, cam.feet + 0.01) + 0.01; pm.acc = 0;
    }
    if (inp.pulse) pm.pend = true;
    pm.acc = Math.min(pm.acc + dt, 0.1);
    while (pm.acc >= PM.tick) {
      pm.px = pm.x; pm.pz = pm.z; pm.pfeet = pm.feet;
      // импульс колеса = «+jump» на тик и обязательно «-jump» на следующий (иначе быстрый скролл = удержание)
      const pulse = pm.pend && !pm.pulsed;
      pmTick(PM.tick, inp, pulse);
      if (pulse) pm.pend = false; pm.pulsed = pulse;
      pm.acc -= PM.tick;
    }
    // интерполяция между тиками → плавно на 60/144 Гц
    const a = pm.acc / PM.tick;
    cam.x = pm.px + (pm.x - pm.px) * a; cam.z = pm.pz + (pm.z - pm.pz) * a; cam.feet = pm.pfeet + (pm.feet - pm.pfeet) * a; cam.vy = pm.vy;
    pm.out = [cam.x, cam.z, cam.feet];
    // высота глаз: ступеньки + присед (сплайн как PM_SplineFraction) + «присадка» при приземлении
    pm.stair *= Math.exp(-dt * 12);
    pm.landV += (-pm.land * 40 - pm.landV * 9) * dt; pm.land += pm.landV * dt; if (Math.abs(pm.land) < 1e-4 && Math.abs(pm.landV) < 1e-3) pm.land = pm.landV = 0;
    const df = pm.duckF, ds = df * df * (3 - 2 * df);
    cam.step = pm.stair - ds * (EYE - PM.duckEye) - Math.max(0, pm.land);
    const hs = Math.hypot(pm.vx, pm.vz);
    moving = pm.ground && hs > 0.6;
    if (moving) walk += dt * 7.85 * (0.55 + 0.45 * Math.min(1.2, hs / PM.maxspeed));     // cl_bobcycle 0.8 с
    // шаги — на каждые полцикла покачивания (левая/правая нога). Бег громче; тихий шаг (Shift) и присед — едва слышно (как в CS)
    if (moving && hs > 0.8) {
      const ph = Math.floor(walk / Math.PI);
      if (ph !== pm.stepPh) {
        const quiet = pm.ducked || inp.duck, run = hs >= 150 * U;
        audio.step(pm, quiet ? 0.07 : run ? 0.42 + 0.2 * Math.min(1, (hs / U - 150) / 100) : 0.14, ph & 1, run);
        pm.stepPh = ph;
      }
    } else pm.stepPh = undefined;
    // E: звук «use» или отказ — по тому, изменилось ли состояние мира
    pm.sig = useSig();
    // спидометр как на KZ/bhop-серверах (ед/с по горизонтали)
    if (pm.speedo) { const v = Math.round(hs / U); if (v !== pm.spdShown) { hudSpeed.textContent = v; pm.spdShown = v; } }
  }
  // ------- звук (WebAudio, тихо): шаги по мрамору/ковру, приземление, «use» / отказ
  // Шаги: «пятка» + «носок» (две фазы через ~45–75 мс) = шумовой импульс через полосовой/НЧ-фильтр с огибающей + низкий «тук» для веса.
  // Профили поверхностей: мрамор/камень (звонкий клик, короткий хвост), ковёр (глухо), дерево сцены (резонанс ~300 Гц), металл (звон).
  // Рандомизация ±12%, левая/правая нога — лёгкая панорама. Ревёрб: ConvolverNode с синтезированным импульсом (экспоненциально
  // затухающий сглаженный шум, без дискретных отражений → нет флаттер-эха); посыл слабый: атриум ≤12%, галереи 8%, фойе 6%, зал 3%.
  const audio = (() => {
    let ac = null, out = null, dry = null, noise = null, verbs = null, zoneNow = '';
    const mkIR = (sec, damp) => {                                             // стерео-импульс ревёрба
      const n = Math.floor(ac.sampleRate * sec), b = ac.createBuffer(2, n, ac.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = b.getChannelData(c); let lp = 0;
        for (let i = 0; i < n; i++) { const t = i / ac.sampleRate; lp += (Math.random() * 2 - 1 - lp) * damp; d[i] = lp * Math.exp(-t * 6.9 / sec) * (i < ac.sampleRate * 0.004 ? i / (ac.sampleRate * 0.004) : 1); }
      }
      return b;
    };
    const init = () => {
      if (ac) return ac;
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
      ac = new AC(); out = ac.createGain(); out.gain.value = 0.22; out.connect(ac.destination);
      dry = ac.createGain(); dry.connect(out);
      noise = ac.createBuffer(1, ac.sampleRate * 0.4, ac.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // три зала ревёрба (атриум — длиннее и светлее, галерея — коротко, кинозал — глухо), уровень посыла — по зоне игрока
      verbs = {};
      for (const [k, sec, damp] of [['atr', 1.1, 0.35], ['gal', 0.5, 0.3], ['foy', 0.7, 0.25], ['hall', 0.3, 0.12]]) {
        const cv = ac.createConvolver(); cv.buffer = mkIR(sec, damp);
        const g = ac.createGain(); g.gain.value = 0; dry.connect(cv); cv.connect(g); g.connect(out); verbs[k] = g;
      }
      undo.push(() => { try { ac.close(); } catch (_) {} });
      return ac;
    };
    const WET = { atr: 0.12, gal: 0.08, foy: 0.06, hall: 0.03 };
    const zoneOf = (p) => p.z > 60.6 ? 'hall' : p.z > 47.5 ? 'foy' : Math.abs(p.x) > 6.5 ? 'gal' : 'atr';
    const setZone = (p) => { const z = zoneOf(p); if (z === zoneNow) return; zoneNow = z; for (const k in verbs) verbs[k].gain.setTargetAtTime(k === z ? WET[k] : 0, ac.currentTime, 0.4); };
    const surface = (p) => {
      const f = p.feet || 0;
      if (f > 0.85 && f < 1.1 && ((Math.abs(p.x) < 1 && p.z > 53.3 && p.z < 55.35) || Math.abs(Math.abs(p.x) - 1.4) < 0.4)) return 'metal';   // проектор, пульты
      if (Math.abs(f - 0.99) < 0.02) return 'metal';                                                                                       // тумбы под диски (стальная плита)
      if (p.z > ZR1 - 0.01 && f < FRONTY - 0.02) return 'wood';                                                                                          // сцена кинозала
      if (p.z > 60.6 || (Math.abs(p.x) < 4.5 && p.z > 49 && p.z < 59.6 && f < 0.05)) return 'carpet';
      return 'stone';
    };
    const rnd = (k) => 1 + (Math.random() * 2 - 1) * k;                        // ±k
    const burst = (t, f, q, dur, vol, type = 'bandpass', dst = dry, att = 0.002) => {
      const s = ac.createBufferSource(); s.buffer = noise; s.playbackRate.value = rnd(0.15);
      const off = Math.random() * 0.3;
      const bq = ac.createBiquadFilter(); bq.type = type; bq.frequency.value = f; bq.Q.value = q;
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0006, t + att + dur);
      s.connect(bq).connect(g).connect(dst); s.start(t, off); s.stop(t + att + dur + 0.03);
    };
    const thump = (t, f0, dur, vol, dst = dry) => {
      const o = ac.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.55, t + dur);
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
      o.connect(g).connect(dst); o.start(t); o.stop(t + dur + 0.03);
    };
    const ring = (t, f, dur, vol, dst = dry) => {                              // короткий резонанс (дерево/металл)
      const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
      o.connect(g).connect(dst); o.start(t); o.stop(t + dur + 0.03);
    };
    // одна фаза шага на поверхности s: heel=true — «пятка» (громче, ниже), false — «носок» (тише, короче, выше)
    const phase = (t, s, v, heel, dst) => {
      const k = heel ? 1 : 0.55, hi = heel ? 1 : 1.25;
      if (s === 'carpet') { burst(t, 420 * rnd(0.12) * hi, 0.7, 0.07, 0.5 * v * k, 'lowpass', dst, 0.006); if (heel) thump(t, 75 * rnd(0.1), 0.08, 0.35 * v, dst); }
      else if (s === 'wood') { burst(t, 900 * rnd(0.12) * hi, 1.2, 0.06, 0.45 * v * k, 'bandpass', dst); ring(t, 300 * rnd(0.1), 0.09, 0.12 * v * k, dst); if (heel) thump(t, 95 * rnd(0.1), 0.07, 0.3 * v, dst); }
      else if (s === 'metal') { burst(t, 3200 * rnd(0.12) * hi, 3, 0.05, 0.35 * v * k, 'bandpass', dst); ring(t, 1150 * rnd(0.08), 0.16, 0.05 * v * k, dst); ring(t, 1720 * rnd(0.08), 0.12, 0.03 * v * k, dst); if (heel) thump(t, 110, 0.05, 0.2 * v, dst); }
      else { burst(t, 2400 * rnd(0.12) * hi, 1.6, heel ? 0.045 : 0.03, 0.55 * v * k, 'bandpass', dst, 0.001); burst(t, 600 * rnd(0.1), 1.0, 0.05, 0.25 * v * k, 'bandpass', dst); if (heel) thump(t, 105 * rnd(0.1), 0.05, 0.28 * v, dst); }
    };
    const tone = (t, f, dur, vol, type) => {
      const o = ac.createOscillator(); o.type = type; o.frequency.value = f;
      const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
      o.connect(lp).connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
    };
    return {
      wake() { if (!init()) return; if (ac.state === 'suspended') ac.resume().catch(() => {}); },
      // шаг: v — громкость (бег ~0.4–0.6, тихий шаг 0.14, присед 0.07), foot — 0/1 (левая/правая), run — бег (быстрее перекат)
      step(p, v, foot = 0, run = false) {
        if (!ac || ac.state !== 'running') return; setZone(p);
        const t = ac.currentTime + 0.005, s = surface(p), vv = v * rnd(0.12);
        const pan = ac.createStereoPanner ? ac.createStereoPanner() : null, dst = pan || dry;
        if (pan) { pan.pan.value = (foot ? 0.12 : -0.12) * rnd(0.3); pan.connect(dry); }
        phase(t, s, vv, true, dst);
        phase(t + (run ? 0.045 : 0.07) * rnd(0.15), s, vv, false, dst);
      },
      // приземление: тяжелее шага, сила по скорости падения (v 0..1)
      land(p, v) {
        if (!ac || ac.state !== 'running') return; setZone(p);
        const t = ac.currentTime + 0.005, s = surface(p);
        thump(t, 68 * rnd(0.08), 0.16, 0.6 * v); phase(t, s, 0.5 + 0.5 * v, true, dry); phase(t + 0.03, s, 0.35 + 0.35 * v, false, dry);
        burst(t, 260, 0.7, 0.12, 0.35 * v, 'lowpass');
      },
      // механическая клавиша: щелчок нажатия (высокий клик + короткий «тук») и тише — отпускания через ~90 мс
      click() {
        if (!init()) return; if (ac.state === 'suspended') ac.resume().catch(() => {});
        if (ac.state !== 'running') return; const t = ac.currentTime + 0.003;
        burst(t, 3600 * rnd(0.1), 2.2, 0.012, 0.32, 'bandpass', dry, 0.0008); thump(t, 150 * rnd(0.08), 0.035, 0.22);
        burst(t + 0.09, 4200 * rnd(0.1), 2.5, 0.01, 0.16, 'bandpass', dry, 0.0008);
      },
      use(ok) {
        if (!ac || ac.state !== 'running') return; const t = ac.currentTime;
        if (ok) { tone(t, 1250, 0.05, 0.11, 'triangle'); tone(t + 0.045, 1660, 0.07, 0.09, 'triangle'); }
        else { tone(t, 190, 0.16, 0.07, 'square'); tone(t + 0.07, 150, 0.14, 0.06, 'square'); }
      },
    };
  })();
  // == END SECTION: movement ==

  // == SECTION: lights-pick ==
  // ------- свет: выбираем ближайшие MAXL источников, у границы — плавно гасим
  const LP = new Float32Array(MAXL * 3), LC = new Float32Array(MAXL * 3), LR = new Float32Array(MAXL), LMn = new Float32Array(MAXL * 3), LMx = new Float32Array(MAXL * 3);
  function pickLights(eye, t) {
    const film = st.proj >= 0 ? st.curO : 0;
    const tint = vidHas ? vidAvg : st.proj >= 0 ? avgCol[st.proj] : [1, 1, 1];
    screenLight.col = [0.35 + 0.65 * tint[0], 0.35 + 0.65 * tint[1], 0.35 + 0.65 * tint[2]];
    const lum = vidHas ? 0.35 + 1.3 * (0.3 * vidAvg[0] + 0.59 * vidAvg[1] + 0.11 * vidAvg[2]) : 0.85 + 0.15 * Math.sin(t * 7.3) * Math.sin(t * 2.1);
    screenLight.k = 26 * film * lum;
    const arr = lights.filter((L) => L.k > 0).map((L) => ({ L, d: Math.hypot(L.pos[0] - eye[0], L.pos[1] - eye[1], L.pos[2] - eye[2]) })).sort((a, b) => a.d - b.d);
    const n = Math.min(MAXL, arr.length), cut = arr.length > MAXL ? arr[MAXL].d : 1e9;
    for (let i = 0; i < n; i++) {
      const { L, d } = arr[i];
      const fade = clamp((cut - d) / 6, 0, 1) * (L.hall ? st.house : 1);
      LP.set(L.pos, i * 3); LC.set([L.col[0] * L.k * fade, L.col[1] * L.k * fade, L.col[2] * L.k * fade], i * 3); LR[i] = L.rad;
      LMn.set(L.zone[0], i * 3); LMx.set(L.zone[1], i * 3);
    }
    return n;
  }

  // == SECTION: postfx == (в духе Voices of the Void: сцена рендерится в FBO пониженного разрешения → nearest-апскейл,
  // упорядоченный дизеринг Bayer 4×4 + квантизация цвета (как «Dither filter / Dither color depth» в настройках VotV). V — вкл/выкл, хранится в localStorage)
  const PFX_KEY = 'elx-cinema-votv', PFX_PIX = 2, PFX_LEVELS = 20;      // «пиксель» 2×2, 20 уровней на канал (VotV по умолчанию 16)
  const pfx = { on: true, w: 0, h: 0, fbo: null, tex: null, rb: null };
  pfx.on = true;   // the VotV look is always on (its V toggle was removed with the other extra keys)
  const pPfx = program(`#version 300 es
out vec2 vUv; void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); vUv=p; gl_Position=vec4(p*2.-1.,0.,1.); }`, `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D uSrc; uniform vec2 uLow; uniform float uLev;
uniform sampler2D uVid; uniform float uVidAsp; uniform vec3 uEye, uFw, uRt, uUp; uniform vec2 uTan; uniform vec4 uScr; uniform float uScrZ;
const float BM[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
// кадр фильма на экране — в полном разрешении, без пикселизации и дизера (2026-12-12): луч из камеры через этот пиксель →
// плоскость экрана z=uScrZ → UV как у квада экрана (u растёт к −x, v — сверху вниз); тот же тон-маппинг, что в основном шейдере
vec3 tone(vec3 c){ c=pow(c,vec3(2.2))*1.6; c=(c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14); return pow(clamp(c,0.,1.),vec3(1./2.2)); }   // как экран в основном шейдере
vec3 film(vec2 ndc, out bool ok){
  vec3 d=normalize(uFw+ndc.x*uTan.x*uRt+ndc.y*uTan.y*uUp);
  ok=false; if(d.z<=1e-4) return vec3(0.);
  vec3 hp=uEye+d*((uScrZ-uEye.z)/d.z);
  vec2 uv=vec2((uScr.x+uScr.z*0.5-hp.x)/uScr.z,(uScr.y+uScr.w*0.5-hp.y)/uScr.w);
  float sa=16./9.; vec2 sc=uVidAsp>sa?vec2(1.,sa/uVidAsp):vec2(uVidAsp/sa,1.);
  vec2 q=(uv-0.5)/sc+0.5; vec3 c=(q.x<0.||q.x>1.||q.y<0.||q.y>1.)?vec3(0.):texture(uVid,q).rgb;
  ok=true; return c;                                         // сырой кадр (sRGB) — без тон-маппинга
}
void main(){
  vec2 px=floor(vUv*uLow);                                   // «крупный» пиксель
  vec4 s4=texture(uSrc,(px+0.5)/uLow);                       // nearest
  vec3 c=s4.rgb;
  if(s4.a<0.5){                                              // пиксель кадра фильма: полное разрешение + то, что поверх (луч проектора)
    bool ok1, ok2; vec3 hi=film(vUv*2.-1.,ok1), lo=film((px+0.5)/uLow*2.-1.,ok2);
    // кадр — в исходных цветах (2026-12-12: «пересвет, должен быть практически оригинальный цвет»); поверх — лишь лёгкий след
    // луча проектора: разница между отрисованным пикселем и тем, как основной шейдер нарисовал бы сам экран
    if(ok1&&ok2){ o=vec4(clamp(hi+0.3*max(c-tone(lo),vec3(0.)),0.,1.),1.); return; }
  }
  ivec2 i=ivec2(mod(px,4.)); float b=(BM[i.x+i.y*4]+0.5)/16.-0.5;
  float L=uLev-1.; c=floor(c*L+0.5+b)/L;                     // квантизация с упорядоченным дизерингом
  o=vec4(clamp(c,0.,1.),1.);
}`), uP = uni(pPfx);
  const vaoPfx = gl.createVertexArray();
  // фильм во весь экран (F сидя в кресле), 2026-12-12: «должен выглядеть как обычный фулскрин видео» — это обычный полноэкранный
  // режим плеера YouTube (его вид, управление, курсор, хоткеи), сцена на это время не рисуется.
  // F / Esc — назад в зал, E — назад и встать; кнопка YouTube «выйти из полноэкранного режима» — тоже назад в зал.
  // Переделано 2026-12-13 (у пользователя: «Не удалось открыть фулскрин YouTube: Permissions check failed»). Было: выйти из фулскрина
  // сцены → нажать кнопку YouTube → через 0.5 с, если не успело, запросить ещё раз. Chrome тратит нажатие клавиши на ПЕРВЫЙ же запрос
  // фулскрина, второй без нового нажатия всегда отклоняется с «Permissions check failed» (замер, Chrome 159), а на настоящем мониторе
  // два перехода подряд длятся дольше 0.5 с. Теперь запрос ОДИН и прямо у плеера, поверх фулскрина сцены (из него не выходим):
  // YouTube узнаёт свой фулскрин (класс ytp-fullscreen, кнопка «выйти», панель управления — проверено вживую), переход мгновенный,
  // а выход (exitFullscreen) возвращает прямо в фулскрин сцены без нового нажатия.
  let vfPending = false, vfLeaving = false;
  const vfLog = (m) => { try { const el = document.documentElement, a = (el.getAttribute('data-elx-vf') || '').split(' | ').filter(Boolean).slice(-11); a.push(Math.round(performance.now()) + ' ' + m); el.setAttribute('data-elx-vf', a.join(' | ')); } catch (_) {} };   // диагностика F-фулскрина
  const feName = () => { const fe = document.fullscreenElement; return fe ? (fe.id || fe.tagName.toLowerCase()) : 'none'; };
  function setVFull(on) {
    if (!!st.vfull === on) return;
    st.vfull = on; ui.root.classList.toggle('mh-vfull', on);
    // пока идёт запрос, сцена не должна мелькать поверх страницы; кнопки «магия»/«врата» прячем на всё время фулскрина плеера
    document.documentElement.classList.toggle('elx-vfull', on);
    if (on) {
      keys.clear(); vfPending = true; vfLeaving = false;
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      const watchPl = !!(mp && mp.id === 'movie_player');     // плеер страницы /watch — у него полный интерфейс YouTube
      const el = watchPl ? mp : vid;                          // главная и др.: превью-плеер без интерфейса — сам <video>, со стандартными кнопками браузера
      const ua = navigator.userActivation ? (navigator.userActivation.isActive ? 'ua+' : 'ua-') : 'ua?';
      vfLog(`F on: fe=${feName()} ${ua} fsEnabled=${document.fullscreenEnabled} el=${el ? (el.id || el.tagName.toLowerCase()) : 'null'}`);
      const fail = (why) => {
        vfPending = false; vfLog('failed: ' + why);
        if (st.vfull) { setVFull(false); say('Не удалось открыть фильм во весь экран' + (why ? ': ' + why : ''), 30); }
      };
      if (!el || !el.requestFullscreen) { fail('плеер не найден'); return; }
      try { if (!watchPl) el.controls = true; } catch (_) {}
      let done = false;
      const guard = setTimeout(() => { if (!done && st.vfull && document.fullscreenElement !== el) { done = true; fail('браузер не ответил'); } }, 6000);
      el.requestFullscreen().then(() => {
        done = true; clearTimeout(guard); vfPending = false; vfLog(`entered: fe=${feName()}`);
        if (!st.vfull && document.fullscreenElement === el) document.exitFullscreen().catch(() => {});   // пока открывалось, уже нажали «назад»
      }, (e) => { if (done) return; done = true; clearTimeout(guard); fail(String(e && e.message || e)); });
    } else {
      vfPending = false;
      try { if (vid && mp && mp.id !== 'movie_player') vid.controls = false; } catch (_) {}
      const fe = document.fullscreenElement;
      const back = () => {                                    // под плеером остался фулскрин сцены — мы уже в нём; иначе берём его заново (жест F/E ещё действует)
        vfLeaving = false; vfLog(`back: fe=${feName()}`);
        try { if (document.fullscreenElement === sceneRoot) { if (wantLock()) { lastTry = performance.now(); lockMouse(); } } else goFull(); } catch (_) {}
      };
      if (fe && fe !== sceneRoot) { vfLeaving = true; document.exitFullscreen().then(back, back); } else back();
    }
  }
  on(document, 'fullscreenchange', () => {                  // из фулскрина плеера вышли не через F/E (Esc, кнопка YouTube) — значит, обратно в зал
    if (!st.vfull || vfPending) return;
    const fe = document.fullscreenElement;
    if (!fe || fe === sceneRoot) setVFull(false);
  });
  // Кнопка YouTube «выйти из полноэкранного режима» и двойной клик по видео закрывают только тот фулскрин, который YouTube открыл
  // сам: при нашем запросе кнопка ничего не делает (проверено вживую, и на чистом YouTube без сцены тоже). Поэтому в фулскрине
  // плеера обрабатываем их сами — назад в зал
  const vfExitClick = (e) => {
    const t = e.target;
    if (!st.vfull || !mp || !mp.contains || !t || !t.closest || !mp.contains(t)) return;
    const onBtn = !!t.closest('.ytp-fullscreen-button');
    const onVideo = e.type === 'dblclick' && (t === mp || t === vid || !!t.closest('.html5-video-container')) && !t.closest('.ytp-chrome-bottom, .ytp-chrome-top, .ytp-popup');
    if (!onBtn && !onVideo) return;
    e.preventDefault(); e.stopPropagation(); vfLog('exit by ' + (onBtn ? 'YouTube button' : 'double click'));
    setVFull(false);
  };
  on(window, 'click', vfExitClick, true); on(window, 'dblclick', vfExitClick, true);
  undo.push(() => document.documentElement.classList.remove('elx-vfull'));
  function pfxBegin(W, H) {
    if (!pfx.on) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); return [W, H]; }
    const w = Math.max(1, Math.ceil(W / PFX_PIX)), h = Math.max(1, Math.ceil(H / PFX_PIX));
    if (w !== pfx.w || h !== pfx.h) {
      if (!pfx.fbo) { pfx.fbo = gl.createFramebuffer(); pfx.tex = gl.createTexture(); pfx.rb = gl.createRenderbuffer(); }
      gl.bindTexture(gl.TEXTURE_2D, pfx.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindRenderbuffer(gl.RENDERBUFFER, pfx.rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, pfx.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pfx.tex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, pfx.rb);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { pfx.on = false; gl.bindFramebuffer(gl.FRAMEBUFFER, null); return [W, H]; }
      // anti-aliasing (asked 2026-12-12 «сделай лучше алиасинг»): the low-res scene is drawn into a 4× MSAA framebuffer and resolved
      // (blitFramebuffer) into pfx.tex — the standard WebGL2 MSAA-to-texture path; edges inside each big pixel are averaged
      pfx.msOk = false;
      const ns = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0);
      if (ns > 1) {
        if (!pfx.ms) { pfx.ms = gl.createFramebuffer(); pfx.msC = gl.createRenderbuffer(); pfx.msD = gl.createRenderbuffer(); }
        gl.bindRenderbuffer(gl.RENDERBUFFER, pfx.msC); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, ns, gl.RGBA8, w, h);
        gl.bindRenderbuffer(gl.RENDERBUFFER, pfx.msD); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, ns, gl.DEPTH_COMPONENT24, w, h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, pfx.ms);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, pfx.msC);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, pfx.msD);
        pfx.msOk = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      }
      pfx.w = w; pfx.h = h;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, pfx.msOk ? pfx.ms : pfx.fbo);
    return [w, h];
  }
  function pfxEnd(W, H, eye, fw, asp) {
    if (!pfx.on) return;
    if (pfx.msOk) {                                        // resolve the MSAA samples into the texture the filter reads
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, pfx.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, pfx.fbo);
      gl.blitFramebuffer(0, 0, pfx.w, pfx.h, 0, 0, pfx.w, pfx.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.useProgram(pPfx); gl.bindVertexArray(vaoPfx);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, pfx.tex); gl.uniform1i(uP('uSrc'), 3);
    gl.uniform2f(uP('uLow'), pfx.w, pfx.h); gl.uniform1f(uP('uLev'), PFX_LEVELS);
    if (eye) {                                                // камера для полноразмерного кадра фильма (uVid остаётся на TEXTURE1)
      const n = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
      const f = n(fw), r = n([f[1] * 0 - f[2] * 1, f[2] * 0 - f[0] * 0, f[0] * 1 - f[1] * 0]);   // right = fw × up(0,1,0)
      const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];  // up = right × fw
      const th = Math.tan(FOV / 2);
      gl.uniform3fv(uP('uEye'), eye); gl.uniform3fv(uP('uFw'), f); gl.uniform3fv(uP('uRt'), r); gl.uniform3fv(uP('uUp'), u);
      gl.uniform2f(uP('uTan'), th * asp, th); gl.uniform4f(uP('uScr'), SCR.cx, SCR.cy, SCR.w, SCR.h); gl.uniform1f(uP('uScrZ'), SCR.z);
      gl.uniform1i(uP('uVid'), 1); gl.uniform1f(uP('uVidAsp'), vidW / vidH);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0); gl.enable(gl.DEPTH_TEST); gl.useProgram(pMain);
  }
  // == SECTION: highlight == (как в Voices of the Void: предмет под прицелом обводится экранным bounding box из уголков,
  // имя — над рамкой, действия — слева (выровнены вправо), основное действие — в плашке под рамкой; сквозь стены не видно — только цель прицела)
  const hl = document.createElement('div');
  hl.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;display:none;font:16px/1.3 Consolas,"Lucida Console","Courier New",monospace;color:#dedad6;text-shadow:1px 1px 0 rgba(0,0,0,.9);letter-spacing:.02em';
  const hlC = [0, 1, 2, 3].map((k) => { const d = document.createElement('div'); d.style.cssText = `position:absolute;${k & 1 ? 'right' : 'left'}:0;${k & 2 ? 'bottom' : 'top'}:0;border:0 solid rgba(222,218,214,.92);border-${k & 1 ? 'right' : 'left'}-width:2px;border-${k & 2 ? 'bottom' : 'top'}-width:2px;box-shadow:0 0 1px rgba(0,0,0,.6)`; hl.appendChild(d); return d; });
  const hlName = document.createElement('div'); hlName.style.cssText = 'position:absolute;left:0;bottom:100%;margin-bottom:3px;white-space:nowrap';
  const hlActs = document.createElement('div'); hlActs.style.cssText = 'position:absolute;right:100%;top:0;margin-right:10px;white-space:pre;text-align:right';
  const hlBtn = document.createElement('div'); hlBtn.style.cssText = 'position:absolute;left:0;top:100%;margin-top:5px;padding:1px 7px;white-space:nowrap;background:rgba(14,10,10,.8);border:1px solid rgba(222,218,214,.5)';
  hl.append(hlName, hlActs, hlBtn); ui.root.appendChild(hl); undo.push(() => hl.remove());
  const HL_NAMES = { player: 'Проектор', door: 'Двери зала', curtain: 'Рычаг занавеса', pause: 'Пульт показа', sound: 'Звук', volume: 'Громкость', library: 'Терминал библиотеки', hlight: 'Свет в зале', exit: 'Выход' };
  let hlKey = '', hlRect = '';
  // рамка строится по ВИЗУАЛЬНЫМ границам меша (не по зоне клика E, у которой запас): точки-углы мешей проецируются в экран
  const boxPts = (mn, mx, M) => { const out = []; for (let k = 0; k < 8; k++) { const x = k & 1 ? mx[0] : mn[0], y = k & 2 ? mx[1] : mn[1], z = k & 4 ? mx[2] : mn[2]; out.push(M ? [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]] : [x, y, z]); } return out; };
  const hlTight = new WeakMap();
  // статические предметы: min/max вершин статической геометрии внутри зоны клика (один раз, кэш)
  function statBounds(it, A = it.mn, Bx = it.mx) {
    let b = hlTight.get(it); if (b !== undefined) return b;
    const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], e = 1e-3; let n = 0;
    for (let i = 0; i < stat.length; i += 12) {
      const x = stat[i], y = stat[i + 1], z = stat[i + 2];
      if (x < A[0] - e || x > Bx[0] + e || y < A[1] - e || y > Bx[1] + e || z < A[2] - e || z > Bx[2] + e) continue;
      if (x < mn[0]) mn[0] = x; if (y < mn[1]) mn[1] = y; if (z < mn[2]) mn[2] = z; if (x > mx[0]) mx[0] = x; if (y > mx[1]) mx[1] = y; if (z > mx[2]) mx[2] = z; n++;
    }
    b = n >= 8 ? [mn, mx] : null; hlTight.set(it, b); return b;
  }
  function hlPoints(it) {
    const k = it.kind, r = it.ref;
    if (k === 'exhibit' && r && r.disc) { const m = r.disc, x = m[12], y = m[13], z = m[14]; return boxPts([x - 0.15, y - 0.04, z - 0.15], [x + 0.15, y + 0.09, z + 0.15]); }
    if (k === 'disc' && r && r.ph) { const p = r.ph.p; return boxPts([p[0] - 0.15, p[1] - 0.05, p[2] - 0.15], [p[0] + 0.15, p[1] + 0.06, p[2] + 0.15]); }
    if (k === 'curtain' && typeof levers !== 'undefined') {                                               // рычаг: стержень + набалдашник в текущем положении
      const c = [(it.mn[0] + it.mx[0]) / 2, (it.mn[2] + it.mx[2]) / 2];
      const li = Math.hypot(levers[0].pivot[0] - c[0], levers[0].pivot[2] - c[1]) < Math.hypot(levers[1].pivot[0] - c[0], levers[1].pivot[2] - c[1]) ? 0 : 1;
      const la = 0.8 + 1.5 * st.curO, L = levers[li];
      return boxPts([-0.07, -0.07, -0.07], [0.07, 0.53, 0.07], li === 0 ? m4.chain(m4.T(...L.pivot), m4.rx(la)) : m4.chain(m4.T(...L.pivot), m4.rz(-la)));
    }
    if (k === 'door') {                                                                                    // створки дверей зала в текущем положении
      return boxPts([0, 0, -0.07], [2, 3.2, 0.1], doorM(r));                                        // только эта створка
    }
    if (k === 'pkey') return boxPts([-0.078, 0, -0.07], [0.078, 0.045, 0.07], keyM(r));        // ровно колпачок клавиши
    // «Извлечь диск» (диск в проекторе, руки пусты): рамка — вокруг самого диска на турнтейбле, не вокруг всего проектора (2026-12-12)
    if (k === 'player' && st.proj >= 0 && st.hand < 0) return boxPts([-0.16, -0.012, -0.16], [0.16, 0.02, 0.16], m4.T(0, 1.032, 54));
    const b = k === 'player' ? statBounds(it, [-1, 0, 53.3], [1, 2.45, 55.55]) : statBounds(it);   // проектор: бобины выше зоны клика
    return b ? boxPts(b[0], b[1]) : boxPts(it.mn, it.mx);
  }
  function hlUpdate(it, VP) {
    if (!it) { if (hlKey) { hl.style.display = 'none'; ui.use.style.visibility = ''; hlKey = ''; hlRect = ''; } return; }
    const CW = canvas.clientWidth, CH = canvas.clientHeight;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, behind = false;
    for (const [x, y, z] of hlPoints(it)) {
      const cx = VP[0] * x + VP[4] * y + VP[8] * z + VP[12], cy = VP[1] * x + VP[5] * y + VP[9] * z + VP[13], cw = VP[3] * x + VP[7] * y + VP[11] * z + VP[15];
      if (cw < 0.05) { behind = true; continue; }                    // угол за плоскостью камеры — проекция бессмысленна
      const sx = (cx / cw * 0.5 + 0.5) * CW, sy = (1 - (cy / cw * 0.5 + 0.5)) * CH;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    if (behind) { x0 = -1e5; y0 = -1e5; x1 = 1e5; y1 = 1e5; }        // предмет вплотную, «шире камеры» → рамка на весь экран
    // отступ 8 px как в VotV, минимум 24 px. Предмет больше экрана: как в VotV (кадры 25:08/25:23 видео aZGrWFX8nyU) —
    // уголки прижимаются к самым краям экрана, рамка не сжимается и не прячется; подписи висят у уголков и могут уйти за край.
    const PAD = 8, MIN = 24;
    x0 = Math.round(x0) - PAD; y0 = Math.round(y0) - PAD; x1 = Math.round(x1) + PAD; y1 = Math.round(y1) + PAD;
    if (x1 - x0 < MIN) { const c = (x0 + x1) / 2; x0 = Math.round(c - MIN / 2); x1 = x0 + MIN; }
    if (y1 - y0 < MIN) { const c = (y0 + y1) / 2; y0 = Math.round(c - MIN / 2); y1 = y0 + MIN; }
    // низ — как в VotV (25:23): нижние уголки останавливаются над кнопкой действия, чтобы она оставалась на экране
    x0 = clamp(x0, 0, CW - MIN); y0 = clamp(y0, 0, CH - 30 - MIN); x1 = clamp(x1, x0 + MIN, CW); y1 = clamp(y1, y0 + MIN, CH - 30);
    const rect = `${x0},${y0},${x1},${y1}`;
    if (rect !== hlRect) {
      hlRect = rect; const w = x1 - x0, h = y1 - y0, arm = Math.round(clamp(Math.min(w, h) * 0.18, 8, 16));
      hl.style.transform = `translate(${x0}px,${y0}px)`; hl.style.width = w + 'px'; hl.style.height = h + 'px';
      for (const c of hlC) { c.style.width = arm + 'px'; c.style.height = arm + 'px'; }
    }
    const hint = hintFor(it), name = it.kind === 'exhibit' || it.kind === 'disc' ? (it.ref && it.ref.v ? short(it.ref.v.title, 46) : 'Диск') : it.kind === 'seat' ? `Кресло · ряд ${it.ref.row}, место ${it.ref.num}` : it.kind === 'pkey' ? it.ref.name : HL_NAMES[it.kind] || it.kind;
    const key = name + '|' + hint;
    if (key !== hlKey) {
      hlKey = key;
      const acts = [], cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
      let verb = '';
      for (const part of hint.split(' · ')) {
        const m = part.match(/^(.*?(?:E|ЛКМ|колесо)[^—]*?)\s—\s(.+)$/);
        if (m) { const act = cap(m[2].replace(/\s*«[^»]*»/g, '').trim()); acts.push(`${act} — ${m[1].trim()}`); if (!verb) verb = act.split(/[\s(:]/)[0]; }
        else acts.push(part);
      }
      hlName.textContent = name; hlActs.textContent = acts.join('\n');
      hlBtn.textContent = verb; hlBtn.style.display = verb ? 'block' : 'none';
      hl.style.display = 'block'; ui.use.style.visibility = 'hidden';
    }
  }
  // == SECTION: render ==
  // ------- кадр
  let raf = 0, last = 0, t0 = 0, disposed = false;
  function size() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25), w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  const FOV = 75 * Math.PI / 180;
  const FAR = 260, LOG_FC = 2 / Math.log2(FAR + 1);   // logarithmic depth constant (gl_FragDepth = log2(1 + w) · FC / 2)
  const drawProp = (model, first, count, layer = -1) => {
    gl.uniformMatrix4fv(uM('uModel'), false, model); gl.uniform1f(uM('uObjLayer'), layer);
    gl.drawArrays(gl.TRIANGLES, first, count);
  };
  let lastHint = null, lastHud = null, lastHot = null, fogK = 0, fogT = 0;
  let scrLookT = 0, dotHidden = false;
  function render(t) {
    size();
    if (texDirty) { gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); texDirty = false; }
    const W = canvas.width, H = canvas.height, asp = W / H;
    const bob = moving && !st.seat ? Math.sin(walk) * 0.02 : 0;
    const eye = [cam.x, cam.feet + EYE + cam.step + bob, cam.z];
    const fw = fwd();
    const V = m4.look(eye, [eye[0] + fw[0], eye[1] + fw[1], eye[2] + fw[2]], [0, 1, 0]);
    const P = m4.persp(FOV, asp, 0.04, FAR);
    const VP = m4.mul(P, V);
    if (st.vfull) {                                          // фильм в фулскрине YouTube: сцену не видно — не рисуем, звук идёт как обычно
      if (!st.seat || st.proj < 0) setVFull(false);
      else if (document.fullscreenElement && document.fullscreenElement !== sceneRoot) { filmSound(); return; }   // сцену не видно — не рисуем
    }
    const hall = cam.z > 60.6;
    // туман без скачков: доля «зала» плавно растёт в полосе 2 м у дверей (по позиции) + сглаживание по времени (~0.4 с);
    // плотность интерполируется геометрически (экспонента остаётся гладкой), цвет — линейно
    const fogTgt = clamp((cam.z - 59.6) / 2.0, 0, 1), fogS = fogTgt * fogTgt * (3 - 2 * fogTgt);
    fogK += (fogS - fogK) * (fogT ? 1 - Math.exp(-Math.max(0, t - fogT) * 2.5) : 1); fogT = t;
    const fogC = [0.03 + (0.006 - 0.03) * fogK, 0.008 + (0.0015 - 0.008) * fogK, 0.009 + (0.002 - 0.009) * fogK];
    const fogD = 0;   // тумана нет нигде — ни в зале, ни в атриуме / фойе (просьба 2026-12-12 «туман не нужен»)
    const [RW, RH] = pfxBegin(W, H); gl.viewport(0, 0, RW, RH);              // postfx: сцена — в FBO пониженного разрешения
    gl.clearColor(fogC[0], fogC[1], fogC[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.useProgram(pMain);
    gl.uniformMatrix4fv(uM('uVP'), false, VP); gl.uniform1f(uM('uLogDepthFC'), LOG_FC); gl.uniform3fv(uM('uCam'), eye); gl.uniform1f(uM('uTime'), t);
    gl.uniform1f(uM('uExp'), 1.0);
    const nl = pickLights(eye, t);
    gl.uniform1i(uM('uNL'), nl);
    gl.uniform3fv(uM('uLPos'), LP); gl.uniform3fv(uM('uLCol'), LC); gl.uniform1fv(uM('uLRad'), LR); gl.uniform3fv(uM('uLMin'), LMn); gl.uniform3fv(uM('uLMax'), LMx);
    gl.uniform3f(uM('uAmb'), 0.016, 0.006, 0.006);
    const ha = 0.008 + 0.03 * st.house; gl.uniform3f(uM('uAmbHall'), ha, ha * 0.35, ha * 0.35);
    gl.uniform1f(uM('uHouse'), st.house);
    gl.uniform1f(uM('uFogD'), fogD); gl.uniform3fv(uM('uFogC'), fogC);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.uniform1i(uM('uTex'), 0);
    pumpVideo(t); filmSound();
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, vtex); gl.uniform1i(uM('uVid'), 1);
    gl.uniform1f(uM('uVidOn'), vidHas ? 1 : 0); gl.uniform1f(uM('uVidAsp'), vidW / vidH);
    gl.activeTexture(gl.TEXTURE0);
    // экран — источник света зала (виден пропорционально раскрытию занавеса)
    stepScreenLight(Math.min(0.1, Math.max(0, t - scrLastT))); scrLastT = t;
    gl.uniform3fv(uM('uScrL'), scrL); gl.uniform1f(uM('uScrK'), hall ? 11 * st.curO : 0);
    gl.uniform4fv(uM('uScrR'), BEAM_SCR); gl.uniform1f(uM('uScrZ'), SCR.z); gl.uniform1i(uM('uScrN'), 12);
    gl.uniform1f(uM('uScreenLayer'), st.proj); gl.uniform1f(uM('uScreenOn'), st.curO > 0.05 ? 1 : 0); gl.uniform1f(uM('uIdleLayer'), L_IDLE);
    // статика
    gl.bindVertexArray(gStat.vao); drawProp(m4.id(), 0, gStat.count);
    // динамика
    gl.bindVertexArray(gProps.vao);
    for (const ex of exhibits) if (ex.where === 'stand' && ex.v) drawProp(ex.disc, P_DISC, P_DISC_N, ex.i);
    for (const ex of exhibits) if (ex.where === 'world' && ex.ph) { const ph = ex.ph; drawProp(m4.chain(m4.T(ph.p[0], ph.p[1], ph.p[2]), m4.ry(ph.yaw), m4.rx(ph.tilt), m4.ry(ph.spin), m4.S(0.15)), P_DISC, P_DISC_N, ex.i); }
    // диск в проекторе крутится только пока фильм идёт; на паузе / после конца стоит на месте (2026-12-12)
    if (discT0 >= 0 && st.proj >= 0 && !userPause && ifr) discAng -= Math.min(0.1, Math.max(0, t - discT0)) * 2.2;
    discT0 = t;
    if (st.proj >= 0) drawProp(m4.chain(m4.T(0, 1.032, 54), m4.ry(discAng), m4.S(0.15)), P_DISC, P_DISC_N, st.proj);
    // монумент: стоит ребром на латунной опоре, наклонён назад на ~12°, медленно поворачивается (оборот ~50 с)
    drawProp(m4.chain(m4.T(0, 1.66, 24), m4.ry(t * 0.125), m4.rx(-0.21), m4.T(0, 1.55, 0), m4.rx(Math.PI / 2), m4.S(1.55)), P_MONO, P_MONO_N, -1);
    drawKeys(drawProp);                                                     // клавиши пульта перед проектором (SECTION: player-keys)
    for (const d of doors) drawProp(doorM(d), P_DOOR, P_DOOR_N);
    const la = 0.8 + 1.5 * st.curO;
    drawProp(m4.chain(m4.T(...levers[0].pivot), m4.rx(la)), P_LEV, P_LEV_N);
    drawProp(m4.chain(m4.T(...levers[1].pivot), m4.rz(-la)), P_LEV, P_LEV_N);
    drawProp(m4.chain(m4.T(-4.6, 1.5, 60.65), m4.rx(Math.PI / 2 + (st.hallLight ? -0.45 : 0.45))), P_SW, P_SW_N);   // тумблер: вверх — свет вкл
    // занавес
    const movingCur = Math.abs(st.curT - st.curO) > 0.001;
    if (movingCur || curDirty) { buildCurtain(st.curO, t, movingCur); gl.bindBuffer(gl.ARRAY_BUFFER, gCur.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, curtainBuf); curDirty = movingCur; }
    gl.bindVertexArray(gCur.vao); drawProp(m4.id(), 0, gCur.count);
    // луч проектора
    // луч горит, только пока идёт фильм (пауза / нет диска / нет кадра — плавно гаснет за ~0.5 с)
    const beamOn = st.proj >= 0 && vidHas && !!vid && !vid.paused && !userPause;
    const bdt = Math.min(0.1, Math.max(0, t - beamLastT)); beamLastT = t;
    beamS += ((beamOn ? 1 : 0) - beamS) * (1 - Math.exp(-bdt * 4));
    const beam = beamS * clamp((st.curO - 0.3) / 0.5, 0, 1);
    if (beam > 0.003 && hall) {
      const ff = Math.floor(t * 24);                       // мерцание обтюратора ~24 Гц + случайный разброс яркости кадра
      if (ff !== flickF) { flickF = ff; flickV = 0.93 + 0.07 * Math.random(); }
      const flick = flickV * (0.97 + 0.03 * Math.sin(t * Math.PI * 48));
      gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); gl.depthMask(false);   // альфу кадра не трогаем: в ней метка «здесь фильм» для postfx
      gl.useProgram(pBeam); gl.bindVertexArray(vaoBeam);
      gl.uniformMatrix4fv(uB('uVP'), false, VP); gl.uniform1f(uB('uLogDepthFC'), LOG_FC); gl.uniform3fv(uB('uCam'), eye);
      gl.uniform1f(uB('uTime'), t); gl.uniform1f(uB('uBeam'), beam); gl.uniform1f(uB('uFlick'), flick);
      gl.uniform4fv(uB('uPl'), beamPl); gl.uniform3fv(uB('uAp'), AP); gl.uniform1f(uB('uScrZ'), SC[0][2]); gl.uniform4fv(uB('uScr'), BEAM_SCR);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, vtex); gl.uniform1i(uB('uVid'), 1); gl.activeTexture(gl.TEXTURE0);
      gl.uniform1f(uB('uVidLod'), Math.max(0, Math.log2(Math.max(vidW, 1) / 24))); gl.uniform1f(uB('uVidAsp'), vidW / vidH);
      gl.drawArrays(gl.TRIANGLES, 0, BEAM_N);
      gl.depthMask(true); gl.disable(gl.BLEND);
      gl.useProgram(pMain);
    }
    // диск в руке (поверх всего)
    if (st.hand >= 0 && !st.seat) {
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.bindVertexArray(gProps.vao);
      const C = new Float32Array([V[0], V[4], V[8], 0, V[1], V[5], V[9], 0, V[2], V[6], V[10], 0, eye[0], eye[1], eye[2], 1]);
      const sway = moving ? Math.sin(walk) * 0.008 : 0;
      drawProp(m4.chain(C, m4.T(0.2 + sway, -0.17 + Math.abs(Math.cos(walk)) * 0.006, -0.42), m4.ry(-0.25), m4.rx(1.15), m4.rz(0.15), m4.S(0.1)), P_DISC, P_DISC_N, st.hand);
    }
    pfxEnd(W, H, eye, fw, asp);                                                           // postfx: апскейл + дизеринг на экран
    // интерфейс
    const tg = target();
    hlUpdate(tg, VP);                                                       // highlight: рамка-уголки как в VotV
    // подсказки/тосты внизу экрана убраны; остаётся только аварийное сообщение (say(..., ≥30 c): «нет видео в ленте»)
    const h = st.msgT >= 20 ? st.msg : '';
    if (h !== lastHint) { ui.use.textContent = h; ui.use.style.display = h ? 'block' : 'none'; lastHint = h; }
    const hot = !!tg; if (hot !== lastHot) { ui.dot.classList.toggle('hot', hot); lastHot = hot; }
    // прицел гаснет, пока смотришь на экран (не мешает фильму); отвёл взгляд — снова виден (2026-12-12)
    { let onScr = false;
      if (fw[2] > 1e-3 && eye[2] < SCR.z) { const k = (SCR.z - eye[2]) / fw[2], hx2 = eye[0] + fw[0] * k, hy2 = eye[1] + fw[1] * k;
        onScr = Math.abs(hx2 - SCR.cx) < SCR.w / 2 && Math.abs(hy2 - SCR.cy) < SCR.h / 2; }
      scrLookT = onScr ? (scrLookT || t) : 0;
      const hide = onScr; if (hide !== dotHidden) { dotHidden = hide; ui.dot.style.opacity = hide ? '0' : ''; } }
    if (volT > 0) volT -= 1 / 60;
    const vb = Math.round(masterVol * 10);
    const hudTxt = volT > 0 ? `ГРОМКОСТЬ ${'▮'.repeat(vb)}${'▯'.repeat(10 - vb)} ${Math.round(masterVol * 100)}%${soundOn ? '' : ' · ЗВУК ВЫКЛ'}` : '';   // HUD: только шкала громкости при изменении
    if (hudTxt !== lastHud) { ui.hud.textContent = hudTxt; ui.hud.style.display = hudTxt ? 'block' : 'none'; lastHud = hudTxt; }
  }
  let curDirty = true;
  // счётчик FPS (asked 2026-12-12): справа сверху, среднее за полсекунды; красный < 60, жёлтый < 120, зелёный — от 120
  let fpsN = 0, fpsT = 0, fpsSig = '';
  function fpsTick(now) {
    if (!fpsT) { fpsT = now; fpsN = 0; return; }
    fpsN++;
    if (now - fpsT < 500) return;
    const f = Math.round(fpsN * 1000 / (now - fpsT)), col = f < 60 ? '#ff3b30' : f < 120 ? '#ffd60a' : '#30d158';
    fpsN = 0; fpsT = now;
    if (!ui.fps) return;
    const sig = f + col;
    if (sig !== fpsSig) { fpsSig = sig; ui.fps.textContent = String(f); ui.fps.style.color = col; }
  }
  function frame(now) {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    fpsTick(now);
    if (!t0) { t0 = now; last = now; }
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const t = (now - t0) / 1000;
    update(dt, t); stepDiscs(dt); render(t); syncVideo();
  }
  // == SECTION: adopt == (asked 2026-12-12): «магия» pressed on /watch (or /shorts) while that video is loaded in the page's
  // player — playing or paused: it becomes the film at once. Its disc is already in the projector, the curtain is open, the film
  // goes on from the same moment (paused if it was paused). Elsewhere (home, subscriptions, a channel's list) nothing changes:
  // projector empty, curtain closed. Leaving the scene leaves the video playing / paused as it was, with its own sound back.
  adoptWatched();
  function adoptWatched() {
    const cv = currentVideo(); if (!cv) return;
    const p = pagePlayer(); if (!p) return;
    let s = -1, id = '';
    try { s = p.getPlayerState(); const vd = p.getVideoData && p.getVideoData(); id = (vd && vd.video_id) || ''; } catch (_) { return; }
    if (id !== cv.id || s === 0) return;                  // that video is loaded (playing, paused, buffering, not started yet); not ended
    const i = vids.findIndex((v) => v.id === id);
    if (i < 0 || !exhibits[i]) return;
    try { adopted = { muted: p.isMuted(), vol: p.getVolume() }; } catch (_) { adopted = { muted: false, vol: 100 }; }
    pageSnd = adopted; snapYtPrefs(); pinQuality(p);        // pinQuality: тот же hd1080, что у диска из библиотеки (loadVideo); при выходе — прежняя настройка
    exhibits[i].where = 'player'; st.proj = i;
    ifr = mp = p; vid = findVideo(p); lastVT = -1; vidHas = false;
    userPause = s === 2;
    showT = vid ? vid.currentTime : 0; playAt = performance.now();
    st.curT = 1; st.curO = 1;
    // фильм уже идёт — сразу в зал: центральное кресло 3-го ряда от экрана, взгляд на экран (2026-12-12)
    const seat = seats.find((q) => q.row === 3 && q.x === 0);
    if (seat) {
      st.seat = seat; cam.x = seat.x; cam.z = seat.z; cam.feet = seat.fy; cam.vy = 0;
      const ey = seat.fy + 1.12;
      cam.yaw = Math.atan2(SCR.cx - seat.x, SCR.z - seat.z); cam.pitch = Math.atan2(SCR.cy - ey, Math.hypot(SCR.cx - seat.x, SCR.z - seat.z));
      say('E — встать · Пробел — пауза · M — звук', 6);
    }
    applyAudio(); consoleState();
  }
  if (!vids.length) say('В ленте не нашлось видео — откройте главную YouTube и запустите заново', 30);
  raf = requestAnimationFrame(frame);
  // отладочная ручка (для автотестов агента)
  const dbg = { st, cam, use, toggleCurtain, buildLibrary, openLib, closeLib, lib: () => ({ ...lib, n: vids.length, first: vids[0] && vids[0].title }), releaseDisc, exhibits, tp(x, z, yaw = cam.yaw, pitch = 0) { st.seat = null; cam.x = x; cam.z = z; cam.feet = floorAt(x, z); cam.vy = 0; cam.step = 0; cam.yaw = yaw; cam.pitch = pitch; }, target: () => { const t = target(); return t && { kind: t.kind, hint: hintFor(t) }; }, vid: () => ({ has: !!vid, tex: vidHas, paused: vid ? vid.paused : null, t: vid ? +vid.currentTime.toFixed(1) : 0, vol: vid ? vid.volume : 0, muted: vid ? vid.muted : null, w: vidW, h: vidH, ps: mp ? mp.getPlayerState() : null, apiMuted: mp ? mp.isMuted() : null, apiVol: mp ? mp.getVolume() : null, frame: !!ifr }) };
  window.__elxCinema = dbg; undo.push(() => { if (window.__elxCinema === dbg) delete window.__elxCinema; });

  return {
    dispose() {
      disposed = true; cancelAnimationFrame(raf);
      unloadVideo();
      imgs.forEach((im) => { im.onload = null; });
      undo.forEach((f) => { try { f(); } catch (_) {} });
      const ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext();
    },
  };
}
