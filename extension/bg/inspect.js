// What the page does, seen through the debugger: its console, its requests, its alert / confirm, its accessibility tree; and what is done
// with the tab itself: back, forward, reload, show. These ops (OPS) never go to the page, link.js hands them over: a page that waits for
// an answer to its confirm() runs no code of ours.
// Nothing is recorded on the quiet. The console: Chrome keeps the messages of a page itself (so DevTools opened late shows them, too);
// the op reads them and is gone. Requests: kept from the first `network` on, for 10 minutes after the last one.
import { bridge } from './net.js';
import { childs, feature, hold, onEvent, release, send, using } from './debugger.js';
import * as tabs from './tabs.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clip = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const yes = (v) => v === true || v === 1 || /^(1|true|yes|on)$/i.test(String(v ?? ''));
async function until(ms, fn, step = 100) { for (const end = Date.now() + ms; ; await sleep(step)) { if (await fn()) return true; if (Date.now() >= end) return false; } }

// passwords and keys never leave Chrome: ***
const SECRET = '[\\w.-]*(?:token(?!s)|secret|passw|api[-_]?key|auth(?!or)|session|signature|credential|jwt|cookie)[\\w.-]*|otp|sig';
const IN_QUERY = new RegExp(`([?&#;](?:${SECRET}|key|code|state)=)[^&#\\s]+`, 'gi'), IN_JSON = new RegExp(`("(?:${SECRET})"\\s*:\\s*)"(?:[^"\\\\]|\\\\.)+"`, 'gi');
const BEARER = /\b(bearer\s+)[\w.~+/=-]{8,}|\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]*/gi;
const hide = (s) => String(s ?? '').replace(IN_QUERY, '$1***').replace(IN_JSON, '$1"***"').replace(BEARER, (m, b) => (b || '') + '***');

// ---- alert, confirm, prompt, «leave the page?»: Yarik answers in Chrome or Claude with op dialog, whoever is first
const dialogs = new Map(), openFns = [];  // tabId -> {kind, text}
export const dialogOf = (tabId) => dialogs.get(tabId) || null;
export const onDialog = (fn) => openFns.push(fn);
const tellClaude = (tabId, event) => {
  const t = tabs.get(tabId);
  if (t && t.shared) bridge('POST', '/event', { tab: t.id, frame: 'top', events: [event] }, 10000).catch(() => {});
};
onEvent(undefined, (method, p, s, tabId) => {
  if (method === 'Page.javascriptDialogOpening') {
    const d = { kind: p.type, text: clip(p.message, 500), ...(p.type === 'prompt' ? { default: clip(p.defaultPrompt, 200) } : {}), session: s };
    dialogs.set(tabId, d);
    tellClaude(tabId, { type: 'dialog', kind: p.type, text: d.text });
    for (const fn of openFns) fn(tabId, d);
  } else if (method === 'Page.javascriptDialogClosed') dialogs.delete(tabId);
  else if (method === 'Page.downloadWillBegin') download(tabId, p);
});
chrome.debugger.onDetach.addListener(({ tabId }) => dialogs.delete(tabId));
async function dialogOp(tabId, { accept, text }) {
  const d = dialogs.get(tabId);
  if (!d) throw new Error('no dialog waits in this tab (they are seen only in a tab bound to a session)');
  const ok = accept === undefined || yes(accept);
  await send(tabId, 'Page.handleJavaScriptDialog', { accept: ok, ...(text === undefined ? {} : { promptText: String(text) }) }, d.session);
  dialogs.delete(tabId);
  return { answered: ok ? 'accept' : 'dismiss', kind: d.kind, text: d.text };
}

// ---- a download of the tab: where the file is
async function download(tabId, { url, suggestedFilename }) {
  let item;
  await until(10 * 60000, async () => {
    [item] = await chrome.downloads.search({ url, orderBy: ['-startTime'], limit: 1 });
    return item && item.state !== 'in_progress';
  }, 1000);
  tellClaude(tabId, { type: 'download', url: clip(hide(url), 300), state: item ? item.state : 'unknown', path: (item && item.filename) || suggestedFilename });
}

// ---- the console of the page since it was loaded
const LEVELS = { warning: 'warn', error: 'error', assert: 'error', debug: 'debug', verbose: 'debug', info: 'info' };
const at = (url, line) => (url ? `${clip(hide(url), 160)}${line === undefined ? '' : ':' + (line + 1)}` : '');
const JSONIFY = 'function () { try { const seen = new Set(); return JSON.stringify(this, (k, v) => typeof v === "function" ? "ƒ" : typeof v === "bigint" ? String(v) : v && typeof v === "object" ? (seen.has(v) ? "…" : (seen.add(v), v)) : v).slice(0, 1000); } catch (e) { return String(this); } }';
async function show(tabId, arg, session) {  // one argument of console.log as text
  if (arg.type === 'object' && arg.objectId && !/^(error|regexp|date|node|null)$/.test(arg.subtype || '')) {
    const r = await send(tabId, 'Runtime.callFunctionOn', { objectId: arg.objectId, functionDeclaration: JSONIFY, returnByValue: true, silent: true }, session).catch(() => null);
    if (r && r.result && typeof r.result.value === 'string') return r.result.value;
  }
  return 'value' in arg ? String(arg.value) : arg.unserializableValue || arg.description || arg.type;
}
async function consoleOp(tabId, { level, limit, clear }) {
  return using(tabId, 'console', ['frames'], async () => {
    const list = [], foreign = new Set();  // contexts of extensions
    const off = onEvent(tabId, (method, p, s) => {
      if (method === 'Runtime.executionContextCreated' && p.context.auxData && !p.context.auxData.isDefault) foreign.add(s + '/' + p.context.id);
      if (method === 'Runtime.consoleAPICalled') list.push({ s, t: p.timestamp, ctx: p.executionContextId, level: LEVELS[p.type] || 'log', args: p.args, where: p.stackTrace && p.stackTrace.callFrames[0] });
      if (method === 'Runtime.exceptionThrown') {
        const d = p.exceptionDetails;
        list.push({ s, t: p.timestamp, ctx: d.executionContextId, level: 'error', text: (d.exception && d.exception.description) || d.text, where: { url: d.url, lineNumber: d.lineNumber } });
      }
      if (method === 'Log.entryAdded') list.push({ s, t: p.entry.timestamp, level: LEVELS[p.entry.level] || 'log', text: `[${p.entry.source}] ${p.entry.text}`, where: { url: p.entry.url, lineNumber: p.entry.lineNumber } });
    });
    const sessions = ['', ...childs(tabId)];
    try {
      await Promise.all(sessions.flatMap((s) => ['Runtime.enable', 'Log.enable'].map((m) => send(tabId, m, {}, s).catch((e) => { if (!s) throw e; }))));
      const mine = list.filter((x) => x.ctx === undefined || !foreign.has(x.s + '/' + x.ctx)).filter((x) => !level || x.level === level).sort((a, b) => a.t - b.t);
      const out = [];
      for (const x of mine.slice(-Math.max(1, Math.min(500, Number(limit) || 100)))) {
        const text = x.text ?? (await Promise.all(x.args.map((a) => show(tabId, a, x.s)))).join(' ');
        out.push({ time: new Date(x.t).toTimeString().slice(0, 8), level: x.level, text: clip(hide(text), 2000), at: x.where ? at(x.where.url, x.where.lineNumber) : '' });
      }
      if (yes(clear)) for (const s of sessions) for (const m of ['Runtime.discardConsoleEntries', 'Log.clear']) await send(tabId, m, {}, s).catch(() => {});
      return { entries: out, total: mine.length };
    } finally {
      off();
      for (const s of sessions) for (const m of ['Runtime.disable', 'Log.disable']) send(tabId, m, {}, s).catch(() => {});
    }
  });
}

// ---- the requests of the tab
const STATIC = new Set(['Image', 'Font', 'Stylesheet', 'Media', 'Ping', 'Prefetch']), ENDLESS = new Set(['EventSource', 'WebSocket']);
const nets = new Map();  // tabId -> {list, byId, off, timer}
let counter = 0;
function lease(tabId, ms) {
  const n = nets.get(tabId);
  clearTimeout(n.timer);
  n.until = Math.max(n.until || 0, Date.now() + ms);
  n.timer = setTimeout(() => stopNet(tabId), n.until - Date.now());
}
async function stopNet(tabId) {
  const n = nets.get(tabId);
  if (!n) return;
  nets.delete(tabId); clearTimeout(n.timer); n.off();
  for (const s of ['', ...childs(tabId)]) await send(tabId, 'Network.disable', {}, s).catch(() => {});
  await release(tabId, 'network');
}
chrome.debugger.onDetach.addListener(({ tabId }) => { const n = nets.get(tabId); if (n) { nets.delete(tabId); clearTimeout(n.timer); n.off(); } });
async function record(tabId, ms) {  // -> was it on already
  if (nets.has(tabId)) { lease(tabId, ms); return true; }
  const n = { list: [], byId: new Map(), off: null, timer: null };
  const enable = (s) => send(tabId, 'Network.enable', { maxTotalBufferSize: 50e6, maxResourceBufferSize: 5e6 }, s);
  const done = (e, o) => { if (e && e.ms === undefined) Object.assign(e, { ms: Math.round((o.t - e.t0) * 1000) }, o.x); };
  n.off = onEvent(tabId, (method, p, s) => {
    if (method === 'Target.attachedToTarget') enable(p.sessionId).catch(() => {});
    if (!method.startsWith('Network.')) return;
    const key = p.requestId, e = n.byId.get(key);  // one request may begin in the page's session and end in the iframe's
    if (method === 'Network.requestWillBeSent') {
      if (p.request.url.startsWith('data:')) return;
      if (e && p.redirectResponse) done(e, { t: p.timestamp, x: { status: p.redirectResponse.status } });
      const x = { id: ++counter, s, rid: p.requestId, method: p.request.method, url: p.request.url, type: p.type || 'Other', t0: p.timestamp };
      n.byId.set(key, x); n.list.push(x);
      if (n.list.length > 500) { const old = n.list.shift(); if (n.byId.get(old.rid) === old) n.byId.delete(old.rid); }
    } else if (!e) return;
    else if (method === 'Network.responseReceived') { e.s = s; e.status = p.response.status; e.mime = p.response.mimeType; e.type = p.type || e.type; } else if (method === 'Network.loadingFinished') done(e, { t: p.timestamp, x: { size: p.encodedDataLength } });
    else if (method === 'Network.loadingFailed') done(e, { t: p.timestamp, x: { failure: p.canceled ? 'canceled' : p.errorText || 'failed' } });
  });
  nets.set(tabId, n);
  try {
    await hold(tabId, 'network');
    await enable('');
    await feature(tabId, 'network', 'frames', true);
  } catch (e) { nets.delete(tabId); n.off(); throw e; }
  lease(tabId, ms);
  return false;
}
// the end of an iframe's own document may come before we hear its session: from its answer on the tab's «complete» speaks for it
const open = (e) => e.ms === undefined && !ENDLESS.has(e.type) && !(e.type === 'Document' && e.status);
const pendingOf = (n) => n.list.filter(open);
async function idle(tabId, ms) {  // the page is loaded and for half a second nothing is on its way
  const n = nets.get(tabId);
  let since = 0;
  return until(ms, async () => {
    if (!nets.has(tabId)) throw new Error('the tab was closed or let go');
    if (pendingOf(n).length || (await chrome.tabs.get(tabId)).status !== 'complete') { since = 0; return false; }
    since = since || Date.now();
    return Date.now() - since >= 500;
  });
}
async function idleOp(tabId, { timeout }) {
  const t0 = Date.now(), ms = Math.min(60, Number(timeout) || 10) * 1000;
  await record(tabId, ms + 5000);
  if (!await idle(tabId, ms)) throw new Error(`not idle after ${ms / 1000} s, still on the way: ${pendingOf(nets.get(tabId)).slice(0, 5).map((e) => e.type + ' ' + clip(hide(e.url), 120)).join(', ') || 'the page itself'}`);
  return { idle: true, waited: Math.round((Date.now() - t0) / 100) / 10 };
}
async function before(tabId) {  // what the page itself remembers of requests nobody recorded: no method, no answer
  const r = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: () => [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')].slice(-300)
    .map((e) => ({ t: performance.timeOrigin + e.startTime, url: e.name, type: e.initiatorType, status: e.responseStatus || undefined, ms: Math.round(e.duration), size: e.encodedBodySize || undefined })) }).catch(() => []);
  return r.flatMap((x) => x.result || []).sort((a, b) => a.t - b.t);
}
async function networkOp(tabId, { filter, request, all, limit, clear, reload, off }) {
  if (yes(off)) { await stopNet(tabId); return { recording: false }; }
  const was = await record(tabId, 10 * 60000), n = nets.get(tabId);
  if (request !== undefined && request !== '') return body(tabId, n, Number(String(request).replace('#', '')));
  if (yes(reload)) { n.list.length = 0; await history(tabId, { go: 'reload' }); await idle(tabId, 8000); }
  const want = (e) => (yes(all) || !STATIC.has(e.type) && !/^(img|image|css|link|font|video|audio|beacon)$/.test(e.type)) && (!filter || e.url.includes(filter));
  const early = was || yes(reload) ? [] : (await before(tabId)).filter(want);
  const max = Math.max(1, Math.min(500, Number(limit) || 100));
  const requests = n.list.filter(want).slice(-max).map((e) => ({ id: e.id, method: e.method, url: clip(hide(e.url), 300), status: e.status, type: e.type, ms: e.ms, size: e.size, failure: e.failure, ...(open(e) ? { pending: true } : {}) }));
  if (yes(clear)) { n.list.length = 0; n.byId.clear(); }
  return { recording: true, requests, ...(early.length ? { earlier: early.slice(-max).map(({ t, ...e }) => ({ ...e, url: clip(hide(e.url), 300) })), note: 'recording starts now; `earlier` is what the page remembers (no method, no body): reload=true loads it again with the recording on' } : {}) };
}
async function body(tabId, n, id) {
  const e = n.list.find((x) => x.id === id);
  if (!e) throw new Error(`no request #${id} in the record`);
  const r = await send(tabId, 'Network.getResponseBody', { requestId: e.rid }, e.s).catch((err) => { throw new Error('no body (the page that asked for it is gone, or it had none): ' + err.message); });
  const text = !r.base64Encoded || /text|json|xml|javascript|html|urlencoded/i.test(e.mime || '');
  const full = !text ? '' : r.base64Encoded ? new TextDecoder().decode(Uint8Array.from(atob(r.body), (c) => c.charCodeAt(0))) : r.body;
  return { id, method: e.method, url: clip(hide(e.url), 300), status: e.status, mime: e.mime, ...(text ? { body: clip(hide(full), 100000) } : { note: 'binary: ' + e.mime }) };
}

// ---- the tab itself
async function history(tabId, { go }) {
  const step = { back: -1, forward: 1, reload: 0 }[go || 'reload'];
  if (step === undefined) throw new Error('go: back | forward | reload');
  let moved = false;
  const on = (id, info) => { if (id === tabId && (info.status || info.url)) moved = true; };
  chrome.tabs.onUpdated.addListener(on);
  try {
    if (!step) await chrome.tabs.reload(tabId);
    else await using(tabId, 'history', [], async () => {  // not chrome.tabs.goBack: it leaves out pages nobody clicked in
      const h = await send(tabId, 'Page.getNavigationHistory'), e = h.entries[h.currentIndex + step];
      if (!e) throw new Error(`there is no page to go ${go} to`);
      await send(tabId, 'Page.navigateToHistoryEntry', { entryId: e.id });
    });
    await until(3000, () => moved || dialogs.has(tabId), 50);
    await until(12000, async () => dialogs.has(tabId) || (await chrome.tabs.get(tabId)).status === 'complete', 50);
  } finally { chrome.tabs.onUpdated.removeListener(on); }
  const t = await chrome.tabs.get(tabId), d = dialogs.get(tabId);
  return { url: t.url, title: t.title, ...(d ? { dialog: { kind: d.kind, text: d.text } } : {}) };
}
async function showOp(tabId) {
  const t = await chrome.tabs.update(tabId, { active: true });
  await chrome.windows.update(t.windowId, { focused: true });
  return { url: t.url, title: t.title, shown: true };
}

const EVENTS = /^(click|dblclick|auxclick|contextmenu|input|change|submit|reset|key(down|up)|focus(in|out)?|blur|(mouse|pointer)(down|up|over|out)|wheel|scroll|drag(start|end|enter|leave)|drop|copy|cut|paste|play|pause|ended|toggle|fullscreenchange)$/;
async function listenOp(tabId, { events, selector, off }) {  // the tab's frames and its next pages, until off
  const list = [].concat(events || ['click', 'input', 'change', 'submit', 'keydown']).map(String), bad = list.find((e) => !EVENTS.test(e));
  if (bad) throw new Error('listen: no such event: ' + bad);
  if (selector) await send(tabId, 'Runtime.evaluate', { expression: `document.createElement('i').matches(${JSON.stringify(String(selector))})`, silent: true }).then((r) => { if (r.exceptionDetails) throw new Error('listen: bad selector: ' + selector); }, () => {});
  const listen = yes(off) ? null : { events: list, selector: selector ? String(selector) : '' };
  tabs.update(tabId, { listen });
  await chrome.tabs.sendMessage(tabId, { listen }).catch(() => {});
  return { listening: listen ? list : [] };
}

// ---- the accessibility tree: the whole page as text, what can be used carries a ref for the other ops
const USABLE = /^(button|link|textbox|searchbox|checkbox|radio|combobox|listbox|option|menuitem|menuitemcheckbox|menuitemradio|tab|switch|slider|spinbutton|treeitem|gridcell|DisclosureTriangle|PopUpButton)$/;
const OURS = '[data-cb-badge],[data-cb-scripts],[data-cb-glow],[data-elitra-menu-host],#elitra-root';  // Elitra's own buttons and console are not the page
const DULL = /^(none|generic|presentation|InlineTextBox|LineBreak|ignored|RootWebArea|LayoutTable\w*|Section)$/;
const TAG = `function (prefix, ...els) { let n = 0;
  for (const e of this.querySelectorAll('[data-cb-ref^="' + prefix + '"]')) n = Math.max(n, Number(e.dataset.cbRef.slice(prefix.length)) || 0);
  return els.map((e) => { e = e.nodeType === 1 ? e : e.parentElement; if (!e || !e.dataset) return ''; if (!e.dataset.cbRef) e.dataset.cbRef = prefix + (++n); return e.dataset.cbRef; }); }`;
async function treeOp(tabId, { selector, depth, grep }) {
  return using(tabId, 'tree', ['frames'], async () => {
    let framed = false;
    const parts = new Map();  // frameId -> {nodes: Map, root, refs: Map backendId -> ref}
    for (const [i, s] of ['', ...childs(tabId)].entries()) {
      const top = await send(tabId, 'Page.getFrameTree', {}, s).catch((e) => { if (!s) throw e; return null; });
      const walk = async (f) => {
        const id = f.frame.id, { nodes } = await send(tabId, 'Accessibility.getFullAXTree', { frameId: id }, s);
        const use = nodes.filter((x) => !x.ignored && x.role && USABLE.test(x.role.value) && x.backendDOMNodeId).slice(0, 600), refs = new Map(), group = 'elitra-tree';
        const objs = await Promise.all(use.map((x) => send(tabId, 'DOM.resolveNode', { backendNodeId: x.backendDOMNodeId, objectGroup: group }, s).then((r) => r.object.objectId, () => null)));
        const root = nodes[0] && await send(tabId, 'DOM.resolveNode', { backendNodeId: nodes[0].backendDOMNodeId, objectGroup: group }, s).catch(() => null);
        const got = use.filter((x, k) => objs[k]), args = objs.filter(Boolean).map((objectId) => ({ objectId }));
        if (root && got.length) {
          const r = await send(tabId, 'Runtime.callFunctionOn', { objectId: root.object.objectId, functionDeclaration: TAG, arguments: [{ value: !i && f === top.frameTree ? 'a' : `a${id.slice(-4).toLowerCase()}_` }, ...args], returnByValue: true, silent: true }, s);
          (r.result.value || []).forEach((ref, k) => refs.set(got[k].backendDOMNodeId, ref));
          if (root && f.frame.parentId) framed = true;
        }
        send(tabId, 'Runtime.releaseObjectGroup', { objectGroup: group }, s).catch(() => {});
        parts.set(id, { nodes: new Map(nodes.map((x) => [x.nodeId, x])), root: nodes[0], refs, s });
        for (const c of f.childFrames || []) await walk(c).catch(() => {});
      };
      if (top) await walk(top.frameTree).catch((e) => { if (!s) throw e; });
    }
    if (framed) { chrome.tabs.sendMessage(tabId, { join: true }).catch(() => {}); await sleep(200); }  // small frames talk to the bridge only now
    const ours = await send(tabId, 'Runtime.evaluate', { expression: `[...document.querySelectorAll(${JSON.stringify(OURS)})]`, objectGroup: 'elitra-ours', silent: true });
    const hosts = new Set();
    for (const p of (await send(tabId, 'Runtime.getProperties', { objectId: ours.result.objectId, ownProperties: true })).result) {
      if (p.value && p.value.subtype === 'node') hosts.add((await send(tabId, 'DOM.describeNode', { objectId: p.value.objectId })).node.backendNodeId);
    }
    send(tabId, 'Runtime.releaseObjectGroup', { objectGroup: 'elitra-ours' }).catch(() => {});
    const main = [...parts.values()][0], lines = [], used = new Set([main]), max = Number(depth) || 1000;
    const owner = async (part, node) => {  // the frame an iframe element shows
      const d = await send(tabId, 'DOM.describeNode', { backendNodeId: node.backendDOMNodeId }, part.s).catch(() => null);
      return d && parts.get((d.node.contentDocument && d.node.contentDocument.frameId) || d.node.frameId);
    };
    const line = (part, x, name) => {
      const p = Object.fromEntries((x.properties || []).map((y) => [y.name, y.value.value])), ref = part.refs.get(x.backendDOMNodeId), v = x.value && String(x.value.value);
      const marks = [...(ref ? ['ref=' + ref] : []), ...(p.level ? ['level=' + p.level] : []), ...['checked', 'pressed', 'expanded', 'selected', 'disabled', 'required', 'focused'].filter((k) => k in p && p[k] !== 'false' && (p[k] !== false || k === 'expanded')).map((k) => (p[k] === true || p[k] === 'true' ? k : `${k}=${p[k]}`))];
      return `${x.role.value}${name ? ` "${clip(name, 200)}"` : ''}${marks.map((k) => ` [${k}]`).join('')}${v && v !== name ? `: ${clip(v, 200)}` : ''}`;
    };
    const print = async (part, x, level, above) => {
      if (!x || lines.length > 5000 || (x !== start && part === main && hosts.has(x.backendDOMNodeId))) return;
      const role = x.ignored || !x.role ? 'ignored' : x.role.value, name = String((x.name && x.name.value) || '').replace(/\s+/g, ' ').trim();
      let inner = level, said = above;
      if (role === 'StaticText') { if (name && !above.includes(name)) lines.push('  '.repeat(level) + `- text: ${clip(name, 500)}`); return; }
      if (!DULL.test(role) || (role === 'generic' && name)) {
        if (level >= max) return;
        lines.push('  '.repeat(level) + '- ' + line(part, x, name)); inner++; said = name;
      }
      if (role === 'Iframe') { const f = await owner(part, x); if (f && !used.has(f)) { used.add(f); await print(f, f.root, inner, ''); } }
      if (/^(textbox|searchbox)$/.test(role) && x.value) return;  // its text is in the line already
      for (const c of x.childIds || []) await print(part, part.nodes.get(c), inner, said);
    };
    let start = main.root;
    if (selector) {
      const o = await send(tabId, 'Runtime.evaluate', { expression: `document.querySelector(${JSON.stringify(String(selector))})`, silent: true });
      const d = o.result.objectId && await send(tabId, 'DOM.describeNode', { objectId: o.result.objectId });
      start = d && [...main.nodes.values()].find((x) => x.backendDOMNodeId === d.node.backendNodeId);
      if (!start) throw new Error('not found: ' + selector);
    }
    await print(main, start, 0, '');
    const t = await chrome.tabs.get(tabId);
    let out = lines;
    if (grep) { const re = new RegExp(grep, 'i'); out = lines.filter((l) => re.test(l)).map((l) => l.trim()); }
    const text = out.join('\n');
    return { url: t.url, title: t.title, tree: text.length > 50000 ? text.slice(0, 50000) + `\n… ${text.length - 50000} more characters: use grep or selector` : text };
  });
}

// op -> fn(tabId, cmd); a dialog of the page stops only those that need the page
export const OPS = { dialog: dialogOp, console: consoleOp, network: networkOp, idle: idleOp, history, show: showOp, tree: treeOp, listen: listenOp };
export const NEED_PAGE = new Set(['console', 'network', 'idle', 'tree']);
