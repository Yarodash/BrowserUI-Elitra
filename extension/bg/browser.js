// What a Claude session does with the browser itself, no page needed: it opens tabs, closes its own and keeps them in a Chrome tab
// group named after it. The bridge sends {op: open | close | group, session: {id, label, hue} | absent (the CLI), …} (link.js).
// So are the tabs Yarik binds: settle().
import { PORTS, http } from './net.js';
import * as tabs from './tabs.js';

// one after another: two tabs opened at once must not make two groups. A page's init waits too: whose tab it is is known then.
let queue = Promise.resolve();
export const settled = () => queue;
const inTurn = (fn) => { const p = queue.then(fn); queue = p.catch(() => {}); return p; };

export async function run({ op, session, ...o }) {
  await ready;
  if (op === 'close') return close(own(o.tabs, session));
  if (op === 'open') return inTurn(() => open(o.url, !!o.active, session, o.group || ''));
  if (op === 'group') return inTurn(() => group(o.tabs, session, o.group || ''));
  throw new Error('unknown op ' + op);
}

// Claude's names of tabs -> Chrome's numbers. Only tabs bound to the session; the CLI has none: any shared tab.
function own(names, session) {
  return names.map((name) => {
    const id = tabs.byName(name), t = id === null ? null : tabs.get(id);
    if (!t || !t.shared) throw new Error(`no shared tab ${name}; nothing was done`);
    if (session && (t.bind || {}).id !== session.id) throw new Error(`tab ${name} is not bound to this session: only its own tabs can be closed or grouped; nothing was done`);
    return id;
  });
}

async function windowFor(session) {  // where the session's tabs are, else the window Yarik used last; null: none is open
  for (const [id, t] of tabs.all()) {
    if (!session || (t.bind || {}).id !== session.id) continue;
    const w = await chrome.tabs.get(id).then((x) => chrome.windows.get(x.windowId)).catch(() => null);
    if (w && w.type === 'normal') return w.id;
  }
  const all = (await chrome.windows.getAll({ windowTypes: ['normal'] })).filter((w) => !w.incognito);
  const last = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => null);
  return (all.find((w) => last && w.id === last.id) || all[0] || { id: null }).id;
}
async function open(url, active, session, name) {
  const g = session && (await groupsOf(session, name))[0];
  const windowId = g ? g.windowId : await windowFor(session);
  const t = windowId === null ? (await chrome.windows.create({ url })).tabs[0] : await chrome.tabs.create({ url, active, windowId });
  const { id } = tabs.update(t.id, { shared: true, bind: session ? { id: session.id, label: session.label } : null, reason: 'share' });
  return { tab: id, ...(session ? { group: await put([t.id], session, name) } : {}) };
}

async function close(ids) {
  const closed = [], left = [];
  await Promise.all(ids.map(async (id) => {
    const name = tabs.get(id).id;
    await Promise.race([chrome.tabs.remove(id).catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
    (await chrome.tabs.get(id).then(() => left, () => closed)).push(name);
  }));
  return { closed, ...(left.length ? { left, note: 'the page asks whether to leave it: Yarik answers in Chrome' } : {}) };
}

// ---- tab groups. A tab bound to a session is in that session's group, always and only then: the binding decides (index.js, tabs.js inherit),
// and a tab moved by hand goes back where it belongs. A group lives in one window, so a session has one in each window with its tabs.
// groups: the ones we made, Chrome's group id -> {session, name, title}; `name` '' is the session's main group, else «session: name»
// (op group); `title` is the one we gave it. Kept in chrome.storage.local.
const groups = new Map();
const keep = () => chrome.storage.local.set({ groups: [...groups] });
const ready = tabs.ready.then(async () => {
  const { groups: saved } = await chrome.storage.local.get({ groups: [] }), now = new Map((await chrome.tabGroups.query({})).map((g) => [g.id, g]));
  for (const [id, g] of saved) if (now.has(id)) groups.set(id, g);
  // Chrome was started again and brought ours back under new numbers: nobody's, the bindings are gone
  const gone = new Set(saved.filter(([id]) => !now.has(id)).map(([, g]) => g.title));
  for (const [id, g] of now) if (!groups.has(id) && gone.has(g.title)) groups.set(id, { session: '', name: '', title: g.title });
  keep();
  for (const t of await chrome.tabs.query({})) settle(t.id);
});
tabs.onBind((tabId) => settle(tabId));
chrome.tabGroups.onRemoved.addListener(async (g) => { await ready; if (groups.delete(g.id)) keep(); });

const HUES = { red: 2, orange: 28, yellow: 47, green: 135, cyan: 185, blue: 215, purple: 272, pink: 325 };  // Chrome has only these
const far = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
const colorOf = (hue) => (Number.isFinite(hue) ? Object.keys(HUES).reduce((a, b) => (far(HUES[b], hue) < far(HUES[a], hue) ? b : a)) : 'grey');

const dragging = (e) => /cannot be edited right now/i.test(e.message);  // Chrome refuses while Yarik is dragging a tab
async function edit(fn) {
  for (let i = 1; ; i++) try { return await fn(); } catch (e) {
    if (i === 30 || !dragging(e)) throw e;
    await new Promise((r) => setTimeout(r, 100));
  }
}
async function groupsOf(session, name) {  // Chrome's groups + `ours`: the title we gave them
  const out = [];
  for (const [id, g] of groups) if (g.session === session.id && g.name === name) {
    const now = await chrome.tabGroups.get(id).catch(() => null);
    if (now) out.push({ ...now, ours: g.title });
  }
  return out;
}
async function put(ids, session, name) {  // -> the title
  const have = await groupsOf(session, name), title = name ? `${session.label}: ${name}` : session.label, at = new Map();
  for (const id of ids) { const c = await chrome.tabs.get(id); at.set(c.windowId, [...(at.get(c.windowId) || []), c]); }
  for (const [windowId, list] of at) {
    let g = have.find((x) => x.windowId === windowId);
    const add = list.filter((c) => !g || c.groupId !== g.id).map((c) => c.id);
    if (g && add.length) await edit(() => chrome.tabs.group({ groupId: g.id, tabIds: add }));
    if (!g) { g = { id: await edit(() => chrome.tabs.group({ tabIds: add, createProperties: { windowId } })) }; have.push(g); }
  }
  for (const g of have) if (g.title === g.ours && g.title !== title) {  // new, or the session was renamed; a name Yarik gave it stays
    groups.set(g.id, { session: session.id, name, title });
    await edit(() => chrome.tabGroups.update(g.id, { title, color: colorOf(session.hue) }));
  }
  keep();
  return (await chrome.tabGroups.get(have.find((g) => at.has(g.windowId) || !g.windowId).id)).title;
}

async function sessionOf({ id, label }) {  // its name and colour as the console shows them (server.py session_info gives the bridge the same)
  const o = await http(`http://127.0.0.1:${PORTS.elitra}/api/origins`, { timeout: 4000 }).then((r) => r.json()).then((d) => d.origins.find((x) => x.id === id)).catch(() => null);
  return { id, label: (o && (o.label || o.folder)) || label || id.slice(0, 8), hue: o ? o.hue : undefined };
}
export async function settle(tabId) {  // the tab goes where its binding says
  await ready;
  try {
    await inTurn(async () => {
      const c = await chrome.tabs.get(tabId).catch(() => null), bind = (tabs.get(tabId) || {}).bind, g = c && groups.get(c.groupId);
      if (!c || c.pinned) return;  // Chrome has no pinned tabs in groups: unpinned it comes here again
      if (bind && bind.id) { if (!g || g.session !== bind.id) await put([tabId], await sessionOf(bind), ''); }
      else if (g) await edit(() => chrome.tabs.ungroup(tabId));
    });
  } catch (e) { if (dragging(e)) setTimeout(() => settle(tabId), 500); /* else: a popup window has no groups, the binding holds all the same */ }
}
chrome.tabs.onUpdated.addListener(async (tabId, info) => {
  if (!('groupId' in info || 'pinned' in info)) return;
  await ready;
  // a link from a bound tab is in the group before we hear whose it is (tabs.js inherit)
  setTimeout(() => settle(tabId), ((tabs.get(tabId) || {}).bind || {}).id ? 0 : 1000);
});

async function group(names, session, name) {
  if (!session) throw new Error('a group is named after a Claude session: none sent this command');
  if (name && !names.length) throw new Error('a further group needs `tabs`: the ids to put into it');
  if (names.length) await put(own(names, session), session, name);
  const all = await groupsOf(session, name), list = [];
  if (!all.length) throw new Error('no tab is bound to this session: open one (op open)');
  for (const g of all) list.push(...await chrome.tabs.query({ groupId: g.id }));
  return { group: all[0].title, color: all[0].color, tabs: list.map((t) => (tabs.get(t.id) || {}).id).filter(Boolean) };
}
