// Pure logic for «рисование + голос» (no React, no DOM except drawMarkers' canvas context): strokes -> numbered objects,
// spoken words -> the object that was being drawn when the word was said, markers (number + text) painted on a canvas.
// strokes: [{pts:[{x,y}], t0, t1, erase?}] (CSS px, Date.now() ms); words: [{w, t}] (t = unix ms, when the recogniser showed it).

export const DEFAULTS = {
  dist: 50,      // px between bboxes: closer = the same object
  gap: 1800,     // ms between strokes: shorter = the same object
  lag: 400,       // ms the recogniser needs: a word shown at t was said at about t - lag
  tol: 300,       // ms around [t0, t1] of an object that still count as «while drawing it»
};

export function strokeBox(st) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of st.pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
  const r = (st.size || 0) / 2;
  return { x0: x0 - r, y0: y0 - r, x1: x1 + r, y1: y1 + r };
}

const union = (a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) });
export function boxDist(a, b) {
  const dx = Math.max(0, a.x0 - b.x1, b.x0 - a.x1), dy = Math.max(0, a.y0 - b.y1, b.y0 - a.y1);
  return Math.hypot(dx, dy);
}

// Strokes close in place AND in time are one object. Ids = 1.. in order of first appearance. Erasers are ignored.
export function groupStrokes(strokes, opt) {
  const o = { ...DEFAULTS, ...(opt || {}) };
  const list = strokes.filter((s) => !s.erase && s.pts && s.pts.length).sort((a, b) => a.t0 - b.t0);
  const objs = [];
  for (const st of list) {
    const box = strokeBox(st);
    let best = null, bd = Infinity;
    for (const ob of objs) {
      if (st.t0 - ob.t1 > o.gap) continue;
      const d = boxDist(box, ob.bbox);
      if (d <= o.dist && d < bd) { best = ob; bd = d; }
    }
    if (best) {
      best.strokes.push(st);
      best.bbox = union(best.bbox, box);
      best.t0 = Math.min(best.t0, st.t0);
      best.t1 = Math.max(best.t1, st.t1 == null ? st.t0 : st.t1);
    } else {
      objs.push({ id: objs.length + 1, strokes: [st], bbox: box, t0: st.t0, t1: st.t1 == null ? st.t0 : st.t1 });
    }
  }
  return objs;
}

function span(ob, t, tol) {  // distance from t to the object's drawing interval (0 inside, with tolerance)
  const a = ob.t0 - tol, b = ob.t1 + tol;
  return t < a ? a - t : t > b ? t - b : 0;
}

// Each word goes to the object drawn at the moment it was said, else to the one nearest in time. Order is kept.
// Returns {texts: {id: 'words'}, summary: '1: …, 2: …', loose: 'words when nothing is drawn'}.
export function assignWords(objects, words, opt) {
  const o = { ...DEFAULTS, ...(opt || {}) };
  const parts = {};
  const loose = [];
  for (const wd of words || []) {
    if (!wd || !wd.w) continue;
    if (!objects.length) { loose.push(wd.w); continue; }
    const t = wd.t - o.lag;
    let best = null, bd = Infinity, bc = Infinity;
    for (const ob of objects) {
      const d = span(ob, t, o.tol), c = Math.abs(t - (ob.t0 + ob.t1) / 2);
      if (d < bd || (d === bd && c < bc)) { best = ob; bd = d; bc = c; }
    }
    (parts[best.id] = parts[best.id] || []).push(wd.w);
  }
  const texts = {};
  for (const id of Object.keys(parts)) texts[id] = parts[id].join(' ');
  const summary = objects.filter((ob) => texts[ob.id]).map((ob) => ob.id + ': ' + texts[ob.id]).join(', ');
  return { texts, summary, loose: loose.join(' ') };
}

function wrap(ctx, text, maxW) {
  const lines = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const test = line ? line + ' ' + word : word;
    if (line && ctx.measureText(test).width > maxW) { lines.push(line); line = word; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

// Paints «number in a circle» at each object's top-left and the spoken text next to the bbox: white on a dark plate, kept inside w x h.
export function drawMarkers(ctx, objects, texts, w, h, scale) {
  const k = scale || 1;
  ctx.save();
  ctx.textBaseline = 'middle';
  const fs = Math.round(15 * k), pad = 5 * k, r = 11 * k, lh = fs + 3 * k, maxW = Math.min(260 * k, w * 0.6);
  for (const ob of objects) {
    const b = { x0: ob.bbox.x0 * k, y0: ob.bbox.y0 * k, x1: ob.bbox.x1 * k, y1: ob.bbox.y1 * k };
    const cx = Math.min(Math.max(r + 1, b.x0), w - r - 1), cy = Math.min(Math.max(r + 1, b.y0), h - r - 1);
    ctx.font = 'bold ' + fs + 'px system-ui, Segoe UI, Arial, sans-serif';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#0d1117'; ctx.fill();
    ctx.lineWidth = 2 * k; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
    ctx.fillText(String(ob.id), cx, cy + 1);
    const text = texts[ob.id];
    if (!text) continue;
    ctx.font = fs + 'px system-ui, Segoe UI, Arial, sans-serif';
    const lines = wrap(ctx, text, maxW - 2 * pad);
    const tw = Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 2 * pad), th = lines.length * lh + 2 * pad - 3 * k;
    let x = cx + r + 4 * k, y = b.y1 + 4 * k;  // under the object, beside the number
    if (y + th > h) y = Math.max(0, b.y0 - th - 4 * k);  // no room below: above
    x = Math.min(Math.max(0, x), Math.max(0, w - tw));
    y = Math.min(Math.max(0, y), Math.max(0, h - th));
    ctx.fillStyle = 'rgba(13,17,23,.88)';
    ctx.fillRect(x, y, tw, th);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'left';
    lines.forEach((l, i) => ctx.fillText(l, x + pad, y + pad + lh / 2 - 1.5 * k + i * lh));
  }
  ctx.restore();
}
