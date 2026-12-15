// @name YouTube: врата (Сцена V2 — SGC, звёздные врата, кинозал 3D)
// @match youtube.com
// @auto
/* @css
#gate-btn{position:fixed;left:300px;top:12px;height:32px;box-sizing:border-box;z-index:2147482200;cursor:pointer;border:0;border-radius:8px;padding:0 12px;margin:0;background:var(--yt-spec-badge-chip-background,rgba(255,255,255,.1));color:var(--yt-spec-text-primary,#f1f1f1);font:500 14px/32px Roboto,Arial,sans-serif;white-space:nowrap;letter-spacing:0;text-shadow:none;box-shadow:none}
#gate-btn:hover{background:var(--yt-spec-button-chip-background-hover,rgba(255,255,255,.2))}
#gate-btn.on{background:var(--yt-spec-text-primary,#f1f1f1);color:var(--yt-spec-base-background,#0f0f0f)}
#magic-gate{position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:2147482100;background:#05060c;overflow:hidden;cursor:crosshair}
#magic-gate canvas{position:absolute;left:0;top:0;width:100%;height:100%;display:block;outline:none}
#magic-gate .mh-video{position:absolute;left:0;top:0;width:1280px;height:720px;border:0;margin:0;pointer-events:none}
#magic-gate .mh-vig{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 58%,rgba(0,0,0,.5) 100%)}
#magic-gate .mh-dot{transition:opacity .4s;position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px 0 0 -2px;border-radius:50%;background:rgba(255,240,215,.95);box-shadow:0 0 0 1px rgba(0,0,0,.75);pointer-events:none;z-index:5}
#magic-gate.mh-vfull .mh-dot,#magic-gate.mh-vfull .mh-vig,#magic-gate.mh-vfull .mh-fps{display:none}
#magic-gate .mh-fps{position:absolute;right:24px;top:10px;font:700 16px/1 Consolas,"Courier New",monospace;color:#30d158;text-shadow:0 0 3px #000,0 1px 2px #000;pointer-events:none;z-index:6}
html.elx-vfull #magic-gate{visibility:hidden!important}
html.elx-vfull #gate-btn,html.elx-vfull #gate-btn{display:none!important}
#magic-gate .mh-dot.hot{width:8px;height:8px;margin:-4px 0 0 -4px;background:transparent;border:2px solid rgba(255,200,80,.9);box-sizing:border-box}
#magic-gate .mh-use{position:absolute;left:50%;top:calc(50% + 30px);transform:translateX(-50%);padding:5px 12px;border-radius:6px;background:rgba(18,12,4,.66);color:#ffd77a;font:600 14px/1.3 Roboto,Arial,sans-serif;pointer-events:none;white-space:nowrap;display:none}
#magic-gate .mh-hud{position:absolute;left:22px;bottom:22px;padding:8px 14px;border-radius:8px;background:rgba(0,0,0,.38);color:#ffc84a;font:700 13px/1.4 Roboto,Arial,sans-serif;letter-spacing:.03em;pointer-events:none;max-width:44vw;white-space:pre-line;display:none}
#magic-gate .mh-hint{position:absolute;left:50%;bottom:28px;transform:translateX(-50%);padding:9px 16px;border-radius:10px;background:rgba(10,8,16,.74);color:#f3e3c0;font:15px/1.35 Roboto,system-ui,sans-serif;pointer-events:none;transition:opacity .8s;text-align:center;max-width:80vw}
#magic-gate .mh-lib{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(560px,90vw);box-sizing:border-box;padding:18px 20px;background:rgba(14,9,6,.97);border:1px solid #7a5a2a;border-radius:6px;color:#ffc060;font:14px/1.4 Consolas,"Courier New",monospace;cursor:default;box-shadow:0 10px 40px rgba(0,0,0,.6)}
#magic-gate .mh-lib-h{font-weight:700;font-size:15px;letter-spacing:.08em;margin-bottom:12px;color:#ffb040}
#magic-gate .mh-lib-tabs{display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap}
#magic-gate .mh-lib button{cursor:pointer;border:1px solid #7a5a2a;background:#20160c;color:#ffc060;font:600 13px Consolas,"Courier New",monospace;padding:6px 12px;border-radius:4px}
#magic-gate .mh-lib button:hover{background:#3a2810}
#magic-gate .mh-lib button.on{background:#ffb040;color:#1a1008;border-color:#ffb040}
#magic-gate .mh-lib input{display:block;width:100%;box-sizing:border-box;margin:0 0 10px;padding:7px 10px;background:#0a0704;border:1px solid #7a5a2a;border-radius:4px;color:#ffd890;font:14px Consolas,"Courier New",monospace;outline:none}
#magic-gate .mh-lib-row{display:flex;gap:8px}
#magic-gate .mh-lib-row .mh-lib-x{margin-left:auto}
#magic-gate .mh-lib-st{margin-top:10px;color:#d8a860;min-height:1.4em}
#magic-gate .mh-err{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);color:#ffb0b0;font:16px system-ui,sans-serif;text-align:center;max-width:70vw}
*/

if (window !== window.top) return;                    // внутри iframe кинозала (страница /watch) — не запускаемся
// ---------------------------------------------------------------- кнопка
const btn = panel.el('button', { id: 'gate-btn', type: 'button', text: 'врата', title: 'Сцена V2: база SGC, звёздные врата и кинозал (3D)' });
let session = null;
btn.addEventListener('click', () => { session ? closeHouse() : openHouse(); });
panel.mount(btn);
panel.cleanup(() => closeHouse());

function closeHouse() {
  if (!session) return;
  const s = session; session = null;
  try { s.dispose(); } catch (e) { console.warn('[magic-cinema]', e); }
  btn.textContent = 'врата'; btn.classList.remove('on'); btn.style.display = '';
}

function openHouse() {
  const root = panel.el('div', { id: 'magic-gate' });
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
  // во весь экран — СРАЗУ, пока нажатие на кнопку ещё действует (2026-12-13): сцена строится синхронно, и у «Врат» постройка
  // занимала до 6 с, а браузер принимает запрос фулскрина только ~5 с после нажатия — сцена оставалась в окне («Permissions check failed»)
  let fsEarly = null;
  try { if (root.requestFullscreen) fsEarly = root.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); } catch (_) {}
  btn.textContent = 'врата'; btn.classList.add('on'); btn.style.display = 'none';   // кнопки «выйти» нет: из игры выходят через дверь «ВЫХОД» (2026-12-12)
  try { document.activeElement && document.activeElement.blur(); } catch (_) {}
  let world = null;
  try {
    world = createCinema(canvas, { root, dot, use, hud, hint, fps }, { onEsc: () => closeHouse(), fsEarly });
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
  const SIGN_LAYERS = 4, L_SIGN0 = NV, L_CONSOLE = NV + SIGN_LAYERS, L_IDLE = L_CONSOLE + 1, L_LIB = L_IDLE + 1, L_GLYPH = L_LIB + 1, L_CRT0 = L_LIB + 2, L_CRT1 = L_LIB + 3, NLAYERS = L_LIB + 4;
  const TS = 512;

  // ------- геометрия
  const M = { MARB: 0, PLAS: 1, STAT: 2, FAB: 3, CARP: 4, EMIT: 5, METAL: 6, TEX: 7, WOOD: 8, SCREEN: 9, DISC: 10, CEIL: 11, CONC: 12, GRATE: 13, HAZ: 14, GATE: 15, GTRACK: 16, EH: 17, SKY: 18, POOL: 19, TERR: 20, LEAF: 21, PREC: 22, IRIS: 23 };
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
    FOY: [[-14.02, -0.5, 47.38], [14.02, 6.02, 60.02]],
    GR: [[-8.02, -0.5, -0.62], [8.02, 13.02, 20.02]],        // зал врат (до задней стены)
    CR: [[-7.02, 3.1, 20.28], [7.52, 7.22, 27.32]],          // контрольная
    BR: [[-7.02, 7.3, 20.28], [7.02, 10.62, 27.32]],         // брифинг
    SH: [[8.48, -0.5, 13.98], [12.32, 7.22, 28.02]],         // лестничный холл
    MC: [[-12.02, -0.5, 28.38], [12.32, 3.02, 31.42]],       // главный коридор
    WC: [[-12.02, -0.5, 7.98], [-7.98, 4.82, 28.42]],        // западный коридор и тамбур C-3L
    CC: [[-1.52, -0.5, 31.38], [2.07, 3.02, 47.42]],         // коридор к кинозалу (до створок лифта: ниша была вне зон света — чёрная дыра)
    HALL: [[-14.02, -9.5, 60.58], [14.02, 10.02, 84.04]],      // зал после перестройки 2026-12-12: пол до −7,1, торец z=83,86
  };
  const light = (pos, col, k, rad, zone, o = {}) => lights.push({ pos, col, k, rad, zone, ...o });

  // == SECTION: sgc-geo == (Сцена V2 «врата»: комплекс SGC вместо атриума и галерей V1; план — D:/random/_tools/scene-v2/DESIGN.md §1)
  // зал врат x[-8,8] z[0,20] h13 · контрольная x[-7,7] z[20.3,27.3] пол 3.2 · брифинг над ней (пол 7.4, только виден) ·
  // лестничный холл x[8.5,12.3] z[14,28] · главный коридор z[28.4,31.4] · западный коридор + тамбур гермодвери C-3L ·
  // коридор к кинозалу x[-1.5,1.5] z[31.9,47.4] → фойе и зал V1 (z≥48) без изменений
  const CONC = hx('#3a3f47'), CONCD = hx('#2b2e33'), CONCF = hx('#2b2d30'), CORU = hx('#6e6a60'), CORL = hx('#3d3f3c');
  const STEELB = hx('#4a5866'), BLUED = hx('#3d5a78'), BLAST = hx('#6f7f8c'), REDL = hx('#ff3a2a'), WARM = [1.0, 0.82, 0.62];
  const BEIGE = hx('#cfc6b0'), CARPG = hx('#3c4048'), RAMPM = hx('#55595f'), CEILG = hx('#55575c');
  // ориентированный бокс: центр c, оси ex/ey/ez (ортонорм.), полуразмеры a,b,d
  function OBOX(c, ex, ey, ez, a, b, d, mat, col) {
    const P = (i, j, k) => [c[0] + ex[0] * a * i + ey[0] * b * j + ez[0] * d * k, c[1] + ex[1] * a * i + ey[1] * b * j + ez[1] * d * k, c[2] + ex[2] * a * i + ey[2] * b * j + ez[2] * d * k];
    const F = [[ex, [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]]], [ex.map((v) => -v), [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]]],
      [ey, [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]]], [ey.map((v) => -v), [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1]]],
      [ez, [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]], [ez.map((v) => -v), [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]]];
    for (const [n, q] of F) { const v = q.map(([i, j, k]) => P(i, j, k)); for (const t of [0, 1, 2, 0, 2, 3]) push(v[t], n, [v[t][0] + v[t][2], v[t][1]], col, mat); }
  }
  const norm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // брус между двумя точками (сечение w×h, «верх» сечения ближе к up)
  function BEAM(p0, p1, w, h, mat, col, up = [0, 1, 0]) {
    const ez = norm3([p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]); let ex = cross3(up, ez);
    if (Math.hypot(...ex) < 1e-4) ex = cross3([1, 0, 0], ez); ex = norm3(ex); const ey = cross3(ez, ex);
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
    OBOX([(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2], ex, ey, ez, w / 2, h / 2, L / 2, mat, col);
  }
  const HZ = (x0, y0, z0, x1, y1, z1) => B(x0, y0, z0, x1, y1, z1, M.HAZ, [1, 1, 1]);           // жёлто-чёрная полоса
  const lamp = (x, y, z, nx, nz, zone, k = 5, rad = 8) => {                                      // настенный бра-бокс с тёплым светом
    const ax = Math.abs(nx) > 0.5;
    if (ax) { B(x, y - 0.16, z - 0.22, x + nx * 0.22, y + 0.16, z + 0.22, M.METAL, DARKM); B(x + nx * 0.22, y - 0.12, z - 0.18, x + nx * 0.235, y + 0.12, z + 0.18, M.EMIT, [1, 0.8, 0.55]); }
    else { B(x - 0.22, y - 0.16, z, x + 0.22, y + 0.16, z + nz * 0.22, M.METAL, DARKM); B(x - 0.18, y - 0.12, z + nz * 0.22, x + 0.18, y + 0.12, z + nz * 0.235, M.EMIT, [1, 0.8, 0.55]); }
    light([x + nx * 0.6, y - 0.2, z + nz * 0.6], WARM, k, rad, zone);
  };
  const klaxon = (x, y, z, nx, nz) => {                                                           // красный клаксон-маячок (не мигает)
    if (Math.abs(nx) > 0.5) { B(x, y - 0.1, z - 0.1, x + nx * 0.12, y + 0.1, z + 0.1, M.METAL, DARKM); LATHE([x + nx * 0.12, y, z], 'x', [[0.09, 0], [0.09, nx * 0.1], [0.05, nx * 0.16], [0, nx * 0.17]], 10, M.EMIT, [0.35, 0.03, 0.02]); }
    else { B(x - 0.1, y - 0.1, z, x + 0.1, y + 0.1, z + nz * 0.12, M.METAL, DARKM); LATHE([x, y, z + nz * 0.12], 'z', [[0.09, 0], [0.09, nz * 0.1], [0.05, nz * 0.16], [0, nz * 0.17]], 10, M.EMIT, [0.35, 0.03, 0.02]); }
  };
  const pipeV = (x, z, y0, y1, r, col) => LATHE([x, y0, z], 'y', [[r, 0], [r, y1 - y0]], 8, M.METAL, col);
  const pipeX = (x0, x1, y, z, r, col) => LATHE([x0, y, z], 'x', [[r, 0], [r, x1 - x0]], 8, M.METAL, col);
  const pipeZ = (x, y, z0, z1, r, col) => LATHE([x, y, z0], 'z', [[r, 0], [r, z1 - z0]], 8, M.METAL, col);
  const cwall = (x0, z0, x1, z1, y0, y1, col = CONC) => B(x0, y0, z0, x1, y1, z1, M.CONC, col, { solid: true });
  const cfill = (x0, z0, x1, z1, y0, y1, col = CONC) => B(x0, y0, z0, x1, y1, z1, M.CONC, col);   // без коллизии (перемычки, верх стен)

  // ---------- общая плита пола под SGC и коридорами
  B(-13, -0.3, -0.6, 13, 0, 47.5, M.CONC, CONCF);

  // ================= ЗАЛ ВРАТ x[-8,8] z[0,20] y[0,13]
  B(-8, 13, 0, 8, 13.3, 20, M.CONC, CONCD);                                                       // потолок
  for (let z = 2; z < 20; z += 4.5) B(-8, 12.3, z, 8, 13, z + 0.45, M.CONC, CONCD);                // балки
  cwall(-8.5, -0.6, 8.5, 0, 0, 13.3);                                                             // север (за вратами)
  cwall(-8.5, 0, -8, 8, 0, 13.3); cwall(-8.5, 14, -8, 20.3, 0, 13.3); cfill(-8.5, 8, -8, 14, 4.5, 13.3);     // запад, проём C-3L z[8,14] h4.5
  cwall(8, 0, 8.5, 15.5, 0, 13.3); cwall(8, 17.5, 8.5, 20.3, 0, 13.3); cfill(8, 15.5, 8.5, 17.5, 2.6, 13.3);  // восток, проём C-1 z[15.5,17.5] h2.6
  // задняя стена z[20,20.3]: окна контрольной (y 3.9–6.3) и брифинга (y 8–10)
  cwall(-8.5, 20, -5, 20.3, 0, 13.3); cwall(5, 20, 8.5, 20.3, 0, 13.3);
  B(-5, 0, 20, 5, 3.9, 20.3, M.CONC, CONC, { solid: true });
  cfill(-5, 6.3, 20, 5, 8.0, 20.3); cfill(-5, 10, 20, 5, 13.3, 20.3);
  colliders.push({ x0: -5, z0: 20, x1: 5, z1: 20.3, y1: 13 });                                     // стекло окон (через окно не выпасть)
  // нижняя стена под окном: тёмные деревянные панели с люком, планки-предупреждения
  B(-5, 0.0, 19.94, 5, 3.15, 20, M.WOOD, hx('#4a2f20'));
  for (let x = -4.5; x < 4.6; x += 1.5) B(x - 0.02, 0.1, 19.92, x + 0.02, 3.1, 19.94, M.WOOD, hx('#1c130e'));
  B(-0.6, 0.0, 19.9, 0.6, 1.8, 19.94, M.METAL, hx('#33302c')); B(-0.62, 1.8, 19.88, 0.62, 1.86, 19.94, M.METAL, DARKM);   // люк
  HZ(-5.2, 3.18, 19.86, 5.2, 3.32, 20); HZ(-5.2, 7.28, 19.86, 5.2, 7.42, 20);
  // окна: стальные рамы и импосты
  for (const [y0, y1] of [[3.9, 6.3], [8.0, 10.0]]) {
    B(-5.1, y0 - 0.1, 19.88, 5.1, y0 + 0.01, 20.32, M.METAL, DARKM); B(-5.1, y1 - 0.01, 19.88, 5.1, y1 + 0.1, 20.32, M.METAL, DARKM);   // рама выступает на 1–2 см: в одной плоскости с подоконником и стеной она мерцала (z-fighting)
    for (const x of [-5, -1.67, 1.67, 5]) B(x - 0.06, y0, 20.08, x + 0.06, y1, 20.22, M.METAL, DARKM);   // три стекла, как в сериале: импост по центру резал врата пополам, если смотреть от компьютера
  }
  for (const s of [-1, 1]) { B(s * 6 - 0.18, 4.8, 19.86, s * 6 + 0.18, 5.2, 20, M.EMIT, [0.9, 0.12, 0.08]); light([s * 6, 5.0, 19.3], [1, 0.25, 0.15], 2.2, 4.5, Z.GR); }
  // шкафы-стойки и пульт-тумба у задней стены
  for (const s of [-1, 1]) {
    B(s * 2.6 - 0.4, 0, 19.2, s * 2.6 + 0.4, 1.7, 19.85, M.METAL, hx('#5a5f63'), { solid: true });
    for (let k = 0; k < 3; k++) B(s * 2.6 - 0.25 + k * 0.17, 1.2, 19.18, s * 2.6 - 0.15 + k * 0.17, 1.3, 19.2, M.EMIT, [0.1, 0.5, 0.15]);
    B(s * 2.6 - 0.3, 0.4, 19.18, s * 2.6 + 0.3, 1.0, 19.2, M.METAL, hx('#45494c'));
  }
  B(-0.45, 0, 18.7, 0.45, 1.05, 19.4, M.METAL, hx('#3c4045'), { solid: true });
  for (let k = 0; k < 4; k++) B(-0.3 + k * 0.17, 1.05, 18.8, -0.22 + k * 0.17, 1.09, 18.88, M.EMIT, [0.7, 0.06, 0.04]);
  // стены: панели-швы, трубы, кабели, бра, клаксоны
  for (let x = -6; x <= 6; x += 2.4) B(x - 0.03, 0, 0, x + 0.03, 13, 0.02, M.CONC, CONCD);          // швы выступают из стены (были утоплены в неё заподлицо — z-fighting)
  for (const x of [-5.6, -4.9, 4.9, 5.6]) pipeV(x, 0.25, 0, 13, 0.1, hx('#4b5056'));
  for (const s of [-1, 1]) {
    const xw = s * 8, n = -s;
    for (const z of s < 0 ? [3, 17] : [3, 9.5, 17]) lamp(xw, 4.6, z, n, 0, Z.GR, 4.5, 9);
    if (s < 0) lamp(xw, 5.75, 11, n, 0, Z.GR, 4.5, 9);                                               // над гермодверью C-3L (на z=9.5 бра сидело в ригеле её рамы)
    for (const z of [1.2, 1.6]) pipeZ(xw + n * 0.2, 10.5, 0, 20, 0.08, hx('#4b5056'));
    pipeZ(xw + n * 0.25, 11.0, 0, 20, 0.12, hx('#5a5550'));
    for (const [z0, z1] of s < 0 ? [[1, 7.7], [14.3, 16.35]] : [[1, 15.3], [17.7, 19]]) B(xw + n * 0.02, 2.4, z0, xw + n * 0.1, 2.5, z1, M.METAL, DARKM);   // кабель-канал: обходит проёмы C-3L и C-1 и створку C-2 (раньше висел поперёк дверей)
    for (const z of s < 0 ? [2.5, 6.8, 15] : [2.5, 6.8, 11, 15]) B(xw + n * 0.0, 1.5, z - 0.25, xw + n * 0.18, 2.1, z + 0.25, M.METAL, hx('#5c6064'));   // щитки (на западной стене z=11 — это проём C-3L: щиток висел в воздухе)
  }
  klaxon(-8, 5.0, 7.3, 1, 0); klaxon(8, 3.2, 18.3, -1, 0); klaxon(-5.5, 9, 0, 0, 1); klaxon(5.5, 9, 0, 0, 1);
  // прожекторы над вратами и общий заливающий свет
  for (const s of [-1, 1]) { B(s * 4.2 - 0.35, 10.6, 0.0, s * 4.2 + 0.35, 11.1, 0.6, M.METAL, DARKM); B(s * 4.2 - 0.28, 10.65, 0.6, s * 4.2 + 0.28, 11.05, 0.62, M.EMIT, [1, 0.86, 0.7]); }
  light([0, 9.5, 3.5], [0.85, 0.82, 0.8], 9, 14, Z.GR);
  for (const s of [-1, 1]) light([s * 3.2, 7.5, 8.5], [0.9, 0.88, 0.85], 6, 10, Z.GR);                 // заливка врат спереди (прожекторы на треногах/потолке)
  light([0, 11.5, 12], [0.8, 0.8, 0.82], 9, 18, Z.GR);
  light([0, 3.0, 16], WARM, 5, 9, Z.GR);
  // C-3L: рама гермодвери (створки — стадия 2), полосы над проёмом
  B(-8.0, 4.5, 7.7, -7.85, 4.9, 14.3, M.METAL, BLAST); HZ(-7.98, 4.9, 7.7, -7.9, 5.25, 14.3);
  B(-8.0, 0, 7.7, -7.85, 4.5, 8.0, M.METAL, BLAST); B(-8.0, 0, 14.0, -7.85, 4.5, 14.3, M.METAL, BLAST);
  // C-2 (заперта, панель) и рама C-1
  B(-8.0, 0, 16.5, -7.94, 2.6, 18.5, M.METAL, BLUED); HZ(-7.99, 2.65, 16.4, -7.92, 2.9, 18.6);
  HZ(7.92, 2.65, 15.4, 7.99, 2.9, 17.6); B(7.85, 0, 15.3, 8.0, 2.75, 15.5, M.METAL, DARKM); B(7.85, 0, 17.5, 8.0, 2.75, 17.7, M.METAL, DARKM);
  // разметка пола: U «KEEP CLEAR» вокруг низа рампы
  HZ(-3.5, 0, 10.4, -3.2, 0.006, 14.2); HZ(3.2, 0, 10.4, 3.5, 0.006, 14.2); HZ(-3.5, 0, 13.9, 3.5, 0.006, 14.2);
  // прожекторы на треногах у рампы
  for (const s of [-1, 1]) {
    const x = s * 3.3, z = 9.0;
    for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; BEAM([x, 1.5, z], [x + Math.cos(a) * 0.45, 0, z + Math.sin(a) * 0.45], 0.04, 0.04, M.METAL, DARKM); }
    BEAM([x, 1.5, z], [x, 1.9, z], 0.05, 0.05, M.METAL, DARKM);
    B(x - 0.22, 1.9, z - 0.18, x + 0.22, 2.25, z + 0.18, M.METAL, hx('#2a2c30'));
    light([x - s * 0.6, 2.1, z - 0.7], WARM, 2.5, 6, Z.GR);
  }

  // ---------- ВРАТА (центр GC, лицо на +z). Статика: внешнее кольцо, шевроны (корпуса), клампы, люлька, помост.
  // Внутренний трек с глифами и линзы шевронов — props (вращение / яркость), см. SECTION: gate-props
  const GC = [0, 3.45, 3.0], GR_OUT = 3.35, GR_TR = 2.95, GR_IN = 2.45, GZF = 0.375;
  // кольцо с uv = (длина дуги, радиус): материал GATE рисует рельеф по ним
  function GRING(c, rIn, rOut, zf, zb, seg, mat, col, a0 = 0, a1 = Math.PI * 2) {
    const P = (r, a, z) => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a), c[2] + z];
    for (let j = 0; j < seg; j++) {
      const t0 = a0 + (a1 - a0) * j / seg, t1 = a0 + (a1 - a0) * (j + 1) / seg, tm = (t0 + t1) / 2;
      const q = (v, n, uv) => { for (const k of [0, 1, 2, 0, 2, 3]) push(v[k], n, uv[k], col, mat); };
      q([P(rIn, t0, zf), P(rOut, t0, zf), P(rOut, t1, zf), P(rIn, t1, zf)], [0, 0, 1], [[t0 * 3.35, rIn], [t0 * 3.35, rOut], [t1 * 3.35, rOut], [t1 * 3.35, rIn]]);
      q([P(rIn, t1, zb), P(rOut, t1, zb), P(rOut, t0, zb), P(rIn, t0, zb)], [0, 0, -1], [[t1 * 3.35, rIn], [t1 * 3.35, rOut], [t0 * 3.35, rOut], [t0 * 3.35, rIn]]);
      q([P(rOut, t0, zf), P(rOut, t0, zb), P(rOut, t1, zb), P(rOut, t1, zf)], [Math.cos(tm), Math.sin(tm), 0], [[t0 * 3.35, 9], [t0 * 3.35, 9.75], [t1 * 3.35, 9.75], [t1 * 3.35, 9]]);
      q([P(rIn, t1, zf), P(rIn, t1, zb), P(rIn, t0, zb), P(rIn, t0, zf)], [-Math.cos(tm), -Math.sin(tm), 0], [[t1 * 3.35, 9], [t1 * 3.35, 9.75], [t0 * 3.35, 9.75], [t0 * 3.35, 9]]);
    }
  }
  // угол шеврона k (вид спереди, по часовой от верха): 7→0°, 1→40°, 2→80°, 3→120°, 8→160°, 9→200°, 4→240°, 5→280°, 6→320°
  const CHEV_DEG = { 1: 40, 2: 80, 3: 120, 4: 240, 5: 280, 6: 320, 7: 0, 8: 160, 9: 200 };
  const chevFrame = (k, c = GC) => { const th = CHEV_DEG[k] * Math.PI / 180; const u = [Math.sin(th), Math.cos(th), 0], t = [Math.cos(th), -Math.sin(th), 0]; return { u, t, f: [0, 0, 1], c }; };   // по часовой от верха (вид спереди)
  const at = (F, ur, tt, ff) => [F.c[0] + F.u[0] * ur + F.t[0] * tt, F.c[1] + F.u[1] * ur + F.t[1] * tt, F.c[2] + ff];
  function chevronBody(k, c = GC) {                                                               // корпус шеврона (статичный)
    const F = chevFrame(k, c), G = hx('#596068'), GD = hx('#3b4048');
    OBOX(at(F, 3.3, 0, 0), F.u, F.t, F.f, 0.36, 0.42, GZF + 0.06, M.GATE, GD);                     // подложка через всё кольцо
    for (const s of [-1, 1]) {                                                                    // плечи V: сходятся к центру кольца
      const p0 = at(F, 3.62, s * 0.36, GZF + 0.1), p1 = at(F, 2.98, s * 0.05, GZF + 0.1);
      BEAM(p0, p1, 0.15, 0.2, M.GATE, G, [0, 0, 1]);
      for (let r = 0; r < 5; r++) {                                                               // гнёзда рёбер-светильников (сами огни — props)
        const ur = 3.18 + r * 0.085; OBOX(at(F, ur, s * (0.27 + (ur - 3.18) * 0.35), GZF + 0.07), F.u, F.t, F.f, 0.025, 0.07, 0.05, M.METAL, hx('#24272c'));
      }
    }
    OBOX(at(F, 3.62, 0, GZF + 0.02), F.u, F.t, F.f, 0.08, 0.36, 0.08, M.GATE, G);                  // верхняя перемычка
  }
  // само кольцо, шевроны и трек — props (SECTION: gate-props): одни и те же врата рисуются в SGC и на планете
  // клампы SGC: ±60° и ±120° от верха — швеллер к стене, красный блок, маленький прожектор
  for (const deg of [60, -60, 120, -120]) {
    const th = deg * Math.PI / 180, u = [-Math.sin(th), Math.cos(th), 0], t = [-Math.cos(th), -Math.sin(th), 0], f = [0, 0, 1];
    const p = (r, tt, z) => [GC[0] + u[0] * r + t[0] * tt, GC[1] + u[1] * r + t[1] * tt, GC[2] + z];
    OBOX(p(3.85, 0, -0.05), u, t, f, 0.5, 0.16, 0.22, M.METAL, hx('#3a3d42'));
    OBOX(p(3.75, 0, 0.32), u, t, f, 0.2, 0.26, 0.16, M.METAL, hx('#8a1e18'));
    BEAM(p(4.3, 0, -0.1), [GC[0] + u[0] * 4.3, GC[1] + u[1] * 4.3, 0.05], 0.18, 0.18, M.METAL, hx('#3a3d42'));
    OBOX(p(4.05, 0.32, 0.25), u, t, f, 0.1, 0.1, 0.12, M.METAL, DARKM);
  }
  // люлька у основания и бетонный цоколь
  B(-2.7, 0, 2.3, 2.7, 0.35, 3.7, M.CONC, CONCD, { solid: true });
  GRING([GC[0], GC[1], GC[2]], GR_OUT, GR_OUT + 0.25, 0.42, -0.42, 18, M.METAL, hx('#34373c'), Math.PI * 1.22, Math.PI * 1.78);
  for (const s of [-1, 1]) B(s * 2.0 - 0.12, 0, 2.5, s * 2.0 + 0.12, 0.9, 3.5, M.METAL, hx('#34373c'));
  colliders.push({ x0: -3.45, z0: 2.55, x1: -2.3, z1: 3.45, y1: 13 }, { x0: 2.3, z0: 2.55, x1: 3.45, z1: 3.45, y1: 13 });   // кольцо по бокам
  const gateBlock = { x0: -2.4, z0: 2.6, x1: 2.4, z1: 3.4, y1: 13 };                               // проём: закрыт, пока нет червоточины (стадия 3: y1 → 1.0)
  colliders.push(gateBlock, { x0: -8, z0: -0.6, x1: 8, z1: 2.3, y1: 13 });                         // за врата не заходим
  // помост у врат (решётка) и рампа
  const RX = 1.3, RZ0 = 3.4, RZ1 = 4.3, RZB = 11.6, RYT = 1.0, RYB = 0.3;
  B(-1.6, 0, RZ0, 1.6, RYT, RZ1, M.GRATE, RAMPM, { solid: true });
  { const ez = norm3([0, RYB - RYT, RZB - RZ1]), ey = cross3(ez, [1, 0, 0]).map((v) => -v), L = Math.hypot(RYB - RYT, RZB - RZ1);
    const mid = (y, dy = 0) => [0, (RYT + RYB) / 2 + y, (RZ1 + RZB) / 2 + dy];
    OBOX(mid(-0.08), [1, 0, 0], ey, ez, RX, 0.08, L / 2, M.GRATE, RAMPM);                           // настил
    for (const s of [-1, 1]) {
      OBOX([s * (RX + 0.06), (RYT + RYB) / 2 - 0.12, (RZ1 + RZB) / 2], [1, 0, 0], ey, ez, 0.06, 0.16, L / 2, M.HAZ, [1, 1, 1]);   // борта с полосой
      for (let i = 0; i <= 6; i++) { const z = RZ1 + 0.1 + i * (RZB - RZ1 - 0.2) / 6, y = RYT + (RYB - RYT) * (z - RZ1) / (RZB - RZ1); B(s * RX - 0.03, y, z - 0.03, s * RX + 0.03, y + 1.0, z + 0.03, M.METAL, hx('#cfd3d8')); }
      BEAM([s * RX, RYT + 1.02, RZ1], [s * RX, RYB + 1.02, RZB], 0.07, 0.07, M.METAL, hx('#e4e7ea'));                     // поручень
      BEAM([s * RX, RYT + 0.94, RZ1 + 0.05], [s * RX, RYB + 0.94, RZB - 0.05], 0.05, 0.05, M.EMIT, [0.85, 0.92, 1.0]);     // светящаяся полоса
      colliders.push({ x0: s * RX - 0.05, z0: RZ1, x1: s * RX + 0.05, z1: RZB, y1: RYT + 1.06, ramp: [RZ1, RYT + 1.06, RZB, RYB + 1.06] });   // по верху поручня (было 2.2 — невидимая стена): перепрыгнуть можно
    }
    colliders.push({ x0: -RX, z0: RZ1, x1: RX, z1: RZB, y1: RYT, ramp: [RZ1 + 0.3, RYT, RZB, RYB] });     // настил — гладкая наклонная (было 14 ступенек по 5 см)
    for (let i = 0; i <= 4; i++) light([0, RYT + (RYB - RYT) * i / 4 + 1.3, RZ1 + i * (RZB - RZ1) / 4], [0.7, 0.78, 0.9], 0.9, 2.6, Z.GR);
  }
  B(-RX, 0, RZB, RX, 0.2, RZB + 0.4, M.GRATE, RAMPM); B(-RX, 0, RZB + 0.4, RX, 0.1, RZB + 0.8, M.GRATE, RAMPM);
  colliders.push({ x0: -RX, z0: RZB, x1: RX, z1: RZB + 0.9, y1: RYB, ramp: [RZB, RYB, RZB + 0.9, 0] });   // две ступени у подножия — для ног тоже наклонная
  B(-1.8, 0, RZB + 0.8, 1.8, 0.012, RZB + 2.0, M.GRATE, RAMPM);                                      // решётчатая площадка у низа
  for (const s of [-1, 1]) B(s * 0.9 - 0.1, 0, 4.4, s * 0.9 + 0.1, 0.95, 4.6, M.METAL, DARKM);      // опоры помоста

  // ================= КОНТРОЛЬНАЯ x[-7,7] z[20.3,27.3] пол 3.2, потолок 7.2  +  БРИФИНГ над ней (пол 7.4, потолок 10.6)
  B(-7.5, 0, 20.3, 7.5, 3.2, 27.8, M.CONC, CONCD, { solid: true });                                  // массив под полом
  B(-7, 3.2, 20.3, 7, 3.215, 27.3, M.FAB, CARPG);                                                   // ковролин
  B(-7, 7.2, 20.3, 7, 7.4, 27.3, M.CEIL, CEILG);                                                    // потолок / пол брифинга
  cwall(-7.5, 20.3, -7, 27.8, 3.2, 10.9, CONCD);                                                    // запад
  cwall(7, 20.3, 7.5, 20.5, 3.2, 10.9, CONCD); cwall(7, 21.8, 7.5, 27.8, 3.2, 10.9, CONCD); cfill(7, 20.5, 7.5, 21.8, 5.6, 10.9, CONCD);   // восток, дверь z[20.5,21.8]
  cwall(-7, 27.3, 7, 27.8, 3.2, 10.9, hx('#3a332c'));                                           // задняя (юг)
  B(-7, 10.6, 20.3, 7, 10.9, 27.3, M.CEIL, CEILG);                                                  // потолок брифинга
  // пульт вдоль окна
  B(-5.5, 3.2, 20.5, 5.5, 3.95, 21.7, M.METAL, STEELB, { solid: true });
  B(-5.55, 3.95, 20.45, 5.55, 3.99, 21.75, M.METAL, hx('#5b6a78'));
  for (let x = -5.3; x < 5.3; x += 0.16) B(x, 3.72, 21.7, x + 0.07, 3.77, 21.72, M.EMIT, (Math.round(x * 6.25) & 1) ? [0.7, 0.08, 0.03] : [0.8, 0.45, 0.05]);
  for (const x of [-3.8, -1.4, 1.4, 3.8]) B(x - 0.45, 3.99, 21.2, x + 0.45, 4.02, 21.55, M.METAL, hx('#d8d4c8'));            // клавиатуры
  BEAM([1.0, 3.99, 20.9], [1.0, 4.25, 20.85], 0.015, 0.015, M.METAL, DARKM); BEAM([1.0, 4.25, 20.85], [1.0, 4.35, 21.1], 0.015, 0.015, M.METAL, DARKM);   // микрофон
  for (const x of [-2.6, 2.6]) B(x - 0.3, 3.99, 20.6, x + 0.3, 4.05, 21.0, M.METAL, hx('#2a2d31'));                          // микшерные панели
  for (const x of [-4.8, 4.8]) LATHE([x, 3.99, 21.4], 'y', [[0.05, 0], [0.05, 0.04], [0, 0.05]], 8, M.EMIT, [0.6, 0.04, 0.03]);
  // два бежевых CRT главного компьютера (экраны — стадия 2: слои L_CRT)
  const CRT = (x, z, L, w = 0.6, h = 0.5) => {                                                     // экран 0.5×0.39 — слой L (512×400)
    B(x - w / 2, 3.99, z - 0.25, x + w / 2, 3.99 + h, z + 0.25, M.METAL, BEIGE);
    B(x - w * 0.3, 3.99 + 0.05, z - 0.45, x + w * 0.3, 3.99 + h - 0.05, z - 0.25, M.METAL, BEIGE);
    VQ(x, 4.245, z + 0.253, 0, 1, 0.5, 0.39, 0, 0, 1, 400 / 512, M.TEX, [L, 4, 0]);
  };
  CRT(-0.31, 21.1, L_CRT0); CRT(0.31, 21.1, L_CRT1);
  addInter([-0.65, 3.95, 20.8], [0.65, 4.55, 21.43], 'comp');
  // физические кнопки на пульте перед компьютером (asked 2026-12-12): красная «НАБОР» и клавиша «ИРИС». Колпачки — props (P_BTN_*,
  // SECTION: gate-props; рисует drawGate — ход при нажатии, лампа по состоянию). Таблички лежат на корпусе, читаются стоя у пульта
  const BTN_D = [-0.29, 4.064, 21.54], BTN_I = [0.29, 4.076, 21.54];
  const HQ = (cx, y, cz, w, d, v0, v1, mat, col) => {                                            // горизонтальная табличка, читается со стороны +z
    const P = [[cx - w / 2, cz - d / 2, 0, v0], [cx + w / 2, cz - d / 2, 1, v0], [cx + w / 2, cz + d / 2, 1, v1], [cx - w / 2, cz + d / 2, 0, v1]];
    for (const i of [0, 2, 1, 0, 3, 2]) push([P[i][0], y, P[i][1]], [0, 1, 0], [P[i][2], P[i][3]], col, mat);
  };
  B(-0.58, 3.99, 21.44, 0.58, 4.06, 21.73, M.METAL, hx('#2a2d31'));                              // корпус кнопочного блока
  B(-0.45, 4.06, 21.455, -0.13, 4.064, 21.625, M.HAZ, [1, 1, 1]);                                // «НАБОР»: жёлто-чёрная плата
  LATHE(BTN_D, 'y', [[0.072, 0], [0.072, 0.016], [0.036, 0.016]], 20, M.METAL, hx('#b9bcc0'));   // кольцо под грибом
  B(0.13, 4.06, 21.455, 0.45, 4.064, 21.625, M.METAL, hx('#8a8f96'));                            // «ИРИС»: стальная плата
  B(BTN_I[0] - 0.078, 4.064, BTN_I[2] - 0.078, BTN_I[0] + 0.078, 4.076, BTN_I[2] + 0.078, M.METAL, hx('#16181b'));   // рамка клавиши
  { const uvK = (k) => ({ L: L_SIGN0 + (k >> 2), v0: (k & 3) * 0.25, v1: (k & 3) * 0.25 + 0.25 }), a = uvK(11), b = uvK(12);   // как signUV (он объявлен ниже по файлу)
    HQ(BTN_D[0], 4.0612, 21.677, 0.3, 0.075, a.v0, a.v1, M.TEX, [a.L, 3, 0]); HQ(BTN_I[0], 4.0612, 21.677, 0.3, 0.075, b.v0, b.v1, M.TEX, [b.L, 3, 0]); }
  addInter([-0.45, 4.0, 21.44], [-0.13, 4.17, 21.74], 'gdial'); addInter([0.13, 4.0, 21.44], [0.45, 4.17, 21.74], 'giris');
  // 3 монитора под потолком над окном и 4 на штангах перед лестницей
  for (const x of [-3, 0, 3]) { B(x - 0.04, 6.5, 20.9, x + 0.04, 7.2, 20.98, M.METAL, DARKM); B(x - 0.55, 6.0, 20.75, x + 0.55, 6.6, 21.05, M.METAL, hx('#151618')); VQ(x, 6.3, 21.055, 0, 1, 0.64, 0.5, 0, 0, 1, 400 / 512, M.TEX, [L_CRT1, 4, 0]); }
  for (const x of [-3.3, -1.1, 1.1, 3.3]) { B(x - 0.03, 5.8, 24.47, x + 0.03, 7.2, 24.53, M.METAL, DARKM); B(x - 0.5, 5.0, 24.4, x + 0.5, 5.8, 24.6, M.METAL, hx('#121314')); VQ(x, 5.4, 24.395, 0, -1, 0.9, 0.7, 0, 0, 1, 400 / 512, M.TEX, [x < 0 ? L_CRT0 : L_CRT1, 4, 0]); }
  // колонны, консоли с телефоном, стойка, звёздная карта, лестница наверх (ходибельная, наклонная rampX)
  for (const x of [-2.5, 2.5]) B(x - 0.3, 3.2, 22.7, x + 0.3, 7.2, 23.3, M.CONC, CONC, { solid: true });
  for (const s of [-1, 1]) {
    B(s * 5.2 - 0.45, 3.2, 23.2, s * 5.2 + 0.45, 4.55, 23.8, M.METAL, hx('#8e9192'), { solid: true });
    for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) B(s * 5.2 - 0.35 + c * 0.12, 4.0 + r * 0.12, 23.18, s * 5.2 - 0.3 + c * 0.12, 4.05 + r * 0.12, 23.2, M.EMIT, (r + c) % 3 ? [0.6, 0.05, 0.03] : [0.05, 0.5, 0.1]);
  }
  B(-6.6, 3.2, 25, -5.8, 4.3, 26, M.METAL, hx('#4f6070'), { solid: true });                          // трубчатая стойка-пульт
  const starMap = (x, y0, y1, z0, z1, sd = 1) => {                                                 // звёздная карта: тёмное стекло и белая сетка линий (была пустым светящимся прямоугольником); sd = 1 — на восточной стене, −1 — на западной
    const W = [0.5, 0.56, 0.66], xf = x - sd * 0.004, h = y1 - y0, w = z1 - z0, bx = (xa, ya, za, xb, yb, zb, m, c) => B(Math.min(xa, xb), ya, za, Math.max(xa, xb), yb, zb, m, c);
    bx(x, y0, z0, x + sd * 0.02, y1, z1, M.METAL, hx('#07090d'));
    for (let k = 1; k * 0.3 < w; k++) bx(xf, y0, z0 + k * 0.3 - 0.011, x, y1, z0 + k * 0.3 + 0.011, M.EMIT, W);
    for (let k = 1; k * 0.3 < h; k++) bx(xf, y0 + k * 0.3 - 0.011, z0, x, y0 + k * 0.3 + 0.011, z1, M.EMIT, W);
    for (const [fy, fz, fr] of [[0.5, 0.3, 0.38], [0.5, 0.3, 0.2], [0.58, 0.62, 0.3], [0.42, 0.8, 0.26], [0.42, 0.8, 0.07]]) LATHE([xf - sd * 0.002, y0 + h * fy, z0 + w * fz], 'x', [[h * fr, 0], [h * fr + 0.028, 0]], 40, M.EMIT, W);
    for (const [a, b, c, d] of [[0, 0, 1, 0.75], [1, 0.1, 0, 0.6], [0.15, 0, 0.5, 1]]) BEAM([xf - sd * 0.001, y0 + h * a, z0 + w * b], [xf - sd * 0.001, y0 + h * c, z0 + w * d], 0.022, 0.003, M.EMIT, W, [1, 0, 0]);
  };
  B(6.95, 4.0, 21.9, 7.0, 6.6, 26.3, M.METAL, hx('#151515')); starMap(6.93, 4.1, 6.5, 22.0, 26.2);
  { const ST = hx('#5f6b74'), RL = hx('#7d8a92');                                                     // 1-й марш: открытая стальная лестница с перилами, как в сериале (была сплошной ступенчатой глыбой без перил)
    for (let i = 0; i < 12; i++) { const y = 3.2 + (i + 1) * 0.175, x0 = 3.2 - i * 0.38; B(x0 - 0.38, y - 0.04, 26.14, x0, y, 27.16, M.METAL, hx('#6d7378')); }
    for (const z of [26.12, 27.18]) {
      BEAM([3.25, 3.2, z], [-1.4, 5.34, z], 0.05, 0.28, M.METAL, ST);                                // косоур
      BEAM([3.2, 4.2, z], [-1.4, 6.32, z], 0.04, 0.04, M.METAL, RL);                                 // поручень
      for (let i = 0; i <= 3; i++) { const x = 3.1 - i * 1.45, y = 3.2 + (3.2 - x) / 0.38 * 0.175; B(x - 0.02, y, z - 0.02, x + 0.02, y + 1.0, z + 0.02, M.METAL, RL); }
    }
    B(-3.4, 5.2, 26.1, -1.4, 5.3, 27.3, M.METAL, hx('#5a6065'));                                     // площадка: настил на стойках
    for (const [x, z] of [[-3.35, 26.15], [-1.45, 26.15], [-3.35, 27.25], [-1.45, 27.25]]) B(x - 0.04, 3.2, z - 0.04, x + 0.04, 5.2, z + 0.04, M.METAL, ST);
    B(-3.4, 6.26, 26.1, -1.4, 6.3, 26.14, M.METAL, RL); B(-3.4, 6.26, 26.1, -3.36, 6.3, 27.3, M.METAL, RL);   // перила площадки
    for (const [x, z] of [[-3.38, 26.12], [-2.4, 26.12], [-3.38, 27.28]]) B(x - 0.02, 5.3, z - 0.02, x + 0.02, 6.28, z + 0.02, M.METAL, RL);
  }
  // марш и площадка — ходибельные (было: невидимая стена до потолка). Ноги идут по наклонной вдоль x (rampX), ступени — для вида;
  // под площадкой можно пройти (y0); перила — по их верху: вбок не шагнуть, перепрыгнуть можно
  colliders.push({ x0: -1.4, z0: 26.14, x1: 3.3, z1: 27.16, y1: 5.3, rampX: [3.3, 3.2, -1.2, 5.3] });
  colliders.push({ x0: -3.4, z0: 26.1, x1: -1.4, z1: 27.3, y1: 5.3, y0: 5.2 });
  for (const z of [26.08, 27.2]) colliders.push({ x0: -1.4, z0: z - 0.04, x1: 3.2, z1: z + 0.04, y1: 6.32, rampX: [3.2, 4.2, -1.4, 6.32] });
  colliders.push({ x0: -3.4, z0: 26.06, x1: -1.4, z1: 26.14, y1: 6.3, y0: 5.3 }, { x0: -3.44, z0: 26.1, x1: -3.36, z1: 27.3, y1: 6.3, y0: 5.3 });
  LATHE([-1.95, 5.3, 27.1], 'y', [[0.07, 0], [0.07, 0.42], [0.03, 0.48], [0.03, 0.55]], 10, M.METAL, hx('#a01810'));   // огнетушитель (был светящимся красным бруском 1.1 м)
  B(-6.2, 3.2, 26.4, -5.2, 5.0, 27.25, M.METAL, hx('#cfc6b0'), { solid: true });                     // стойка электроники
  for (let r = 0; r < 4; r++) B(-6.1, 3.6 + r * 0.32, 26.38, -5.3, 3.8 + r * 0.32, 26.4, M.EMIT, [0.02, 0.07 + r * 0.02, 0.09]);
  for (const x of [-5, -2.5, 0, 2.5, 5]) { B(x - 0.5, 7.12, 23.9, x + 0.5, 7.2, 24.1, M.EMIT, [0.9, 0.85, 0.75]); light([x, 6.6, 24], [1, 0.88, 0.72], 4, 6.5, Z.CR); }
  light([0, 4.6, 21.6], [0.4, 0.85, 1.0], 1.2, 3, Z.CR);                                             // свечение CRT
  light([6.4, 5.3, 24], [0.85, 0.88, 1.0], 1.0, 3, Z.CR);
  // брифинг: стол, кресла, подвесной короб, карта, флаги
  B(-2.5, 7.4, 23.2, 2.5, 8.15, 24.6, M.WOOD, hx('#4a1c14'));
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const x = -1.9 + i * 1.27, z = 23.9 + s * 1.15; B(x - 0.28, 7.4, z - 0.28, x + 0.28, 7.9, z + 0.28, M.FAB, hx('#141414')); B(x - 0.28, 7.9, z + s * 0.2, x + 0.28, 8.75, z + s * 0.28, M.FAB, hx('#141414')); }
  B(-2.2, 9.7, 23.3, 2.2, 10.1, 24.5, M.METAL, hx('#111')); B(-2.1, 9.68, 23.4, 2.1, 9.7, 24.4, M.EMIT, [0.9, 0.85, 0.75]);
  B(-7.0, 7.4, 20.3, 7.0, 7.42, 27.3, M.FAB, hx('#4a4038'));
  B(-7.0, 8.1, 22.4, -6.96, 9.9, 25.6, M.METAL, hx('#151515')); starMap(-6.94, 8.2, 9.8, 22.5, 25.5, -1);   // карта — на западной стене (из зала врат она справа, как в сериале)
  for (const s of [-1, 1]) { BEAM([6.4 + s * 0.3, 7.4, 26.8], [6.4 + s * 0.3, 9.3, 26.8], 0.03, 0.03, M.METAL, GOLD); B(6.4 + s * 0.3 - 0.01, 8.4, 26.8, 6.4 + s * 0.3 + 0.01, 9.2, 27.2, M.FAB, s < 0 ? hx('#1d3a7a') : hx('#7a1d1d')); }   // флаги — у восточной стены (слева, если смотреть из зала врат)
  light([0, 9.4, 23.9], [1, 0.86, 0.68], 7, 7, Z.BR); light([-4.5, 10.1, 25], [1, 0.86, 0.68], 4, 6, Z.BR); light([4.5, 10.1, 25], [1, 0.86, 0.68], 4, 6, Z.BR);   // брифинг из зала врат был почти чёрным

  // ================= ЛЕСТНИЧНЫЙ ХОЛЛ x[8.5,12.3] z[14,28]: прямая стальная лестница y 0 → 3.2 (z 26.6 → 22.0), площадка z[20.2,22].
  // Подножие марша — на z 26.6 (было 27.6: до южной стены оставалось 0.4 м, сбоку — коллайдер перил: пешком на марш было не зайти,
  // только перепрыгнуть перила). Теперь перед первой ступенью 1.4 м свободного пола; марш круче (35°), нормаль наклонной 0.81 — ходибельно
  cwall(8.5, 13.5, 12.8, 14, 0, 7.5, CONCD); cwall(12.3, 14, 12.8, 28.4, 0, 7.5, CONCD);
  cwall(7.5, 20.3, 8.5, 20.5, 0, 7.5, CONCD); cwall(7.5, 21.8, 8.5, 28, 0, 7.5, CONCD);          // между холлом и контрольной (дверь z[20.5,21.8])
  B(7.5, 0, 20.5, 8.5, 3.2, 21.8, M.CONC, CONCD, { solid: true });                                   // проход в контрольную: пол 3.2
  cfill(7.5, 20.5, 8.5, 21.8, 5.6, 7.5, CONCD);
  B(8.5, 7.2, 14, 12.3, 7.5, 28, M.CEIL, CEILG);
  { const SG = hx('#4f5a52');
    const SZB = 26.6, STR = (SZB - 22.0) / 17;                                                       // подножие марша и ширина проступи
    for (let k = 0; k < 17; k++) { const z1 = SZB - k * STR, z0 = z1 - STR, y = (k + 1) * 0.188; B(10.9, y - 0.04, z0, 12.2, y, z1, M.METAL, hx('#5d6862')); }
    // ходим не по ступеням, а по наклонной через середины проступей (как rampY в зале V1): ступени только для вида, шаг не дёргает камеру
    colliders.push({ x0: 10.9, z0: 22.0, x1: 12.2, z1: SZB + STR / 2, y1: 3.2, ramp: [SZB + STR / 2, 0, 22.3, 3.2] });   // верх наклонной — на R от края площадки (её опора ловит ноги заранее)
    colliders.push({ x0: 10.78, z0: 22.05, x1: 10.9, z1: SZB, y1: 4.3, ramp: [SZB, 1.1, 22.0, 4.3] });   // перила марша по их верху: вбок не шагнуть, перепрыгнуть можно
    for (const x of [10.86, 12.24]) BEAM([x, 0.2, SZB + 0.1], [x, 3.4, 21.95], 0.06, 0.3, M.METAL, SG);                               // косоуры
    BEAM([10.86, 1.1, SZB], [10.86, 4.3, 22.0], 0.04, 0.04, M.METAL, hx('#7d8a80'));                                             // перила
    for (let i = 0; i <= 4; i++) { const z = SZB - 0.1 - i * (SZB - 0.1 - 22.02) / 4, y = 0.188 * (SZB - z) / STR; B(10.84, y, z - 0.02, 10.88, y + 1.0, z + 0.02, M.METAL, hx('#7d8a80')); }
    // площадка — стальная плита на стойках, под ней открыто (была сплошным бетонным массивом до пола: глухая тёмная стена под маршем)
    B(8.5, 2.98, 20.2, 12.3, 3.2, 22.0, M.METAL, hx('#4f5a52')); colliders.push({ x0: 8.5, z0: 20.2, x1: 12.3, z1: 22.0, y1: 3.2, y0: 2.98 });
    for (const z of [20.45, 21.75]) for (const [xw, xo] of [[8.5, 9.25], [12.3, 11.55]]) BEAM([xw + (xo > xw ? 0.02 : -0.02), 2.05, z], [xo, 2.95, z], 0.08, 0.08, M.METAL, hx('#5d6862'));   // плита висит на кронштейнах из стен: на полу под ней ничего не стоит
    for (let x = 9.0; x < 12.3; x += 0.95) B(x - 0.05, 2.84, 20.24, x + 0.05, 2.98, 21.96, M.METAL, hx('#3e4740'));            // балки под плитой
    B(8.5, 3.2, 20.2, 12.3, 3.22, 22.0, M.METAL, hx('#5d6862'));
    B(8.5, 3.22, 21.97, 10.9, 4.2, 22.0, M.METAL, hx('#7d8a80')); colliders.push({ x0: 8.5, z0: 21.95, x1: 10.9, z1: 22.05, y1: 4.2, y0: 3.2 });   // перила площадки
    LATHE([12.12, 3.22, 20.7], 'y', [[0.07, 0], [0.07, 0.42], [0.03, 0.48], [0.03, 0.55]], 10, M.METAL, hx('#a01810'));   // огнетушитель (был светящимся красным ящиком)
    B(8.5, 3.22, 20.2, 12.3, 4.2, 20.24, M.METAL, hx('#7d8a80')); colliders.push({ x0: 8.5, z0: 20.15, x1: 12.3, z1: 20.25, y1: 4.2, y0: 3.2 });   // перила с севера
  }
  for (const z0 of [14.1, 17.9]) { B(8.55, 0, z0, 9.15, 2.0, z0 + 0.9, M.METAL, hx('#cfc6b0'), { solid: true }); B(9.15, 1.2, z0 + 0.15, 9.17, 1.7, z0 + 0.75, M.EMIT, [0.012, 0.06, 0.05]); }   // стойки по бокам от двери C-1 (стояли прямо в её проёме z[15.5,17.5]: путь «контрольная → C-1 → зал врат» был перекрыт)
  B(12.28, 1.6, 24.4, 12.3, 2.6, 24.6, M.EMIT, [0.6, 0.6, 0.55]);                                    // табличка DEFCON
  for (const z of [17, 24.5]) { B(9.9, 7.12, z - 0.3, 10.9, 7.2, z + 0.3, M.EMIT, [0.95, 0.9, 0.8]); light([10.4, 6.6, z], WARM, 9, 11, Z.SH); }   // холл был почти чёрным (k 3.5 при потолке 7.2 м) и без самих плафонов
  light([10, 2.5, 26.5], WARM, 2.5, 5, Z.SH);
  klaxon(8.5, 2.6, 18.2, 1, 0);

  // ================= ГЛАВНЫЙ КОРИДОР x[-12,12.3] z[28.4,31.4] h3  ·  ЗАПАДНЫЙ x[-12,-9] z[14,28.4] h3.2 · ТАМБУР x[-12,-8] z[8,14] h4.8
  const corrWall = (x0, z0, x1, z1, h, nx, nz) => {                                                  // стена коридора: бетон, тёмный низ, плинтус
    cwall(x0, z0, x1, z1, 0, h + 0.3, CORU);
    const o = 0.012;
    const e = 0.002;                                                                                 // торцы полосы и плинтуса утоплены на 2 и 4 мм: в плоскости торца стены они мерцали в проёмах
    if (nx) { const xf = nx > 0 ? x1 : x0; B(xf, 0, z0 + e, xf + nx * o, 1.1, z1 - e, M.CONC, CORL); B(xf, 0, z0 + 2 * e, xf + nx * 0.03, 0.12, z1 - 2 * e, M.METAL, hx('#1e1f20')); }
    else { const zf = nz > 0 ? z1 : z0; B(x0 + e, 0, zf, x1 - e, 1.1, zf + nz * o, M.CONC, CORL); B(x0 + 2 * e, 0, zf, x1 - 2 * e, 0.12, zf + nz * 0.03, M.METAL, hx('#1e1f20')); }
  };
  corrWall(-12.5, 7.5, -12, 31.9, 4.8, 1, 0);                                                         // запад всего западного крыла
  corrWall(-12.5, 7.5, -8.5, 8, 4.8, 0, 1);                                                           // север тамбура
  corrWall(-9, 14, -8.5, 28.4, 3.2, -1, 0); cwall(-8.5, 20.3, -7.5, 28.0, 0, 3.5, CORU);                  // восток западного коридора
  B(-12, 4.8, 8, -8, 5.1, 14, M.CEIL, CEILG); cfill(-12, 13.8, -8.5, 14, 3.2, 4.8, CORU); B(-12, 3.2, 14, -9, 3.5, 28.4, M.CEIL, CEILG);
  corrWall(-9, 28.0, 8.6, 28.4, 3.0, 0, 1); corrWall(10.6, 28.0, 12.3, 28.4, 3.0, 0, 1);             // север главного (двери: западный коридор, холл)
  cfill(8.6, 28.0, 10.6, 28.4, 2.6, 3.3, CORU);
  corrWall(12.3, 28.4, 12.8, 31.4, 3.0, -1, 0);                                                        // восточный торец главного коридора (его не было: коридор открывался в пустоту)
  corrWall(-12, 31.4, -1.5, 31.9, 3.0, 0, -1); corrWall(1.5, 31.4, 12.8, 31.9, 3.0, 0, -1);          // юг главного, проём к кинозалу
  cfill(-1.5, 31.4, 1.5, 31.9, 3.0, 3.3, CORU);
  B(-12, 3.0, 28.4, 12.3, 3.3, 31.4, M.CEIL, CEILG);
  // трубы и лотки под потолком, плафоны и свет
  pipeX(-12, 12.3, 2.75, 28.75, 0.07, hx('#5f6a5c')); pipeX(-12, 12.3, 2.75, 29.0, 0.05, hx('#6a6a6a')); B(-12, 2.6, 30.7, 12.3, 2.64, 31.2, M.METAL, hx('#4a4c4e'));
  pipeZ(-11.75, 2.95, 14, 28.4, 0.07, hx('#5f6a5c')); B(-9.45, 2.8, 14, -9.15, 2.84, 28.4, M.METAL, hx('#4a4c4e'));
  for (let x = -10; x <= 11; x += 4) { B(x - 0.5, 2.97, 29.6, x + 0.5, 3.0, 30.2, M.EMIT, [0.95, 0.9, 0.8]); light([x, 2.6, 29.9], [1, 0.9, 0.78], 2.6, 5.5, Z.MC); }
  for (let z = 16; z <= 26; z += 5) { B(-11, 3.17, z - 0.3, -10, 3.2, z + 0.3, M.EMIT, [0.95, 0.9, 0.8]); light([-10.5, 2.8, z], [1, 0.9, 0.78], 2.6, 5.5, Z.WC); }
  light([-10, 4.2, 11], [1, 0.86, 0.7], 3.5, 7, Z.WC);
  klaxon(-2.2, 2.4, 31.4, 0, -1); klaxon(-9, 2.6, 27.9, -1, 0);   // лицом в западный коридор (был направлен внутрь стены)
  // двери-рамы с полосами и табличками уровня
  for (const [x0, x1] of [[8.6, 10.6]]) { HZ(x0 - 0.15, 0, 28.38, x0 + 0.01, 2.59, 28.42); HZ(x1 - 0.01, 0, 28.38, x1 + 0.15, 2.59, 28.42); B(x0 - 0.15, 2.59, 28.38, x1 + 0.15, 2.75, 28.42, M.METAL, DARKM); }
  B(-1.03, 2.07, 31.385, 1.03, 2.63, 31.4, M.METAL, DARKM);                                           // щит подвесного указателя «КИНОЗАЛ ▼» (вместо зелёной плашки-заглушки, висевшей в проёме)
  for (const x of [-0.8, 0.8]) B(x - 0.015, 2.63, 31.385, x + 0.015, 3.0, 31.4, M.METAL, DARKM);          // подвесы к потолку

  // ================= КОРИДОР К КИНОЗАЛУ x[-1.5,1.5] z[31.9,47.4] h3 + лифт-выход (восточная стена, z[38,40])
  corrWall(-2, 31.9, -1.5, 47.4, 3.0, 1, 0);
  corrWall(1.5, 31.9, 2, 38, 3.0, -1, 0); corrWall(1.5, 40, 2, 47.4, 3.0, -1, 0); cfill(1.5, 38, 2, 40, 2.6, 3.3, CORU);
  B(-1.5, 3.0, 31.9, 1.5, 3.3, 47.4, M.CEIL, CEILG);
  pipeZ(-1.25, 2.8, 31.9, 47.4, 0.06, hx('#5f6a5c'));
  for (let z = 34; z < 47; z += 4) { B(-0.4, 2.97, z - 0.4, 0.4, 3.0, z + 0.4, M.EMIT, [0.95, 0.9, 0.8]); light([0, 2.6, z], [1, 0.9, 0.78], 2.4, 5.5, Z.CC); }
  // лифт: стальные створки в нише (E — подняться на поверхность = выйти из игры)
  B(1.95, 0, 38, 2.05, 2.6, 40, M.METAL, hx('#7b8086')); B(1.94, 0, 38.99, 1.95, 2.5, 39.01, M.METAL, DARKM);
  B(1.6, 0, 37.85, 1.95, 2.75, 38.02, M.METAL, DARKM); B(1.6, 0, 39.98, 1.95, 2.75, 40.15, M.METAL, DARKM); B(1.6, 2.58, 37.85, 1.95, 2.75, 40.15, M.METAL, DARKM);   // обналичка выступает в нишу на 2 см (была заподлицо с торцами стен)
  B(1.45, 1.2, 40.25, 1.5, 1.5, 40.45, M.METAL, hx('#2a2a2a')); B(1.44, 1.3, 40.3, 1.45, 1.4, 40.4, M.EMIT, [0.7, 0.4, 0.05]);   // кнопка вызова на стене (была внутри стены)
  colliders.push({ x0: 1.5, z0: 38, x1: 2.1, z1: 40, y1: 3 });
  addInter([1.0, 0, 37.9], [2.05, 2.7, 40.1], 'exit');

  // ================= ФОЙЕ: северная стена с дверью в коридор и боковые стены (раньше их давали атриум и галереи V1)
  cwall(-15, 47.4, -1.5, 48, 0, 10, PLASTER); cwall(1.5, 47.4, 15, 48, 0, 10, PLASTER); B(-1.5, 3.0, 47.4, 1.5, 10, 48, M.PLAS, PLASTER);
  B(-1.7, 0, 47.3, -1.46, 3.2, 48.08, M.METAL, DARKM); B(1.46, 0, 47.3, 1.7, 3.2, 48.08, M.METAL, DARKM); B(-1.7, 2.96, 47.3, 1.7, 3.2, 48.08, M.METAL, DARKM);   // рама выступает в проём на 4 см (была в плоскости стен и потолка коридора)
  wall(-15, 47.4, -14, 61, 0, 10, PLASTER2); wall(14, 47.4, 15, 61, 0, 10, PLASTER2);
  // == END SECTION: sgc-geo ==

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
    if (z < -200) return planetFloor(x, z);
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
    { t: 'УРОВЕНЬ 28' },
    { t: '◄  ЗАЛ ВРАТ' }, { t: 'КОНТРОЛЬНАЯ  ►' },
    { t: 'КИНОЗАЛ 1 · ФОЙЕ  ▼' },
    { t: 'КИНОЗАЛ 1' }, { t: 'ВЫХОД', s: 'exit' },
    { t: 'ЗАНАВЕС', s: 'small' }, { t: 'ПРОЕКТОР · ВСТАВЬТЕ ДИСК', s: 'small' },
    { t: 'C-3L' }, { t: 'ЛИФТ · ПОВЕРХНОСТЬ', s: 'exit' }, { t: 'ПУСК / ПАУЗА', s: 'small' },
    { t: 'НАБОР ВРАТ', s: 'small' }, { t: 'И Р И С', s: 'small' },
  ];
  const signUV = (k) => { const L = L_SIGN0 + (k >> 2), r = k & 3; return { L, v0: r * 0.25, v1: r * 0.25 + 0.25 }; };
  const sign = (k, cx, cy, cz, nx, nz, w) => { const u = signUV(k); VQ(cx, cy, cz, nx, nz, w, w / 4, 0, u.v0, 1, u.v1, M.TEX, [u.L, 3, 0]); };
  sign(0, 0, 2.3, 28.42, 0, 1, 1.6);                                       // «УРОВЕНЬ 28»: на северной стене главного коридора, напротив выхода из коридора кинозала
  sign(1, -2.6, 2.2, 28.42, 0, 1, 2.4); sign(2, 2.6, 2.2, 28.42, 0, 1, 2.4);       // указатели — на северной стене: на южной стрелки смотрели в обратные стороны (там «влево» — это восток), а верх закрывал кабельный лоток
  sign(3, 0, 2.35, 31.38, 0, -1, 2.0);                                   // «КИНОЗАЛ ▼» в проёме, лицом в главный коридор (раньше смотрела в сторону кинозала, а с этой стороны читалась зеркально)
  sign(9, 1.48, 2.8, 39, -1, 0, 1.5);                                  // над лифтом (была на 2 см ВНУТРИ стены и выше потолка — не видна)
  sign(4, 0, 4.2, 59.84, 0, -1, 3.6); sign(5, 0, 3.9, 60.62, 0, 1, 1.6);
  sign(6, 3.05, 2.2, 60.62, 0, 1, 1.0); sign(10, -3.05, 2.2, 60.62, 0, 1, 1.0); sign(6, -13.98, fy2 + 2.35, LVZ, 1, 0, 1.0);
  sign(8, -7.84, 4.7, 11, 1, 0, 1.44);                                  // C-3L на ригеле рамы гермодвери (створок нет — раньше табличка висела в воздухе посреди проёма)


  // == SECTION: exhibits == (Сцена V2: стел нет — диск каждого видео лежит на пьедестале на планете; where: 'away' | 'stand' | 'hand' | 'world' | 'player')
  const exhibits = [];
  for (let i = 0; i < NV; i++) exhibits.push({ i, get v() { return vids[i]; }, where: 'away', disc: m4.id() });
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
  // == SECTION: gate-props == (врата целиком — props у начала координат, ось z — ось врат: кольцо с шевронами, вращающийся
  // внутренний трек с 39 глифами, огни шеврона (линза + 2×5 рёбер). Рисуются в SGC (GC) и на планете — drawGate (SECTION: gate-game))
  const P_GATE = props.length / 12;
  GRING([0, 0, 0], GR_TR, GR_OUT, GZF, -GZF, 117, M.GATE, hx('#4a5463'));                         // внешнее кольцо
  GRING([0, 0, 0], GR_IN - 0.02, GR_IN, GZF - 0.03, -GZF + 0.03, 117, M.GATE, hx('#3e4652'));    // кромка проёма (за треком)
  for (let k = 1; k <= 9; k++) chevronBody(k, [0, 0, 0]);
  const P_GATE_N = props.length / 12 - P_GATE;
  const P_TRACK = props.length / 12;
  GRING([0, 0, 0], GR_IN, GR_TR, GZF - 0.05, -GZF + 0.05, 117, M.GTRACK, hx('#535d6b'));
  for (let g = 0; g < 39; g++) {                                                       // рёбра-разделители — на границах ячеек глифов
    const a = g / 39 * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
    OBOX([c * 2.7, sn * 2.7, GZF - 0.03], [c, sn, 0], [-sn, c, 0], [0, 0, 1], 0.25, 0.018, 0.035, M.GATE, hx('#3b434e'));
  }
  const P_TRACK_N = props.length / 12 - P_TRACK;
  const P_CHL = props.length / 12;                                                      // огни шеврона в позиции №7 (верх)
  { const F = { u: [0, 1, 0], t: [1, 0, 0], f: [0, 0, 1], c: [0, 0, 0] };
    OBOX(at(F, 3.17, 0, GZF + 0.14), F.u, F.t, F.f, 0.11, 0.1, 0.03, M.EMIT, [1.0, 0.42, 0.1]);          // линза
    OBOX(at(F, 3.08, 0, GZF + 0.14), F.u, F.t, F.f, 0.04, 0.05, 0.03, M.EMIT, [1.0, 0.42, 0.1]);
    for (const s of [-1, 1]) for (let r = 0; r < 5; r++) { const ur = 3.18 + r * 0.085; OBOX(at(F, ur, s * (0.27 + (ur - 3.18) * 0.35), GZF + 0.12), F.u, F.t, F.f, 0.018, 0.055, 0.02, M.EMIT, [1.0, 0.5, 0.15]); }
  }
  const P_CHL_N = props.length / 12 - P_CHL;
  const P_LATCH = props.length / 12;                                                    // «защёлка» верхнего шеврона: V-клин, опускается при кодировании
  { const F = { u: [0, 1, 0], t: [1, 0, 0], f: [0, 0, 1], c: [0, 0, 0] };
    for (const s of [-1, 1]) BEAM(at(F, 3.34, s * 0.2, GZF + 0.2), at(F, 3.02, s * 0.06, GZF + 0.2), 0.09, 0.08, M.GATE, hx('#6a717a'), [0, 0, 1]);
  }
  const P_LATCH_N = props.length / 12 - P_LATCH;
  // кнопки пульта (SECTION: sgc-geo, BTN_D / BTN_I): красный «гриб» набора и клавиша ириса (янтарная — закрыт, зелёная — открыт)
  const P_BTN_D = props.length / 12;
  LATHE([0, 0, 0], 'y', [[0.03, 0.016], [0.03, 0.03], [0.058, 0.03], [0.058, 0.046], [0.044, 0.058], [0.02, 0.063], [0, 0.064]], 20, M.EMIT, [0.9, 0.05, 0.03]);
  const P_BTN_D_N = props.length / 12 - P_BTN_D;
  const P_BTN_IA = props.length / 12;
  B(-0.062, 0, -0.062, 0.062, 0.026, 0.062, M.EMIT, [0.95, 0.5, 0.06]);
  const P_BTN_I_N = props.length / 12 - P_BTN_IA;
  const P_BTN_IG = props.length / 12;
  B(-0.062, 0, -0.062, 0.062, 0.026, 0.062, M.EMIT, [0.1, 0.85, 0.25]);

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
uniform vec3 uAmb; uniform vec3 uAmbHall; uniform vec3 uAmbPl; uniform vec3 uAmbPlG; uniform vec3 uSkyZ; uniform vec3 uSkyH; uniform vec3 uSunD; uniform vec3 uSunC; uniform float uStars; uniform float uEHk; uniform float uSnowCap; uniform vec3 uSnowC; uniform vec3 uPoolC; uniform float uFogH; uniform float uIris; uniform float uHouse; uniform float uFogD; uniform vec3 uFogC;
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
    if(uObjLayer<=-1.5) emis*=-uObjLayer-2.;                 // props врат: яркость огня = -2 - layer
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
  // == SECTION: sgc-materials == (12 бетон SGC, 13 решётка, 14 жёлто-чёрная полоса, 15 кольцо врат, 16 трек глифов,
  // 17 горизонт событий / кавуш, 18 небо планеты, 19 лава / кислота, 20 грунт планеты, 21 хвоя / листва, 22 осадки, 23 ирис)
  if(m==12){
    vec2 q=wuv; float n=fbm(q*0.9+vec2(3.1,7.7)); float n2=vn(q*9.);
    float seam=1.;
    if(abs(Ng.y)<0.5){ float fx=fract(q.x/2.4), fy=fract(q.y/3.0); seam=smoothstep(0.,0.008,fx)*smoothstep(0.,0.008,1.-fx)*mix(1.,smoothstep(0.,0.012,fy)*smoothstep(0.,0.012,1.-fy),0.6); }
    else { float fx=fract(q.x/3.0), fy=fract(q.y/3.0); seam=mix(1.,smoothstep(0.,0.004,fx)*smoothstep(0.,0.004,1.-fx)*smoothstep(0.,0.004,fy)*smoothstep(0.,0.004,1.-fy),0.6); }
    alb*=(0.72+0.42*n)*(0.92+0.12*n2)*mix(0.6,1.,seam);
    if(abs(Ng.y)<0.5) alb*=mix(1.,0.8,smoothstep(0.55,0.85,fbm(vec2(q.x*1.7,q.y*0.25))));
    h=n2*0.001+seam*0.0015; spec=0.06; shin=14.;
  } else if(m==13){
    if(abs(Ng.y)>0.5){ vec2 g=fract(p.xz/vec2(0.11,0.035)); float bar=max(step(0.78,g.x),step(0.55,g.y)); alb*=mix(0.2,1.15,bar); h=bar*0.003; spec=mix(0.05,0.45,bar); shin=60.; }
    else { alb*=0.85+0.2*vn(wuv*30.); spec=0.4; shin=50.; }
  } else if(m==14){
    float s=step(0.5,fract((wuv.x+wuv.y)*2.2));
    alb=lin(mix(vec3(0.06),vec3(0.82,0.63,0.1),s))*(0.8+0.25*vn(wuv*20.)); spec=0.12; shin=20.;
  } else if(m==15 || m==16){
    vec2 g=vUv; float n=fbm(g*3.1);
    if(g.y>8.5){ float b=step(0.5,fract(g.x*1.6)); alb*=(0.8+0.25*n)*(0.85+0.15*b); h=b*0.002; }
    else if(m==15){
      float r=g.y, band=smoothstep(0.025,0.0,abs(r-3.03))+smoothstep(0.025,0.0,abs(r-3.27));
      float seg=fract(g.x/0.42), rel=step(0.18,seg)*step(seg,0.82)*step(3.06,r)*step(r,3.24);
      float dash=step(0.5,fract(g.x/0.14))*step(3.28,r)*step(r,3.33);
      alb*=(0.78+0.32*n)*(1.-0.55*band)*(1.-0.25*dash)*(0.88+0.18*rel); h=rel*0.004-band*0.004+dash*0.001;
    } else {
      // трек: 39 ячеек, в каждой — свой глиф из атласа (слой L_GLYPH, 8×5 клеток по 64 px); «верх» глифа — наружу от центра
      float a=g.x/3.35, cellf=a/(6.2831853/39.), ci=floor(cellf), f=fract(cellf), r=g.y;
      float lv=clamp((r-2.48)/0.44,0.,1.);
      float div=1.-smoothstep(0.0,0.06,min(f,1.-f));
      float rim=smoothstep(0.03,0.0,abs(r-2.5))+smoothstep(0.03,0.0,abs(r-2.9));
      float gi=mod(ci,39.); vec2 cc=vec2(mod(gi,8.),floor(gi/8.));
      vec2 tuv=(cc+vec2(1.-f,1.-lv))*0.125;
      float msk=textureGrad(uTex,vec3(tuv,${L_GLYPH}.),vec2(-dFdx(cellf),-dFdx(lv))*0.125,vec2(-dFdy(cellf),-dFdy(lv))*0.125).r;
      alb*=(0.85+0.25*n)*(1.-0.45*div)*(1.-0.4*rim)*(1.-0.62*msk); h=-div*0.004-rim*0.003-msk*0.003;
    }
    spec=0.3; shin=36.;
  } else if(m==17){
    // горизонт событий (по эталону): синяя «вода» — тёмный обод, светлый центр, тонкие белые блики-струйки, без мигания.
    // vUv = (r/R, угол); vCol.r — белизна (заливка/кавуш), vCol.g — радиус ещё не залитой середины, vCol.b — тело выброса
    float r=vUv.x, an=vUv.y; vec2 q=vec2(cos(an),sin(an))*r; float t=uTime;
    float hole=vCol.g;
    if(hole>0.002){ float e=fbm(vec2(an*2.5,t*1.7)+q*2.); if(r<hole*(0.7+0.6*e)) discard; }        // заливка от обода к центру — рваной кромкой
    float n1=fbm(q*2.0+vec2(t*0.09,-t*0.06));
    float n2=fbm(q*10.5-vec2(n1*2.2)+vec2(-t*0.06,t*0.09));
    float caus=pow(1.-abs(n2*2.-1.),26.)*smoothstep(0.35,0.6,fbm(q*3.1+vec2(t*0.04,0.)));   // короткие струйки-блики, кучками, как на эталоне
    vec3 rim=vec3(0.010,0.060,0.250), mid=vec3(0.040,0.170,0.500), ctr=vec3(0.200,0.360,0.620), hi=vec3(0.80,0.90,1.0);
    vec3 c=mix(rim,mid,smoothstep(1.,0.45,r)*(0.75+0.5*n1));
    c=mix(c,ctr,exp(-r*r*5.)*0.85);
    c+=hi*caus*0.7;
    float wk=clamp(vCol.r,0.,1.), body=clamp(vCol.b,0.,1.);
    if(wk>0.001){
      // возбуждённая гладь и выброс (переделано 2026-12-12): не белая плита и не «пакет», а светлая бурлящая вода с пеной.
      // nd — наклон поверхности к взгляду: по нему идут объём струи (к силуэту темнее и синее) и блики на кругах глади
      float nd=abs(dot(Ng,V));
      float f1=fbm(q*5.5+vec2(t*0.8,-t*0.6));
      float f2=fbm(q*14.-vec2(f1*1.6)+vec2(-t*1.2,t*1.0));
      vec3 ex=mix(vec3(0.10,0.34,0.86),vec3(0.50,0.74,1.0),smoothstep(0.25,0.8,f2));
      ex+=vec3(0.85,0.93,1.0)*pow(f2,3.5)*1.1;                       // пенные блики
      ex*=0.55+0.6*nd;                                                 // круги по глади видны светотенью
      vec3 w=ex; float mixk=wk*0.9;
      if(body>0.02){
        float ax=1.-r;                                                 // 0 у глади → 1 на носу струи
        // узор — по ПОЛОЖЕНИЮ в пространстве (три проекции по нормали), а не по углу: полосы по углу сходились к носу, как складки
        // завязанного пакета. На боках рябь вытянута вдоль оси и течёт от врат, на носу — ровное бурление
        vec3 tw=abs(Ng); tw/=tw.x+tw.y+tw.z; vec2 fl=vec2(0.,-t*2.4);
        float st=fbm(vec2(p.y*2.1,p.z*0.75)+fl)*tw.x+fbm(vec2(p.x*2.1+3.1,p.z*0.75)+fl)*tw.y+fbm(p.xy*1.9+vec2(1.7,-t*0.9))*tw.z;
        float st2=fbm(vec2(p.y*5.2+st*1.6,p.z*1.8)+fl*1.5)*tw.x+fbm(vec2(p.x*5.2-st*1.6,p.z*1.8)+fl*1.5)*tw.y+fbm(p.xy*4.8+vec2(st*1.6,t*1.3))*tw.z;
        if(nd<0.34*st*st+0.02) discard;                                // брызги по силуэту (узор плывёт плавно, без мерцания)
        float lit=0.5+0.5*Ng.y, vol=smoothstep(0.02,0.75,nd);          // сверху светлее, к силуэту и снизу — глубже: читается объём воды
        vec3 jw=mix(vec3(0.03,0.15,0.60),vec3(0.16,0.46,0.95),vol*(0.4+0.6*lit));
        jw=mix(jw,vec3(0.48,0.76,1.0),smoothstep(0.38,0.7,st)*(0.3+0.7*vol));
        float foam=smoothstep(0.5,0.78,st2*0.75+st*0.25+ax*0.16);
        jw=mix(jw,vec3(0.93,0.97,1.0),foam*(0.45+0.55*vol));            // пена — гребнями, гуще к голове
        jw+=vec3(0.45,0.7,1.0)*pow(1.-nd,3.)*0.22;
        float bk=smoothstep(0.02,0.3,body);
        w=mix(ex,jw*0.9,bk); mixk=wk*mix(0.9,1.,bk);
      }
      c=mix(c,w,mixk);
    }
    emis=c*uEHk*0.62; alb=vec3(0.); spec=0.; flat_=true;
  } else if(m==18){
    vec3 d=normalize(p-uCam); float hy=clamp(d.y,0.,1.);
    vec3 c=mix(uSkyH,uSkyZ,pow(hy,0.5));
    float sd=dot(d,uSunD);
    c+=uSunC*(smoothstep(0.99925,0.99955,sd)*3.+pow(max(sd,0.),180.)*0.5+pow(max(sd,0.),12.)*0.08);
    if(uStars>0.){ vec2 sp=vec2(atan(d.z,d.x)*120.,asin(clamp(d.y,-1.,1.))*120.); vec2 id=floor(sp); float sh=h21(id);
      float s=step(0.982,sh)*smoothstep(0.42,0.1,length(fract(sp)-0.5))*(0.4+0.6*h21(id+3.7)); c+=vec3(0.75,0.8,1.)*s*uStars*smoothstep(0.02,0.25,d.y); }
    emis=c; alb=vec3(0.); spec=0.; flat_=true;
  } else if(m==19){
    float t=uTime; float n=fbm(p.xz*0.22+vec2(t*0.03,t*0.02));
    float crust=smoothstep(0.48,0.64,fbm(p.xz*0.55-vec2(t*0.012,-t*0.009)));
    emis=uPoolC*(0.55+0.7*n)*(1.-0.85*crust); alb=lin(vec3(0.07,0.06,0.06))*crust; spec=0.25; shin=40.;
  } else if(m==20){
    float n=fbm(p.xz*0.07), n2=vn(p.xz*1.9);
    alb*=0.8+0.38*n+0.12*n2; spec=dot(vCol,vec3(0.333))>0.55?0.1:0.03; shin=18.; h=n2*0.01;
  } else if(m==21){
    float n=vn(p.xz*3.1+vec2(p.y*2.3));
    float s=smoothstep(0.45,0.66,Ng.y*0.8+n*0.45)*uSnowCap;
    alb*=0.8+0.3*n; alb=mix(alb,uSnowC,s); spec=0.02+0.08*s; shin=16.; wrap=0.25;
  } else if(m==22){
    emis=vCol; alb=vec3(0.); spec=0.; flat_=true;
  } else if(m==23){
    // ирис SGC (эталон L91xS5NBuIc, refs/gate_08–09): 20 титановых лопастей. vUv=(r/R, угол), uIris — открытие 0..1:
    // отверстие-20-угольник растёт, лопасти поворачиваются и уходят под кромку; граница лопасти — спираль от вершины отверстия к ободу
    float r=vUv.x, an=vUv.y, o=uIris, N=20., sec=6.2831853/N;
    float aa=an-o*1.1, hole=o*1.04, fa=mod(aa,sec)-0.5*sec;
    if(r*cos(fa)<hole*cos(0.5*sec)) discard;
    float tw=2.2-0.9*o;
    float bf=(aa-tw*max(r-hole,0.))/sec, bi=floor(bf), u=fract(bf);
    float rnd=h21(vec2(mod(bi,N),3.7));
    float sh=0.78+0.3*u+0.08*(rnd-0.5);
    float edge=smoothstep(0.0,0.045,u)*smoothstep(1.0,0.985,u);
    float br=0.92+0.12*vn(vec2(r*38.,bf*5.));
    alb*=sh*mix(0.3,1.,edge)*br*(1.-0.4*smoothstep(0.92,1.,r))*(1.-0.25*exp(-r*r*60.));
    h=u*0.003; spec=0.32; shin=44.;
  }
  // полировка: фейковый AO, как запечённые лайтмапы HL — темнеют стыки пол/стена/потолок, углы комнат, основания колонн и стел.
  // Расстояние до стен = SDF объединения прямоугольников комнат (+ проёмы), только вне кинозала.
  if(p.z<60.55 && p.z>-200. && m!=5 && m!=7 && m!=9 && m!=10){
    const vec4 RM[14]=vec4[14](vec4(-8.,-0.6,8.,20.),vec4(-7.,20.3,7.,27.3),vec4(8.5,14.,12.3,28.),vec4(-12.,28.4,12.3,31.4),
      vec4(-12.,8.,-8.,14.),vec4(-12.,14.,-9.,28.4),vec4(-1.5,31.4,1.5,47.4),vec4(-14.,47.4,14.,60.),
      vec4(-1.7,46.,1.7,49.),vec4(-2.,57.,2.,63.),vec4(7.5,15.5,9.,17.5),vec4(-9.,8.,-7.5,14.),vec4(6.9,20.5,8.6,21.8),vec4(8.6,27.8,10.6,28.6));
    bool wallF=abs(Ng.y)<0.5;
    vec2 q=p.xz+(wallF?Ng.xz*0.6:vec2(0.));
    float dm=-1e3; for(int i=0;i<14;i++){ vec4 r=RM[i]; dm=max(dm,min(min(q.x-r.x,r.z-q.x),min(q.y-r.y,r.w-q.y))); }
    float ceilY=(q.y<20.&&abs(q.x)<8.)?13.:((q.y<27.3&&abs(q.x)<7.)?(p.y>7.3?10.6:7.2):((q.x>8.4&&q.y<28.)?7.2:((q.x<-8.&&q.y<14.)?4.8:((q.x<-8.)?3.2:((q.y<47.4)?3.:6.)))));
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
  vec3 amb=p.z<-200.?mix(uAmbPlG,uAmbPl,0.5+0.5*N.y):(p.z>60.55?uAmbHall:(p.z<47.4?vec3(0.012,0.013,0.016):uAmb))*(0.65+0.35*N.y);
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
  float fg=(m==18)?0.:1.-exp(-dist*uFogD*(1.+uFogH*(1.-smoothstep(-6.,-0.5,p.y)))); if(m==20 && p.z<-200. && length(p.xz-vec2(0.,-993.))>140.) fg=min(fg,0.72); col=mix(col,uFogC,fg);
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
    } else drawConsole([['ПРОЕКТОР ГОТОВ', true], ['> ВСТАВЬТЕ ДИСК', false], ['диски — за вратами', false]], '#ffb040');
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
  const cam = { x: 0, feet: 0, z: 50.2, yaw: Math.PI, pitch: -0.04, vy: 0, step: 0 };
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
    if (st.comp && compKey(e.code)) return;
    if (e.code === 'KeyE') use();
    // only WASD, Space, E, Ctrl, Shift + the mouse (asked 2026-12-12); curtain / pause / sound / volume / seek are the in-world
    // lever, console keys and knobs
    else if (e.code === 'Space') { if (st.seat) { togglePause(); } else jumpQueued = true; }
  }, true);
  on(window, 'keyup', (e) => { keys.delete(e.code); if (st.vfull || notGame(e) || (libOpen && libEl && libEl.contains(e.target))) return; if (!(e.ctrlKey || e.metaKey || e.altKey) && e.code !== 'Escape') { e.preventDefault(); e.stopPropagation(); } }, true);
  on(window, 'blur', () => keys.clear());
  const look = (dx, dy) => { cam.yaw -= dx * 0.0022; cam.pitch = clamp(cam.pitch - dy * 0.0022, -1.45, 1.45); };
  // no «cursor visible, drag to look» mode any more (asked 2026-12-12): a click without the lock just grabs the mouse again
  on(canvas, 'mousedown', (e) => { if (e.button === 0) { if (locked) { if (st.comp) compDial(); else if (st.hand >= 0 && !st.seat) releaseDisc(9); else use(); } else lockMouse(); } });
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
  const afterFull = () => {
    try { if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock(GAME_KEYS).catch(() => {}); } catch (_) {}
    if (document.pointerLockElement !== canvas) lockMouse();   // the fullscreen switch may drop the lock
  };
  const goFull = () => {
    if (!sceneRoot || !sceneRoot.requestFullscreen) return;
    if (document.fullscreenElement === sceneRoot) { afterFull(); return; }   // уже во весь экран (запрос при нажатии на кнопку входа): клавиши и мышь
    sceneRoot.requestFullscreen({ navigationUI: 'hide' }).then(afterFull).catch(() => {});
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
    Promise.resolve(hooks.fsEarly).then(() => {               // фулскрин запрошен ещё при нажатии на кнопку входа — дождаться его, не запрашивать второй раз
      goFull(); setTimeout(() => { if (wantLock()) { lastTry = performance.now(); lockMouse(); } }, 80);
    });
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
  try { const sv = JSON.parse(localStorage.getItem('elx-gate-lib') || 'null'); if (sv && LIB_SRC[sv.src]) lib = { src: sv.src, q: String(sv.q || '') }; } catch (_) {}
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
    st.hand = -1; st.proj = -1; exhibits.forEach((e) => { e.where = 'away'; dropPhys(e); });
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
    try { localStorage.setItem('elx-gate-lib', JSON.stringify(lib)); } catch (_) {}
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
    if (st.seat || st.comp) return null;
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
      return 'Проектор пуст — диск лежит за вратами: наберите адрес на главном компьютере';
    }
    if (it.kind === 'library') return `E — терминал библиотеки (сейчас: ${libLabel()})`;
    if (it.kind === 'exit') return 'E — подняться на поверхность (выйти)';
    if (it.kind === 'comp') return 'E — сесть за компьютер: выбор адреса';
    if (it.kind === 'gdial' || it.kind === 'giris') return btnHint(it.kind);
    if (it.kind === 'dhd') return G.st === 'open' ? 'Червоточина открыта — домой через горизонт врат' : 'DHD молчит';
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
  function putBack(i) { if (i >= 0) exhibits[i].where = exhibits[i].home || 'away'; }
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
    if (st.comp) { compLeave(); return; }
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
    } else if (it.kind === 'comp') compEnter();                    // E у пульта — сесть за компьютер набора (без этого подсказка есть, а действия нет)
    else if (it.kind === 'gdial') btnDial();
    else if (it.kind === 'giris') btnIris();
    else if (it.kind === 'library') openLib();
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
  const colTop = (b, x, z) => b.ramp ? b.ramp[1] + (b.ramp[3] - b.ramp[1]) * clamp((clamp(z, b.z0, b.z1) - b.ramp[0]) / (b.ramp[2] - b.ramp[0]), 0, 1) : b.rampX ? b.rampX[1] + (b.rampX[3] - b.rampX[1]) * clamp((clamp(x, b.x0, b.x1) - b.rampX[0]) / (b.rampX[2] - b.rampX[0]), 0, 1) : b.y1;
  function collide(lim = cam.feet + 0.005) {
    const list = colliders.concat(doorBlocks());
    for (let pass = 0; pass < 2; pass++) for (const b of list) {
      if (b.y1 !== undefined && colTop(b, cam.x, cam.z) <= lim) continue;
      if (b.y0 !== undefined && b.y0 > cam.feet + 1.85) continue;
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
    gateStep(dt, t);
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
    if (gateHold(dt)) return;
    if (st.seat) { const s = st.seat; cam.x = s.x; cam.z = s.z; cam.feet = s.fy; cam.step = -0.5; moving = false; return; }
    const px = cam.x, pz = cam.z, pf = cam.feet;
    stepPlayer(dt, readInput(dt)); gateAfterMove(px, pz);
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
  on(canvas, 'wheel', (e) => { if (st.comp) compScroll(e.deltaY > 0 ? 1 : -1); else if (e.deltaY > 0 && !st.seat) jumpPulse = 1; }, { passive: true });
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
  window.__elxGateMove = { pm, PM }; undo.push(() => { if (window.__elxGateMove && window.__elxGateMove.pm === pm) delete window.__elxGateMove; });   // для автотестов
  const useSig = () => `${st.hand}|${st.proj}|${!!st.seat}|${!!st.comp}|${G.st}|${doors[0].t}${doors[1].t}|${st.hallLight}|${st.curT}|${PK.keys.map((k) => k.t).join(',')}`;
  const clipVel = (nx, nz) => { const d = pm.vx * nx + pm.vz * nz; if (d < 0) { pm.vx -= nx * d; pm.vz -= nz * d; } };
  // пол для ИГРОКА: ряды зала — гладкая рампа по линии кромок ступеней (как clip-brush на лестницах в CS-картах).
  // Визуально ступени остаются; уклон 0.5/1.25 (ряды; normal.y ≈ 0.93) и 0.7/1.1 (ступени к сцене; ≈ 0.84) ≥ 0.7 — ходибельно. rampY — единый профиль. Диски/предметы лежат по floorAt (по ступеням).
  // + опоры: коробки-коллайдеры с верхом y1 (тумбы, стелы, постамент, скамьи, кресла, проектор, сцена…). Коробка — пол, если её верх
  // не выше lim (на земле lim = ноги + stepsize 18 ед — авто-подъём; в воздухе — ноги) и круг игрока (R) над ней; иначе — стена (collide).
  function pmFloor(x, z, lim = pm.feet + 0.005) {
    let f = z < -200 ? planetFloor(x, z) : (x < -14 || x > 14) ? floorAt(x, z) : rampY(z);
    for (const b of colliders) {
      if (b.y1 === undefined || (b.ramp && (z < b.z0 || z > b.z1)) || (b.rampX && (x < b.x0 || x > b.x1))) continue;   // наклонная держит, только пока центр над ней по z (стык двух наклонных без ступеньки)
      const top = colTop(b, x, z);
      if (top <= f || top > lim) continue;
      const dx = x - clamp(x, b.x0, b.x1), dz = z - clamp(z, b.z0, b.z1);
      if (dx * dx + dz * dz < (R - 0.01) * (R - 0.01)) f = top;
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
      raw() { return init() ? { ac, out, dry, noise } : null; },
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
  const HL_NAMES = { player: 'Проектор', door: 'Двери зала', curtain: 'Рычаг занавеса', pause: 'Пульт показа', sound: 'Звук', volume: 'Громкость', library: 'Терминал библиотеки', hlight: 'Свет в зале', exit: 'Лифт на поверхность', comp: 'Главный компьютер · выбор адреса', gdial: 'Кнопка «НАБОР ВРАТ»', giris: 'Кнопка «ИРИС»', dhd: 'DHD — наборное устройство' };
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
  // == SECTION: gate-sounds == (клипы из эталонных видео — см. DESIGN.md §11; ogg/opus mono 48 кбит/с, base64)
  const GATE_SND = {
    lock: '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',
    spin: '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',
    kawoosh: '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',
    hum: 'T2dnUwACAAAAAAAAAACgMVz4AAAAANXDVeQBE09wdXNIZWFkAQE4AYC7AAAAAABPZ2dTAAAAAAAAAAAAAKAxXPgBAAAAlBwWtAE+T3B1c1RhZ3MNAAAATGF2ZjYyLjEyLjEwMAEAAAAdAAAAZW5jb2Rlcj1MYXZjNjIuMjguMTAwIGxpYm9wdXNPZ2dTAACAuwAAAAAAAKAxXPgCAAAAWk+z8DJ7iIOJhISDi4SIhnx5g4N7eHx0dnJ1dW1wcHF9voiFhoGIg4eFi4eEiYaFiYmHmJuVmXiDEMd7qChxFwpUAABz1G9AcOHho7+Vpg1cxXUvNAfIIgX9GlopgMjoHNKWXsrfZB7Pmqhrx7GI4EUY6udhqWJBJxmllbb+yhuFI1QXrfRqQmuE4dWc00ihteZ+kNqFFWcaN49CD0Jt6/bRrsyK1D6Kf6LkEci2/KQIvnizdDBa5AqzHqo1J0tcQvWsUoOW16r24ReGt55d9TwvyYHbby03oxFI+nCCpQW/neAL/QsMIxa8FHIX8pAkMO85DaaNsZG6S92TUsQfAb08lSuCZMMUOJNLRnxdjrwe+C7MRt+Swq9RrG6FOaNnUkwk7VPNGzluTDBvVdzCO44xYOv+HlhF5Wd4sForjPvnm5T5J+ZSHT9gfkXvOKNT+KAblsEvunyG678PgNY1copFEb8gF3QL9NKgHzCLUJq0IiephevMcoQge7ET0igyP3uZt/qW9z9WrTGAihmqQA5NSo3KDIY71c0zWFZL4qsKLuhDP5ifjpGa3EMPS9we5ZLUR+vBqTtTzPTmUHiyFI/69STc3Dq1v99IjcpTIp5gfqf1A1DkfpQN9vNb6tl8WyqNFo/3jQZo/VXy+Ndg7tCkSNxzeJwNFQ02Deq5rhuUqQOKIQZ2GXZ4N1qCX2nRHBqgYDEHxYNJtDGD/GXrQuoNKKbknHc54GMIt56226qoRPc5qUwrDIKPcCouHdDSmgWFXO5teLTQ/rERmhL8qavX0Z+/mQQMDeYFmXsFIYgiGumYklC78f6ucCvUlEXMkfivDtg1VgTYm107y7mYnCu0s78I93ryft7kHocgBvfzLJKdt+Gmknjx11sOzh7kzf84+cyF4EHBi9Gi2eYoqyyAIjTJSb4LU2Kn0ThfT998UrAsQVMDazIceLOykmyNziGq46QjdGyHdG2GkSim8vfgcQI1K8vaADCZEgOh/UNplHsHFs8tfadd1qLo6cjHDoVIv6dNnPmo3FVJEQ3/qvCMf/5CCwplnPNmfvfa/bhqPSaLpTNDpQev0ysdPbXni8DCeLGrMn+dZcQwqNzBwKOeJ1/JMjW5HxUElLmheLOz7KAVNznI2Q/J1jYDVjg9c8oAmngP75p2T9uznGunfJjlQdTwfUdDL9vSe00zjKd1u+drW+mvWm2/fcMBNR2a3aJ1+e2DJ5dUMFaYbSZNqAnlAGzYVD5qxXR1dpVDZ+YWlFoH0iZ1TvWaJVH3uv6SmUiZKCqKrveuSK8nNZMSPql4s7KgFK8n36xKoXRdydOJOCQqgeUpxw9oV65BmX5d+7uVolfyM61RsUbFXqaxi7dzANxNNwjQA3/JFOoxWoiZWJKasUFgYzR2uSEZ9+zHr1vjgtVvuxJR0tJ07kTok6zvzNnjzRaPH3juLWTDsLFo+yAgBDeZ9/wQ+UMUOwARq3dG7yLYzuRj1Ht6eLO0AXkywbDGq8vFRt+NId7sLwRVld6qVxVKPgnCbFhP7q/elnO4s5xj9rUEQ+9NJUmLsuCqZKc+oxdEWgau+uJsQjBLwBFV6hswCiI7DlL7lioZfy2mFU5bckROtDAHy0SJ1LcEeJ3kkHb0CWHQ2ePPb8DCo0ASq4KQ9fBFvYthuZpTeLUbO5qi0ocxNHOGZj3QVSkneik0P0DOtEOP8G18DUByEyc5VASKVQkq6xnp5XZ7RoWIBGAS1xx13qCKDdCmNEXdYcJ9Sj6jfVKM7Bc4jORMTvpebY3jFGUGUmUBCH38LEodT+vUxzJgq5aIrjTyqwjt/GWSeN/Hof0hJ5Bun4/avnvVcgllfXi1HSH/zXx4Mi9qWRJ2EWj7wXH4SPC3nGutpZsewH/Og6FriUzwqyTrIkmqQR05hoQcErYy39tH03hVCZ/RmNYUN83qN8FFRvS2GOyssKEZNRZPjZjcVVp9gAGb+aOr8sVnEL83BvvoZ/TAqagcz47yr51N51BmhkS547yDiLwGyCKcU67xeLUbBx3AIpWPOtIPnjbnDueh2IGT4n+9dDdOReUgxJmLGQysnu3AnycxyOWaOaKc5SVsa1nYAk9/TiXbhxuZrF5+6jE7kEo4YtBpoVDLnc1pyLlRyYVdL+4AZWKsxPgbET1rMwR3/AM5ei4sDAULs1kgCAIZCcDXL2Msmni/bg2ZHDZ0mYoyaumnZmxbDFqJUvIPeZ1wHM9ERXGmVeOUkG4J0nnuqaxNrkO9ghJt6E3gvck8OWN6Ynj6AzWkDhOe5TvM94hIprxQRub3x15kiUBm60z3u1mI5d08+0oK0vRX8xEOHyipOHfVtrgNvOPsimP4lIZ4v1dUeSSxyQNG2PGvj5UairYUqEV79U1+KsI2mphqKRyTyqGNCMskjKm4bvLyXDohDItEIwh2M3iERK3WanMlwbkhrJamSIwCNeOttda5DQFd+FGRo+NLqglsjpq7m02UsHZ8H4zcCfW8KoYaLcASlgSZ8lVSnW0Ea5iEeK3JQskxQXi/VqPo2HpMxOZueVja5hDgihg0z2JMWxo/DSXDDRVNrvp2+4trsGZpDHRamWf9p0uc1yiCBqP0bweOIeAjj4F2B7IEsibu7JlFquzg7cLxao4gwu2PDDLLmVW/65dHHGhtsUqE2FeigwwN08Tj6qnEJQaLDbCUKB0VpbuGAOwdYKWjeL9XlpodhQxkznUwfRNskWrqZgUV38gQcPHMNJoVTNfI1T1rjPeYrXVHQjVdD3fyW550L4fNfvIRE5ITgKB7x7ZdzEAxBpyd8cMy3AsRtVKm/ZS6ZDACtQ9KQspDM+KeDR/CJC6NL9geBQukKjwnf1475qK1uViJ0HcOeL9Weh/Qa3S6N6Nn4qYck1N0L7I0ah3XY/SLiAthVS6R7zl4jY8ZCUNosOG8nRN8I0Xfj6cGiadtJkZ4fruav1E7xtYfRdtTDEMXYPZV8Hx0ckAzDCcpql23IcaAck9id0z8PATCtSndy56MmBPMFtuQdeYvNzv9eL9SPoiOMKP2c9oqdRxTNUrFH65t/UXNg08UGw92jKwnGAspbGGuS/KtdBiqY+UrE3V2XPi8H1pp1P4fS+EwF0382edqnhzKcNQY4FOQWc46AkWcFUeDT2+h9hg341snihakNqMkuQqkCbJcz9kwMzgjltSBOEwd7elc53iSvgCu+pyKG/cty9pYwg8bTrD23v1GwNAtW9MlaqitomPsQJTMhjjGIMKTS4xlOMEwZv2fZf7laQ/RbxZXFSFsQOx0CZ8UEgdEqoPuUTYoo8n/Qzej7YtsGPixFsoyjp6Bs/FbVSN5MMed932RRlUFW94veJMnzc/Y+oEFzS0B8ybeszzlEJMvBeBIrHVImKaQpJo3n4WGvLHGGrmpUfMwYg2t/2Ska9/rXJqS2dNc2qWDNNBoLXAMFyyjjC5Y25J6Lx9z94yjtiLwZd29a+zFjLHkdsoOGHLOlvKYrUA2/9BwjcV0S3Vkf3iTJ9KU+T6nPm1fwXMHBYX/nNEvALeXX5R0dqSqNWhU2hGSb/1SZ3Qz+GauwiZ23dI0kHyCM6EnqhzEJbfyIlwHQZaJRnsBYc7PYuRFMHxeJZd8DZ3QGdtukLm6st0EE2z55sB4F3J0qN3O7HYg7yTNZniTJ9KV+TzWS4BGPU0tEldUltG/IzybhZaR5Rrf2fwmmTRlwiJ5h4NG0JbTBk0MyCH/xAaWJtXey5985VGOAyzux+Uu/iayquVEJlLqZjK4xjfYN195oiE5HovW6g6+jgzCZjAZO7mbvuMc5YLXp8QtIF0z3XiTJ9PzVL0OqgfrAP1CfoX8cMpd5ZcDGLlo3xsecsBsenmfwTjw3TLcjeaOFbboDZcs1AaGSgHQegrD8wnP28je0+JNbg8S5c6NQWb516dGs1ZNkcDNANpjehDXk2nrzWga8bm1QYyXB7yOGgpA3DaopIvp93iToRf6bYtSZ026dEWJE+QzN40/1v60hyv/cSG8X+gxiONA1gKH0Y4YBuC8tn+Ey4fsrKXqG9dzfgE9R6e50D/oA3swepd4z3eCUVYULvYiDhQ2/LIkM3RphREZ14+/HA6JL/KqhbdM4GWLE/F4k6Y23b0CkO9x/S2x6xOhtum+aBVs+16Ip6b5o5aVQ4f1zZ+amqgBZEXGhyN7QQWJWQCQJ1Em0JWisQ4PNgZ2A7OFGf4Kpb5kebmilRFxEoEq2HBxrQ3cdPBYbtPVreXHe0GqiwHigKMyOhX3V0uGeJN+6nbmRIHjE7vkhlNsfXsH8cQZyDNPgpV8ffrE0MJvn08YW04vegvksr9t2tG7JYJZd8mYptYxbOF4U/WfcM0eRSvvkhnZuJQj+HPc9587TmFQna1eoozag/i3XJfRl6Nb6nri3NPESUsq26fU/niTLA1GnN+PUefIDv2D52tPhonkbDcyDy1XsVPIhaVKn5MFFyXVth3uTVV82wt6pLzrlKZIE2VKIlfDvxm2EMWo2r0pEDWooTIaMkl4kErmvGsKWwS3D/pQyGWVGgk/Fl/cnBWNRL/mUvq2pDZhkmzpeLOyp1WIqDX97QJ1A4rCrvAGHDqlz30puYGotpVDNY9udT7hETwvAAzHQwWpLnvUQ1B+uGeflf5i+vGyVQt/YWVsJj/77dkMFdiJiZdcr1TwiLhV1nPkJjXUJCqIDzcB1yI2LAIuV5/e4t6VM+JJVd5ZpQ2wW70MdCYhsBN4s8s4xkxe7skaw42+c7FfQPJXYFcjCaRVRnbpcNkg0FFtgu3+zcn0Vo1mMyB3run4807GgBZAZUn6jU3q2t3lQMLM9ciojdsMctM4GaXn1ZAVqo16Tl3NMalSrhmotPNqWjvnQQNrxf8D/kW9mY3xZn/Zgo9wJFLQV5QgW9MRH6aKNbDmEnRf/n7vZhbbkkTrdwHGdoD0X7Ip85yhnF2cGlp0TExHh/x51j7jhvbdhi2/3pDPSA1kZdKl9B+8+Kt+RRbpoR+Jh32JePRg3h8vOTGZl/OrQiqxzx0N6ki+VRivncRDpLbmjbBYyUSiy1VGiuUPYIVhEgC2/8Tk7WRGMhX/1yaPjzdTBQiN7jCP1HBOrRUdfiUP7EynScNJO+6A5Iaf4Of4q3zEdF5nqbzdaVgzMxXXdsyeJVTCV+73RpOQGj7fC/it1xk33BrdDoQ/3G0X4WoA0DpkOTKQOiCWd3e+/sH3cfuPISt1oCMj37maCIU7Z91wJQPgqq27Ht7oOCpThYIGC+V5M0Nsd0WqKhdqyS2g2EH+L/Itv3Qgk0Ac3IXl/02PX3IlHtAqy26j6N98P0WHZLD/Vvj9+/w7FDaCnxM6uAeylwr4rld9f7c6RJ+pz4EN0DxPKkWDGTu1WUMmTfiUDh1ZF64+gnHpCwKDkTucQRSjhQq/j9SMgSDkR7t9y7CD3IpFr6sfB2+SDhkn6LPqiQeb2GOju5qBwlyzSLYr0nAU8D2B5JFREJ/PUuVaVoxBy3BGX4egFhxSeKZqXfsbPYzhc107+LFlCvit3h/uw8x5QpcuUPoEYqugGq4vmd5ABW+jdqYfCEZAHfCOQtg5qnZqfwn3RwUI+8quI9Q9dyT7lI8LimqB8CcCZNx4uxM/R8Pql8REVoVlx/t+eFBlCiIJ0H1eYShyklLVaTAYxKKfCDBQZm5T2qtdEVSCIUJUxXAOmnjLodD1CvirCJ+P0qrRbwzDn6C+AJlKKbahvqBBy+iOlxWmAdJ0wl2PYuBqiwvgm7jrdIgSaUQmKn1B/tk7RgSF535+ChucNxQc7XjwmeUop5CjAOJBQpuDF9Po+TSVTOhikm9Q87r33VLllY4ruGhmwbywPpFik3ncup3SeOuJt1s3F6vR1l7my1ILUQr4q6qvvrfi+HMMfOp9zXEyVCdKuDdJvg/jBosRm0hWbPQrabTXLbv1eLaWB6yliPWfy2I90Vo1/T50var1PoDuCV19TZjTwcwwueji3cKq1Nkc3E4B9+qqaK0ulusTHpX67PCfG4rDcyO1RcuMr5C7O2N88Wa/j4FAX5CxBEqgCWfPCviuIr+3uH2Tn7FZch0SygOkg/INsBaIYXurSdtUh518N/pRCm5b0mTMgbgGBEEJnwgV1ORtmsNGNQXELhPcdVFP61nrJaIOwY93GUXE4Tx5KEKFaqltFJ4xxV7gWu37q5P0gbcppnnydrImWuahjKPmerYy24u5UGX0UtbX4tD2PbBanU/XCvirjgTa8vJ7Qb3rykM6vUHEMGjHaQKWFktYE+7OCG+uUzwNP+EAjgSaFFYNqYo/rwXXA2KTKX9PZLWwAAtUtIqmckflgY3mToeBdfHeBsJk93WA8Yy48aVPmj+uC45tk5Lz0ksnBfW+r8xN9BuL4gUT6Wq1vWjlhHJ+GhuaGf0oNJcfDwr4rjOPt/kwlZ2EwuUDPftj40aSPOBgYNmc/+g9u5GnpxUL52yZULKdxmgDpEij92STQj4pvG4l+jz+jfQ9c8U9DE+/l2u68/+T4c09QOdxg25qfdUAcHdljCAxui1c8qdcGiubdHq5CzPep0eMl9MUgCrZXg8mU9M+oqcPv6IDTygMeNYJFaF4aWMK+KuqsPEDxKh8JLvBIU2q9DxvObzz81WBADuUpnMqK9T/BHdOsaA6jeKpFqmS5N8ERq28mRtV71CvTvhGJq1suTKHSx7EkMvCpXUzBcGdeB8hOLjCCC7wuhzU05pwvt0P1aHHFzCLzHMq4tGIcesxXg3dFKnSTVoK0TxjcxNnsU7sWTVTGb8K+Kt56wPvwjzPAG4cdfWG69sWYYSP5fXveJBS5yMfbNo+Ap89Y+qeuqgYPpho9GwSX7+G/kdtdVCzMKjPGrbPcf5esIQ/Vlj/iBV4Zj6DVboSEygHOh4dE4pJHwKRz+NZEdc5vfbefY0spYnwBtO8BzrMZogM8XnMI7oh8UtAB13kwo0K+K3eyHm6SVgItChpd24INuranV6y+ShM9FbuLSmM1orOKPSewOe/qH9Vx3QgJqPkF2fLJB30xU7+8CwFJj8GcaI6X0v0LOqEaJSHsUHbep9kzahpHv6ZYQ3dP20336did0D/FHsObveIC9kimGPaLCxavGieCc70llnRzcJzjbsKH4uwRklmwor4rfKIT26tdU3mqgcbJSExW/qdxvueFe6E/H757P3cqAkaHxZdSwhzqa0jsnwMe1LkTaQOqkzV/1ihQu47SVoZG7n7AReWj4NqlJE61UhqzyLDvivHkfpGG1XUEX4ecVgAPudCjrn8E9cbVQAEctUJIN/A64gUUXg7jnxsJLlA2rL5s21hCvit4cQFnHmhVm+kHt28cw3LugGgKVtPUrdiTRPfAKaGoo2xAK/qQbiLuTtCRRlLU0lgrT0090vJJpcl9vUucz7dZo0/dMaKuFVjKfDn60Jqn1wlw6wYyOUJ7mN7FFZ19tntooNbLTZ+vcudsEQYHU7iID/jnJxZl4DoXKWR4vF657AqhIr4tuh8wXta/iQB1kKun5Wx97REa2c6ha118Gz/wEO1+6vPgthpq5V5RRAcQ+WR55u+0zRiUKaKP4VBMMQHioXHUlc0jRjg55DV9GocfYXKCAbWgzYJJdOuhoNLNzkq5LUYwiLncA9ZSbdNDu2C0jZHsLsOP5H7552/FZ4OToDoXMSHnSSMjSW/C/i7G/yBR3Tt4qAWRGN6NY4MeopHwBndGul32/uJnSMGY7VQiv4kQLYMk0dueMJP1nx8O9yIpYS4nbMFKlxRI0N9zADtViIjr+vgira5fw0XXePAWW/pJc+j2xjQiqX3QUSwrxk9CfyOeISlIuTNLw18MPTEaG5Fg/9+RkclQ2fYoM7Mrelinp8L+Lw8JRZrTT+b+jXUZcnrrYZhvFgD5Z+juiehLa52ZMAuVXl9RoaowvE+HkKpIp0j1xpIsSwIxHNchNpKUf7pAOju9Onq4nxRU4bhl6C6yb0OmDivj2zuP6abMzNUU+n2d3r1h3OHuf/pXvvAdPNrb7g0mglNcUIhjX8/FG2RwojIva7QKksK+LxOaMlFc4fGTnn+w7xkhOGTrL5dmjkz+R2g3vyDUOmQ6icv95qVZKd51jp4j4NwfRqAw6Ja5XvQho4C2W4Cqk6oGtwNT34YWwdXJhqCznfuy9D4G9Sa385rQthKRkpBjLKWjV4/DdyB+cn6R3TyHAsaPTwjORCOFv00qKOQZ0C6ZDk8KCav8j2x6gjKiTZJnRo6pcKO0Qv4vEKgE4WBsvZ9DDuo041Mzq2mmneE+lI6KtsoJ7ldvsfertaLe5s3RzTrRzBuVHSp74dwn4pxAvGqi4B1AsUgL6brEXDmgfJvcJ6ygGpWiPdl0nOYBEC/wQxJ3tAlutZByJZra0XvR6FBv22QtjBCICevKfSUlzXcsIFx7t+9u8x9sbKTQbzJRNSwY6ZAzP/Ctm39tf2D/+85Cvi62EPzQnDb8hRPuB1xPXi7eUHsqlc8ZxyZp19PwGtxfVK1BeiIHFZeHlyvNd/l5Opw9AWi9/DLT1uGYKGQkZ4I+DAYlq0G/fI6sLx33xmYdL8eZuAtTV45i6FUfRImNQWfdiYI51E5Ne7o1xEgF4vMzFM02PJDG3jPhhwQqQQ7V3+TQuIsARcXKktBrDbuoTpUNHsK+LsR6Qvez6tWpi1sbH8jEaU2wFxz1dOkI3nyPshfWw7aN+0r2gsAw2P90n/5Y5vcPw7z6FPFN9GmcpSL+14Zzxg3HD30aMGSIiH/RU1dH5VhihkMicw3fU9RN7bQKpmwKL8DWOyQUktvTkjiT6nToWFDVUeqs9ZVF4AF0yEzkdOEf0TY3eHvzYm67U+yS8586LgGl9ZUkSsLT2dnUwAAAHcBAAAAAACgMVz4AwAAAOMKBHwylJeXmpiQlZeRkYuPlJKRlZSTjpSPlJ+WkpKTk5OYlJqYm5OQkY2MlJOOjpWRj4yNjor4vOCR9+EEEau9hnDlLVEZeMk9o3Ygja1udrFr5EBSnEUzloI07DwQaFEzkr+34fszjJS1/VhraWDWPr+/Jy8oTDW4WYrrExce3iiIz+5H/SoNfyphLgxvxl8rS0jdEU+9SWQG3kPwS3I5jnDqA9k8+SBhc5hOcSnBfBfx2MyzGaW0xc95YAz/6xrPvAFZyGnkagMK+LyHoal3GEbJuGOebJw5/rYF9vqcYPjc2BnOxZAfweACSzb4vjlnDNOEjV7c3wo5QSEBzxiceH9eKKdIA7vbo4iYFIGiEP1CTa5xoJZObq3CDpM4yolLqJx6D+ce9AeCXW9HFDxCDLzsDQBYmnf+VH3xdLvqtdCnUMYsBRSBDh+Dhdp5l9g07Ml4QFXJGvSUjohvxDTlCvi83s8y82kX/Iz3FIndmsf8IfPy4e7HgUq8F1xV67RPUSjw4Qf8tqOljk6BC8pnrInxItHJFSp5a6lp/l5iZ27S7q+2VLE2n62gsCJ0b/1bToItD1AIRlL6TBhtaGs4Fk6bJu8M6httrbB/NB6Ft58u4NENwMQ1OaFdqakOqWHLAwoNURkaAWWLWSU6m/c6HJuLu6RQBQr4uxoZD+MGH58ivd6tQelK6Z8S8hSiUTSD2R9RuM0FNGBkPITGLXB7ShuaRQ0mfROu8WskLL3P/2pLn8KioBXm++XdWzCt5lXbYPz0igxxVgIIjHGH5eaWlVRMtxyJg2ZPfB0GFwRdUtDXlZw6azrVIR1pz5mMu1cbxI5BxCg4SmzU0igWaiDeiZQzq2mvJYYavkrv4+ZxGskK+LrVGAubhGBx+JBiY/XJtOHP3nfVyVrUXGP5u50vGlOsu71hm2ZHQbLYVqiA03hXHPCPl1TwTVJ99vD04lDC++lNGE1bmp7Khvu1SBIlmf6RTBNlj45K1DFtU0+J8dtp+pfsKEif9bya0Xv/UrZt4RfFgJdcTQ25XgNEroA+rudWLy0TWAEMcbWiNqmMTUgmSl4APaVbbQr4vFd8VCyWxNPTqreqz6oIXf3tfog7Gfyzk1ZaXP9tlQBJoPNSGXqoFNN7pMPYaE/zJXkLTlUdncIE7CQiW+jqw7ikG7wtnRo5I/Az39emgyJXcE/cLEm1AghQTqAq6ijQR9eZkVWGRDl2xwwISooWN14dKBN4dHlODNQOuckJI8iDAeWX2huARSev/m8HBwr4vN4XUbFvAZzwA9j3QAEXVsa0OChJ8+G822FQeXJM2fn0eA4TnbOOkQHVm9yvyb55yUwCMzlUKn5E3dtuNezM5iw86qJvJ768RLvU4c78iWmvC4hMsJuTLzShKhe1Dwuu4tUJTXlDbuY0RwK2MkFZuoTdSTVDd5cTbgCXbVfChs5pxoLOy5+uSya8Dv5DoZ3PgOopCvi8fYGexkZEKuj7hJpE9lhbk6ypV9emtS7I9B44zxVwz16UF8IYMEAssEP8CXSUNpY8RTjXJK24UHg30BHDLWY7UunpGsrEEQ27IkWMjZ6oVEVETbium5xarcb9hAE/gZshqqN98mdmR+mCWFyyt4QuuOSCbzjMJud460MiXM2rO3KqwEov6/YhB0iUKUdkGozcJ1FwVwr4vHhdUV1OIRG1r0ljKJ+nZx0LUBNMPupqPMlQ0vJ6KrC1uThHPw1uCfG05Aw9uHbwnB2BGt+tkLNfQkLbGjthR8QKewCwVs8AEAARfedsLpU4feHQx3k6Uwff5nACe040dk0nDggB7k3qVWAR86zwpqI+R8UJSiq0ievu7gxQKNItWAC/tGlEIA5OqmP/BMEK+LsTopllW9bMS04LoN0ZGJtZKir85BfRBsgUGRcrxlb04hMfQv6jccawmwfxWP/PtXTfI5URWYL9EZp/PkWXx6SiSyNG4Fl/3V0HTsI1ZnCB+cWKxSaUEBNbKis1WpjWdisIyvpoTIBJRsEM2USh073eH4+ZlUtUz32vNbMxu5LpvrVqoS103C5NRGyGVYc/Cvi83ZVzvxwG9ZuvmZVfaehIj6UsjuN2IQ6ltvnm95z+gnSOyCC24LOZVZKLbmPyv/LaDtH3OEeTycKOZqRvdD0jPg82hphs+MRIMcEXdHrzuXggQzPhDVMzPVoJHWs/h8H69eBbRtzCQL5QdLiJTTeCzFwISDgRQgnhhbK9ePQ0ZEsKcuNSX50rIsr4vH/eicwY9xvjya522+WayaytbZ2XbOt6AtFrdnLK5dT+1sc3uRd819P8Zq3xFNihbjvvor3DAT4IuN2xZNDT8iiSWFCuuOxFdXu6VvVm4X/A4Ho9Ilfz44d85JuhfMOqudtKsMTwO+iaSlyZn6bWwS+LvDZlAqpDiuCfVd7lakLzB2XEOQDVpNlWb8ggyvi7MJeIYD2tUgbYnZ5IJk/fiomkIdprfMW0GMwafoOEq0AiKewVfKyw9wCFIklKZheAJyj6N0oZM+CrAE/hFMAAQ0tuCwPQ4w4k5E0xbzWvw88Y0WwxFHwCL9KBPmeHJygTl0tZXGlsrsgW7uz7ZQrV7PAhgBlLQUSdZrYmrf3rMZTNojJaKLY1CTDuZMqdq4YgzMr4uxKuVaXcPXVkQcg+zNjcdeXyzWgt1bM3FUZ9YK3AXnR54a8M0569a9ZXSjy065YSFVmOY6wVBbyKqFjW1kHMXpRHvXTOw4gIikfGQ46coWGuqhNDiFoXoMy0V5YkJcV8aozw02aepoNA5pKauYZ3PseJZKy2PMbHAraMczkBONks0caUtTGazlNH+q5bBVNayvi8931ImKbFi9QnmHiGBn+Onc2rFYDELX1NP3bCkrFuodgb+6MBXet3bou7lFsOMR1BJ5+G3is/QiGzRFad3dzHS03NU2c4VmDtQzvkbh6DbVNJOF7yG/XtscGbRqaJY2IFjepdpmmxpBR1ypoLd7fmS0TIevgccC0uBNrcg+aFOVlQovIfj5tkR9Ac15oTPMr4vIBI9IsoeK1C8ZEv6a+cPNORG5jYe1zhjCtWpHL9UvLnrbUarNNFza15KAVQ2TkmYxUkRTAc3HrX7HqZtl+qbCnAIziXeZhlHCsYpHXOqTQE3W70edKNFuQuWbWmvCk8HDKE8yutC8XQqJsHv4h5P9Wuk3CicmopVhB4wx8fYLxA6DeWLnUj97/UVE/K0xSInftkyvi8f8oALy13oPF8sFD+VU1Fy71ZSpDBOxUqu176DDmOLf2KofNLfP0dVylqEQkGgqk+TRz2gL1ntJwEShwuhmTyb6jxvfVztyqy0xFxA+Dl920sm3/HUdTjQKI/Fif+s0X8JpJzl8qmxWcR58r0mbTfC/KG39i4Xmv3KQ2+a+nJRjKXGbTql8zv/ufWCkLA9joZvMr4KHTxaCDUwvBbZ1FTpGCmmB5dYXoeimjuj/9EVW1NsnWEVpCYNlDFXCqyBOaVNZv+lBTmD3DlG1g/89pgpA7vqGS9AZluZlmcTALJ/OiEoDqvBJqFzuz9JRHqOjAwkLDfe9KNOekscm3kcK3nMax2ZkhW2T6Lp+lTmWAJOGp24+ON8W4wqLnRHx6UIymGLPKGMbr4KoUtNpgERnYx+CLngEzkVIdSGx1RIQKyCqcZweuPJmD0dSLBBljB1XVTKrVoLd5uGN/rzB4YOwWXviJO0h+wXI+SgTcZvqt4Y5fpIk3yD3gHs7mhm+jnfMKXS1eW6Puf4Rz5dAs7iShDa1kMQ7NyBrQWoLRRgN3l9YMGib7L8TughtN1NUEW5uu0Xwt5+Lx9i8WsBMqg3nEjlKapTaiMlYra8X12Sd6TtBkuaCArrVLp6F7WFXekBdW8Hr5uw99a1BbSW/W8H3yFTbBqbngOKxrNFreIeN3qiAtOlFsUnNmYEKnbFa5CHMxpM4tKP2I5tBIUj+sv1WzUUISLSn5jOwVjbUWnnf4oHRcLoPTvi/fV3HpPZeVrqJq5wWR8Gvpyyvi8fXtauSTArWO1+/pAvOk1TvKRVvrGmnst94hjJy/hfSG26cW+W8vLcPaOzEQd1DfZBiMVeh89DzPv5xKxoABTYANAW4Dxjak6fVJUyICdZeU1riXo58DTdwfWZEF44/eb91lnPxg+/Eqo6GIdnHPrvczQjSB2uApVgsKoDhAsBCINRJy8acin3bEleNjK+DXRrdSJ12NMAoOHGK1ZGFl1QbxYdPbyavWQa3G1+wQQNdvQvMz4DP7u0SPrc3X2pFeY8YUgK+ETW+PXpXx1QTgY6TpSYe6UBRvQPWUBKDYnRHr3L43XJkqyeYoKK08tsrmhOH3XT7A1+5Nt442Z58NwlpVTKLM2gh5YDx43z47HCMFLe4ZGrl9z5phymz5ZK/LThPgq+u+q28g8ngBF77i0sZFnuMezzN4gNEr5uRlsQFgEMavXBTxil9wZsoxbgB8rMM+vOIUgyX3ddvgw3GOj0xxjYlnxlst8QkL6gx983RnjPvalW/2f6s4rPx5i26bFo+wLFFowwkRVYfwnW1zNeT6gA8yh5WgH15IYBCUENnC7tzNBCJ7fWaBpmCbzOQcYT4fclbMKsA8BNIVzkt9z8/i8fXw1hOxm1MEh/o0D/uSt0yNcn8aYAuwU7Se9fNHuah/XGbF0H52BcGFspyDShOjr8O6aAnXp4kwW5QrhauHQ7IC4OOmj/tx9BPwwCiLGAhn6MEY6MU3XDokuIR7iWboy3XgA9edMXEycV5VtC+RSL7NYpKyGKAkWmUwn5foC93S8Da9GqueP5ctNpGmgBVfq5g4jCvi8P7VJlsOfllQBDUwbz8G0zzsSMQ2rcVCevhHxLiaCnfujjVVneDoYWkizaduQGlv0z+9/1eBOV01TgGLiWd44D4C0+e6eM1smzn6wVo27YN8HYJ811cs7iaxMpbKoRyif6UFab9C2fxkm0toOZSDmsKvx0H2gjWD9/oOYWMlLj0jTxIAxCWXxuf+QkLqaTQsK+Lw/rHcjxjYkFprYmV9hqQ5nBeXUn4wPW28t3J53GbexzxDXkHmqFEfWi8xd/DFtkkQVY//AnYPzfgN5EsGJgBjiiMGCN9Guku37awdIi0EChaacliUhaHjjZo/AsGITWd0RiUKpMA7m6ooMFL/V3X/ztsqwI1Gh5H7r/72ht8MCuFq7mtDpAamKlgoSsba5UQr4vHC4K810DbqhEmI/bz6fJQoA1yDK5mWj35Oy7arJ/b24EBdX9yoTsbrr8odO+fFDRUdxMpkGbdb3cxRjg5LU0h9NEU52k57RBwyRFMTjXE0j0Wfm/QfnKbYjJWe641d6HetBGL3zOYau0ArkPLcA26kopev+8oYX7Hs7bNU+i/fsjJ8GwMQzlgB92Rcy82Rw4Qr4vFfcr7EuTTMKUoNLOSgIbVa/FE5yZmRUB3HpqNAD0vbCN022T7/+PcMuGmqHLmfYIxQ1xa0v7jgvZ4u3dv2kHckmcxS/vYW8p2zez1QvHZ+A1JUfwyAeD7BhOU8L5RwCN93Ap8hq47i8N5tukD0ittSnP0FSY5FbXmWjoCIb5NkToLF+HMxMlZsJZWKAgwvC0wr4vETJkxzdYHMf1Ui2ItIn5JBVsQbZALKocaWblta92r8uOiAryAArac41YNyXNAEoP3qv18cE+HkEPmTf9jXuB1lVB+phg10yUccaSBGd3V4JOCX8TuQzcGHB7k6GHfe9VY+iRk4irX32RbtRjcJ7CwitHc5H+Kr6UZKdruIbYcN2OFy5mF6aBl2BSdIl0XH5zwr4uxYTGUZZZ8tQlKl1D1l7ajMEC7JATjX/66tU8KlBrbP6E6Mv3iFiMUJ2f0jycP/6FXPNJh1mX069XWhxyGQKlFP2zPnmQOSTHkL6jezaEi64lW7tN8NWb5PD/DFlNyB5I6whDmE2HoYXVtZzTANYoZcaYG8jAI06QrxFgtlI9LL5+omXgrGYs5U+gbK9OkmigpJc81nPCvi8Qfdf104wxR6LoQ9bOWncBfw41+unmwlVmm+Zl8USRL53HMIkRzwaiud17vWIEZPpvroawM/vKArhu/WDggPyPtUhU3Y4XSsaVe68d8OeUOZp+TBFgdeCNQx124+97TbUOa5HHFjNTRXM2bbrM9EHZPNTB6NCiqysFS4Gqu/KfRQfmGmCQ6bdzC2NRBsjruquywr4vIw94XstLovEmpR+z+iuJxNO1WvH5E2D2OwYx9wo14WM+yKY/eFkdwSAdomsrZ8QqyQas1V9+g/Vm7meq+62AkpgqrUnMGHjKW0kEJzos6gGLQNsJBrAYjUyG+3iBisEGMeN5RKCndcBbs3pjkYRByIMT9zKUSqI16bPG8uZYPameH23Er83THcexKUy7wyVXYtav1dtqzUK+LsV/k63X4OVJchxj82ObLbx3c/3SBvHzQ6xQWt9fHqS+IRhgkM2bjIr+Y5Mb/YH2CbH+ZpTdozTtD5YwmC0Voc5r22buTnDtrMXotanVW54pkkGfN77unHHEd3+hkk3+1tYw+ZN2KaKclHtV4ws5Xk0xwmAMbVoiY3V6BYFgO+nHnVfFsY/2Bg+6aZ1QtZPMGkfYNO2Mwr4vIBe+1zjJc9LW0uc65O4Ryo13wHG9J8Lp4RuozsDmSm8u3lnjFS41waqOLjb8ZnhU2WeNAU9fJPGGgin1O5zyyxsgtxEeC/AsOGVAxI3d5GhMWvnmicyBTJuE9Rgufrc5czh6P57wcIkxKE9xzqV5EDhgPvCwdZ/DM/Uecjsvypf/SuyumMnft5fFmk2h+4MDVs4RcgDjNw1Cvi8PPQpzAmXxgq0XLcvFcBkjCbOkO29AgnYbz1Dm2hVUZziIKQxPkCHB8EnXDxWCr/v9+1rrnD+czYZV8JiaUPv1KHsYgBTYzFLeUzZ+BjAZWuAn/5pVnEyVvabZ3UHFyUcvOCuXyfuMpFSH3cIZX1XGYvhQjSiKoLDyzcxMad7csFpTKhzO3A8KKAgXuVS+BI7Cvi7KJe6fkukD69YGQS38zHYuuGgqK3GvOparNyHsl/5nUMvKt2wd/sLmRREhu4v7sL+iytlGVlMec8etJ0fYHA807hiGLH3LpUZw/BhjFg2ybYWK66QzVVeQ1uAQtavrPW+lnkv6PHwThj/pxg/yc0Y4Q5UqgDNGyi+GY9aOg306pJ4KsKKFeH5Ngjz/YxNCvi8fSfwR0KEbkJZxeMqyxXAcvSdC1cMCbOST5KYNV25RrqbSqTnfnWnPOhA0/p4/xZi2cr83Lq6fUpuMxJmqCEQ+V9ImL/3cnr1xqV/rxwdu9gNMEd9D9kyMa9u51b2U/3NYvYHxePoJ3dZXFBsL/O0cJYSRmGKRQ0NrNb70vkSvPLVSmkK/Jd3M4Ai1nIJWwr4vIdWWI4xWS4F4WS1aigUQQwSFD3Btez9MBXUMsi6QgtUVVcIMYpMyTICvBwtzQcxS8uw5v3+Xh5Ac4AF3ZOcuM1Ug9aRyaDwEyLOMGwZj/BKK3x02BPMS31Z0qD5vMuaXY/gO4zjeQFVCqyvEZkxUj8YMJPlOQwKAvhBF7/1Mzaf+niOqYyjzrbYCwr4vN0bWXI3G42tJEhw82+9Lw2ww2zR1GPv6NTpNzeLl1txPxbKn1rGC+iZcXRxAXUWpEdyyThadBm0VZmJ3YEHtsQ0Ch/L80oZ5hUZ94V8r7wJB/D8Z3p82FkeYE7M9QgWPUKQgk693j+C6wOqa4jJKeP1AZ4h/ZdKr/+RiyT/AQ1GbIoEJFTTgFCBCvi8bmojdvo89WExTeN8PjrE/3OWRH3EXJUxVIIsLhvcPjI7OV2+T1RUd28Rfsp+AxLCcCQkVxZFW6EDZ/bVIU/TOVWxSUhG0usvj5rPFtXCyGFy54MxemV9aAeY/hoINw7fhqNDaIk14cqSTTvQQnks0uARcGxxjqRlqRC+hP/JzJ4aTvNmeRImsz9rZ2HzrpUroQr4uy/gTdHtYZcorZZYb2a1e/Q1OtKaSq7WABoKDtgxKSh0gbCeB8nj+3E3nYoIAABqS50ZKMPyIEfCJx1BuInfGzdqf3pmW+wa9kYfNfZ/w+lIo9SU35bE4IMkzoav2+LjhhUJGOgKJ67edN/mJOhGHMtnlu/GE0osRlkdC9304ZK+ElEM1h/1eSHGJv/nUj8w2Qr4vPgkz5OmEnH6wrPFhtmCQDpFhNyandoZc21kk6q6oNxsR3c1/KjqG8GjFul/wM6Bkyw1jmOm5rzeEVJFa4ujrV2FNoZAmqiTsC5sDGh5bFZOdv0nZYBQhDsvEyZD4UWcZPUNic/8ttUKJh6kafGhOb1z6JXYjolDyiPrlWIa1gL809mHKHcPp7MhrosK+LxwcWzmQpyJ0jEK/bWF3tPy3j5IPDRJzWZMw5TRc2TjTVahMcZfdio21WVab97KEpnFyE5eqT38xbNHGFoJx++fz4zyZaEGetiy5AYBFeaUfcsxOPlELy2E4hkRmLE0r57ysipiOzLU0iIJGu8sptUC/3jQbEKPgQv9Q+9AjUrsfK1ivEKYknsLlX7LCvi8eFLbZTQch+Iju8T6m1kknMthBzpMYpywFF/fOMd+uXlW/dpi5nCYG2XekV034WDwcL+R8OS4tW2bERofDeiBePsmocunekZ93/bnEshO5cmqWw2wQ+j+7/0X2gTR/ZBOu9Jfa2j9+8Jt/6e/n3bCg5JPlQGzGCyJ5hRAFh2y7ksSM0ogQQrwfQ+aYEmHPwZ6wF0K+LxFaxd/ZDjD3AwN8Njvj4Pi1ly3xalqjiFvAybTT/O01qwWyes683vpBv5MkzhzA1QKvpa8z0wR5+POk0KJq51uriOrgL71ImaO3fyuE3PUAlvS8gYcEBlISRVRX9p/gN+UwpXN3VkryEPP/1rj5ZrHMlNpJoTkA8300b14RfDY+AGVxeDlr+xKJp/whXZjCvi8cIAxusMTNkUe9E1hlQwZgRIvMAX17ZVImtKQVfXWYkRf1GQ8KLRWQv5WWH/u82NNH4aCyow0XA8l+B8AeBvzNNdhtuGEv68rvPR8EJEHvc4n//iwOoi1I4RzBFqqIqp1WaUuneuaaUCv0dXEKj6qcck0KaTsouytOqKfnpa2EzKkAzf5AmA+HtJ4V20K+LsRZJyxX/oQeJyqenP1wn2zsP/dMGlMz4OaDb2B4TlCSGDTbcPgiCySeol2j6hIzQ99oDL+6s+76JQbhVSpkJaD121U8kpbYevnxsfKFYbqVOCiwEHgLQfATc9A9qITYZA2rFvXQUJY3DpfTyAaPNOyrir1GA8YXf+/N2TM3uhQeJaGVrbgMzwsxQr4vcZ/6munZkeDMxcW+wN0Qs3rRCproe6Ire9aPayM0m/c3/bA2qaSsEYqW67V0MlWaU/72N4E8klcO7zmrVdXDFHW9mYpV03J4zGlOR07KQGGTQ1W4+yF55GIxiR0luFKWc8Qk/h+oGO4+q8pgUDNZf4n/7wL265hj6khV0h9U2Povp6AT520yzUTYQr4vETPWMbe65YKN0+OTNE/CI5juSsByCEb/shF2I+nxoM1JNCSMrdXmVtqBiUhySYb8W6BU9cd8zL9NslZ7B4++ekpx5FJAfVvUr4MO84IjOu5w/LfIUfzJXM3qDwh2G3rLYfrocJbKYVbrDOS7PnJaqMZrZDZUxLNrYoXBRI+lEncstEAg5Q5oCq01qEK+Lw8E5zvx7i/BB50VnC11S/69/6Ham4e1odBww5CYhtbLyzdLkMNfJTVUQZ+yFjgFJrDJLuYfKVxfFRV+OMsu3C3t7MyGpzeV0gM6IRdZewflj5ERYUAGD8fqYZvPzzjWMRcon2kg039mPzN6yyi5GsPd6J+2FtYcxTn9iDlmLISLUsgye5wYMkKT2dnUwAAgDICAAAAAACgMVz4BAAAAD8OyFwyiYqLl4uNlIiHiZGOjpfKk42IhISFxomAiYmHjYOIhH1+d3l8e36DhHx7gnyAeXt2gH74vLqhPo/frV+X5zUH+LJL4VtwrO/edArihYeRkZjjbjlARtByjFD6k7151eVJ8eURWC7slWMrcLvuYFH6WoDRCEudH+KRyQeVe8E7/VzzLgquxWL0KI1/gyzmKXkwG8kD9Lnttl0CpwZ0s+0sVxtrf+j91qqYrzpea5Ax+zOAwzoH23nnv91xCvi8btIDervYGvoNGy64wcAkeNsNfacX6srvSqKubxiozOah9rwuL4Y9P0nXwQKHSzKCmfOw7tM7x5zUZjJBAPXpvSyWOuc2qZF1c/u4Y8pv9frF8YKqm9IGttUdBwXFaBD6AL160vVhC/aFUfYmnD/z7JM0aJO133RCREl19Io6bIYrdAtcvSKmyvi7KUIgIoI704RiuxF96mJYA+Pnc7zFQSAm6txwvGoj3E6YQVv7f8gyzrNIdFRZnQJiysInLjOb5iSTKzJ07w6A5lU8ReMEPz+Rdipdf9cUQfFU2HU+iHIhm7TMg32R3w5/Yk//07TvYFe8w4YVxz6w1eMO0cueOb67QcPlNYWa6HzERrfdgOUeSMr4vaGp/qXazJ4BOpUbUEHHCK2bgVrPrnmRZxfcLtWCpGBb4QfTyQIUaCXWQ8Z+xr8XXPArPsbU/919rYvts7Gmy4SyFRccxfDcGFTD8Ea/1UgthCHA0Y95ArBoymexB9nnQ1J4RCdcS6qOQat13aL7JF3TE6C/7+Sfm3e+m6VPwIYS1FGICrF+QujNe62cZBLhDiYfdQLK+Lw7ne3/ChbAKYwaPn3B5KFlOFPxd9qUWnigN5eKMBi5M4ApHDliNiwL/fHCN79wxd1/TVHAPda7F7tPmG/xz4MVjZ/AgzEvQ7EHGMSCX9NrtHhqzuc9L9dQIqb/GDxMUtdPI56hN8CnU4Ppf283Dgs2hYQw/aq/rzUVcq2VSqVL8WA4MlUQxmgWy/i8UXe6kY14zJdu/BhVxhdT5spE+O6V/mDJq92gJDn8h7sWJCYeZ2H1MxdG7ve7Ji3n6jTcyv99S/YqxokL6DWue8fV1YvJubWXY02QYCF6Oa7OxyArZqfFV+PR23Ci+YtUZBCfzJ7ZMviLH6X9TpztwNrf1sLVT67KmG8HVnKMEDmEeMZYKn2/grzYyvi8fXB2MAHE2cuemJi9TSS7OiN+vSpGgQgngFyrXIa6/DE4grsFtXBL7jBZloP4UdA4y0wNZBcrnj1ZGR+VQ3+zSrwHn519lIasOF/0pILaceiFEIUKZPtxluR3P2ZPwOKoeg6dihakCgtVx6yUbizlbslP2Eo7/k+g2YTwFepvSlHrjz/yjlXTf2duKlMdIh01IMr4vOPoEPJeLvSkgVQODJy48KBYeg5BY9zgIkgHEU0Rg6WLqKsO8AJbqYO1bvnrwS/u1Y8MuseGWsIidfhjk5cW8oUgqqWaEHzmlysRiVmlYBpx0BCNLyc2X28qsoVRD4hxdjnXgwG3RHBQIE5JjCW1t2EvsCFMH0qO1pOdIPH1CX0i18dkPoLL+LspADTe7GeQP3ZO4QO2wETL1K6lGc84/spl+W+fRKY3sOYROvia1TD7IwDiGdgFNRuLk+7hrfX4yNGYfseUf3Eoz/2lGnddrhmFV8u9g58457yMyvuCzfUzSun8bPVPPHmChImTKDcV9AEgyzLrk+0QdzIRlr3Htk8l0i6v0CwXF1Xhv1zL+LxuMRchDamleRUjV0ZqySFRWlP1493doEMc88+7xrSVA6UFBHYspCtyhKPGrc2qTcgu5aNLYj1BDK1YKuDY7RSEwfITnZjpuT8Q+4SKgukyJ7tpPjUwKFfj9QU9LPeZc+rSvwOaVWUStgUDO7Zxr7KSe3XC0C9J1WKiXVzdmNM2aD83/syR/Mv4uzCXo4GmXhqeOvXwQitJn8KiGVdKNywHvK2q9Yv0mj5ZoslVQkeM90VoRHHvANV0tFTmvN2qsuJdWefRmUlXvAdv7qAIoMFWuTSwBMeuyWA7SXnXK0wPMh2gUxcdspxVMfqxyvDKGVNEuWOJXKaKDUlKjUl3SeTrEvwJYSlt/o+5aeDFjGR+xbd24+wKm77L+Lx5GKnPX+WmNwVGTAfyyuVoX1E7XWxhkZJjeSMLV2Zbz0fU/296+C/qLTyyyH5ji10DeodbkOBW+/q5vTcgFEARhCJMaF7Dg6gOJG67ILttlvvlFcN7QXKP9shLl32/pUTd7GvKOlQkB8jSbBhlteSK6f0w4/wVUvGaMma9Aht7FSk6k4L33byUZSBYyvi81NPBZq2jXWGMsn5aN8Sp9RtdBVLsIbg7uOyj/2SZSs4vDfkGuQLk0Qh+fjp1xU2GDBgk0XNFfKdGWr4hins5+8sFmRh0XLa/Xk+n0oz9U/7GZGQAjT459hXxAehi0syqZmhzWR8rbYDViD0u5inlRCZGEXg9MEqrEZc/fO9L4l65avBPagCEhsUVhMv4SQG3xEgMBMszPApMQzKRNiWcoEmbBQDIIBb1zwxZaX1Dcs8AnDWpTSbfuwIvx4GGafckm98djnvyx43oKoV6BvmhPMrnmrPs9akZ9hSKQFDZYygeYnmscRp9TNW5mwQBfAhNym/ifuAcSNV1w2EIhNt6+uDlqCX+ETaU5Un2mf6ITKUmsowHlg4JYMMICKc9P1FWZX9p+Ocngw6wwRfOtvRNFb5N3AXaOG6thZGlN9n4JW9PyeTEncACDXkqWxNCKKv6V8K35JDHfYZUpXMYSVaOHboc8U2xQ+mWrISg2h8EyGl4rgueJbFIfowSeXTjIgtVvfPXhS38Cv3BYFF3jtb5Y0JuqPPGhyLs40/3Om3M+/4H/Tc+LSPxedGrHtu0cF0fuTBV4XlvMeYZg8TrlKTJ/x+OkSb+d4TZJH4efm9UkibKhEfvvpC6cCmtiSrjxXFE0gCZCOaf4NUOFsDkb/jodRR2Ztt/8HZRszckzsPz0ukVmNUEZIGYtCber/PSg/dAvvjP/fDmSTgUzSO+DYbk4qDGm+ysIhEPWIJvp625z+PwTzDSi8sfKMb3wL+83kr61DpLyXjg1uuiFCPQJ6dplFDCjf/T5pYd0ROxVcg+jEDKEbFekNNiM6HzsaKXGm1A12EoMnGDnRFUp5tAUkLEb/jlxdzoS0XwAixfUgva4HsU3VboZE6NMwtXAed31L4uAijpM8n2bHdc907IeurQyXXn8nzphpGI/l0flRoeELKPXNGl3wvSyfrPFWJMoSwkOrySuBb9WNB/omp37EuPGTerOi/OPcuaTrRlIPyxolx0BNpjHFPJh65iJMqkARFzyKa+QjfSLna5cflUb/jm5kivPl159yge0BjFw0GnOB/xHcOV7YYprHIckWNB28bIweX8KQy9xynrgpnVyanT/lBf0saBx6mkkaV+DoS99vUIO3m2qcUb2TocfZNFVQirviZG1vtiTSKvILL4Z5PwgBkZYmxXnD+sIKHGCRiU1DgjfeW1POujs8eKP5MpcyDwieFxbG/45uobkowuzTZGmZjNeCYLcuMkR0lH6/NPwLxZnZGEgXNmMQ8wEETsfe9J4byN0CtHkC2CBbXUebp+tgu+ajluuqbF6wFirB6ma+577DhsyxjOKpcMrI4uhkK0ecN0Ys+GLszVhluIjaASHAKNSPhjz8xK2jFySvWJa3AInBefqsnV1G/45ykHPYU4+KKNRckI0wSaSs3RJFI9Ee9cKThXY4bRdUHbOhM1IYbwuhgDuA6kA+meb6OPLIAo64KONeoNxyDAZaQEueGD9pXdnrwts5wWVrMFlvFs12iY790GEafVaIABMQtSawClRc560Uc/ajfZVRlUQ1/P8Iw9U9XVT+Tr3i62JG/45vQ5erYRc9TCnKW15f62+iDQfkCPlnTS8ijschoRHOQfMA3imoOx0ew2QbuSak4lG2LijTfryrA8IrJUk6eRtjF+Vc9caiyQshFXBPCw/LVJnp2oc5EZRudie2WxBZ6pXRQzBNWmGh2swFRx5eLUOs6/UMWWsXedhCuDi8rZ02dlZ2xv+Lz4mX1qHwJej8BZbsf7UKNC3rfhYCXmEGAGprSisThLH3fDV5VL989hDYWsLF47PJS8p45QItvKc3sho/xMnCnkiUtRbbpc0FvUjfQWabEUKL6Q87fa1lesxDY5AWeQWMox+cwrsNFU3+LcYQaQ5/LRbS0z08r/5ghk+Iu/Fl7SdC5cMdFp5f/zr1P9fEDtcBhiIciPG17jgqsMGJh4BNRlZ+N9W8ILT0v/wAT3cgLoyw3h1cijcIbZoLt0AccLhv0fCwz7+LsxSektfBWvVZuWkOWVOkXP22O/eWnywjqgUha/HFCFrHe6VhvRjZOgT7qRAFVid1lBuv8qXRQUfLF7V8C7daE5P6pa86QRVMfbor6IsRPYLuthfARaztfw8o2PGzrnIE0F3pYKR9JuOIr5/9YD1XG7EPZ7gj5gM/K5iRpVV5UnPeM/WJrwnvv4vD38lce1sxBzAyILsIl7yO3NDQ1esLmp/DxNZdmmePucZkCI9un1a83CvWEyhTQehz5qBezcNx86ANuK+FHmdoBmOFQbLJDZr5nzAISfJsv8ILBWIknnXflcFrtxTInyzCnjz1vscPojI3l2kPpSTPwroJFSv8KFboW6daKmuvgreg7nzzZtYsEG01/mlnLa42oMY/k8Tt4gRtfstRntYeEDaAM4zR9ZESyPif8pEiSmc/ic3DfjhWHCFU66gtfR2E9fTwRyo4XWOQ7z9VqmyWISrrAIH+xjB8wezPdDUESP1zB1QuNynKc49Zizc7puvo91EcU2CJXwO/6Q5TN9CI4hg79gJFZv+Lz4I/Vz9uDk5vizbQSI286cweKxujg0gmZobuAj5oYfnkMtKrhflCvJ/9lDj+0WVjpCYSX6TKjhOfwoX6hoIdkULFs3mMtB+Tj72Oa+T2tBONGXr8RQS1YYnJ4SJTcKw02pAnIH46gUc5lLc12K2JwgKd7A3G/vQWs0D3HcuvvGDA+K1PjMKMr4vH1A2rZQFj1hpTVTWqiv8udZZ8ZrLisETiN6TM90cXAc3uC3j8L0DcNe6UsHNV6RGi7XjuL6pdzpQkEtlxjCG2Huwas3dDLwIHBE9L/S3NgS5GzsF9C4BwxvvFs0o3fnQHOMWngHM0CaVCF4GUYNRMhyHYXAj69m053ojS8ZO6SLzdDceMr4vHZPttHlQ2FMCmXnOLijw3Nphfhz0wTeO5+q2dX59opbH/x7vVGddsJRppgkk/CbAejPJ9h0s/ZbRqTQK5nv7EFjKp50mLqomutOnVPLX9V7ic05g7pHJYobcrxNLDnXZG6mBROXtIyUE6uPXnsWjd1E8ysHAnSyBaW91XSZPL3Kz9fndlaPrNQAzMr4uy/nM2u+P3Lwez8MBFJcgxcIRm9Sd7JZSU58E9LxPIOPYxHvT4DkvMyaRBDOvDo5T6IVi4q75iIPgH6E29eXSbVgQ/KBuzBW7d9fgJ1RM+FAvQSrZSDJVlhNs8fsgw5/90/uGroPGsz+CtQsgT4akiX8KkT3+G4vhTCfLEU9iAgSyvi8PC2CLgrOdqMWZ9ygd5OCq4BAnZRPUSKlbPIyMyMfwn7+UbEmRrWCMXVE8gLgcnqq0Le0kCxngfUaQj+Yx+TI2YjAx+6ZrHCP6T0jjZ2Ba0INA2VkNHC4Is6ZCbwNlh/g28Q0Jffc0BgbSNO+Ikc853LhbJIbMW8b1GimwIevO8skBEoLeMr4KoaTBPyidjBtEHOcgVWndRLMbS0IUuFLOAu9zkIAkt8mz88kYrAcDNMELnUhzzoGljoUFxU5iH5HndC1L1tVKY3kmq58uoslJIh5uYAd2svhRTHQrxC04OoXDNMisVIESRvwhyFnl5GS2gKlN2eGOowAfmZu9WLRqcM7kO89LgULYX34Jp/UeBxWIW5yDiZ97YROAdxi8pRUdvLjUNSeyLrJmOguZ4s34WMXxuXFgY3U3+6jcT7HiFtsHf3JrhsjZ1TVjf2fZZCzdSQRGP8QIySiIfvHm6zzHSxXAQ+aQ6fdwydmqFErxRij/YO1r4lsQSi9tanz+nGlC2R2s6CVzPgz8Y7/USJoluZkSDnhwkh9Qc19UwLT88w7KsDUmDQA/nZDgNjxn1MI0eO03tmJ/OuiYa5lKp1owCqtUWmlcBErWkiOlivpHxKhpJ8mH6ZUIxjklaSvCF/5sBJLdIHf+u/fDbSgyPAaVfJ4bcFs0eAG1VhuJ8plbGFVwe+6A/gl5F+sYTktNSjBr4C3daaOp9wDtX/OcWrus8SK3Eb3VSUNltDSOchIMip5pw4zPzE1jO9ZlUPs2y1YbXaaV+/+T4cmzDSNDndc6nLBsi+xwVWulxw+P30VePPn4s7rSEtO8whExU9H32mpGC3LnkPshEiZhXRp+CizxjuQNFWdbRr3m/8OokPdn/7mV3HMBdoCyRWvKifmQpXCAXrCFfmOLoKmuSYQHqqXHgLiGptsNz0Xiq9CiSjxUw5ukRzimOaK+VwR98gnl/+QGsvn9a6cM9I8lr+im5xhbkIGFeQbhcwQWi+Ibn+ufAee4dnAsfhLG0qu+K20wtMeJ3/LuVXl+osSWge+vKiKcXorBAMlVTUFvFFxWVYfWjvHxmrSGtm3S37WRyE7QwhANh2LGg5B8cy3tZjWMkecAC0X3uJ7BSzrUuxPXIlEzqj36Q0NbZlIqaoLgWmcywshh2pwsqFFHh7KkF7sVgtyybj4KqNyH0BPLc2nekhAPUtGUOFOYFcWeTL+671G/qDlGT2UJLAm2mSu1g5Q1dOt01TbQNBILfS2MporZcT+QVW+igkWpUoOoBRLqSdSUN1nIYq4a10S2v0V+zFS5es3Rizu6W1M4nNE/0YEPb829wZF5dNarnqLxfUiu6/4CePmlw5Oj+yyYuyGHj5KGkfzXDcQJm10axBJYO2MkF80bSdbggY+T6Up5QT/N14AMMX0+taY8NbW0S9CYFmjofB6kwnPs6hNVd4D/KgZ7zGvvi5XM+QSB/cMs/CKGgd31Z1qvJwpa0WWhWrO4Vz0fiVplHG34fwNwjvHyT/4SbsZSe51E19u5XbLPg4plfuXX+hxI5A8CH47DdSiyWHo2v0SfTZdQKHF8Tr58XvVw4VpUz7tHGIwy2f5sWziPKQ7msL0/LIyDz08BPqICCkyEZMl95iyDpOJw6hMde8kkRNvjSrHbJfe7SvRbfghiEgS1depmQ6H88QIeDlLxod+aPgFtwwHDGWHi8Zot+pUwAePjoXsoHozIqFHIeCcnia420wR3iV8wOAQ3CI1kA+jCQWZDeVTGiFom0+TkMNkgaHXzA30a0u/DeoVMAt9VLihBQfuFHD/7W4NsDpJMKilWADix3XG87rHElgpGDKisRE8hCopoyT2nEUCherNb9RILlqFP/gqqxJEWf5mwVF+FGf+QsfiK74Dt6cTM0fIxHMU5Z9RKpeMS0hJ9bqVNfRfPFndDimT7cchVcxnLhF9UanUWBhGLMOhGDMeaB87VJVNtL1hbweQmD17QpiNhObNXrs6+lx/i7eIJXalxpJcR7ag/1jaJkmbe3PVBrdE+6r4kdO9A7sqhjD7Ms0sB1PWVVD8sbYSU8NnvcBR/DNkw4gnf4/WWC4UDBwvPlm10owkC+hBuCZMbmg7oT3XwbdB1zM5CN6g194qqXhal/eNMzAwlrcFKNMok9miziqcc+Y17YCQ/sxC1o0rtWbPevJINYPVzgP647p9xjn4kZFeReJWG2dcr8d8VzU5xO4nv4KWFXJwjkm1noW/nT4gPUUF6YQbRmVyfyU1CMDs13u46b20HLowqQvJXVuc0AH2Xh1x0LZnlG8g3WnTy478Lk/F6+0Be108e3ytE4rnbXydi8IEjbaYf+a6baDqf3/zqNQEUOPtJMO1TLJZ58k5+DKJ0R5PXdHuHXAKl8Yllhlzig22E9JAvJ46AmxCnOmE2pK5qABeH1EiVi3eJNg+FSzyHN3pLaTQWFfN0qnj/d/e3MR62epY9H/yWsxOz5Zqqg/g+exl1J1dvVgsd4D9rKkGmnX+i3tGYvIMzHuQ0LOI9+Fih9NA00NZM/gyjLun7ebiOzQLu2xZYO/tLMG4C5Sot1+yFRzL6aD33GOm0aDrqqMfte1CTddkIWAaLzJ3JMnbuTITdCETZnEi/R73LSSiDoMC+a/SYVOmkfeABJKscvDFsKYbBQEoLblAqCb2fqsZgfcHG93jsjhcOhwobA9U/6XbQXb2nqhm+JGt8jwJCsxQ2+gGQagoXc3RrVa8/IbTSeQPgU2heZUWcq2f5heANs1B6DERpXYI8pgwzDFi7luhPyZ6dg5K47QnFdSCUMza/m5YWfXM/dvozBbtmrUPU4FC7iVX4P0GbDF7pkJft0CxWhnbfvmUgVCHKgxbPzbFOviRmUDUvND4SM6du8yV3NkHdDqEArijnGX4p35nhOORhFHj7qRpd6L/U0T+7Z1cmGEoHx3Itj5YMEw7hHH9+4zOcnueQN5Vs5VdjpW7lilDxGRvXpCmTj62OGMy7Y+dKmDZQjnkouBliJEc/LZP3MAsIye4GDmwUbz2OfiSDVUQSBzW3FEjsxt5T/4z3La9xUK0p+lVuv4tF8ErKFld4MAXXyRK3UylX9IU6EnKL9gcGhHtEzG6X6ARgKk/3I4SMBU/xSB5ZwKsVWBc5X8eu2xgtwoVHQwClggtFeXoCC0+gS96UJ0Eb3CQ50CXUw58Vrn4NQOVXFQIgR5RjFtlWFRPfxIZDjz6O3nxJ1Aj/0aHuEgJu2+keYEDqqGDzhbSrYDlTh7vatb9s9hjrTHRBlQOTy9ywdmpdeQVVz+UtBxuydr8646q81XTLefxhBQdMQxKkPp8L6QIol/7CRzAn9FV27Ar4ckgIikpX8K0w5RBgvgJ3wRFvH4lBr+6UIyDcTcSC+JTpqVVPs3Dy4b+pcyrszVFOwgUmmjYni/HTEgV5pbop5Sdnpac2bUunz57J2jtfglcTslS8bXdK+zsbAOhY/wvGRaus8Ozqxxw6kn9RgfpZsHI+iLGb8PBXnMJpBQF/kwruIWNA9ndxhwHl09nZ1MAAADuAgAAAAAAoDFc+AUAAAAP8OKQMoKFesLhjI+EjZN8gICBgXx3eXN6t3t8eHl3enh2eH9/eXp/eHd8fXp+f3d1e3FtbnBx+Cw8gbFtyGKirJPn/SiUjh40N15wBuZ18knlCdnD4teV1wy7mq93Lw1lPaGzvh5iMlSI0xlaJw12qL4z2tqSjggXURQY4fNp8xvyqakKfZsxNeez+76Ats5Vz6UPsrvIXDa3yEAgyVe1xm1fxckC4D0X4dbubf9UEY3tACQc93tCCfgx1XdLUe5RhT99qYyt+2OeyGjVqSzQICI6Ybbzgp5MGcWENlnnJBPIU+zHaFp2Imo/B1trpgGsm40vxrgmY843K8GNRRX/eDrYWLU68cOfpxhBHEeih6zlAPt9NP3Snir+55vJ9Xynu24cVCDMk2QQQmSW9epGx1MeMx28cXdi2cmJj3b4J2q05FhPaE7uU8N9byMNUeSVdiuvXD5dUcFkfqN4nupoR3dKzjo/QuoxvMZPBtYnytudgd3PScMDKqMhJTJyPqmE4Xg6ak5Ze6CKzOiZrbMB/X8DqkR6z4/8f3EyEETulEWBM7+4CpolzlcQrriR/K9FshYpj2xrrPi64Eo9Gb+3fjlEldvI7KF2e74i/DCDX8iNY79WjPd/K+cgQgXYBLMe/aqud3DtdS5pjkKZjG70pmoMRQGRd55MFjwoEbqXKAn27pxCI+sC3/CxpZ1xd0KDDFlqKcOb66NBI4bYFt2iE1FSrSk5gmfd6ADoTBVQvHKZfUW6FVCOr5LO5xDvttHuuOHVlSl8dfZ9JXtgpGL3j6P6+a/jzF7GDLjQ00v0+N8lxndf79R/m+5ZwEG7Zh1g7RbEoHCB4Fk9+JHW74GtdvXcULLarD9IIpZQdBk/ceItsoigqkNEVUrQsLHw+9Mjju7bAnYD/t0CvdkQUrK6s5IEQe02TkkRLt/Y2UzOKw4/b9sUP1TnSAsr0Y4/J6L8A4w0VFRug+78eKrs1AUsmyf6nDTfSe3aKma8qxItDW8TR2j6ev0nAjytxetypT/H8iTf9CHapBNL1NOlHtSrc9UiINLkcUrnvN9ddkyZujeyeBSXVWD5yWAp56Jo6JbDySZdQ4OiOAjW3BBPVE7AAMvw0PyvGumTQkkuhnaf7wuEN9Mmu1ShHAu6+JAriHyYuqCYB0okV3Cwzs6XKA2qS3umQoAb2PNv4oVjDKw6wawj5Ontgsr6vG5BKB8golE87e0+6S/z0HNn7mjhoWTlQgEh6fO1tMnrMrgT4yAL1dplZBWTYmx1eHm+2iIvjLCzkeifMjre2uIVrLznBp4w9qExKcnRxAkhf2FV213cuALMK3/UFTn4ThQ7QGppUe3U1LKgQKsLq9Uc5566mBUhfnVPjkNxvSkc50I4Q7igGCPQbr9sINfoHWqaUKnmuX9kM9Jvx2Y0G2d3ou+T1X1g53uqHcd3u/1cbP77Wd2nVFRyfuBa26Is09dXwxpIudDaDSyPg7qRYfExiLKlcrSRWU6G9eJ5Xo9rWIflaZtIx2eFrpeeuPgJxxtpBzWAGa+oJOnCBJH4wuT3+TSQZZMQ4zoj/KqSmPwgqfJFPDUUsyGQrC53rK883NQzkWFBqaJo0poFUJjdDZ//Mjvgx51+lsAJD8xNPdIm6qWm0Jfx1oldNQVMfBojLJ0W9AOr6XWIkvit4Gx2CiUpDf9C7n11d8fwJDa8ga5xB/hKbgoeQIqBwF4cRTzoXubJM5ZYmyJDbpZFchlVEoGph3Pv1Z1wuBAtjQdgJcllu6VJCQrfzOk5iFxBFnktJ00GalTEuEgwP1DJ1qlAWGtN+pExgiyUjhMg09tjHkV9TBAq4T4j/kyqnCspI4mdx0EowLlVspHMgfWNGooLfb+5KrI79Y9pGSuXFNdc4fgukgzpXmSNer5JuvlupaYV+/VVMiyBUNAs5vGS9T9RJDOwbmZwCCegLwiT18Y8njNEueIqWpQsTiXTo0XJbhvg5VBHFE5DWbPQldlUFagTNQ16ZR/iVP/bfaWKxwgojSKlkwz3CuYZOMLI0+EC8w2m0Cv8ogpGhEo40kbe5vgEyFhltvql3Y9J0QLb/Fvex2tdr/gr27cTc+24NMLAOrgWYNfV5AgRhmhojL7QqibBY2I0BkPk4Kx1mviq7zelIHaag1p2Crk7iZoMkBoIh6KuAieXK0oUSPVJE79Mx4wcUTntrHliQWEFUurqelvskngjl/Jn3uIrX0y+3ZCPhHjspbgPgx55NBmYQIbbdiT4K+cvme14UwMppQIxYw9fwVS1pfz7nlX94V1bWPD7iKyNug6XLbxtNBDn7M85DsdAeqA5F1Buk0CyNT+7W4y78iMPb5qd3pFPoAlJpjdw4/qGbYwaSF4Os1My5IdVIvA1lRh9lb5dE0vPC6uScxTf2BjKAYyDdJaYhD/EMB0LGPi8ROhd0jAeIpbXLFDrQyuzJob2n1BbTwWu4BctXMKzGCn2sGjcsBmdRzzE0+fvWwMJ0HeSNwmP/7CQ/TXSoR6W/6LJ7CyGNLsdbBV7e0gS1Vu98W2bdva5V2SrbrHQ7LtR0f67Hj+YC2hWJTiJhSqfe8kWbx0yfmNMMS6+M3T9+Ep1gaUS6cC09Ub9ZZFPqPsbfh/fdfEiwVn2h10uYPtztDCO3YJxV73iRVbbOxnGM1PqM1DWUaHPo5fGpAWFloYT1N/FGzqi0fYwNcQDyZAACEnnQu2rUb0pWNm6iWzf9jNz3lsITXwC5lg4VyVqBJcn/RMZzeYJHHs700jTMOOQ+JHXQFNPGEa/s0SHiL3mg6PlJyjQMHCalSx3zpq2woy38L0j9uGXV/3JOzsEpYfilhAStZys5vI8csJSFVLjv7OOe9EQbyWg8I/RSQ6n8JFSZCoN2bh4E0VazJpkzUIqBG+TXvLoDq+oCaHlUMbBsh6VXrVf2M8FOD3h9+CpgyYm+DUySFHYOY7NAErBhK96Us8oIyHc2TgsZTWEwBrttXBpoI0xWKA4SPuCpixecwJK/xXXHIt/pSqY3U3yfvIVfR680Db9Kn7rBKYgscBj9Coh0a2REkFklnUoOyjVShvpTkzdCJy7nyto9zKZ6tv5+0nTz4UStAH6JBCKxfhJhuZZyQkpS2E6LROBSkvhaFcWGR2Du7MnCuUSFMKs9LnbzYepkkVNk1+rKHt9NRZS2v5NpSdzTt/Vg9/Irt341h+Ux4YRhiA4i/yG0MDnMkrNjXC2eQYkBQHuIbUqnxvuJTl+l/LECB4jmo9PvronBcHj4xsY+JAuTsy4rK3RV40s6PohsVXenD5pj+OdUzw/L9L1TCnaRz0lzKSHSO3tkkBuKTqlgODZkQ+Ch9A0EiRl5j5XgjBBD3e4esPnKeGS1lbwKIyMSgaIRU3RdiVDgQghe27/+mTp5ik6d0sCAXf0IIs0Heqns24z8yJ6Kfgmc+WR+q/llxiQxtu4Wve8Z7eC5fAgyQ/v2+hhZlu5VJGuiAq7JDLv+gdTNF1G/LvJsodtUjUq10gJdtI7rFJ5/hP2OF0MN2A+jFi1NeJ9gJwagZXQr9mOKTo04GW07EwP+wwc7gmD2G6iZKN07ux3ejz4vE2CblKxbSdMgCfISgLMKXCIGhxNsly89ZZArPoTdOfi1wrWwrF5iJAxNC1SAGhxHwlKR6I478KBT5HVxhpS4DpMkvyWi7gUWd85k1lAZvK22H0h1zjkYo1CSBxF/HjwY1+ocbLHI0+U/8tx0cqRqQnSDmxjvuhHPfiRqwApTcluUWp/atTOqxjivxRgaindOOqANEaUBtIMJjlrWvFtcnkmJ02tTS+7Mx/boB/ydzEa7q2W1gcox4rg7lj/LWwey4h7Y/UyC01ERMqcAUR3f7T4JqUjDPrj3eIAk7Op0XnwTCU7bjbaL8RF/YvBpRtYOHzytqO0kw1SAh3RiTAo8imq3waCAZbk4K2OFTtev2jmtbEyCGtNIuuPPbX/x4dp+AVpwZaS3xqBKc5evyFIOfiRzqMN+cCwV8JZaeIw5c00LFvcKDuJJzEUGB61tBwBruVAJT0nsBbQQsD9WyMR/xAuIwXOz64DBJyKU2V+svC+BJOQO1Wlk6LnmKNvuvvBjCt8vb4sRJtC4sdO9KapqamjkgjS2EaOvFKAboHA9fMg5/o3+8o0NSo0OfiQKq7PqABnuDeZbdV3PSNLdLOKkINxuMEmQJOVoovr1lHQDplFwVEqyGwrPO2QtLgdJbJ/1i0q+kD/8U0JHh2eqS7OiJrexrmKep2yGdKSC9H4ZfrePwabjhXYy9twBfFLjw6a2psO97tKJfV2L6Ksv8jfRMeuzfhqV7n4Ch9Ojv49mfcN9T8LAhpOnjI88e3/FQGboOsB6cVvcocrpGU79D4I3C87beKS1XQ3O9FI2Vlcxe6VaxHwxyOrd/KP3MSVjeDbcEpWlpFx2I2TB1Wu2e2D9BzqF8xzy/MOACVY1xAMvp3T6M/eia1kPxV9d2t63V74vGXjZ79JOiywvFb8Xg0dxRSk7JfV8QVtoEJmlfpRLC13+jKSRU+NEC7ulHNAiaUPx2DPqHVjbw3Z+5jOOIcPQWMB3qfGU85+5Z7HiYuRTwyZk9L+3EU1rUzKBgdSBWGpKup7erveJzBBR57R+wVnKMEqL2Wbhez9+JGW29N/WJNItVeRMI6qTTxaNh92yMf/rN0yo+GwJV0z+KHgURiHXEnDQSjYSaAuheU9kz0eBTnvBSgHQdfQOBnOJ7MkWoBYAYZML0Fqp6afOJ6SjlIEL5+khG71/WLu8KUeh/VOXQ2IplGnSPVoVCfH8nskZzn4kdXzWeUEsBHZNUbw+CuetRkHI2wlkgV47gXLGhQjr3r4yoaiXtSjguzMmqAdg7VJY8xYDx2HzM+xf5gFj74O08Vb17ycgJv1hBhZIkcsGXqhJHfw/doofOFXreizJIBhr7qhgTa1qIAIBVlJB4yuuidr7q4esRv0ufg0800IOUFUWADujSZZMtGXa+a/22f/ZnoScoGND4rYl97ZTJnRtgONeozpVJUwjcDWouiA52CwQJc5JTfRLJxsChgYGVmEJ6VwXFqxL6snOJ8npPJgdQwsrmWStLC8QE2pSeglVLVMkPflKaUICEsk7SnOXLAdS/i8ZapVbRpq//gOzqyR8+r+OdoEklbdD/pzRIRJ1skd6/DVHMIfAYjV4ZsWFgNoTu8ojnijAQ1fL0oBfYJZ5FT4IjP8Ikem9xrRiuRoQQYBNqYndarYHjFjLe3hiwUKHt9jVu8sda56ud2r4Ph39APc8qEJ4vz4vEVbr64Y87tsMXbKonSyqzJyxbSny+RK2ET03h/oL0sodb6uQKh8jkyZFq/JzeHvk63wiSKEAg2ucV2HWsM2ilrcYKO9dQijLnB/+XyIaz4oumXWc4Jr1N7NnmH1lkVCpA2a8A941Qp3bzdOVQFzfeJfBcH9Qvz4vIBhybsVeUpdMIG2V1O+mkGYj14y8/lNYc8YIzXyGc5G7lgRPOUmSiQgPNHiU62PnjdR6gjEdh68AHkzwHVPdPEfVZP6RPm/NQYwgwXfhltmov4QKsEpaATZFK30D2NAQ55wmGlszkIumK2/Hht+ytQi7Isd7tBXdhmj/R79+LznWp8Ra5i474PGzcDWKxuKeXGe4CifsjC4eYG5KJszXTtGTmdvfJ+wef7qEXDrX0B53PW/Ps7kzCZ8FTKMAlnQeRTIa6maJze6iiMJ2yFGI2+cT3SfO7j3zsv6R9c0XHFQc3n8Bo5AwPKrPnE/gNoxZyEX8hG8FgaCoWaK/Pi8cA1+0la58XrpDgrAoYaCtZN6wKovf4c6L23w/h0jLXdyyfprE0FjfIZRh8IRSo5rF0AH5gZs7FDuK1FkSawTJ9H2CsPkbbC5cSVSL85Nq8u+Y9gkq3EwQW0psl68xsUUw908SgEzO4WiRrK59838KMrd2ZpZUP34vH2FF+l+qKZdkx32BPIP0A2adDS8O+oQlwdQxU2XjUdV2fNbsgg1YbKuXewvPdo/H9VgJ5k3P08N1uVHTHHjl4QO/v73lxGx+D7WDmqfdZD8IZMjPBEePEcXGq6JQ1JHLL+/qvoXCCar5cj3RC+grcqEoaYuERcg/fi9l/HsgcgA11ltCvZGNF8KErE0kIGQsNYtTyZq7smA/1u2r12hxBMVJYhc/x4pRqxWzuTvrqwB1tCnIpoBCY7nF4XJqiMuhjaof0ZQOwzYKh0tTCJe+ANHy0B8E00+sCsrOtFEEbC4pVjIGAiNZu8GaMXHxy4EvZDhtcUuAHr4uyqiCXcsazFfIb1pfhXrkNYISzpYDUeYfEtSCliEpHMG4jz6ctYGL7/k2MUpjt8swdP+AMZ1qTP4CogAnr/Jo1C2Oh8IWH0xjUMaNAbG+fYX48FcyIhCao+j9jPY9pnY7WhcooRPn6oM+wG3dwnP/spP9ViFyz34uxPBAH7R6NovkjMWZkE0d8UQDCVhKWkBJRPVg9TQZZhBrzHEsKHtk2CDfraK/RiqN29IrvT6wJsodYBCfZhspQ7DvcD44p1YQG4h1K2rRbqLtgJUCtyB3MlAz/26dK7L+ebJAXS5BWSQvHRwAoaBDnhAhFxbPfi8WAWnB1NkifgEce2ffKQrKhygswxXAG1QTiY4vDRXToUsO3Wbd9v9zVajy9fMxExdsd5KLkmW+euW1bnN66vC5jWSVjX1t5HVjKBkJ/7E0J3b8eh8SZ2Op3QTp+cKX4V5eqntsIPcLVdN0YRN+7q21XIb8mTFHFULtLz4vIeZNw87H1rdQlTmGUybAXslSpMWRXdwX1vet+5l2p2Po+SFTAVsX+Xf0tFecUSSL4JtjvIFWjz0XpZuyq5Z595WtDbf07nxO5T3/30KHTAa+3a4rlVvvq3pqP8HVDENYIFPbeFDodqAR9nj+/lKAeKQej23tL+OGp2uuvi8O1ZYQ2tFA6yY/nwLzEZW1It3WNAVTNEcnxYdD7FLxnPyZPUGEwb9FN8TREFKxDjb+svNlVSxjRTP1GVw/tzAVAqEru0WQpmjNIeGos1aZ3fLwoinrNSvvhiqOnK3GamgPdkzOVtUYkYP7eyCz2BwyF989QZv1uD7+LzfCIT75/OP4ryzhn3RbhDBSgeW7skU/zCH+75zhxfwsVNxB6kXagcUB/S1IvC4J0XT/hybjK6oWgm2+qDqKrl5kxrmll/DDMBjBDtlVcd0aJU4uny5sfcJ+r1lmAZqtZIjrdcZFOmwF3/GkwuN7WSIfrMYE6hs8EXWzJy6+LyAf1qMPedJzGU6V8OtNYTxC/w9IgigXYHeKOzbjkHneOl/fo8T8LnJcvStsJIUInEKb+qFw5wvGxYELGaLlMl5CqBLYaebJVSNIMNVOtiiDmYOXNlXNI9xrToe1xlvrYuRkpzosTSSLxDy+nX8hUCqjgtc056838tKMBWwuvi8UUMi5EIWd5eJPznsRI2UEyj0QXD6ITY7ay7ZlTcnPwPcaGrMy9mlrv/l4iNVNG7Ye4M9KpVvG3O63/N/XizdbJCOSyUAuJ7b3Ndmo82uBxx/ns5xDngRQQL1sDqRTwKAMvADrol7Emc1DxxOD0B1sJTbk4a7+LznUoGGdQAziC+Nc2a5+TbpqLlIVLFuYsZcz+vyPzdpODsDFyk0YSIwvIZHo3J/3IGFQ3uZ+GuOvITzi3pT01cGP/gR8TOSgrRC26YSKh/s2ceWyDQ5j0Fm5ZhTVK/p2XSHwKZQszrapWrPddw2dXEOSQK7+LsqvWUVGPpgEZsOIl7+GqjfvXXRirnwLyscBUtZlTD8uURm0QP+k69QHiUdEbGjq7solQOxEqaKqn8nk8va/y9emwWjomYyNDrlkjZQaoIsVNRtS3hmt3jLd86l/oDTITP692NPg+3NGoekY/u/BxsVFH6nVq6eUdy6+Lx9WrE7vpOrHAvbOiyBvDjMxq0q9i1mevAGZaYtI1HZMJzdWRgzJGkg9Rd61gY3xxbTXIW10CRIJ0ojwkmlQwX9k2V6vEru1jlWrKuNmpuBx9y85bm81962lNFXk0c9RHte/zPHKTocY7W+ZjfyGLr4vD3VnJ5oQHdEsQc/JbL4fNyr18Hq8Vq5oPW1LQc1yhzBUzALVQeb/7Iu0DaGEIFG23SK+3HXVJabXAxjERhUNFp+yD0D1TxFmMF6CRMAg4BXcABErezhx9L4o0jZoqRATQRC/YuT6ekYpli7+LxIA1eT8vlYTlRoKpEeWE0QsYNh587qghujD1rBRXhGF01eT3u3TpwuWLse/+EXeLCzqPOu3cagiJ6DvUxybyICZUsqjcdclm1EjW6+mbP6qfojo/HaqrwUzAaKOCfq6TEBbHc2vCzFN9yQyLv4N2sxJTazZUhC4BY48Mdgf0714YqbRGLjwWkW2kvXddoWKScS05NA2KBfL3Zu0FtCfuXkBZGgQ+eEYkiHGkGP2D92CEw6vn14fz4Lfcgh1ROanZOooZoLEEM2ItHP10Bzm3AC2dzYH3B5E4AhbxFP+AybOecGVEU3ysGLXO/oQUN/Qeo0gtO003P8LI6lI5n1SUni0ORMES9CNOz2CAZtmzyFhMkfclb6qvwAs4VE7ie+JKq3rYsXOK7ABKQt7twyRbllu9BiaKpTQuvyGEiFi2jYSSQbA7Vg4MaPxhTzg1VPZ2dTAACAqQMAAAAAAKAxXPgGAAAAlAvkSTJ1dnl7fn96dnqBgYOHiX+Af4OFgLuFindvdXB+f3uBenmAhIiSh4F8dHFvbXBtcG1yd/hJXeVQWVH+8ESCQmSOzA/GuH3r4K2z5qcdg5tu5bPlMKByelCJ4GF7MXKdYEacP0R7PyGSJ9OnFDJ4aYbVnww+kLcwFpdmg5fYQrC9CfZQSK5Cv8jGTZmdmXl+zf6CbX76s0P8UC0Aj5YqFPXUM7+ZeVft4Pi83ZhdEkCctC/dGnHVaUH/AOOp8JUbN/gQ79BgdOSz2qik22fGxyrj13K932dDENvdCoy2kWOJBI9Q5mwXsAgP+Ro0/j7iMu5A2C/4pQ58+KIw7CWBeZ2b57JL5ZoiOb1/m1aWOZBvghe3Fj66SdgEkI3SFmb4vG71NS5ySJULgMseHkXzeP2L6dmTkSJ17gEn+rnbWi5axFGOiMK/IHoLDrfHQggufcQ4jyzEp6P4dE3pkLzHY5cWn4vZgW1mFkSPfPG85yX8q4E7U/IbmyucUDR4g1MUUiTSaI06SwCuzD6iiUicrzfIBtfPpvxm+L3KE9SGlpH582Qw7jE3S6NZ/EEQ8bpbOiCnFMHrDZbFmpDeEwnrXheR91UPKM/j/f5z/uiuDorRGBGPaBJwKqKBl4p6ksJwnKmDS395r0U0nM2UtJuAgEeDa9tg3Svc6Ghu6knOW1ckrFlzOe0YoG8GK7EZHZg0kVJm+Lw7IKvNgyRY1mVQZ++9+d31RCTUn5YDEezCYdTjDg4iSbO0jPBWo+g8mvZobKu4SprUSV7tBnOUssKQET9O5Mjqj1ZcvAA4WXLWSBp8erEgQJhuwfc0xtgVe+BlERdfENZABnFI998aTQ7z1a/3po1Q+JX8ZEeudYq3j9To+Lw8Zs5buKhPPjMFuPV3XX0u3S7KvEXkXuJp1VtvTXTvQz3kJowi/p0lb8zfCP2hBCWXIDXYKlnX9vuzg7HPekbKGdESEuZF5N4RW1E9uQEJ1g2vBY6TY7bnqvW6VlvIdIG+7onAd8cWPYpiUV1OXvmiUn+5SZMYfPBJBVp8qPi8brIMR8qMwhx7e5Py4X+AZuuoKDrm5qYsALw+6vx/3P05tMz1V2wXvGqsttl0wQ6c5h3xGkcQqXBx28OXr2QszcVksfku+tx6iJPfGcQhxXPpma6pdzANfjfOGtPsKLUjV/5Dv0wYVkGjfWNvgvmoliPULmWei26o+Lx5SLr7LdrsupMTQ4mUVEskUYoOBUKoOXIrnOjRMlqpo9z1fKz1vh/zCM2kHw2fqztdaCT3MORt1/eCR0EhBY0dKt1ArVevf9gLyuznS1kF4FDWsXdPn5H6gUcu/aYYD/xOaJpv6/tdcU7xigFHp93H94VZKPi8QOH3hTMEh/6kZzKtswDM2FW9XiGh0Uv1Ccmer4ey3G4Q+7O1PavlQ1cP/Rdp1RHEGTRRGZtzCxGSE0EiSAQN0xrKkoj8T2kLblkGQ8bxNQ4CZ3fk9SLujKVRKpLnSaO5NEEW8bHZ0gXQlz+ClgHDWONeCLngHxco+LslVTD5OClzJbhfTNtLjVr2GKhxHAng/K3HxqDeF75FNHrCXyp6xAi/HrkzGSB5KFhvNUgwfXPRy6JU9unTZ+T/o07ML5Alf7x8KJwrSBVOofedAvMOZZskgbloO+ahy7q0u9e4cCKhIGe3ukAGNKzJOrr1DUIK4EDvYp+rF3so+Lw/9bv4o1UoQmb7y+Ai4JyQMPTtPTA4Pn4tM45ixO2kFLKKM6TsJemiQW0+HHdvftScT3TRSFsV4m6ekCPdvEQCMTSV8bLG30cETibRUvh7Q/aU/hC/GNOLl9/gACkP7bZCgVhrZgUj69LeC7WSi6kpfpUFTzwZyxH5GkivL0co+LxBOg6XPjFJ7DvbIXha94CsFeOTK5m56cmN8/puPyd4jDn0l/TAXOlQSFvP8f3mhKSZk7we4Kp+t3AC1UGQ0JfS/DH6UZoZr7XGVbigme+sbCv+XKJARtwMc660ol+eRukm1d8j+/Jtw1ULriZu0gV4Y98BM7I1FhRIX9JEs4zD0Sj4vbasOz8PI9H47TxG3rfIJqH9aZSSFrzA2kMskL+xUKZACTSpo8pn1Sb8x/hpbJS0oJt38/CW+rSmvOgx+HUfyZ10wXDd/lSblFYff3YXlVtufALMVOSKyQYykBygmKnTxUYUBHtAtB64rs/+jWNY/vzd1ljUeAI9Y1+zMIGSLqzco7J/Qyj4vN2hvync7SYMXVu30u64KibYMpPSl8wYL3AhuUA5o/ZPe1Vc/WmSJYtTbwz1hIXp3IK/op9n5ouxa6u62IRWv/nZ21uEOo0BhzfmHdvazxoui5RYWNbUM7dDzvn7RGND/zJIjj4CEkY/q70yw1elvDQKGkGst5k0zKFc1q9Dn+nK3OickE2iqPi8gD6mZqRPtm/8iV3tsmvI+fJX9i/ggF77DzshBOL719qNdBw+slaYOcFHneFn9f+744thBhKd1ra+ucKgi/IjNM4YOYNkZwqWqL+oDdtMbn6j0jP3n9dXdOAv2dqTlg22P/qoS3qTtB7FiiI/HjYxGjhgOx8ytyN3Pm7Anqj4vD9ECmNP9G6pip8k3LzksPnt3mMZRObomNtmvCbtn3KFUqCtonYnWAv6L2QeLxAtvWZJ8XhnJPiMvYUm3X1e4IoMhKEoljTMvaEukOs9ad7Ycx0d9x791NcXi2jyAr2BDiTMmGFWnG/iizKycz1VfFdey+le3/OgXdYrFb0i6Pi8QFiCcx28XW433MMPwTQtRKNe85SnvO5ykvTUqw3nsfBy7oZ/03UcPeQpOqE+0vca7QUZv/KyGB8k4nQi3JL3tkrV2HYgdMRARzSeqYn5Tbk7dTQRMkkd2UdI2UIlQmY1cO3AlpdMv8FR9rEDEol9YfEWDRN7ZDbnn1V8Uuj4vHhMQSDO80Ogrqvyy015fbpmM5sbu/KimpiRw2KuENbi+D5JuaJj8e01RzMibqTL4jOpCwniBxtmW1habC/5yeEa17NkcIWRSwKrUrIeMMh35dQIyCUDFbdgax+orq2MRfgpKcGHWwEdZCr2gCexDrkD24ZNAntm+QasWqeVagkTKfi9txPQXoUPg8CNL3VnSiMAWzyj5g7f1a5aaNRPNmmohTERACOsq4GOYoDQBkSFSCGl4xuxcKXyxOEmB7WccrmmEXnYDp27YTtKkyitUZDCoxtNatTxokUAo1Wpk1OxCdoWTibIn36i+7NRx1M3ThzunuWPagoB/IwyRpQkkr/8JKBvVSn4vN4W+qdvaf8lCgB9lRaG8GEhA3MTMmp6pM63ZU7jEafEfHt2yMx4l2SUUgWNsxSHgg+1nbQOy9mOyW7zLqN5HJU2Rpnt6Cd0wbvzE3JGIOA8xLFQLhSpbytPqo6NReYKw8Y2jUR0u+LIMmw//1hU/HYT2IKVo8+Re/styowLKPgm4g5qtfzh71/0Y53JTFW3LGEb54F9rkBBlMrlTAhUWjQLVtDv9E1X7nwD/2PwxbLEX4/aNlU81YDrkzjeteD8jFDHMDJBt06jZQYksaMYFfZTBmE2fQpnVjkV0vlEFsGR3RkHuNouk99fw59ESVJptZ9+toQvp8+PIqFWnvIwestYndxP3INQAoewmP+V0s5JSIDNh6L4Wjh0unP1+PiqxoCXW1ZwxgPpRNaxsRAEd/3T28DJB2nEMzL4K9/7pCnBahoTr1xkiO32fvtryOz+F4kgJ1V2jxYoHUrTf49IwdKOiYyaFjEIKk/cC/kRp0tOl1c0w/3Z5DPCHVG9ZMPFi5K+UDnE9o2G4RUQ6yF1Y2Koc+k7molJozsAmZsEPQuahP/e7IOVE2RBfFmyXh6LJ64qNHS/vU+AhSfaONpM+NMRck75DhWq6EVkkuGzh4tnU8XqkyymxCkJrFmkqpo6d1oMumpdPHifQnpiV6DTMOYSG3KuiZ+jTmdDfH7/E8UVPM0OXLhJQRJ/4yrIF6GD/t4Hm+HQz6kSTzjuMzjh7Mo6amgWCqytp/fkHmj/yIxX5H3lbP3MMwG/ljKl9FETSNVG60AguqTO+NGhXI1k3yP4t4N7VKdeFi8k4hm0B0g1S78E31sh9cg22gPtUKa6ww+PFCtq5TQ8//Cy9H5rl16W1BiH694Hp7q3wv7WpcwBK2f31FN8dCifRmDxtQwqndRTW/3GWOMlvHaNv33pFuKcnaS7VgWD9G3gdvf0iND4MV+ehJs6S0DqJjF0SNTbeyWtFYXpteMly5V/FqobCtOksIuxZLZoVTpVbEvhXaIpS39zDLuLRsaG+VXwcZ9rtlBFP18lv/zpxiSQJHzUXUOBfIQCD5KOdurayyGjknhDSrvDjaOtM3jmMiqpaO/4CcGfbwmsIjbXVbk/oDQHjZjwUcFlAUfJJZSX33IcPArtSiVPRTPoysV0QNKyr4nC5Ulkf1wGIxv6DU4XqJ6394dGbiV7ht9Y23SG364fdmrrY96fuBcsmOUs1vF+aTgpwDFAh+wF17fhBiEzkUntxvmkwaT4Ko6i8XwV3hEZbqeVJXX1kwZCja4tlmrl6GN4eElVYEwZ/3GavwuxEXLdPbZCyMu93XZyQdrbaj9NIYSlXKNbbf7WE4ICpnNOyNaGsvYAzsq9B8WzdK8TevSi14cx8bhg/LA97bC3pmhP911Txg20+Ce6LXuepshxzhWGD7YWN+fmNYn796mROJiB7Hd9tZdtWkPRLIBUHZ9PcCSUKu3vCOvWLrd8J4rlt9+2YghIx3m4SqTV1sy4+6cic/16J3gTp/+4DyOxDszQQUYM8xsSrfVylaJXHalJV/t6qRiyo4VRM7bpmAm+tpeL02/X+AUmclYxlkFRE3/G8K2z4BfEmMIzgDrM/LI4Z/zYNoh7UivxUlY/7SEFNHptzTL6trWfgZFGQuCrmkdkfskfZ9gugube0p5/9avDxD/VAkeWqU3XCGLussXVSpkA9/UBzrGvlgcxJm8rpgyeMxPU+WM8GRvE2xU9uS/f2suQvfg1AfoAPfOm8esVtd3PH8YJvxHBivhBCjS6lgH7rJvJfaWFZNjB1zZCbflWFQvLPo61lyY5h9mLFem6AJ1pj2ceUgNCefHXJL+eEWZE8kVs8/7NfAxs4TmsoMlb8VyJx8z+p21qNdksin8kpAKj+gy/1aZMvUH+tYL5B/gl40ZBrQuvrfZ8p/xetQpM6OPRZDso8aJn36kLuQTsw/VZV1kxgBhslVBkFuxdXEr/ViEB4Ra3mzpv0o+jpwU6q9nkHVxLtNG5dF67kmJaz/gYpAjSJA36iCmq8SmgDNkpIt4KzdQ3jaSQSGIs6R1Xxem+ztr8U7wqefxqpKAqi/gr3bS58zGmsKybSK+aX6OgFY+LHEGLm1VzlYw5ZNEi8fNSSoDjQTWyJzChEjlZ+XCNdqimiTIu2nT8jdOqRUL1mG5pjnqPHC/U1Q/LPRZe+JxzMBHgHYLUF/Usk7sbB0+5n3eOAcDFTKVyVRNZn6adXBeh8Jrg+cQO+CmleyJm883EoDAGTv/7Yeh/OsGiHw3k9I0YrPLuwt2qGHPEqrJp0ZPb8DXsrYfBeiFXCM8Bo/Mwemiu/Xgtk1DWQqeZevjtB38+LQsa6zpFMgDdF1hag5Sqko7mtKhlquy21iSeLaU/mxgNOyniDInzYDEnM2YWYPi7Fegww3qoYpMPlK4pbMqW6IzROCYcXRNQYDytvvZtp8Z3MGVSiAwGB/CCF8/W4QG3gysVJpLsCtnTOzpIv//Q7NE+dFNz6B03huo/OCh42AO+We0lAv9ZRxYXWiD+JH3W0DAJxk91xJ7Dq2hVf7tVHKntGpn3fyyAM1MZxVru+LxQwEDhZoe7UoJpnZnKh5X+Gy4vMd2/gJx0CQqlY4PisAgzGEcHh5TY+hxguN/9SUYDHcbZnnOjrl/bHRZabR86JYeqx3LNs8QwxUwB3vYOW7J5fsPK3Gw/4jaW1uqY2vSHXIOi9Yk/yyDbUMPKMwEUKZdhDVKDuzMQYNuIgWstPDbu+Lw7MCrQC8tQP4cS3vnoEo8Au1P/72G6bcQczBBP+ruzUXTdYObICtHCuI3zUZs1lTVx2Gi0Djrj7o2nipc3TAsU/tEAn/cQrj9erGzIotfFcqKjeJnNQdnXSYoLJE+ziqd+xf+KNqf3FB5d1bZNi7M+tbeopqIk2CdahrMJbu+DD1a3fIWa7vi7E4jLuDV9TUy5sHw4FKRtOTrV7r+0kIubHSk/X0Dt7Na7qII9k3P09xzKr0DyEnvayU9sXpTVny5caMndRp9jRMdSJo4hRDH0YLAejWK8l0tfsmhSpbpjocNkDpKXWR1sOEccyGdFSdI4/hVulp/SFL2jZp2bfngwFVRmWfU/o7P+tL3JlDx1TM4NcRJnEy7u+Lw7DW/Fs3TM+hXGMsty2EzXkT3t+flgAucICv+CgQAlliAoVfMPi/35bLQTQoqqB78BEGfRPGtbWlLV2+AfR5INW8d/v9VTSJP08rFV/sQmtRiItrNUPjAkNSymRqv2uTsDt6dwaDdb8MjuqpoQMK2SIKOfBqJo9LN9aqtUQJ0oI2u5LA5u+CbaZ4G1fiQNCCccBDyoDoRWqku1mRJ4o4KbM9KDhCI1tnTfIz79pzbRrxhKQiLcKWfJG+Qspab9oYgp5G1NStZCbk2diMe5NqVKtPtKDVNzW5LOghybFRhI07O44Ms9Hc0hCGrWuvTTV9TQflBcST5DpgoTJ5cb1XhKOcwMRUuQ+Eq19qleTZGkkP6wxFMN6mCEwiEEFPUqAwjcNHL77J4NYi3Bf+0UhqVSz/sQcPUqTkO0tcQ173JUyCHsy3L2K/FRVGphFxSGaF2iw10Kaywgl50bvDH65ZrB2iTP4YJh9jjlv7mq0npwiHkRlkiqFsGst2h4HHO8S3PnoPgND2WXhilTpy6QHMt4a++4X2vSkh41yTNTmQT6e0Z3q1DxG5JYw/EOhvglzA7ppzB68lVreoWP3hLaDOWH4Qn+xXkaNS5ebuT0SkjwOiOolF33FqUIiIfu5f5RkTdxswV8TaLRdfMp/H3Ti5UdU8hAftdH+L24Q+P2A5Dh42B87j479UZPwQSGs0+5XdzNeLTGOxPoFjqUGZhWG4lXi4JGqJ4kkk3s8abY/veWfJEatS1qtPyZdZzMpTuO4lX5H2MNqvzBr3hFMLlE8BfaOQT9wvuu1+Sw4mEu/pSaAgQGql1Acm74LBxo7AkRudo863yVVHgM12XsWMvq0ssOvrgz+xhrFEmbtiSdmyf7/AlqHIXn0vlbX1gv/zitiqbfrrSOr7f0RR5GLRG6PI/b8m0hIU/s8ggpEZzXwFt8vXplqKuyHbhDvHGCPA6BrY5C1tkilif4JbWGKQ3S8nG3WX8leisck5gyvhXg6X95ye1AyOpD9R7KScqEH+MftcjtfzvzDCaYBexVo0WWTBIQ3ef7NykiZci8Bzn0gk6aZAATqJunbE+eHY/wdm0M7SksdaarJ5GjhxwMABugD+e7xcwa+CaZg7MmQRpR8cLkyWIgWlVM3XioEgJgwHyVHfJqVdBWCYL4QHT+VJDphyKCmggdo9Df8q3K9KmZNAlOuWXTmcCDTiaPAF3x506/Pjh0dxFK56VSNI+c8uG9lGl5WRdioPpMPF0E/NppxZkPnnHY0vgqZSwqzz3H6OyF5qZDXeZxp+cJqXWtZOnctDAbNZ4g/ISpA8M7mYfrgtnPg25L9Gi2LDVN26KliVqK/Dv+oe9ZPK5cGtTT9nZrVUme5Cr6bSjJpZ+erBpWtIvhWPmgATqcGo+OKHQ0W7ahhsD4M/rP427Yx6QyM+15hR60d7JE9X2fL3yhWGII0QBk4m1cm6GjEyb1jIyZj1hwrW2x4jKMtJmqHsa712ZIe/Akb+cyteLXWNFefN2Vc12gCADoweAnbf/4tCnACaUW4g+dLOQxfN9jmwx8A4jIwloM+CZmw3+vaUhK9rWsTE+/5ZSUrHA2i4vR4zv2xoX3fU019NQSE1ESmKqf4vAS1bEoKgO+pZQhpDKbn36uEPYr5BN/eSAk4SORNHRdsZW3NSbWEAeynZqKsP70gxOa86iTEV0dCzR2Yog7adP6QPi8PX52d5nXwSMRhAGXwMxg1GlFUkNfSQU5/dfyfk78XHUrJp4LYB0sIL3/lh4FUpX5XMm3HVIy5NJQ8pl24XTQ5mmYDD9a0Ver/nPFZtl8O+IAYvwaxRaJjRLUuxfQkGB/s+oA6N9SH5W4LiphZPg+i/hKJZAQjCQnnDi+J7kYpVfBfUIWNVvzs2MESeaRtZvMRzu09ZMH/C5v9zj4/+j3NZ6Gx2ktbji+Nz4i6lKkoVWbQRmxTpcJRLTcW7HVaUgo6gwdmYYfMGVejXNP4ok4QfkRk6VSn6bzZGrYhe13Pcp+KFueReFIT2dnUwAEWDcEAAAAAACgMVz4BwAAAJBt0R8mdnR1fHp8eXN6h4qLiYqJhYLEgr2Af36Aen19f3t5eICDgX+CgMH46GK37MQZogdqlnVvka3M+XG5Denmo4hBjdqZ9FEjxeblX8J2Zi6WT2d1s7wpPZLf2zX3FYom7/hcVAca0rnDBwsOBpmRWiV2sfCGbxwtEyZ9L8Be8+laXGDOzEl+TXvkSkTg9pkM2GMqU0ENnklnck7Ku4IT+At/M8838wS37H+Hp151MfEEsKoJbuG9EcYGJ4eoVXW/EoWgzQg16ZT47majNibaD+pdgrcnTaXyBwAjodjIMyIMMu/8W/ZHSfu64vCQm+YmS4oUwR9qOFSwH85JPYsXEaPISbXK8zzN8KoOOxUCVn7HndL4SYbSt7ONx2e48T9esNKb+zssR21N82u3hNTjmegthRb91WGSQ+cE04vrAH2+PXUERnqcBM4L5Mygw83AKw/JlcpQFJY+PebsFbQOEnNxOohS7xaZvBViLOUybaSeG1Ibb+BdnFodXO6gwaJru7AEH/G1wCr4ShD5jixM1Nhp3rPjhlt6JQ0wqjEAh2XJg9oXQp5PMMfL8SgOSsDhLnzx0q3aJcY47fVIE4TuPq4yyMB+Ofbn4homlpp1jhfmlbL+/9MgbMYLFPdEUW7YD8EELhZKit8z89mMOUMvoYyy1tPd/5UujEiKLQM4To94z+ap+JBppUgIt5aEnWSBHcAZ0Qk0ADqPH2xdii2Ho6QEhQYluxgeMTkcLH41gflrCE9ehU1hj0oxIq8gikAEE+tbQ8lFUMVin8l/AaK4l70a0c5PIFscvLfflDKTHj55V88pK+HS5Vg9Vtmrw+3GYEdBdR5X/Ld5z1BVgsn4jDwqPAIpiVQworJ4l7gv1wYtceyGRcGMwY4vKzWAllwo99t+yKuWlk7F28kf2iFYMX1N8uZ2EFcB4AoHJLkmcvCaHEFNlm4MEFp66p35T87r02HcBOL11O3Q4M0r50FAZSgDkj1m6a7Umrfqy2x3hEUUBr7zQ18I8geo+IDVGLnmeHCmBY5aCVPFKqIHNWneZ5SQJ6unHrHtFpnhxoMkiut3YfpQOsbIkA8Khk1Z5Nc7sA3OIuES8QSiZCe0tUy6SvyZ+JCsBz+lOoxgBVTf6slyZZBnns6mmUv/wjGhL+mBw+NAtBu5uGuIx8ZHwows24MJOfiGHV62o05Tc4qJX9xew+BUaJkZqTY64a0+2TcBR6VOXYWcUG2FxTX5N96enD7ntt9HFuj8SMzQxtHRkAft8EPAJDSI5NkkLJeFV33thyHhfknxOzptTFGwfEvBf2oowYalzi6lXyWr9wDADXjYN2/aRbn4gzgNSY0omL0F7gMmqJQMUMj8uioVtg3yi5f/UpQwl4BBZ20h+DqkZkNFzRh6q2rlm9jIGOoSXM22K8mjNtFdNFy6P0wU5251d5fz/AzflpZ7x/YjOtPy5dSzC9sXCCmoLVHYUpQjTNxibZZNv9CU6VizhJ6Q+A8QOfgmoPdIaQmXQnLZNEYZBS3kqgL16gdON/S6fiHXKNFemKuI62YIo2KAhMD5zh6QQf7xTIWm9FqI0c5T9pXBZwPn6oeTLv7QlO62fP5hmPzgGF5RgMpGQat75YgjozTo3OnNt5+ZMEtT+E4TzwfvZsGcKlREjSewz7CdeVmo74h7d4/oVfFytvhJqiAGYt1eLqZORQJECJ97CLoRFxePiYdguzM7VYSc5A8vUgse0sEk02L2Do9avkh9xOm3OryKxYDgYCbOBOjEeWPB9z5zGFsRF7e1WmUQqqCokPNjYxnHuCILMd9lJYCB8GVYtQJilhmkSv7MkVWeZBPZLc76ltbyigAzK104rC1CuHvZlTnxUPg1CcmFrcPPozdi3J4FmqOk8Y6QL0/5GCKNo5hVU2ol3xeVnUqfSjGbddpG9P2cpj5Eu/OPf6Br5fw4PyaOnFFD0M0d7GlcLNTzbiZahEdyHdyZv6NeYNGq3vhJs+TOzMDFHFzGsE3CGYTAGS+fKJet6AqSOclxWBs+p9J0rd+IFbWwhK/92evQFEn4JcLYx9txlNboztwgJm0T19brxZ+/uQGRl5AbaBBjg0B/GbdM0M34ytZCj3+0jPNPsGm6zs6TkbfBaSthZaIS+HXJ1uXgRAaF13P7KBHTgEn5lGFefRcVRQZyHs9h2AMlybJrdQDkUT4qFKnGQPZNKU8jM9a++RKGl9EnXe0rkIKWIgYDpKsz3PgmleX8PFkLeplTGmY7OD44MDBtqVdopUQ4PR4yoj46n4J3WRZihjCNEIclMCET4bIQUMK9BiVNhguoIDmCHLCkcBC/hOjgdnsQPi8Z8cHBvsd+RM5CtNjL+W0ddZvay2goiFAI+myGEX2+LwWbSoY3ylbkNiKjr1UapMFV7+3cfiwMZDOweDrFs/gl7lxLIuXC9FZRy/YW+KKlVjWSZ0D6BV3b3S0TNv2RFxA3vryYM3hlA0VYEB7JeWlMtUQHfQ7STBk7uCk3j7AsKfzV6IY4bb+GmrOs69N34Tuhlx96h2V+9hwoytxrR1QTf97P0S1OzlzuEoeZjqe+xa1XnbUbdlkpbIOLpJaa7wTumuP1ugFL+Cqq4NEj4rOOktKlGRgiuBL1dz746SEzIuFbPgIQxBImmegv6QJqz5lACp1dabfUq5IECUtLAHfZfBIJI2gOZsaxmE1oucbN9UKCoetCHatawL+DQ4ypc1wT4JIMm7wxFhFvlKK9onrxOpuuBQyJw7bxRz/q4j7SXmAntMWvEiXnybh0dfgmOFJ/eaFf6YTIZNPHty+44LZMtlRnVeW81HuIjHdfrrItpNj+84ttJvH8SYJgiUkverjtlag1aCs1e+D0BiwMDY6jF6SEHv3Hj0MreQUwiVdH+/3WozM38xFzPqKDzJvZY20u7cOrogtFTvq5eAAKFYNZKV/L+d/pM9fS44aEWVv4rdLeL155x5IP2Rdhqw8qYpQbtWhM0kF7sxwBWN0F2wA2FUCBoxTY4TX3b/SMb9C7sXmPhvrU5tBPyldMaRFtWkhBcgkjylPdcE2o5QUHMyevyW10aymyjvZ5r0fGvwb2gw72aijLQPj3YVeQ/AOZWH9XPWGPYdX6xfz62Nkmx0hKGjB+Gv71nP6HvY6H48UDiB7oDGzvOfHsCzmAGBUs1Psns2EJ7vYBnLPzp3WgFIxz6tdqkf8+GdWGN58TOZgOUg09+K3OMMI5DbqWEFTMx/Ft6jJ0LyYhJInVsN5U1vYRDFs/w6F9NqbIhJx38i73PevnS6zsX+b3oh9cP2brsAO3doCMHy4ZEI3F/xKwh2dzFyR5/uKoZ3AWMuPOtBK8Rd4/XOYO/RpzLyzIETdJ/W5jvK3MGM/WJPEeglzPCo7FdDDDPfgltVf4FpIGZU8ZeQe8bRlzYUfRBf3705L4A+bs1Oze2xtFjnehJ4OFiLZOAlWmCGapuP6xot9tvWWlOjjlBvoj4sWgpVRIXYkVghH1Nzrd+oSKszNq9BmB+3ZhCU8d41RMHtCECxDDtZyEr6c45zhsfaPbapu7rp4IrtgxqXPa007DmjxbQKQFmGjSQMN91qBL3I+Bv0h4+FyeBFPqwv0/Z80ODSGmEGPgfJSi77tdIrdHYFIVwUQ7E/9Ib/grdvrOWqmoOTpGBrLEI421dzT0pxwdxO2qhEYBxJApgO6LhWK9sjeNL/dxl3uVADDy3hqPuXNnYAS7F5tR9VyDhUF2zYymPKRoZeInfTODDaTC9cjvF87/eBOBBedosRd1pIkkt/8kDqDo6DT/3GHVG3z7/e73KWMN9UxykdRl+ChjPVAkFFSWNsREEzT1xLT/4BKNY4mon3ovs2skejt7W96NdkreQCgBv27EA/mgKCvkXSDBAjF5qcf7sPTgtQzi1sVxEUHWdazC0imZjZhBDuNyjxtEkzrMYM5uAYQcHD92JIvuwgSe/56qk3IU2sMBFm4dA/rq8PBFp+NRRvitzkUzMF/S+tN0rJKggeeWVQjgZ/w+tT6oBNq8RQUvMqnEtAeiPwGTVufPdL+crAx7ki0RQumM3QhU5RtbuPJXDm6kXH2BJQQGrAuDONGOlSIa3ohZ2aa65To1tmudTpz7tm2CQJMujw4F8dxSU/pWQG7soPPal5y93fra/fgot+OEoTD122P0xQWO2h//6rEd6mFn2HPgCnbB72EPq9GP13H7RKzlL0f5M/qg2tAETY9dOhkny9KUs8iy5a4p+zHSd/DVQjIaI+y38q9Lqdy5DDeTJLX69lfuHvwJlTX+KKHAGe/taqrs/yVPG3DD+vDsySBRSA1/ltkuGded+C9VuWHGHrdXkblf7J29AiOs6Cp0PjunpF+QxpWiDCOA1lcAa1WITH1nZqNUrAzyU3Y7t6cRNV+1XJt/2jNXaAkTu12EOnVvrcyqPno4eNRD467apqzQNhs0d5+jeFK02wFoFlk+L6IOUW1rnMEM5DoJbVxkXRB5JGL4rlTRJY3qIZ6JyyJn+Kdu0Qj8hkKvlMqu35sla7gyfUvUhRSf9wU+aEJQO+1h3j5a6L86nFpTZPzvKk/QCv4SiegAU6huD5WaTZ9QeXRv0A5aybDI5HviraZ0MijevsIWwbsZYqL29FPpAlWa4L2F8miueY/OAdlUcMxMvPit4LmE0p2gX0qj5bpOd5/zEp8YO1M48ZFouPmg67BCHERzz8Y4T0cZ1urwhWlNgtu9FjzviZA8Tjl5yoLmd99JrXbqLIQEarrgGOdr2VoARjvGmC+oLe1fX/B2+3k12cMyFh76MP5iUyvDOwyZiJnLhYlQpWFCbszKdcS9+CW1Aqhjop5UA9hNap6w0/sZg5XjpuTJoyQTNArkPvBEVFM78JiaY/dgrdODKDzcsh2P0eLBEHi37IX5DldOvE7MXxvR3hjCYYnOXUA3EmzYoG2HDMMoNvyF4G1N7nCcLK6fSQIKeBgzEg9/SM7krxk0hxlEL/HG+X2Fi/dEs/juUY2ZtIG59+4LpBaC/oRtG7NA1BWHH0+gc8yY2Urd9VG0HKVB3exKlQkLjfSM0xmfmNSzi+g+sBRQYzR0OslTeGCNOpFNqhLUqxRVeQEQJ6uqqszhr7uhROmB9sbevraKW9pI6UVD8MRxD+QsBagVppB1B6fKFCESKfjuCQcc+jMSgYtX3k909cf7efWElBqPdqhIxAYj/MuHOQ/lj5zsty1BEkrkOPrloZJxqaHX/6LYoQofThmKhmcC36gEdyyjPKRt+rUDpoImeu6L4MG13PtggdqTzvNPLIj3FS98mdhlTujSj/OTmkrflCxMNOcS0ij4JiRha6QeWeleLdjY4Ne1W/t5epvLB/KaJ/PR3NyPKeFiA05DMKR+FRfmTvvRCfzvEFtj0ih3o/zhTfDAnPBkBjrsuL1ty60Tu82sP7IIwcQbc5Ri4kEbfu5ZxVkluOyYL8mrVe/pmZJQFWOoF04wTuvlj9K5A1D4CdxQhdo5JzaXdGYGRTm9HHUOFZDagNNxzVl8w8afqAgoZQKHX5qaFw4pizJpJlYmRi/lgBMO88sUzkne0zwXmfnl4DWQcZOXgzuh2OT0fbve3sQOqpPf22BNzX+ZkH+qs3xJNdN9pwTqg1Wt3V/URov4TyVGSzLavNDFyarXDvivFO8gkb0geqHMAO00CNoImtMnvV1UQZLB8VJ//HeiJ/dLQuwBvE5PYrDp/5moK3tZieuPFZmOn8nTzMKpbYX/MxyM5BpNh0O/3VLP3wqiNMG9IijR2DxO3/rXTq9HDw2wMi8HHqsFVJ07ljOEWMgeQTbNWiItDOiUJgGnfEchbRhT+K3R8yKxkCRRmZN000ABZ0uEggRWI+2ztL8RVqndURyozqWKle9wTpmVZZHMSBsHKN7wDUgMlSzb8X45h4Zls0dI7WcA5LAX3iBEEwe8R2MnuURiPqxA48cfRBB01fNuZ3sBY3qX2EmXgzxc8g1JhLDVmsQh/w0dYhTfkAqmTnpT+CXCSi6e8RfMfuZGhsHyM3v+ctbgVc10SUzGE94WumzDyzM79yMFbu3qSSHYYKXQ92U3/4FvGNhrArsFqN434phbCA9UuBosNVV7+BWNHOnsGujwZeOu+O7RdG8RsKtjKB7bVLSSY8pZRZDeORniytILrlAY2crRgFVKkVelMPi1vltLb9y6shxAJMw+sMS7Y7S64u70Jfz/6QnXHDMFdX88ICU9lXh+DDvVlO4N7xgMsZWs/TaiuQ6gcTkZaGMDvBKFqP8PMhjQKRYWlWBTw2UkAgePW9ljtOVHxF/WJCrtAYY43vSSXgKaBlnPpmrZy3ngF3awiI2WtjK+6V1D3NP4vECl1CORSv3TWJLX876jg8mhQAvf40ufR3oCWsFxeR/ON+YifJp1egm7kgTKKEuhoauhbsnQl/eujeIaQXJj59d9SmfAYGqutk+4DTqi5ghK+mr3EQWUA/4A8TkwKn0vxUPI7ltnJWVOEPbWf64EChcDxryCFqQFaR+bWD1y0/i/9JWmtbjLX61e7I1mn4kCnDeGWkUfFhyX+CijSngaSizUg8MpEUJKbVWIz1QdT749kVWb17d9HLqH+/UZY3fba/GEyH7NMu7S+6MWCHGjMxn/fHN9pYD3On86vqaM/xh2iuDpTFkzAknv8RcKdrJP7Bt0/FpDfj6VYzqlsb5GBJh3X4EDMJbIoYat2UU7jp3kVWf+mx9gBfUz+SCTUIFaamSlUOAkQJj3t5QdqFLvRZV/bE/QE1AfsT/2L9XUCFM=',
    shutdown: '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',
    irisOpen: 'T2dnUwACAAAAAAAAAAAn4SHxAAAAAIk8wHEBE09wdXNIZWFkAQE4AYC7AAAAAABPZ2dTAAAAAAAAAAAAACfhIfEBAAAA7+ZZzQE+T3B1c1RhZ3MNAAAATGF2ZjYyLjEyLjEwMAEAAAAdAAAAZW5jb2Rlcj1MYXZjNjIuMjguMTAwIGxpYm9wdXNPZ2dTAACAuwAAAAAAACfhIfECAAAAwNyQODJ0goSCdoR7dHZ+e3pzd3B3fHV1dHR0cnd1dXJ4rY+PjY6OjI2OjIuMjIaGgoV9enR0d3iAV0xKHtUczsXx1ACgXCghzPnLWt3pUfKECMojKqppkdRI0xAk0n+8jYqt806QbAMpb3x4RnXh1fTf13f/BP4pClATOHmTlituB5YSYoR4vArx5UdCxLOTsgYKshxFvgmM1XI7OXSD+HO8vAX/KxBQd1xJeI5NtM62/THPpURtUErPSswbzDfp8Pzbxlo6aWGwxpEZFt2ubTnii+3caPj7fIijB3B5DJh+TMKqYJf4fa0b8SrYgOpmsu2ifqIu66mBncV4pfV+X+g/BxYlGpYRW9SxROzYJN8/p0jVo30HUnfQJeBeRyRLlx71n1OHnoPGtnYH63ipM3HOfUJ1+OAHIquqtQlxvy0EZ7KwP4O8bvCghBy7nqNtooc8n+clY3mK8zM77208WCVHmgb0AGCwbe28iVVxswlTrgpD6eEIgM+/qQSAla7dHG+NNsqP/pP4toEf7gloW67NSwjceU503hUShABYNbPzZ1i2/NvwgYhjvq3qMR0+Hnik+qv47wf0hn9PGidMBgLvwAgb+JICjsWoZTWSom07pcF6hOJapbAM1HTvn8XdzwhUJkKBaUC5tkLrJpd1J6OCsBvEwlP8EgEzwYJHQOnJ32mGjxdhr+4HLxF/Bst8AB3YK8RScha39WAbXg333Zz33kNZUVBVl3nwbdF/Jxkx3Vl4jh3d3mNXpLm7mPb8JpKQ8Z/SZEBmZM7ZJrP9XaHh7hDCALCpFTZ02Aj65gRkMkvcMcoD38Qg8alQGRYUrHYLpBA9j2DrUQJ3TM1v3ucJTK9ILe4XEHJ2xMYu8+O81tVtAxt2Ik0oMh3e9zngPBmUGb+S67IkeIK1dn2bNlxAmT73T00La4MdYAd0buQnI8vr2fP+DX2uzhKbeCCC+cajn1zSVG76opIn188cCftSlyCi3MYx2kOj2GVnfB2UPZI3DB5i8qbtjU6sA22MnjB3xr4rZt0ymg4k4NkeyfMEMfkCL4mZq2QLPGwu2IOMsb/GYYCecQmp/HmeeJNYpcOIPrgoC2r2JanuJMIEwQ3kD1PlLE1Oqsr9Z2WQwelUMCPMbmioXF1jUvvCiV1Re3WlVfA1sgNJ++kpPR/vMqvzOLjdY7kXC48KC9N3OEJ/4aJrOsOeSVWZKukySOAtHTyVKwhgLQtjJLxxEUryBbDfMKAQ3K/ZeJU/ZU9ek66yOTrXMBAt70uWZuo5YPUEpj19UxB4qwkqR8CUo3ujJXoyuvTs+FkvH2NKbIQOcDmzOo3YmbIREfh2G4fc+Xs+sK2h383plJTWXAbkJByIgnJVbnb1DvF6uKsS5MadwS5JiqDtfNeQezmwZtR4k+uZjI9SPGdYO84NsZLiPLkk8i9aQOqzb/7q19ENo+72v8/wEZQrPk1YvTWNK5EqtwmA6EusF+B4crVfMPqlgD8I0Rw9EJdbukIO882RtWsr/qN0CVfzzIaidm8hPMo1EoL3Cmkeo9cPKZ/VZ0ozqKbwAyYeeJOoA/RFKsiEkKsuLEYaC/gtK5/sr1xTAEXZ5VUwMoMg6XnEzi0NH/LbxqZ1lEP5oBw0D+WDQ2vXTpGFkdIBvbz1dUJpludHDQLLEALlN3HePdhF9nH+KmKeQwLKHXerJEJ/QtFI3AlnKxCcjhqgMxTp5rDWDyajMEZHV1ZCeJSDXzulRKrRppZi9FAbzsw3+h8PQMD9qV2pVKXQOIDdkcqBs+ZeFHfin9rHg4YlKTZ1+HOk8B1WUfp5yAm1tr/AX2d0XVQcFh1E5UZ9UWyq6AIGiLk8Pn01Eg2J74Rw6HlL/Dl+v2To0qbQS8PiF1Fp59vWusmt4oljeJTuFA7ko+y+kWaLfHSCVFJPmRPML0PRVFwxO6fgTy2Iu9C9Z0yDYQEyBWyXY3Uj5S905HO5aAPTs4dQ45/YUjyNZQydYV1aE9+Gn4ng5WAdURA/AMzZICGPBASe1rhtHg0Sa8ZO0mosACv64m/qU1ydZ32V8qXpZI54lUwpkl2Ze2/bXqmcU48OWqCG4UeCXSstRO1WOIKibpWqn9dy75KlPwVx8ug1AL4ytoIxiutVxIPmJhsyxQjXN+6zxXMTe8qkWCa01ewC4c1cBS2ULs/t/VNKGsQKAFUKc/odahI3Hln20jCN8QSCNaKueJVYc8aTVQTLHY7B1JfRJvN4WBX5batI+r9ZwXiljdsbchugYemt8YsyQLBZ6GeyeuBgTs6rSk4mSldqOgHIe/Z5mDGe+jP54Tv8sZTpv0hkoUbEdHq9ZkGydhZLfma48i/OQi1s+LEzj6cxdbaVgpJKdRoaEXZ4lVhCQK4j10XosIZOVJROHuEKHbKOD7jn5mHVs/FcBDdEK6sjNZ/lm9gia4N6Zt9hjkVsgjWa3DuxF7kzVoTfsXJJ+zQH1ZGvQ3TMaK/s9hNr1Bw4ezuKF3KOzqhTNvzUqflbkIP487Y3tvo2JfGeeJVYkVKlS397flUfIABf33IHHty+D93APJ6Rd0ER6nxtqtBqcvGcM8DZW5lN5nm6AkZEpjYFc9QpqnvrYSwC5QHLBW6gVf57HGyZVYi+hxW47yn4YdsdYq/WsUpQFJeaHqMTddnbpxCGuJWM3mMnQ7tDiA2+spR4lVu73GBFwch4jtmhXcvSAQKvcakVTw2sBcqaJoNKiwmPMuU4SQzu5+3F6hhjbd94LJUDOjA4VFndGyZipL0TPxMiujTaZxae4buoW2i5daA/UzasN3GdVqK3oIVwzVmgzkXvGZKpc+g4eGFT3Kf0KpnPZFAW72U/Nw4yeJW+uecrzCbUClAM2Jg7/VvXaI8wqPFo+2SJhplQTR8yp/YF7UzQdRVh7ppiVE3rXh2Mze6N3iQDO6RiE6KJEPEb0X/f72YlDeqzGIDmQ14DQ1nyqpfjNhdK0VolrrWY3WlqBEvaZ4lgkXxLMejjd8gyyX3OeJW+y33kJ1b5/S77bxSncPt5QZDVOs58RWyBdkQHHtSjMxoehzB/z7Wmp/RSOEniJq1r7nv4sP4Z+ZWI7OfDytjIEzwiMieZlxOBkL4iaa9OKFFwMe2gUTg8W3EbYJs9M0J8fmgI6GGo7Cj4+QEuBxSpC7wmeJW4l40uARn487WbmIHjjqmsC8mUF+/+sKcMDJJhoyQkfj2H0GlCpOCcoGlRxWnyIYp/+8YM5CEl6NdKxN9tsaLOAu4pNNgQFBKEkk7deInIxW4AU8BQBnRnpYjukzevNtLDaXI0X+vk7Rikz62E1Cn1QwV4lbjeTIwt/VkPjoESNvWeL/S+x2PiKXXpYj5C95R6sduoq32EVPLa1B5KI9Tc6baWs1sxrOGuxlVIOKy946NB36Xi9V11mLoB0ofpHG75PXIFoJs7aYxD6Nh1ugRsByXxh0fPsBgpeQDM1GwFOoJH4xWznniVuNpL+2zI6vqTLUJ3DyCa6huw86vhbDkU0RxXFfJZ3nXmgVEovLdut3aD3NTtJNqcQ3T5AO2dR8J1Kf4dpvpbpZ+jm9fBBG9hobbWuSUnbCaSXFqSm5E322IK3Fo/uA0fxc1Il2gqmXMcnU+9KkNDJBIXeJW5pGgUUaoAG/OljCroAhk5qNGBQgY6/vtHHNNWR/TtfMhyjI3Ttl14APdmZBN1bFQDzV9GzmPvJqTK4rKXZg7KB2hvIGFLhpOB3VV218XlcIBdFygPS2EoeEKKsX4jDxwQi/H9v28ON7JPxhV9e9qVeIUnSb668A/N6lL7CUZ7ylxD+scGFDzASFr7Z5EpPAQPhyDGjx020Y6ZLEbnAXn06eQojwvdF1cvk9KIIelopTEAZ165uBfBuibIBPnSSq7ewDkxODZPiEg/VDSTTmAM5kO3G//mTOxDKHGsjIkWp5DpSbD1IiZ4liV9JGbq3OhUOBLVKWw9xupCIfrHe75rla2Isha2XCBT48uhRdiScIQZ5mVt9F/upYXih9pr7TXhsjz9JkunmN2is4ZPhI+fFQvTVSlFXZYt7FYGJAk2BrwA2oIKP+yvZFRcHe5o2kBu1PvfZsDsuYAbM6F4liVtqtpBi4Ib2b5XlK7Hvrd20Y/zvaXWJJX8OqgC68XVYAA2EtS+CuUYl2ozyoflGE2nzTvf0qT03zONtKxWodcCSzrXw2Oz16RsiJO29tOystyKQBrb+3eHtSUTHn/7M4r7vYv3CayFNd9JklzGUU1yUfV4liVX7ZPn5LOMz/G+thTL+s4txAJQPMdkNDhK0AGqDvtO9MWJBQbR774fP19hl3FFSCQewJVHscONW8BhnXmD/mERgsGMKzd0VCh1VbJS9VUrz9Km/jGMiNycR9s6wG9OrvpBnmUxWqWgRgF50ui7b+R4liVb9q8XXqmB2jyTsLR9jbJIQVzsC4MdgZfzrW/kDi64jlZ0xoLG2d+S4DxN4Icwzjdqi4seG41QRbBSCDIEYXT8R5sVEKeGJyA2M7aXJfG8p0FEjX3Xa48pYJC2ld2FE6oBROTiU73jom7wswvqByImxfw3w5V4liVSAte57pXGBj9ib2X8LR4lRCBLnYfqg9m84GNlWxDPDxDZl+M0u/sjeq5FuDc85W3m2tASWvOb40p0Nlg36+OWXUHZMirfexiu+Hz0GGIOXQBZ63/GX28Yui5MHyIrlW6GhwxphWAnTmnTISRwEM8SY7DQcYV/gIiy6dhvfvobI6G3SvE6TUlD6UTkxh75k4hiHJor4Ml0ojUcnxVALilmlaZiIC/LqNTn+vglt016oyv3uGsA+DdXxS1njCSdPMtyz7+D9oUb9Z1UjigontdAMgxIp5zNGHNFzZcNzp/taumx9tnODpgzk00F3uNLACqscNBXOKRNXev9zEP73WQ1QcOkWA+yipxW+8uQ/irTo3W0lA0AciqM+4Gh2sY6EyHM96kcj/h7+kaqlOq6pj7JuSwLqRTXezWJ+LCWiL9I8GfHm8ohzVpU/OubZ40q6sSMAkQrsZ4tGZl6IiNolOiWZbAV+H2uPe+px5faqqOQE3rD3aRfIoWGtUfX5vl89LIEDvxMwcmxwRLBdMsuGTQkCifBasv/JuoUFiV2G1APBIROjoqkjvSgpPZ3nK8xQzhx8krzuFJnPezLAZ5Kybh4QEP/5OG7JE/4rfi9ZXlSm9aIoo4FpNmhw1BNl9EMfo1LLLyxZtDPijsyW5vktsGysryUqBniJoBC6GlL/EQUrxSKvRayZKWK5x9APlcEHuomN1/pFPojwqDA73fNrgq6MCotW26g8aNpzNnA+dBzp/8Gv+0f9yYzACh+QFy8NOQD53dZdFYGG4Eawg+WYLPymDLonk74Kr7rz7Qv3coT+Dti90Z/hSEo+ivUiLrUrEczxn0E5k4Ux6hI9uQtQYI+VnLTNMeA7FHgudAwlQuIKfxfHPwi2FNwCJnHbRoqeiUaQeALmUpugyKYbgQOFKh7n/Xu2ykJwXmbj4xKI4i0GCYN8NgWqyt2aL5+21yV3AydvZAwpX1XQqKOFRA1KJEBf2PW+E5+54tJhejFB/7XtRId7mu1cjXDz6VJ26l7XRfX1HnOYjj3SMa0tru+b/lsO4UJJ6PGnVVAkNpSicA4ZWFEcROm+CnyFS0G4XWDXY7uLunbI3jnWvEq+vsIchXhOp7cxGoEdHr/KSAoLGp2U0yxI48nG2qd74ZnnfXHYLDTq2/NACu0vqphIopEszvgsPg1B5xhcKy0oZHjM4R8aDMedxqHON0jotH6eFTAFnFyouNIkxUspPZU7Peu3q2Gh4BNJs47A5a0JWY3X4IeLyIv1d25EzeccYqs5WqmNn/oLfMiGCo7SrU7sJjlhW+GF0/RZw+j/NtXNUsnT0RWZyIoXnfaCcPXxGHFhI9+gMXi+MFwCn6iI1BmqKlk+EmNu9Zjs4fBg1ScpzM45nJHW4DBtIPZ/gT7WcwRWCwC7Pfxwfkk0DOc/V3QcgVfArS7vIPDqPBNzI6dfpDKmCNHvJwBAkF1CL6raJX7/qeFjLOPs6VZVTgHJBtonlohxRibj0Gs7wqW/0aiOrfAKFDvw/zLLEBJ9wuT3QKEThsQkv72rp+ylb+25i9D+EegqDuYKkwOTjfyplXV/Sr9ntpnuYjkGmCtJQy+li1rOUi9QlVHzSnTgfRcIg56Y4EK9r6CQmoMrtMs3k06bJJE2p99G8pM5MbLROsLt19prBs2klDX1oqF6Kr9K/q56Qhy2LKIYcdKtJwXHD7l93UTK7/rg7OSwVlfAOB97jrVw1Kww2pnH6UCbDNnwPhJjMYdyJPCXurgPk6Pj+OzCdVpVZUor/flB0Z7z1jwAp2UW56ynfPPIc7q0Ugl9bH0KsRkay2eP5EIm4OnL+yUqSf6U/R692VatQxeH3haCcUxCEnDNupJiNW0WftRFqXtX8wEwklZIcAYiDl2zag8aHDNMGWX3O0FNu0hiMhiS2bfaKuAE4L9ZTpx+Ej+HCP5mCp70FUy0s12ZRBsaU8nIAC2gUjCpU4OpxzcJ9AwS+VdlX8QksWXGxFLysxivSkM4V/vntmo0g+n5AiXNmwJYycPNqBWsyHNGaF6QDKC7fjOfvJj55yU+XyJID73YNctUEb9FgaOvpmRdy7hxdEw/C1MNaU4+OCv6kcRl4cJQCDFJ3X6TPhHIX73CnxPkHynQkmf06DP/7kvA4jX+vnGWR8lM+GDsvpswdiz9JFEyavw6IGwY8dM788yL4rSSnsrrKm5C6ds7Hh2+7QEXAoAVO7p6NjaCbZdZdva8e5vtySB+habaF/z/xD788srwXL1z16KxwGiLne+T+dxxUiPoTB2z2AcQ+3lE40R0ikFaG2h+Fi3uCY2cv922vRJsCKA5A0Tvp9C7CmC/zj7kHhRk/TyW1vpY/G8Ng12EAY1y07bfgEbEtkIWYKqdU3Zayyqmve5dfL0ZHBvFQadE/AoWj5AqnFQMbocS4FLF2wj5IhEEufl4EHrZ76ooZ5a9JvouO7lD8MUIMk1xu+7oZ/MnQCQRuS6F9cd/zCQPDr4R04renW0q64craCzsgji5GSuotsKEO5t3XraQTeWvMToVYczB59g25arvFPa1IW3i0+ipceID1vcsi4IFbYuz49DccJTemt2wWay7B+E4+ZkEylueXwIfiK7OkGytdNqUgbyD+vygHtE4DCJeULlDx/k2QFaBNjquaqseZZh3OMdg4n2ifiwxargX7ouZy3IQ7G3H3AyEEtQ9z6FohtUkjeb7p8owUIg8QtTxudL8/PF5EvITBwOusuQ0gR10+4Rpdq0QYdu1HdTqhLgCMnBZkeHbxaFCW1zXky50VVa4nNez0YlEzgXZVr9PKkQWaUrqRpWxq0KY2P8++sew05xSep7Llyb5Nc4IXRM+K44t2AlrU3udgTo40jAHBCYw8v/m3bZTxUyaGuSbAYjfu002fms0L9+DX73mZRn3c+CwzFOOo5d7cTJEKKwc1iX/o4XZlfqLWt6CeG4w44/9rZpiZUGSDf4Gc3T/LsvQ5FHTqdXKd0q6SeEcIlJO6yRmkUxFGRWAy+xbhn1r0FOTfiw45i5AYEPNAPmYeMdkisS1PYbIpdBmB/XVs2lfKNTG+OHtijGP6baG5CSb0sFDU/05E+U5Jwp3A3Cx7l+VUgxBhzYgAUlzC9G5E3gqTQkxDMPDUHeqgccyXEc+bVuSNtRD272xF3TYmjYnGKSN8r8W50+DLapltU/voAG3wOVdJhj4E74J3ZG3bwnhb6S244zVhrbGXzcM3SUdPLizge8LqG1qXrkE2fRCFIBzR/XiM226Idsfyrv3JpQjwbfRLBKcH91LJDi97AX4pTUEURFRlegLbSpyK6rjIPOOTt41CIb6Wl5Why+jZGJuE1c2B2jP1CesdAUmAUcq3HVKq1eXvgmO7iKpw6r5z+Gg57kNoowGbpnSV0rMd0SAADR65cpvaXygT+1izBAwFoJoIZQ1ktVTJlz6NpAj8TKPoAKSHP5TkDVKRFtnujUs1UFnqd28CbGLX/lBiMOODk7cMN1cMFRtzcDGcFS8+jQd0b++SFi4ty7YZclgMoz+EneeE3C98vKZRAYyi70BBkB1+Z8LSowXKrNNXn1lO+gSh3fIW0eNEeR4UXL3IiG4WeGceng6kVtsqZ9vf+lLUrjJda/IsLr6uOWAhgqHs9ll+KOsdjCAYL0WmJTNrBk8qPnR8rekK0/i8bde9EW4nKHxd34NOQZucLqZOhlnt+CgjAED607D6vbFR6AvH+lYBv6QJNRegGtRSdwvaP2AL4imitpQRhBvhsMj4amCagC8Q8sNXXbFQLSR/tSZ9F+bIHVX60RHXcM3JVloblu0V3EJ9mPx7ZYVnbGCuztp5w9cTSckqEk0fhJZc0mwH6phIVewLBMyRZJXkV6Zc8PdTn6ouVveztW9GFcjlT1YwXSagTQ1QExyKbGzIIm3l8S+vCxYQyD8YEI0wiH3Ms/Y6dZLfjjEzasNgq4KD+H9iJX4kPE2vO59q2tWYoEYs9XA0dKfjYiMtohab7CoZekT2dnUwAEuAcBAAAAAAAn4SHxAwAAANGCStQVdnN3eXN2dXJxb25sbGlqam5rdW+t+DPbLoc85kCRkMUhzmcJzSGR0RjYrlxnK0kq68Te66tyfveX1xqdQy+dH+9EVo0bLF6VLExB+V/L3KneQa3S2c0EFmF+JBPXYhM0x4dlQmehTc8yy8g9HmTn1CfwAzE+j0TPMFHbMfQhYcDeSTkcjRcb7wuORvgmnzdU9fXIiiuHK2LAWvYEmo8iml2TQnspfmGsJ3ug3Yjo+700bJkZJ8OWGUGNWLaqnarCJzvjM92lXCJQjCTr16ERfB8s0Ntx3P9e4xXeCYnriVF5oU9jpcmNAZiWL9ilDAIC/Zp9rziFV6yko02LHTz4JkBLZAYzCq1comMXQXC9xcRTB4BfXlRXpNybKiHpkWjhZvmqqjnx6iDOIglV3VTR4TZ21y3XzNSp6XbWn5vwOtpNZzB+qIExpVqEs5JLkr0McJFn8FnSbknISzQckyGtIVs5K27qtqDwn8s+l9ISCRIlOLGc//griCChhKQegI+dMrSiYm6tYPa0Swf2jLZ2vGiVfoYIQXFgIT7eCWBLVp0YqKbRV2CnMLK8ZVmeWubMDrx9BDrEMnB8bkNJCSlF5Vcd1TsLqGgNUnvW40IHgxDni9UyKUzAK99iYUs8P5S6XCOtACu0/SKKiq2T+HX4JiPXIC96j6DAQlQeFD/Sv5Bb+tz8GHmhNu4J56fAv2hkX9dyAcX3prMSlzQg2ERG3DEwHF7C0NgjoqX8PhQrLa8CHWuYbWe5LCB0bXujYGpzjd3/Bf9Aoyldvm8ftHOvnHKv8vn9aMDFRmadLd/g50ki+EYC+SZc2ba9/ub/WTjAw1ivz8fXgXD4dhaaeWdgyevogsR4zy4YpWxfF1eBrD3la59LuH33ECQN1+PRgIKXMXo0v6BjavzAmlwujopnwWmkHE/1UhBXEIleqX6Uwllpwyl6MrOg7Yn7SnjBsedi8B0BA8sPCvhHHqboO52xaSJKTQxnBeDvFL1eMc6G4Nd5IX1qumujAWGDDnL+EtqJ1/L+7W4rqKDUQLCZ21IDtTuI/jyjxy59e4zmU5FIA6poq7nYK70glvtBruUTbzQ6vB6Dvz24+OvOXSiUxthlGI89DQ/Yfepo/yvjmvgriJPkUqwCLlDlWQdwOCstK6/7wp6dele/ssT+rSECbSj9Zok7wIOat/RMMA00c/3rXiwPh2ntzmLrGRE+3i5onuHDXdnCQXQAUJuMkRY7yEPcvOrJ2NxxkbruSyqiMweAOwTOCtilue+d1hOO89O0O/gxabKZjkYKwF7aYTxuaxkj5BqepET0X7iXu0mVgMyBnyZllJooRUdaJW5UBoYNhAsNoSnFlSbZcup0BwM5/k236RzWgF1xwkZJPzvVk6HlOKWUIOBuWOjzeuw3xHnROVEUTrMFJg6pzwmbJvtjXQQW+DTwNjzLOoBT4RJOQ5TGaS1jlx+1ZYe0aqg1HKC+Neg2twy+BDe2U0FX4CA+Y3bszg0arFJWdmynBeCHm8EqjeydaJxnHpxx1EYrwWUJzH5rLGk1uxB9m9ycNQMbeKT91Y/jnhlBLFwsk0i7ryRH+CtvlvtT7m0MSV/lIn8iKMdnQzbn/FqH8zQvlUWbbIfi5pgYWGBTNO3azQHQamw4qoBK76em20JqczLXJj24FbXlIZfEhE0OZfV0Ouh3JQi6Ne/FdJJcvVJcpz1Es2eRm9uY4sJl7NFG8p196B34KmWIFTPlV4BQ7x1xOt5rPqrAV0mCGwR7PE05xOLulx0y7x0vomamYxCJZWUOfurmeycXPkcrRCk+YJtPLgTJL0IcV1azZyrusSkd5ab8AvVZzIAk41J7ta86oawoQHa/aQzBN4O9mPfmZeb4M/3QXYj7IqUDpKhrOCv5ZeAUxQU4riuF8GAFb4qfnXVL48CTGpoa72liYD9Gw8FgXS7u5mEoX/ujckELTRICo3iBXqpJietRUfz6krmUmwcyd0V3HdkFUepsMFaTr+KEoZQBFxpjJpNbC0b4L5BfecfIZKmrQIC24THBjgi2R9AIqbRFKrARTRuijc7c0UlEOnTl5MOLbKBAu+lgiNU5qddRuw19B8bNToN4hAsYFc1+uwJABL8dRcpXUmGy2kcDHPoWeJ/N2rUZ0ykyDKSdZOT/wbz4Sm4sDfEz5LyrCOBzTbfgZMQXMR2XlmqUImLwtSacS6ZYqpt3OU9kf5YssoS9Nlnmmj4BVDzsSgnRlxcp/SOQPQ/GOqzHx0b3JLKcJpLw9SqwI9ASNiWFks+CLrMHbPj8fZnS8OpWcIK9+CtuthXKyR2dHdoHV7BmrkOFPT8XeDwNEAKYqcKP8CoH3QV6U+BWub2zFUK9hY6lbQTC0zPrF6IZ1JyYSXuPu/qjFS7KAq3C7pjOSR8I3C/ovp+c2gd37O2ESPr3OGVmahsrQx+Y45MyFPgL/nFPSR69VNPi5xR9jjgnesolETLMx3m7vY8oF/vQ9pt4g4pA/S0sGs+OgYWscCSs6jptaKb2icvf4I81cLaZfIAausEBzYxhmcmTwtaLndMbhBI7TWOAXYT6ycDAXHEP1OrQX9Iw9n5Wsznj+EpM2KJ3xKM5M3XWqrmGj+DiRLeWSC68iQWkyftcYduaddBf/lfGpd9GF86S3okLDTWvH2A1pFgQp+BoKT/TbA9PL9uumOesLGplj11KVhVdcK0jfWghobRYkAaLfZsfRb+hZpG2jTgQuaL4NAQ5PLjMb9NUSGKlmCjCVgT6B2X/x7y7HsIEBQOAvzCendq4HlBUJxVxDeESnAn90ltMg2Da6bwekUAY9MN+2ds3D9OPlPnPY6bKWg0/KBL9qWh48Dr2GzplbR/OOiiWPnonRV0eGC4RyVDVnvRbNhl8JAL4LTRCKdfWurFKE9tOFEAaou7r7yZv2X+1bKcP8c2RytDhdWAX3/YbOq5UqFj0YtXyQqIJyHQSXaBiXyHuizgNJPLH1UK1KcYRIENwoCTiwNCDwext6aWpf26cWE1JF3mmoFp08FOvxPN5isjhqEv4cd9IH2GMNjol7gynKQK0ErlCqHV7QDGuvdYvCKK5GlCaQAAIECidgCJcXGNer71dCbNwJJrlveRyYeICRjV9VbdbTnnd40WQJ4OLeYKMByUz3/p9MhWs+ca62n1BX+AfKxJmFZ/5VXclJHYrEK0hwqK9bSVF27bZk9a0kG3oF2XfftX0gvAtpC/+l9AAA7zmjC2B3mqdaHwbA/vJriAb9zwAP+mVgZbM4FvVsA==',
    irisClose: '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',
  };
  // == END SECTION: gate-sounds ==
  // == SECTION: gate-game == (Сцена V2: адреса, набор, главный компьютер, червоточина, планета, возврат; план — scene-v2/DESIGN.md §2–§7)
  // Адрес видео = 6 разных глифов из 1..38 (хэш videoId) + точка начала (глиф 0). Набор: трек крутится попеременно в разные
  // стороны, верхний шеврон опускается/поднимается, загорается очередной шеврон (1…6, затем 7 — верхний). Потом кавуш, горизонт
  // открыт, пока его не выключат на главном компьютере. На той стороне — случайная планета, диск видео — на пьедестале.
  const TAU = Math.PI * 2, PZ = -1000;                                                   // планета: начало (0, 0, PZ), врата смотрят на +z
  const PGC = [0, 3.45, PZ];
  Z.PL = [[-600, -80, PZ - 600], [600, 400, PZ + 600]];
  const easeIO = (u) => u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
  const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  const fnv = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
  function addrOf(id) {
    const r = mulberry(fnv(String(id || '')) ^ 0x5eed), pool = Array.from({ length: 38 }, (_, i) => i + 1), a = [];
    for (let k = 0; k < 6; k++) a.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
    a.push(0); return a;
  }

  // ---------- глифы: процедурный набор из 39 знаков (0 — точка начала, «пирамида с солнцем»); атлас 8×5 по 64 px
  const GLY = Array.from({ length: 39 }, (_, g) => {
    const r = mulberry(1013 + g * 7919), n = 3 + Math.floor(r() * 3), pts = [];
    for (let i = 0; i < n; i++) pts.push([0.16 + 0.68 * r(), 0.16 + 0.68 * r()]);
    return { pts, circ: r() < 0.4 ? [0.22 + 0.56 * r(), 0.22 + 0.56 * r(), 0.07 + 0.06 * r()] : null, dot: r() < 0.35 ? [0.2 + 0.6 * r(), 0.2 + 0.6 * r()] : null };
  });
  function drawGlyph(c2, g, x, y, s, col, lw) {
    c2.save(); c2.translate(x, y); c2.scale(s, s); c2.strokeStyle = col; c2.fillStyle = col; c2.lineWidth = lw / s; c2.lineCap = 'round'; c2.lineJoin = 'round';
    c2.beginPath();
    if (g === 0) { c2.moveTo(0.18, 0.86); c2.lineTo(0.5, 0.36); c2.lineTo(0.82, 0.86); c2.closePath(); c2.moveTo(0.59, 0.18); c2.arc(0.5, 0.18, 0.09, 0, TAU); }
    else {
      const G = GLY[g]; c2.moveTo(G.pts[0][0], G.pts[0][1]); for (let i = 1; i < G.pts.length; i++) c2.lineTo(G.pts[i][0], G.pts[i][1]);
      if (G.circ) { c2.moveTo(G.circ[0] + G.circ[2], G.circ[1]); c2.arc(G.circ[0], G.circ[1], G.circ[2], 0, TAU); }
    }
    c2.stroke();
    if (g && GLY[g].dot) { c2.beginPath(); c2.arc(GLY[g].dot[0], GLY[g].dot[1], 0.055, 0, TAU); c2.fill(); }
    c2.restore();
  }
  const gcv = document.createElement('canvas'); gcv.width = gcv.height = 512;
  { const g2 = gcv.getContext('2d'); g2.fillStyle = '#000'; g2.fillRect(0, 0, 512, 512);
    for (let g = 0; g < 39; g++) drawGlyph(g2, g, (g % 8) * 64 + 8, Math.floor(g / 8) * 64 + 8, 48, '#fff', 4.5);
    ctx.clearRect(0, 0, TS, TS); ctx.drawImage(gcv, 0, 0); upload(L_GLYPH); }

  // ---------- состояние врат
  // Тайминги сняты покадрово с эталона (YouTube DNAxGLAoQcA, «Gate Dial Sequence»): кольцо разгоняется, идёт ровно и тормозит;
  // встало — пауза, верхний шеврон опускается и загорается (~0.15 с) вместе с кодируемым, держится ~1 с, поднимается и гаснет;
  // через ~0.5 с — следующий поворот. 7-й: шеврон загорается и остаётся; через 1.5 с горизонт «заливает» проём от обода к центру,
  // плоская белая гладь, выброс вперёд (0.65 с), бурлит, втягивается обратно (1.25 с), белое оседает в синий горизонт.
  const G = { st: 'idle', sub: '', k: 0, t: 0, dur: 0, a0: 0, a1: 0, trackAng: 0, chev: new Array(10).fill(0), latch: 0, addr: null, vi: -1,
    kaw: 0, kawW: 1, fill: 1, white: 0, exc: 0, ehK: 0, ehS: 1, glow: 0, dials: 0, sel: 0, speed: 1, iris: 0, irisU: 0, irisTo: 0, irisAuto: true, kawT: 0 };
  const ENC = 1.75, ENC7 = 1.5, KAW = 4.1, SPIN_W = 1.3, SPIN_A = 0.35, IRIS_DUR = 1.6;
  const glyphAng = (g) => (g + 0.5) / 39 * TAU;
  const mod = (a, m) => ((a % m) + m) % m;
  const trap = (t, T, ta) => {                                   // путь 0..1 при разгоне/торможении за ta и ровном ходе между ними
    const v = 1 / (T - ta); if (t <= 0) return 0; if (t >= T) return 1;
    if (t < ta) return 0.5 * v / ta * t * t;
    if (t > T - ta) { const r = T - t; return 1 - 0.5 * v / ta * r * r; }
    return 0.5 * v * ta + v * (t - ta);
  };
  function beginSpin() {
    const g = G.addr[G.k - 1], dir = G.k % 2 ? -1 : 1, target = Math.PI / 2 - glyphAng(g);
    let d = dir < 0 ? mod(G.trackAng - target, TAU) : mod(target - G.trackAng, TAU);
    if (d < 0.35) d += TAU;
    G.a0 = G.trackAng; G.a1 = G.trackAng + dir * d; G.dur = SPIN_A + d / SPIN_W; G.t = 0; G.sub = 'spin';
    sfx.spin(G.dur / G.speed);
  }
  function startDial(vi) {
    if (G.st !== 'idle' || !vids[vi]) return false;
    G.vi = vi; G.addr = addrOf(vids[vi].id); G.k = 1; G.chev.fill(0); G.latch = 0; G.st = 'dial'; G.dials++;
    buildPlanet(vi, G.dials === 1);                                    // первая планета — «Зимний лес, ночь», дальше — случайно
    beginSpin(); crtDirty = true; return true;
  }
  function setIris(open, quiet) {                                    // ирис: 20 лопастей, 1.6 с; звук — с эталона L91xS5NBuIc
    const to = open ? 1 : 0; if (G.irisTo === to) return; G.irisTo = to; crtDirty = true;
    if (!quiet) sfx.iris(open);
  }
  function disconnect() {
    if (G.st === 'idle' || G.st === 'closing') return;
    const was = G.st; G.st = 'closing'; G.t = 0; G.wasOpen = was === 'open' || was === 'kawoosh';
    sfx.close(G.wasOpen); crtDirty = true;
    if (G.wasOpen && G.irisTo === 1 && G.irisAuto) setIris(false);     // при отключении ирис закрывается — если открылся сам (кнопкой открыл игрок — остаётся открыт)
  }
  function gateStep(dt, t) {
    // планета достраивается понемногу: на кадр — около 1/5 его длины (165 Гц → 1.2 мс, 60 Гц → 3.3 мс), чтобы кадры не удлинялись;
    // набор идёт ≥ 15 с, сборке нужно ~0.3 с работы. К открытию врат планета обязана быть готова — тогда достраиваем разом
    if (planetJob) { if (G.st === 'open' || (G.st === 'kawoosh' && G.t > 2.5)) planetFinish(); else planetStep(clamp(dt * 200, 1, 3.5)); }
    const sp = G.speed = st.comp && (keys.has('ShiftLeft') || keys.has('ShiftRight')) ? 3 : 1;
    if (G.st === 'dial') {
      G.t += dt * sp;
      if (G.sub === 'spin') {
        G.trackAng = G.a0 + (G.a1 - G.a0) * trap(G.t, G.dur, SPIN_A);
        if (G.t >= G.dur) { G.trackAng = G.a1; G.sub = 'enc'; G.t = 0; G.dur = G.k < 7 ? ENC : ENC7; sfx.lock(G.k); crtDirty = true; }
      } else {
        const T = G.t, on = smooth(0.08, 0.25, T);
        if (G.k < 7) {
          G.latch = T < 0.15 ? smooth(0, 0.15, T) : 1 - smooth(1.05, 1.25, T);
          G.chev[7] = on * (1 - smooth(1.05, 1.2, T)); G.chev[G.k] = on;
        } else { G.latch = smooth(0, 0.15, T); G.chev[7] = on; }
        if (G.t >= G.dur) {
          if (G.k < 7) { G.latch = 0; G.chev[G.k] = 1; G.chev[7] = 0; G.k++; beginSpin(); }
          else { G.chev[7] = 1; G.st = 'kawoosh'; G.t = 0; G.kawT = 0; }
          crtDirty = true;
        }
      }
    } else if (G.st === 'kawoosh') {
      G.t += dt; const T = G.t;
      if (G.kawT < 0.95 && T >= 0.95) sfx.kawoosh();                    // синтез — только если звук с эталона недоступен
      G.kawT = T;
      G.fill = smooth(0.25, 0.75, T);                                    // заливка от обода к центру
      G.ehK = smooth(0.2, 0.5, T); G.ehS = 1;
      // выброс (asked 2026-12-12: «не мешок», плавно в гладь): рывок струи 0.55 с, бурлит, втягивается 1.1 с узкой струёй;
      // дальше — не белый диск, а «возбуждённая» вода: круги по глади (G.exc) и яркость (G.white) плавно гаснут уже в открытых вратах
      const out = T < 0.95 ? 0 : T < 1.5 ? 1 - Math.pow(1 - (T - 0.95) / 0.55, 2.4) : T < 2.3 ? 1 + 0.05 * Math.sin((T - 1.5) * 6.5) : 1 - smooth(2.3, 3.4, T);
      G.kaw = Math.max(0, out);
      G.kawW = 1 - 0.6 * smooth(2.3, 3.2, T);
      G.white = smooth(0.2, 0.6, T) * (1 - 0.4 * smooth(3.0, KAW, T));
      G.exc = Math.max(0.55 * smooth(0.3, 0.8, T) * (1 - smooth(0.95, 1.3, T)), smooth(2.8, 3.45, T));
      G.latch = 1 - smooth(3.6, 4.0, T);
      G.glow = G.ehK * (1 + 0.6 * G.kaw * smooth(0.85, 1, G.iris));
      if (T >= KAW) { G.st = 'open'; G.kaw = 0; G.fill = 1; G.latch = 0; sfx.hum(true); crtDirty = true; if (G.irisTo === 0) { setIris(true); G.irisAuto = true; } }
    } else if (G.st === 'open') {
      G.ehK = 1; G.ehS = 1; G.glow = 1; G.fill = 1;
      if (G.white > 0) { G.white *= Math.exp(-dt / 0.6); if (G.white < 0.004) G.white = 0; }      // белизна и круги оседают в синюю гладь
      if (G.exc > 0) { G.exc *= Math.exp(-dt / 0.9); if (G.exc < 0.004) G.exc = 0; }
    } else if (G.st === 'closing') {
      G.t += dt; const u = Math.min(1, G.t / 1.0);
      if (G.wasOpen) { G.ehS = 1 - easeIO(u); G.ehK = 1 - u * u; G.glow = G.ehK; G.kaw = Math.min(G.kaw, 1 - u); G.white = Math.min(G.white, 1 - u); G.exc = Math.min(G.exc, 1 - u); }
      for (let k = 1; k <= 9; k++) G.chev[k] = Math.min(G.chev[k], 1 - u);
      G.latch = Math.min(G.latch, 1 - u);
      if (u >= 1) {
        G.st = 'idle'; G.sub = ''; G.ehK = 0; G.glow = 0; G.kaw = 0; G.white = 0; G.exc = 0; G.chev.fill(0); G.addr = null;
        sfx.hum(false); planetDrop(); teardownPlanet(); crtDirty = true;   // недостроенную планету (набор прервали) тоже убираем
      }
    }
    // ирис: плавно (ease in-out), проход только при открытом
    const iu0 = G.irisU; G.irisU = clamp(G.irisU + (G.irisTo ? 1 : -1) * dt / IRIS_DUR, 0, 1); G.iris = easeIO(G.irisU);
    if (iu0 !== G.irisU && (G.irisU === 0 || G.irisU === 1)) crtDirty = true;
    gateBlock.y1 = G.st === 'open' && G.iris > 0.97 ? 1.0 : 13;
    // свет горизонта (в SGC и на планете) — плавное «дыхание» ±6 %, без мигания; закрытый ирис пропускает лишь отсвет по ободу
    const breathe = 1 + 0.06 * Math.sin(t * 1.1) + 0.03 * Math.sin(t * 2.3 + 1.7), irisK = 0.1 + 0.9 * G.iris;
    for (const L of ehLights) L.k = L.k0 * G.glow * breathe * irisK;
    for (const L of ehPlLights) L.k = planet.built && (G.st === 'open') ? L.k0 * planet.ehMul * breathe : 0;
    sfx.humPos();
    crtStep(t);
  }

  // ---------- свет горизонта (SGC: зал + отсвет в контрольной через окно)
  const ehLights = [];
  for (const [p, k, rad, z] of [[[0, 3.45, 4.6], 9, 16, Z.GR], [[-2.6, 2.2, 4.4], 4, 10, Z.GR], [[2.6, 2.2, 4.4], 4, 10, Z.GR], [[0, 8, 6], 4, 18, Z.GR], [[0, 4.6, 20.7], 1.4, 5, Z.CR]]) {
    light(p, [0.42, 0.68, 1.0], 0, rad, z); const L = lights[lights.length - 1]; L.k0 = k; ehLights.push(L);
  }
  // планета: «солнце/луна» (далёкий точечный источник), свечение горизонта у врат, свет у пьедестала, огни луж
  light([0, 800, PZ], [1, 1, 1], 0, 1600, Z.PL); const sunL = lights[lights.length - 1];
  const ehPlLights = [];
  for (const [p, k] of [[[0, 3.45, PZ + 1.6], 7], [[-2.4, 1.6, PZ + 2.2], 3.5], [[2.4, 1.6, PZ + 2.2], 3.5]]) { light(p, [0.5, 0.72, 1.0], 0, 26, Z.PL); const L = lights[lights.length - 1]; L.k0 = k; ehPlLights.push(L); }
  light([0, 2.4, PZ + 14], [1, 0.92, 0.8], 0, 5, Z.PL); const pedL = lights[lights.length - 1];
  const poolLs = [];
  for (let i = 0; i < 5; i++) { light([0, -50, PZ], [1, 0.4, 0.1], 0, 22, Z.PL); poolLs.push(lights[lights.length - 1]); }

  // ---------- горизонт событий: полярная сетка (кольца × сектора); кавуш — CPU-деформация каждый кадр.
  // Форма (переделана 2026-12-12, было похоже на «большой мусорный пакет»): выброс — струя воды уже проёма: широкое основание
  // у глади, шейка, бурлящая голова с круглым носом; при втягивании струя худеет. Комья идут по ПОЛОЖЕНИЮ точки и текут от врат
  // (раньше шум шёл по углу — складки сходились к носу, как у завязанного пакета). После выброса гладь «возбуждена»: по ней
  // бегут круги (exc), которые гаснут. vUv = (r/R, угол); vCol = (белизна, радиус «дыры» заливки, тело выброса).
  const EH_R = 2.46, EH_NR = 36, EH_NA = 96, KAW_L = 5.4;
  const ehBuf = new Float32Array(EH_NR * EH_NA * 6 * 12);
  const ehP = new Float32Array((EH_NR + 1) * EH_NA * 3), ehN = new Float32Array((EH_NR + 1) * EH_NA * 3);
  const sm01 = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
  const lump = (x, y, z, c) => Math.sin(x + 1.4 * Math.sin(z * 0.8 - c)) * Math.sin(y + 1.1 * Math.cos(z * 0.6 + c * 0.7)) * Math.cos(z - c * 1.6);   // круглые комья (не полосы)
  function jetR(u, wid) {                                             // радиус струи в долях R на доле длины u: основание 1 → шейка → голова → нос 0
    const neck = 0.38 * (0.5 + 0.5 * wid), head = 0.54 * (0.3 + 0.7 * wid);
    let r = 1 + (neck - 1) * sm01(0, 0.2, u);
    r += (head - neck) * sm01(0.22, 0.68, u);
    if (u > 0.72) { const q = (u - 0.72) / 0.28; r *= Math.sqrt(Math.max(0, 1 - q * q)); }
    return r;
  }
  // Сетка пересобирается каждый кадр выброса, поэтому здесь ни одного временного массива (asked 2026-12-12: стабильный FPS; раньше
  // на кадр уходило ~35 тыс. мелких массивов, и кадр выброса не укладывался в 6 мс при 165 Гц). Всё, что не зависит от кадра
  // (углы, порядок вершин в треугольниках, vUv, материал), посчитано один раз; всё, что постоянно на кольце, — один раз на кольцо.
  const EH_NV = EH_NR * EH_NA * 6;
  const ehCos = new Float64Array(EH_NA), ehSin = new Float64Array(EH_NA), ehBody = new Float64Array(EH_NR + 1);
  const ehIdx = new Int32Array(EH_NV), ehRing = new Int32Array(EH_NV);
  for (let j = 0; j < EH_NA; j++) { const a = j / EH_NA * TAU; ehCos[j] = Math.cos(a); ehSin[j] = Math.sin(a); }
  for (let i = 0; i <= EH_NR; i++) ehBody[i] = sm01(0.02, 0.2, 1 - i / EH_NR);
  { let n = 0;
    for (let i = 0; i < EH_NR; i++) for (let j = 0; j < EH_NA; j++) {
      const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      for (const t of [0, 1, 2, 0, 2, 3]) {
        const [ii, jj] = q[t], o = n * 12;
        ehIdx[n] = (ii * EH_NA + jj % EH_NA) * 3; ehRing[n] = ii;
        ehBuf[o + 6] = ii / EH_NR; ehBuf[o + 7] = jj / EH_NA * TAU; ehBuf[o + 11] = M.EH; n++;
      }
    }
  }
  function buildEH(ext, wid, white, hole, tt, exc = 0) {
    const L = KAW_L * ext, k = sm01(0, 0.22, ext), jet = ext > 0.001, rip = exc > 0.001;
    const c1 = tt * 4.2, c2 = tt * 6.5, c3 = tt * 8.5;
    for (let i = 0; i <= EH_NR; i++) {
      const rr = i / EH_NR, s = 1 - rr;
      let rad0 = EH_R * rr, z0 = 0.004, ox = 0, oy = 0, u = 0, env = 0;
      if (rip) z0 += exc * 0.085 * (1 - Math.pow(rr, 5)) * (0.45 + 0.55 * s) * Math.sin(rr * 17 - tt * 9.5);   // круги от центра к ободу (кромка на месте)
      if (jet) {
        u = Math.pow(s, 0.9);
        rad0 = EH_R * ((1 - k) * rr + k * jetR(u, wid)); z0 += L * u;
        env = sm01(0.05, 0.32, u) * k;
        const sw = u * u * 0.22 * k * wid; ox = sw * Math.sin(tt * 2.3 + u * 2.1); oy = sw * Math.cos(tt * 1.9 + u * 1.7);   // струя слегка «гуляет»
      }
      for (let j = 0, o = i * EH_NA * 3; j < EH_NA; j++, o += 3) {
        const ca = ehCos[j], sa = ehSin[j];
        let rad = rad0, z = z0;
        if (jet) {
          const px = rad * ca, py = rad * sa;
          const n1 = lump(px * 2.5, py * 2.5, z * 1.2, c1), n2 = lump(px * 5.3 + 1.7, py * 5.3 - 0.6, z * 2.9, c2), n3 = lump(px * 9.1 - 0.9, py * 9.1 + 2.3, z * 5.2, c3);
          rad *= 1 + (0.17 * n1 + 0.1 * n2 + 0.05 * n3) * env;
          z += L * (0.045 * n2 + 0.07 * n1 * u) * env;                                // рваный фронт вместо круглого носа
        }
        ehP[o] = rad * ca + ox; ehP[o + 1] = rad * sa + oy; ehP[o + 2] = z;
      }
    }
    for (let i = 0; i <= EH_NR; i++) {                                        // нормали по сетке (центральные разности)
      const r0 = (i > 0 ? i - 1 : 0) * EH_NA, r1 = (i < EH_NR ? i + 1 : EH_NR) * EH_NA, rc = i * EH_NA;
      for (let j = 0; j < EH_NA; j++) {
        const o = (rc + j) * 3, a0 = (r0 + j) * 3, a1 = (r1 + j) * 3, b0 = (rc + (j === 0 ? EH_NA - 1 : j - 1)) * 3, b1 = (rc + (j === EH_NA - 1 ? 0 : j + 1)) * 3;
        const ux = ehP[a1] - ehP[a0], uy = ehP[a1 + 1] - ehP[a0 + 1], uz = ehP[a1 + 2] - ehP[a0 + 2];
        const vx = ehP[b1] - ehP[b0], vy = ehP[b1 + 1] - ehP[b0 + 1], vz = ehP[b1 + 2] - ehP[b0 + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
        if (l < 1e-6) { nx = 0; ny = 0; nz = 1; l = 1; }
        if (nz < 0 && !jet) { nx = -nx; ny = -ny; nz = -nz; }
        ehN[o] = nx / l; ehN[o + 1] = ny / l; ehN[o + 2] = nz / l;
      }
    }
    for (let n = 0, o = 0; n < EH_NV; n++, o += 12) {
      const v = ehIdx[n];
      ehBuf[o] = ehP[v]; ehBuf[o + 1] = ehP[v + 1]; ehBuf[o + 2] = ehP[v + 2];
      ehBuf[o + 3] = ehN[v]; ehBuf[o + 4] = ehN[v + 1]; ehBuf[o + 5] = ehN[v + 2];
      ehBuf[o + 8] = white; ehBuf[o + 9] = hole; ehBuf[o + 10] = ext * ehBody[ehRing[n]];
    }
  }
  // прогрев: все режимы (струя+рябь, только рябь, ровная гладь, струя) по нескольку раз вперемешку — иначе первый кадр каждого режима
  // исполняется неоптимизированным кодом и даёт рывок 40–50 мс (замер)
  for (let k = 0; k < 12; k++) buildEH(k % 4 === 2 || k % 4 === 1 ? 0 : 0.25 + 0.06 * k, 1 - 0.05 * k, 1, 0, k * 0.37, k % 4 === 2 ? 0 : 0.5);
  buildEH(0, 1, 0, 0, 0);
  const gEHflat = mkVao(ehBuf.slice(), gl.STATIC_DRAW);                // ровная гладь — для стороны планеты (её не надо пересобирать каждый кадр)
  const gEH = mkVao(ehBuf, gl.DYNAMIC_DRAW);
  let ehSig = '';

  // ---------- ирис SGC: титановая диафрагма из 20 лопастей (узор лопастей, спираль и N-угольное отверстие — в шейдере, m 23);
  // плоскость на 6 см впереди горизонта (лог. глубина, зазор без z-fighting), радиус заходит под кромку проёма
  const IR_R = 2.47, IR_NR = 14, IR_NA = 96;
  const gIris = (() => {
    const b = new Float32Array(IR_NR * IR_NA * 6 * 12), col = hx('#9a9a98'); let o = 0;
    for (let i = 0; i < IR_NR; i++) for (let j = 0; j < IR_NA; j++) {
      const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      for (const t of [0, 1, 2, 0, 2, 3]) {
        const rr = q[t][0] / IR_NR, a = q[t][1] / IR_NA * TAU;
        b.set([IR_R * rr * Math.cos(a), IR_R * rr * Math.sin(a), 0.06, 0, 0, 1, rr, a, col[0], col[1], col[2], M.IRIS], o); o += 12;
      }
    }
    return mkVao(b, gl.STATIC_DRAW);
  })();
  undo.push(() => { for (const g of [gEH, gIris]) { try { gl.deleteBuffer(g.vbo); gl.deleteVertexArray(g.vao); } catch (_) {} } });

  // ---------- врата: кольцо, трек, огни, защёлка (один набор props) — в SGC и на планете
  function drawGateAt(drawProp, base, trackAng, chev, latch) {
    drawProp(base, P_GATE, P_GATE_N);
    drawProp(m4.chain(base, m4.rz(trackAng)), P_TRACK, P_TRACK_N);
    for (let k = 1; k <= 9; k++) {
      const rot = m4.chain(base, m4.rz(-CHEV_DEG[k] * Math.PI / 180));
      const off = k === 7 ? m4.T(0, -0.09 * latch, 0) : m4.id();
      drawProp(m4.chain(rot, off), P_CHL, P_CHL_N, -2 - (0.06 + 0.94 * chev[k]));
      if (k === 7) drawProp(m4.chain(rot, off), P_LATCH, P_LATCH_N);
    }
  }
  const PL_CHEV = [0, 1, 1, 1, 1, 1, 1, 1, 0, 0], PL_OFF = new Array(10).fill(0);
  function drawGate(drawProp, t) {
    drawGateAt(drawProp, m4.T(GC[0], GC[1], GC[2]), G.trackAng, G.chev, G.latch);
    const onPl = cam.z < -200;
    if (!onPl) {                                                         // кнопки пульта: колпачок утапливается на 0.18 с, лампа — по состоянию врат / ириса
      const now = performance.now() / 1000, pd = clamp(1 - (now - btn.dT) / 0.18, 0, 1), pi = clamp(1 - (now - btn.iT) / 0.18, 0, 1);
      const lamp = G.st === 'idle' ? 0.3 : G.st === 'dial' ? 1.15 + 0.45 * Math.sin(t * 7) : 1.5;
      drawProp(m4.T(BTN_D[0], BTN_D[1] - 0.012 * pd, BTN_D[2]), P_BTN_D, P_BTN_D_N, -2 - lamp);
      drawProp(m4.T(BTN_I[0], BTN_I[1] - 0.009 * pi, BTN_I[2]), G.irisTo ? P_BTN_IG : P_BTN_IA, P_BTN_I_N, -2 - 1.2);
    }
    if (planet.built) {
      drawGateAt(drawProp, m4.T(PGC[0], PGC[1], PGC[2]), planet.trackAng, G.st === 'open' || G.st === 'kawoosh' ? PL_CHEV : PL_OFF, 0);
      gl.bindVertexArray(planet.g.vao); drawProp(m4.id(), 0, planet.g.count);
    }
    if (!onPl && G.iris < 0.999) {                                       // ирис (на планете его нет)
      gl.uniform1f(uM('uIris'), G.iris);
      gl.bindVertexArray(gIris.vao); drawProp(m4.T(GC[0], GC[1], GC[2]), 0, gIris.count);
    }
    if (G.ehK > 0.001) {
      const ext = G.kaw * sm01(0.85, 1, G.iris), hole = 1 - G.fill;         // за закрытым ирисом выброс не вырастает (упёрся бы в лопасти)
      const exc = G.exc * (0.25 + 0.75 * sm01(0.85, 1, G.iris));           // за закрытым ирисом гладь почти ровная
      const sig = ext > 0.001 || exc > 0.001 ? `m${ext.toFixed(4)}|${G.kawW.toFixed(3)}|${G.white.toFixed(3)}|${hole.toFixed(3)}|${exc.toFixed(3)}|${t.toFixed(2)}` : `0|${G.white.toFixed(3)}|${hole.toFixed(3)}`;
      gl.uniform1f(uM('uEHk'), G.ehK);
      if (!onPl) {                                                       // сторона базы: сетка пересобирается, только пока её видно и она меняется
        if (sig !== ehSig) { buildEH(ext, G.kawW, G.white, hole, t, exc); gl.bindBuffer(gl.ARRAY_BUFFER, gEH.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, ehBuf); ehSig = sig; }
        gl.bindVertexArray(gEH.vao); drawProp(m4.chain(m4.T(GC[0], GC[1], GC[2]), m4.S(G.ehS, G.ehS, 1)), 0, gEH.count);
      }
      if (planet.built && G.st === 'open') { gl.bindVertexArray(gEHflat.vao); drawProp(m4.T(PGC[0], PGC[1], PGC[2]), 0, gEHflat.count); }   // сторона планеты: готовая ровная гладь (раньше общий буфер пересобирался дважды за кадр)
    }
    if (onPl && planet.built && planet.prec) drawPrecip(drawProp, t);
    gl.bindVertexArray(gProps.vao);
  }

  // ---------- шум для рельефа (JS)
  const hsh = (x, z, s) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(s, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const vnz = (x, z, s) => { const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
    const a = hsh(ix, iz, s), b = hsh(ix + 1, iz, s), c = hsh(ix, iz + 1, s), d = hsh(ix + 1, iz + 1, s); return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz; };
  const fbmz = (x, z, s, o = 4) => { let a = 0.5, r = 0; for (let i = 0; i < o; i++) { r += a * vnz(x, z, s + i * 31); x = x * 2.03 + 17.1; z = z * 2.03 + 9.7; a *= 0.5; } return r; };
  const segD = (x, z) => { const zz = clamp(z, -2, 16); return Math.hypot(x, z - zz); };      // до оси «врата → пьедестал»

  // ---------- биомы. Пресет 0 — «Зимний лес, ночь» (DESIGN.md §6, любимый кадр пользователя); остальные — случайная комбинация
  // осей: зима/лето · дождь(снег)/ясно · пустыня/нет · кислота/лава/нет · день/ночь
  const lhx = (s) => hx(s).map((v) => Math.pow(v, 2.2));
  function makeBiome(winterPreset, seed) {
    const r = mulberry(seed), pick = (a) => a[Math.floor(r() * a.length)];
    const name = 'P' + (2 + Math.floor(r() * 7)) + pick('XYRMKC') + (1 + Math.floor(r() * 8)) + '-' + (100 + Math.floor(r() * 900));
    if (winterPreset) return { name, tags: ['ЗИМА', 'НОЧЬ', 'СНЕГ', 'ХВОЙНЫЙ ЛЕС'], winter: true, night: true, wet: true, desert: false, hazard: 'none',
      skyZ: '#12152b', skyH: '#3a4366', fogC: '#2a3156', fogD: 0.0155, fogH: 1.2, sunDir: [0.62, 0.3, 0.72], sunC: '#cfd8ff', sunI: 0.42, stars: 0.6,
      ambS: '#2a3260', ambG: '#1a1f3a', ambK: 0.55, ground: ['#91a9d2', '#3b4570'], path: '#a9b8e0', far: ['#59627f', '#626b88'], amp: 6,
      veg: 'spruce', vegN: 520, leaf: ['#1c2547', '#28326c'], trunk: '#2a2230', snowCap: 1, snowC: '#9fb0dc', rocks: 14, rockC: '#4a5170',
      prec: 'snow', precN: 2600, precC: [0.62, 0.68, 0.85], ehMul: 1.25 };
    const winter = r() < 0.45, wet = r() < 0.45, desert = r() < 0.35, hz = r(), hazard = hz < 0.2 ? 'lava' : hz < 0.38 ? 'acid' : 'none', night = r() < 0.3;
    const tags = [winter ? 'ЗИМА' : 'ЛЕТО', night ? 'НОЧЬ' : 'ДЕНЬ', wet ? (winter ? 'СНЕГ' : hazard === 'acid' ? 'КИСЛОТНЫЙ ДОЖДЬ' : 'ДОЖДЬ') : 'ЯСНО', desert ? 'ПУСТЫНЯ' : 'НЕ ПУСТЫНЯ'];
    if (hazard === 'lava') tags.push('ЛАВА'); if (hazard === 'acid') tags.push('КИСЛОТА');
    const B0 = { name, tags, winter, night, wet, desert, hazard, stars: night ? 0.7 : 0, fogH: 0.6, ehMul: night ? 1.2 : 0.6, rocks: 20, snowCap: 0, snowC: '#e8eef5', trunk: '#3b2a1e', amp: desert ? 5 : 6 };
    // небо / туман / солнце
    let skyZ, skyH, fogD, sunC, sunI;
    if (hazard === 'lava') { skyZ = '#2a0806'; skyH = '#7a2a10'; fogD = 0.012; sunC = '#ffb27a'; sunI = 0.9; }
    else if (hazard === 'acid') { skyZ = '#17161f'; skyH = '#3a4a2a'; fogD = 0.016; sunC = '#d8ffb0'; sunI = 0.8; }
    else if (desert && !winter) { skyZ = '#657bd4'; skyH = '#d9c7a0'; fogD = 0.004; sunC = '#fff1d6'; sunI = 2.0; }
    else if (winter) { skyZ = '#7f97bf'; skyH = '#dfe6ef'; fogD = 0.008; sunC = '#f2f6ff'; sunI = 1.5; }
    else { skyZ = '#4a6fb5'; skyH = '#c9d6e6'; fogD = 0.005; sunC = '#fff4e0'; sunI = 1.8; }
    if (wet) { skyZ = hazard === 'acid' ? '#2a3323' : hazard === 'lava' ? '#2a0f0a' : '#6d757f'; skyH = hazard === 'acid' ? '#4d5a35' : hazard === 'lava' ? '#5a2a18' : '#9aa2aa'; fogD *= 2.6; sunI *= 0.45; }
    if (night) { skyZ = '#0b0e1c'; skyH = hazard === 'lava' ? '#3a120a' : hazard === 'acid' ? '#1d2618' : '#283050'; sunC = '#c8d4ff'; sunI = 0.32; fogD *= 1.3; }
    const fogC = skyH;
    // грунт и растительность
    let ground, path, veg = 'none', vegN = 0, leaf = ['#2c4a1e', '#4a6b2a'], prec = null, precC = [0.6, 0.65, 0.75], rockC = '#6a655d', snowCap = 0;
    if (hazard === 'lava') { ground = desert ? ['#4a3a2c', '#2a2018'] : winter ? ['#5a5a62', '#1e1a1a'] : ['#2a201c', '#14100e']; path = '#3a2e28'; veg = 'dead'; vegN = 60; rockC = '#1e1816'; prec = wet ? 'rain' : 'ash'; precC = wet ? [0.35, 0.3, 0.28] : [0.18, 0.15, 0.14]; }
    else if (hazard === 'acid') { ground = desert ? ['#9a9258', '#6a6438'] : winter ? ['#b8c0b0', '#6a7460'] : ['#4d5a32', '#2c3320']; path = '#5d6a40'; veg = 'dead'; vegN = 120; rockC = '#3c4430'; prec = wet ? 'rain' : null; precC = [0.45, 0.75, 0.3]; }
    else if (desert) { ground = winter ? ['#c9c2b0', '#9d968a'] : ['#c9a476', '#a78158']; path = winter ? '#d6d0c2' : '#d1b285'; veg = winter ? 'none' : 'cactus'; vegN = winter ? 0 : 70; rockC = '#8a7258'; B0.amp = 7; B0.dunes = true; if (winter && wet) { prec = 'snow'; snowCap = 0.6; } else if (wet) prec = 'rain'; }
    else if (winter) { ground = ['#e8eef5', '#a9b5c8']; path = '#f2f5fa'; veg = 'spruce'; vegN = 420; leaf = ['#1d2a22', '#2a3d30']; snowCap = 1; B0.snowC = '#f0f4fa'; rockC = '#6e7480'; if (wet) prec = 'snow'; }
    else { ground = ['#4f6b2f', '#3a5224']; path = '#7a6a4a'; veg = r() < 0.5 ? 'spruce' : 'broad'; vegN = veg === 'spruce' ? 380 : 300; leaf = veg === 'spruce' ? ['#1f3a22', '#2d4f2c'] : ['#3d6a24', '#5b8a2e']; if (wet) prec = 'rain'; }
    if (night && !hazard.startsWith('l')) ground = ground.map((c) => c);
    const sunDir = night ? [0.55, 0.35, 0.75] : [-0.4 + 0.8 * r(), 0.55 + 0.3 * r(), 0.5 + 0.4 * r()];
    const ambS = wet ? skyH : skyZ, ambK = night ? 0.5 : wet ? 0.6 : 0.45;
    return { ...B0, skyZ, skyH, fogC, fogD, sunDir, sunC, sunI, ambS, ambG: ground[1], ambK, ground, path, far: [skyH, skyZ], veg, vegN, leaf, rockC, snowCap: Math.max(snowCap, B0.snowCap), prec, precN: prec === 'snow' ? 2400 : prec === 'ash' ? 1500 : 2200, precC };
  }

  // ---------- планета: геометрия (свой буфер), коллизии, свет, диск на пьедестале
  const planet = { built: false, g: null, bi: null, H: null, poolY: -99, vi: -1, colStart: -1, inter: [], trackAng: 0, ehMul: 1, prec: null, pedEx: null };
  function planetFloor(x, z) { if (!planet.built) return 0; const lz = z - PZ; return Math.max(planet.H(x, lz), planet.poolY); }
  // Планета собирается ПО ЧАСТЯМ (asked 2026-12-12: стабильный FPS): раньше весь рельеф, лес и камни строились одним куском в кадре
  // начала набора — рывок ~290 мс. Теперь buildPlanetGen — генератор с паузами (yield), gateStep даёт ему ~3 мс на кадр; до конца
  // набора (≥ 15 с) он успевает с большим запасом. Кому планета нужна сразу (открытие врат) — planetFinish() достраивает синхронно.
  let planetJob = null;
  const planetDrop = () => { if (planetJob) { planetJob = null; planet.built = true; } };   // недостроенную бросаем: teardownPlanet уберёт то, что успело появиться
  function buildPlanet(vi, winterPreset) { planetDrop(); planetJob = buildPlanetGen(vi, winterPreset); planetStep(1); }
  function planetStep(budget) {
    if (!planetJob) return;
    const t0 = performance.now();
    do { if (planetJob.next().done) { planetJob = null; return; } } while (performance.now() - t0 < budget);
  }
  function planetFinish() { while (planetJob) planetStep(1e9); }
  function* buildPlanetGen(vi, winterPreset) {
    teardownPlanet();
    const seed = (Math.random() * 4294967296) >>> 0, bi = makeBiome(winterPreset, seed), r = mulberry(seed ^ 0xabc);
    const ns = seed & 0xffff;
    planet.bi = bi; planet.vi = vi; planet.trackAng = r() * TAU; planet.ehMul = bi.ehMul;
    const amp = bi.amp;
    const H = (x, z) => {
      const d = segD(x, z), flat = smooth(9, 28, d);
      let h = bi.dunes ? (Math.sin(x * 0.045 + fbmz(x * 0.01, z * 0.01, ns) * 6) * 0.5 + 0.5) * amp + (fbmz(x * 0.02, z * 0.02, ns + 5) - 0.5) * amp
        : (fbmz(x * 0.013, z * 0.013, ns) - 0.47) * amp * 2.4 + (fbmz(x * 0.05, z * 0.05, ns + 9) - 0.5) * amp * 0.35;
      h += smooth(55, 120, Math.hypot(x, z - 7)) * amp * 1.2;
      h *= flat;
      for (const [bx, bz, br] of basins) { const q = ((x - bx) * (x - bx) + (z - bz) * (z - bz)) / (br * br); if (q < 4) h -= 3.2 * Math.exp(-q * 1.6); }
      return h;
    };
    // лава / кислота: котловины-озёра у края поляны (видны с поляны), огни — над ними
    const basins = [];
    if (bi.hazard !== 'none') for (let i = 0, a0 = r() * TAU; i < 4; i++) { const a = a0 + i * TAU / 4 + (r() - 0.5) * 0.8, d = 24 + r() * 16; basins.push([Math.cos(a) * d, 7 + Math.sin(a) * d, 5 + r() * 4]); }
    planet.H = H;
    planet.poolY = bi.hazard === 'none' ? -99 : -1.1;
    // геометрия копится не в одном растущем массиве (его рост на миллионах чисел — это копирование на 5–10 мс и сборка мусора), а в
    // маленьких кусках: новый кусок после каждой паузы; между кусками геометрия сцены пишется, куда писалась
    const chunks = [[]]; let arr = chunks[0]; const prev = cur; cur = arr;
    const pause = function* () { cur = prev; yield; arr = []; chunks.push(arr); cur = arr; };
    const g0 = hx(bi.ground[0]), g1 = hx(bi.ground[1]), pc = hx(bi.path);
    // рельеф 128×128 клеток по 2 м, центр — (0, 7)
    const N = 128, S = 2, X0 = -128, Z0 = -121;
    const hv = new Float32Array((N + 1) * (N + 1));
    for (let j = 0; j <= N; j++) { for (let i = 0; i <= N; i++) hv[j * (N + 1) + i] = H(X0 + i * S, Z0 + j * S); if (j % 8 === 7) yield* pause(); }
    const HV = (i, j) => hv[clamp(j, 0, N) * (N + 1) + clamp(i, 0, N)];
    const vtx = (i, j) => {
      const x = X0 + i * S, z = Z0 + j * S, y = HV(i, j);
      const nx = HV(i - 1, j) - HV(i + 1, j), nz = HV(i, j - 1) - HV(i, j + 1), l = Math.hypot(nx, 2 * S, nz);
      const n = [nx / l, 2 * S / l, nz / l];
      const m = clamp(0.5 + (fbmz(x * 0.06, z * 0.06, ns + 3) - 0.5) * 1.6 + (1 - n[1]) * 2.2, 0, 1);
      let c = [g0[0] + (g1[0] - g0[0]) * m, g0[1] + (g1[1] - g0[1]) * m, g0[2] + (g1[2] - g0[2]) * m];
      const pw = smooth(2.6, 1.2, Math.abs(x + Math.sin(z * 0.35) * 0.4)) * (z > 3 && z < 15 ? 1 : 0);
      c = c.map((v, k) => v + (pc[k] - v) * pw);
      return [[x, y, PZ + z], n, [x, z], c];
    };
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const q = [vtx(i, j), vtx(i + 1, j), vtx(i + 1, j + 1), vtx(i, j + 1)];
        for (const k of [0, 1, 2, 0, 2, 3]) push(q[k][0], q[k][1], q[k][2], q[k][3], M.TERR);
      }
      yield* pause();
    }
    // лава / кислота: плоскость в низинах
    if (planet.poolY > -50) { const pcC = bi.hazard === 'lava' ? [1, 0.36, 0.06] : [0.6, 1, 0.23]; B(X0, planet.poolY - 0.05, PZ + Z0, X0 + N * S, planet.poolY, PZ + Z0 + N * S, M.POOL, pcC); }
    // дальние хребты: кольцо r 160…240, цвет — к туману
    { const g1d = hx(bi.ground[1]), fa = hx(bi.far[0]).map((v, k) => v * 0.35 + g1d[k] * 0.35), fb = hx(bi.far[1]).map((v, k) => v * 0.3 + g1d[k] * 0.3), SEG = 96;
      const R3 = [[150, -4, fa], [205, 0, fb], [250, -10, fa]];
      for (let s = 0; s < SEG; s++) {
        const a0 = s / SEG * TAU, a1 = (s + 1) / SEG * TAU;
        const pk = (a) => 28 + 45 * fbmz(Math.cos(a) * 3 + 5, Math.sin(a) * 3 + 5, ns + 21, 3);
        const P = (k, a) => { const [rr, yy] = R3[k]; return [Math.cos(a) * rr, k === 1 ? pk(a) : yy, PZ + 7 + Math.sin(a) * rr]; };
        for (let k = 0; k < 2; k++) {
          const q = [P(k, a0), P(k + 1, a0), P(k + 1, a1), P(k, a1)];
          const n = [-Math.cos((a0 + a1) / 2) * (k ? -1 : 1) * 0.6, 0.8, -Math.sin((a0 + a1) / 2) * (k ? -1 : 1) * 0.6];
          for (const t of [0, 1, 2, 0, 2, 3]) push(q[t], n, [q[t][0], q[t][2]], t === 1 || t === 2 ? (k ? fa : fb) : (k ? fb : fa), M.TERR);
        }
      }
    }
    // небо: купол r 420 (шейдер считает цвет по направлению взгляда)
    { const RS = 420, NA = 32, NB = 10;
      for (let b = 0; b < NB; b++) for (let a = 0; a < NA; a++) {
        const P = (bb, aa) => { const el = -0.25 + (bb / NB) * (Math.PI / 2 + 0.25), az = aa / NA * TAU; return [Math.cos(el) * Math.cos(az) * RS, Math.sin(el) * RS, PZ + 7 + Math.cos(el) * Math.sin(az) * RS]; };
        const q = [P(b, a), P(b + 1, a), P(b + 1, a + 1), P(b, a + 1)];
        for (const t of [0, 1, 2, 0, 2, 3]) push(q[t], [0, -1, 0], [0, 0], [0, 0, 0], M.SKY);
      }
    }
    yield* pause();
    planet.colStart = colliders.length;
    const stoneC = hx(bi.winter ? '#6d7088' : bi.hazard === 'lava' ? '#3a302c' : '#77716a');
    // помост врат (верх 1.0 = низ проёма) и ступени, снег на верхних гранях зимой
    B(-3.4, -1.5, PZ - 1.6, 3.4, 1.0, PZ + 2.6, M.CONC, stoneC, { solid: true });
    B(-2.6, -1.5, PZ + 2.6, 2.6, 0.66, PZ + 3.3, M.CONC, stoneC);
    B(-2.6, -1.5, PZ + 3.3, 2.6, 0.33, PZ + 4.0, M.CONC, stoneC);
    colliders.push({ x0: -2.6, z0: PZ + 2.6, x1: 2.6, z1: PZ + 4.9, y1: 1.0, ramp: [PZ + 2.9, 1.0, PZ + 4.9, 0] });   // ступени — для ног наклонная по их кромкам
    if (bi.winter) { B(-3.4, 1.0, PZ - 1.6, 3.4, 1.012, PZ + 2.6, M.TERR, hx(bi.ground[0])); B(-2.6, 0.66, PZ + 2.602, 2.6, 0.672, PZ + 3.3, M.TERR, hx(bi.ground[0])); B(-2.6, 0.33, PZ + 3.302, 2.6, 0.342, PZ + 4.0, M.TERR, hx(bi.ground[0])); }   // торцы снега не в плоскости подступёнка (мерцали)
    colliders.push({ x0: -3.45, z0: PZ - 0.45, x1: -2.3, z1: PZ + 0.45, y1: 13 }, { x0: 2.3, z0: PZ - 0.45, x1: 3.45, z1: PZ + 0.45, y1: 13 });
    colliders.push({ x0: -2.3, z0: PZ - 0.75, x1: 2.3, z1: PZ - 0.45, y1: 13 });                    // за горизонт сзади не зайти
    // DHD (−4.5, 0, 5.5): тумба, купол с двумя кольцами клавиш, красный центр
    { const cx = -4.5, cz = PZ + 5.5, sc = hx('#5a5550');
      LATHE([cx, 0, cz], 'y', [[0.5, -0.4], [0.5, 0.15], [0.34, 0.25], [0.26, 0.8], [0.48, 0.95], [0.56, 1.0]], 10, M.CONC, sc);
      LATHE([cx, 1.0, cz], 'y', [[0.56, 0], [0.5, 0.08], [0.32, 0.17], [0.12, 0.2], [0, 0.2]], 14, M.METAL, hx('#6b6158'));
      for (const [rr, n, yy] of [[0.44, 19, 1.07], [0.27, 19, 1.15]]) for (let i = 0; i < n; i++) { const a = i / n * TAU; B(cx + Math.cos(a) * rr - 0.035, yy, cz + Math.sin(a) * rr - 0.035, cx + Math.cos(a) * rr + 0.035, yy + 0.035, cz + Math.sin(a) * rr + 0.035, M.METAL, hx('#8a7d6c')); }
      LATHE([cx, 1.19, cz], 'y', [[0.12, 0], [0.1, 0.05], [0.05, 0.09], [0, 0.1]], 10, M.EMIT, [0.42, 0.05, 0.03]);
      colliders.push({ x0: cx - 0.5, z0: cz - 0.5, x1: cx + 0.5, z1: cz + 0.5, y1: 1.3 });
      planet.inter.push(addInter([cx - 0.6, 0, cz - 0.6], [cx + 0.6, 1.4, cz + 0.6], 'dhd'));
    }
    // пьедестал (0, 0, 14) с диском видео
    { const cz = PZ + 14;
      LATHE([0, 0, cz], 'y', [[0.55, -0.4], [0.55, 0.14], [0.36, 0.22], [0.28, 0.92], [0.44, 0.99], [0.46, 1.1], [0, 1.1]], 12, M.CONC, stoneC);
      colliders.push({ x0: -0.45, z0: cz - 0.45, x1: 0.45, z1: cz + 0.45, y1: 1.1 });
      pedL.pos = [0, 2.6, cz]; pedL.k = bi.night ? 1.4 : 0.6;
      const ex = exhibits[vi];
      if (ex && (ex.where === 'away' || ex.where === 'stand')) {
        ex.where = 'stand'; ex.home = 'stand'; ex.disc = m4.chain(m4.T(0, 1.104, cz), m4.ry(0.6), m4.S(0.15)); planet.pedEx = ex;
        planet.inter.push(addInter([-0.32, 1.0, cz - 0.32], [0.32, 1.3, cz + 0.32], 'exhibit', ex));
      }
    }
    // растительность и камни
    const placed = [];
    const freeAt = (x, z, rr) => segD(x, z) > 10 + rr && Math.hypot(x + 4.5, z - 5.5) > 3 && H(x, z) > planet.poolY + 0.4;
    const leafA = hx(bi.leaf[0]), leafB = hx(bi.leaf[1]), trunkC = hx(bi.trunk);
    let tries = 0;
    while (placed.length < bi.vegN && tries++ < bi.vegN * 12) {
      if (tries % 16 === 0) yield* pause();
      const a = r() * TAU, d = 14 + Math.pow(r(), 0.8) * 110, x = Math.cos(a) * d, z = 7 + Math.sin(a) * d;
      if (!freeAt(x, z, 1) || (d > 45 && r() < 0.45)) continue;
      placed.push([x, z]);
      if (placed.length % 3 === 0) yield* pause();
      const y = H(x, z) - 0.15, mix = r(), lc = leafA.map((v, k) => v + (leafB[k] - v) * mix);
      if (bi.veg === 'spruce') {
        const ht = 8 + Math.min(14, -Math.log(1 - r() * 0.95) * 4.5), nt = d > 70 ? 4 : 5 + Math.floor(r() * 3), rb = ht * (0.2 + 0.06 * r());
        LATHE([x, y, PZ + z], 'y', [[0.22, 0], [0.16, ht * 0.35]], 6, M.WOOD, trunkC);
        for (let k = 0; k < nt; k++) {
          const f = k / nt, y0 = ht * (0.18 + 0.78 * f), rr = rb * (1 - f * 0.82), hh = ht * (0.3 - 0.1 * f);
          LATHE([x, y + y0, PZ + z], 'y', [[rr, 0], [rr * 0.55, hh * 0.45], [0, hh]], 8, M.LEAF, lc);
        }
      } else if (bi.veg === 'broad') {
        const ht = 6 + r() * 6;
        LATHE([x, y, PZ + z], 'y', [[0.3, 0], [0.2, ht * 0.6]], 6, M.WOOD, trunkC);
        for (let k = 0; k < 3; k++) { const ox = (r() - 0.5) * 2.4, oz = (r() - 0.5) * 2.4, rr = 1.8 + r() * 1.4, yc = y + ht * (0.6 + 0.15 * k);
          LATHE([x + ox, yc - rr, PZ + z + oz], 'y', [[0, 0], [rr * 0.7, rr * 0.25], [rr, rr * 0.9], [rr * 0.75, rr * 1.5], [0, rr * 1.9]], 8, M.LEAF, lc); }
      } else if (bi.veg === 'dead') {
        const ht = 4 + r() * 6, cc = hx(bi.hazard === 'acid' ? '#3a3a2c' : '#1c1714');
        LATHE([x, y, PZ + z], 'y', [[0.25, 0], [0.08, ht]], 6, M.WOOD, cc);
        for (let k = 0; k < 4; k++) { const yy = y + ht * (0.4 + 0.15 * k), aa = r() * TAU, l = 1 + r() * 1.6; BEAM([x, yy, PZ + z], [x + Math.cos(aa) * l, yy + 0.5 + r(), PZ + z + Math.sin(aa) * l], 0.08, 0.08, M.WOOD, cc); }
      } else if (bi.veg === 'cactus') {
        const ht = 2 + r() * 3, cc = hx('#4d6b35');
        LATHE([x, y, PZ + z], 'y', [[0.32, 0], [0.3, ht], [0.15, ht + 0.2], [0, ht + 0.25]], 8, M.LEAF, cc);
        for (const s of [-1, 1]) if (r() < 0.7) { const yy = y + ht * (0.35 + 0.3 * r()); BEAM([x, yy, PZ + z], [x + s * 0.8, yy, PZ + z], 0.3, 0.3, M.LEAF, cc); BEAM([x + s * 0.8, yy - 0.15, PZ + z], [x + s * 0.8, yy + 1.2, PZ + z], 0.28, 0.28, M.LEAF, cc); }
      }
      if (d < 75) colliders.push({ x0: x - 0.35, z0: PZ + z - 0.35, x1: x + 0.35, z1: PZ + z + 0.35, y1: 40 });
    }
    const rk = hx(bi.rockC);
    for (let i = 0; i < bi.rocks; i++) {
      if (i % 6 === 5) yield* pause();
      const a = r() * TAU, d = 12 + r() * 60, x = Math.cos(a) * d, z = 7 + Math.sin(a) * d; if (!freeAt(x, z, 1.5)) continue;
      const s = 0.4 + Math.pow(r(), 2) * 1.3, yaw = r() * TAU, tl = (r() - 0.5) * 0.9;
      const ex = [Math.cos(yaw), 0, Math.sin(yaw)], ez0 = [-Math.sin(yaw), 0, Math.cos(yaw)];
      const ey = norm3([Math.sin(tl) * ez0[0], Math.cos(tl), Math.sin(tl) * ez0[2]]), ez = norm3(cross3(ex, ey));
      const c = rk.map((v) => v * (0.8 + 0.4 * r()));
      OBOX([x, H(x, z) + s * 0.3, PZ + z], ex, ey, ez, s * (0.8 + 0.5 * r()), s * 0.6, s * (0.7 + 0.5 * r()), M.CONC, c);
      if (bi.winter) OBOX([x, H(x, z) + s * 0.3 + s * 0.6 * 0.98, PZ + z], ex, ey, ez, s * 0.75, s * 0.06, s * 0.65, M.TERR, hx(bi.ground[0]));
      if (s > 0.9 && d < 75) colliders.push({ x0: x - s * 0.8, z0: PZ + z - s * 0.8, x1: x + s * 0.8, z1: PZ + z + s * 0.8, y1: H(x, z) + s * 0.9 });
    }
    // огни луж (лава/кислота): в самых низких точках у поляны
    poolLs.forEach((L) => { L.k = 0; });
    if (planet.poolY > -50) {
      basins.forEach(([x, z], i) => { const L = poolLs[i]; L.pos = [x, planet.poolY + 2.5, PZ + z]; L.col = bi.hazard === 'lava' ? [1, 0.42, 0.12] : [0.55, 1, 0.3]; L.k = 9; });
    }
    cur = prev;
    yield;
    let total = 0; for (const c of chunks) total += c.length;
    const packed = new Float32Array(total);                              // в типизированный массив — тоже кусками (весь сразу — 15 мс)
    yield;
    { let o = 0, n = 0; for (const c of chunks) { packed.set(c, o); o += c.length; n += c.length; if (n > 200000) { n = 0; yield; } } }
    yield;
    // в видеопамять — тоже частями (18 МБ одним bufferData — кадр на 10 мс): место выделяется сразу, данные доливаются по ~1.5 МБ
    const g = mkVao(new Float32Array(0), gl.STATIC_DRAW); g.count = 0; planet.g = g;   // planet.g — сразу: если сборку бросят, teardownPlanet удалит буфер
    gl.bindBuffer(gl.ARRAY_BUFFER, g.vbo); gl.bufferData(gl.ARRAY_BUFFER, packed.byteLength, gl.STATIC_DRAW);
    yield;
    for (let o = 0; o < total; o += 384000) { gl.bindBuffer(gl.ARRAY_BUFFER, g.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, o * 4, packed, o, Math.min(384000, total - o)); yield; }
    g.count = total / 12;
    // солнце/луна
    const sd = norm3(bi.sunDir); sunL.pos = [sd[0] * 800, sd[1] * 800, PZ + sd[2] * 800]; sunL.col = hx(bi.sunC).map((v) => Math.pow(v, 2.2));
    { const d0 = 800, x0 = d0 / 1600, f0 = Math.pow(1 - Math.pow(x0, 4), 2); sunL.k = bi.sunI * (d0 * d0 + 1) / f0; }
    // осадки
    planet.prec = bi.prec ? makePrecip(bi) : null;
    planet.built = true; crtDirty = true;
  }
  function teardownPlanet() {
    if (!planet.built) return;
    if (planet.g) { gl.deleteBuffer(planet.g.vbo); gl.deleteVertexArray(planet.g.vao); planet.g = null; }
    if (planet.colStart >= 0) colliders.splice(planet.colStart); planet.colStart = -1;
    for (const it of planet.inter) { const k = inter.indexOf(it); if (k >= 0) inter.splice(k, 1); } planet.inter = [];
    for (const ex of exhibits) {
      if (ex.home === 'stand') { if (ex.where === 'stand') ex.where = 'away'; delete ex.home; }
      if (ex.where === 'world' && ex.ph && ex.ph.p[2] < -200) { dropPhys(ex); ex.where = 'away'; }
    }
    planet.pedEx = null; sunL.k = 0; pedL.k = 0; poolLs.forEach((L) => { L.k = 0; });
    if (planet.prec) { gl.deleteBuffer(planet.prec.g.vbo); gl.deleteVertexArray(planet.prec.g.vao); planet.prec = null; }
    planet.built = false;
  }

  // ---------- осадки: снег / дождь / пепел — частицы в коробке 34 м вокруг камеры (CPU → динамический буфер)
  function makePrecip(bi) {
    const n = bi.precN, r = mulberry(99), P = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) P.set([r() * 34, r() * 22, r() * 34, r()], i * 4);
    const buf = new Float32Array(n * 6 * 12);
    return { n, P, buf, g: mkVao(buf, gl.DYNAMIC_DRAW), kind: bi.prec, col: bi.precC.map((v) => v * (bi.night ? 0.3 : 0.9)) };
  }
  function drawPrecip(drawProp, t) {
    const pr = planet.prec, B4 = 34, HY = 22, buf = pr.buf, snow = pr.kind === 'snow', ash = pr.kind === 'ash';
    const fall = snow ? 1.1 : ash ? 0.6 : 9, yaw = cam.yaw, rx = -Math.cos(yaw), rz = Math.sin(yaw);
    const cp = Math.cos(cam.pitch), fw = [Math.sin(yaw) * cp, Math.sin(cam.pitch), Math.cos(yaw) * cp];
    const up = cross3([rx, 0, rz], fw);
    const s = snow ? 0.02 : ash ? 0.02 : 0.01, len = snow || ash ? s : 0.45;
    const c = pr.col, ex = cam.x - B4 / 2, ez = cam.z - B4 / 2, ey = cam.feet - 6;
    let o = 0;
    for (let i = 0; i < pr.n; i++) {
      const b = i * 4, ph = pr.P[b + 3] * 6.28;
      const x = ex + mod(pr.P[b] + (snow ? Math.sin(t * 0.7 + ph) * 0.6 + t * 0.3 : t * 0.8) - ex, B4);
      const z = ez + mod(pr.P[b + 2] + (snow ? Math.cos(t * 0.6 + ph) * 0.6 : t * 0.3) - ez, B4);
      const y = ey + mod(pr.P[b + 1] - t * fall * (0.8 + 0.4 * pr.P[b + 3]) - ey, HY);
      let a, bb, cc, d;
      if ((x - cam.x) * (x - cam.x) + (z - cam.z) * (z - cam.z) < 1.2) { for (let q = 0; q < 72; q++) buf[o + q] = 0; o += 72; continue; }   // у самых глаз не рисуем
      if (snow || ash) { const ux = up[0] * s, uy = up[1] * s, uz = up[2] * s; a = [x - rx * s - ux, y - uy, z - rz * s - uz]; bb = [x + rx * s - ux, y - uy, z + rz * s - uz]; cc = [x + rx * s + ux, y + uy, z + rz * s + uz]; d = [x - rx * s + ux, y + uy, z - rz * s + uz]; }
      else { a = [x - rx * s, y, z - rz * s]; bb = [x + rx * s, y, z + rz * s]; cc = [x + rx * s, y + len, z + rz * s]; d = [x - rx * s, y + len, z - rz * s]; }
      for (const v of [a, bb, cc, a, cc, d]) { buf[o] = v[0]; buf[o + 1] = v[1]; buf[o + 2] = v[2]; buf[o + 3] = 0; buf[o + 4] = 1; buf[o + 5] = 0; buf[o + 6] = 0; buf[o + 7] = 0; buf[o + 8] = c[0]; buf[o + 9] = c[1]; buf[o + 10] = c[2]; buf[o + 11] = M.PREC; o += 12; }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, pr.g.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf);
    gl.bindVertexArray(pr.g.vao); drawProp(m4.id(), 0, pr.n * 6);
  }

  // ---------- униформы кадра: туман/эмбиент/небо планеты (в SGC и кинозале тумана нет)
  function gateUniforms(fogD, fogC) {
    const onPl = cam.z < -200 && planet.built, bi = planet.bi;
    gl.uniform1f(uM('uFogD'), onPl ? bi.fogD : fogD); gl.uniform3fv(uM('uFogC'), onPl ? lhx(bi.fogC) : fogC);
    gl.uniform1f(uM('uFogH'), onPl ? bi.fogH : 0);
    gl.uniform1f(uM('uEHk'), 0);
    if (!bi) return;
    const k = bi.ambK;
    gl.uniform3fv(uM('uAmbPl'), lhx(bi.ambS).map((v) => v * k)); gl.uniform3fv(uM('uAmbPlG'), lhx(bi.ambG).map((v) => v * k * 0.6));
    gl.uniform3fv(uM('uSkyZ'), lhx(bi.skyZ)); gl.uniform3fv(uM('uSkyH'), lhx(bi.skyH));
    gl.uniform3fv(uM('uSunD'), norm3(bi.sunDir)); gl.uniform3fv(uM('uSunC'), lhx(bi.sunC)); gl.uniform1f(uM('uStars'), bi.stars);
    gl.uniform1f(uM('uSnowCap'), bi.snowCap); gl.uniform3fv(uM('uSnowC'), lhx(bi.snowC));
    gl.uniform3fv(uM('uPoolC'), bi.hazard === 'lava' ? [2.2, 0.55, 0.08] : [0.7, 1.6, 0.25]);
  }

  // ---------- переход через червоточину (asked 2026-12-12: импульс сохраняется, быстрый влёт — короче тоннель):
  // тоннель 3 с при обычной скорости (≤ 6.5 м/с); быстрее — обратно пропорционально скорости влёта (13 м/с → 1.5 с, не короче 1 с).
  // На той стороне игрок выходит из горизонта с ТОЙ ЖЕ скоростью и взглядом, повёрнутыми на 180° вокруг вертикали (вошёл лицом —
  // вышел лицом от врат); управление возвращается сразу, белая вспышка (DOM-слой поверх канваса) гаснет за 0.7 с
  let travel = null, emerge = null;
  const TUN_D = 3.0, TUN_V0 = 6.5, TUN_MIN = 1.0, EMG_D = 0.7;
  const flashEl = document.createElement('div');
  flashEl.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse at 50% 50%,#f4f9ff 0%,#cfe2ff 45%,#8fb6f0 100%)';
  (canvas.parentElement || document.body).appendChild(flashEl);
  undo.push(() => flashEl.remove());
  // Прогрев вспышки: первый показ наложения с градиентом браузер отрисовывал ~100 мс — рывок сразу по прибытии (замер: со скрытой
  // вспышкой рывка нет). Крошечный двойник (4×4 px, тот же градиент) гаснет за первые кадры сцены — браузер готовит всё нужное заранее
  { const w = document.createElement('div'); w.style.cssText = flashEl.style.cssText + ';inset:auto;left:0;top:0;width:4px;height:4px;opacity:1';
    flashEl.parentElement.appendChild(w); let k = 0; undo.push(() => w.remove());
    const f = () => { k++; w.style.opacity = String(Math.max(0, 1 - k / 12).toFixed(3)); if (k < 14 && w.isConnected) requestAnimationFrame(f); else w.remove(); };
    requestAnimationFrame(f); }
  const pTun = program(`#version 300 es
out vec2 vUv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); vUv=p; gl_Position=vec4(p*2.-1.,0.,1.); }`, `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform float uT; uniform float uZ; uniform float uK; uniform float uF; uniform vec2 uRes;
${NOISE}
// шум по полному кругу (а — 0..1): шов склеен смешением на последних 20 % — узор НЕ зеркален (раньше был abs(atan) — две одинаковые половины)
float cyl(float a,float fa,vec2 off){ float v=fbm(vec2(a*fa,0.)+off); if(a>0.8) v=mix(v,fbm(vec2((a-1.)*fa,0.)+off),smoothstep(0.8,1.,a)); return v; }
void main(){
  vec2 q=(vUv-0.5)*vec2(uRes.x/uRes.y,1.)*2.;
  q+=vec2(sin(uT*1.6)*0.22,cos(uT*1.2)*0.16)*(1.-min(length(q),1.)*0.6);
  float r=length(q);
  float z=0.6/max(r,0.03)+uZ;
  float a=fract(atan(q.y,q.x)/6.28318+0.5+z*0.035+uT*0.03);      // стенки закручены по спирали
  float s=cyl(a,10.,vec2(0.,z*0.45));
  float s2=cyl(a,18.,vec2(s*1.5,z*0.9-s));
  vec3 c=mix(vec3(0.02,0.08,0.35),vec3(0.3,0.62,1.),s2);
  c+=vec3(0.75,0.88,1.)*pow(s2,5.)*1.4;
  c*=smoothstep(0.02,0.4,r)*0.8+0.2;
  c+=vec3(0.55,0.75,1.)*exp(-r*5.)*0.5;
  c*=uK;
  c=(c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14);
  o=vec4(mix(pow(clamp(c,0.,1.),vec3(1./2.2)),vec3(0.957,0.976,1.),uF),1.);
}`), uT = uni(pTun);
  function startTravel(dir) {
    const v = Math.hypot(pm.vx, pm.vz), D = clamp(TUN_D * TUN_V0 / Math.max(v, 0.01), TUN_MIN, TUN_D);
    travel = { t: 0, dir, t0: -1, D, v, vx: pm.vx, vz: pm.vz, vy: pm.vy, x: cam.x, feet: cam.feet, yaw: cam.yaw, pitch: cam.pitch };
    emerge = null; sfx.travel(D); if (st.comp) st.comp = false;      // клавиши НЕ сбрасываем: держите W — на той стороне бег продолжится
  }
  function travelRender(t) {
    if (!travel) return false;
    if (travel.t0 < 0) travel.t0 = t;
    travel.t = t - travel.t0;
    const T = travel.t, D = travel.D;
    if (T >= D) {
      const tr = travel, zp = tr.dir === 'out' ? PZ : GC[2]; travel = null;
      let vx = -tr.vx, vz = -tr.vz; if (vz < 2.5) vz = 2.5;            // наружу из врат — не медленнее шага (иначе встанешь вплотную к горизонту)
      let yaw = tr.yaw + Math.PI; yaw -= Math.round(yaw / TAU) * TAU;
      cam.x = clamp(-tr.x, -2.1, 2.1); cam.z = zp + 0.3; cam.feet = Math.max(1.0, tr.feet); cam.yaw = yaw; cam.pitch = tr.pitch; cam.vy = tr.vy; cam.step = 0;
      pm.x = pm.px = cam.x; pm.z = pm.pz = cam.z; pm.feet = pm.pfeet = cam.feet; pm.vx = vx; pm.vz = vz; pm.vy = tr.vy; pm.acc = 0;
      pm.ground = cam.feet <= pmFloor(cam.x, cam.z, cam.feet + 0.01) + 0.01; pm.out = [cam.x, cam.z, cam.feet];
      emerge = { t: 0 }; crtDirty = true;
      flashEl.style.opacity = '1';
      return false;
    }
    size();
    const W = canvas.width, H = canvas.height;
    const [RW, RH] = pfxBegin(W, H); gl.viewport(0, 0, RW, RH);
    gl.disable(gl.DEPTH_TEST); gl.useProgram(pTun); gl.bindVertexArray(vaoPfx);
    gl.uniform1f(uT('uT'), T); gl.uniform1f(uT('uZ'), T * 7 * TUN_D / D); gl.uniform1f(uT('uK'), smooth(0, Math.min(0.3, D * 0.15), T)); gl.uniform1f(uT('uF'), smooth(D - Math.min(0.45, D * 0.25), D, T)); gl.uniform2f(uT('uRes'), RW, RH);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST); gl.useProgram(pMain);
    pfxEnd(W, H);
    hlUpdate(null, m4.id());
    return true;
  }

  // ---------- обновление: удержание камеры (компьютер / тоннель), переходы через горизонт, граница планеты
  function gateHold(dt) {
    if (travel) { moving = false; return true; }
    if (emerge) {                                                         // выход из горизонта: игрок уже движется сам (импульс), вспышка гаснет
      emerge.t += Math.min(dt, 0.05); const u = Math.min(1, emerge.t / EMG_D);
      flashEl.style.opacity = String((1 - smooth(0, 1, u)).toFixed(3));
      if (u >= 1) { emerge = null; flashEl.style.opacity = '0'; }
    }
    if (st.comp) { cam.x = 0; cam.z = COMP_Z; cam.feet = 4.25 - EYE; cam.step = 0; cam.vy = 0; moving = false; return true; }
    return false;
  }
  let irisSaid = -10;
  function gateAfterMove(px, pz) {
    const onPl = cam.z < -200;
    if (!onPl && G.st === 'open' && G.iris < 0.97 && Math.abs(cam.x) < 2.4 && cam.z < GC[2] + 1.1 && cam.feet > 0.75 && performance.now() / 1000 - irisSaid > 4) {
      irisSaid = performance.now() / 1000; say('Ирис закрыт — откройте его кнопкой «ИРИС» на пульте в контрольной', 3.5);
    }
    if (G.st === 'open' && !travel && (onPl || G.iris > 0.97) && Math.abs(cam.x) < 2.25 && cam.feet > 0.75 && cam.feet < 2) {
      if (!onPl && pz >= GC[2] + 0.2 && cam.z < GC[2] + 0.2) startTravel('out');
      else if (onPl && pz >= PZ + 0.25 && cam.z < PZ + 0.25) startTravel('home');
    }
    if (onPl) {                                                         // граница мира на планете: круг r 70 вокруг поляны
      const dx = cam.x, dz = cam.z - (PZ + 7), d = Math.hypot(dx, dz), RM = 70;
      if (d > RM) { const k = RM / d; cam.x = dx * k; cam.z = PZ + 7 + dz * k; pm.x = pm.px = cam.x; pm.z = pm.pz = cam.z; const vn = (pm.vx * dx + pm.vz * dz) / d; if (vn > 0) { pm.vx -= vn * dx / d; pm.vz -= vn * dz / d; } pm.out = [cam.x, cam.z, cam.feet]; }
    }
  }

  // ---------- главный компьютер: сесть (E), W/S или колесо — выбор адреса, E — встать. Набора и ириса в компьютере НЕТ (asked 2026-12-12):
  // это физические кнопки на пульте перед ним — красная «НАБОР» (набрать выбранный адрес / прервать / отключить врата) и «ИРИС»
  const COMP_Z = 21.95;
  function compEnter() { st.comp = true; cam.yaw = Math.PI; cam.pitch = -0.04; keys.clear(); crtDirty = true; }
  function compLeave() { st.comp = false; cam.x = 0; cam.z = 22.35; cam.feet = 3.215; cam.step = 0; cam.vy = 0; crtDirty = true; }
  function compSel(d) { if (G.st !== 'idle' || !vids.length) return; G.sel = mod(G.sel + d, Math.min(vids.length, NV)); crtDirty = true; audio.click(); }
  let lastWheel = 0;
  function compScroll(d) { const now = performance.now(); if (now - lastWheel < 90) return; lastWheel = now; compSel(d); }
  function compDial() { say(G.st === 'idle' ? 'Адрес выбран. Набор — красная кнопка «НАБОР» на пульте (E — встать)' : 'Врата и ирис — кнопками на пульте (E — встать)', 3.5); }
  const btn = { dT: -9, iT: -9 };                                     // моменты нажатий — для хода колпачков (drawGate)
  function btnDial() {                                                // красная кнопка: набрать выбранный адрес / прервать набор / отключить врата
    btn.dT = performance.now() / 1000; audio.click();
    if (G.st === 'idle') { if (!startDial(G.sel)) say('Нет адреса: выберите видео на главном компьютере', 3); }
    else if (G.st === 'dial' || G.st === 'open') disconnect();
  }
  function btnIris() { btn.iT = performance.now() / 1000; audio.click(); setIris(G.irisTo === 0); G.irisAuto = false; }
  const btnHint = (kind) => kind === 'giris' ? (G.irisTo ? 'E — закрыть ирис' : 'E — открыть ирис')
    : G.st === 'idle' ? (vids[G.sel] ? `E — набрать адрес · «${short(vids[G.sel].title, 40)}»` : 'Нет адреса — выберите видео на главном компьютере')
    : G.st === 'dial' ? 'E — прервать набор' : G.st === 'open' ? 'E — отключить врата' : 'Врата переключаются…';
  function compKey(code) {
    if (code === 'KeyW' || code === 'ArrowUp') { compSel(-1); return true; }
    if (code === 'KeyS' || code === 'ArrowDown') { compSel(1); return true; }
    if (code === 'Space' || code === 'Enter') { compDial(); return true; }
    return code !== 'KeyE';
  }

  // ---------- экраны главного компьютера (голубой CRT): слева — список адресов, справа — схема врат и выбранное видео
  let crtDirty = true, crtT = 0, crtVids = null;
  const CY = '#3ee6ff', CYD = '#0f6f80', CYT = '#c8f7ff', CBG = '#021418', AMB = '#ffab40';
  const thumbOf = (i) => { const im = imgs[i]; return im && im.complete && im.naturalWidth > 0 ? im : null; };
  function scan() { ctx.fillStyle = 'rgba(0,0,0,.22)'; for (let y = 0; y < 400; y += 3) ctx.fillRect(0, y, TS, 1); }
  function glyphRow(addr, x, y, s, lit, gap = 4) {
    for (let k = 0; k < 7; k++) {
      const on = lit > k, xx = x + k * (s + gap);
      ctx.strokeStyle = on ? AMB : CYD; ctx.lineWidth = 1.5; ctx.strokeRect(xx + 0.5, y + 0.5, s, s);
      drawGlyph(ctx, addr[k], xx + s * 0.12, y + s * 0.12, s * 0.76, on ? AMB : CY, Math.max(1.4, s * 0.08));
    }
  }
  // Заливка экрана в его слой массива текстур — целиком на видеокарте (asked 2026-12-12: стабильный FPS). Прежний upload() после каждой
  // перерисовки заставлял заново строить мип-уровни ВСЕГО массива (десятки слоёв 512²), а сама заливка холста в массив текстур идёт у
  // браузера медленным путём с чтением пикселей обратно (замер: в среднем 8.5 мс, первый раз — 198 мс: кадр-рывок 8 раз в секунду при
  // наборе). Теперь: холст → своя маленькая 2D-текстура (быстрый путь браузера) → её мип-уровни → copyTexSubImage3D в слой, уровень за уровнем
  const crtStage = gl.createTexture(), crtFbo = gl.createFramebuffer();
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, crtStage); gl.texStorage2D(gl.TEXTURE_2D, MIPS, gl.RGBA8, TS, TS); gl.bindTexture(gl.TEXTURE_2D, null);
  undo.push(() => { gl.deleteTexture(crtStage); gl.deleteFramebuffer(crtFbo); });
  function uploadCRT(layer) {
    const prevRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, crtStage);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, crtFbo);
    for (let lv = 0, w = TS; lv < MIPS; lv++, w = Math.max(1, w >> 1)) {
      gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, crtStage, lv);
      gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, lv, 0, 0, layer, 0, 0, w, w);
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prevRead);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  function drawCRT0() {
    ctx.clearRect(0, 0, TS, TS); ctx.fillStyle = CBG; ctx.fillRect(0, 0, TS, 400);
    ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    ctx.fillStyle = CY; ctx.font = '700 22px Consolas, "Courier New", monospace'; ctx.fillText('SGC · КОМПЬЮТЕР НАБОРА', 14, 10);
    ctx.fillStyle = CYD; ctx.fillRect(14, 38, 484, 2);
    const n = Math.min(vids.length, NV), ROWS = 5, RH = 62, top = 46;
    if (!n) { ctx.fillStyle = CYT; ctx.font = '500 18px Consolas, monospace'; ctx.fillText('НЕТ АДРЕСОВ: ЛЕНТА ПУСТА', 14, 70); }
    const first = clamp(G.sel - 2, 0, Math.max(0, n - ROWS));
    for (let r = 0; r < ROWS && first + r < n; r++) {
      const i = first + r, v = vids[i], y = top + r * RH, sel = i === G.sel;
      if (sel) { ctx.fillStyle = 'rgba(62,230,255,.16)'; ctx.fillRect(8, y, 496, RH - 4); ctx.strokeStyle = CY; ctx.lineWidth = 2; ctx.strokeRect(9, y + 1, 494, RH - 6); }
      const im = thumbOf(i);
      if (im) { const nw = im.naturalWidth, nh = im.naturalHeight, sh = Math.min(nh, nw * 9 / 16); ctx.drawImage(im, 0, (nh - sh) / 2, nw, sh, 14, y + 5, 86, 48); }
      else { ctx.fillStyle = '#06303a'; ctx.fillRect(14, y + 5, 86, 48); }
      ctx.fillStyle = sel ? '#ffffff' : CYT; ctx.font = '500 15px Consolas, "Courier New", monospace';
      const tl = wrap(v.title, 386, 1); ctx.fillText(tl[0] || '', 110, y + 4);
      glyphRow(addrOf(v.id), 110, y + 26, 26, G.st !== 'idle' && G.vi === i ? (G.st === 'dial' ? G.k - 1 : 7) : 0, 6);
      ctx.fillStyle = CYD; ctx.font = '500 13px Consolas, monospace'; ctx.fillText(String(i + 1).padStart(2, '0'), 340, y + 33);
    }
    if (n > ROWS) { ctx.fillStyle = CYD; const h = 300 * ROWS / n, y0 = top + 300 * first / n; ctx.fillRect(500, y0, 4, h); }
    ctx.fillStyle = CYD; ctx.fillRect(14, 358, 484, 2);
    ctx.fillStyle = CY; ctx.font = '600 14px Consolas, "Courier New", monospace';
    ctx.fillText(st.comp ? (G.st === 'idle' ? 'W/S, КОЛЕСО — ВЫБОР АДРЕСА · E — ВСТАТЬ' : G.st === 'dial' ? 'ИДЁТ НАБОР · SHIFT — БЫСТРЕЕ · E — ВСТАТЬ' : 'ВРАТА И ИРИС — КНОПКИ НА ПУЛЬТЕ · E — ВСТАТЬ') : 'E — СЕСТЬ ЗА КОМПЬЮТЕР · ВЫБОР АДРЕСА', 14, 368);
    scan(); uploadCRT(L_CRT0);
  }
  function drawCRT1() {
    ctx.clearRect(0, 0, TS, TS); ctx.fillStyle = CBG; ctx.fillRect(0, 0, TS, 400);
    ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    // схема врат: кольцо, 39 делений, 9 шевронов (горят оранжевым), повёрнутый трек
    const cx = 128, cy = 178, R0 = 104;
    ctx.strokeStyle = CY; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, cy, R0, 0, TAU); ctx.stroke();
    ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, R0 - 26, 0, TAU); ctx.stroke();
    for (let g = 0; g < 39; g++) { const a = -(g / 39 * TAU + G.trackAng); ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * (R0 - 26), cy + Math.sin(a) * (R0 - 26)); ctx.lineTo(cx + Math.cos(a) * (R0 - 4), cy + Math.sin(a) * (R0 - 4)); ctx.strokeStyle = CYD; ctx.stroke(); }
    for (let k = 1; k <= 9; k++) {
      const th = CHEV_DEG[k] * Math.PI / 180, x = cx + Math.sin(th) * (R0 + 6), y = cy - Math.cos(th) * (R0 + 6), on = G.chev[k] > 0.5;
      ctx.save(); ctx.translate(x, y); ctx.rotate(th); ctx.beginPath(); ctx.moveTo(-11, -9); ctx.lineTo(11, -9); ctx.lineTo(0, 8); ctx.closePath();
      ctx.fillStyle = on ? AMB : CBG; ctx.fill(); ctx.strokeStyle = on ? AMB : CY; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    }
    const stTxt = { idle: 'ВРАТА ЗАКРЫТЫ', dial: 'НАБОР', kawoosh: 'ОТКРЫТИЕ', open: 'ВРАТА ОТКРЫТЫ', closing: 'ОТКЛЮЧЕНИЕ' }[G.st];
    ctx.textAlign = 'center'; ctx.fillStyle = G.st === 'open' ? '#ffffff' : CY; ctx.font = '700 15px Consolas, monospace'; ctx.fillText(stTxt, cx, cy - 8);
    ctx.font = '600 13px Consolas, monospace'; ctx.fillStyle = G.irisTo ? CYT : AMB;
    ctx.fillText(G.irisU > 0 && G.irisU < 1 ? (G.irisTo ? 'ИРИС ОТКРЫВАЕТСЯ' : 'ИРИС ЗАКРЫВАЕТСЯ') : G.irisTo ? 'ИРИС ОТКРЫТ' : 'ИРИС ЗАКРЫТ', cx, cy + 12);
    // выбранное / набираемое видео
    const i = G.st === 'idle' ? G.sel : G.vi, v = vids[i];
    ctx.textAlign = 'left';
    if (v) {
      const im = thumbOf(i);
      if (im) { const nw = im.naturalWidth, nh = im.naturalHeight, sh = Math.min(nh, nw * 9 / 16); ctx.drawImage(im, 0, (nh - sh) / 2, nw, sh, 262, 14, 236, 133); }
      ctx.strokeStyle = CY; ctx.lineWidth = 2; ctx.strokeRect(261, 13, 238, 135);
      ctx.fillStyle = CYT; ctx.font = '600 15px Consolas, "Courier New", monospace';
      wrap(v.title, 236, 3).forEach((l, k) => ctx.fillText(l, 262, 156 + k * 19));
      ctx.fillStyle = CYD; ctx.font = '500 13px Consolas, monospace'; ctx.fillText(short(v.ch || '', 30), 262, 216);
      glyphRow(addrOf(v.id), 262, 238, 29, G.st === 'idle' ? 0 : G.st === 'dial' ? G.k - 1 : 7, 5);
    }
    // строка состояния
    ctx.fillStyle = CYD; ctx.fillRect(14, 300, 484, 2);
    ctx.fillStyle = G.st === 'open' ? '#ffffff' : CY; ctx.font = '700 17px Consolas, "Courier New", monospace';
    let s1 = '', s2 = '';
    if (G.st === 'idle') { s1 = 'ГОТОВ К НАБОРУ'; s2 = `АДРЕСОВ В БАЗЕ: ${Math.min(vids.length, NV)} · НАБОР — КРАСНАЯ КНОПКА НА ПУЛЬТЕ`; }
    else if (G.st === 'dial') { s1 = G.sub === 'enc' ? (G.k < 7 ? `ШЕВРОН ${G.k} ЗАКОДИРОВАН` : 'ШЕВРОН 7 ЗАФИКСИРОВАН') : `ШЕВРОН ${G.k}: ПОИСК ГЛИФА`; s2 = 'НАБОР АДРЕСА…'; }
    else if (G.st === 'kawoosh') { s1 = 'ЧЕРВОТОЧИНА УСТАНАВЛИВАЕТСЯ'; }
    else if (G.st === 'open') { s1 = 'ЧЕРВОТОЧИНА УСТАНОВЛЕНА'; s2 = planet.bi ? `${planet.bi.name} · ${planet.bi.tags.join(' · ')}` : ''; }
    else s1 = 'ОТКЛЮЧЕНИЕ ВРАТ';
    ctx.fillText(s1, 14, 310);
    ctx.font = '500 13px Consolas, monospace'; ctx.fillStyle = CYT; wrap(s2, 484, 2).forEach((l, k) => ctx.fillText(l, 14, 336 + k * 17));
    scan(); uploadCRT(L_CRT1);
  }
  let lastAng = 0, crtT0 = -9;
  function crtStep(t) {
    if (crtVids !== vids) { crtVids = vids; G.sel = clamp(G.sel, 0, Math.max(0, Math.min(vids.length, NV) - 1)); crtDirty = true; }
    if (cam.z < -200) return;                                            // с планеты экранов не видно: перерисуются по возвращении (crtDirty ставит выход из врат)
    const spinning = G.st === 'dial' && Math.abs(G.trackAng - lastAng) > 0.02;
    if (crtDirty || t - crtT0 > 1.2) { crtDirty = false; crtT0 = crtT = t; lastAng = G.trackAng; drawCRT0(); drawCRT1(); }
    else if (spinning && t - crtT > 0.12) { crtT = t; lastAng = G.trackAng; drawCRT1(); }   // кольцо крутится: обновляется только схема врат (правый экран), список слева не трогаем
  }

  // ---------- звук врат: клипы, вырезанные из эталонных видео (build/gate-sounds.js → GATE_SND, ogg/opus в base64;
  // источники и секунды — DESIGN.md §11). Декодируются один раз (decodeAudioData) и играют через общий граф звука сцены
  // (сухая шина + ревёрб), с громкостью по расстоянию до врат и панорамой. Если декодирование не удалось — синтез ниже.
  const clips = (() => {
    const buf = {}; let state = 'off', bus = null, pan = null, busV = -1;
    const log = []; window.__elxGateSnd = { log, state: () => state, bufs: () => Object.fromEntries(Object.entries(buf).map(([k, b]) => [k, +b.duration.toFixed(3)])) };
    undo.push(() => { if (window.__elxGateSnd && window.__elxGateSnd.log === log) delete window.__elxGateSnd; });
    function load() {
      if (state !== 'off') return; const a = audio.raw(); if (!a) return; state = 'loading';
      const jobs = Object.keys(GATE_SND).map((k) => {
        const bin = Uint8Array.from(atob(GATE_SND[k]), (c) => c.charCodeAt(0));
        return a.ac.decodeAudioData(bin.buffer).then((b) => { buf[k] = b; });
      });
      Promise.all(jobs).then(() => { state = 'ok'; }, (e) => { state = 'fail'; console.warn('[magic-gate] клипы врат не декодировались — синтез', e); });
    }
    function out(a) {
      if (bus) return bus;
      bus = a.ac.createGain(); bus.gain.value = 0.8; pan = a.ac.createStereoPanner(); bus.connect(pan).connect(a.dry || a.out);
      return bus;
    }
    function play(k, o = {}) {
      load();
      const a = audio.raw(); if (!a || a.ac.state !== 'running' || !buf[k]) return null;
      const t = a.ac.currentTime + 0.005, s = a.ac.createBufferSource(), g = a.ac.createGain(), vol = o.gain ?? 1, fi = o.fadeIn ?? 0.004;
      s.buffer = buf[k]; if (o.loop) s.loop = true;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + fi);
      s.connect(g).connect(out(a)); s.start(t, o.offset || 0);
      const h = { k, s, g, ac: a.ac, t0: t, stopped: false,
        stop(fade = 0.08, at) { if (h.stopped) return; h.stopped = true; const t1 = Math.max(a.ac.currentTime, at || 0); try { g.gain.cancelScheduledValues(t1); g.gain.setValueAtTime(g.gain.value, t1); g.gain.linearRampToValueAtTime(0.0001, t1 + fade); s.stop(t1 + fade + 0.02); } catch (_) {} log.push({ k, stop: +(t1 - t).toFixed(3) }); } };
      if (o.dur) h.stop(o.fadeOut ?? 0.12, t + o.dur);
      s.onended = () => { h.stopped = true; };
      log.push({ k, at: +t.toFixed(3), len: +buf[k].duration.toFixed(3), loop: !!o.loop, dur: o.dur || null });
      if (log.length > 80) log.splice(0, log.length - 80);
      return h;
    }
    function place(v, p) {                                            // громкость по расстоянию до врат и панорама (каждый кадр)
      if (!bus) return; const a = audio.raw(); if (!a) return;
      if (Math.abs(v - busV) > 0.01) { busV = v; bus.gain.setTargetAtTime(v, a.ac.currentTime, 0.12); }
      pan.pan.setTargetAtTime(clamp(p, -0.85, 0.85), a.ac.currentTime, 0.12);
    }
    return { load, play, place, ok: (k) => !!buf[k] };
  })();

  // ---------- звук врат: клипы с эталонов (clips) или синтез WebAudio как запасной путь: кольцо, шеврон, кавуш, гул, отключение, ирис, тоннель
  const sfx = (() => {
    let humN = null, kawEmb = false;
    const A = () => { const a = audio.raw(); return a && a.ac.state === 'running' ? a : null; };
    const noiseSrc = (a, t, dur, rate = 1) => { const s = a.ac.createBufferSource(); s.buffer = a.noise; s.loop = true; s.playbackRate.value = rate; s.start(t); s.stop(t + dur + 0.05); return s; };
    const env = (a, pts) => { const g = a.ac.createGain(); g.gain.setValueAtTime(0.0001, pts[0][0]); for (const [t, v] of pts.slice(1)) g.gain.linearRampToValueAtTime(v, t); return g; };
    const syn = {
      spin(dur) { const a = A(); if (!a) return; const t = a.ac.currentTime, d = Math.max(0.4, dur);
        const g = env(a, [[t, 0], [t + 0.2, 0.32], [t + d - 0.15, 0.3], [t + d, 0.0001]]);
        const bp = a.ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 170; bp.Q.value = 0.9;
        noiseSrc(a, t, d, 0.6).connect(bp).connect(g).connect(a.out);
        const o = a.ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 46; const lp = a.ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220;
        const g2 = env(a, [[t, 0], [t + 0.2, 0.08], [t + d - 0.15, 0.08], [t + d, 0.0001]]); o.connect(lp).connect(g2).connect(a.out); o.start(t); o.stop(t + d + 0.05); },
      clunk(delay = 0) { const a = A(); if (!a) return; const t = a.ac.currentTime + 0.01 + delay;
        const o = a.ac.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.3);
        const g = env(a, [[t, 0], [t + 0.004, 0.9], [t + 0.35, 0.0001]]); o.connect(g).connect(a.out); o.start(t); o.stop(t + 0.4);
        const lp = a.ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
        noiseSrc(a, t, 0.2).connect(lp).connect(env(a, [[t, 0], [t + 0.003, 0.5], [t + 0.18, 0.0001]])).connect(a.out);
        const m = a.ac.createOscillator(); m.type = 'triangle'; m.frequency.value = 430; m.connect(env(a, [[t, 0], [t + 0.003, 0.06], [t + 0.5, 0.0001]])).connect(a.out); m.start(t); m.stop(t + 0.55); },
      kawoosh() { const a = A(); if (!a) return; const t = a.ac.currentTime + 0.01;
        const bp = a.ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.7; bp.frequency.setValueAtTime(250, t); bp.frequency.exponentialRampToValueAtTime(1600, t + 0.5); bp.frequency.exponentialRampToValueAtTime(180, t + 2.6);
        noiseSrc(a, t, 2.7).connect(bp).connect(env(a, [[t, 0], [t + 0.15, 1.0], [t + 1.3, 0.55], [t + 2.7, 0.0001]])).connect(a.out);
        const o = a.ac.createOscillator(); o.frequency.setValueAtTime(60, t); o.frequency.exponentialRampToValueAtTime(32, t + 2.2); o.connect(env(a, [[t, 0], [t + 0.05, 0.6], [t + 2.4, 0.0001]])).connect(a.out); o.start(t); o.stop(t + 2.5); },
      close() { const a = A(); if (!a) return; const t = a.ac.currentTime + 0.01;
        const bp = a.ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.8; bp.frequency.setValueAtTime(1200, t); bp.frequency.exponentialRampToValueAtTime(140, t + 1.0);
        noiseSrc(a, t, 1.1).connect(bp).connect(env(a, [[t, 0], [t + 0.08, 0.5], [t + 1.1, 0.0001]])).connect(a.out); },
      iris() { const a = A(); if (!a) return; const t = a.ac.currentTime + 0.01, d = 1.5;      // шорох лопастей + щелчки + удар в конце
        const bp = a.ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4; bp.frequency.setValueAtTime(900, t); bp.frequency.linearRampToValueAtTime(2400, t + d);
        noiseSrc(a, t, d, 0.8).connect(bp).connect(env(a, [[t, 0], [t + 0.1, 0.35], [t + d - 0.1, 0.3], [t + d, 0.0001]])).connect(a.out);
        for (let k = 0; k < 10; k++) { const tk = t + 0.08 + k * 0.14, o = a.ac.createOscillator(); o.type = 'square'; o.frequency.value = 1800 + k * 40; o.connect(env(a, [[tk, 0], [tk + 0.002, 0.05], [tk + 0.03, 0.0001]])).connect(a.out); o.start(tk); o.stop(tk + 0.04); }
        this.clunk(d - 0.05); },
    };
    let spinH = null, kawH = null, humH = null;
    return {
      spin(dur) {                                                   // петля хода кольца — ровно столько, сколько крутится кольцо
        if (spinH) spinH.stop(0.05);
        spinH = clips.play('spin', { loop: true, fadeIn: 0.08, dur: Math.max(0.2, dur - 0.1), fadeOut: 0.18, gain: 0.95 });
        if (!spinH) syn.spin(dur);
      },
      lock(k) {
        if (k < 7) { if (!clips.play('lock')) syn.clunk(0.12); return; }
        kawEmb = !!(kawH = clips.play('kawoosh'));                       // 7-й шеврон + заливка + кавуш одним куском эталона
        if (!kawEmb) syn.clunk(0.12);
      },
      kawoosh() { if (!kawEmb) syn.kawoosh(); },
      close(wasOpen) {
        if (spinH) { spinH.stop(0.12); spinH = null; }
        if (kawH) { kawH.stop(0.5); kawH = null; } kawEmb = false;
        if (wasOpen && !clips.play('shutdown')) syn.close();
      },
      iris(open) { if (!clips.play(open ? 'irisOpen' : 'irisClose')) syn.iris(); },
      travel(D = 3.0) { const a = A(); if (!a) return; const t = a.ac.currentTime + 0.01;
        const bp = a.ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.5; bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(2200, t + D * 0.5); bp.frequency.exponentialRampToValueAtTime(400, t + D);
        noiseSrc(a, t, D + 0.1, 1.4).connect(bp).connect(env(a, [[t, 0], [t + 0.3, 0.55], [t + D - 0.4, 0.45], [t + D + 0.1, 0.0001]])).connect(a.out); },
      hum(on) {
        if (!on) {
          if (humH) { humH.stop(0.6); humH = null; }
          if (humN) { try { const t = humN.ac.currentTime; humN.g.gain.setTargetAtTime(0.0001, t, 0.2); const n = humN; setTimeout(() => { try { n.src.stop(); n.o.stop(); } catch (_) {} }, 900); } catch (_) {} humN = null; }
          return;
        }
        if (humH || humN) return;
        humH = clips.play('hum', { loop: true, fadeIn: 0.5, gain: 0.9 });  // гул горизонта — петля с эталона (после кавуша)
        if (humH) return;
        const a = A(); if (!a) return;
        const t = a.ac.currentTime, g = a.ac.createGain(); g.gain.value = 0.0001; g.connect(a.out);
        const lp = a.ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320;
        const src = a.ac.createBufferSource(); src.buffer = a.noise; src.loop = true; src.playbackRate.value = 0.5; src.connect(lp).connect(g); src.start(t);
        const o = a.ac.createOscillator(); o.frequency.value = 58; const og = a.ac.createGain(); og.gain.value = 0.25; o.connect(og).connect(g); o.start(t);
        humN = { ac: a.ac, g, src, o };
      },
      humPos() {                                                      // громкость звуков врат: по расстоянию (в SGC и на планете); закрытый ирис глушит гул
        clips.load();
        const onPl = cam.z < -200, gx = 0, gy = onPl ? PGC[1] : GC[1], gz = onPl ? PZ : GC[2];
        const d = Math.hypot(cam.x - gx, cam.feet + 1.6 - gy, cam.z - gz);
        const inside = onPl || cam.z < 20.3 || (cam.z < 27.3 && cam.feet > 3);
        const v = inside ? 1 / (1 + d / 12) : (cam.z < 31.5 ? 0.12 : 0);
        const dx = gx - cam.x, dz = gz - cam.z, ang = Math.atan2(dx, dz) - cam.yaw;
        clips.place(v, -Math.sin(ang));
        const hv = v * (onPl ? 1 : 0.35 + 0.65 * G.iris);
        if (humH) humH.g.gain.setTargetAtTime(0.9 * (onPl || G.iris > 0.5 ? 1 : 0.5), humH.ac.currentTime, 0.2);
        if (!humH && !humN) { if (G.st === 'open') this.hum(true); return; }
        if (humN) humN.g.gain.setTargetAtTime(Math.max(0.0001, 0.22 * hv * 2.2), humN.ac.currentTime, 0.15);
      },
    };
  })();
  undo.push(() => { sfx.hum(false); planetDrop(); teardownPlanet(); });
  // == END SECTION: gate-game ==

  // == SECTION: render ==
  // ------- кадр
  let raf = 0, last = 0, t0 = 0, disposed = false;
  function size() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25), w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  const FOV = 75 * Math.PI / 180;
  const FAR = 520, LOG_FC = 2 / Math.log2(FAR + 1);   // logarithmic depth constant (gl_FragDepth = log2(1 + w) · FC / 2)
  const drawProp = (model, first, count, layer = -1) => {
    gl.uniformMatrix4fv(uM('uModel'), false, model); gl.uniform1f(uM('uObjLayer'), layer);
    gl.drawArrays(gl.TRIANGLES, first, count);
  };
  let lastHint = null, lastHud = null, lastHot = null, fogK = 0, fogT = 0;
  let scrLookT = 0, dotHidden = false;
  function render(t) {
    if (travelRender(t)) return;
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
    gateUniforms(fogD, fogC);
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
    drawGate(drawProp, t);                                                   // врата SGC и планеты, горизонт, планета, осадки (SECTION: gate-game)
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
    if (st.hand >= 0 && !st.seat && !st.comp) {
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
  const dbg = { gate: () => G, gdial: (i) => startDial(i), gclose: () => disconnect(), comp: () => compEnter(), planet: () => planet, lights: () => lights.length, st, cam, use, toggleCurtain, buildLibrary, openLib, closeLib, lib: () => ({ ...lib, n: vids.length, first: vids[0] && vids[0].title }), releaseDisc, exhibits, tp(x, z, yaw = cam.yaw, pitch = 0) { st.seat = null; cam.x = x; cam.z = z; cam.feet = floorAt(x, z); cam.vy = 0; cam.step = 0; cam.yaw = yaw; cam.pitch = pitch; }, target: () => { const t = target(); return t && { kind: t.kind, hint: hintFor(t) }; }, vid: () => ({ has: !!vid, tex: vidHas, paused: vid ? vid.paused : null, t: vid ? +vid.currentTime.toFixed(1) : 0, vol: vid ? vid.volume : 0, muted: vid ? vid.muted : null, w: vidW, h: vidH, ps: mp ? mp.getPlayerState() : null, apiMuted: mp ? mp.isMuted() : null, apiVol: mp ? mp.getVolume() : null, frame: !!ifr }) };
  window.__elxGate = dbg; undo.push(() => { if (window.__elxGate === dbg) delete window.__elxGate; });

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
