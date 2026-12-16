// The link to the bridge: ONE long poll, there as long as the server runs, so Claude can open a tab while none is shared and new page
// scripts arrive at once. A shared page holds a runtime port («client»); the poll names all of them, the bridge answers with the commands
// for any of them (the port carries a command in and its result out) and for the browser itself (tab '': browser.js).
// A change of the list sends a new poll at once; the bridge then lets the older one go (empty), so no answer is ever thrown away.
import { bridge, bridgeJson } from './net.js';
import * as browser from './browser.js';
import { arm } from './files.js';
import * as inspect from './inspect.js';
import * as tabs from './tabs.js';
import { knownRev, syncTo } from './scripts.js';

const LINK = crypto.randomUUID();
const WAIT = 20;  // s; under the worker's 30 s limits (idle, a fetch without an answer)
const clients = new Map();  // 't…/frame' -> {port, tabId, tab, frame, page, url, title, leaving}
const parked = [];  // commands that came while their page was being replaced: {key, cmd, until}
let seq = 0, up = null, fails = 0, poking = false, resting = false;

const say = (c, m) => { try { c.port.postMessage(m); } catch (e) { /* the page went away */ } };
function setUp(v) {
  if (v === up) return;
  up = v;
  for (const c of clients.values()) say(c, { status: v ? 'online' : 'offline' });
}
const keyOf = (c) => c.tab + '/' + c.frame;
const here = () => [...clients.values()].filter((c) => !c.leaving || inspect.dialogOf(c.tabId));  // «leave the page?»: not gone yet, and op dialog must get through

function poke() {  // the list changed: poll anew (changes of one moment together)
  if (poking) return;
  poking = true;
  setTimeout(() => { poking = false; seq++; poll(seq); }, 0);
}
async function poll(my) {
  resting = false;
  while (my === seq) {
    chrome.runtime.getPlatformInfo();  // an API call: the worker's idle timer starts over
    const list = here().map((c) => {
      const b = c.frame === 'top' ? (tabs.get(c.tabId) || {}).bind : null;
      return { tab: c.tab, frame: c.frame, page: c.page, url: c.url, title: c.title, ...(c.frame === 'top' ? { bind: b ? b.id : '', bindl: b ? b.label : '' } : {}) };
    });
    let d = null;
    try { d = await bridgeJson('POST', '/next', { link: LINK, seq: my, wait: up ? WAIT : 0, clients: list, srev: await knownRev() }, (WAIT + 8) * 1000); } catch (e) { /* down */ }
    if (d) for (const x of d.cmds || []) if (x.tab) deliver(x); else forBrowser(x.cmd);
    if (my !== seq) return;
    if (d && !await syncTo(d.srev)) d = null;
    if (!d) {
      setUp(false);
      if (++fails > 5 && !here().length) { resting = true; return; }  // no server and nobody waits for it: the alarm looks again
      await new Promise((r) => setTimeout(r, Math.min(5000, 1000 * fails)));
      continue;
    }
    fails = 0; setUp(true);
  }
}
chrome.alarms.create('link', { periodInMinutes: 0.5 });  // it also starts a worker Chrome has stopped
chrome.alarms.onAlarm.addListener(() => { if (resting) poke(); });
tabs.ready.then(poke);
async function forBrowser(cmd) {
  let r;
  try { r = { ok: true, data: await browser.run(cmd) }; } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
  result({ id: cmd.id, ...r });
}
const ACTS = new Set(['click', 'press', 'keys', 'eval', 'navigate', 'save']);  // may start a download
const blocked = (d) => `the page waits for an answer to its ${d.kind} «${d.text}»: op dialog {accept, text?}, or Yarik answers in Chrome`;
function deliver({ tab, frame, cmd, ttl }) {
  const c = clients.get(tab + '/' + frame), tabId = c ? c.tabId : tabs.byName(tab), d = inspect.dialogOf(tabId);
  const op = Object.hasOwn(inspect.OPS, cmd.op) && inspect.OPS[cmd.op];
  if (d && (!op || inspect.NEED_PAGE.has(cmd.op))) return void result({ id: cmd.id, ok: false, error: blocked(d) });
  if (op) {
    const t0 = Date.now(), say = (r) => result({ id: cmd.id, ms: Date.now() - t0, ...r });
    return void op(tabId, cmd).then((data) => say({ ok: true, data }), (e) => say({ ok: false, error: String((e && e.message) || e) }));
  }
  if (ACTS.has(cmd.op)) arm(tabId);
  if (c && !c.leaving) { c.running.set(cmd.id, cmd.op); say(c, { cmd }); } else parked.push({ key: tab + '/' + frame, cmd, until: Date.now() + (ttl || 5) * 1000 });
}
// the command that made the page ask cannot end before the answer: its result is the question
inspect.onDialog((tabId, d) => {
  for (const c of clients.values()) if (c.tabId === tabId) {
    for (const [id, op] of c.running) {
      const read = /^(text|snapshot|probe|wait|screenshot)$/.test(op), dialog = { kind: d.kind, text: d.text };
      result(read ? { id, ok: false, error: blocked(d) } : { id, ok: true, data: { dialog, note: blocked(d) } });
    }
    c.running.clear();
  }
  poke();
});
function unpark(c) {
  const now = Date.now();
  for (const p of parked.splice(0)) { if (p.until < now) continue; if (p.key === keyOf(c)) { c.running.set(p.cmd.id, p.cmd.op); say(c, { cmd: p.cmd }); } else parked.push(p); }
}
async function result(res) {  // the bridge waits for it
  for (let i = 0; i < 3; i++) {
    try { if ((await bridge('POST', '/result', res, 10000)).status === 200) return; } catch (e) { /* again */ }
    await new Promise((r) => setTimeout(r, 700));
  }
}

// content -> {hello: {frame, page, url, title}}, {at: {url, title}}, {leaving}, {result}; we -> {status}, {cmd}
export async function connect(port) {
  const early = [], first = (m) => early.push(m);
  port.onMessage.addListener(first);
  let gone = false, c = null;
  port.onDisconnect.addListener(() => {
    gone = true;
    if (c) for (const [id, op] of c.running) if (op === 'save') result({ id, ok: false, error: 'the press led to another page instead of a file' });
    if (c && clients.get(keyOf(c)) === c) { clients.delete(keyOf(c)); poke(); }
  });
  await tabs.ready;
  const tabId = port.sender.tab.id, t = tabs.get(tabId);
  if (gone) return;
  if (!t || !t.shared) { port.disconnect(); return; }
  const on = (m) => {
    if (m.hello) {
      c = { port, tabId, tab: t.id, ...m.hello, leaving: false, running: new Map() };
      clients.set(keyOf(c), c);
      say(c, { status: up === false ? 'offline' : up ? 'online' : 'connecting' });
      unpark(c); poke();
    } else if (!c) { /* before hello */ } else if (m.at) { Object.assign(c, m.at); poke(); }
    else if ('leaving' in m) { c.leaving = m.leaving; if (!c.leaving) unpark(c); poke(); }
    else if (m.result) { if (c.running.delete(m.result.id) || !inspect.dialogOf(tabId)) result(m.result); }
  };
  port.onMessage.removeListener(first);
  port.onMessage.addListener(on);
  early.forEach(on);
}
export const refresh = poke;  // a tab's binding changed
export function drop(tabId) {  // the tab is no longer shared
  for (const [k, c] of clients) if (c.tabId === tabId) { clients.delete(k); try { c.port.disconnect(); } catch (e) { /* gone */ } }
  poke();
}
tabs.onGone((tabId, t) => {
  if (t.shared) bridge('POST', '/event', { tab: t.id, frame: 'top', events: [{ type: 'gone' }] }, 10000).catch(() => {});
});
