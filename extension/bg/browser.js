// What a Claude session does with the browser itself, no page needed: it opens tabs, closes its own and keeps them in a Chrome tab
// group named after it. The bridge sends {op: open | close | group, session: {id, label, hue} | absent (the CLI), …} (link.js).
import * as tabs from './tabs.js';

// one after another: two tabs opened at once must not make two groups. A page's init waits too: whose tab it is is known then.
let queue = Promise.resolve();
export const settled = () => queue;
const inTurn = (fn) => { const p = queue.then(fn); queue = p.catch(() => {}); return p; };

export async function run({ op, session, ...o }) {
  await tabs.ready;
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
  const g = session && await groupOf(session, name);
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

// ---- tab groups. A tab's record says which group we put it in (tabs.js): {id, session, name, title}; `name` '' is the session's main one
const HUES = { red: 2, orange: 28, yellow: 47, green: 135, cyan: 185, blue: 215, purple: 272, pink: 325 };  // Chrome has only these
const far = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
const colorOf = (hue) => (Number.isFinite(hue) ? Object.keys(HUES).reduce((a, b) => (far(HUES[b], hue) < far(HUES[a], hue) ? b : a)) : 'grey');

async function edit(fn) {  // Chrome refuses while Yarik is dragging a tab
  for (let i = 1; ; i++) try { return await fn(); } catch (e) {
    if (i === 30 || !/cannot be edited right now/i.test(e.message)) throw e;
    await new Promise((r) => setTimeout(r, 100));
  }
}
async function groupOf(session, name) {  // -> Chrome's group + `ours`: the title we gave it; null: there is none (any more)
  for (const [, { group: r }] of tabs.all()) {
    if (!r || r.session !== session.id || r.name !== name) continue;
    const g = await chrome.tabGroups.get(r.id).catch(() => null);
    if (g) return { ...g, ours: r.title };
  }
  return null;
}
async function put(ids, session, name) {
  const g = await groupOf(session, name), title = name ? `${session.label}: ${name}` : session.label;
  const at = await Promise.all(ids.map((id) => chrome.tabs.get(id)));
  const add = g ? ids.filter((id, i) => at[i].groupId !== g.id) : ids;
  const id = !add.length ? g.id : await edit(() => chrome.tabs.group(g ? { groupId: g.id, tabIds: add } : { tabIds: add, createProperties: { windowId: at[0].windowId } }));
  const renamed = g && g.title !== g.ours;  // by Yarik: it stays so
  if (!g || (!renamed && g.ours !== title)) await edit(() => chrome.tabGroups.update(id, { title, color: colorOf(session.hue) }));
  const rec = { id, session: session.id, name, title: renamed ? g.ours : title };
  for (const [k, t] of tabs.all()) if (ids.includes(k) || (t.group && t.group.id === id)) tabs.update(k, { group: rec });
  return (await chrome.tabGroups.get(id)).title;
}
async function group(names, session, name) {
  if (!session) throw new Error('a group is named after a Claude session: none sent this command');
  let ids = own(names, session);
  if (!names.length) {  // all its tabs that are in no group yet; pinned ones stay pinned
    for (const [id, t] of tabs.all()) {
      const c = (t.bind || {}).id === session.id && await chrome.tabs.get(id).catch(() => null);
      if (c && !c.pinned && c.groupId === chrome.tabGroups.TAB_GROUP_ID_NONE) ids.push(id);
    }
  }
  const title = ids.length ? await put(ids, session, name) : ((await groupOf(session, name)) || {}).title;
  if (title === undefined) throw new Error('no tab is bound to this session: open one (op open)');
  const g = await groupOf(session, name);
  return { group: title, color: g.color, tabs: (await chrome.tabs.query({ groupId: g.id })).map((t) => (tabs.get(t.id) || {}).id).filter(Boolean) };
}
