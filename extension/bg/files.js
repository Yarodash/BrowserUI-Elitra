// Files of a site for Claude: they land in one folder of the Elitra server (uploads/files/<session>/, POST /save of the bridge), and Claude
// gets the full path at once. Chrome's own way ends in its downloads folder or, with «ask where to save» on, in a window that waits for
// Yarik. So a download that Claude's op starts (arm) is taken over before Chrome asks: fetched here with the site's cookies, then
// cancelled in Chrome. What cannot be fetched a second time goes on in Chrome. Yarik's own downloads are never touched; Claude only
// hears where they went, if the tab is bound.
import { PORTS } from './net.js';
import { childs, hold, isHeld, onEvent, release, send, using } from './debugger.js';
import { hide, tellClaude, until } from './inspect.js';
import * as tabs from './tabs.js';

const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const kindOf = (r) => (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
function nameOf(r) {  // Content-Disposition: filename*=UTF-8''… before filename="…"
  const d = r.headers.get('content-disposition') || '', star = /filename\*\s*=\s*[\w-]*'[^']*'([^;]+)/i.exec(d), plain = /filename\s*=\s*(?:"([^"]+)"|([^;]+))/i.exec(d);
  try { if (star) return decodeURIComponent(star[1].trim()); } catch (e) { /* not UTF-8 */ }
  return plain ? (plain[1] || plain[2]).trim() : '';
}
const fromUrl = (url) => { try { const u = new URL(url); return /^https?:/.test(u.protocol) ? decodeURIComponent(u.pathname.split('/').pop()) : ''; } catch (e) { return ''; } };

async function store(tabId, blob, { name, url, type, kind }) {  // -> {path, size, type, url}
  const q = new URLSearchParams({ tab: (tabs.get(tabId) || {}).id || '', name: name || fromUrl(url), url: /^https?:/.test(url || '') ? hide(url).slice(0, 500) : '', type: type || blob.type || '', kind: kind || 'save' });
  const r = await fetch(`http://127.0.0.1:${PORTS.bridge}/save?${q}`, { method: 'POST', headers: { 'X-Claude-Bridge': '1', 'Content-Type': 'application/octet-stream' }, body: blob });
  const d = await r.json().catch(() => ({ error: 'HTTP ' + r.status }));
  if (!d.ok) throw new Error('мост не принял файл: ' + d.error);
  return d.file;
}

// ---- the bytes of a URL
const parts = new Map();  // key -> {chunks, done(blob), fail}: a blob: URL lives only in its page, whose content script sends it in pieces (src/save.js)
export function part({ key, data, type, last, error }) {
  const p = parts.get(key);
  if (!p) return false;
  if (error) p.fail(new Error(error));
  else { p.chunks.push(bytes(data)); if (last) p.done(new Blob(p.chunks, { type })); }
  return true;
}
async function fromPage(tabId, url) {
  const key = crypto.randomUUID();
  try {
    return await new Promise((done, fail) => {
      parts.set(key, { chunks: [], done, fail });
      setTimeout(fail, 60000, new Error('the page did not give the file'));
      chrome.tabs.sendMessage(tabId, { grab: url, key }).catch(fail);
    });
  } finally { parts.delete(key); }
}
const loaded = (tabId, url) => using(tabId, 'files', ['frames'], async () => {  // what the page has loaded already: the very picture on the screen, no new request
  for (const s of ['', ...childs(tabId)]) {
    const walk = async (f) => {
      const r = f.resources.find((x) => x.url === url && !x.failed && !x.canceled);
      if (r) {
        const c = await send(tabId, 'Page.getResourceContent', { frameId: f.frame.id, url }, s);
        return new Blob([c.base64Encoded ? bytes(c.content) : c.content], { type: r.mimeType });
      }
      for (const k of f.childFrames || []) { const b = await walk(k); if (b) return b; }
      return null;
    };
    const tree = await send(tabId, 'Page.getResourceTree', {}, s).catch(() => null), b = tree && await walk(tree.frameTree).catch(() => null);
    if (b && b.size) return b;
  }
  return null;
});
async function get(url) {
  const r = await fetch(url, { credentials: 'include' });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${hide(url).slice(0, 200)}`);
  return r;
}
// {url, name, image: shown on the page, link: an <a>; a page behind it is not a file} -> {path, …} | {page: true}
export async function save({ url, name, image, link }, tabId) {
  if (/^blob:/.test(url)) return store(tabId, await fromPage(tabId, url), { name, url });
  if (!/^(https?|data):/.test(url)) throw new Error('not a file address: ' + String(url).slice(0, 100));
  const shown = () => (image && /^http/.test(url) ? loaded(tabId, url).catch(() => null) : null);
  let b = isHeld(tabId) ? await shown() : null, r;
  if (!b) try { r = await get(url); } catch (e) {  // the site gives it only to its own pages
    b = await shown();
    if (!b) throw e;
  }
  if (b) return store(tabId, b, { name, url });
  if (link && /html/.test(kindOf(r))) { r.body.cancel(); return { page: true }; }
  return store(tabId, await r.blob(), { name: name || nameOf(r) || fromUrl(r.url), url: r.url || url, type: kindOf(r) });
}

// ---- downloads
const armed = new Map(), pressing = new Set();  // tabId -> until; tabs where op save has pressed a button
const begun = [];  // {tabId, url, name, at, claude, taken, chrome: left to Chrome, end: promise of {file} | {error}}
const live = (tabId) => (armed.get(tabId) || 0) > Date.now();
onEvent(undefined, (method, p, s, tabId) => { if (method === 'Page.downloadWillBegin') begin(tabId, p.url, p.suggestedFilename, live(tabId)); });
function begin(tabId, url, name, claude) {
  const d = { tabId, url, name, at: Date.now(), claude, taken: false, chrome: false }, said = hide(url).slice(0, 300);
  d.end = new Promise((r) => { d.finish = r; });
  d.end.then(({ file, error }) => tellClaude(tabId, { type: 'download', url: said, state: file ? 'complete' : 'interrupted', path: file ? file.path : name, ...(error ? { error } : {}) }));
  begun.push(d); if (begun.length > 50) begun.shift();
  tellClaude(tabId, { type: 'download', url: said, state: 'started', path: name });
  if (!claude) follow(d);
  return d;
}
async function follow(d, id) {  // Chrome does it: where does it go?
  d.chrome = true;
  let item;
  await until(30 * 60000, async () => {
    [item] = await chrome.downloads.search(id === undefined ? { url: d.url, startedAfter: new Date(d.at - 5000).toISOString(), orderBy: ['-startTime'], limit: 1 } : { id });
    return item ? item.state !== 'in_progress' : Date.now() - d.at > 60000;
  }, 1000);
  d.finish(item && item.state === 'complete' ? { file: { path: item.filename, size: item.fileSize, type: item.mime } } : { error: (item && item.error) || 'it did not begin' });
}
function naming(item, suggest) {  // Chrome has the server's answer and wants a name; until suggest() it shows no window (it waits about 15 s)
  take(item).then(suggest0, suggest0);
  function suggest0() { try { suggest(); } catch (e) { /* cancelled meanwhile */ } }
  return true;
}
async function take(item) {
  const url = item.finalUrl || item.url;
  let d;
  await until(700, () => (d = begun.find((x) => x.claude && !x.taken && (x.url === item.url || x.url === url))), 50);
  if (!d && pressing.size === 1) d = begin([...pressing][0], url, fromUrl(url), true);  // the button opened it in a tab of its own
  if (!d) return;
  d.taken = true;
  let body, name = d.name, type = item.mime;
  try {
    if (/^blob:/.test(url)) body = await fromPage(d.tabId, url);
    else {
      body = await get(url);
      const len = Number(body.headers.get('content-length')) || 0;
      if ((/html/.test(kindOf(body)) && !/html/.test(item.mime)) || (len && item.totalBytes > 0 && len !== item.totalBytes && !body.headers.get('content-encoding'))) throw new Error('not the same file a second time');
      name = name || nameOf(body); type = kindOf(body) || type;
    }
  } catch (e) { return void follow(d, item.id); }  // a form's answer, a one-time address: Chrome has it, Chrome keeps it
  await chrome.downloads.cancel(item.id).catch(() => {});
  chrome.downloads.erase({ id: item.id }).catch(() => {});
  // the rest may take long: Chrome gets its answer now
  (async () => { d.finish({ file: await store(d.tabId, body instanceof Blob ? body : await body.blob(), { name, url, type, kind: 'download' }) }); })().catch((e) => d.finish({ error: e.message }));
}
export function arm(tabId, ms = 8000) {  // an op of Claude begins: a download it starts is Claude's. Only then do we listen to Chrome's downloads at all.
  armed.set(tabId, Math.max(armed.get(tabId) || 0, Date.now() + ms));
  if (!chrome.downloads.onDeterminingFilename.hasListener(naming)) chrome.downloads.onDeterminingFilename.addListener(naming);
  setTimeout(() => {
    for (const [id, t] of armed) if (t <= Date.now()) armed.delete(id);
    if (!armed.size) chrome.downloads.onDeterminingFilename.removeListener(naming);
  }, ms + 100);
}
// op save on a button: expect() before the press, caught() after it
export async function expect(m, tabId) { await hold(tabId, 'press'); arm(tabId, 20000); pressing.add(tabId); return Date.now(); }
export async function caught({ since, ms }, tabId) {
  try {
    let d;
    if (!await until(10000, () => (d = begun.find((x) => x.tabId === tabId && x.claude && x.at >= since)), 100)) throw new Error('pressed, but no download began within 10 s');
    pressing.delete(tabId);
    const end = await Promise.race([d.end, until(ms, () => d.chrome && Date.now() - d.at > 6000, 250).then(() => null)]);
    if (end && end.file) return end.file;
    if (end) throw new Error('the download failed: ' + end.error);
    return { coming: d.name, note: d.chrome ? 'only Chrome can download this one: it may be asking Yarik where to save it; the path will be in op files' : 'still on its way: op files' };
  } finally { pressing.delete(tabId); armed.delete(tabId); release(tabId, 'press'); }  // the next download may be Yarik's
}
