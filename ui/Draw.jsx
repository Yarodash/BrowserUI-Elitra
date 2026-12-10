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

const loadImage = (src) => new Promise((resolve, reject) => {
  const im = new Image();
  im.onload = () => resolve(im);
  im.onerror = () => reject(new Error('скриншот не открылся'));
  im.src = src;
});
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
  status: { position: 'absolute', left: '50%', bottom: 14, transform: 'translateX(-50%)', background: 'rgba(22,27,34,.96)', color: '#e6edf3', padding: '7px 14px', borderRadius: 8, font: '13px system-ui, Arial, sans-serif' },
};

export function DrawOverlay({ store, host, onClose, onDone }) {  // onDone({file, blob, text}): hand the picture back instead of sending it (right-click window)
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
    if (objs.length) drawMarkers(ctx, objs, assignWords(objs, speech.current.done.concat(speech.current.part)).texts, c.clientWidth, c.clientHeight, 1);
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

  useEffect(() => {  // the microphone lives as long as the sheet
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

  const undo = useCallback(() => { strokes.current.pop(); setCount(strokes.current.length); redraw(); }, [redraw]);
  const clear = () => { strokes.current = []; speech.current = { done: [], part: [] }; setCount(0); redraw(); };
  useEffect(() => {  // Esc closes, Ctrl+Z undoes (not while typing the comment); the page gets none of the keys meanwhile
    const k = (e) => {
      const typing = e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'color' && e.target.type !== 'range';
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!live.current.busy) onClose(); }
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
    return { x: e.clientX - r.left, y: e.clientY - r.top, w: pen && e.pressure > 0 ? 0.25 + e.pressure * 1.5 : 1 };
  };
  const down = (e) => {
    if (e.button > 0 && e.pointerType === 'mouse') return;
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
    if (!st || st.id !== e.pointerId) return;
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

  const send = async () => {
    if (busy) return;
    setErr('');
    if (stopMic.current) { stopMic.current(); stopMic.current = null; }  // nothing is said into the picture after Send
    const c = cv.current;
    let shot = null, note = '';
    try {
      if (!paper) {
        setBusy('снимаю страницу…');
        const hid = [];
        setHidden(true);
        for (const el of host.ownerDocument.querySelectorAll('#elitra-root, .ec-pagehost')) { hid.push([el, el.style.visibility]); el.style.visibility = 'hidden'; }
        try {
          await frame(); await frame(); await sleep(150);
          const r = await store.drawShot();
          if (r && r.ok && r.data) shot = await loadImage('data:image/png;base64,' + r.data);
          else note = (r && r.error) || 'нет ответа';
        } catch (e) { note = errText(e); } finally {
          for (const [el, v] of hid) el.style.visibility = v;
          setHidden(false);
        }
      }
      setBusy(onDone ? 'готовлю рисунок…' : 'отправляю…');
      const out = document.createElement('canvas');
      if (shot) { out.width = shot.naturalWidth; out.height = shot.naturalHeight; } else { out.width = c.width; out.height = c.height; }
      const g = out.getContext('2d');
      if (shot) g.drawImage(shot, 0, 0, out.width, out.height);
      else { g.fillStyle = '#fff'; g.fillRect(0, 0, out.width, out.height); }
      g.drawImage(c, 0, 0, out.width, out.height);  // the drawing covers the whole viewport = the whole screenshot, whatever the scale
      const blob = await new Promise((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error('не получилась картинка'))), 'image/png'));
      const file = new File([blob], 'drawing.png', { type: 'image/png' });
      let text = comment.trim();
      const objs = groupStrokes(strokes.current);
      const sp = assignWords(objs, speech.current.done.concat(speech.current.part));
      if (sp.summary) text = (text ? text + '\n' : '') + 'Подписи к объектам на рисунке (по номерам): ' + sp.summary;
      if (sp.loose) text = (text ? text + '\n' : '') + 'Сказано голосом: ' + sp.loose;
      if (!paper && !shot) text = (text ? text + '\n' : '') + '(скриншот страницы не получился: ' + note + ' — только рисунок, без страницы)';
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
  return createPortal(
    <div ref={rootRef} style={{ ...S.root, visibility: hidden ? 'hidden' : 'visible' }} data-ec-draw="1"
      onKeyDown={(e) => e.stopPropagation()} onKeyUp={(e) => e.stopPropagation()} onKeyPress={(e) => e.stopPropagation()}>
      <div style={{ position: 'absolute', inset: 0, background: paper ? '#fff' : 'rgba(0,0,0,0.04)' }} />
      <canvas ref={cv} style={S.canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()} />
      <div className="ecd-bar" style={S.bar} onPointerDown={(e) => e.stopPropagation()}>
        <label style={S.grp}>Цвет
          <input type="color" value={color} disabled={!!busy} onChange={(e) => { setColor(e.target.value); setErase(false); }} style={{ width: 34, height: 26, padding: 0, border: 0, background: 'none' }} />
        </label>
        <span style={S.grp}>
          {PRESETS.map((p) => <button key={p} type="button" title={p} aria-label={'цвет ' + p} onClick={() => { setColor(p); setErase(false); }} style={{ ...S.sw, background: p, borderColor: color === p && !erase ? '#58a6ff' : '#6e7681' }} />)}
        </span>
        <label style={S.grp}>Размер
          <input type="range" min={1} max={60} value={size} disabled={!!busy} onChange={(e) => setSize(+e.target.value)} style={{ width: 110 }} />
          <span style={{ minWidth: 38 }}>{size} px</span>
          <span style={{ width: 62, height: 62, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: paper ? '#eee' : '#d0d7de', borderRadius: 6 }} title="так выглядит точка">
            <span style={{ width: dot, height: dot, borderRadius: '50%', background: erase ? '#fff' : color, border: erase ? '1px dashed #555' : 0, boxSizing: 'border-box' }} />
          </span>
        </label>
        {B('Ластик', () => setErase((v) => !v), erase ? S.on : null, 'стирает свои линии')}
        {B('Отменить', undo, null, 'Ctrl+Z')}
        {B('Очистить', clear, null)}
        {B('По странице', () => setPaper(false), !paper ? S.on : null, 'прозрачный слой: рисуешь поверх страницы')}
        {B('Чистый лист', () => setPaper(true), paper ? S.on : null, 'белый фон')}
        <input type="text" value={comment} placeholder="Комментарий" aria-label="Комментарий" disabled={!!busy} className="ecd-text" style={S.text}
          onChange={(e) => setComment(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        {B(onDone ? 'Готово' : 'Отправить Claude', send, S.primary, onDone ? 'рисунок прикрепится к сообщению' : undefined)}
        <button type="button" className="ecd-btn" style={S.btn} title="Esc" onClick={onClose} disabled={!!busy}>Закрыть</button>
      </div>
      <div className="ecd-status" style={{ ...S.status, left: 12, bottom: 12, transform: 'none', opacity: 0.9 }}>{mic}</div>
      {busy || err ? <div className="ecd-status" style={{ ...S.status, bottom: 48, color: err ? '#ff7b72' : '#e6edf3' }}>{err || busy}</div> : null}
    </div>,
    host);
}
