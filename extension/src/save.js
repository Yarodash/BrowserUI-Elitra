// Op save: a picture, a video, a drawing, a linked file or what a «Download» button gives -> a file on Yarik's disk; the answer is its
// full path (bg/files.js stores it).
import { clip, squash } from './core.js';
import { bg } from './rpc.js';
import { actionGlow } from './cursor.js';
import { all, as_bool, findTarget, looksLikeSend } from './dom.js';
import { realClick } from './real.js';

const PIECE = 3 << 20;
const asUrl = (blob) => new Promise((ok, bad) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => bad(f.error); f.readAsDataURL(blob); });
export async function grab(url, key) {  // a blob: URL of this frame's site, in pieces: messages take text only
  if (!url.startsWith('blob:' + location.origin + '/')) return;
  try {
    const blob = await (await fetch(url)).blob();
    for (let i = 0; i === 0 || i < blob.size; i += PIECE) {
      await bg('part', { key, data: (await asUrl(blob.slice(i, i + PIECE))).split(',')[1] || '', type: blob.type, last: i + PIECE >= blob.size });
    }
  } catch (e) { bg('part', { key, error: 'the page has thrown the file away already' }).catch(() => {}); }
}

async function sourceOf(el) {  // -> {url, image?, link?, name?} | null: nothing to take, press it
  const tag = el.tagName.toLowerCase();
  if (tag === 'picture' && el.querySelector('img')) return sourceOf(el.querySelector('img'));
  if (tag === 'img' || (tag === 'input' && el.type === 'image')) return { url: el.currentSrc || el.src, image: true };
  if (tag === 'video' || tag === 'audio') {
    const url = el.currentSrc || el.src;
    if (!url || /^blob:/.test(url)) throw new Error('this player gets its video as a stream, there is no file to save; its pictures: op video');
    return { url };
  }
  if (tag === 'canvas') {
    let b = null;
    try { b = await new Promise((r) => el.toBlob(r)); } catch (e) { /* tainted: a picture of another site is in it */ }
    if (!b) throw new Error('the site does not let this canvas be read: take a screenshot');
    return { url: await asUrl(b), name: (el.id || 'canvas') + '.png' };
  }
  if (tag === 'svg') {
    const c = el.cloneNode(true);
    c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    return { url: await asUrl(new Blob([new XMLSerializer().serializeToString(c)], { type: 'image/svg+xml' })), name: (el.id || 'drawing') + '.svg' };
  }
  if (tag === 'a' && /^(https?|blob|data):/.test(el.href) && el.href.split('#')[0] !== location.href.split('#')[0]) return { url: el.href, link: !el.hasAttribute('download'), name: el.download };
  if (/^(iframe|embed|object)$/.test(tag)) return { url: el.src || el.data };
  if (/^(a|button|input|label|summary)$/.test(tag) || el.closest('button,[role=button],a')) return null;
  const inner = el.querySelectorAll('img,video,canvas'), back = /url\(["']?(.*?)["']?\)/.exec(getComputedStyle(el).backgroundImage);
  return inner.length === 1 ? sourceOf(inner[0]) : back ? { url: back[1], image: true } : null;
}
async function press(el, cmd) {
  const text = squash(el.innerText || el.value || el.getAttribute('aria-label') || el.title || ''), b = el.closest('button,input,[role=button]');
  if (b && looksLikeSend(b) && !/download|export|save|print|скач|загруз|завантаж|експорт|экспорт|сохран|збере|pobierz|pdf|csv|xlsx?|docx?|zip/i.test(text)) throw new Error('refused: a send / submit button («' + clip(text, 60) + '»): Yarik presses it himself');
  const since = await bg('expect');
  await realClick({ selector: cmd.selector, real: true });
  return bg('caught', { since, ms: Math.max(5, (Number(cmd.timeout) || 120) - 15) * 1000 });
}
export async function saveOp(cmd) {  // url | selector (all: every match, at most 100); name
  if (cmd.url) return { files: [await bg('save', { url: new URL(cmd.url, location.href).href, name: cmd.name })] };
  const many = as_bool(cmd.all), els = many ? all(cmd.selector) : [findTarget(cmd.selector)], files = [], errors = [], seen = new Set();
  if (!els.length) throw new Error('not found: ' + cmd.selector);
  actionGlow(els[0], 'сохраняю файл');
  for (const el of els.slice(0, 100)) {
    try {
      const s = await sourceOf(el);
      if (s && seen.has(s.url)) continue;
      if (s && !s.url) throw new Error('an empty address in <' + el.tagName.toLowerCase() + '>');
      if (!s && many) throw new Error('no file in <' + el.tagName.toLowerCase() + '>');
      if (s) seen.add(s.url);
      let f = s && await bg('save', { ...s, name: cmd.name || s.name });
      if (!f || f.page) {
        if (many) throw new Error('a page, not a file: ' + clip(s.url, 120));
        f = await press(el, cmd);
      }
      files.push(f);
    } catch (e) { if (!many) throw e; errors.push(clip(e.message, 200)); }
  }
  if (!files.length) throw new Error('nothing saved: ' + errors.slice(0, 3).join('; '));
  return { files, ...(errors.length ? { failed: errors.length, errors: errors.slice(0, 10) } : {}), ...(els.length > 100 ? { left: els.length - 100 } : {}) };
}
