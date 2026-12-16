// Real input: the mouse, the keyboard, dragging and the file chooser through the debugger (CDP Input), so for the page they are Yarik's own
// (isTrusted, user activation). The element is found and shown by the content script (src/real.js), which gives a point in its own frame.
import { childs, onEvent, send, using } from './debugger.js';

const NEED = ['focus', 'paint', 'frames'];  // also in a hidden tab
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MODS = { alt: 1, control: 2, ctrl: 2, meta: 4, shift: 8 };
const BUTTONS = { left: 1, right: 2, middle: 4 };
const bits = (mods) => (mods || []).reduce((n, m) => {
  const b = MODS[String(m).toLowerCase()];
  if (!b) throw new Error('нет такой клавиши-модификатора: ' + m);
  return n | b;
}, 0);

// a point of a frame -> the same point of the page. The frame tells its parent who it is (src/frames.js), the parent where it lies.
const asked = new Map();  // token -> resolve
export const frameAt = (m) => { const f = asked.get(m.token); if (f) f(m); return true; };
export async function toTop(tabId, frameId, x, y) {
  while (frameId) {
    const token = crypto.randomUUID(), at = await new Promise((resolve) => {
      asked.set(token, resolve);
      setTimeout(resolve, 2000, null);
      chrome.tabs.sendMessage(tabId, { frameAt: token }, { frameId }).catch(() => resolve(null));
    });
    asked.delete(token);
    if (!at) throw new Error('не нашёл место фрейма на странице');
    x += at.x; y += at.y;
    frameId = (await chrome.webNavigation.getFrame({ tabId, frameId })).parentFrameId;
  }
  const zoom = await chrome.tabs.getZoom(tabId);
  return { x: x * zoom, y: y * zoom };
}

const move = (tabId, p, o) => send(tabId, 'Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'none', ...o });
export async function mouse(m, tabId, frameId) {  // {x, y, button, double, modifiers}
  const button = m.button || 'left', modifiers = bits(m.modifiers), buttons = BUTTONS[button];
  if (!buttons) throw new Error('button: left | right | middle');
  return using(tabId, 'input', NEED, async () => {
    const p = await toTop(tabId, frameId, m.x, m.y);
    await move(tabId, p, { modifiers });
    for (let n = 1; n <= (m.double ? 2 : 1); n++) {
      const o = { x: p.x, y: p.y, button, modifiers, clickCount: n };
      await send(tabId, 'Input.dispatchMouseEvent', { type: 'mousePressed', buttons, ...o });
      await send(tabId, 'Input.dispatchMouseEvent', { type: 'mouseReleased', buttons: 0, ...o });
    }
    return true;
  });
}

// press at `from`, carry to `to`, let go. HTML5 drag and drop would start the system's own drag, which no command can move:
// Chrome hands it over instead (setInterceptDrags) and gets it back as drag events. The same way in Puppeteer and Playwright.
export async function drag(m, tabId, frameId) {
  return using(tabId, 'input', NEED, async () => {
    const a = await toTop(tabId, frameId, m.from.x, m.from.y), b = await toTop(tabId, frameId, m.to.x, m.to.y), held = { button: 'left', buttons: 1 };
    let data = null, got;
    const taken = new Promise((r) => { got = r; });
    const off = onEvent(tabId, (method, params) => { if (method === 'Input.dragIntercepted') { data = params.data; got(); } });
    const sessions = ['', ...childs(tabId)];
    const intercept = (enabled) => Promise.all(sessions.map((s) => send(tabId, 'Input.setInterceptDrags', { enabled }, s).catch(() => {})));
    const between = (k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
    await intercept(true);
    try {
      await move(tabId, a);
      await send(tabId, 'Input.dispatchMouseEvent', { type: 'mousePressed', ...a, ...held, clickCount: 1 });
      for (const d of [3, 8]) await move(tabId, { x: a.x + d, y: a.y + d }, held);  // a drag begins only after a few pixels
      await Promise.race([taken, sleep(300)]);
      for (let i = 1; i <= 10; i++) {
        if (data) await send(tabId, 'Input.dispatchDragEvent', { type: i === 1 ? 'dragEnter' : 'dragOver', ...between(i / 10), data });
        else await move(tabId, between(i / 10), held);
        await sleep(15);
      }
      if (data) await send(tabId, 'Input.dispatchDragEvent', { type: 'drop', ...b, data });
      await send(tabId, 'Input.dispatchMouseEvent', { type: 'mouseReleased', ...b, button: 'left', buttons: 0, clickCount: 1 });
      return { html5: !!data };
    } finally { off(); await intercept(false); }
  });
}

// ---- the keyboard (US layout, as in Puppeteer): name -> [key, code, windows key code, text]
const KEYS = { Enter: ['Enter', 'Enter', 13, '\r'], Tab: ['Tab', 'Tab', 9], Escape: ['Escape', 'Escape', 27], Backspace: ['Backspace', 'Backspace', 8], Delete: ['Delete', 'Delete', 46],
  Insert: ['Insert', 'Insert', 45], Space: [' ', 'Space', 32, ' '], Home: ['Home', 'Home', 36], End: ['End', 'End', 35], PageUp: ['PageUp', 'PageUp', 33], PageDown: ['PageDown', 'PageDown', 34],
  ArrowLeft: ['ArrowLeft', 'ArrowLeft', 37], ArrowUp: ['ArrowUp', 'ArrowUp', 38], ArrowRight: ['ArrowRight', 'ArrowRight', 39], ArrowDown: ['ArrowDown', 'ArrowDown', 40],
  ContextMenu: ['ContextMenu', 'ContextMenu', 93], Shift: ['Shift', 'ShiftLeft', 16], Control: ['Control', 'ControlLeft', 17], Alt: ['Alt', 'AltLeft', 18], Meta: ['Meta', 'MetaLeft', 91] };
for (let i = 1; i <= 12; i++) KEYS['F' + i] = ['F' + i, 'F' + i, 111 + i];
const NAMES = { esc: 'Escape', return: 'Enter', del: 'Delete', up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', ctrl: 'Control', ' ': 'Space', cmd: 'Meta' };
for (const k of Object.keys(KEYS)) NAMES[k.toLowerCase()] = k;
const PUNCT = { ';:': ['Semicolon', 186], '=+': ['Equal', 187], ',<': ['Comma', 188], '-_': ['Minus', 189], '.>': ['Period', 190], '/?': ['Slash', 191], '`~': ['Backquote', 192],
  '[{': ['BracketLeft', 219], '\\|': ['Backslash', 220], ']}': ['BracketRight', 221], "'\"": ['Quote', 222] };
const DIGITS = ')!@#$%^&*(';
function keyOf(name) {  // -> {key, code, vk, text, shift}
  const named = KEYS[NAMES[name.toLowerCase()]];
  if (named) return { key: named[0], code: named[1], vk: named[2], text: named[3] };
  if ([...name].length !== 1) throw new Error(`нет клавиши «${name}»: Enter, Tab, Escape, ArrowDown, F5, a, Control+a …`);
  if (/[a-z]/i.test(name)) return { key: name, code: 'Key' + name.toUpperCase(), vk: name.toUpperCase().charCodeAt(0), text: name, shift: /[A-Z]/.test(name) };
  if (/\d/.test(name)) return { key: name, code: 'Digit' + name, vk: 48 + Number(name), text: name };
  if (DIGITS.includes(name)) return { key: name, code: 'Digit' + DIGITS.indexOf(name), vk: 48 + DIGITS.indexOf(name), text: name, shift: true };
  const p = Object.keys(PUNCT).find((k) => k.includes(name));
  if (p) return { key: name, code: PUNCT[p][0], vk: PUNCT[p][1], text: name, shift: p[1] === name };
  return { key: name, code: '', vk: 0, text: name };  // ж, é, emoji: no key of this layout, the text arrives all the same
}
async function stroke(tabId, k, modifiers) {
  if (k.shift) modifiers |= MODS.shift;
  if (modifiers === MODS.shift && /^[a-z]$/.test(k.key)) k = { ...k, key: k.key.toUpperCase(), text: k.text.toUpperCase() };
  const text = modifiers & ~MODS.shift ? '' : k.text || '';  // Ctrl+A is no letter
  const o = { modifiers, key: k.key, code: k.code, windowsVirtualKeyCode: k.vk };
  await send(tabId, 'Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...o, text, unmodifiedText: text });
  await send(tabId, 'Input.dispatchKeyEvent', { type: 'keyUp', ...o });
}
export async function keys(m, tabId) {  // {key: 'Control+a'} | {text, slowly, submit}: into what is focused in the page
  return using(tabId, 'input', NEED, async () => {
    if (m.key) {
      const parts = m.key === '+' ? ['+'] : m.key.replace(/\+\+$/, '+Plus').split('+'), name = parts.pop();
      await stroke(tabId, keyOf(name === 'Plus' ? '+' : name), bits(parts));
    }
    if (m.text && m.slowly) for (const ch of m.text) { await stroke(tabId, keyOf(ch === '\n' ? 'Enter' : ch), 0); await sleep(40); }
    else if (m.text) await send(tabId, 'Input.insertText', { text: m.text });
    if (m.submit) await stroke(tabId, keyOf('Enter'), 0);
    return true;
  });
}

// ---- files: the page's own file chooser is caught before it opens and gets the paths
const choosers = new Map();  // tabId -> {chosen: promise of [sessionId, params], off}
export async function filesArm(m, tabId) {
  await using(tabId, 'input', NEED, async () => {
    const sessions = ['', ...childs(tabId)];
    for (const s of sessions) if (s) await send(tabId, 'Page.enable', {}, s).catch(() => {});
    let off;
    const chosen = new Promise((r) => { off = onEvent(tabId, (method, params, s) => { if (method === 'Page.fileChooserOpened') r([s, params]); }); });
    for (const s of sessions) {
      await send(tabId, 'Page.setInterceptFileChooserDialog', { enabled: true }, s).catch(() => {});
      await send(tabId, 'Runtime.evaluate', { expression: '0', userGesture: true }, s).catch(() => {});  // an input opens its chooser only after an action of the user
    }
    choosers.set(tabId, { chosen, off, sessions });
  });
  return true;
}
export async function filesSet(m, tabId) {
  const c = choosers.get(tabId);
  if (!c) throw new Error('upload: нет окна выбора файла');
  choosers.delete(tabId);
  return using(tabId, 'input', NEED, async () => {
    try {
      const got = await Promise.race([c.chosen, sleep(5000)]);
      if (!got) throw new Error('not a file field: нажатие не открыло выбор файла');
      const [s, p] = got;
      if (m.paths.length > 1 && p.mode !== 'selectMultiple') throw new Error('это поле принимает один файл');
      await send(tabId, 'DOM.setFileInputFiles', { files: m.paths, backendNodeId: p.backendNodeId }, s).catch((e) => {
        throw new Error(/not allowed/i.test(e.message) ? 'Chrome не даёт расширению файлы: включи «Разрешить доступ к URL файлов» в chrome://extensions → Elitra' : e.message);
      });
      return { files: m.paths.length };
    } finally {
      c.off();
      for (const s of c.sessions) await send(tabId, 'Page.setInterceptFileChooserDialog', { enabled: false }, s).catch(() => {});
    }
  });
}
