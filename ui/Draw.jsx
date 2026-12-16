// Pen drawing over the current page, sent to Claude as a picture (user-only, page-bound function: docs/PARITY.md).
// <DrawOverlay store host onClose/>: a full-viewport canvas (portal into `host`), a toolbar with text labels.
// Class names (ecd-bar, ecd-btn, ecd-on, ecd-primary, ecd-text, ecd-status) are hooks for themes (ui/themes/*.css); the look itself is inline.
// Strokes are kept in CSS px (redrawn on resize / undo); the canvas itself is transparent, the white sheet is CSS.
// Voice: the microphone is on while the sheet is open (store.startMic with partials = word times); words are bound to the objects
// being drawn (ui/drawSpeech.js), numbered markers + the spoken text are painted on the canvas, so they are in the PNG, and «1: …, 2: …» goes in the message.
// Send: «По странице» = screenshot of this tab from the server (store.drawShot) + the drawing composited over it on a canvas;
// «Чистый лист» or no screenshot = the drawing alone on white. Upload + message = exactly like a photo (store.upload + store.send).
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { groupStrokes, assignWords, drawMarkers } from './drawSpeech.js';

const PRESETS = ['#e5231b', '#ff8a00', '#ffd400', '#2ecc40', '#1e90ff', '#8e44ad', '#000000', '#ffffff'];
const Z = 2147483646;

// one stroke -> path through the midpoints of its points (quadratic curves), a segment at a time so the pressure can vary the width
function paintStroke(ctx, st) {
  const pts = st.pts;
  if (!pts.length) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (st.erase) { ctx.globalCompositeOperation = 'destination-out'; ctx.strokeStyle = '#000'; ctx.fillStyle = '#000'; }
  else { ctx.strokeStyle = st.color; ctx.fillStyle = st.color; }
  const w = (p) => Math.max(0.5, st.size * p.w);
  if (pts.length < 3) {  // a dot or a very short line
    const a = pts[0], b = pts[pts.length - 1];
    ctx.lineWidth = w(a);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x + (a === b ? 0.01 : 0), b.y);
    ctx.stroke();
  } else {
    let from = pts[0];
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i], n = pts[i + 1];
      const mid = { x: (p.x + n.x) / 2, y: (p.y + n.y) / 2 };
      ctx.lineWidth = w(p);
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.quadraticCurveTo(p.x, p.y, mid.x, mid.y);
      ctx.stroke();
      from = mid;
    }
    const last = pts[pts.length - 1];
    ctx.lineWidth = w(last);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }
  ctx.restore();
}

// Text labels (the «Текст» tool): {id, x, y (the middle of the box's top edge = the pivot, where the ↻ stem meets it; CSS px),
// rot (rad), text, color, fs (font px), t0}. On the page: DOM boxes over the canvas (dragged by the text itself, a click = type,
// ↻ turns, the 4 corners stretch from the pivot, a slider by ↻ sets the size); in the PNG painted the same way (paintText).
const TEXT_FONT = (fs) => `700 ${fs}px/1.2 system-ui, "Segoe UI", Arial, sans-serif`;
const fontFor = (size) => Math.round(14 + size * 1.4);
const lightColor = (c) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(c || '');
  if (!m) return false;
  const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 160;
};
const outlineOf = (c) => (lightColor(c) ? 'rgba(0,0,0,.85)' : 'rgba(255,255,255,.92)');
const outlineW = (fs) => Math.max(1.5, fs * 0.08);
function textShadow(t) {
  const w = outlineW(t.fs), c = outlineOf(t.color);
  return [[w, 0], [-w, 0], [0, w], [0, -w], [w, w], [-w, -w], [w, -w], [-w, w]].map(([x, y]) => `${x}px ${y}px 0 ${c}`).join(', ');
}
function paintText(g, t, k) {
  const lines = t.text.replace(/\n+$/, '').split('\n');
  const lh = t.fs * 1.2 * k;
  g.save();
  g.translate(t.x * k, t.y * k);
  g.rotate(t.rot);
  g.font = `700 ${t.fs * k}px system-ui, "Segoe UI", Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = outlineW(t.fs) * 2 * k;
  g.strokeStyle = outlineOf(t.color);
  g.fillStyle = t.color;
  lines.forEach((ln, i) => { const y = 2 * k + (i + 0.5) * lh; g.strokeText(ln, 0, y); g.fillText(ln, 0, y); });  // from the top: x, y = the top edge's middle
  g.restore();
}
const HANDLE = { position: 'absolute', width: 22, height: 22, borderRadius: '50%', background: '#1f6feb', color: '#fff', border: '2px solid #fff',
  boxShadow: '0 1px 5px rgba(0,0,0,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', font: '700 13px/1 system-ui, Arial, sans-serif',
  boxSizing: 'border-box', userSelect: 'none', touchAction: 'none' };
const CORNER = { position: 'absolute', width: 12, height: 12, borderRadius: 3, background: '#fff', border: '2px solid #1f6feb', boxSizing: 'border-box',
  boxShadow: '0 1px 4px rgba(0,0,0,.4)', touchAction: 'none' };
const ROT_ICON = (  // lucide rotate-cw, crisp at 15px
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block', pointerEvents: 'none' }}>
    <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" />
  </svg>
);

// Cursors: a different one for each tool (SVG data URIs, hotspot in the middle)
const svgCur = (svg, x, y, fb) => `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${x} ${y}, ${fb}`;
const CUR_REGION = svgCur('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><g fill="none" stroke-linecap="round">'
  + '<path d="M3 10V3h7M22 3h7v7M29 22v7h-7M10 29H3v-7" stroke="#000" stroke-width="4"/><path d="M3 10V3h7M22 3h7v7M29 22v7h-7M10 29H3v-7" stroke="#58a6ff" stroke-width="2"/>'
  + '<path d="M16 10v12M10 16h12" stroke="#000" stroke-width="3.4"/><path d="M16 10v12M10 16h12" stroke="#fff" stroke-width="1.4"/></g></svg>', 16, 16, 'crosshair');
const CUR_TEXT = svgCur('<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"><g stroke-linecap="round">'
  + '<path d="M9 5h10M14 5v18M10 23h8" stroke="#000" stroke-width="4" fill="none"/><path d="M9 5h10M14 5v18M10 23h8" stroke="#fff" stroke-width="2" fill="none"/>'
  + '<circle cx="14" cy="14" r="2" fill="#58a6ff" stroke="#000" stroke-width="1"/></g></svg>', 14, 14, 'text');
function brushCursor(size, color, erase) {  // a ring the size of the line (capped) + a centre dot, in the line's colour
  const d = Math.max(8, Math.min(size, 60)), S = d + 8, c = S / 2, r = d / 2;
  const ring = erase ? `<circle cx="${c}" cy="${c}" r="${r}" fill="#ffffff55" stroke="#000" stroke-width="1.5" stroke-dasharray="3 2"/>`
    : `<circle cx="${c}" cy="${c}" r="${r}" fill="${color}33" stroke="#000" stroke-width="2.6"/><circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${color}" stroke-width="1.4"/>`;
  return svgCur(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">${ring}<circle cx="${c}" cy="${c}" r="1.6" fill="#000"/><circle cx="${c}" cy="${c}" r=".8" fill="#fff"/></svg>`,
    Math.round(c), Math.round(c), 'crosshair');
}
const EASE = '.45s cubic-bezier(.22,1,.36,1)';  // the region's moves (place ↔ full screen)
const loadImage = (src) => new Promise((resolve, reject) => {
  const im = new Image();
  im.onload = () => resolve(im);
  im.onerror = () => reject(new Error('скриншот не открылся'));
  im.src = src;
});
// A page scene drawn on a WebGL canvas (the YouTube «магия» cinema) answers «elitra-page-snapshot» by putting a picture of
// itself into <html data-elitra-snap> (synchronous DOM event, works across the extension's and the page's worlds): the fallback when the
// server's tab screenshot is unavailable (the tab isn't shared) — the drawing then lands on the game, not on a white sheet.
async function pageSnap(doc) {
  try {
    const d = doc || document, h = d.documentElement;
    h.removeAttribute('data-elitra-snap');
    d.dispatchEvent(new CustomEvent('elitra-page-snapshot'));
    const url = h.getAttribute('data-elitra-snap');
    h.removeAttribute('data-elitra-snap');
    return url ? await loadImage(url) : null;
  } catch (e) { return null; }
}
const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errText = (e) => String((e && e.message) || e || 'ошибка').slice(0, 120);

const S = {
  root: { all: 'initial', position: 'fixed', left: 0, top: 0, width: '100vw', height: '100vh', zIndex: Z, display: 'block', overflow: 'hidden' },
  canvas: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', touchAction: 'none', cursor: 'crosshair', display: 'block' },
  bar: { position: 'absolute', left: '50%', top: 8, transform: 'translateX(-50%)', maxWidth: 'calc(100vw - 16px)', display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'center',
    padding: '6px 8px', background: 'rgba(22,27,34,.96)', color: '#e6edf3', border: '1px solid #30363d', borderRadius: 10, boxShadow: '0 4px 18px rgba(0,0,0,.5)',
    font: '13px/1.2 system-ui, Segoe UI, Arial, sans-serif', boxSizing: 'border-box', touchAction: 'manipulation' },
  btn: { font: 'inherit', color: '#e6edf3', background: '#21262d', border: '1px solid #3d444d', borderRadius: 6, padding: '5px 9px', cursor: 'pointer' },
  on: { background: '#1f6feb', borderColor: '#388bfd' },
  primary: { background: '#238636', borderColor: '#2ea043', fontWeight: 600 },
  grp: { display: 'flex', alignItems: 'center', gap: 5 },
  sw: { width: 20, height: 20, borderRadius: '50%', border: '2px solid #6e7681', padding: 0, cursor: 'pointer' },
  text: { font: 'inherit', color: '#e6edf3', background: '#0d1117', border: '1px solid #3d444d', borderRadius: 6, padding: '5px 8px', width: 190 },
  ebar: { display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center', padding: '6px', borderRadius: 8, background: 'rgba(13,17,23,.55)', border: '1px solid #30363d',
    color: '#e6edf3', font: '12px/1.2 system-ui, Segoe UI, Arial, sans-serif', boxSizing: 'border-box', touchAction: 'manipulation' },
  status: { position: 'absolute', left: '50%', bottom: 14, transform: 'translateX(-50%)', background: 'rgba(22,27,34,.96)', color: '#e6edf3', padding: '7px 14px', borderRadius: 8, font: '13px system-ui, Arial, sans-serif' },
};

// embedded (the right-click window, ui/App.jsx Menu): no own toolbar / comment / send / mic: the tools render into `barHost` (an element in that
// window), the window sends; apiRef.current = {compose(): {file, blob, text, overview?}, isEmpty()} (overview: with a region, the full screenshot with the region marked); the sheet sits under the window (z below .ecm).
// startPicking: open in «▭ Регион» right away; onPicked(region | null): a region was chosen ({x, y, w, h} on the screen) / picking was cancelled
export function DrawOverlay({ store, host, onClose, onDone, embedded, barHost, apiRef, startPicking, startRect, onPicked, onFull, onEsc }) {
  // startRect {x, y, w, h}: open with that screen rectangle already chosen as the region (no mouse), like pickUp
  // onEsc (embedded): Esc with no region and nothing to step back from — the window decides (closes only when it is empty)  // onFull(bool): the region is blown up to the whole screen  // onDone({file, blob, text}): hand the picture back instead of sending it
  const [color, setColor] = useState('#e5231b');
  const [size, setSize] = useState(6);
  const [erase, setErase] = useState(false);
  const [paper, setPaper] = useState(false);  // false = «По странице» (transparent), true = «Чистый лист» (white)
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [hidden, setHidden] = useState(false);  // while the screenshot is taken the overlay must not be on it
  const [count, setCount] = useState(0);
  const [mic, setMic] = useState('🎙 включаю микрофон…');
  const speech = useRef({ done: [], part: [] });  // finished words + the phrase being spoken: [{w, t}]
  const stopMic = useRef(null);
  const cv = useRef(null);
  const strokes = useRef([]);
  const cur = useRef(null);
  const rootRef = useRef(null);
  const live = useRef({});
  live.current = { color, size, erase, busy };
  const [textMode, setTextMode] = useState(false);  // «Текст»: a click on the sheet puts a label there
  const [texts, setTexts] = useState([]);
  const [sel, setSel] = useState(null);       // the selected label (handles shown)
  const [editing, setEditing] = useState(null);  // the label being typed into
  const textsRef = useRef(texts);
  textsRef.current = texts;
  const textSeq = useRef(0);
  const focusId = useRef(null);
  const gesture = useRef(null);
  const updText = (id, patch) => setTexts((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  const dropText = (id) => { setTexts((ts) => ts.filter((t) => t.id !== id)); setSel((v) => (v === id ? null : v)); setEditing((v) => (v === id ? null : v)); };
  // Region (▭ Регион): a rectangle of the page is cut out of a screenshot taken right then; the sheet becomes that picture, fitted
  // into the viewport («full HD»: fw × fh CSS px) — shown shrunk in place (the rest of the page dimmed) or ⛶ blown up to the
  // whole screen; the drawing keeps that full size either way. New region = new sheet (lines and labels go); «Очистить» = no region.
  const [region, setRegion] = useState(null);  // {x, y, w, h, fw, fh, img: canvas|null, url}
  const [full, setFull] = useState(false);
  const [picking, setPicking] = useState(!!startPicking);
  const [pickBox, setPickBox] = useState(null);
  const pickingRef = useRef(false);
  pickingRef.current = picking;
  const [vp, setVp] = useState(() => ({ w: (host.ownerDocument.defaultView || window).innerWidth, h: (host.ownerDocument.defaultView || window).innerHeight }));
  useEffect(() => {
    const Wn = host.ownerDocument.defaultView || window;
    const on = () => setVp({ w: Wn.innerWidth, h: Wn.innerHeight });
    Wn.addEventListener('resize', on);
    return () => Wn.removeEventListener('resize', on);
  }, [host]);
  const stage = (() => {  // where the sheet is on the screen: left, top, scale; its own size fw × fh
    if (!region) return { left: 0, top: 0, sc: 1, fw: vp.w, fh: vp.h };
    if (full) { const sc = Math.min(vp.w / region.fw, vp.h / region.fh); return { left: (vp.w - region.fw * sc) / 2, top: (vp.h - region.fh * sc) / 2, sc, fw: region.fw, fh: region.fh }; }
    return { left: region.x, top: region.y, sc: region.w / region.fw, fw: region.fw, fh: region.fh };
  })();
  useEffect(() => { if (onFull) onFull(!!(region && full)); }, [region, full]); // eslint-disable-line react-hooks/exhaustive-deps
  const shownRegion = useRef(null);  // the region of the last paint: a new one appears where it is, without a flight
  const glide = !!region && shownRegion.current === region;
  useEffect(() => { shownRegion.current = region; });
  const stageRef = useRef(stage);
  stageRef.current = stage;
  const pickColor = (p) => { setColor(p); setErase(false); if (sel) updText(sel, { color: p }); };
  const pickSize = (v) => { setSize(v); if (sel) updText(sel, { fs: fontFor(v) }); };

  const redraw = useCallback(() => {
    const c = cv.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    const dpr = c.width / (c.clientWidth || 1);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const st of strokes.current) paintStroke(ctx, st);
    const objs = groupStrokes(strokes.current);
    if (objs.length && !embedded) drawMarkers(ctx, objs, assignWords(objs, speech.current.done.concat(speech.current.part)).texts, c.clientWidth, c.clientHeight, 1);
  }, []);
  const fit = useCallback(() => {
    const c = cv.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(c.clientWidth * dpr)), h = Math.max(1, Math.round(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    redraw();
  }, [redraw]);
  useEffect(() => {
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [fit]);

  useEffect(() => {  // the microphone lives as long as the sheet (embedded: the window has its own)
    if (embedded) { setMic(''); return undefined; }
    let alive = true;
    const stop = store.startMic({
      status: (t) => { if (alive) setMic(t); },
      text: (_t, p) => { if (!alive) return; if (p && p.words) speech.current.done = speech.current.done.concat(p.words); speech.current.part = []; redraw(); },
      partial: (w) => { if (alive) { speech.current.part = w; redraw(); } },
      end: () => {},
    }, { partials: true });
    stopMic.current = stop;
    return () => { alive = false; stop(); };
  }, [store, redraw]);

  const undo = useCallback(() => {  // the newest of the last line and the last label goes
    const st = strokes.current[strokes.current.length - 1], tx = textsRef.current[textsRef.current.length - 1];
    if (tx && (!st || tx.t0 >= st.t0)) { setTexts((ts) => ts.slice(0, -1)); setSel(null); setEditing(null); return; }
    strokes.current.pop(); setCount(strokes.current.length); redraw();
  }, [redraw]);
  const wipe = () => { strokes.current = []; speech.current = { done: [], part: [] }; setTexts([]); setSel(null); setEditing(null); setCount(0); redraw(); };
  const clear = () => { wipe(); setRegion(null); setFull(false); setPicking(false); setPickBox(null); };  // «Очистить»: everything goes, the sheet is the whole screen
  // A region change keeps the drawing: lines and labels are re-mapped so they stay on the same spot of the page (sheet px <-> page px;
  // the sheet of a region is its rectangle blown up by fw / w). Outside a smaller region they are only out of view, back with a bigger one.
  const remap = (from, to) => {
    const sOf = (r) => (r ? r.fw / r.w : 1);
    const conv = (x, y) => { const X = from ? from.x + x / sOf(from) : x, Y = from ? from.y + y / sOf(from) : y; return to ? [(X - to.x) * sOf(to), (Y - to.y) * sOf(to)] : [X, Y]; };
    const k = sOf(to) / sOf(from);
    if (k === 1 && (!from || !to || (from.x === to.x && from.y === to.y))) return;
    for (const st of strokes.current) { st.pts = st.pts.map((p) => { const [x, y] = conv(p.x, p.y); return { ...p, x, y }; }); st.size *= k; }
    setTexts((ts) => ts.map((t) => { const [x, y] = conv(t.x, t.y); return { ...t, x, y, fs: Math.max(6, Math.round(t.fs * k)) }; }));
  };
  const resetRegion = () => { remap(region, null); setRegion(null); setFull(false); };  // 🗑 / Esc: the whole screen again, the drawing stays
  useEffect(() => { fit(); }, [region, fit]);  // a new sheet size
  const escLive = useRef({});
  escLive.current = { region, full, setFull, clear: resetRegion, onEsc };
  const selRef = useRef(sel);
  selRef.current = sel;
  useEffect(() => {  // Esc closes, Ctrl+Z undoes (not while typing the comment); the page gets none of the keys meanwhile
    const k = (e) => {
      const typing = e.target && ((/^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'color' && e.target.type !== 'range') || e.target.isContentEditable);
      if (e.target && e.target.isContentEditable && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.target.blur(); return; }  // Esc in a label: stop typing
      if (!typing && (e.key === 'Delete' || e.key === 'Backspace') && selRef.current) { e.preventDefault(); e.stopPropagation(); dropText(selRef.current); return; }
      if (e.key === 'Escape' && pickingRef.current) { e.preventDefault(); e.stopPropagation(); setPicking(false); setPickBox(null); if (onPicked) onPicked(null); return; }  // Esc: no new region
      if (e.key === 'Escape') {  // one step back: full screen -> region in place -> no region -> (the window: close if empty)
        e.preventDefault(); e.stopPropagation();
        if (live.current.busy) return;
        const L = escLive.current;
        if (L.region && L.full) L.setFull(false);
        else if (L.region) L.clear();
        else if (L.onEsc) L.onEsc();
        else onClose();
      }
      else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'z' || e.key === 'Z' || e.code === 'KeyZ') && !typing) { e.preventDefault(); e.stopPropagation(); undo(); }
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [onClose, undo]);
  useEffect(() => {  // the page must not scroll under the sheet (the picture would stop matching the screenshot)
    const el = rootRef.current;
    if (!el) return undefined;
    const stop = (e) => { e.preventDefault(); };
    el.addEventListener('wheel', stop, { passive: false });
    el.addEventListener('touchmove', stop, { passive: false });
    return () => { el.removeEventListener('wheel', stop); el.removeEventListener('touchmove', stop); };
  }, []);

  const pt = (e, c) => {
    const r = c.getBoundingClientRect();
    const pen = e.pointerType === 'pen' || (e.pointerType === 'touch' && e.pressure > 0 && e.pressure !== 0.5);
    const k = c.clientWidth / (r.width || 1);  // the sheet may be shown scaled (region): back to its own px
    return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k, w: pen && e.pressure > 0 ? 0.25 + e.pressure * 1.5 : 1 };
  };
  // double click = the pen stays down without holding the button (touchpads): the line follows the pointer until the next click
  const [latched, setLatched] = useState(false);
  const endLatch = () => {
    const st = cur.current;
    if (!st || !st.latched) return false;
    st.t1 = Date.now();
    cur.current = null;
    setLatched(false);
    setCount(strokes.current.length);
    redraw();
    return true;
  };
  const dbl = (e) => {
    if (cur.current && cur.current.latched) return;
    const now = Date.now();
    // the two clicks of the double click left two dots: they go, the latched line starts here
    strokes.current = strokes.current.filter((st) => !(now - st.t0 < 700 && st.pts.length <= 3));
    const c = cv.current, L = live.current;
    cur.current = { id: 'latch', latched: true, color: L.color, size: L.size, erase: L.erase, pts: [pt(e, c)], t0: now, t1: now };
    strokes.current.push(cur.current);
    setLatched(true);
    redraw();
    e.preventDefault();
  };
  const down = (e) => {
    if (e.button > 0 && e.pointerType === 'mouse') return;
    if (endLatch()) { e.preventDefault(); return; }  // a click ends the latched line
    const ae = host.ownerDocument.activeElement;
    if (ae && ae.isContentEditable) { ae.blur(); setSel(null); e.preventDefault(); return; }  // a click on the sheet ends typing a label
    if (sel) setSel(null);
    if (textMode) {  // a new label here, typed into at once
      const p = pt(e, cv.current), L = live.current, id = ++textSeq.current;
      setTexts((ts) => ts.concat({ id, x: p.x, y: p.y, rot: 0, text: '', color: L.color, fs: fontFor(L.size), t0: Date.now() }));
      focusId.current = id; setSel(id); setEditing(id);
      e.preventDefault();
      return;
    }
    const c = cv.current;
    c.setPointerCapture(e.pointerId);
    const L = live.current;
    const now = Date.now();
    cur.current = { id: e.pointerId, color: L.color, size: L.size, erase: L.erase, pts: [pt(e, c)], t0: now, t1: now };
    strokes.current.push(cur.current);
    redraw();
    e.preventDefault();
  };
  const move = (e) => {
    const st = cur.current;
    if (!st || (!st.latched && st.id !== e.pointerId)) return;
    const c = cv.current;
    const evs = e.nativeEvent && e.nativeEvent.getCoalescedEvents ? e.nativeEvent.getCoalescedEvents() : [];
    for (const ev of evs.length ? evs : [e]) st.pts.push(pt(ev, c));
    st.t1 = Date.now();
    redraw();
  };
  const up = (e) => {
    const st = cur.current;
    if (!st || st.id !== e.pointerId) return;
    st.t1 = Date.now();
    cur.current = null;
    setCount(strokes.current.length);
    redraw();
  };

  // labels: drag the box (when not typing in it) or ✥ to move, ↻ to turn (Shift: by 15°), a plain click on the box = type into it
  const W = host.ownerDocument.defaultView || window;
  const caretEnd = (el) => {
    const d = el.ownerDocument, r = d.createRange(), s1 = d.getSelection();
    r.selectNodeContents(el); r.collapse(false); s1.removeAllRanges(); s1.addRange(r);
  };
  const startGesture = (e, t, kind) => {
    if (e.button > 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    setSel(t.id);
    e.preventDefault();  // the text itself is the grip: a drag moves it, a click (no move) types at that spot
    const box = e.currentTarget.closest('[data-ec-text]');
    const st0 = stageRef.current;
    const cx = st0.left + t.x * st0.sc, cy = st0.top + t.y * st0.sc;  // the pivot on the screen: rotation and stretching go around it
    gesture.current = { id: t.id, kind, sx: e.clientX, sy: e.clientY, x0: t.x, y0: t.y, rot0: t.rot, fs0: t.fs,
      d0: Math.max(8, Math.hypot(e.clientX - cx, e.clientY - cy)), a0: Math.atan2(e.clientY - cy, e.clientX - cx), cx, cy, moved: false, el: box };
    const mv = (ev) => {
      const g = gesture.current;
      if (!g) return;
      if (g.kind === 'rot') {
        let rot = g.rot0 + Math.atan2(ev.clientY - g.cy, ev.clientX - g.cx) - g.a0;
        if (ev.shiftKey) rot = Math.round(rot / (Math.PI / 12)) * (Math.PI / 12);
        updText(g.id, { rot });
        return;
      }
      if (g.kind === 'scale') {  // stretch: the font follows the distance from the centre
        const fs = Math.round(Math.min(400, Math.max(8, g.fs0 * Math.hypot(ev.clientX - g.cx, ev.clientY - g.cy) / g.d0)));
        updText(g.id, { fs });
        return;
      }
      if (!g.moved && Math.hypot(ev.clientX - g.sx, ev.clientY - g.sy) < 4) return;
      g.moved = true;
      updText(g.id, { x: g.x0 + (ev.clientX - g.sx) / stageRef.current.sc, y: g.y0 + (ev.clientY - g.sy) / stageRef.current.sc });
    };
    const done = () => {
      const g = gesture.current;
      gesture.current = null;
      W.removeEventListener('pointermove', mv, true); W.removeEventListener('pointerup', done, true); W.removeEventListener('pointercancel', done, true);
      if (g && g.kind === 'body' && !g.moved) {  // a click: type into it, the caret where it was clicked
        setEditing(g.id);
        const ed = g.el.querySelector('[contenteditable]');
        if (ed) {
          ed.focus();
          const d = ed.ownerDocument, r = d.caretRangeFromPoint && d.caretRangeFromPoint(g.sx, g.sy);
          if (r && ed.contains(r.startContainer)) { const s1 = d.getSelection(); s1.removeAllRanges(); s1.addRange(r); } else caretEnd(ed);
        }
      }
    };
    W.addEventListener('pointermove', mv, true); W.addEventListener('pointerup', done, true); W.addEventListener('pointercancel', done, true);
  };
  const edRef = (t) => (el) => {
    if (!el) return;
    if (!el.dataset.init) { el.dataset.init = '1'; el.textContent = t.text; }
    if (focusId.current === t.id) { focusId.current = null; requestAnimationFrame(() => { el.focus(); caretEnd(el); }); }
  };

  // a screenshot of the tab without our overlay / window -> {img} | {note}. keep: only a region of it is used and the sheet has
  // nothing inside that region (the dim is outside it): the sheet stays on screen (no flicker), only the windows / console hide
  const [shotting, setShotting] = useState(false);
  const overlaps = (el, b) => {  // el (or, for a box-less wrapper, one of its children) covers part of the rectangle b
    const hit = (r) => r.width > 0 && r.height > 0 && r.right > b.x && r.left < b.x + b.w && r.bottom > b.y && r.top < b.y + b.h;
    return hit(el.getBoundingClientRect()) || [...el.children].some((c) => hit(c.getBoundingClientRect()));
  };
  const shoot = async (keep) => {  // keep = the region {x, y, w, h}: only what lies over it hides (the console elsewhere stays put)
    const hid = [];
    if (keep) setShotting(true); else setHidden(true);
    const sel = keep ? '#elitra-root, #elitra-console, .ecm, .ecm-toast' : '#elitra-root, .ec-pagehost';
    for (const el of host.ownerDocument.querySelectorAll(sel)) {
      if (keep && !overlaps(el, keep)) continue;
      hid.push([el, el.style.visibility]); el.style.visibility = 'hidden';
    }
    try {
      if (!keep || hid.length) { await frame(); await frame(); await sleep(keep ? 60 : 150); } else await frame();
      const r = await store.drawShot();
      if (r && r.ok && r.data) return { img: await loadImage('data:image/png;base64,' + r.data) };
      const own = await pageSnap(host.ownerDocument);  // the tab isn't shared: a page scene (the YouTube cinema) can draw itself
      if (own) return { img: own };
      return { note: (r && r.error) || 'нет ответа' };
    } catch (e) { const own = await pageSnap(host.ownerDocument); return own ? { img: own } : { note: errText(e) }; } finally {
      for (const [el, v] of hid) el.style.visibility = v;
      setHidden(false); setShotting(false);
    }
  };
  const pickDown = (e) => {
    if (e.button > 0 && e.pointerType === 'mouse') return;
    e.preventDefault(); e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const sx = e.clientX, sy = e.clientY;
    setPickBox({ sx, sy, x: sx, y: sy, w: 0, h: 0 });
  };
  const pickMove = (e) => setPickBox((b) => (b ? { ...b, x: Math.min(b.sx, e.clientX), y: Math.min(b.sy, e.clientY), w: Math.abs(e.clientX - b.sx), h: Math.abs(e.clientY - b.sy) } : b));
  // No lag: the region is there at once (the sheet is see-through, so in place it shows the live page under it); the screenshot of it
  // comes in the background and only then fills the sheet (needed for ⛶ full screen and for the picture). Meanwhile the sheet's own
  // lines / labels are hidden (they must not get into that screenshot) and ⛶ / 🗑 wait.
  const pickUp = async () => {
    const b = pickBox;
    if (!b || b.w < 12 || b.h < 12) { setPickBox(null); return; }  // a click: keep choosing
    await applyBox(b);
  };
  // the same region, given by the caller (startRect {x, y, w, h}: a page object's box, no mouse): clipped to the screen, at least 12 px
  useEffect(() => {
    if (!startRect) return;
    const x = Math.max(0, Math.round(startRect.x)), y = Math.max(0, Math.round(startRect.y));
    const w = Math.min(vp.w, Math.round(startRect.x + startRect.w)) - x, h = Math.min(vp.h, Math.round(startRect.y + startRect.h)) - y;
    if (w >= 12 && h >= 12) applyBox({ x, y, w, h });
    else if (onPicked) onPicked(null);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const applyBox = async (b) => {
    const k = Math.min(vp.w / b.w, vp.h / b.h);
    const reg = { x: b.x, y: b.y, w: b.w, h: b.h, fw: Math.round(b.w * k), fh: Math.round(b.h * k), img: null, url: '', ready: false };
    remap(region, reg);  // the drawing stays where it is on the page
    setRegion(reg); setFull(false); setPicking(false); setPickBox(null);
    if (onPicked) onPicked({ x: b.x, y: b.y, w: b.w, h: b.h });
    const s1 = await shoot(b);
    let img = null;
    if (s1.img) {
      const kx = s1.img.naturalWidth / vp.w, ky = s1.img.naturalHeight / vp.h;
      img = document.createElement('canvas');
      img.width = Math.max(1, Math.round(b.w * kx)); img.height = Math.max(1, Math.round(b.h * ky));
      img.getContext('2d').drawImage(s1.img, b.x * kx, b.y * ky, b.w * kx, b.h * ky, 0, 0, img.width, img.height);
    } else setErr('скриншот региона не получился: ' + s1.note);
    const url = img ? img.toDataURL('image/png') : '';
    setRegion((r) => (r === reg ? { ...reg, img, url, full: s1.img || null, ready: true } : r));  // still that region (not replaced / removed meanwhile)
  };

  // picture 2 of a region: the whole screenshot, outside dimmed, the region filled + outlined, a white-edged arrow pointing at it
  const overviewOf = async () => {
    const im = region.full;
    if (!im) return null;
    const kx = im.naturalWidth / vp.w, ky = im.naturalHeight / vp.h;
    const out = document.createElement('canvas');
    out.width = im.naturalWidth; out.height = im.naturalHeight;
    const g = out.getContext('2d');
    g.drawImage(im, 0, 0);
    g.scale(kx, ky);  // from here on: CSS px of the viewport
    const { x, y, w, h } = region;
    g.fillStyle = 'rgba(0,0,0,.35)';  // dim all but the region
    g.beginPath(); g.rect(0, 0, vp.w, vp.h); g.rect(x, y, w, h); g.fill('evenodd');
    g.fillStyle = 'rgba(255,60,60,.25)'; g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgb(255,60,60)'; g.lineWidth = 4; g.lineJoin = 'round'; g.strokeRect(x, y, w, h);
    // the arrow comes from the side with the most free space (none to spare: inside, from the corner to the centre)
    const free = { l: x, r: vp.w - x - w, t: y, b: vp.h - y - h };
    const side = Object.keys(free).reduce((a, s) => (free[s] > free[a] ? s : a), 'l');
    const gap = 6, lw = Math.max(8, Math.min(vp.w, vp.h) * 0.012), len = Math.min(Math.max(90, Math.min(vp.w, vp.h) * 0.2), free[side] - gap);
    let tip, dx, dy;
    if (len >= 50) {
      if (side === 'l') { tip = [x - gap, y + h / 2]; dx = 1; dy = 0; }
      else if (side === 'r') { tip = [x + w + gap, y + h / 2]; dx = -1; dy = 0; }
      else if (side === 't') { tip = [x + w / 2, y - gap]; dx = 0; dy = 1; }
      else { tip = [x + w / 2, y + h + gap]; dx = 0; dy = -1; }
    } else {
      const n = Math.hypot(w, h) || 1;
      tip = [x + w / 2, y + h / 2]; dx = w / n; dy = h / n;
    }
    const L = len >= 50 ? len : Math.min(w, h) * 0.4;
    const hl = Math.min(lw * 3.2, L * 0.6), hw = lw * 2.1, nx = -dy, ny = dx;
    const bx = tip[0] - dx * hl, by = tip[1] - dy * hl, tx = tip[0] - dx * L, ty = tip[1] - dy * L;
    g.beginPath();
    g.moveTo(tx + nx * lw / 2, ty + ny * lw / 2); g.lineTo(bx + nx * lw / 2, by + ny * lw / 2); g.lineTo(bx + nx * hw, by + ny * hw);
    g.lineTo(tip[0], tip[1]);
    g.lineTo(bx - nx * hw, by - ny * hw); g.lineTo(bx - nx * lw / 2, by - ny * lw / 2); g.lineTo(tx - nx * lw / 2, ty - ny * lw / 2);
    g.closePath();
    g.lineJoin = 'round'; g.lineWidth = lw * 0.7; g.strokeStyle = '#fff'; g.stroke();
    g.fillStyle = 'rgb(255,40,40)'; g.fill();
    const blob = await new Promise((res) => out.toBlob(res, 'image/png'));
    return blob ? new File([blob], 'overview.png', { type: 'image/png' }) : null;
  };

  // the picture: the page screenshot (or white) + the drawing + the labels; text = the spoken captions and the labels' words
  const compose = async () => {
    const c = cv.current;
    let shot = null, note = '';
    try {
      if (region) {  // the sheet is the region's picture: its cut-out (taken when it was chosen) + the drawing at full size
        setBusy('готовлю рисунок…');
        const out = document.createElement('canvas');
        out.width = c.width; out.height = c.height;
        const g = out.getContext('2d');
        if (region.img && !paper) g.drawImage(region.img, 0, 0, out.width, out.height);
        else { g.fillStyle = '#fff'; g.fillRect(0, 0, out.width, out.height); }
        g.drawImage(c, 0, 0);
        const words = textsRef.current.filter((t) => t.text.trim());
        for (const t of words) paintText(g, t, out.width / (c.clientWidth || 1));
        const blob = await new Promise((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error('не получилась картинка'))), 'image/png'));
        let text = `(регион страницы ${Math.round(region.w)}×${Math.round(region.h)} px от x${Math.round(region.x)} y${Math.round(region.y)})`;
        if (words.length) text += '\nНадписи на рисунке: ' + words.map((t) => `«${t.text.trim().replace(/\s+/g, ' ')}»`).join(', ');
        setBusy(onDone || embedded ? '' : 'отправляю…');
        let overview = null;
        try { overview = await overviewOf(); } catch (e) { overview = null; }  // the second picture is a bonus: never blocks sending
        return { file: new File([blob], 'drawing.png', { type: 'image/png' }), blob, text, overview };
      }
      if (!paper) {
        setBusy('снимаю страницу…');
        const hid = [];
        setHidden(true);
        for (const el of host.ownerDocument.querySelectorAll('#elitra-root, .ec-pagehost')) { hid.push([el, el.style.visibility]); el.style.visibility = 'hidden'; }
        try {
          await frame(); await frame(); await sleep(150);
          const r = await store.drawShot();
          if (r && r.ok && r.data) shot = await loadImage('data:image/png;base64,' + r.data);
          else { shot = await pageSnap(host.ownerDocument); if (!shot) note = (r && r.error) || 'нет ответа'; }
        } catch (e) { shot = await pageSnap(host.ownerDocument); if (!shot) note = errText(e); } finally {
          for (const [el, v] of hid) el.style.visibility = v;
          setHidden(false);
        }
      }
      setBusy('готовлю рисунок…');
      const out = document.createElement('canvas');
      if (shot) { out.width = shot.naturalWidth; out.height = shot.naturalHeight; } else { out.width = c.width; out.height = c.height; }
      const g = out.getContext('2d');
      if (shot) g.drawImage(shot, 0, 0, out.width, out.height);
      else { g.fillStyle = '#fff'; g.fillRect(0, 0, out.width, out.height); }
      g.drawImage(c, 0, 0, out.width, out.height);  // the drawing covers the whole viewport = the whole screenshot, whatever the scale
      const words = textsRef.current.filter((t) => t.text.trim());
      for (const t of words) paintText(g, t, out.width / (c.clientWidth || 1));
      const blob = await new Promise((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error('не получилась картинка'))), 'image/png'));
      const file = new File([blob], 'drawing.png', { type: 'image/png' });
      let text = '';
      const objs = groupStrokes(strokes.current);
      const sp = assignWords(objs, speech.current.done.concat(speech.current.part));
      if (sp.summary) text = (text ? text + '\n' : '') + 'Подписи к объектам на рисунке (по номерам): ' + sp.summary;
      if (words.length) text = (text ? text + '\n' : '') + 'Надписи на рисунке: ' + words.map((t) => `«${t.text.trim().replace(/\s+/g, ' ')}»`).join(', ');
      if (sp.loose) text = (text ? text + '\n' : '') + 'Сказано голосом: ' + sp.loose;
      if (!paper && !shot) text = (text ? text + '\n' : '') + '(скриншот страницы не получился: ' + note + ' — только рисунок, без страницы)';
      setBusy(onDone || embedded ? '' : 'отправляю…');
      return { file, blob, text };
    } catch (e) { setBusy(''); throw e; }
  };
  // hasRegion / regionPending: a region alone (nothing drawn) is content too; its screenshot may still be in flight (ready false)
  if (apiRef) apiRef.current = { compose, clear, isEmpty: () => !strokes.current.length && !textsRef.current.some((t) => t.text.trim()), hasRegion: () => !!region, regionPending: () => !!region && !region.ready };
  const send = async () => {
    if (busy) return;
    setErr('');
    if (stopMic.current) { stopMic.current(); stopMic.current = null; }  // nothing is said into the picture after Send
    try {
      const pic = await compose();
      const { file, blob } = pic;
      const text = [comment.trim(), pic.text].filter(Boolean).join('\n');
      if (onDone) { onDone({ file, blob, text }); return; }  // the caller uploads and sends it with its own message
      const up1 = await store.upload(file);
      store.send(text, null, [{ file: up1.file, url: URL.createObjectURL(blob) }]);
      onClose();
    } catch (e) {
      setErr('не отправлено: ' + errText(e));
      setBusy('');
    }
  };

  const B = (label, onClick, extra, title) => (
    <button type="button" className={'ecd-btn' + (extra === S.on ? ' ecd-on' : extra === S.primary ? ' ecd-primary' : '')} style={{ ...S.btn, ...extra }} title={title} onClick={onClick} disabled={!!busy}>{label}</button>
  );
  const dot = Math.max(2, Math.min(size, 60));
  const em = !!embedded;
  const colorSize = (em) => (<>
    <label style={S.grp}>{em ? null : 'Цвет'}
      <input type="color" value={color} disabled={!!busy} onChange={(e) => pickColor(e.target.value)} style={{ width: em ? 26 : 34, height: em ? 22 : 26, padding: 0, border: 0, background: 'none' }} />
    </label>
    <span style={{ ...S.grp, gap: em ? 4 : 5 }}>
      {PRESETS.map((p) => <button key={p} type="button" title={p} aria-label={'цвет ' + p} onClick={() => pickColor(p)}
        style={{ ...S.sw, ...(em ? { width: 16, height: 16 } : null), background: p, borderColor: color === p && !erase ? '#58a6ff' : '#6e7681' }} />)}
    </span>
    <label style={S.grp}>{em ? null : 'Размер'}
      <input type="range" min={1} max={60} value={size} disabled={!!busy} onChange={(e) => pickSize(+e.target.value)} style={{ width: em ? 96 : 110 }} title="толщина линии / размер новой надписи" />
      <span style={{ minWidth: em ? 30 : 38 }}>{size} px</span>
      {em ? (
        <span style={{ width: 24, height: 24, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: '#d0d7de', borderRadius: 5 }} title="так выглядит точка">
          <span style={{ width: Math.min(dot, 22), height: Math.min(dot, 22), borderRadius: '50%', background: erase ? '#fff' : color, border: erase ? '1px dashed #555' : 0, boxSizing: 'border-box' }} />
        </span>
      ) : (
        <span style={{ width: 62, height: 62, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: paper ? '#eee' : '#d0d7de', borderRadius: 6 }} title="так выглядит точка">
          <span style={{ width: dot, height: dot, borderRadius: '50%', background: erase ? '#fff' : color, border: erase ? '1px dashed #555' : 0, boxSizing: 'border-box' }} />
        </span>
      )}
    </label>
  </>);
  const tools = (<>
    {colorSize(em)}
    {B(em ? '🖌 Кисть' : 'Кисть', () => { setTextMode(false); setErase(false); }, !textMode && !erase ? S.on : null, 'рисовать: зажать и вести, двойной клик — линия без зажатия')}
    {B(em ? 'T Текст' : 'Текст', () => { setTextMode((v) => !v); setErase(false); }, textMode ? S.on : null, 'клик по листу — надпись; тянуть за сам текст, ↻ крутить, углы — растянуть, Delete — удалить')}
    {B('Ластик', () => { setErase((v) => !v); setTextMode(false); }, erase ? S.on : null, 'стирает свои линии')}
    {B('↶', undo, null, 'Отменить (Ctrl+Z)')}
    {B('▭ Регион', () => { setPicking((v) => !v); setPickBox(null); setTextMode(false); }, picking ? S.on : region ? S.on : null,
      'выбрать регион скриншота: обвести прямоугольник; ⛶ в его углу — на весь экран. Рисунок остаётся на своих местах страницы')}
    {B('Очистить', clear, null, 'стереть всё и вернуть регион на весь экран')}
    {B('По странице', () => setPaper(false), !paper ? S.on : null, 'прозрачный слой: рисуешь поверх страницы')}
    {B('Чистый лист', () => setPaper(true), paper ? S.on : null, 'белый фон')}
  </>);
  return createPortal(
    <div ref={rootRef} style={{ ...S.root, ...(em ? { zIndex: Z - 56 } : null), visibility: hidden ? 'hidden' : 'visible' }} data-ec-draw="1"
      onKeyDown={(e) => e.stopPropagation()} onKeyUp={(e) => e.stopPropagation()} onKeyPress={(e) => e.stopPropagation()}>
      <style>{'@keyframes ecd-ring{from{box-shadow:0 0 0 5px rgba(88,166,255,.7),0 0 30px 8px rgba(88,166,255,.5)}}@keyframes ecd-in{from{opacity:0;transform:scale(.6)}}'}</style>
      {!region && !shotting ? <div style={{ position: 'absolute', inset: 0, background: paper ? '#fff' : 'rgba(0,0,0,0.04)' }} /> : null}
      {region ? (  // dim everything but the sheet: one hole that glides with it (in place ↔ full screen), darker when full
        <div style={{ position: 'absolute', left: stage.left, top: stage.top, width: stage.fw * stage.sc, height: stage.fh * stage.sc, pointerEvents: 'none',
          boxShadow: `0 0 0 300vmax rgba(0,0,0,${full ? 0.82 : 0.55})`, transition: glide ? `all ${EASE}` : 'none', visibility: shotting ? 'hidden' : 'visible' }} />
      ) : null}
      <div style={{ position: 'absolute', left: 0, top: 0, width: stage.fw, height: stage.fh, transformOrigin: '0 0',
        transform: `translate(${stage.left}px, ${stage.top}px) scale(${stage.sc})`, transition: glide ? `transform ${EASE}` : 'none',
        animation: region ? 'ecd-ring .9s cubic-bezier(.22,1,.36,1)' : 'none',
        background: !region ? 'none' : paper ? '#fff' : region.url ? `center / 100% 100% no-repeat url(${region.url})` : 'transparent',  // not shot yet: see-through
        boxShadow: region && !shotting ? '0 0 0 1.5px rgba(88,166,255,.9), 0 8px 40px rgba(0,0,0,.45)' : 'none' }}>
      <canvas ref={cv} style={{ ...S.canvas, cursor: textMode ? CUR_TEXT : brushCursor(size, color, erase), visibility: shotting ? 'hidden' : 'visible' }}
        title={textMode ? 'Текст: клик — надпись здесь' : latched ? 'Линия тянется за курсором: клик — закончить' : 'Рисовать: зажать и вести, или двойной клик — линия пойдёт за курсором без зажатия'}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={textMode ? undefined : dbl} onContextMenu={(e) => e.preventDefault()} />
      {texts.map((t) => {
        const on = sel === t.id, ed = editing === t.id;
        return (
          <div key={t.id} data-ec-text="1" style={{ visibility: shotting ? 'hidden' : 'visible', position: 'absolute', left: t.x, top: t.y, transform: `translateX(-50%) rotate(${t.rot}rad)`, transformOrigin: '50% 0' }}>
            <div ref={edRef(t)} contentEditable="plaintext-only" suppressContentEditableWarning spellCheck={false}
              onPointerDown={(e) => startGesture(e, t, 'body')}
              onInput={(e) => updText(t.id, { text: e.currentTarget.innerText })}
              onFocus={() => { setSel(t.id); setEditing(t.id); }}
              onBlur={(e) => { const v = e.currentTarget.innerText; setEditing((x) => (x === t.id ? null : x)); if (!v.trim()) dropText(t.id); }}
              style={{ font: TEXT_FONT(t.fs), color: t.color, textShadow: textShadow(t), whiteSpace: 'pre', textAlign: 'center', minWidth: '1ch', minHeight: '1.2em',
                padding: '2px 6px', borderRadius: 4, outline: on ? (ed ? '1.5px solid #58a6ff' : '1.5px dashed #58a6ff') : 'none', outlineOffset: 2,
                cursor: 'move', caretColor: t.color, userSelect: 'none', WebkitUserSelect: 'none', background: 'transparent' }} />
            {on ? (<>
              <div style={{ position: 'absolute', left: '50%', top: -30, width: 2, height: 30, marginLeft: -1, background: '#1f6feb', pointerEvents: 'none' }} />
              <div style={{ position: 'absolute', left: '50%', top: -4, width: 8, height: 8, marginLeft: -4, borderRadius: '50%', background: '#1f6feb', border: '1.5px solid #fff', boxSizing: 'border-box', pointerEvents: 'none' }} />
              <div title="Крутить вокруг этой точки (Shift — по 15°)" style={{ ...HANDLE, width: 26, height: 26, left: '50%', top: -54, marginLeft: -13, cursor: 'grab' }}
                onPointerDown={(e) => startGesture(e, t, 'rot')}>{ROT_ICON}</div>
              <label title="Размер шрифта" onPointerDown={(e) => e.stopPropagation()}
                style={{ position: 'absolute', left: 'calc(50% + 20px)', top: -52, display: 'flex', alignItems: 'center', gap: 5, padding: '2px 8px', borderRadius: 11,
                  background: 'rgba(22,27,34,.92)', color: '#e6edf3', font: '600 11px/1 system-ui, Arial, sans-serif', whiteSpace: 'nowrap', boxShadow: '0 1px 5px rgba(0,0,0,.4)' }}>
                Aa
                <input type="range" min={8} max={200} value={t.fs} onChange={(e) => updText(t.id, { fs: +e.target.value })} style={{ width: 90, margin: 0 }} />
                <span style={{ minWidth: 24, textAlign: 'right' }}>{t.fs}</span>
              </label>
              {[['left', 'top', 'nwse'], ['right', 'top', 'nesw'], ['left', 'bottom', 'nesw'], ['right', 'bottom', 'nwse']].map(([h, v, c]) => (
                <div key={h + v} title="Растянуть / сжать от точки поворота" style={{ ...CORNER, [h]: -7, [v]: -7, cursor: c + '-resize' }}
                  onPointerDown={(e) => startGesture(e, t, 'scale')} />
              ))}
              <div title="Удалить (Delete)" style={{ ...HANDLE, right: -34, top: -10, background: '#da3633', cursor: 'pointer' }}
                onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); dropText(t.id); }}>✕</div>
            </>) : null}
          </div>
        );
      })}
      </div>
      {region && region.ready ? (  // 🗑 left of ⛶: no region any more, the sheet is the whole screen again (a region change wipes the drawing)
        <button type="button" title="Убрать регион: снова весь экран (рисунок остаётся на своих местах)" onClick={resetRegion} onPointerDown={(e) => e.stopPropagation()}
          style={{ position: 'absolute', left: stage.left + stage.fw * stage.sc - 80, top: stage.top + stage.fh * stage.sc - 40, width: 34, height: 34, borderRadius: 8,
            border: '1px solid rgba(255,255,255,.7)', background: 'rgba(160,30,30,.9)', color: '#fff', cursor: 'pointer', padding: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 10px rgba(0,0,0,.5)', transition: glide ? `left ${EASE}, top ${EASE}` : 'none', animation: 'ecd-in .35s .15s cubic-bezier(.22,1,.36,1) backwards', zIndex: 2 }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block', pointerEvents: 'none' }}>
            <path d="M3 6h18 M8 6V4h8v2 M19 6l-1 14H6L5 6 M10 11v6 M14 11v6" />
          </svg>
        </button>
      ) : null}
      {region && region.ready ? (  // ⛶ in the region's corner: blow it up; in full screen the same corner of the sheet: back
        <button type="button" title={full ? 'Назад: регион на своём месте (рисунок сохранится)' : 'На весь экран: рисовать по региону крупно'}
          onClick={() => setFull((v) => !v)} onPointerDown={(e) => e.stopPropagation()}
          style={{ position: 'absolute', left: stage.left + stage.fw * stage.sc - 40, top: stage.top + stage.fh * stage.sc - 40, width: 34, height: 34, borderRadius: 8,
            border: '1px solid rgba(255,255,255,.7)', background: 'rgba(22,27,34,.88)', color: '#fff', font: '700 17px/1 system-ui, Arial, sans-serif', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 10px rgba(0,0,0,.5)', transition: glide ? `left ${EASE}, top ${EASE}` : 'none', animation: 'ecd-in .35s .15s cubic-bezier(.22,1,.36,1) backwards', zIndex: 2 }}>
          {full ? '⤡' : '⛶'}
        </button>
      ) : null}
      {region && region.ready && full && !picking && !shotting ? (  // full screen: the window is away, so colour / size / tools float on the stage
        <div className="ecd-bar ecd-full" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}
          style={{ position: 'absolute', left: 0, right: 0, top: 10, margin: '0 auto', width: 'fit-content', maxWidth: 'calc(100vw - 16px)', display: 'flex', flexWrap: 'wrap', gap: 6,
            alignItems: 'center', justifyContent: 'center', padding: '5px 8px', borderRadius: 10, background: 'rgba(22,27,34,.88)', border: '1px solid rgba(255,255,255,.7)',
            color: '#e6edf3', font: '12px/1.2 system-ui, Segoe UI, Arial, sans-serif', boxSizing: 'border-box', boxShadow: '0 2px 10px rgba(0,0,0,.5)', touchAction: 'manipulation',
            animation: 'ecd-in .35s .15s cubic-bezier(.22,1,.36,1) backwards', zIndex: 2 }}>
          {colorSize(true)}
          {B('🖌 Кисть', () => { setTextMode(false); setErase(false); }, !textMode && !erase ? S.on : null, 'рисовать')}
          {B('T Текст', () => { setTextMode((v) => !v); setErase(false); }, textMode ? S.on : null, 'клик по листу — надпись')}
          {B('Ластик', () => { setErase((v) => !v); setTextMode(false); }, erase ? S.on : null, 'стирает свои линии')}
          {B('↶', undo, null, 'Отменить (Ctrl+Z)')}
        </div>
      ) : null}
      {picking ? (  // choosing a region: drag a rectangle; outside it dims
        <div style={{ position: 'absolute', inset: 0, cursor: CUR_REGION, zIndex: 3, background: pickBox && pickBox.w ? 'none' : 'rgba(0,0,0,.25)', touchAction: 'none' }}
          onPointerDown={pickDown} onPointerMove={pickMove} onPointerUp={pickUp} onPointerCancel={() => setPickBox(null)}>
          {pickBox && pickBox.w ? <div style={{ position: 'absolute', left: pickBox.x, top: pickBox.y, width: pickBox.w, height: pickBox.h,
            boxShadow: '0 0 0 300vmax rgba(0,0,0,.55)', outline: pickBox.done ? 'none' : '2px dashed #58a6ff', pointerEvents: 'none' }} /> : null}
          {!pickBox ? <div style={{ position: 'absolute', left: '50%', top: 16, transform: 'translateX(-50%)', ...S.status, bottom: 'auto' }}>Обведи регион мышью · Esc — отмена</div> : null}
        </div>
      ) : null}
      {embedded ? null : (
      <div className="ecd-bar" style={S.bar} onPointerDown={(e) => e.stopPropagation()}>
        {tools}
        <input type="text" value={comment} placeholder="Комментарий" aria-label="Комментарий" disabled={!!busy} className="ecd-text" style={S.text}
          onChange={(e) => setComment(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        {B(onDone ? 'Готово' : 'Отправить Claude', send, S.primary, onDone ? 'рисунок прикрепится к сообщению' : undefined)}
        <button type="button" className="ecd-btn" style={S.btn} title="Esc" onClick={onClose} disabled={!!busy}>Закрыть</button>
      </div>
      )}
      {embedded && barHost ? createPortal(<div className="ecd-bar ecd-embed" style={S.ebar} onPointerDown={(e) => e.stopPropagation()}>{tools}</div>, barHost) : null}
      {mic ? <div className="ecd-status" style={{ ...S.status, left: 12, bottom: 12, transform: 'none', opacity: 0.9 }}>{mic}</div> : null}
      {busy || err ? <div className="ecd-status" style={{ ...S.status, bottom: 48, color: err ? '#ff7b72' : '#e6edf3' }}>{err || busy}</div> : null}
    </div>,
    host);
}
