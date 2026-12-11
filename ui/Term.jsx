// Claude Code sessions of the terminal host (termhost/, 127.0.0.1:8791) in the Elitra console: no terminal windows, the console is
// the terminal. Data and transport are in browser/store.js and browser/term.js; this file draws:
//  - TermView: one session's terminal (xterm.js + the fit addon) with a slim bar: its state (waiting = it needs Yarik, highlighted),
//    Esc / Shift+Tab / Ctrl+C, «Чат» (a session with an Elitra origin: the same tab shows its chat), kill; an ended or lost
//    session: «продолжить» (--resume its Claude session, else --continue) and «убрать»; its subagents, read-only.
//    Claude's start questions (the development-channels warning, «trust this folder») wait for Enter, which only Yarik gives:
//    the bar says so and the terminal takes the keyboard.
//  - TermNew: «>_» next to 🔗 / 🔔: a folder (projects, bound folders, recent, or a typed path), then new / --continue / --resume.
//  - TermMark: the state dot on a session tab; TermWait: «ждёт тебя: …» next to ✳ (every browser tab, console open or not).
// Looks: xterm's own CSS and TERM_CSS go into the console's document as one more constructable stylesheet (ensureTermSheet).
import { useContext, useEffect, useRef, useState } from 'react';
import { FontCtx } from './fontscale.js';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import XTERM_CSS from '@xterm/xterm/css/xterm.css' with { type: 'text' };
import { createTermConn } from '../browser/term.js';

export const STATE_RU = { busy: 'работает', waiting: 'ждёт тебя', idle: 'ждёт ввода', starting: 'запускается', dead: 'завершена' };
const AGENT_RU = { running: 'работает', done: 'готово', stopped: 'остановлен', unknown: '?' };
const PROMPT_RU = {
  channels: 'ждёт тебя: предупреждение о development channels — нажми Enter',
  trust: 'ждёт тебя: доверять этой папке? — нажми Enter',
};
const baseName = (p) => String(p || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || '';
const errText = (e) => String((e && e.message) || e);

/** The state of a host session as one word for CSS: idle | busy | starting | waiting (needs Yarik) | dead | lost. */
export function termKey(t) {
  if (!t) return '';
  if (t.state === 'dead') return t.lost ? 'lost' : 'dead';
  if (t.startPrompt || t.state === 'waiting') return 'waiting';
  return t.state || 'starting';
}
export const termNeedsYou = (t) => termKey(t) === 'waiting';
/** The state in words (tab tips, the terminal's bar). */
export function termText(t) {
  if (!t) return '';
  if (t.state === 'dead') return t.lost ? 'оборвалась вместе с прежним хостом: можно продолжить (--resume)' : 'завершена' + (t.exitCode != null ? ', код ' + t.exitCode : '');
  if (t.startPrompt) return PROMPT_RU[t.startPrompt] || 'ждёт тебя: вопрос при запуске — нажми Enter';
  if (t.state === 'waiting') return 'ждёт тебя' + (t.waitingFor ? ': ' + t.waitingFor : '');
  return STATE_RU[t.state] || t.state || 'запускается';
}

// ------------------------------------------------------------------ looks
const TERM_CSS = /* css */ `
/* terminal sessions (ui/Term.jsx): the view replaces the chat pane; its bar is slim, «waiting» (needs Yarik) is orange */
.ec-term { display: flex; flex-direction: column; min-height: 0; position: relative; background: #101014; }
.ec.ec-fill .ec-term, .ec.ec-full .ec-term { flex: 1; }
.ec:not(.ec-fill):not(.ec-full) .ec-term { height: calc(var(--h, 360px) + 56px); }
.ec-tbar { flex: none; position: relative; display: flex; align-items: center; gap: 4px; min-width: 0; padding: 3px 6px; background: var(--panel); border-bottom: 1px solid var(--line); font-size: 12px; }
.ec-tbar[data-ts="waiting"] { background: #4a2a10; border-bottom-color: #ff8a3d88; }
.ec-tstate { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--muted); }
.ec-tbar[data-ts="waiting"] .ec-tstate { color: #ffd08a; font-weight: 600; }
.ec-tsp { flex: 1 1 auto; }
.ec .ec-tbar button { flex: none; min-width: 0; padding: 1px 7px; font-size: 11.5px; line-height: 16px; border-radius: 5px; }
.ec .ec-tbar button.ec-tenter { background: #d97757; border-color: transparent; color: #fff; font-weight: 600; }
.ec .ec-tbar button.ec-tenter:hover { background: #e48a6c; color: #fff; }
.ec .ec-tbar button.ec-tdanger { color: var(--err); }
.ec-term-box { flex: 1 1 auto; min-height: 0; overflow: hidden; padding: 4px 0 2px 6px; }
.ec-term-box .xterm { height: 100%; }
.ec-term-none { padding: 14px; color: var(--muted); font-size: 12.5px; }
.ec-terr { position: absolute; left: 8px; right: 8px; bottom: 6px; z-index: 2; padding: 4px 8px; border-radius: 6px; background: #8b2a26e6; color: #fff; font-size: 11.5px; pointer-events: none; }
.ec-tagents { position: absolute; right: 6px; top: calc(100% + 2px); z-index: 5; min-width: 220px; max-width: min(420px, calc(100% - 12px)); max-height: 220px; overflow: auto;
  display: flex; flex-direction: column; gap: 2px; padding: 5px; background: var(--panel2); border: 1px solid var(--line2); border-radius: 8px; box-shadow: 0 8px 24px rgba(0,0,0,.5); }
.ec-tagent { display: flex; align-items: baseline; gap: 6px; min-width: 0; font-size: 11.5px; line-height: 15px; }
.ec-tagent b { flex: none; color: var(--fg-strong); font-weight: 600; }
.ec-tagent span:last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--muted); }
/* the state dot of a host session (tabs, bar, lists) */
.ec-ts { flex: none; display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #6b7480; }
.ec-ts[data-ts="idle"] { background: var(--ok); }
.ec-ts[data-ts="busy"] { background: var(--warn); animation: ec-tpulse 1.2s ease-in-out infinite; }
.ec-ts[data-ts="starting"] { background: var(--accent); animation: ec-tpulse 1.2s ease-in-out infinite; }
.ec-ts[data-ts="waiting"] { background: #ff8a3d; box-shadow: 0 0 0 2px #ff8a3d55, 0 0 8px #ff8a3d; animation: ec-tpulse .9s ease-in-out infinite; }
.ec-ts[data-ts="dead"] { background: transparent; border: 1.5px solid #6b7480; }
.ec-ts[data-ts="lost"] { background: transparent; border: 1.5px dashed var(--warn); }
@keyframes ec-tpulse { 50% { opacity: .35; } }
/* a session tab: «>_» / «чат» = what it shows (click: switch); one that needs Yarik is orange */
.ec .ec-stab .ec-tmode { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 22px; border-radius: 5px; color: var(--muted); opacity: .75; cursor: pointer; }
.ec .ec-stab .ec-tmode svg { width: 15px; height: 15px; flex: none; }
.ec .ec-stab .ec-tmode:hover { opacity: 1; color: #fff; background: var(--accent, #3b82f6); }
.ec .ec-stab.ec-stab-wait { color: #ffd08a; border-color: #ff8a3d99; background: #ff8a3d1f; opacity: 1; }
.ec .ec-stab.ec-stab-wait.on { background: #ff8a3d33; }
/* «>_» new session (next to 🔗 / 🔔, the same look): a list of folders, then how to start */
.ec-termnew { flex: none; position: relative; align-self: center; display: flex; align-items: center; margin: 2px 0 2px 2px; }
.ec-tnew { position: absolute; right: 0; top: calc(100% + 4px); z-index: 6; width: 300px; max-width: calc(100vw - 24px); max-height: 340px; overflow: auto;
  display: flex; flex-direction: column; gap: 1px; padding: 5px; background: var(--panel2); border: 1px solid var(--line2); border-radius: 8px; box-shadow: 0 8px 24px rgba(0,0,0,.5); }
.ec .ec-tnew .ec-field { width: 100%; margin: 2px 0; padding: 4px 7px; font-size: 12px; }
.ec-tnew-row { display: flex; gap: 4px; padding: 2px 2px 4px; }
.ec .ec-tnew-row button { flex: 1 1 auto; min-width: 0; padding: 4px 6px; font-size: 12px; }
.ec-tnew-msg { padding: 3px 6px; font-size: 11.5px; color: var(--muted); overflow-wrap: anywhere; }
.ec-tnew-msg.err { color: var(--err); }
.ec-tnew-sub { flex: none; color: var(--muted); font-size: 10.5px; }
/* «ждёт тебя: …» next to ✳: visible in every browser tab, the console open or not */
.ec .ec-cluster .ec-twait { pointer-events: auto; display: flex; align-items: center; gap: 6px; height: 24px; max-width: 280px; padding: 0 10px 0 8px; border-radius: 12px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; background: #4a2a10; border: 1px solid #ff8a3d; color: #ffd08a; font: 600 12px/1 var(--ui); box-shadow: 0 2px 10px rgba(0,0,0,.4); }
.ec .ec-cluster .ec-twait::before { content: ""; flex: none; width: 8px; height: 8px; border-radius: 50%; background: #ff8a3d; animation: ec-tpulse .9s ease-in-out infinite; }
.ec .ec-cluster .ec-twait:hover { background: #5c3414; color: #ffe2b8; }
@media (prefers-reduced-motion: reduce) { .ec-ts, .ec .ec-cluster .ec-twait::before { animation: none !important; } }
`;
const sheets = new WeakMap();  // document -> its sheet (a constructable sheet belongs to one document: the page or the PiP window)
/** Adds xterm's CSS + TERM_CSS to the console's document once (again when a page reassigned its adoptedStyleSheets). */
export function ensureTermSheet(doc) {
  if (!doc || !('adoptedStyleSheets' in doc)) return;
  let sh = sheets.get(doc);
  if (!sh) {
    try {
      sh = new (doc.defaultView || window).CSSStyleSheet();
      sh.replaceSync(XTERM_CSS + TERM_CSS);
    } catch (_) { return; }
    sheets.set(doc, sh);
  }
  if (!doc.adoptedStyleSheets.includes(sh)) doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sh];
}

export function TermMark({ t }) {
  return t ? <span className="ec-ts" data-ts={termKey(t)} aria-label={termText(t)} /> : null;
}

// ------------------------------------------------------------------ the terminal
const THEME = { background: '#101014', foreground: '#e6e3dc', cursor: '#d97757', selectionBackground: '#d9775755' };
const Ico = ({ d }) => <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={d} /></svg>;
const ICO_TERM = 'M1.5 2.5h9v7h-9z M3.5 5l1.5 1.2-1.5 1.2 M6.5 7.5h2';

/**
 * id: the host session; t: its info from the list (may lag right after a start); linked: it has an Elitra origin (onChat shows
 * that origin's chat instead).
 */
export function TermView({ store, s, id, t, onChat }) {
  const boxRef = useRef(null);
  const x = useRef(null);  // {term, conn, claim}
  const [err, setErr] = useState('');
  const [live, setLive] = useState(null);  // {state, alive} from the output polls (fresher than the list)
  const [agents, setAgents] = useState([]);
  const [agentsOpen, setAgentsOpen] = useState(false);
  const [sure, setSure] = useState('');  // the action waiting for its second click (kill)
  const api = store.termApi;
  const doc = store.doc || document;
  const info = t || { id, state: live && !live.alive ? 'dead' : 'starting' };
  const alive = t ? t.state !== 'dead' : !(live && live.alive === false);
  const key = termKey(info);
  const fontScale = useContext(FontCtx).scale;
  const fontRef = useRef(fontScale);
  fontRef.current = fontScale;

  useEffect(() => {  // one xterm per session view; attached only while it can be seen
    if (!api || !boxRef.current) return undefined;
    const term = new Terminal({
      cursorBlink: true, fontFamily: '"Cascadia Mono", Consolas, "Courier New", monospace', fontSize: Math.round(13 * fontRef.current * 10) / 10, scrollback: 5000,
      allowProposedApi: true, theme: THEME,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(boxRef.current);
    const st = { term, conn: null, claim: null };
    x.current = st;
    let following = false;  // resizing to another client's size: not this view's claim
    const resizeTo = (cols, rows) => {
      if (cols === term.cols && rows === term.rows) return;
      following = true;
      try { term.resize(cols, rows); } finally { following = false; }
    };
    // the view that is typed into decides the pty size: fit on attach, on focus and when its box changes while the page has focus
    const claim = () => { try { if (boxRef.current && boxRef.current.offsetWidth > 0 && boxRef.current.offsetHeight > 0) fit.fit(); } catch (_) { /* not laid out */ } };
    st.claim = claim;
    const cb = {
      onReset: (snap) => { term.reset(); resizeTo(snap.cols, snap.rows); term.write(snap.data, claim); },
      onData: (data) => term.write(data),
      onSize: resizeTo,
      onState: (state, isAlive) => setLive((v) => (v && v.state === state && v.alive === isAlive ? v : { state, alive: isAlive })),
      onError: setErr,
      onGone: () => setErr('этой сессии в хосте больше нет'),
    };
    const want = () => doc.visibilityState === 'visible' && !!boxRef.current && boxRef.current.offsetWidth > 0;
    const sync = () => {
      if (want()) { if (!st.conn) st.conn = createTermConn(api, id, cb, store.termSocket); } else if (st.conn) { st.conn.close(); st.conn = null; }
    };
    const subs = [
      term.onData((d) => { if (st.conn) st.conn.input(d); }),
      term.onBinary((d) => { if (st.conn) st.conn.input(d); }),
      term.onResize(({ cols, rows }) => { if (!following && st.conn) st.conn.resize(cols, rows); }),
    ];
    term.attachCustomKeyEventHandler((e) => {
      // Shift+Enter: a new line in Claude's input (ESC CR, what /terminal-setup binds), not a send
      if (e.key === 'Enter' && e.shiftKey && !e.ctrlKey && !e.altKey) {
        if (e.type === 'keydown' && st.conn) st.conn.input('\x1b\r');
        return false;
      }
      if (e.type !== 'keydown') return true;
      // Ctrl+C with a selection (or Ctrl+Shift+C) copies; without one it goes to Claude as an interrupt
      if (e.ctrlKey && e.code === 'KeyC' && (e.shiftKey || term.hasSelection())) {
        try { navigator.clipboard.writeText(term.getSelection()); } catch (_) { /* no clipboard */ }
        term.clearSelection();
        return false;
      }
      if (e.ctrlKey && !e.altKey && e.code === 'KeyV') return false;  // the browser pastes (bracketed when Claude asked for it)
      return true;
    });
    const onFocus = () => claim();
    if (term.textarea) term.textarea.addEventListener('focus', onFocus);
    let timer = null;
    const ro = new ResizeObserver(() => {
      sync();
      clearTimeout(timer);
      timer = setTimeout(() => { if (doc.hasFocus()) claim(); }, 80);
    });
    ro.observe(boxRef.current);
    doc.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      x.current = null;
      clearTimeout(timer);
      ro.disconnect();
      doc.removeEventListener('visibilitychange', sync);
      if (term.textarea) term.textarea.removeEventListener('focus', onFocus);
      if (st.conn) st.conn.close();
      subs.forEach((d) => d.dispose());
      term.dispose();
    };
  }, [api, id, doc]);

  useEffect(() => {  // a new text size: bigger cells, so re-fit (the resize goes to the pty through term.onResize)
    const st = x.current;
    if (!st) return;
    const fs = Math.round(13 * fontScale * 10) / 10;
    if (st.term.options.fontSize === fs) return;
    st.term.options.fontSize = fs;
    if (st.claim) st.claim();
  }, [fontScale]);

  // the keyboard: when asked (opened from the badge / the form) and when the session starts to need Yarik, unless he types elsewhere
  const focus = (force) => {
    const st = x.current;
    if (!st) return;
    const a = doc.activeElement;
    if (force || !a || a === doc.body || (a.closest && a.closest('.ec'))) st.term.focus();
  };
  useEffect(() => { if (Date.now() - s.termFocus < 3000) focus(true); }, [s.termFocus]);  // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (key === 'waiting') focus(false); }, [key, info.startPrompt]);  // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {  // the subagents, while the view is open and the page shown
    if (!api) return undefined;
    let on = true, timer = null;
    const load = async () => {
      if (!on) return;
      if (doc.visibilityState === 'visible') {
        try { const r = await store.termSubagents(id); if (on) setAgents(Array.isArray(r.subagents) ? r.subagents : []); } catch (_) { /* the next round */ }
      }
      if (on) timer = setTimeout(load, 4000);
    };
    load();
    return () => { on = false; clearTimeout(timer); };
  }, [api, id, doc, store]);
  useEffect(() => { if (!sure) return undefined; const tm = setTimeout(() => setSure(''), 3000); return () => clearTimeout(tm); }, [sure]);

  if (!api) {
    const port = (s.termhost && s.termhost.port) || 8791;
    return (
      <div className="ec-term">
        <div className="ec-term-none">Терминал сессии открывается на страницах с мостом Elitra (panel.fetch). Здесь: <a href={'http://127.0.0.1:' + port + '/#' + id} target="_blank" rel="noreferrer">страница хоста сессий</a>.</div>
      </div>
    );
  }
  const send = (keys) => { const st = x.current; if (st && st.conn) st.conn.keys(keys); if (st) st.term.focus(); };
  const act = (fn) => () => { fn().catch((e) => setErr(errText(e))); };
  const running = agents.filter((a) => a.status === 'running').length;
  return (
    <div className="ec-term" data-term-id={id}>   {/* the session's id: page scripts (the CRT monitor) type into the shown terminal */}
      <div className="ec-tbar" data-ts={key}>
        <TermMark t={info} />
        <span className="ec-tstate" title={termText(info) + (info.folder ? '\n' + info.folder : '') + (info.claudeSessionId ? '\nclaude ' + info.claudeSessionId : '')}>{termText(info)}</span>
        {alive && key === 'waiting' ? <button className="ec-tenter" title="Нажать Enter в терминале (ответ на вопрос Claude)" onClick={() => send(['enter'])}>Enter ⏎</button> : null}
        <span className="ec-tsp" />
        {alive ? (
          <>
            <button title="Esc (прервать / закрыть меню)" onClick={() => send(['esc'])}>Esc</button>
            <button title="Shift+Tab (режим: план / авто-правки)" onClick={() => send(['shift-tab'])}>⇧Tab</button>
            <button title="Ctrl+C" onClick={() => send(['ctrl-c'])}>^C</button>
          </>
        ) : null}
        {agents.length ? <button aria-expanded={agentsOpen} title="Субагенты этой сессии" onClick={() => setAgentsOpen((v) => !v)}>{'агенты ' + running + '/' + agents.length}</button> : null}
        {onChat ? <button title="Показать чат этой сессии (терминал останется здесь)" onClick={onChat}>Чат</button> : null}
        {alive ? (
          <button className="ec-tdanger" title="Завершить Claude в этой сессии" onClick={() => (sure === 'kill' ? (setSure(''), act(() => store.termAction(id, 'kill'))()) : setSure('kill'))}>{sure === 'kill' ? 'Точно?' : '■'}</button>
        ) : (
          <>
            {t ? <button className="ec-primary" title={t.claudeSessionId ? 'claude --resume ' + t.claudeSessionId : 'claude --continue в ' + t.folder} onClick={act(() => store.resumeTerm(t))}>Продолжить</button> : null}
            <button title="Убрать эту сессию из списка" onClick={act(() => store.termAction(id, 'remove'))}>Убрать</button>
          </>
        )}
        {agentsOpen && agents.length ? (
          <div className="ec-tagents" role="list" aria-label="Субагенты">
            {agents.slice().reverse().map((a, i) => (
              <div key={a.id || i} className="ec-tagent" role="listitem">
                <span className="ec-ts" data-ts={a.status === 'running' ? 'busy' : a.status === 'done' ? 'idle' : 'dead'} />
                <b>{a.name || a.type || 'agent'}</b>
                <span title={a.description}>{(a.description || '') + ' · ' + (AGENT_RU[a.status] || a.status)}</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
      <div className="ec-term-box" ref={boxRef} />
      {err ? <div className="ec-terr" role="status">{err}</div> : null}
    </div>
  );
}

// ------------------------------------------------------------------ a new session
export function TermNew({ s, store }) {
  const [open, setOpen] = useState(false);
  const [folders, setFolders] = useState(null);
  const [path, setPath] = useState('');
  const [sel, setSel] = useState(null);  // {path, label}
  const [res, setRes] = useState(null);  // resumable Claude sessions of sel
  const [msg, setMsg] = useState({ text: '', err: false });
  const [busy, setBusy] = useState(false);
  const boxRef = useRef(null);
  const DOC = store.doc || document;
  useEffect(() => {
    if (!open) return undefined;
    const dn = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    const k = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    DOC.addEventListener('pointerdown', dn, true);
    DOC.addEventListener('keydown', k, true);
    setSel(null); setRes(null); setMsg({ text: '', err: false });
    store.termFolders().then((r) => setFolders(r.folders || []), (e) => { setFolders([]); setMsg({ text: 'хост сессий: ' + errText(e), err: true }); });
    return () => { DOC.removeEventListener('pointerdown', dn, true); DOC.removeEventListener('keydown', k, true); };
  }, [open, store, DOC]);
  if (!store.termApi) return null;
  const pick = (f) => {
    setSel(f); setRes(null); setMsg({ text: '', err: false });
    store.termResumable(f.path).then((r) => setRes(r.sessions || []), (e) => { setRes([]); setMsg({ text: errText(e), err: true }); });
  };
  const start = async (mode, resume) => {
    setBusy(true); setMsg({ text: 'запускаю…', err: false });
    try {
      await store.newTerm({ folder: sel.path, mode, resume, title: sel.label });
      setOpen(false);
    } catch (e) { setMsg({ text: '✗ не запустилось: ' + errText(e), err: true }); }
    setBusy(false);
  };
  const typed = () => { const p = path.trim().replace(/^"|"$/g, ''); if (p) pick({ path: p, label: baseName(p) || p }); };
  const host = s.termhost;
  const when = (ms) => { try { return new Date(ms).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (_) { return ''; } };
  return (
    <div className="ec-termnew" ref={boxRef}>
      <button className="ec-tb" aria-haspopup="true" aria-expanded={open} aria-label="Новая сессия Claude в консоли"
        title={'Новая сессия Claude прямо в консоли, без окна терминала: папка → новая, --continue или --resume'
          + (host && !host.ok ? '\nХост сессий недоступен: ' + (host.error || '?') : '')} onClick={() => setOpen((v) => !v)}>
        <Ico d={ICO_TERM} />
      </button>
      {open ? (
        <div className="ec-tnew" role="menu" aria-label="Новая сессия Claude" onKeyDown={(e) => e.stopPropagation()}>
          {host && !host.ok ? <div className="ec-tnew-msg err">{'Хост сессий (termhost) недоступен: ' + (host.error || '?')}</div> : null}
          {!sel ? (
            <>
              <div className="ec-bindpop-title">Новая сессия Claude — папка</div>
              {folders === null ? <div className="ec-tnew-msg">…</div> : null}
              {(folders || []).map((f) => (
                <button key={f.path} role="menuitem" className="ec-bindrow" title={f.path} onClick={() => pick(f)}>
                  <span className="ec-bindrow-t">{f.label}</span><span className="ec-tnew-sub">{f.source === 'project' ? 'проект' : f.source === 'launcher' ? '▸ Claude' : 'недавняя'}</span>
                </button>
              ))}
              <input className="ec-field" value={path} placeholder="или путь к папке, Enter" aria-label="Путь к папке" spellCheck={false}
                onChange={(e) => setPath(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); typed(); } }} />
            </>
          ) : (
            <>
              <div className="ec-bindpop-title" title={sel.path}>{sel.label + ' — как запустить'}</div>
              <div className="ec-tnew-row">
                <button className="ec-primary" disabled={busy} title={'claude в ' + sel.path} onClick={() => start('new')}>Новая</button>
                <button disabled={busy} title="claude --continue: последний разговор в этой папке" onClick={() => start('continue')}>--continue</button>
                <button disabled={busy} onClick={() => setSel(null)}>Назад</button>
              </div>
              {res === null ? <div className="ec-tnew-msg">…</div> : null}
              {res && res.length ? <div className="ec-bindpop-title">--resume:</div> : null}
              {(res || []).map((r) => (
                <button key={r.id} role="menuitem" className="ec-bindrow" disabled={busy} title={'claude --resume ' + r.id + (r.title ? '\n' + r.title : '')} onClick={() => start('resume', r.id)}>
                  <span className="ec-bindrow-t">{r.title || r.id.slice(0, 8)}</span><span className="ec-tnew-sub">{when(r.modified)}</span>
                </button>
              ))}
            </>
          )}
          {msg.text ? <div className={'ec-tnew-msg' + (msg.err ? ' err' : '')} role="status">{msg.text}</div> : null}
        </div>
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------------ «ждёт тебя» next to ✳
export function TermWait({ s, store }) {
  const w = (s.terms || []).filter(termNeedsYou);
  if (!w.length) return null;
  const nameOf = (t) => {
    const o = t.origin ? s.origins.find((x) => x.id === t.origin) : null;
    return (o && (o.label || o.folder)) || t.title || baseName(t.folder) || t.id;
  };
  const first = w[0];
  return (
    <button className="ec-twait" title={w.map((t) => nameOf(t) + ': ' + termText(t)).join('\n') + '\nКлик: открыть терминал'}
      onClick={() => store.openTerm(first.id)}>
      {'ждёт тебя: ' + nameOf(first) + (w.length > 1 ? ' +' + (w.length - 1) : '')}
    </button>
  );
}
