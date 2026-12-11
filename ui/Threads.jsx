// Reply threads in the Elitra console feed (self-contained: App.jsx only calls groupThreads(), <Thread> and the ↩ button).
//
// Wire format (plain text, no server support needed):
//   user -> Claude   first line of the message:  [тред ↩N «короткая цитата» — ответь в этот тред: начни ответ с «↩N»]
//   Claude -> user   its post starts with:       ↩N текст ответа            (N = the post number shown as №N in the feed)
// groupThreads() turns the flat post list into root posts with `.thread = [replies]` (the marker / prefix is stripped), a reply
// to a reply lands in the same (root) thread. A reply to an unknown number is shown as an ordinary post (marker stripped).
import { useEffect, useRef, useState } from 'react';

export const THREAD_RE = /^\[тред ↩(\d{1,9})[^\]\n]*\]\s*/;   // the user's marker
export const REPLY_RE = /^↩\s?(\d{1,9})(?!\d)[\s:.,)\-]*/;     // Claude's prefix

const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

export function excerptOf(text) {  // one short line of a post, safe inside the [тред …] marker
  for (const raw of String(text || '').split('\n')) {
    const l = raw.replace(/^\s*(?:↩\d+\s*)/, '').replace(/[\[\]«»]/g, ' ').replace(/\s+/g, ' ').trim();
    if (l && !/^\s*фото:/i.test(l) && !/^ПКМ на /.test(l)) return clip(l, 60);
  }
  return '';
}
export function threadMark(no, excerpt) {
  return '[тред ↩' + no + (excerpt ? ' «' + excerpt + '»' : '') + ' — ответь в этот тред: начни ответ с «↩' + no + '»]';
}

// posts: the output of buildPosts (system rows have no `no`). Returns top-level posts (a new array of new objects);
// `.lastReply` of the array = the newest post when it is a thread reply.
export function groupThreads(posts) {
  const out = [];
  const rootOf = new Map();  // post no -> the top-level post of its thread
  let lastReply = null;
  for (const p0 of posts) {
    if (p0.system) { out.push(p0); lastReply = null; continue; }
    let p = { ...p0 };
    const m = (p.you ? THREAD_RE : REPLY_RE).exec(p.text);
    if (m) {
      p.text = p.text.slice(m[0].length);
      const root = rootOf.get(+m[1]);
      if (root && root.no !== p.no) {
        p.root = root.no;
        (root.thread || (root.thread = [])).push(p);
        rootOf.set(p.no, root);
        lastReply = p;
        continue;
      }
    }
    rootOf.set(p.no, p);
    out.push(p);
    lastReply = null;
  }
  out.lastReply = lastReply;
  return out;
}

// ------------------------------------------------------------------ look (own constructable sheet, like the terminal's)
const CSS = `
.ec .ec-thr-btn { color: var(--muted); font-size: 13px; line-height: 1; margin-left: 8px; cursor: pointer; opacity: 0; user-select: none; }
.ec .ec-post:hover .ec-thr-btn, .ec .ec-thr-btn:focus-visible { opacity: 1; }
.ec .ec-thr-btn:hover { color: var(--accent); }
.ec .ec-thread { margin: -4px 0 10px 14px; padding: 4px 0 0 10px; border-left: 2px solid var(--accent); }
.ec .ec-thread .ec-postwrap { margin: 0 0 6px; }
.ec .ec-thr-head { display: flex; align-items: center; gap: 8px; margin: 0 0 4px; color: var(--muted); font-size: 11.5px; cursor: pointer; user-select: none; }
.ec .ec-thr-head:hover { color: var(--accent); }
.ec .ec-thr-head .ec-thr-ico { color: var(--accent); }
.ec .ec-thr-box { display: flex; gap: 6px; align-items: flex-end; margin: 2px 0 6px; }
.ec .ec-thr-in { flex: 1; min-width: 0; box-sizing: border-box; resize: none; min-height: 30px; max-height: 120px; padding: 5px 8px; font: inherit; font-size: 12.5px; color: inherit; background: rgba(127,127,127,.12); border: 1px solid rgba(127,127,127,.35); border-radius: 6px; outline: none; }
.ec .ec-thr-in:focus { border-color: var(--accent); }
.ec .ec-thr-go, .ec .ec-thr-x { flex: none; padding: 4px 9px; font: inherit; font-size: 12px; color: inherit; background: transparent; border: 1px solid rgba(127,127,127,.4); border-radius: 6px; cursor: pointer; }
.ec .ec-thr-go { color: var(--accent); border-color: var(--accent); }
.ec .ec-thr-go:hover, .ec .ec-thr-x:hover { background: rgba(127,127,127,.18); }
.ec[data-size="S"] .ec-thread { margin-left: 6px; padding-left: 6px; }
`;
const sheets = new WeakMap();
export function ensureThreadSheet(doc) {
  if (!doc || !('adoptedStyleSheets' in doc)) return;
  let sh = sheets.get(doc);
  if (!sh) {
    try { sh = new (doc.defaultView || window).CSSStyleSheet(); sh.replaceSync(CSS); } catch (_) { return; }
    sheets.set(doc, sh);
  }
  if (!doc.adoptedStyleSheets.includes(sh)) doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sh];
}

// ------------------------------------------------------------------ components
function ThreadBox({ store, root, onClose }) {
  const [text, setText] = useState('');
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.focus(); }, []);
  const send = () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    store.send(threadMark(root.no, excerptOf(root.text)) + '\n' + t, (back) => setText((cur) => cur || back));
  };
  return (
    <div className="ec-thr-box">
      <textarea ref={ref} className="ec-thr-in" rows={1} value={text} placeholder={'Ответить в треде №' + root.no + '…'}
        title="Enter — отправить в тред, Shift+Enter — новая строка, Esc — закрыть"
        onChange={(e) => { window.__elitraTyping = Date.now(); setText(e.target.value); }}
        onKeyDown={(e) => {
          e.stopPropagation();  // keep the site's keyboard shortcuts out of the text field
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
          else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
        }} />
      <button type="button" className="ec-thr-go" onClick={send} title="Отправить в тред (Enter)">В тред</button>
      <button type="button" className="ec-thr-x" onClick={onClose} title="Закрыть поле треда" aria-label="Закрыть поле треда">✕</button>
    </div>
  );
}

// the replies of one root post (a branch under it) + a «write in the thread» box; `renderPost` draws one reply
export function Thread({ root, open, onClose, store, renderPost }) {
  const [folded, setFolded] = useState(false);
  const elRef = useRef(null);
  useEffect(() => { if (elRef.current) ensureThreadSheet(elRef.current.ownerDocument); });
  const replies = root.thread || [];
  const showBox = open && !folded;
  return (
    <div className="ec-thread" ref={elRef} data-thread={root.no}>
      {replies.length ? (
        <div className="ec-thr-head" role="button" tabIndex={0} aria-expanded={!folded} onClick={() => setFolded(!folded)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFolded(!folded); } }}
          title={folded ? 'Показать тред' : 'Свернуть тред'}>
          <span className="ec-thr-ico">{folded ? '▸' : '▾'}</span>
          <span>{'тред · ' + replies.length + ' ' + (replies.length % 10 === 1 && replies.length % 100 !== 11 ? 'ответ' : (replies.length % 10 >= 2 && replies.length % 10 <= 4 && (replies.length % 100 < 10 || replies.length % 100 >= 20) ? 'ответа' : 'ответов'))}</span>
        </div>
      ) : null}
      {folded ? null : replies.map((r) => renderPost(r))}
      {showBox ? <ThreadBox store={store} root={root} onClose={onClose} /> : null}
    </div>
  );
}
