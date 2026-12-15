// ==UserScript==
// @name         Browser Elitra
// @namespace    yarik-job-search
// @version      3.37
// @description  Shares a tab with Claude only after you press «Раздать доступ к вкладке» (badge, bottom left): Claude then sees what happens in that tab and can read, fill fields and upload a CV through the local Browser Elitra server (bridge API on 127.0.0.1:8766). Tabs opened from a shared tab are shared too. «Консоль ▾» lists the Claude sessions connected to the Elitra console (connect to one) and the bound folders (Alt+Shift+C opens Claude --continue in the last one). Page scripts Claude saved for a site get a «▶» button and an «авто» switch on the badge. Send / Submit and captchas stay with you.
// @match        *://*/*
// @match        file:///*
// @grant        GM_xmlhttpRequest
// @grant        GM_addElement
// @grant        GM_addStyle
// @grant        GM_getTab
// @grant        GM_saveTab
// @grant        GM_openInTab
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        window.onurlchange
// @connect      127.0.0.1
// @run-at       document-end
// @sandbox      DOM
// @downloadURL  http://127.0.0.1:8766/claude-bridge.user.js
// @updateURL    http://127.0.0.1:8766/claude-bridge.user.js
// ==/UserScript==

// Thin client: no business logic here. It (1) keeps the per-tab share switch, (2) reports what happens in a shared
// tab, (3) runs generic commands. Everything else lives in the bridge and in Claude.
// Unshared tabs send nothing. Frames of a shared tab work too (they learn the share state from the top page).

(function () {
  'use strict';
  const API = 'http://127.0.0.1:8766';
  // ---------------------------------------------------------------------------------------- before the first paint
  // The early part (CSS from the stored copy) runs first; the rest is boot(), started at DOMContentLoaded or at once.
  // @run-at is document-end (the timing that worked in the user's Tampermonkey); document-start (3.2) left the badge
  // missing there, so it is not used until it is proven in the real Tampermonkey.
  // CSS that Claude saved for this site with the `css` op (e.g. a taller LinkedIn message box); applied on every load.
  try { const css = (GM_getValue('cbCss', {}) || {})[location.host]; if (css) GM_addStyle(css); } catch (e) { /* ignore */ }
  // Page scripts: the copy in GM storage (refreshed from the bridge by syncScripts). A script's static `css` (saved
  // next to its code) is injected here while the script is «авто» (or running), from that copy, so a page never shows
  // its default look before the script has restyled it. Removed when the script stops and is not «авто».
  const SCRIPTS_KEY = 'cbScripts';
  // A page script's `match` is a list of hosts; the special value 'file' means local files (file:// pages, empty hostname),
  // '*' means every site including local files.
  const IS_FILE = location.protocol === 'file:';
  const hostMatches = (p, h) => p === '*' || (p === 'file' ? IS_FILE : (!IS_FILE && (h === p || h.endsWith('.' + p))));
  // 3.37: the cache holds every script's code (about 2 MB) and Tampermonkey parses a stored value on every GM_getValue
  // (4–8 ms a call); it used to be read many times per page load and on every /ping and /next answer. The parsed copy
  // is kept here and dropped when the value changes (syncScripts in this tab, the value-change listener for another
  // tab's write). It also expires on its own (5 s without that listener, 60 s with it), so a missed change heals.
  let scriptMemo = null, scriptMemoAt = 0, scriptMemoTtl = 5000;
  const dropScriptMemo = () => { scriptMemo = null; };
  const scriptCache = () => {
    const now = Date.now();
    if (!scriptMemo || now - scriptMemoAt > scriptMemoTtl) { scriptMemo = GM_getValue(SCRIPTS_KEY, null) || { rev: '', scripts: [] }; scriptMemoAt = now; }
    return scriptMemo;
  };
  // BrowserUI Elitra = the page script elitra-console: on every site, always running, whatever its stored match / auto
  // say; it has no controls of its own on the badge (no выкл / вкл / авто) and nothing here stops it
  const ELITRA_ID = 'elitra-console';
  const myScripts = () => (scriptCache().scripts || []).map((s) => (s.id === ELITRA_ID ? Object.assign({}, s, { match: ['*'], auto: true }) : s))
    .filter((s) => (s.match || []).some((p) => hostMatches(p, location.hostname.toLowerCase())));
  const EARLY = new Map();  // script id -> its <style> element
  function syncEarlyCss(running) {  // running: (id) => bool
    const want = new Map();
    for (const s of myScripts()) if (s.css && (s.auto || (running && running(s.id)))) want.set(s.id, s.css);
    for (const [id, st] of EARLY) if (!want.has(id)) { try { st.remove(); } catch (e) { /* ignore */ } EARLY.delete(id); }
    for (const [id, css] of want) {
      const st = EARLY.get(id);
      if (st && st.isConnected) { if (st.textContent !== css) st.textContent = css; continue; }
      try { const e = GM_addStyle(css); if (e) EARLY.set(id, e); } catch (err) { /* ignore */ }
    }
  }
  try { syncEarlyCss(null); } catch (e) { /* the early part never stops the boot */ }
  const boot = () => {
  const IS_TOP = (() => { try { return window.top === window.self; } catch (e) { return false; } })();
  const MEDIA_KEY = IS_TOP ? Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2) : '';  // panel.frame
  const rand = () => Math.random().toString(36).slice(2, 8);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clip = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();

  const S = {
    tab: '', shared: false, gen: 0, req: null, leaving: false, busy: false,
    frame: IS_TOP ? 'top' : 'f' + rand(), page: rand(), done: [], lastOk: 0, wasDown: false,
    status: 'off', extra: '', compact: false, note: '', noteTimer: null,
    view: {},  // this tab's own console view (every console key but sharedKeys(): place, open, view), kept with the tab (t.view)
    bind: null,  // the Claude session this tab is bound to: {id, label} (id '' = the main one), null = none (see «binding» below)
  };

  // ------------------------------------------------------------------------------------------ transport
  // GM_xmlhttpRequest is not bound by the page's CORS / CSP. Every call carries X-Claude-Bridge, which the
  // bridge requires (a web page cannot send it to 127.0.0.1 without a CORS preflight, which the bridge refuses).
  // redirect: 'manual': without it Tampermonkey (Chrome MV3) runs GM_xhr one at a time until response headers
  // arrive (github.com/Tampermonkey/tampermonkey/issues/2215), so the held long poll would delay every event by up
  // to 10 s. The bridge never redirects, so nothing is lost.
  function api(method, path, data, timeout = 15000, responseType) {
    let ctl = null;
    const p = new Promise((resolve) => {
      try {
        ctl = GM_xmlhttpRequest({
          method, url: API + path, timeout, responseType, redirect: 'manual',
          headers: Object.assign({ 'X-Claude-Bridge': '1' }, data ? { 'Content-Type': 'application/json' } : {}),
          data: data ? JSON.stringify(data) : undefined,
          onload: resolve, onerror: () => resolve(null), ontimeout: () => resolve(null), onabort: () => resolve(null),
        });
      } catch (e) { resolve(null); }
    });
    p.abort = () => { try { if (ctl) ctl.abort(); } catch (e) { /* ignore */ } };
    return p;
  }
  const json = (r) => { try { return JSON.parse(r.responseText); } catch (e) { return null; } };

  // ------------------------------------------------------------------------------------------ events
  // at: where on the screen it happened (a point / rect, not sent): the agent cursor shows a forwarded event flying there
  let outbox = [], outAt = [], flushTimer = null, lastSig = '', lastSigAt = 0;
  function emit(ev, at) {
    if (!S.shared || !S.tab) return;
    const sig = JSON.stringify(ev);
    if (sig === lastSig && Date.now() - lastSigAt < 2000) return;  // dedupe repeats
    lastSig = sig; lastSigAt = Date.now();
    outbox.push(ev); outAt.push(at || null);
    if (outbox.length > 100) { outbox = outbox.slice(-100); outAt = outAt.slice(-100); }
    if (!flushTimer) flushTimer = setTimeout(flush, 300);
  }
  function flush() {
    clearTimeout(flushTimer); flushTimer = null;
    if (!outbox.length || !S.tab) return Promise.resolve();
    const batch = outbox, ats = outAt; outbox = []; outAt = [];
    const p = api('POST', '/event', { tab: S.tab, frame: S.frame, url: location.href, title: document.title, events: batch }, 10000);
    // the bridge answers which of them go to which sessions (fwd, to): those fly into the sessions' cursors
    p.then((r) => { if (IS_TOP && r && r.status === 200) acFed(ats, json(r)); }, () => {});
    return p;
  }

  function labelOf(el) {
    if (!el || el.nodeType !== 1) return '';
    const l = el.labels && el.labels[0] ? el.labels[0].innerText : '';
    const by = (el.getAttribute('aria-labelledby') || '').split(' ').map((id) => (id && document.getElementById(id)?.innerText) || '').join(' ');
    const near = el.closest('label')?.innerText || '';
    return clip(squash(l || el.getAttribute('aria-label') || by || el.placeholder || el.title || near || el.name || ''), 100);
  }
  function cssPath(el) {
    const parts = [];
    for (let e = el, i = 0; e && e.nodeType === 1 && i < 4; e = e.parentElement, i++) {
      let s = e.tagName.toLowerCase();
      if (e.id) { parts.unshift(s + '#' + CSS.escape(e.id)); break; }
      const cls = [...e.classList].filter((c) => !/\d{3,}|^ember|^_/.test(c)).slice(0, 2);
      if (cls.length) s += '.' + cls.map((c) => CSS.escape(c)).join('.');
      parts.unshift(s);
    }
    return parts.join('>');
  }
  function describe(el) {
    const d = { tag: el.tagName.toLowerCase() };
    const isBox = el.tagName === 'INPUT' && /^(checkbox|radio)$/i.test(el.type);
    const text = squash(isBox ? labelOf(el) : el.innerText || el.value || el.getAttribute('aria-label') || el.title || el.alt || '');
    if (text) d.text = clip(text, 80);
    if (el.name) d.name = el.name;
    if (el.type && el.tagName !== 'BUTTON') d.type = el.type;
    if (el.href) d.href = clip(el.href, 150);
    d.path = cssPath(el);
    return d;
  }
  const SECRET = /pass|pwd|card.?(num|no)|cc-|cvc|cvv|ccv|iban|\bpin\b|secret|otp|token|security.?code|ssn|pesel/i;
  function fieldOf(el) {
    return { label: labelOf(el), name: el.name || el.id || '', tag: el.tagName.toLowerCase(), path: cssPath(el) };
  }
  function valueOf(el) {
    const secret = el.type === 'password' || SECRET.test([el.name, el.id, el.autocomplete, el.placeholder, el.getAttribute('aria-label'), labelOf(el)].join(' '));
    if (secret) return '***';
    return clip(el.isContentEditable ? el.innerText.trim() : el.value, 4000);
  }
  const isText = (el) => el && (el.isContentEditable || el.tagName === 'TEXTAREA' ||
    (el.tagName === 'INPUT' && !/^(checkbox|radio|file|submit|button|image|reset|hidden|range|color)$/i.test(el.type)));
  const ours = (e) => { const p = e.composedPath(); return (host && p.includes(host)) || (sHost && p.includes(sHost)); };
  const origin = (e) => { const p = e.composedPath(); return p[0] && p[0].nodeType === 1 ? p[0] : e.target; };

  // typing: one event per field after a 1.5 s pause or on leaving the field, not per key
  const typing = new Map(), reported = new WeakMap();
  function reportInput(el) {
    clearTimeout(typing.get(el)); typing.delete(el);
    if (!el.isConnected) return;
    const v = valueOf(el);
    if (reported.get(el) === v) return;
    reported.set(el, v);
    emit({ type: 'input', field: fieldOf(el), value: v });
  }
  function flushTyping() { for (const el of [...typing.keys()]) reportInput(el); }

  document.addEventListener('input', (e) => {
    if (!S.shared || S.busy || !e.isTrusted || ours(e)) return;
    const el = origin(e).closest ? (origin(e).closest('[contenteditable=""],[contenteditable=true]') || origin(e)) : origin(e);
    if (!isText(el)) return;
    clearTimeout(typing.get(el));
    typing.set(el, setTimeout(() => reportInput(el), 1500));
  }, true);
  document.addEventListener('focusout', (e) => {
    if (S.shared && typing.has(origin(e))) reportInput(origin(e));
  }, true);
  document.addEventListener('change', (e) => {
    if (!S.shared || S.busy || !e.isTrusted || ours(e)) return;
    const el = origin(e);
    if (el.tagName === 'SELECT') emit({ type: 'change', field: fieldOf(el), value: [...el.selectedOptions].map((o) => o.text.trim()).join(', ') });
    else if (el.type === 'checkbox' || el.type === 'radio') emit({ type: 'change', field: fieldOf(el), checked: el.checked, value: clip(el.value, 100) });
    else if (el.type === 'file') emit({ type: 'file', field: fieldOf(el), files: [...(el.files || [])].map((f) => f.name) });
    else if (isText(el)) reportInput(el);
  }, true);
  document.addEventListener('click', (e) => {
    if (!S.shared || S.busy || !e.isTrusted || ours(e)) return;
    const t = origin(e);
    if (!t.closest) return;
    // a click on empty space (a plain div / body with no pointer cursor) is noise: report only clickable things
    const el = t.closest('a,button,select,label,summary,input,[role=button],[role=link],[role=tab],[role=menuitem],[role=option],[role=checkbox],[role=radio],[role=switch],[onclick]') ||
      (getComputedStyle(t).cursor === 'pointer' ? t : null);
    if (!el || isText(el)) return;  // clicking into a text field: its value comes with the "input" event
    emit({ type: 'click', el: describe(el) }, { x: e.clientX, y: e.clientY });
  }, true);
  document.addEventListener('submit', (e) => {
    if (!S.shared || !e.isTrusted) return;
    flushTyping();
    const f = e.target;
    const sb = (e.submitter || f).getBoundingClientRect();
    emit({ type: 'submit', form: { action: clip(f.action || '', 150), name: f.name || f.id || '', path: cssPath(f) }, button: e.submitter ? describe(e.submitter) : null },
      { x: sb.left + sb.width / 2, y: sb.top + Math.min(sb.height / 2, 40) });
  }, true);

  // selected text: one event once the selection has stopped changing for 700 ms (dragging changes it many times).
  // Inside an input / textarea the page's selection is empty, so the field's own selectionStart/End is read.
  // Password and other secret fields are never reported. The same text is not sent twice in a row.
  let selTimer = null, lastSel = '';
  function readSelection() {
    const a = document.activeElement;
    if (a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && isText(a))) && a.selectionStart !== a.selectionEnd) {
      if (valueOf(a) === '***') return null;
      return { text: String(a.value || '').slice(a.selectionStart, a.selectionEnd), field: fieldOf(a) };
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return { text: '' };
    const box = sel.getRangeAt(0).commonAncestorContainer;
    const el = box.nodeType === 1 ? box : box.parentElement;
    if (el && el.closest && el.closest('input,textarea,[contenteditable=""],[contenteditable=true]') && valueOf(el.closest('input,textarea,[contenteditable=""],[contenteditable=true]')) === '***') return null;
    const block = el && el.closest ? el.closest('p,li,td,th,pre,blockquote,h1,h2,h3,h4,h5,h6,article,section,div') : null;
    return { text: sel.toString(), path: el ? cssPath(el) : '', context: block ? clip(squash(block.innerText), 300) : '' };
  }
  function reportSelection() {
    selTimer = null;
    if (!S.shared || S.busy) return;
    const r = readSelection();
    if (!r) return;
    const text = r.text.trim();
    if (text.length < 2) { lastSel = ''; return; }  // cleared: the same text selected again is news again
    if (text === lastSel) return;
    lastSel = text;
    const ev = { type: 'selection', text: clip(text, 4000), url: location.href };
    if (r.field) ev.field = r.field;
    if (r.path) ev.path = r.path;
    if (r.context && r.context !== squash(text)) ev.context = r.context;
    let at = null;
    try {
      const a = document.activeElement, sel = window.getSelection();
      const b = r.field && a ? a.getBoundingClientRect() : sel && sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
      if (b && (b.width || b.height)) at = { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    } catch (e) { /* ignore */ }
    emit(ev, at);
  }
  document.addEventListener('selectionchange', () => {
    if (!S.shared || S.busy) return;
    clearTimeout(selTimer);
    selTimer = setTimeout(reportSelection, 700);
  });

  // tabs opened from a shared tab (target=_blank, middle / ctrl / shift click, "open in new tab", window.open from a
  // button) share themselves. Tampermonkey has no API for a tab's opener and rel=noopener hides window.opener, so a
  // click in a shared tab arms a short-lived token in GM storage (common to every site for this script); a brand-new
  // tab that loads within CHILD_TTL takes one (see start). `left`: how many new tabs may still take it.
  const CHILD_KEY = 'cbChildShare', CHILD_TTL = 20000;
  const newWindow = (t) => !!t && !/^_(self|top|parent)$/i.test(t);
  function armChild(sure) {  // sure: this click opens a tab; else it may (window.open in a click handler)
    const sharing = S.shared || frameWanted;
    if (!S.tab || !(sharing || IS_TOP)) return;
    const now = Date.now(), p = GM_getValue(CHILD_KEY, null);
    const left = p && now - p.at < CHILD_TTL ? p.left : 0;
    // the child inherits the binding to a session too, and the console view (only the top page knows them; as with
    // cbOpenShare, an empty session id = none). From an unshared tab the token carries only the view (share: false).
    GM_setValue(CHILD_KEY, Object.assign({ at: now, from: S.tab, left: sure ? Math.min(left + 1, 5) : Math.max(left, 1) },
      sharing ? {} : { share: false }, IS_TOP && S.bind && S.bind.id ? { bind: S.bind } : {},
      IS_TOP && Object.keys(S.view).length ? { view: S.view } : {}));
  }
  for (const type of ['click', 'auxclick']) {
    document.addEventListener(type, (e) => {
      if (!e.isTrusted || ours(e) || (type === 'auxclick' && e.button !== 1)) return;
      const a = origin(e).closest ? origin(e).closest('a[href]') : null;
      const target = a && (a.getAttribute('target') || document.querySelector('base[target]')?.getAttribute('target'));
      armChild(!!a && (e.button === 1 || e.ctrlKey || e.metaKey || e.shiftKey || newWindow(target)));
    }, true);
  }
  document.addEventListener('contextmenu', (e) => {  // "Open link in new tab" from the menu
    if (e.isTrusted && origin(e).closest && origin(e).closest('a[href]')) armChild(false);
  }, true);
  document.addEventListener('submit', (e) => {
    if (e.isTrusted && newWindow(e.submitter?.getAttribute('formtarget') || e.target.getAttribute('target'))) armChild(true);
  }, true);

  // page changes worth knowing: dialogs, alerts / errors / toasts, new messages; at most one batch per 3 s
  const NOTICE = '[role=dialog],[role=alertdialog],dialog[open],[aria-modal=true]';
  const ALERT = '[role=alert],[role=status],[aria-live=assertive],[aria-live=polite],[class*=toast],[class*=error],[class*=alert],[class*=snackbar],[class*=notification]';
  const MESSAGES = '[role=log],[class*=message],[class*=chat],[class*=conversation],[class*=thread]';
  let changed = new Map(), moTimer = null, lastMo = 0;
  const recent = new Map();
  // media players (video.js and the like) announce Play / Mute and keep a hidden caption-settings modal: noise
  const PLAYER = 'video-js,.video-js,[class*=vjs-],[class*=media-player],[class*=video-player]';
  // an alert is short: a class like "notification" on a page wrapper must not turn the whole page into an alert
  const ALERT_MAX = 500;
  function alertBox(el) {
    for (let b = el.closest(ALERT); b; b = b.parentElement && b.parentElement.closest(ALERT)) {
      if (b.querySelector('main,nav,header,[role=main],[role=navigation]')) return null;
      if (squash(b.innerText || b.textContent).length <= ALERT_MAX) return b;
    }
    return null;
  }
  function considerNode(n, textOnly) {
    const el = n.nodeType === 1 ? n : n.parentElement;
    if (!el || el === host || !el.closest || el.closest('script,style,noscript')) return;
    if (el.closest(PLAYER)) return;
    let kind = null, box = el;
    const dlg = el.closest(NOTICE);
    if (dlg) { kind = 'dialog'; box = dlg; } else if (el.closest(ALERT)) { kind = 'alert'; box = alertBox(el); if (!box) return; } else if (el.closest(MESSAGES)) kind = 'messages';
    if (!kind) return;
    // a new message is a new element; text-only changes there are mostly ticking timestamps
    if (kind === 'messages' && (textOnly || n.nodeType !== 1 || squash(n.textContent).length < 10)) return;
    if (!changed.has(box)) changed.set(box, kind);
    if (!moTimer) moTimer = setTimeout(flushChanges, Math.max(300, 3000 - (Date.now() - lastMo)));
  }
  function flushChanges() {
    moTimer = null; lastMo = Date.now();
    const items = [...changed.entries()].slice(0, 20); changed = new Map();
    const now = Date.now();
    for (const [k, t] of recent) if (now - t > 30000) recent.delete(k);
    const byKind = {};
    for (const [box, kind] of items) {
      if (!box.isConnected) continue;
      // a dialog nobody can see (display:none, visibility:hidden) is not shown to Yarik; screen-reader-only
      // alerts (1 px live regions) still are: they carry real notices like «Message saved»
      if (kind === 'dialog' && (!visible(box) || (box.checkVisibility && !box.checkVisibility({ visibilityProperty: true })))) continue;
      const text = clip(squash(box.innerText || box.textContent), kind === 'messages' ? 300 : 400);
      if (text.length < 3 || recent.has(text)) continue;
      recent.set(text, now);
      (byKind[kind] = byKind[kind] || []).push(text);
    }
    for (const kind of Object.keys(byKind)) {
      const text = clip(byKind[kind].join(' | '), 600);
      emit(kind === 'messages' ? { type: 'mutation', kind, text } : { type: 'dialog', kind, text });
    }
  }
  const observer = new MutationObserver((muts) => {
    if (!S.shared) return;
    for (const m of muts) {
      if (m.type === 'characterData') considerNode(m.target, true);
      else for (const n of m.addedNodes) considerNode(n);
      if (m.type === 'attributes') considerNode(m.target, true);
    }
  });

  // page summary: heading plus the start of the main content
  function summary() {
    const h1 = squash(document.querySelector('h1')?.innerText);
    const main = document.querySelector('main,[role=main],article') || document.body;
    const body = squash(main ? main.innerText : '');
    return clip((h1 ? h1 + ' — ' : '') + body.slice(0, 600), 500);
  }
  let lastUrl = location.href, urlTimer = null;
  function urlMaybeChanged(reason) {
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    flushTyping();
    clearTimeout(urlTimer);  // SPA pages update the title and content a moment after the URL
    urlTimer = setTimeout(() => emit({ type: 'page', reason, url: location.href, title: document.title, summary: summary() }), 900);
  }
  if (IS_TOP) {
    if (window.onurlchange === null) window.addEventListener('urlchange', () => urlMaybeChanged('spa'));  // Tampermonkey
    window.addEventListener('popstate', () => urlMaybeChanged('spa'));
    window.addEventListener('hashchange', () => urlMaybeChanged('spa'));
    setInterval(() => urlMaybeChanged('spa'), 1000);  // any other history change
    // «Yarik came back to this tab»: only after a real absence, not after every alt-tab
    let hiddenAt = 0;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
      if (hiddenAt && Date.now() - hiddenAt >= 60000) emit({ type: 'active', url: location.href, title: document.title, away_s: Math.round((Date.now() - hiddenAt) / 1000) });
      hiddenAt = 0;
    });
  }
  window.addEventListener('beforeunload', () => {  // navigation starts: take no more commands on this page
    S.leaving = true;
    if (S.req) S.req.abort();
    setTimeout(() => { S.leaving = false; }, 3000);  // runs only if the page stayed (navigation cancelled)
  });
  window.addEventListener('pagehide', () => {
    flushTyping(); flush();
    S.leaving = true;
    if (S.req) S.req.abort();
  });
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;  // back/forward cache: the page is alive again
    S.leaving = false; S.page = rand();
    if (S.shared && IS_TOP) emit({ type: 'page', reason: 'bfcache', url: location.href, title: document.title, summary: summary() });
  });

  // ------------------------------------------------------------------------------------------ commands
  let refCounter = 0;
  const refPrefix = IS_TOP ? 'r' : S.frame + 'r';
  const visible = (el) => !!(el && (el.offsetParent !== null || el.getClientRects().length));
  function ref(el) {
    if (!el.dataset.cbRef) el.dataset.cbRef = refPrefix + (++refCounter);
    return el.dataset.cbRef;
  }
  function find(selector) {
    const el = document.querySelector(selector);
    if (!el) throw new Error('not found: ' + selector);
    return el;
  }
  // React and similar frameworks track the value on the element: set it through the prototype's native setter,
  // then fire what a real keyboard would. Knockout (Oracle Recruiting) binds to keyup / textInput and reads the
  // value on change / focusout, so a bare input+change is not enough there. keepFocus: a combobox must stay open.
  function setValue(el, value, keepFocus) {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const key = (type) => el.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, key: 'Unidentified' }));
    el.focus();
    if (el.tagName !== 'SELECT') key('keydown');
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(el.tagName === 'SELECT' ? new Event('input', { bubbles: true })
      : new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: value }));
    if (el.tagName !== 'SELECT') key('keyup');
    if (keepFocus) return;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new FocusEvent('blur'));
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  }
  // Rich editors (LinkedIn, Draft.js, ProseMirror) listen for beforeinput/input: select the content and use
  // insertText; if the editor ignores it, offer the text as a paste; last resort: plain text.
  function setEditable(el, value) {
    el.focus();
    const sel = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(el);
    sel.removeAllRanges(); sel.addRange(range);
    const probe = squash(value).slice(0, 30);
    let ok = false;
    try { ok = document.execCommand('insertText', false, value); } catch (e) { ok = false; }
    if (!ok || !squash(el.innerText).includes(probe)) {
      const dt = new DataTransfer(); dt.setData('text/plain', value);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }
    if (!squash(el.innerText).includes(probe)) { el.textContent = value; el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value })); }
    return el.innerText;
  }
  // A combobox (react-select, Oracle picklist, MUI Autocomplete, any [role=combobox]): type the text, wait for the
  // list, click the matching option. free: no matching option → keep the typed text as the value (Escape + change,
  // the way Oracle commits free text).
  const as_bool = (v) => v === true || v === 1 || /^(1|true|yes)$/i.test(String(v ?? ''));
  const norm = (s) => squash(s).toLowerCase();
  function comboOptions(input) {
    const opts = [];
    const ids = [input.getAttribute('aria-controls'), input.getAttribute('aria-owns')].filter(Boolean).join(' ').split(/\s+/).filter(Boolean);
    for (const id of ids) { const box = document.getElementById(id); if (box) opts.push(...box.querySelectorAll('[role=option]')); }
    if (input.id) {
      opts.push(...document.querySelectorAll(`[id^="${CSS.escape(input.id)}-listitem"]`));  // Oracle cx-select
      if (/-input$/.test(input.id)) opts.push(...document.querySelectorAll(`[id^="${CSS.escape(input.id.slice(0, -6))}-option"]`));  // react-select
    }
    if (!opts.length) opts.push(...document.querySelectorAll('[role=listbox] [role=option],[role=option]'));
    return [...new Set(opts)].filter((o) => visible(o) && !(host && host.contains(o)));
  }
  // exact: only an option with exactly this text (free mode: «Python» must not become «Python in Azure»)
  function bestOption(opts, want, exact) {
    const w = norm(want);
    return opts.find((o) => norm(o.innerText) === w) ||
      (exact ? null : opts.find((o) => norm(o.innerText).startsWith(w)) || opts.find((o) => norm(o.innerText).includes(w)));
  }
  async function waitOptions(input, want, ms, exact) {
    let last = '', still = 0;
    for (let t = 0; t < ms; t += 200) {
      const opts = comboOptions(input);
      const o = want ? bestOption(opts, want, exact) : opts[0];
      if (o) return { opts, o };
      const sig = opts.map((x) => x.innerText).join('|');
      still = sig && sig === last ? still + 1 : 0; last = sig;
      if (still >= 5) break;  // the list is shown and stopped changing: the option is not coming
      await sleep(200);
    }
    return { opts: comboOptions(input), o: null };
  }
  function press(o) {
    o.scrollIntoView({ block: 'nearest' });
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) o.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window }));
    o.click();
  }
  async function pickCombo(el, want, free) {
    const input = el.matches('input,textarea') ? el : el.querySelector('input:not([type=hidden]),textarea');
    if (!input) {  // a button-like combobox: open it, then pick from the list
      press(el);
      const { opts, o } = await waitOptions(el, want, 4000);
      if (!o) throw new Error('option not found: ' + want + (opts.length ? '; options: ' + opts.slice(0, 10).map((x) => squash(x.innerText)).join(' | ') : ''));
      const text = squash(o.innerText); press(o); await sleep(300);
      return { selected: text };
    }
    input.scrollIntoView({ block: 'center' });
    press(input);
    setValue(input, want, true);
    let { opts, o } = await waitOptions(input, want, 4000, free);
    if (!o && !opts.length && input.id) {  // some pickers show nothing until their toggle opened the list
      const toggle = document.getElementById(input.id + '-toggle-button');
      if (toggle) { toggle.click(); ({ opts, o } = await waitOptions(input, want, 3000, free)); }
    }
    const key = (k) => input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: k, keyCode: k === 'Escape' ? 27 : 0 }));
    if (o) {
      const text = squash(o.innerText); press(o); await sleep(400);
      return { selected: text, value: clip(input.value, 80) };
    }
    if (!free) {
      key('Escape');
      throw new Error('option not found: ' + want + (opts.length ? '; options: ' + opts.slice(0, 10).map((x) => squash(x.innerText)).join(' | ') : '; no options shown') + ' (free=true keeps the typed text)');
    }
    key('Escape'); await sleep(200);
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new FocusEvent('blur'));
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await sleep(300);
    return { free: true, value: clip(input.value, 80) };
  }

  // Claude never sends or submits for Yarik.
  function looksLikeSend(el) {
    const t = squash(el.innerText || el.value || el.getAttribute('aria-label') || '').toLowerCase();
    if (/^(send|submit|wyślij|надіслати|відправити|отправить|відгукнутися|откликнуться|aplikuj|apply now|submit application|send application|send message)\b/.test(t)) return true;
    // «Add skill», «Add education», «+ Додати»: a submit button that adds an item to the form, the form stays unsent
    if (/^\+?\s*(add|додати|добавить|dodaj)\b/.test(t) && !/\b(application|cart|to basket|do koszyka)\b/.test(t)) return false;
    const submit = (el.tagName === 'BUTTON' && (el.getAttribute('type') || 'submit').toLowerCase() === 'submit' && el.form) ||
      (el.tagName === 'INPUT' && /^(submit|image)$/i.test(el.type));
    return !!submit && !/(next|continue|далі|далее|dalej|продовжити|продолжить|dalej)/.test(t);
  }

  // click / hover: a CSS selector (a snapshot ref [data-cb-ref=r12]) or the visible text of a button / link / tab
  function findTarget(selector, text) {
    let el = null;
    try { el = selector ? document.querySelector(selector) : null; } catch (e) { el = null; }  // text, not a selector
    if (!el && (text || selector)) {
      const t = String(text || selector).toLowerCase();
      const cands = [...document.querySelectorAll('button, a, [role=button], [role=tab], [role=option], label, input[type=submit], input[type=button], summary')].filter(visible);
      const txt = (e) => squash(e.innerText || e.value || e.getAttribute('aria-label')).toLowerCase();
      el = cands.find((e) => txt(e) === t) || cands.find((e) => txt(e).includes(t));
    }
    if (!el) throw new Error('not found: ' + (selector || text));
    return el;
  }

  function snapshot() {
    const items = [];
    for (const el of document.querySelectorAll('input, textarea, select, button, a[href], [contenteditable=""], [contenteditable=true], [role=textbox], [role=button], [role=checkbox], [role=combobox], [role=option], label[for]')) {
      if (!visible(el) && !(el.type === 'file' || el.type === 'checkbox' || el.type === 'radio')) continue;
      if (el.type === 'hidden') continue;
      const tag = el.tagName.toLowerCase();
      const it = { ref: ref(el), tag };
      if (el.type && tag !== 'button') it.type = el.type;
      if (el.name) it.name = el.name;
      if (el.id) it.id = el.id;
      if (el.required) it.required = true;
      const text = (tag === 'a' || tag === 'button' || tag === 'label' || el.getAttribute('role')) ? clip(squash(el.innerText), 100) : '';
      if (text) it.text = text;
      if (['input', 'textarea', 'select'].includes(tag) || el.isContentEditable) {
        it.label = labelOf(el);
        if (el.type === 'checkbox' || el.type === 'radio') it.checked = el.checked;
        else if (el.type === 'file') it.files = el.files ? el.files.length : 0;
        else it.value = clip(valueOf(el), 80);
        if (tag === 'select') it.options = [...el.options].slice(0, 40).map((o) => o.text.trim());
        if (el.isContentEditable) it.editable = true;
      }
      if (tag === 'a') it.href = clip(el.href, 160);
      items.push(it);
      if (items.length >= 250) break;
    }
    const dialogs = [...document.querySelectorAll(NOTICE)].filter(visible).map((d) => clip(squash(d.innerText), 300));
    const frames = [...document.querySelectorAll('iframe')].filter(visible).map((f) => clip(f.src, 150));
    return { url: location.href, title: document.title, dialogs, frames, elements: items, text: document.body.innerText.replace(/\n{2,}/g, '\n').slice(0, 3000) };
  }

  async function upload(selector, path) {
    if (!/^cv[\\/]/.test(path || '')) throw new Error('upload: path must be under cv/');
    let el;
    if (selector) el = find(selector);
    else {
      const all = [...document.querySelectorAll('input[type=file]')];
      el = all.find((e) => /cv|resume|résumé|резюме|curriculum/i.test([e.name, e.id, e.accept, labelOf(e)].join(' '))) || all[0];
      if (!el) throw new Error('not found: input[type=file]');
    }
    const r = await api('GET', '/file?path=' + encodeURIComponent(path), null, 30000, 'blob');
    if (!r || r.status !== 200) throw new Error('file not served: ' + path);
    const name = path.split(/[\\/]/).pop();
    const dt = new DataTransfer();
    dt.items.add(new File([r.response], name, { type: name.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream' }));
    el.files = dt.files;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return { files: el.files.length, name, field: labelOf(el) };
  }

  // The Chrome extension BrowserUI Elitra (D:\BrowserUI-Elitra\extension, 1.1.0+) takes screenshots of this tab (also
  // when it is in the background) and reloads itself. We post the bridge command id to its content script; the
  // extension checks that id with the bridge and uploads the PNG to the bridge itself (the pixels never come back
  // through the page). The content script acks at once, so a missing extension is told apart from a slow capture.
  const NO_EXT = 'нет расширения BrowserUI Elitra 1.1.0+ в этой вкладке: chrome://extensions → «Загрузить распакованное» → '
    + 'D:\\BrowserUI-Elitra\\extension (или кнопка ⟳ «Обновить» у карточки, если оно уже стоит), затем F5 в этой вкладке';
  function extAsk(msg, timeout) {
    return new Promise((resolve, reject) => {
      const id = 'cbx-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      let acked = false, t1 = 0, t2 = 0;
      const end = (fn, v) => { window.removeEventListener('message', on); clearTimeout(t1); clearTimeout(t2); fn(v); };
      // no e.source check: Tampermonkey's sandbox window is not the page's window; the random id is the filter, and a
      // forged answer gains nothing (the bridge takes the image only from the extension)
      const on = (e) => {
        const d = e.data;
        if (!d || d.id !== id) return;
        if (d.__elitra === 'ack') { acked = true; return; }
        if (d.__elitra === 'res') end(d.ok ? resolve : reject, d.ok ? d.data : new Error(d.error || 'ошибка расширения'));
      };
      window.addEventListener('message', on);
      t1 = setTimeout(() => { if (!acked) end(reject, new Error(NO_EXT)); }, 3000);
      t2 = setTimeout(() => end(reject, new Error('расширение не ответило за ' + Math.round(timeout / 1000) + ' с')), timeout);
      const origin = location.origin && location.origin !== 'null' ? location.origin : '*';
      window.postMessage(Object.assign({ __elitra: 'req', id, port: Number(new URL(API).port) }, msg), origin);
    });
  }

  // ------------------------------------------------------------------------------------------ agent cursor
  // Every Claude session working in this tab has its own living cursor, so Yarik sees what it does; the session does
  // nothing for it. The MCP server stamps each op with `agent: {id, name, hue?}` (session id, folder name, the colour
  // the Elitra server gave the session — the same as its console tab; see elitra_link.agent_info), execute() tells the
  // cursor whose op runs (acBegin / acEnd), run() calls actionGlow(target, label). States, all from the ops:
  //   frame    a rounded frame + caption («имя · клик #7»: the op and the session's step number) around the element
  //            acted on; it follows the element (scrolling, moving; clipped by scroll boxes: a marker at the box's
  //            edge when the element is scrolled out of its box);
  //   hover    op hover (pointing at an element without clicking): the frame with the op's note, a pointer arrow at
  //            the point the mouse events aim at and a soft pulse; it stays `hold` s (AC.HOLD) before the particle;
  //   slide    the next op is near (≤ AC.MORPH_PX, both on screen: a form's next field): the frame glides there;
  //   flight   the next op is farther: the frame collapses into a glowing dot that flies there along a short curve
  //            (350-600 ms, ease-in-out) leaving a fading comet trail, then opens into the new frame; a new op during
  //            a flight retargets it mid-air, keeping its speed (no stop-and-go when ops come fast);
  //   burst    ops of one session less than AC.BURST_MS apart (parallel tool calls): the earlier places stay as small
  //            numbered satellites tied to the session's frame by thin flowing threads of its colour; they merge back
  //            into it when the burst is over;
  //   typing   fill types the value letter by letter (acType: ~60 chars/s, ≤ AC.TYPE_MAX ms a field, long texts
  //            speed up); select / check / radio: the caption names the choice with a short pulse;
  //   dot      an op without an element (eval, script, upload, navigate): the dot with a ripple;
  //   scan     snapshot / text of the whole page: one soft sweep down the viewport, no giant frame;
  //   changes  after click / fill / select / check / radio / eval / script the page is watched ~1.8 s
  //            (MutationObserver on <body>, batched, tiny / invisible changes, our own hosts and the page's own
  //            «noise» — elements that keep changing by themselves: clocks, carousels, tickers — ignored): a region that
  //            changed elsewhere gets the cursor with «изменилось» (at most one flight per 400 ms);
  //   thinking ~1.5 s without an op: a breathing particle with a turning ring next to the last place and the tag
  //            «имя · думает 12 с ✎✎▾» (seconds since the last op, glyphs of the last ops). While the session's turn
  //            is still going (the bridge's /agents reads its transcript) it stays; when the turn is over: «готово ✓»
  //            for AC.DONE_MS, then gone. Without that signal (an old bridge): gone after ~75 s.
  // Each agent: its own colour (agent.hue, else a hash of the id → hue) and name tag; tags of several agents are
  // offset. One closed Shadow DOM host under <html> (never in <body>, so never in text / snapshot), in the top layer
  // (popover=manual, raised again above a modal <dialog> / popover / fullscreen element opened later),
  // pointer-events:none, no focusable parts; animations on transform / translate / opacity (Web Animations API), one
  // requestAnimationFrame loop for all cursors (all reads first, then the writes; styles written only when changed).
  // prefers-reduced-motion: no flight, slide, float, ripple, sweep or typing, only fades. Hidden during screenshots
  // (glowHide). A reload / navigation within the same origin keeps it as a particle (sessionStorage cbCursor). Off
  // switch: the badge's «подсветка» (GM value cbGlow): no cursor, fill inserts the value at once.
  // agent-cursor:pure:begin  (no DOM here: tests/test_agent_cursor.mjs runs the text between the two markers)
  const AC = {
    FLY_MIN: 350, FLY_MAX: 600, FLY_PX: 0.3,  // flight: 350 ms + 0.3 ms per px, at most 600 ms
    BEND: 0.22, BEND_MAX: 120,                // the curve bulges sideways by 22% of the distance, at most 120 px
    IDLE_MS: 400, FADE_MS: 75000,             // no op for 0.4 s: particle; for 75 s (no turn signal): gone
    BUSY_MAX: 15 * 60000, DONE_MS: 2600,      // the session's turn still going: kept up to 15 min; turn over: «готово» 2.6 s
    TURN_POLL: 1500,                          // ask the bridge for the sessions' turn state every 1.5 s (while a cursor is up)
    WATCH_MS: 1800, FLY_GAP: 400,             // page changes are watched 1.8 s after an op; one flight per 400 ms
    SCAN_MS: 950, TRAIL: 9, TRAIL_LEN: 0.32,  // the read sweep; the comet trail: points, length (share of the path)
    MIN_AREA: 64, NEAR: 24, BIG: 0.6,         // changes: smaller ignored, closer merged, bigger share of the screen = sweep
    NOISE_MS: 20000,                          // an element that changed by itself twice within 20 s is the page's noise
    HUE: 214,                                 // no agent id: the old blue
    HOLD: 4, HOLD_MAX: 30, HOVER_WAIT: 1000,  // hover: the frame stays `hold` s (default / max); changes watched 1 s
    MORPH_PX: 380, MORPH_MIN: 170, MORPH_MAX: 320,  // the frame slides to a place at most 380 px away, in 170-320 ms
    BURST_MS: 700, SAT_MAX: 4,                // ops of one session < 0.7 s apart: one burst; at most 4 satellites
    TYPE_CPS: 60, TYPE_MAX: 1500, TYPE_VISIBLE: 54, TYPE_TAIL: 10,  // typing: ~60 chars/s, ≤1.5 s a field; long texts:
    TYPE_TAIL_MS: 45,                         //   the first 54 chars one by one, the rest in 10 growing chunks 45 ms apart
    DOCK_MS: 400, FLOAT_MS: 900,              // 0.4 s after the op (was 5 s): the particle floats (0.9 s) to the top-right dock
    TIP_MS: 150,                              // the mouse rests on a particle / caption: its card after 150 ms
  };
  function acHue(id) {  // a stable hue per agent id (FNV-1a)
    if (!id) return AC.HUE;
    let h = 2166136261;
    for (const ch of String(id)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
    return h % 360;
  }
  function acPickHue(id, used) {  // the id's hue, turned by the golden angle while within 40° of a hue in use
    let h = acHue(id);
    const close = (u) => Math.min(Math.abs(u - h), 360 - Math.abs(u - h)) < 40;
    for (let i = 0; i < 8 && (used || []).some(close); i++) h = Math.round(h + 137.508) % 360;
    return h;
  }
  // the hue the Elitra server gave the session (agent.hue, also the colour of its console tab), else picked here
  function acAgentHue(agent, used) {
    const h = agent && agent.hue !== undefined && agent.hue !== null && agent.hue !== '' ? Number(agent.hue) : NaN;
    return Number.isInteger(h) && h >= 0 && h < 360 ? h : acPickHue(agent && agent.id, used);
  }
  function acEase(t) { t = Math.min(1, Math.max(0, t)); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function acEaseOut(t) { t = Math.min(1, Math.max(0, t)); return 1 - Math.pow(1 - t, 3); }
  function acDist(a, b) { return Math.hypot(b.x - a.x, b.y - a.y); }
  function acFlightMs(a, b) { return Math.round(Math.min(AC.FLY_MAX, AC.FLY_MIN + acDist(a, b) * AC.FLY_PX)); }
  function acControl(a, b) {  // the control point of the quadratic curve a → b: off its middle, bulging upwards
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
    const off = Math.min(AC.BEND_MAX, d * AC.BEND) * (dx >= 0 ? -1 : 1);
    return { x: (a.x + b.x) / 2 - (dy / d) * off, y: (a.y + b.y) / 2 + (dx / d) * off };
  }
  // a flight that starts with speed v (px/ms; a retarget mid-air): the control point keeps that speed at the start of
  // an ease-out flight of `ms` (the curve's start derivative 2(c - a)/ms × ease-out'(0) = 3 equals v), at most 0.8 × the
  // distance away (no loops); without speed: the usual upward bulge
  function acControlV(a, b, v, ms) {
    if (!v || !(Math.hypot(v.x, v.y) > 0.05)) return acControl(a, b);
    let x = v.x * ms / 6, y = v.y * ms / 6;
    const len = Math.hypot(x, y), max = 0.8 * acDist(a, b);
    if (len > max) { x *= max / len; y *= max / len; }
    return { x: a.x + x, y: a.y + y };
  }
  function acPoint(a, c, b, t) { const u = 1 - t; return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y }; }
  function acTrail(a, c, b, p) {  // the comet: AC.TRAIL points from the head (progress p) back along the path
    const out = [];
    for (let i = 0; i < AC.TRAIL; i++) out.push(acPoint(a, c, b, Math.max(0, p - AC.TRAIL_LEN * i / (AC.TRAIL - 1))));
    return out;
  }
  function acMorphMs(a, b) { return Math.round(Math.min(AC.MORPH_MAX, Math.max(AC.MORPH_MIN, 140 + acDist(a, b) * 0.45))); }
  function acLerpRect(a, b, p) {
    return { l: a.l + (b.l - a.l) * p, t: a.t + (b.t - a.t) * p, w: a.w + (b.w - a.w) * p, h: a.h + (b.h - a.h) * p, out: b.out };
  }
  // s: {busy, endAt, changeAt, holdUntil, turn: 'busy' | 'done' | '', doneAt} → 'active' | 'idle' (the thinking
  // particle) | 'done' («готово», then gone) | 'gone'. turn: what the bridge read from the session's transcript
  function acPhase(now, s) {
    if (s.busy || now < (s.holdUntil || 0)) return 'active';  // holdUntil: a hover keeps its frame that long
    const quiet = now - Math.max(s.endAt || 0, s.changeAt || 0);
    if (quiet < AC.IDLE_MS) return 'active';
    if (s.turn === 'done') return now - (s.doneAt || now) < AC.DONE_MS ? 'done' : 'gone';
    return quiet < (s.turn === 'busy' ? AC.BUSY_MAX : AC.FADE_MS) ? 'idle' : 'gone';
  }
  function acAgo(ms) {  // 12 с, 3 мин 05 с
    const s = Math.max(0, Math.floor(ms / 1000));
    return s < 60 ? s + ' с' : Math.floor(s / 60) + ' мин ' + String(s % 60).padStart(2, '0') + ' с';
  }
  const AC_GLYPH = { fill: '✎', type: '✎', click: '◉', select: '▾', check: '☑', radio: '◉', hover: '☞', snapshot: '◎', text: '◎',
    scroll: '↕', eval: '⚙', script: '⚙', upload: '⇪', navigate: '➜' };
  function acIdleTag(name, phase, quietMs, glyphs) {  // the particle's tag while the session thinks / when it is done
    const who = name ? name + ' · ' : '', g = (glyphs || []).slice(-5).join('');
    if (phase === 'done') return who + 'готово ✓';
    return who + 'думает ' + acAgo(quietMs) + (g ? ' · ' + g : '');
  }
  function acBurst(now, s) { return !!s.endAt && now - s.endAt < AC.BURST_MS; }  // the next op of a burst (parallel calls)
  // when to type the chars of a value of length n: [{k: chars typed after this step, d: ms to wait before it}];
  // ~AC.TYPE_CPS chars/s with jitter (rnd: () => 0..1), at most AC.TYPE_MAX ms in all; long texts: the first
  // TYPE_VISIBLE chars one by one, the rest in TYPE_TAIL growing chunks
  function acTypePlan(n, rnd) {
    const r = typeof rnd === 'function' ? rnd : Math.random, steps = [];
    if (!(n > 0)) return steps;
    const vis = n > AC.TYPE_VISIBLE + AC.TYPE_TAIL ? AC.TYPE_VISIBLE : n;
    for (let k = 1; k <= vis; k++) steps.push({ k, d: k === 1 ? 0 : (1000 / AC.TYPE_CPS) * (0.7 + 0.6 * r()) });
    for (let i = 1, rest = n - vis; rest > 0 && i <= AC.TYPE_TAIL; i++) steps.push({ k: vis + Math.round(rest * (i / AC.TYPE_TAIL) ** 1.6), d: AC.TYPE_TAIL_MS });
    const tot = steps.reduce((a, x) => a + x.d, 0);
    if (tot > AC.TYPE_MAX) for (const x of steps) x.d *= AC.TYPE_MAX / tot;
    return steps.filter((x, i) => i === 0 || x.k > steps[i - 1].k);
  }
  function acCanFly(now, last) { return now - (last || 0) >= AC.FLY_GAP; }
  function acCenter(r) { return { x: r.l + r.w / 2, y: r.t + r.h / 2 }; }
  function acArea(r) { return r ? Math.max(0, r.w) * Math.max(0, r.h) : 0; }
  function acClip(r, vw, vh) {
    const l = Math.max(0, r.l), t = Math.max(0, r.t), rr = Math.min(vw, r.l + r.w), b = Math.min(vh, r.t + r.h);
    return rr > l && b > t ? { l, t, w: rr - l, h: b - t } : null;
  }
  function acMeet(a, b) {  // the intersection of two rects, or null
    const l = Math.max(a.l, b.l), t = Math.max(a.t, b.t), r = Math.min(a.l + a.w, b.l + b.w), bo = Math.min(a.t + a.h, b.t + b.h);
    return r > l && bo > t ? { l, t, w: r - l, h: bo - t } : null;
  }
  function acUnion(a, b) {
    const l = Math.min(a.l, b.l), t = Math.min(a.t, b.t);
    return { l, t, w: Math.max(a.l + a.w, b.l + b.w) - l, h: Math.max(a.t + a.h, b.t + b.h) - t };
  }
  function acOverlap(a, b) {
    const w = Math.min(a.l + a.w, b.l + b.w) - Math.max(a.l, b.l), h = Math.min(a.t + a.h, b.t + b.h) - Math.max(a.t, b.t);
    return w > 0 && h > 0 ? w * h : 0;
  }
  function acNear(a, b, g) { return a.l - g < b.l + b.w && b.l - g < a.l + a.w && a.t - g < b.t + b.h && b.t - g < a.t + a.h; }
  // changed rects (viewport px) → {rect, idx} of the biggest group of rects close to each other, clipped to the
  // viewport (idx: which of `rects`); null when nothing visible is big enough to show
  function acCluster(rects, vw, vh) {
    const groups = [];
    rects.forEach((r0, i) => {
      const r = r0 && acClip(r0, vw, vh);
      if (!r || r.w < 4 || r.h < 4 || acArea(r) < AC.MIN_AREA) return;
      let g = { rect: r, idx: [i] }, k;
      while ((k = groups.findIndex((o) => acNear(o.rect, g.rect, AC.NEAR))) >= 0) {
        g = { rect: acUnion(groups[k].rect, g.rect), idx: groups[k].idx.concat(g.idx) };
        groups.splice(k, 1);
      }
      groups.push(g);
    });
    return groups.reduce((best, g) => (!best || acArea(g.rect) > acArea(best.rect) ? g : best), null);
  }
  // the change lies on / around a place just shown (the element acted on, the last change): its echo, no flight
  function acEcho(r, places) {
    const n = AC.NEAR;
    return (places || []).some((p) => p && acOverlap(r, { l: p.l - n, t: p.t - n, w: p.w + 2 * n, h: p.h + 2 * n }) >= 0.8 * acArea(r));
  }
  // noise memory: rec {n, at} of an element that changed outside any op's watch; one more change at `now`
  function acNoiseNext(rec, now) {
    if (!rec) return { n: 1, at: now };
    if (now - rec.at < 250) return rec;  // the same burst of mutations
    return { n: now - rec.at < AC.NOISE_MS ? rec.n + 1 : 1, at: now };
  }
  function acIsNoise(rec, now) { return !!rec && rec.n >= 2 && now - rec.at < AC.NOISE_MS; }
  // where a long-thinking particle parks: the top-right corner, one row per agent (slot), its tag to the left; moved
  // below / left of our own panels there (obs: rects of the badge, the scripts dock, the Elitra console)
  function acDockPos(vw, vh, slot, obs) {
    const k = slot || 0;
    let x = vw - 18, y = 20 + k * 26;
    for (let i = 0; i < 6; i++) {
      const box = { l: x - 230, t: y - 12, w: 244, h: 24 }, o = (obs || []).find((r) => r && acOverlap(box, r) > 0);
      if (!o) break;
      if (o.t + o.h < vh * 0.6) y = o.t + o.h + 16 + k * 26; else x = o.l - 16;
    }
    return { x: Math.min(vw - 12, Math.max(12, x)), y: Math.min(vh - 12, Math.max(12, y)) };
  }
  function acRest(r, vw, vh, slot) {  // where the particle rests: off the top-right corner of the last place, on screen
    return { x: Math.min(vw - 12, Math.max(12, r.l + r.w + 8 + (slot || 0) * 16)), y: Math.min(vh - 12, Math.max(12, r.t - 8)) };
  }
  // the rect as drawn: outside the box (the viewport, or `box`: the visible part of the element's scroll boxes) → a
  // 40×20 marker at the box's nearest edge (out: up / down / left / right), partly outside → its visible part, tiny
  // → at least 8 px
  function acShown(r, vw, vh, box) {
    const B = (box && acClip(box, vw, vh)) || { l: 0, t: 0, w: vw, h: vh }, bl = B.l, bt = B.t, br = B.l + B.w, bb = B.t + B.h;
    if (r.l + r.w < bl || r.t + r.h < bt || r.l > br || r.t > bb) {
      const out = r.t + r.h < bt ? 'up' : r.t > bb ? 'down' : r.l > br ? 'right' : 'left';
      return { l: Math.max(bl, Math.min(Math.max(r.l, bl + 6), br - 46)), t: Math.max(bt, Math.min(Math.max(r.t, bt + 6), bb - 26)), w: 40, h: 20, out };
    }
    if (r.w < 8 || r.h < 8) return { l: r.l - 2, t: r.t - 2, w: Math.max(r.w, 8) + 4, h: Math.max(r.h, 8) + 4, out: '' };
    const l = Math.max(r.l, bl + 3), t = Math.max(r.t, bt + 3);
    return { l, t, w: Math.max(8, Math.min(r.l + r.w, br - 3) - l), h: Math.max(8, Math.min(r.t + r.h, bb - 3) - t), out: '' };
  }
  function acHoldMs(hold) {  // hover's `hold` (seconds; missing / bad: AC.HOLD) → ms, 0..AC.HOLD_MAX s
    const s = hold === undefined || hold === null || hold === '' ? NaN : Number(hold);
    return Math.round(1000 * (Number.isFinite(s) ? Math.min(AC.HOLD_MAX, Math.max(0, s)) : AC.HOLD));
  }
  function acAim(r, vw, vh) {  // where the virtual mouse points: the centre of the element's visible part
    return acCenter(acClip(r, vw, vh) || r);
  }
  // the pointer moves from a to b; aPath / bPath: the element and its ancestors, the element first ([] = from / to
  // nothing). leave: the elements that get pointerleave / mouseleave (a's side, inner first); enter: those that get
  // pointerenter / mouseenter (b's side, outer first) — what a browser does when a real mouse moves
  function acHoverChains(aPath, bPath) {
    const a = aPath || [], b = bPath || [], inA = new Set(a), inB = new Set(b);
    return { leave: a.filter((e) => !inB.has(e)), enter: b.filter((e) => !inA.has(e)).reverse() };
  }
  // agent-cursor:pure:end
  const AC_FONT = 'system-ui,-apple-system,Segoe UI,sans-serif';
  const AC_CSS = [
    '.c{--h:214;--c:hsl(var(--h) 92% 58%);--g:hsl(var(--h) 92% 58% / .5);position:fixed;left:0;top:0;width:0;height:0;pointer-events:none}',
    '.fr,.sat{position:fixed;left:0;top:0;box-sizing:border-box;border:2px solid var(--c);border-radius:7px;opacity:0;',
    'box-shadow:0 0 0 3px hsl(var(--h) 92% 58% / .22),0 0 18px 3px var(--g);will-change:transform,translate,opacity}',
    '.sat{border-width:1.5px;border-style:dashed;box-shadow:0 0 0 2px hsl(var(--h) 92% 58% / .16),0 0 10px 1px var(--g);opacity:.85}',
    '.sat i{position:absolute;right:-7px;top:-7px;min-width:14px;height:14px;border-radius:7px;background:var(--c);color:#fff;',
    'font:700 9px/14px ' + AC_FONT + ';font-style:normal;text-align:center;box-shadow:0 0 0 1.5px #fff}',
    '.lb{position:absolute;left:-2px;bottom:100%;margin-bottom:4px;white-space:nowrap;font:600 11px/1.35 ' + AC_FONT + ';color:#fff;',
    'background:hsl(var(--h) 80% 34%);padding:1px 6px;border-radius:4px;box-shadow:0 0 0 1px rgba(255,255,255,.55),0 1px 4px rgba(0,0,0,.35)}',
    '.lb.u{bottom:auto;top:100%;margin:4px 0 0}',
    '.lb b{font-weight:500;opacity:.85;margin-right:5px}.lb i{font-style:normal;font-weight:500;opacity:.7;margin-left:5px}',
    '.pu{position:absolute;inset:-2px;border:2px solid var(--c);border-radius:8px;opacity:0}',
    '.hd{position:fixed;left:0;top:0;width:0;height:0;opacity:0;transition:opacity .25s ease;will-change:transform,opacity}',
    '.hd.fly,.hd.dot,.hd.done{opacity:1}.hd.idle{opacity:.9}',
    '.pt{position:absolute;left:-6px;top:-6px;width:12px;height:12px;border-radius:50%;',
    'background:radial-gradient(circle,#fff 0 22%,var(--c) 52%,hsl(var(--h) 92% 58% / 0) 74%);box-shadow:0 0 0 1px rgba(255,255,255,.35),0 0 14px 4px var(--g)}',
    '.hd.idle .pt{animation:acf 3.4s ease-in-out infinite}',
    '.ob{position:absolute;left:-11px;top:-11px;width:22px;height:22px;box-sizing:border-box;border-radius:50%;opacity:0;',
    'border:1.5px solid hsl(var(--h) 92% 62% / .9);border-right-color:transparent;border-bottom-color:transparent;transition:opacity .3s ease}',
    '.hd.idle .ob{opacity:1;animation:acr 1.4s linear infinite}',
    '.rp{position:absolute;left:-9px;top:-9px;width:18px;height:18px;box-sizing:border-box;border:2px solid var(--c);border-radius:50%;opacity:0}',
    '.nm{position:absolute;left:15px;top:-8px;white-space:nowrap;font:600 10px/1.3 ' + AC_FONT + ';color:#fff;',
    'background:hsl(var(--h) 70% 26%);padding:0 5px;border-radius:3px;opacity:0;transition:opacity .25s ease;box-shadow:0 0 0 1px rgba(255,255,255,.5)}',
    '.nm.l{left:auto;right:15px}.hd.dot .nm,.hd.idle .nm,.hd.done .nm{opacity:1}.nm:empty{display:none}',
    '.tr,.tt{position:fixed;left:0;top:0;width:100vw;height:100vh;overflow:visible;opacity:0}',
    '.tr line{stroke:var(--c);stroke-linecap:round}',
    '.tt{opacity:1}.tt path{fill:none;stroke:var(--c);stroke-width:1.5;stroke-opacity:.75;stroke-dasharray:5 5;stroke-linecap:round;animation:acd .6s linear infinite}',
    '.sc{position:fixed;left:0;top:0;width:100vw;height:84px;opacity:0;',
    'background:linear-gradient(hsl(var(--h) 92% 60% / 0),hsl(var(--h) 92% 60% / .16));',
    'border-bottom:2px solid hsl(var(--h) 92% 60% / .75);box-shadow:0 6px 16px -6px var(--g)}',
    '.sc.rm{left:3px;top:3px;width:calc(100vw - 6px);height:calc(100vh - 6px);box-sizing:border-box;background:none;',
    'border:2px solid hsl(var(--h) 92% 60% / .6);border-radius:8px;box-shadow:none}',
    '.fr.hv{border-radius:9px}',
    '.fr.hv::before{content:"";position:absolute;inset:-2px;border-radius:9px;animation:acpu 1.8s ease-out infinite}',
    '.ar{position:absolute;left:50%;top:50%;width:16px;height:22px;display:none;overflow:visible;filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))}',
    '.fr.hv .ar{display:block}.ar path{fill:var(--c);stroke:#fff;stroke-width:1.4;stroke-linejoin:round}',
    '@keyframes acpu{0%{box-shadow:0 0 0 0 hsl(var(--h) 92% 58% / .55)}100%{box-shadow:0 0 0 12px hsl(var(--h) 92% 58% / 0)}}',
    '@keyframes acf{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(0,-4px) scale(1.22)}}',
    '@keyframes acr{to{transform:rotate(360deg)}}@keyframes acd{to{stroke-dashoffset:-10}}',
    '.uf{position:fixed;left:-4px;top:-4px;width:8px;height:8px;border-radius:50%;background:#fff;opacity:0;will-change:transform,opacity;',
    'box-shadow:0 0 0 1.5px rgba(40,44,52,.45),0 0 8px 2px rgba(255,255,255,.85)}',
    '.gh{position:fixed;left:-8px;top:-8px;width:16px;height:16px;box-sizing:border-box;border-radius:50%;border:2px solid var(--c);opacity:0;',
    'box-shadow:0 0 10px 2px var(--g)}',
    '.tip{position:fixed;left:0;top:0;max-width:340px;padding:7px 10px 8px;border-radius:9px;background:rgba(22,24,30,.95);color:#eef1f6;',
    'font:12px/1.4 ' + AC_FONT + ';border:1px solid hsl(var(--h) 92% 58% / .85);box-shadow:0 8px 24px rgba(0,0,0,.35);opacity:0;',
    'transition:opacity .15s ease;white-space:normal;overflow-wrap:anywhere}',
    '.tip.on{opacity:1}.tip b{display:flex;align-items:center;gap:6px;font-weight:600;color:#fff}',
    '.tip b::before{content:"";flex:none;width:9px;height:9px;border-radius:50%;background:var(--c);box-shadow:0 0 6px var(--g)}',
    '.tip div{color:#c9d1dc;margin-top:3px}.tip .tk{color:#fff;margin-top:5px}',
    '@media (prefers-reduced-motion:reduce){.hd.idle .pt,.hd.idle .ob,.tt path{animation:none}.hd,.nm,.ob{transition:none}.fr.hv::before{animation:none}}',
  ].join('');
  const AC_KEY = 'cbCursor';                                    // sessionStorage: the particles across a reload
  const AC_SKIP = '[data-cb-glow],[data-cb-badge],[data-cb-scripts]';  // our own hosts: never «изменилось»
  const AC_TAGS = /^(SCRIPT|STYLE|LINK|META|NOSCRIPT|TEMPLATE|BR)$/;
  const AC_CHANGE_OPS = /^(click|fill|type|select|check|radio|eval|script)$/;
  const AC_ARROWS = { up: '↑ ', down: '↓ ', left: '← ', right: '→ ' };
  const SVGNS = 'http://www.w3.org/2000/svg';
  const acCursors = new Map();  // agent id ('' = an op without the agent field) → its cursor
  let acHost = null, acRoot = null, acCur = null, acRaf = 0, acTimer = 0, acDirty = false, glowHidden = false;
  let acObs = null, acObsOn = false, acW = null, acOp = null;  // one MutationObserver: an op's changes (acOp while it runs, then
  // the watch acW {c, els, flushT, stopT, dead}), between ops the page's own noise
  const acNoise = new WeakMap();  // element → {n, at}: it changed by itself (see acNoiseNext)
  let acTopSig = '', acTurnAt = 0, acTurnBusy = false, acTurnOff = false;
  const glowOn = () => { try { return GM_getValue('cbGlow', true) !== false; } catch (e) { return true; } };
  const acReduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
  const acVw = () => document.documentElement.clientWidth, acVh = () => document.documentElement.clientHeight;
  function acEnsureHost() {
    const de = document.documentElement;
    if (!de) return false;
    if (!acHost) {
      acHost = document.createElement('div');
      acHost.setAttribute('data-cb-glow', '');
      acHost.setAttribute('popover', 'manual');  // the top layer: above modal dialogs, popovers and max z-index overlays
      acHost.style.cssText = 'all:initial;position:fixed;left:0;top:0;width:0;height:0;margin:0;padding:0;border:0;overflow:visible;'
        + 'background:transparent;z-index:2147483646;pointer-events:none;will-change:transform;';  // own compositing layer: our moving parts never re-raster the page under them
      acRoot = acHost.attachShadow({ mode: 'closed' });
      let st = null;
      try { st = GM_addElement(acRoot, 'style', { textContent: AC_CSS }); } catch (e) { st = null; }  // not blocked by a page's CSP
      if (!st || st.parentNode !== acRoot) { st = document.createElement('style'); st.textContent = AC_CSS; acRoot.appendChild(st); }
      const moved = () => { acDirty = true; acLoop(); };
      window.addEventListener('scroll', moved, { capture: true, passive: true });  // capture: inner scrollers too
      window.addEventListener('resize', moved, { passive: true });
      document.addEventListener('toggle', () => acTop(), { capture: true, passive: true });  // a popover opened
      document.addEventListener('fullscreenchange', () => acTop(), { passive: true });
      document.addEventListener('pointermove', acOnPtr, { capture: true, passive: true });  // the card (acHit); never blocks
      document.addEventListener('pointerout', (e) => { if (!e.relatedTarget) { acPtr = null; acTipFor(null); } }, { capture: true, passive: true });
    }
    if (acHost.parentNode !== de) { de.appendChild(acHost); acTopSig = ''; }
    acHost.style.visibility = glowHidden ? 'hidden' : '';
    acTop();
    return true;
  }
  function acTop() {  // keep the host above a modal <dialog>, popover or fullscreen element opened after it
    if (!acHost || typeof acHost.showPopover !== 'function' || !acHost.isConnected) return;
    let sig = '';
    try {
      const o = [...document.querySelectorAll(':modal, :popover-open')].filter((e) => e !== acHost);
      sig = o.length + ':' + (o.length ? o[o.length - 1].tagName + (o[o.length - 1].id || '') : '') + (document.fullscreenElement ? ':f' : '');
      const open = acHost.matches(':popover-open');
      if (open && sig === acTopSig) return;
      acTopSig = sig;
      if (open && (o.length || document.fullscreenElement)) acHost.hidePopover();
      if (!acHost.matches(':popover-open')) acHost.showPopover();
    } catch (e) { /* no popover support: z-index only */ }
  }
  function acMake(id, name, hue) {
    const mk = (cls, parent, tag) => { const e = document.createElement(tag || 'div'); e.className = cls; parent.appendChild(e); return e; };
    const root = document.createElement('div');
    root.className = 'c';
    root.style.setProperty('--h', String(hue));
    const tr = document.createElementNS(SVGNS, 'svg'), tt = document.createElementNS(SVGNS, 'svg');
    tr.setAttribute('class', 'tr'); tt.setAttribute('class', 'tt');
    const lines = [];
    for (let i = 0; i < AC.TRAIL - 1; i++) {  // the comet: thick and bright at the head, thin and faint at the tail
      const l = document.createElementNS(SVGNS, 'line'), k = 1 - i / (AC.TRAIL - 1);
      l.setAttribute('stroke-width', String(1 + 4 * k));
      l.setAttribute('stroke-opacity', String(0.08 + 0.7 * k));
      tr.appendChild(l); lines.push(l);
    }
    root.appendChild(tt); root.appendChild(tr);
    const fr = mk('fr', root), lb = mk('lb', fr), pu = mk('pu', fr), hd = mk('hd', root), rp = mk('rp', hd), ob = mk('ob', hd), pt = mk('pt', hd), nm = mk('nm', hd);
    const ar = document.createElementNS(SVGNS, 'svg'), ap = document.createElementNS(SVGNS, 'path');  // hover: a mouse pointer
    ar.setAttribute('class', 'ar'); ar.setAttribute('viewBox', '0 0 16 22');
    ap.setAttribute('d', 'M1 1V17.5L5.2 13.6L8.1 20.4L11 19.2L8.2 12.6H14Z');  // its tip (1,1) is the aim point
    ar.style.margin = '-1px 0 0 -1px';
    ar.appendChild(ap); fr.appendChild(ar);
    acRoot.appendChild(root);
    return { id, name, hue, root, tr, tt, lines, fr, lb, pu, hd, rp, ob, pt, nm, state: 'off', target: null, rect: null, shown: null, acts: [],
      label: '', pos: null, vel: null, posAt: 0, busy: false, endAt: 0, changeAt: 0, holdUntil: 0, lastFlyAt: 0, fl: null, mv: null,
      slot: 0, lbKey: '', frKey: '', clips: null, sats: [], steps: 0, glyphs: [], turn: '', doneAt: 0, tagAt: -1, docked: false,
      task: '', title: '', tip: null };
  }
  function acSlots() {  // several agents: name tags and captions offset by the agent's slot
    let i = 0;
    for (const c of acCursors.values()) { c.slot = i++; c.nm.style.top = (c.docked ? -8 : c.slot * 15 - 8) + 'px'; c.lbKey = ''; }
  }
  function acFor(agent) {
    const id = String((agent && agent.id) || ''), name = String((agent && agent.name) || '').slice(0, 40);
    let c = acCursors.get(id);
    if (!c) { c = acMake(id, name, acAgentHue(agent, [...acCursors.values()].map((o) => o.hue))); acCursors.set(id, c); acSlots(); }
    else {
      if (name && name !== c.name) { c.name = name; c.lbKey = ''; }
      const h = agent && Number.isInteger(Number(agent.hue)) && agent.hue !== '' && agent.hue !== null ? Number(agent.hue) : null;
      if (h !== null && h >= 0 && h < 360 && h !== c.hue) { c.hue = h; c.root.style.setProperty('--h', String(h)); }
      if (!c.root.isConnected) acRoot.appendChild(c.root);
    }
    if (!acTimer) acTimer = setInterval(acTick, 250);
    acObserve();
    return c;
  }
  // the scroll boxes around an element (ancestors that clip it), found once per target
  function acClipsOf(el) {
    const out = [];
    if (!el || Array.isArray(el) || el.nodeType !== 1) return out;
    for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') out.push(p);
      if (cs.position === 'fixed') break;
      if (out.length >= 6) break;
    }
    return out;
  }
  function acBoxOf(clips) {  // the visible part of the scroll boxes, or null (no box: the viewport)
    let box = null;
    for (const p of clips || []) {
      if (!p.isConnected) continue;
      const b = p.getBoundingClientRect(), r = { l: b.left, t: b.top, w: b.width, h: b.height };
      box = box ? (acMeet(box, r) || { l: r.l, t: r.t, w: 0, h: 0 }) : r;
    }
    return box;
  }
  function acRectOf(t) {  // an element or a list of them → their box in the viewport now, or null
    if (!t) return null;
    let r = null;
    for (const e of Array.isArray(t) ? t : [t]) {
      if (!e || !e.isConnected) continue;
      const b = e.getBoundingClientRect();
      if (!b.width && !b.height) continue;
      const x = { l: b.left, t: b.top, w: b.width, h: b.height };
      r = r ? acUnion(r, x) : x;
    }
    return r;
  }
  const acSame = (a, b) => a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((e, i) => e === b[i]));
  function acLabel(c) {  // the frame's caption «name · action #step» (an arrow while the place is off screen), above or under
    const s = c.shown, arrow = (s && AC_ARROWS[s.out]) || '';
    const under = !s || s.t < 26 + c.slot * 18;
    const key = [arrow, c.name, c.label, under, c.slot, c.steps].join('|');
    if (key === c.lbKey) return;
    c.lbKey = key;
    c.lb.className = under ? 'lb u' : 'lb';
    c.lb.style.marginBottom = under ? '' : (4 + c.slot * 18) + 'px';
    c.lb.style.marginTop = under ? (4 + c.slot * 18) + 'px' : '';
    c.lb.replaceChildren();
    if (c.name) { const b = document.createElement('b'); b.textContent = c.name + ' ·'; c.lb.appendChild(b); }
    c.lb.append(arrow + c.label);
    if (c.steps > 1) { const i = document.createElement('i'); i.textContent = '#' + c.steps; c.lb.appendChild(i); }
  }
  function acDraw(el, s, key0) {  // put a frame / satellite on the shown rect s; returns the style key (written only when changed)
    const key = Math.round(s.l * 2) + ',' + Math.round(s.t * 2) + ',' + Math.round(s.w * 2) + ',' + Math.round(s.h * 2);
    if (key === key0) return key;
    const st = el.style;
    st.translate = (s.l - 3).toFixed(1) + 'px ' + (s.t - 3).toFixed(1) + 'px';
    st.width = (s.w + 6).toFixed(1) + 'px'; st.height = (s.h + 6).toFixed(1) + 'px';
    return key;
  }
  // measure (reads only): the target's rect and its shown rect now
  function acMeasure(c, vw, vh) {
    const r = acRectOf(c.target);
    if (r) c.rect = r;
    c.box = c.clips && c.clips.length ? acBoxOf(c.clips) : null;
    for (const s of c.sats) { const sr = acRectOf(s.el); if (sr) s.rect = sr; s.box = s.clips.length ? acBoxOf(s.clips) : null; }
    return !!c.rect;
  }
  function acPlace(c, now, vw, vh) {  // the frame on its target now (follows scrolling, resizing, moving); writes only
    if (!c.rect) return;
    let s = acShown(c.rect, vw, vh, c.box);
    if (c.mv) {  // sliding from the previous place
      const p = acEaseOut((now - c.mv.t0) / c.mv.ms);
      if (p >= 1) c.mv = null; else s = acLerpRect(c.mv.from, s, p);
    }
    c.shown = s;
    c.frKey = acDraw(c.fr, s, c.frKey);
    acLabel(c);
  }
  function acSatsPlace(c, vw, vh) {  // satellites on their elements, threads from the session's frame / dot to each
    if (!c.sats.length) return;
    const h = c.state === 'frame' && c.shown ? acCenter(c.shown) : c.pos;
    for (const s of c.sats) {
      if (!s.rect) continue;
      s.shown = acShown(s.rect, vw, vh, s.box);
      s.key = acDraw(s.fr, s.shown, s.key);
      if (!h) continue;
      const b = acCenter(s.shown), k = acControl(h, b);
      const d = `M${h.x.toFixed(1)} ${h.y.toFixed(1)}Q${k.x.toFixed(1)} ${k.y.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
      if (d !== s.d) { s.d = d; s.path.setAttribute('d', d); }
    }
  }
  function acHeadAt(c, p) {
    const now = performance.now();
    if (c.pos && now - c.posAt > 1 && now - c.posAt < 80) c.vel = { x: (p.x - c.pos.x) / (now - c.posAt), y: (p.y - c.pos.y) / (now - c.posAt) };
    else c.vel = null;
    c.pos = p; c.posAt = now;
    c.hd.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`;
  }
  function acHeadMode(c, mode, tag) {  // '' (hidden) | fly | dot | idle | done; tag: the text next to the dot
    const cls = 'hd' + (mode ? ' ' + mode : '');
    if (c.hd.className !== cls) c.hd.className = cls;
    const t = tag || '';
    if (c.nm.textContent !== t) c.nm.textContent = t;
    const nc = c.pos && c.pos.x > acVw() - 200 ? 'nm l' : 'nm';  // near the right edge: the tag on the left
    if (c.nm.className !== nc) c.nm.className = nc;
  }
  function acShrink(el, s, to, ms) {  // a frame / satellite (a copy, so the original is free at once) shrinks into `to`
    const g = el.cloneNode(true);
    g.style.opacity = '0';
    g.style.transformOrigin = to ? `${to.x - (s.l - 3)}px ${to.y - (s.t - 3)}px` : '50% 50%';
    el.parentNode.appendChild(g);
    const a = acReduced()
      ? g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 })
      : g.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.04)', opacity: 0 }], { duration: ms || 200, easing: 'cubic-bezier(.5,0,.75,0)' });
    const rm = () => g.remove();
    a.onfinish = rm; a.oncancel = rm;
  }
  function acCollapse(c, to) {  // the frame shrinks into the dot at `to`
    if (c.fr.style.opacity !== '1' || !c.shown) return;
    c.fr.style.opacity = '0';
    c.mv = null;
    acShrink(c.fr, c.shown, to);
  }
  function acOpen(c) {  // the frame opens out of the dot (a slight overshoot)
    c.fr.style.opacity = '1';
    c.fr.style.transformOrigin = '50% 50%';
    c.fr.getAnimations().forEach((a) => a.cancel());
    if (acReduced()) c.fr.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
    else c.fr.animate([{ transform: 'scale(.06)', opacity: 0.4 }, { transform: 'scale(1)', opacity: 1 }], { duration: 240, easing: 'cubic-bezier(.2,.9,.25,1.15)' });
  }
  function acPulse(c) {  // a short ring around the frame: the choice is made (select / check / radio)
    if (acReduced() || c.fr.style.opacity !== '1') return;
    c.pu.animate([{ transform: 'scale(1)', opacity: 0.9 }, { transform: 'scale(1.08, 1.25)', opacity: 0 }], { duration: 480, easing: 'ease-out' });
  }
  function acLand(c) { acHeadMode(c, ''); acMeasure(c); acPlace(c, performance.now(), acVw(), acVh()); acOpen(c); c.state = 'frame'; acLoop(); }
  function acTrailOff(c) {
    if (c.tr.style.opacity !== '1') return;
    c.tr.style.opacity = '0';
    c.tr.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280, easing: 'ease-out' });
  }
  // the dot flies from `from` to the centre of the target (homing: it follows a moving target); v: its speed when a
  // flight is retargeted mid-air (then an ease-out flight that starts with that speed)
  function acFly(c, from, v) {
    const ms = acFlightMs(from, acCenter(c.shown));
    c.fl = { a: from, t0: performance.now(), ms, v: v || null };
    acHeadAt(c, from);
    acHeadMode(c, 'fly', '');
    c.tr.getAnimations().forEach((a) => a.cancel());
    c.tr.style.opacity = '1';
    c.state = 'fly';
    acLoop();
  }
  function acFlyStep(c, now, vw, vh) {
    const f = c.fl;
    if (f.float) {  // the thinking particle floats to the dock (no trail, it stays a particle)
      const raw = (now - f.t0) / f.ms;
      acHeadAt(c, raw >= 1 ? f.to : acPoint(f.a, acControl(f.a, f.to), f.to, acEase(raw)));
      if (raw >= 1) c.fl = null;
      return;
    }
    const b = acCenter(acShown(c.rect, vw, vh, c.box)), raw = (now - f.t0) / f.ms;
    const ctl = f.v ? acControlV(f.a, b, f.v, f.ms) : acControl(f.a, b), p = f.v ? acEaseOut(raw) : acEase(raw);
    acHeadAt(c, acPoint(f.a, ctl, b, p));
    const pts = acTrail(f.a, ctl, b, p);
    c.lines.forEach((l, i) => {
      l.setAttribute('x1', pts[i].x.toFixed(1)); l.setAttribute('y1', pts[i].y.toFixed(1));
      l.setAttribute('x2', pts[i + 1].x.toFixed(1)); l.setAttribute('y2', pts[i + 1].y.toFixed(1));
    });
    if (raw >= 1) { c.fl = null; acTrailOff(c); acLand(c); }
  }
  function acSatellite(c) {  // a burst: the current frame stays on its element as a numbered satellite, tied by a thread
    if (c.state !== 'frame' || !c.target || !c.shown || c.shown.out || c.fr.style.opacity !== '1') return false;
    if (c.sats.length >= AC.SAT_MAX) acMerge(c, c.sats.shift());
    const fr = document.createElement('div'), n = document.createElement('i'), path = document.createElementNS(SVGNS, 'path');
    fr.className = 'sat';
    n.textContent = String(c.sats.length + 1);
    fr.appendChild(n);
    c.root.insertBefore(fr, c.fr);
    c.tt.appendChild(path);
    const s = { el: c.target, clips: c.clips || [], rect: c.rect, box: c.box, fr, path, key: '', d: '', shown: null };
    c.sats.push(s);
    acSatsPlace(c, acVw(), acVh());
    return true;
  }
  function acMerge(c, s) {  // a satellite flows back into the session's frame / dot
    if (!s) return;
    const to = c.state === 'frame' && c.shown ? acCenter(c.shown) : c.pos;
    if (s.shown) acShrink(s.fr, s.shown, to, 260);
    s.fr.remove(); s.path.remove();
  }
  function acMergeAll(c) { while (c.sats.length) acMerge(c, c.sats.shift()); }
  // show `target` (an element or a list): blink, slide, fly there, or just appear; mode 'hover': the pointing look
  // (.fr.hv); op: an op's own place (a burst keeps the previous place as a satellite), else a change
  function acUndock(c) {
    if (c.fl && c.fl.float) c.fl = null;
    if (c.docked) { c.docked = false; c.nm.style.top = (c.slot * 15 - 8) + 'px'; }
  }
  function acGo(c, target, label, mode, op) {
    const r = acRectOf(target);
    if (!r) return acPing(c, label);
    acUndock(c);
    const now = Date.now(), prev = c.state, same = prev === 'frame' && acSame(c.target, target);
    const burst = op && !same && acBurst(now, c) && acSatellite(c);
    if (op && !burst && !same) acMergeAll(c);
    const from = prev === 'frame' && c.shown ? acCenter(c.shown) : prev !== 'off' ? c.pos : null;
    const old = prev === 'frame' && c.shown && !c.shown.out && !burst ? Object.assign({}, c.shown) : null;
    c.target = target; c.rect = r; c.label = String(label || ''); c.lastFlyAt = now; c.lbKey = '';
    c.clips = acClipsOf(target); c.box = acBoxOf(c.clips);
    if (same) {  // the same place again
      c.fr.classList.toggle('hv', mode === 'hover');
      acPlace(c, performance.now(), acVw(), acVh()); c.fr.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 220 });
      return;
    }
    const vw = acVw(), vh = acVh(), to = acShown(r, vw, vh, c.box);
    if (old && !to.out && !acReduced() && acDist(acCenter(old), acCenter(to)) <= AC.MORPH_PX) {  // near: the frame slides
      c.fr.classList.toggle('hv', mode === 'hover');
      c.mv = { from: old, t0: performance.now(), ms: acMorphMs(acCenter(old), acCenter(to)) };
      c.fl = null; acTrailOff(c);
      acLoop();
      return;
    }
    if (prev === 'frame' && !burst) acCollapse(c, from);  // the old frame (its own look) collapses as a copy
    else if (burst) c.fr.style.opacity = '0';
    c.fr.classList.toggle('hv', mode === 'hover');
    c.mv = null;
    const v = prev === 'fly' && c.fl ? c.vel : null;  // a flight in progress: the new one starts where the dot is, at its speed
    c.fl = null;
    c.shown = to;
    if (!from || acReduced() || acDist(from, acCenter(c.shown)) < 6) { acTrailOff(c); acLand(c); return; }
    acFly(c, from, v);
  }
  function acPing(c, label) {  // an op without an element: the dot shows it where it is (or top right) with a ripple
    const vw = acVw(), vh = acVh();
    acUndock(c);
    let p = c.state === 'frame' && c.shown ? acRest(c.shown, vw, vh, c.slot) : c.pos;
    if (c.state === 'frame') acCollapse(c, p);
    if (!p) p = { x: vw - 40 - c.slot * 16, y: 40 };
    c.fl = null; acTrailOff(c);
    c.label = String(label || ''); c.state = 'dot';
    acHeadAt(c, { x: Math.min(vw - 12, Math.max(12, p.x)), y: Math.min(vh - 12, Math.max(12, p.y)) });
    acHeadMode(c, 'dot', (c.name ? c.name + ' · ' : '') + c.label);
    if (!acReduced()) c.rp.animate([{ transform: 'scale(.5)', opacity: 0.9 }, { transform: 'scale(2.6)', opacity: 0 }], { duration: 700, easing: 'ease-out' });
    acLoop();
  }
  function acScan(c, label) {  // reading the whole page: one soft sweep down the viewport (reduced motion: an outline fades)
    acPing(c, label);
    for (const old of c.root.querySelectorAll('.sc')) old.remove();
    const sc = document.createElement('div'), still = acReduced();
    sc.className = still ? 'sc rm' : 'sc';
    c.root.appendChild(sc);
    const a = still
      ? sc.animate([{ opacity: 0 }, { opacity: 1 }, { opacity: 0 }], { duration: 700 })
      : sc.animate([{ transform: 'translateY(-84px)', opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.8 },
        { transform: `translateY(${acVh()}px)`, opacity: 0 }], { duration: AC.SCAN_MS, easing: 'cubic-bezier(.45,0,.55,1)' });
    const rm = () => sc.remove();
    a.onfinish = rm; a.oncancel = rm;
  }
  function acIdlePos(c) {
    const vw = acVw(), vh = acVh(), r = acRectOf(c.target) || (c.state === 'frame' ? c.rect : null);
    return r ? acRest(acShown(r, vw, vh, c.box), vw, vh, c.slot) : (c.pos || { x: vw - 40 - c.slot * 16, y: 40 });
  }
  function acIdle(c) {  // thinking: a small breathing particle with a turning ring next to the last place
    const p = acIdlePos(c);
    acUndock(c);
    acMergeAll(c);
    if (c.state === 'frame') acCollapse(c, p);
    c.fl = null; c.mv = null; acTrailOff(c);
    c.state = 'idle';
    acHeadAt(c, p);
    c.tagAt = -1;
    acIdleTagNow(c, Date.now(), 'idle');
  }
  function acIdleTagNow(c, now, phase) {  // the live tag: «имя · думает 12 с · ✎✎▾» (once a second) / «готово ✓»
    const q = now - Math.max(c.endAt || 0, c.changeAt || 0), sec = phase === 'done' ? -2 : Math.floor(q / 1000);
    if (sec === c.tagAt) return;
    c.tagAt = sec;
    acHeadMode(c, phase === 'done' ? 'done' : 'idle', acIdleTag(c.name, phase, q, c.glyphs));
  }
  function acDone(c) {  // the session's turn is over: «готово ✓» with a last ripple, then gone (acTick)
    if (c.state === 'frame') acCollapse(c, acIdlePos(c));
    acMergeAll(c);
    c.fl = null; c.mv = null; acTrailOff(c);
    if (c.state !== 'idle') acHeadAt(c, acIdlePos(c));
    c.state = 'done';
    acIdleTagNow(c, Date.now(), 'done');
    if (!acReduced()) c.rp.animate([{ transform: 'scale(.6)', opacity: 0.9 }, { transform: 'scale(2.2)', opacity: 0 }], { duration: 650, easing: 'ease-out' });
  }
  // the docks' obstacles: our own panels in the top-right area
  const AC_OBST = '[data-cb-badge],[data-cb-scripts],#elitra-root,#elitra-console';
  function acObstacles() {
    const out = [];
    try {
      for (const e of document.querySelectorAll(AC_OBST)) {
        const b = e.getBoundingClientRect();
        if (b.width > 0 && b.height > 0) out.push({ l: b.left, t: b.top, w: b.width, h: b.height });
      }
    } catch (e) { /* ignore */ }
    return out;
  }
  function acDock(c) {  // a long think: the particle floats to the top-right dock, out of the page's way
    const to = acDockPos(acVw(), acVh(), c.slot, acObstacles());
    c.docked = true;
    c.nm.style.top = '-8px';
    if (!c.pos || acReduced()) { acHeadAt(c, to); c.hd.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 }); return; }
    c.fl = { a: c.pos, to, t0: performance.now(), ms: AC.FLOAT_MS, float: true };
    acLoop();
  }
  function acPlaceIdle(c) {
    if (c.fl) return;
    const vw = acVw(), vh = acVh();
    if (c.docked) {
      const to = acDockPos(vw, vh, c.slot, acObstacles());
      if (!c.pos || acDist(c.pos, to) > 1) acHeadAt(c, to);
      return;
    }
    const r = acRectOf(c.target);
    if (!r) return;
    acHeadAt(c, acRest(acShown(r, vw, vh, c.clips && c.clips.length ? acBoxOf(c.clips) : null), vw, vh, c.slot));
  }
  function acGone(c) {
    if (acTipC === c) acTipFor(null);
    c.state = 'off';
    acMergeAll(c);
    acHeadMode(c, '');
    c.fr.style.opacity = '0';
    acCursors.delete(c.id);
    acSlots();
    setTimeout(() => c.root.remove(), 400);
  }
  function acFrame(now) {  // one rAF loop for all cursors: flights, slides, frames following their element, satellites
    acRaf = 0;
    if (glowHidden) return;
    let more = false;
    const vw = acVw(), vh = acVh(), list = [...acCursors.values()];
    for (const c of list) {  // reads first …
      c.live = (c.state === 'fly' && c.fl) || c.state === 'frame' || c.sats.length > 0;
      if (c.live) acMeasure(c, vw, vh);
    }
    for (const c of list) {  // … then the writes
      if (c.fl && c.fl.float) { acFlyStep(c, now, vw, vh); more = true; }
      else if (c.state === 'fly' && c.fl) { if (c.rect) acFlyStep(c, now, vw, vh); more = true; }
      else if (c.state === 'frame') { acPlace(c, now, vw, vh); more = true; }
      else if ((c.state === 'idle' || c.state === 'done') && acDirty) acPlaceIdle(c);
      if (c.sats.length) { acSatsPlace(c, vw, vh); more = true; }
    }
    acDirty = false;
    if (more) acRaf = requestAnimationFrame(acFrame);
  }
  function acLoop() { if (!acRaf && acCursors.size && !glowHidden) acRaf = requestAnimationFrame(acFrame); }
  function acTick() {  // every 250 ms while a cursor exists: frame → particle → «готово» → gone; the live tag; the top layer
    if (!glowOn()) { acClear(); return; }
    const now = Date.now();
    for (const c of [...acCursors.values()]) {
      const ph = acPhase(now, c);
      if (ph === 'gone') acGone(c);
      else if (ph === 'done' && c.state !== 'done') acDone(c);
      else if (ph === 'idle' && (c.state === 'frame' || c.state === 'dot' || c.state === 'done')) acIdle(c);
      else if (c.state === 'idle') {
        if (!c.docked && !c.fl && now - Math.max(c.endAt || 0, c.changeAt || 0) >= AC.DOCK_MS) acDock(c);
        else acPlaceIdle(c);
        acIdleTagNow(c, now, 'idle');
      }
      if (c === acTipC && c.tip) acTipFill(c);
    }
    if (acCursors.size) { acTop(); acTurnPoll(now); }
    else { clearInterval(acTimer); acTimer = 0; acObsOff(); }
  }
  // the sessions' turn state (the bridge reads their transcripts): still working → the particle stays; over → «готово»
  function acTurnPoll(now) {
    if (acTurnOff || acTurnBusy || now - acTurnAt < AC.TURN_POLL || typeof api !== 'function') return;
    const list = [...acCursors.values()].filter((c) => c.id && c.state !== 'off');
    if (!list.length) return;
    acTurnAt = now; acTurnBusy = true;
    api('GET', '/agents?ids=' + encodeURIComponent(list.map((c) => c.id).join(',')), null, 5000).then((r) => {
      acTurnBusy = false;
      if (r && r.status === 404) { acTurnOff = true; return; }  // an older bridge: time-based fading
      let d = null;
      try { d = r && r.status === 200 ? JSON.parse(r.responseText) : null; } catch (e) { d = null; }
      const all = (d && d.agents) || {};
      for (const c of list) {
        const t = all[c.id];
        if (!t || acCursors.get(c.id) !== c) continue;
        if (typeof t.task === 'string') c.task = t.task.slice(0, 300);
        if (typeof t.label === 'string') c.title = t.label.slice(0, 60);
        if (t.turn === 'done' && Number(t.at) * 1000 >= Math.max(c.endAt, c.changeAt) - 2000) {
          if (c.turn !== 'done' && !c.busy) { c.turn = 'done'; c.doneAt = Date.now(); }
        } else c.turn = t.turn === 'busy' ? 'busy' : '';
      }
    }, () => { acTurnBusy = false; });
  }
  function acClear() {
    acUnwatch(false);
    for (const c of acCursors.values()) c.root.remove();
    acCursors.clear();
    clearInterval(acTimer); acTimer = 0;
    if (acRaf) cancelAnimationFrame(acRaf);
    acRaf = 0;
    acObsOff();
  }
  // ---- page changes after an op; between ops the same observer learns the page's own noise
  const AC_MUT = { subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ['class', 'style', 'hidden', 'open', 'aria-expanded', 'aria-hidden', 'aria-selected', 'aria-busy', 'disabled'] };
  function acObserve() {
    if (acObsOn || !document.body || typeof MutationObserver !== 'function') return;
    acObs = acObs || new MutationObserver(acOnMut);
    acObs.observe(document.body, AC_MUT);
    acObsOn = true;
  }
  function acObsOff() { if (acObs && acObsOn) { acObs.disconnect(); acObsOn = false; } }
  function acWatch(c, pre) {  // pre: the elements the op itself changed while it ran (acOp)
    if (!document.body || typeof MutationObserver !== 'function') return;
    acUnwatch(false);
    const w = acW = { c, els: (pre && pre.els) || new Set(), flushT: 0, stopT: 0, dead: false };
    w.stopT = setTimeout(() => acUnwatch(true), AC.WATCH_MS);
    acObserve();
    if (w.els.size) w.flushT = setTimeout(() => { w.flushT = 0; acFlush(w); }, 250);
  }
  function acUnwatch(flush) {  // flush: the watch time is up (show what is left); else a new op starts (drop it)
    const w = acW;
    if (!w) return;
    if (acObs && acObsOn && flush) acOnMut(acObs.takeRecords());
    acW = null;
    clearTimeout(w.stopT);
    if (!flush) { w.dead = true; clearTimeout(w.flushT); }
    else if (w.els.size && !w.flushT) acFlush(w);
  }
  function acKeep(w, el) {
    if (el && el.nodeType === 1 && el !== document.body && el !== document.documentElement && !AC_TAGS.test(el.tagName) && !el.closest(AC_SKIP)) w.els.add(el);
  }
  function acCollect(w, recs) {  // mutation records → the changed elements in w.els (also used by the hover op)
    for (const m of recs) {
      if (w.els.size > 400) break;
      if (m.type === 'childList') {
        for (const n of m.addedNodes) acKeep(w, n.nodeType === 1 ? n : n.parentElement);
        if (m.removedNodes.length) acKeep(w, m.target);
      } else acKeep(w, m.type === 'characterData' ? m.target.parentElement : m.target);
    }
  }
  function acOnMut(recs) {
    if (recs.some((r) => r.attributeName === 'open')) acTop();  // a <dialog> opened: back on top before it paints
    const w = acW;
    if (w) {
      acCollect(w, recs);
      if (w.els.size && !w.flushT) w.flushT = setTimeout(() => { w.flushT = 0; acFlush(w); }, 250);  // a burst = one look
    } else if (acOp) acCollect(acOp, recs);  // an op is running: its own effects
    else {  // no op: these elements change by themselves
      const n = { els: new Set() }, now = Date.now();
      acCollect(n, recs);
      for (const e of n.els) acNoise.set(e, acNoiseNext(acNoise.get(e), now));
    }
  }
  function acNoisy(el, now) {  // the element or one of its near ancestors keeps changing by itself
    for (let e = el, i = 0; e && i < 6 && e !== document.body; e = e.parentElement, i++) if (acIsNoise(acNoise.get(e), now)) return true;
    return false;
  }
  function acFlush(w) {
    const c = w.c;
    if (w.dead || acCursors.get(c.id) !== c || !glowOn() || document.visibilityState === 'hidden') return;
    const now = Date.now();
    if (!acCanFly(now, c.lastFlyAt)) {
      w.flushT = setTimeout(() => { w.flushT = 0; acFlush(w); }, AC.FLY_GAP - (now - c.lastFlyAt) + 10);
      return;
    }
    const els = [...w.els].filter((e) => e.isConnected && !acNoisy(e, now));
    w.els.clear();
    const vw = acVw(), vh = acVh();
    const g = acCluster(els.map((e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, w: b.width, h: b.height }; }), vw, vh);
    if (!g || acEcho(g.rect, c.acts)) return;
    c.changeAt = now;
    c.acts.push(g.rect);  // later changes in the same region do not fly again
    if (acArea(g.rect) > AC.BIG * vw * vh) { c.lastFlyAt = now; acScan(c, 'изменилось'); return; }
    const tgt = g.idx.map((i) => els[i]).slice(0, 40);
    acGo(c, tgt.length === 1 ? tgt[0] : tgt, 'изменилось');
  }
  // ---- typing (op fill): the value appears letter by letter, the way a person types it
  function acTypeable(el) {
    return !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && /^(text|search|email|url|tel|password)$/.test(el.type)));
  }
  // type visibly? Not with instant: true, «подсветка» off, reduced motion, a hidden tab or an empty value
  function acTypes(cmd, el) {
    const v = cmd.instant;
    const instant = v === true || v === 1 || /^(1|true|yes)$/i.test(String(v ?? ''));
    return acTypeable(el) && !instant && glowOn() && !glowHidden && !acReduced() && document.visibilityState !== 'hidden' && String(cmd.value ?? '').length > 0;
  }
  async function acIntoView(el, block) {  // a field / button not fully visible: scroll it into view smoothly and wait
    const b = el.getBoundingClientRect(), box = acBoxOf(acClipsOf(el)), vw = acVw(), vh = acVh();
    const vis = acMeet({ l: b.left, t: b.top, w: b.width, h: b.height }, box ? (acMeet(box, { l: 0, t: 0, w: vw, h: vh }) || { l: 0, t: 0, w: 0, h: 0 }) : { l: 0, t: 0, w: vw, h: vh });
    if (vis && vis.w >= b.width - 1 && vis.h >= Math.min(b.height, vh) - 1) return false;
    el.scrollIntoView({ behavior: acReduced() ? 'auto' : 'smooth', block: block || 'center', inline: 'nearest' });
    let last = '', still = 0;
    for (let i = 0; i < 24 && still < 2; i++) {
      await sleep(50);
      const r = el.getBoundingClientRect(), k = Math.round(r.left) + ',' + Math.round(r.top);
      still = k === last ? still + 1 : 0; last = k;
    }
    return true;
  }
  // types `value` into an input / textarea (the native value setter + keydown / input(insertText) / keyup per step,
  // what setValue does for the whole value) or a contenteditable (execCommand insertText per step). The caller then
  // sets the final value the usual way (setValue / setEditable), so the result is exactly what an instant fill gives.
  async function acType(el, value) {
    const steps = acTypePlan(value.length);
    if (!steps.length) return;
    const c = acCursors.get(String((acCur && acCur.id) || ''));
    const label = (t) => { if (c) { c.label = t; c.lbKey = ''; } };
    label('ввод…');
    let at = 0;
    if (el.isContentEditable) {
      el.focus();
      const sel = window.getSelection(), range = document.createRange();
      range.selectNodeContents(el); sel.removeAllRanges(); sel.addRange(range);
      for (const s of steps) {
        if (s.d) await sleep(s.d);
        if (document.visibilityState === 'hidden' || !el.isConnected) break;
        let ok = false;
        try { ok = document.execCommand('insertText', false, value.slice(at, s.k)); } catch (e) { ok = false; }
        if (!ok) break;
        at = s.k;
      }
    } else {
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const set = Object.getOwnPropertyDescriptor(proto, 'value').set;
      const key = (type) => el.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, key: 'Unidentified' }));
      el.focus();
      for (const s of steps) {
        if (s.d) await sleep(s.d);
        if (document.visibilityState === 'hidden' || !el.isConnected) break;
        key('keydown');
        set.call(el, value.slice(0, s.k));
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value.slice(at, s.k) }));
        key('keyup');
        at = s.k;
      }
    }
    label('ввод');
  }
  function acNote(text) {  // the op's caption names what it did (select / check / radio), with a short pulse
    try {
      const c = acCursors.get(String((acCur && acCur.id) || ''));
      if (!c || c.state === 'off') return;
      c.label = clip(String(text || ''), 60); c.lbKey = '';
      acPulse(c);
    } catch (e) { /* never breaks the op */ }
  }
  // ---- the card: the mouse resting on a session's particle, dot or frame caption shows who it is, what it does now and
  // its task (the session's latest request, from the bridge's /agents). The overlay stays pointer-events:none: a passive
  // pointermove listener hit-tests the particles (rAF-throttled), so no click on the page is ever taken
  let acPtr = null, acPtrRaf = 0, acTipC = null, acTipT = 0;
  function acOnPtr(e) {
    acPtr = { x: e.clientX, y: e.clientY };
    if (!acPtrRaf && acCursors.size && !glowHidden) acPtrRaf = requestAnimationFrame(acHit);
  }
  const acIn = (p, b, m) => p.x >= b.left - m && p.x <= b.right + m && p.y >= b.top - m && p.y <= b.bottom + m;
  function acHit() {
    acPtrRaf = 0;
    let hit = null;
    if (acPtr) {
      for (const c of acCursors.values()) {
        const head = /^(idle|done|dot)$/.test(c.state) && c.pos;
        if ((head && Math.hypot(acPtr.x - c.pos.x, acPtr.y - c.pos.y) < 16) || (head && c.nm.textContent && acIn(acPtr, c.nm.getBoundingClientRect(), 3))
          || (c.state === 'frame' && c.fr.style.opacity === '1' && c.lb.textContent && acIn(acPtr, c.lb.getBoundingClientRect(), 3))) { hit = c; break; }
      }
    }
    acTipFor(hit);
  }
  function acTipFor(c) {
    if (c === acTipC) { if (c && c.tip && c.tip.classList.contains('on')) acTipPlace(c); return; }
    clearTimeout(acTipT);
    if (acTipC && acTipC.tip) acTipC.tip.classList.remove('on');
    acTipC = c;
    if (c) acTipT = setTimeout(() => { if (acTipC === c && c.state !== 'off') { acTipFill(c); acTipPlace(c); c.tip.classList.add('on'); } }, AC.TIP_MS);
  }
  function acTipFill(c) {
    if (!c.tip) { c.tip = document.createElement('div'); c.tip.className = 'tip'; c.root.appendChild(c.tip); }
    const now = Date.now(), q = now - Math.max(c.endAt || 0, c.changeAt || 0);
    const doing = c.state === 'done' ? 'готово ✓' : c.state === 'idle' ? 'думает ' + acAgo(q) : (c.label || '…');
    const parts = [c.title || c.name || 'Claude', doing + (c.steps ? ' · шаг ' + c.steps : ''), c.task ? 'Задача: ' + c.task : ''];
    const key = parts.join('|');
    if (c.tip.dataset.k === key) return;
    c.tip.dataset.k = key;
    const b = document.createElement('b'), d = document.createElement('div');
    b.textContent = parts[0]; d.textContent = parts[1];
    c.tip.replaceChildren(b, d);
    if (parts[2]) { const t = document.createElement('div'); t.className = 'tk'; t.textContent = clip(parts[2], 220); c.tip.appendChild(t); }
  }
  function acTipPlace(c) {
    if (!c.tip || !acPtr) return;
    const vw = acVw(), vh = acVh(), w = c.tip.offsetWidth || 240, h = c.tip.offsetHeight || 60;
    const x = Math.min(vw - w - 8, Math.max(8, acPtr.x + 14)), y = acPtr.y + 18 + h > vh - 8 ? Math.max(8, acPtr.y - 14 - h) : acPtr.y + 18;
    c.tip.style.translate = Math.round(x) + 'px ' + Math.round(y) + 'px';
  }
  // ---- the user's own events into the agent: an event of this tab the bridge forwards to a session (a `#tab …` line:
  // click, selection, submit, dialog, page) sends a small white particle from where it happened along a short curve into
  // that session's cursor (its dot / frame / dock place; no cursor on screen: a brief ghost of it in the dock), which
  // takes it in with a pulse. One particle per session per FEED_MS (a burst of clicks: one); «События в консоль» off or
  // nobody watching: nothing flies. WAAPI transform / opacity only; reduced motion: just the pulse.
  const AC_FEED_MS = 900;
  const acFeedAt = new Map();
  const acFeedLog = [];
  function acFed(ats, r) {
    if (!r || !Array.isArray(r.fwd) || !Array.isArray(r.to) || !r.to.length || r.on === false) return;
    if (!glowOn() || glowHidden || document.visibilityState === 'hidden') return;
    const vw = acVw(), vh = acVh();
    const idx = r.fwd.filter((i) => Number.isInteger(i) && i >= 0 && i < (ats || []).length);
    if (!idx.length) return;
    const at = ats[idx[idx.length - 1]] || { x: vw / 2, y: 6 };  // the newest one; a page event: the top of the page
    const now = Date.now();
    for (const id of r.to.slice(0, 4).map(String)) {
      if (now - (acFeedAt.get(id) || 0) < AC_FEED_MS) continue;
      acFeedAt.set(id, now);
      acFeed({ x: Math.min(vw - 4, Math.max(4, at.x)), y: Math.min(vh - 4, Math.max(4, at.y)) }, id);
    }
  }
  function acFeedDest(id) {  // -> {p, c (the cursor) | null, hue}
    const c = acCursors.get(id);
    if (c && c.state !== 'off') {
      if (c.state === 'frame' && c.shown) return { p: acCenter(c.shown), c, hue: c.hue };
      if (c.pos) return { p: c.pos, c, hue: c.hue };
    }
    const used = [...acCursors.values()].map((x) => x.hue);
    return { p: acDockPos(acVw(), acVh(), acCursors.size, acObstacles()), c: null, hue: acAgentHue({ id }, used) };
  }
  function acFeed(from, id) {
    if (!acEnsureHost()) return;
    const d = acFeedDest(id), to = d.p;
    acFeedLog.push({ t: Date.now(), id, from, to, ghost: !d.c });
    if (acFeedLog.length > 50) acFeedLog.shift();
    const done = () => acAbsorb(d, id);
    if (acReduced()) { done(); return; }
    const u = document.createElement('div');
    u.className = 'uf';
    acRoot.appendChild(u);
    const dist = acDist(from, to), ms = Math.round(Math.min(700, Math.max(380, 300 + dist * 0.35)));
    const k = acControl(from, to), frames = [];
    for (let i = 0; i <= 10; i++) {
      const q = acPoint(from, k, to, i / 10);
      frames.push({ transform: `translate(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px) scale(${(1 - 0.45 * (i / 10)).toFixed(2)})`,
        opacity: i === 0 ? 0 : i === 10 ? 0.2 : 1 });
    }
    const a = u.animate(frames, { duration: ms, easing: 'cubic-bezier(.4,0,.6,1)' });
    a.onfinish = () => { u.remove(); done(); };
    a.oncancel = () => u.remove();
  }
  function acAbsorb(d, id) {  // the session's cursor takes the user's event in: a pulse (or its ghost in the dock)
    const c = d.c && acCursors.get(id) === d.c ? d.c : null;
    if (c && c.state === 'frame') { if (c.fr.style.opacity === '1') c.pu.animate([{ transform: 'scale(1)', opacity: 0.9 }, { transform: 'scale(1.06, 1.18)', opacity: 0 }], { duration: 420, easing: 'ease-out' }); return; }
    if (c && c.pt) {
      c.pt.animate([{ scale: '1' }, { scale: '1.7' }, { scale: '1' }], { duration: 420, easing: 'ease-out' });
      return;
    }
    const g = document.createElement('div');
    g.className = 'gh';
    g.style.setProperty('--c', `hsl(${d.hue} 92% 58%)`);
    g.style.setProperty('--g', `hsl(${d.hue} 92% 58% / .45)`);
    acRoot.appendChild(g);
    const t = `translate(${d.p.x.toFixed(1)}px,${d.p.y.toFixed(1)}px)`;
    const a = g.animate([{ transform: t + ' scale(.4)', opacity: 0 }, { transform: t + ' scale(1.2)', opacity: 0.9, offset: 0.35 },
      { transform: t + ' scale(1)', opacity: 0 }], { duration: 900, easing: 'ease-out' });
    a.onfinish = () => g.remove(); a.oncancel = () => g.remove();
  }
  // ---- hooks
  function acBegin(cmd) {  // execute(): an op starts; cmd.agent ({id, name, hue}, from the MCP server) says whose it is
    try {
      acCur = cmd && cmd.agent && typeof cmd.agent === 'object' ? cmd.agent : null;
      acUnwatch(false);  // changes from now on belong to this op
      if (acObsOn) acOnMut(acObs.takeRecords());  // what changed before it: noise
      acOp = { els: new Set() };
      const c = acCursors.get(String((acCur && acCur.id) || ''));
      if (c) { c.busy = true; c.holdUntil = 0; c.turn = ''; c.doneAt = 0; }  // a new op ends a hover's hold and a «готово»
      if (cmd && cmd.op === 'navigate') actionGlow(null, 'переход', undefined, 'navigate');
    } catch (e) { /* the cursor never breaks an op */ }
  }
  function acEnd(cmd, ok) {  // execute(): the op is done (its result is being sent)
    try {
      if (acObsOn) acOnMut(acObs.takeRecords());
      const pre = acOp;
      acOp = null;
      const c = acCursors.get(String((acCur && acCur.id) || ''));
      if (!c) return;
      c.busy = false;
      c.endAt = Date.now();
      c.holdUntil = ok && cmd && cmd.op === 'hover' && c.state !== 'dot' ? c.endAt + acHoldMs(cmd.hold) : 0;
      if (ok && cmd && AC_CHANGE_OPS.test(cmd.op) && glowOn()) {
        c.acts = c.state !== 'dot' && c.rect ? [c.rect].concat(c.sats.map((s) => s.rect)) : [];
        acWatch(c, pre);
      }
    } catch (e) { /* ignore */ }
  }
  // target: the element the op acts on, or null (the page); mode 'hover': the pointing look (op hover)
  function actionGlow(target, label, mode, op) {
    try {
      if (!glowOn() || document.visibilityState === 'hidden' || !acEnsureHost()) return;
      const c = acFor(acCur);
      if (c.state === 'done' || c.state === 'idle') c.tagAt = -1;
      c.busy = true; c.turn = ''; c.doneAt = 0;
      c.steps++;
      const g = AC_GLYPH[op || ({ 'ввод': 'fill', 'ввод…': 'fill', 'клик': 'click', 'выбор': 'select', 'читаю страницу': 'snapshot', 'читаю': 'text', 'прокрутка': 'scroll', 'скрипт': 'eval', 'загружаю файл': 'upload', 'переход': 'navigate' })[label] || (mode === 'hover' ? 'hover' : '')];
      if (g) { c.glyphs.push(g); if (c.glyphs.length > 12) c.glyphs.shift(); }
      if (target) acGo(c, target, label, mode, true);
      else if (label === 'читаю страницу') acScan(c, label);
      else acPing(c, label);
    } catch (e) { /* a highlight must never break an action */ }
  }
  function glowHide(on) { glowHidden = on; if (acHost) acHost.style.visibility = on ? 'hidden' : ''; if (!on) acLoop(); }
  window.addEventListener('pagehide', () => {  // keep the cursors for the next page of this tab (same origin)
    try {
      const vw = acVw(), vh = acVh();
      const list = [...acCursors.values()].filter((c) => c.state !== 'off').map((c) => {
        const p = c.state === 'frame' && c.shown ? acRest(c.shown, vw, vh, c.slot) : (c.pos || { x: vw - 40, y: 40 });
        return { id: c.id, name: c.name, hue: c.hue, x: Math.round(p.x), y: Math.round(p.y), at: Math.max(c.endAt, c.changeAt) || Date.now(),
          steps: c.steps, glyphs: c.glyphs.slice(-5), turn: c.turn };
      });
      if (list.length) sessionStorage.setItem(AC_KEY, JSON.stringify(list));
    } catch (e) { /* storage off */ }
    acUnwatch(false);
    if (acRaf) cancelAnimationFrame(acRaf);
    acRaf = 0;
  });
  setTimeout(() => {  // the previous page of this tab had cursors: they come back as particles
    let list = null;
    try { list = JSON.parse(sessionStorage.getItem(AC_KEY) || 'null'); sessionStorage.removeItem(AC_KEY); } catch (e) { return; }
    if (!Array.isArray(list) || !list.length || !glowOn() || !acEnsureHost()) return;
    const vw = acVw(), vh = acVh(), now = Date.now();
    for (const s of list) {
      if (!s || !(now - Number(s.at) < (s.turn === 'busy' ? AC.BUSY_MAX : AC.FADE_MS) - 1000)) continue;
      const c = acFor({ id: s.id, name: s.name, hue: s.hue });
      if (c.state !== 'off') continue;  // an op of this page already drew it
      c.endAt = Number(s.at);
      c.steps = Number(s.steps) || 0;
      c.glyphs = Array.isArray(s.glyphs) ? s.glyphs.map(String).slice(-5) : [];
      c.turn = s.turn === 'busy' ? 'busy' : '';
      c.pos = { x: Math.min(vw - 12, Math.max(12, Number(s.x) || vw - 40)), y: Math.min(vh - 12, Math.max(12, Number(s.y) || 40)) };
      acIdle(c);
    }
  }, 60);

  // ------------------------------------------------------------------------------------------ hover
  // op hover: Claude points at an element without clicking (the cursor's hover look, see above) and, with events,
  // moves a virtual mouse onto it: pointerover, pointerenter, mouseover, mouseenter, pointermove, mousemove (flags of
  // the UI Events / Pointer Events specs: over / move / out bubble, are cancelable and composed; enter / leave do none
  // of that and go to each ancestor the pointer newly enters / leaves, body and html excluded). JS hover menus and
  // tooltips open; CSS :hover and native title tooltips cannot be triggered from JS (only a real pointer does that).
  // The hover stays (like a real mouse) until an op on another element (click, fill, select, check, radio, hover)
  // moves the virtual mouse away: then pointerout, pointerleave, mouseout, mouseleave. Never clicks, focuses or types.
  let hvCur = null;  // {el, x, y}: where the virtual mouse of this page / frame is
  function hvPath(el) {  // the element and its ancestors up to (not including) body / html
    const p = [];
    for (let e = el; e && e !== document.body && e !== document.documentElement; e = e.parentElement) p.push(e);
    return p;
  }
  function hvFire(el, type, x, y, related) {
    const quiet = /enter|leave/.test(type);
    const init = { bubbles: !quiet, cancelable: !quiet, composed: !quiet, view: window, clientX: x, clientY: y,
      button: 0, buttons: 0, relatedTarget: related || null };
    const ev = type.startsWith('pointer') && typeof PointerEvent === 'function'
      ? new PointerEvent(type, Object.assign(init, { pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1, pressure: 0 }))
      : new MouseEvent(type, init);
    el.dispatchEvent(ev);
  }
  function hvLeave(next) {  // the virtual mouse leaves its element for `next` (null: for nothing)
    const h = hvCur;
    hvCur = null;
    if (!h || !h.el.isConnected) return;
    const { leave } = acHoverChains(hvPath(h.el), next ? hvPath(next) : []), rel = next || null;
    hvFire(h.el, 'pointerout', h.x, h.y, rel);
    for (const e of leave) hvFire(e, 'pointerleave', h.x, h.y, rel);
    hvFire(h.el, 'mouseout', h.x, h.y, rel);
    for (const e of leave) hvFire(e, 'mouseleave', h.x, h.y, rel);
  }
  function hvEnter(el, x, y) {  // the virtual mouse moves onto el at (x, y) (viewport px)
    const prev = hvCur && hvCur.el.isConnected ? hvCur.el : null;
    if (prev !== el) {
      hvLeave(el);
      const { enter } = acHoverChains(prev ? hvPath(prev) : [], hvPath(el));
      hvFire(el, 'pointerover', x, y, prev);
      for (const e of enter) hvFire(e, 'pointerenter', x, y, prev);
      hvFire(el, 'mouseover', x, y, prev);
      for (const e of enter) hvFire(e, 'mouseenter', x, y, prev);
    }
    hvFire(el, 'pointermove', x, y, null);
    hvFire(el, 'mousemove', x, y, null);
    hvCur = { el, x, y };
  }
  function hvAway(el) {  // an element op elsewhere: the virtual mouse leaves (an op on the hovered element / inside it keeps it)
    try { if (hvCur && !(el && (el === hvCur.el || hvCur.el.contains(el)))) hvLeave(el || null); } catch (e) { /* never breaks the op */ }
  }
  async function hvIntoView(el) {  // scroll only when the aim point is off screen (smooth, nearest); wait until it settles
    const r = el.getBoundingClientRect(), p = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    if (p.x >= 0 && p.y >= 0 && p.x <= acVw() && p.y <= acVh()) return false;
    el.scrollIntoView({ behavior: acReduced() ? 'auto' : 'smooth', block: 'nearest', inline: 'nearest' });
    let last = '', still = 0;
    for (let i = 0; i < 25 && still < 2; i++) {
      await sleep(60);
      const b = el.getBoundingClientRect(), k = Math.round(b.left) + ',' + Math.round(b.top);
      still = k === last ? still + 1 : 0; last = k;
    }
    return true;
  }
  function hvDescribe(el) {  // tag, text (never a field's value: passwords stay unseen), rect, title
    const b = el.getBoundingClientRect(), tag = el.tagName.toLowerCase();
    const field = /^(input|textarea|select)$/.test(tag);
    const text = field ? labelOf(el) || el.getAttribute('placeholder') || ''
      : el.innerText || el.getAttribute('aria-label') || el.getAttribute('alt') || '';
    const d = { tag, text: clip(squash(text), 100), rect: { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) } };
    if (field && el.type) d.type = el.type;
    if (el.getAttribute('title')) d.title = clip(squash(el.getAttribute('title')), 100);  // a native tooltip: not shown by JS
    return d;
  }
  function hvWatch(target) {  // the page while the hover settles → {changed, appeared: new visible text lines}
    const w = { els: new Set() }, lines = (s) => new Set(String(s || '').split('\n').map(squash).filter(Boolean));
    const before = document.body ? lines(document.body.innerText) : new Set();
    let obs = null;
    if (document.body && typeof MutationObserver === 'function') {
      obs = new MutationObserver((recs) => acCollect(w, recs));
      obs.observe(document.body, AC_MUT);
    }
    return () => {
      if (obs) { acCollect(w, obs.takeRecords()); obs.disconnect(); }
      const fresh = document.body ? [...lines(document.body.innerText)].filter((l) => !before.has(l)) : [];
      const els = [...w.els].filter((e) => e !== target && e.isConnected);
      const tr = acRectOf(target), vw = acVw(), vh = acVh();
      const g = acCluster(els.map((e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, w: b.width, h: b.height }; }), vw, vh);
      const out = { changed: !!fresh.length || !!(g && !(tr && acEcho(g.rect, [tr]))) };
      if (fresh.length) out.appeared = clip(fresh.join(' | '), 400);
      return out;
    };
  }
  async function hoverOp(cmd) {
    const el = findTarget(cmd.selector, cmd.text);
    if (!visible(el)) throw new Error('not visible: ' + (cmd.selector || cmd.text) + ' (a hidden element cannot be hovered)');
    const scrolled = await hvIntoView(el);
    actionGlow(el, clip(squash(cmd.note), 60) || 'наведение', 'hover');
    const events = cmd.events === undefined || cmd.events === null || cmd.events === '' || as_bool(cmd.events);
    const stop = hvWatch(el);
    let at = null;
    if (events) {
      const b = el.getBoundingClientRect();
      at = acAim({ l: b.left, t: b.top, w: b.width, h: b.height }, acVw(), acVh());
      at = { x: Math.round(at.x), y: Math.round(at.y) };
      hvEnter(el, at.x, at.y);
    }
    await sleep(AC.HOVER_WAIT);
    return Object.assign({ hovered: hvDescribe(el), events, scrolled }, at ? { at } : {}, stop());
  }

  // probe {selectors: [css], props?: [css property], into?: css, script?: id}: for each selector the number of matches
  // and, for the first one, rect [x, y, w, h] (viewport px), doc [x, y] (page px: a screenshot clip), shown (has a
  // size, not display: none / visibility: hidden / opacity 0), inView, text (start), css {prop: value}; into: scroll
  // that element into view first (when it is not fully in view); script: its state, error and last notes.
  // Reads the DOM from the userscript, so it works where eval_js does not.
  async function probe(cmd) {
    if (!IS_TOP) throw new Error('probe: top page only');
    if (cmd.into) {
      let e = null; try { e = document.querySelector(cmd.into); } catch (_) { /* reported below */ }
      const r = e && e.getBoundingClientRect();
      if (r && (r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth)) { e.scrollIntoView({ block: 'center', inline: 'nearest' }); await sleep(150); }
    }
    const out = { url: location.href, view: [innerWidth, innerHeight], scroll: [Math.round(scrollX), Math.round(scrollY)], dpr: devicePixelRatio };
    out.items = [].concat(cmd.selectors || cmd.selector || []).map((sel) => {
      let list;
      try { list = document.querySelectorAll(sel); } catch (_) { return { sel, error: 'bad selector' }; }
      const o = { sel, n: list.length }, e = list[0];
      if (!e) return o;
      const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
      o.rect = [r.left, r.top, r.width, r.height].map(Math.round);
      o.doc = [Math.round(r.left + scrollX), Math.round(r.top + scrollY)];
      o.shown = r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0;
      o.inView = r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
      const t = squash(e.innerText || e.textContent || '');
      if (t) o.text = clip(t, 80);
      if (Array.isArray(cmd.props) && cmd.props.length) o.css = Object.fromEntries(cmd.props.map((k) => [k, cs.getPropertyValue(k)]));
      return o;
    });
    if (cmd.script) {
      const id = String(cmd.script);
      out.script = { id, state: PS.state[id] || 'idle' };
      if (PS.err[id]) out.script.error = PS.err[id];
      if (PS.notes[id] && PS.notes[id].length) out.script.notes = PS.notes[id].slice();
    }
    return out;
  }

  async function run(cmd) {
    switch (cmd.op) {
      case 'snapshot': actionGlow(null, 'читаю страницу'); return snapshot();
      case 'text': {
        const tel = cmd.selector ? find(cmd.selector) : document.body;
        actionGlow(cmd.selector ? tel : null, cmd.selector ? 'читаю' : 'читаю страницу');
        return { url: location.href, title: document.title, text: tel.innerText.slice(0, Number(cmd.max) || 20000) };
      }
      case 'navigate': return { navigating: cmd.url };  // done after the result is sent, see execute()
      case 'open':
        // the new tab shares itself; opened from a bound tab (only its session may do that) it is bound to that session too
        GM_setValue('cbOpenShare', Object.assign({ at: Date.now(), host: new URL(cmd.url, location.href).host }, IS_TOP && S.bind && S.bind.id ? { bind: S.bind } : {}));
        GM_openInTab(cmd.url, { active: true, setParent: true });
        return { opened: cmd.url };
      case 'fill': case 'type': {
        const el = find(cmd.selector);
        const typing = acTypes(cmd, el);  // the cursor types it letter by letter (not with instant: true, see acType)
        actionGlow(el, typing ? 'ввод…' : 'ввод');
        hvAway(el);
        if (typing) { await acIntoView(el, 'center'); await acType(el, String(cmd.value ?? '')); }
        if (el.isContentEditable) {
          if (typing && squash(el.innerText) === squash(cmd.value ?? '')) return { value: clip(el.innerText, 80) };
          return { value: clip(setEditable(el, cmd.value ?? ''), 80) };
        }
        setValue(el, cmd.value ?? '');  // the final value, change and blur exactly as an instant fill
        return { value: clip(el.value, 80) };
      }
      case 'radio': {  // the radio / checkbox in group `name` whose label equals (or starts with) `text`
        const opts = [...document.querySelectorAll(`input[name="${CSS.escape(cmd.name)}"]`)];
        if (!opts.length) throw new Error('not found: radio group ' + cmd.name);
        const lab = (e) => ((e.labels && e.labels[0] ? e.labels[0].innerText : e.closest('label')?.innerText) || e.value || '').trim();
        const r = opts.find((e) => lab(e) === cmd.text) || opts.find((e) => lab(e).startsWith(cmd.text));
        if (!r) throw new Error('option not found: ' + cmd.text);
        actionGlow(r.labels?.[0] || r, 'выбор');
        hvAway(r.labels?.[0] || r);
        if (!r.checked) { (r.labels?.[0] || r).click(); if (!r.checked) r.click(); }
        acNote('выбор · ' + lab(r));
        return { checked: r.checked };
      }
      case 'click': {
        const el = findTarget(cmd.selector, cmd.text);
        // Yarik 2026-12-10: the bridge no longer refuses send / submit buttons; Claude's own rules decide when to send (see memory)
        // 3.35: a click the model did not look at first (MCP `chain` / queued jobs send nosend) still refuses them
        if (cmd.nosend && looksLikeSend(el)) throw new Error('refused: a send / submit button («' + clip(squash(el.innerText || el.value || el.getAttribute('aria-label') || ''), 60) + '»): Yarik presses it himself; chains never send');
        if (glowOn() && !acReduced() && document.visibilityState !== 'hidden') { actionGlow(el, 'клик'); await acIntoView(el, 'center'); }
        else { el.scrollIntoView({ block: 'center' }); actionGlow(el, 'клик'); }
        hvAway(el);  // the virtual mouse of an earlier hover leaves
        armChild(false);  // if this opens a tab, the tab shares itself
        el.click();
        return { clicked: clip(squash(el.innerText || el.value || el.tagName), 80) };
      }
      case 'select': {
        const el = find(cmd.selector);
        actionGlow(el, 'выбор');
        hvAway(el);
        if (el.tagName !== 'SELECT') {
          const res = await pickCombo(el, String(cmd.text ?? ''), as_bool(cmd.free));
          acNote('выбор · ' + (res.selected || res.value || ''));
          return res;
        }
        const want = String(cmd.text ?? '').toLowerCase();
        const opt = [...el.options].find((o) => (cmd.value != null && o.value === cmd.value) || (want && o.text.trim().toLowerCase() === want))
          || [...el.options].find((o) => want && o.text.toLowerCase().includes(want));
        if (!opt) throw new Error('option not found: ' + (cmd.text ?? cmd.value));
        setValue(el, opt.value);
        acNote('выбор · ' + opt.text.trim());
        return { selected: opt.text.trim() };
      }
      case 'check': {
        const el = find(cmd.selector);
        actionGlow(el, 'выбор');
        hvAway(el);
        const want = cmd.checked === undefined ? true : !!cmd.checked && cmd.checked !== 'false';
        if (el.checked !== want) { const l = el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`); (l || el).click(); if (el.checked !== want) el.click(); }
        acNote(el.checked ? 'отмечено ✓' : 'снято');
        return { checked: el.checked };
      }
      case 'hover': return hoverOp(cmd);  // point at an element without clicking, see «hover»
      case 'upload': actionGlow(null, 'загружаю файл'); return upload(cmd.selector, cmd.path);
      case 'screenshot':  // the bridge answers with the saved file {path, width, height}; see extAsk
        if (!IS_TOP) throw new Error('screenshot: top page only');
        glowHide(true);  // the highlight is not part of the picture
        return extAsk({ cmd: 'screenshot', cid: cmd.id, fullPage: !!cmd.fullPage, clip: cmd.clip || null }, 40000)
          .finally(() => glowHide(false));
      case 'ext_reload':  // apply an update of the extension's files without chrome://extensions
        if (!IS_TOP) throw new Error('ext_reload: top page only');
        return extAsk({ cmd: 'ext_reload', cid: cmd.id }, 10000);
      case 'scroll': { const sel = cmd.selector ? find(cmd.selector) : document.body; sel.scrollIntoView({ block: 'center' }); actionGlow(cmd.selector ? sel : null, 'прокрутка'); return { ok: true }; }
      case 'wait': await sleep(Math.min(Number(cmd.ms || 1000), 15000)); return { waited: Number(cmd.ms || 1000) };
      case 'eval': {
        actionGlow(null, 'скрипт');
        try { return { value: await (0, eval)(cmd.js) }; }  // eslint-disable-line no-eval
        catch (e) {
          // A strict Content-Security-Policy (LinkedIn: no 'unsafe-eval') blocks eval. Run the code as a <script>
          // added by GM_addElement instead, the Tampermonkey way past such a CSP.
          if (!/Content Security Policy|unsafe-eval|EvalError/i.test(String(e && e.message) + (e && e.name))) throw e;
          return { value: await evalViaScript(cmd.js), via: 'GM_addElement' };
        }
      }
      case 'script': {  // run / stop a page script of this site ({script: id, action: run|stop}), see «page scripts»
        if (!IS_TOP) throw new Error('page scripts run in the top page only');
        await syncScripts();
        const sc = myScripts().find((s) => s.id === cmd.script);
        if (!sc) throw new Error(`no script ${cmd.script} for ${location.hostname}`);
        if (PS.reconciling) await PS.reconciling;  // the runner takes the code just synced (or this page ignores it)
        if (cmd.action !== 'stop' && PS.injected && PS.ran[sc.id] !== sc.code) {
          throw new Error('stale: this page runs an older copy of the page scripts (it ignores a second injection, e.g. GitHub, Gmail): reload the page');
        }
        actionGlow(null, 'скрипт');
        // wait: seconds to wait for the script's setup (default 8; 0: answer once it has started); a longer setup goes
        // on in the page and the answer is {state: 'starting'}: the next ops are not held up by it
        const wait = cmd.wait === undefined || cmd.wait === null ? 8 : Math.max(0, Math.min(60, Number(cmd.wait) || 0));
        const t0 = Date.now();
        const m = await scriptAction(cmd.script, cmd.action === 'stop' ? 'stop' : 'run', { wait: wait * 1000, early: !wait });
        if (m.state === 'error') throw new Error(m.error);
        return { script: cmd.script, state: m.state, ms: Date.now() - t0 };
      }
      case 'probe': return probe(cmd);  // DOM facts as text, without eval (GitHub / Gmail), see probe()
      case 'css': {  // add CSS to the page; persist: keep it for this host on every load ('' clears it)
        const all = GM_getValue('cbCss', {}) || {};
        if (cmd.persist) { if (cmd.css) all[location.host] = cmd.css; else delete all[location.host]; GM_setValue('cbCss', all); }
        if (cmd.css) GM_addStyle(cmd.css);
        return { host: location.host, saved: !!all[location.host] };
      }
      default: throw new Error('unknown op: ' + cmd.op);
    }
  }

  // Runs code in the page as an injected <script> and gets its value back through a CustomEvent (a string detail
  // crosses from the page world to the userscript). The code is first tried as an expression, so `(() => {...})()`
  // returns its value; code that is not an expression (statements) runs as a plain script and returns null.
  // The answer comes back both as a CustomEvent and as an attribute on <html> (polled), whichever is seen first.
  // On no answer, the error carries diagnostics: what GM_addElement returned and whether the script ever started.
  function evalViaScript(js) {
    return new Promise((resolve, reject) => {
      const id = 'cbr' + Math.random().toString(36).slice(2);
      const root = document.documentElement;
      const mark = 'data-' + id + '-started', resAttr = 'data-' + id + '-res';
      const t0 = Date.now(), diag = {};
      let finished = false, failFast = 0;
      const finish = (detail) => {
        if (finished) return; finished = true;
        document.removeEventListener(id, onEvent); clearInterval(poll); clearTimeout(timer); clearTimeout(failFast);
        root.removeAttribute(mark); root.removeAttribute(resAttr);
        let r; try { r = JSON.parse(detail); } catch (_) { r = { ok: true, value: String(detail) }; }
        r.ok ? resolve(r.value) : reject(new Error(r.error));
      };
      const onEvent = (ev) => finish(ev.detail);
      document.addEventListener(id, onEvent);
      const poll = setInterval(() => { const v = root.getAttribute(resAttr); if (v != null) finish(v); }, 100);
      const earlier = injections;
      const timer = setTimeout(() => {
        if (finished) return; finished = true;
        document.removeEventListener(id, onEvent); clearInterval(poll);
        diag.started_later = root.hasAttribute(mark); diag.waited_ms = Date.now() - t0;
        const hint = !diag.started_later && earlier ? ' This page already had a script added (eval or a page script); on some sites (GitHub) Tampermonkey runs only the first one: reload the page, then eval.' : '';
        reject(new Error('injected script gave no answer: ' + JSON.stringify(diag) + hint));
      }, 15000);
      const send = `const __s=(o)=>{let d;try{d=JSON.stringify(o)}catch(_){d=JSON.stringify({ok:true,value:String(o.value)})}document.documentElement.setAttribute(${JSON.stringify(resAttr)},d);document.dispatchEvent(new CustomEvent(${JSON.stringify(id)},{detail:d}))};`;
      // 3.35: a copy that starts after the fail-fast below gave up does nothing (the code never runs unseen)
      const cancel = 'data-' + id + '-cancel';
      const start = `if(document.documentElement.hasAttribute(${JSON.stringify(cancel)}))throw 0;document.documentElement.setAttribute(${JSON.stringify(mark)},'1');`;
      // 3.35: not started 2 s after the first copy: the page runs no added <script> (Tampermonkey runs only the first one on
      // GitHub / Gmail): fail now instead of after 15 s, which also held up every other op of the tab
      failFast = setTimeout(() => {
        if (finished || root.hasAttribute(mark)) return;
        root.setAttribute(cancel, '1');
        finished = true;
        document.removeEventListener(id, onEvent); clearInterval(poll); clearTimeout(timer);
        diag.waited_ms = Date.now() - t0;
        reject(new Error('injected script never started: ' + JSON.stringify(diag) + (earlier ? ' This page already had a script added (eval or a page script); on some sites (GitHub, Gmail) Tampermonkey runs only the first one: use a page script (script_save + script_run) or `look`, or reload the page, then eval.' : ' The page runs no added scripts here: use a page script or `look`.')));
        setTimeout(() => root.removeAttribute(cancel), 30000);
      }, 2000);
      const asExpr = `${start}${send}(async()=>{try{const v=await (\n${js}\n);__s({ok:true,value:v===undefined?null:v})}catch(e){__s({ok:false,error:String(e&&e.message||e)})}})();`;
      const asStmts = `${start}${send}(async()=>{try{\n${js}\n;__s({ok:true,value:null})}catch(e){__s({ok:false,error:String(e&&e.message||e)})}})();`;
      const inject = (code, key) => {
        let s = null;
        injections++;
        try { s = GM_addElement('script', { textContent: code }); } catch (e) { diag[key + '_threw'] = String(e && e.message || e); }
        diag[key + '_element'] = s ? (s.isConnected ? 'attached' : 'detached') : 'null';
        if (s && s.remove) s.remove();
      };
      inject(asExpr, 'expr');
      diag.expr_started_sync = root.hasAttribute(mark);
      if (!diag.expr_started_sync) {
        // Either a syntax error (not an expression: run it as statements) or GM_addElement runs the script later.
        // Wait a moment before deciding, so code never runs twice.
        setTimeout(() => { if (!finished && !root.hasAttribute(mark)) inject(asStmts, 'stmts'); }, 300);
      }
    });
  }

  // ------------------------------------------------------------------------------------------ page scripts
  // Scripts Claude saved for a site (the server keeps them in data/page-scripts/; MCP script_save). A copy lives
  // in GM storage (cbScripts), so the badge's «▶ name» and «авто» work in unshared tabs and with the bridge down; a
  // shared tab refreshes the copy when the bridge's `srev` changes, and every page load syncs before the «авто» ones run.
  // A script's code is the body of an async function; it may return a function that stops it (or {stop}).
  // On some sites (GitHub) Tampermonkey runs only the first script GM_addElement adds to a page, so all of this
  // page's scripts go into ONE injected runner (on the first «▶» or auto-run); the buttons then talk to it through
  // CustomEvents (strings cross between the page and the userscript). A script saved after that runs after a reload.
  let injections = 0;  // scripts added to this page with GM_addElement (eval or the runner)
  const PS = { injected: '', codes: null, autoDone: null, onUpdated: null, reconciling: null, stale: false, ready: false, pending: [], waiters: {}, state: {}, live: {}, err: {}, ran: {}, notes: {} };
  // PS.ran: the code of each script the page's runner really has (a page that ignored a second injection keeps the
  // old one: «stale»); PS.notes: the last notes (errors) of each script, for the `probe` op
  // a script is a scene (docs/SCENES.md): `scene: true` in its index entry, or `// @scene` on its first line (works
  // with a bridge that does not know the flag yet). One scene per tab: starting one replaces the other seamlessly.
  const isScene = (s) => !!s && (s.scene === true || /^\s*\/\/\s*@scene\b/.test(String(s.code || '').slice(0, 300)));
  const isActive = (id) => PS.state[id] === 'running' || PS.state[id] === 'starting';
  let syncing = null;
  function syncScripts() {  // fetch the scripts from the bridge into GM storage; resolves to true if it answered
    if (!syncing) {
      syncing = (async () => {
        const r = await api('GET', '/scripts', null, 10000);
        const d = r && r.status === 200 ? json(r) : null;
        if (d && Array.isArray(d.scripts)) {
          // 3.37: only a changed copy is written. Writing the same 2 MB again made every open tab read it back, re-render
          // its badge and re-check its scripts (the value-change listener) on every page load anywhere
          if (!d.rev || d.rev !== scriptCache().rev) { GM_setValue(SCRIPTS_KEY, { rev: d.rev || '', scripts: d.scripts }); dropScriptMemo(); }
        }
        syncing = null;
        render();
        if (d) queueReconcile();  // in the background: the badge is already up to date
        return !!d;
      })();
    }
    return syncing;
  }
  // 3.37: a page load asks /ping (a few bytes) whether the scripts changed and downloads them only then. Before, every
  // load of every page fetched all of them with their code (about 2 MB) and rewrote the stored copy. A bridge whose
  // /ping has no srev gets the full sync, as before; no answer: the next /ping or /next check syncs.
  async function syncIfChanged() {
    const r = await api('GET', '/ping', null, 3000);
    const d = r && r.status === 200 ? json(r) : null;
    if (!d) return false;
    if (d.srev === undefined || d.srev !== scriptCache().rev) return syncScripts();
    queueReconcile();  // nothing changed: only what a sync would do next (an «авто» script that has not started yet)
    return true;
  }
  // After a sync: the page keeps running; what changed on the server is applied in place, never by a reload.
  //  - css: the early style follows (render -> syncEarlyCss);
  //  - code of a script that is running: the runner takes the new definitions (a second injection, see runnerSource),
  //    then that script is hot-swapped (each on its own, none waits for another; a scene keeps its look and its
  //    panel.keep objects, see scene-host); a page that ignores a second injection (GitHub) gets a note;
  //  - an «авто» script that has not run on this page yet (it became «авто», or is new) starts.
  async function reconcile() {
    const list = myScripts();
    const key = runnerKey(list);
    if (PS.injected && PS.injected !== key) {
      const was = PS.codes || {};
      const changed = list.filter((s) => was[s.id] !== undefined && was[s.id] !== s.code && isActive(s.id));
      PS.injected = key;
      PS.codes = Object.fromEntries(list.map((s) => [s.id, s.code]));
      const ok = await new Promise((resolve) => {
        const t = setTimeout(() => { PS.onUpdated = null; resolve(false); }, 2500);
        PS.onUpdated = () => { clearTimeout(t); PS.onUpdated = null; resolve(true); };
        injections++;
        try { GM_addElement('script', { textContent: runnerSource(list) }); } catch (e) { clearTimeout(t); resolve(false); }
      });
      PS.stale = !ok;  // this page ignored the second injection: the new code needs a reload
      if (ok) PS.ran = Object.assign({}, PS.codes);
      if (!ok) { if (changed.length) flash('код скрипта обновлён: перезагрузи страницу, чтобы он вступил в силу'); }
      else for (const s of changed) {
        scriptAction(s.id, 'hot').then((m) => { if (m.state === 'error') flash(`«${s.name}» (новый код): ` + clip(m.error, 100)); });
      }
    }
    for (const s of list) if (s.auto && PS.autoDone && !PS.autoDone.has(s.id)) autoRun(s);
  }
  const queueReconcile = () => (PS.reconciling = (PS.reconciling || Promise.resolve()).then(reconcile, reconcile));
  function autoRun(s) {  // «авто»: the script runs on this page (once per load; a restart after a code change is above)
    PS.autoDone.add(s.id);
    scriptAction(s.id, 'run').then((m) => { if (m.state === 'error' && !/^скрипт:/.test(S.note)) flash(`«${s.name}»: ` + clip(m.error, 100)); });
  }
  const runnerKey = (list) => JSON.stringify(list.map((s) => [s.id, s.code]));
  // The runner, in the page: each script is `async function (panel) {code}`. `panel` is its side of the badge:
  //   panel.get(name) / panel.values   settings of its widgets (slider, toggle, select), saved per script
  //   panel.on(name, fn)               fn(value) when that setting changes, fn() when a button with do: name is pressed
  //   panel.set(name, value)           show a value (text / status widgets; moves a slider / toggle and saves it)
  //   panel.slot(name)                 an element shown in the badge where a {type: 'slot', name} widget stands:
  //                                    the script puts any HTML there (it is removed when the script stops)
  //   panel.flash(text)                a short note next to the badge
  //   panel.fetch(url, {method, body}) GET / POST http://127.0.0.1:<port>/... past the page's CSP (GM_xmlhttpRequest);
  //                                    resolves to {status, text, json()}; not the bridge's own port. Each request
  //                                    carries X-Claude-Page-Script: <script id> (a plain web page cannot send it)
  //   panel.scene / panel.keep(name, factory, version)   scenes and hot-swap state, see «scene-host» below and docs/SCENES.md
  // The script returns a function that undoes it (or {stop}, or {dispose(info), update(dt, t)}); a script that
  // registered handlers or slots also counts as running. Scripts run concurrently: states starting -> running | done | error.
  // scene-host:begin ------------------------------------------------------------------------------------------------
  // Scenes of page scripts (docs/SCENES.md): one scene per tab, swapped seamlessly, hot-updated in place.
  // The same idea as a 3D scene host (setup -> {update, dispose}, the old frame stays until the new one is drawn,
  // expensive objects survive swaps in a cache): a long-lived host in the page owns the scene slot, the shared state,
  // the kept objects (panel.keep), a shared overlay root / canvases and one rAF loop.
  // A swap A -> B: A's dispose runs while a MutationObserver notes what it removes from the page; A's own fixed layers
  // (stage, glass, gates...) are put back, frozen (their animated look written into inline styles, their canvases keep
  // their pixels), in a «ghost» layer just under the scenes, so the page under A never shows; B is set up (told
  // panel.scene.from = A, so it can skip its intro), draws its first frame, fades in over the ghost; then the ghost
  // goes and the callbacks A deferred (panel.scene.defer: e.g. freeing a WebGL context) run. A hot update (the same
  // scene re-saved) is the same swap from a scene to its new code; its panel.keep objects are reused.
  // This function runs in the PAGE: the runner gets its source (toString), so it must not use the userscript's names.
  function cbSceneHost(say) {
    const now = () => performance.now();
    const ms = (x) => Math.round(x * 10) / 10;
    const frame = () => new Promise((r) => { let done = false; const f = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 500); });
    const sleep = (t) => new Promise((r) => setTimeout(r, t));
    const H = {
      slot: null,           // the active scene: {id, stop(info), via: 'run' | 'enter'}
      resume: null,         // id of an enter() scene that is being hot-updated: its next enter() is a swap from itself
      shared: {},           // panel.scene.shared: one object for all scenes of the tab (e.g. shared.screen)
      keeps: {},            // script id -> Map(name -> {version, value, hits})
      swaps: [],            // timings of the last 30 swaps (newest last); H.lastSwap = the newest
      lastSwap: null,
      ghosts: new Set(),    // ghost layers on screen
      loops: new Map(),     // script id -> update(dt, t): one rAF loop for all of them
      canvases: new Map(),  // host.canvas(name): kept canvases (a WebGL context survives swaps with its canvas)
      root: null,
      crossfadeMs: 450,     // the new scene fades in over the ghost this long, then the ghost fades out
      fadeMs: 250,
    };
    let collecting = null;  // panel.scene.defer() callbacks of the dispose that is running
    const runAll = (fns) => { for (const fn of fns) { try { fn(); } catch (e) { console.warn('[scene] deferred cleanup failed', e); } } };
    // the animated look of every element now (WAAPI keyframe properties), to freeze the ghost of a scene after its
    // dispose cancelled its animations
    function snapshotAnims() {
      const snap = new Map();
      let list = [];
      try { list = document.getAnimations(); } catch (e) { return snap; }
      const cs = new Map();
      for (const a of list) {
        const t = a.effect && a.effect.target;
        if (!t || t.nodeType !== 1 || a.playState === 'idle' || typeof a.effect.getKeyframes !== 'function') continue;
        if (!t.isConnected || t.closest('[data-cb-ghost]')) continue;
        let props = null;
        try { props = a.effect.getKeyframes().flatMap((k) => Object.keys(k)); } catch (e) { continue; }
        let style = cs.get(t);
        if (!style) { style = getComputedStyle(t); cs.set(t, style); }
        const o = snap.get(t) || {};
        for (const p of props) {
          if (p === 'offset' || p === 'computedOffset' || p === 'easing' || p === 'composite') continue;
          const k = p === 'cssFloat' ? 'float' : p.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
          if (!(k in o)) o[k] = style.getPropertyValue(k);
        }
        snap.set(t, o);
      }
      return snap;
    }
    // what a dispose removed from the page: the fixed layers among it become the ghost (never media, styles or
    // scripts: putting those back would replay or re-apply them)
    function makeGhost(recs, snap, id) {
      const roots = [];
      for (const r of recs) {
        for (const n of r.removedNodes) {
          if (n.nodeType !== 1 || n.isConnected || roots.includes(n) || !r.target.isConnected) continue;
          if (/^(STYLE|SCRIPT|LINK|META|IFRAME|VIDEO|AUDIO|SLOT|OBJECT|EMBED)$/.test(n.tagName)) continue;
          if (!n.style || n.style.position !== 'fixed' || n.querySelector('iframe,video,audio,object,embed')) continue;
          roots.push(n);
        }
      }
      if (!roots.length) return null;
      for (const [el, props] of snap) {
        if (!roots.some((r) => r === el || r.contains(el))) continue;
        for (const [k, v] of Object.entries(props)) if (v !== '') el.style.setProperty(k, v, 'important');
      }
      const g = document.createElement('div');
      g.setAttribute('data-cb-ghost', id);
      g.inert = true;
      g.style.cssText = 'position:fixed;inset:0;z-index:2147482998;pointer-events:none;';
      for (const n of roots) g.appendChild(n);
      document.documentElement.appendChild(g);
      H.ghosts.add(g);
      return g;
    }
    // dispose a scene, keep its look as a ghost; resolves to {ghost, defers, snapMs, disposeMs}
    async function retire(stop, info, id) {
      const t0 = now();
      const snap = snapshotAnims();
      const t1 = now();
      const recs = [];  // the callback runs at every await of the dispose: keep its records too
      const mo = new MutationObserver((list) => { recs.push(...list); });
      mo.observe(document.documentElement, { childList: true, subtree: true });
      const defers = collecting = [];
      try { await stop(info); } catch (e) { console.warn('[scene] dispose of ' + id + ' failed', e); }
      if (collecting === defers) collecting = null;
      recs.push(...mo.takeRecords());
      mo.disconnect();
      const t2 = now();
      let ghost = null;
      try { ghost = makeGhost(recs, snap, id); } catch (e) { console.warn('[scene] ghost failed', e); }
      return { ghost, defers, snapMs: t1 - t0, disposeMs: t2 - t1, ghostMs: now() - t2, ghostEls: ghost ? ghost.children.length : 0 };
    }
    // the new scene is set up (ready resolved): wait for its first frame, let it fade in over the ghost, drop the ghost
    async function settle(sw, ready) {
      try { await ready; } catch (e) { /* the error is reported by the runner */ }
      sw.setupMs = now() - sw.t0 - sw.disposeMs - sw.snapMs - sw.ghostMs;
      await frame(); await frame();
      sw.firstFrameMs = now() - sw.t0;
      if (sw.ghost) {
        await sleep(H.crossfadeMs);
        try { await sw.ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: H.fadeMs, fill: 'forwards' }).finished; } catch (e) { /* removed meanwhile */ }
        sw.ghost.remove();
        H.ghosts.delete(sw.ghost);
      }
      runAll(sw.defers || []);
      sw.doneMs = now() - sw.t0;
      const rec = { from: sw.from, to: sw.to, hot: sw.hot };
      for (const k of ['snapMs', 'disposeMs', 'ghostMs', 'setupMs', 'firstFrameMs', 'doneMs']) rec[k] = ms(sw[k] || 0);
      rec.ghostEls = sw.ghostEls || 0;
      H.lastSwap = rec;
      H.swaps.push(rec);
      if (H.swaps.length > 30) H.swaps.shift();
      console.log(`[scene] ${rec.hot ? 'hot ' + rec.to : rec.from + ' → ' + rec.to}: dispose=${rec.disposeMs}ms (snapshot ${rec.snapMs}) setup=${rec.setupMs}ms first frame at ${rec.firstFrameMs}ms, ghost ${rec.ghostEls} layers gone at ${rec.doneMs}ms`);
    }
    // take the scene slot for `id` (stop: how to dispose it when another scene comes); the scene that held it is
    // retired. Resolves to the swap record (null when the slot was free).
    async function claim(id, stop, via, hot) {
      const prev = H.slot;
      H.slot = { id, stop, via };
      if (!prev || (prev.id === id && !hot)) return null;
      const sw = { from: prev.id, to: id, hot: !!hot, t0: now() };
      Object.assign(sw, await retire(prev.stop, { swap: id, hot: !!hot }, prev.id));
      return sw;
    }
    function release(id) { if (H.slot && H.slot.id === id) H.slot = null; }
    // a hot update of the script that holds the slot: retire it (ghost) and free the slot; an enter() scene gets
    // H.resume, so its new code enters again as a swap from itself (and must not wait for a click)
    async function retireOwner(id, stop) {
      const was = H.slot;
      if (!was || was.id !== id) return null;
      const sw = { from: id, to: id, hot: true, t0: now() };
      H.slot = null;
      if (was.via === 'enter') { H.resume = id; setTimeout(() => { if (H.resume === id) H.resume = null; }, 5000); }
      Object.assign(sw, await retire(stop, { swap: id, hot: true }, id));
      return sw;
    }
    // one rAF loop for every update(dt, t) a script returned
    let looping = false, last = 0;
    const broken = new Set();
    function loop(t) {
      if (!H.loops.size) { looping = false; return; }
      const dt = Math.min(0.1, last ? (t - last) / 1000 : 0);
      last = t;
      for (const [id, fn] of H.loops) {
        try { fn(dt, t / 1000); } catch (e) {
          H.loops.delete(id);
          if (!broken.has(id)) { broken.add(id); say({ id, flash: 'update(): ' + String((e && e.message) || e) }); }
          console.error('[scene] update of ' + id + ' failed', e);
        }
      }
      requestAnimationFrame(loop);
    }
    function addLoop(id, fn) { broken.delete(id); H.loops.set(id, fn); if (!looping) { looping = true; last = 0; requestAnimationFrame(loop); } }
    function dropKeeps(id) {
      const m = H.keeps[id];
      if (!m) return;
      delete H.keeps[id];
      for (const e of m.values()) disposeValue(e.value);
    }
    function disposeValue(v) { try { if (v && typeof v.dispose === 'function') v.dispose(); } catch (e) { console.warn('[scene] keep dispose failed', e); } }
    function root() {
      if (!H.root || !H.root.isConnected) {
        H.root = H.root || document.createElement('div');
        H.root.setAttribute('data-cb-scene-root', '');
        H.root.style.cssText = 'position:fixed;inset:0;z-index:2147482999;pointer-events:none;';
        document.documentElement.appendChild(H.root);
      }
      return H.root;
    }
    // panel.scene and panel.keep of one run of a script; info: {from, hot} of this run
    function api(id, info, L) {
      const scene = {
        get id() { return id; },
        from: info.from || null,              // the scene this one replaces (its own id on a hot update), else null
        hot: !!info.hot,                      // a hot update: the same scene with new code
        get quick() { return !!this.from; },  // swapped in: build straight into the final look, no intro
        get resume() { return H.resume === id; },  // held the slot before a hot update: enter() again
        shared: H.shared,
        get active() { return H.slot ? H.slot.id : null; },
        get lastSwap() { return H.lastSwap; },
        // for a script whose scene is only a part of it (an idle button, then the hall): claim the tab's scene slot.
        // stop(info) is how the host takes the scene down when another scene comes. Resolves to {from, quick, hot}.
        async enter(stop) {
          if (typeof stop !== 'function') throw new Error('panel.scene.enter(stop): stop is a function');
          if (H.resume === id) { H.resume = null; H.slot = { id, stop, via: 'enter' }; return { from: id, quick: true, hot: true }; }
          const sw = await claim(id, stop, 'enter', false);
          if (sw) settle(sw, Promise.resolve());
          return { from: sw ? sw.from : null, quick: !!sw, hot: false };
        },
        leave() { release(id); },
        // run fn once the next scene is on screen (right away when nothing replaces this one): free GPU memory,
        // contexts etc. that the frozen look still shows
        defer(fn) { if (collecting) collecting.push(fn); else runAll([fn]); },
        host: {
          root,                                // shared overlay root (fixed, under the player's z-index), kept
          layer(css) {                         // a fixed full-page layer of this run in the root: removed (ghosted) on stop
            const d = document.createElement('div');
            d.style.cssText = 'position:fixed;inset:0;pointer-events:none;' + (css || '');
            root().appendChild(d);
            L.layers.push(d);
            return d;
          },
          canvas(name, attrs) {                // a kept canvas: the same element (and WebGL context) for every run
            const key = id + ':' + (name || 'main');
            let c = H.canvases.get(key);
            if (!c) { c = document.createElement('canvas'); H.canvases.set(key, c); }
            if (attrs) for (const [k, v] of Object.entries(attrs)) { if (k === 'style') c.style.cssText = v; else c[k] = v; }
            return c;
          },
        },
      };
      // panel.keep(name, factory, version): factory() once; later runs (hot updates, swaps back) get the same value
      // while `version` (default: the factory's source) stays the same; a changed one is rebuilt, the old value's
      // dispose() runs after the swap. Dropped (dispose) when the script is stopped for good.
      const keep = (name, factory, version) => {
        const m = H.keeps[id] || (H.keeps[id] = new Map());
        const v = version === undefined ? String(factory) : String(version);
        const e = m.get(name);
        if (e && e.version === v) { e.hits++; return e.value; }
        if (e) scene.defer(() => disposeValue(e.value));
        const value = factory();
        m.set(name, { version: v, value, hits: 0 });
        return value;
      };
      return { scene, keep };
    }
    return { H, claim, release, retireOwner, settle, addLoop, dropLoop: (id) => H.loops.delete(id), dropKeeps, api };
  }
  // scene-host:end --------------------------------------------------------------------------------------------------
  // kit:begin -------------------------------------------------------------------------------------------------------
  // Helpers for cheap page scripts (docs/CHEAP_SCRIPTS.md), spread onto `panel`. Everything a script makes through
  // them (elements, CSS, listeners, timers, loops, observers, patched styles, moved elements) is undone by itself when
  // the script stops or is hot-swapped, so the script needs no undo function; one that registered anything counts as
  // running. One MutationObserver per script (rAF-throttled; also ticks in a background tab) keeps mounts in place on
  // SPA re-renders (GitHub, Gmail) and feeds watch() / wait(). A callback that throws is reported once (badge note,
  // console) and does not stop the rest. Runs in the PAGE (the runner gets its source), so no userscript names here.
  function cbKit(id, say) {
    const undo = [];
    let dead = false;
    const add = (fn) => { if (dead) { try { fn(); } catch (e) { /* already gone */ } } else undo.push(fn); return fn; };
    const told = new Set();
    const report = (what, e) => {
      const t = what + ': ' + String((e && e.message) || e);
      console.error('[' + id + '] ' + t, e);
      if (!told.has(what)) { told.add(what); say({ id, flash: t }); }
    };
    const guard = (what, fn) => function () { try { return fn.apply(this, arguments); } catch (e) { report(what, e); } };
    const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
    // DOM ticks: fns run once per frame (or 150 ms in a hidden tab) after the page changed; what the fns themselves
    // change is not fed back to them (takeRecords), so an idempotent fn settles at once
    const ticks = new Set();
    let mo = null, raf = 0, tmo = 0;
    const tick = () => {
      cancelAnimationFrame(raf); clearTimeout(tmo); raf = tmo = 0;
      for (const f of [...ticks]) f();
      if (mo) mo.takeRecords();
    };
    const schedule = () => { if (!raf && !tmo) { raf = requestAnimationFrame(tick); tmo = setTimeout(tick, 150); } };
    const onDom = (fn) => {
      ticks.add(fn);
      if (!mo && !dead) {
        mo = new MutationObserver(schedule);
        mo.observe(document.documentElement, { childList: true, subtree: true });
        add(() => { if (mo) mo.disconnect(); mo = null; cancelAnimationFrame(raf); clearTimeout(tmo); ticks.clear(); });
      }
      return () => { ticks.delete(fn); };
    };
    const $ = (s, root) => (root || document).querySelector(s);
    const $$ = (s, root) => [...(root || document).querySelectorAll(s)];
    const resolve = (a) => (typeof a === 'function' ? a() : typeof a === 'string' ? document.querySelector(a) : a || null);
    // the element whose trimmed text is `text` (or matches a RegExp): among `sel` the innermost one, else the parent
    // of the first such text node
    const find = (text, sel) => {
      const ok = text instanceof RegExp ? (s) => { text.lastIndex = 0; return text.test(s); } : (s) => s === String(text);
      if (sel) {
        let best = null;
        for (const e of document.querySelectorAll(sel)) { const t = (e.textContent || '').trim(); if (t && ok(t) && (!best || best.contains(e))) best = e; }
        return best;
      }
      const w = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) { const t = n.nodeValue.trim(); if (t && ok(t)) return n.parentElement; }
      return null;
    };
    // HTML strings: through a Trusted Types policy where the page enforces them (Gmail, YouTube)
    const trusted = (h) => {
      if (!window.trustedTypes || !trustedTypes.createPolicy) return h;
      try { window.__cbKitTT = window.__cbKitTT || trustedTypes.createPolicy('elitra-kit', { createHTML: (s) => s }); } catch (e) { return h; }
      return window.__cbKitTT.createHTML(h);
    };
    const el = (h, props) => {
      let e;
      if (typeof h === 'string' && /^\s*</.test(h)) {
        const t = document.createElement('template');
        t.innerHTML = trusted(h.trim());
        e = t.content.firstElementChild;
        if (!e) throw new Error('panel.el: no element in ' + h.slice(0, 40));
        e = document.importNode(e, true);
      } else e = document.createElement(h || 'div');
      for (const [k, v] of Object.entries(props || {})) {
        if (k === 'style' && typeof v === 'string') e.style.cssText = v;
        else if (k === 'text') e.textContent = v;
        else if (k === 'html') e.innerHTML = trusted(v);
        else if (/^on[a-z]/.test(k) && typeof v === 'function') e.addEventListener(k.slice(2), guard(k, v));
        else if (typeof v === 'string' || typeof v === 'number') e.setAttribute(k, v);
        else e[k] = v;
      }
      return e;
    };
    // CSS: a constructed stylesheet (the page's CSP style-src does not apply to it); returns it: sheet.replaceSync(css)
    const css = (s, ...vals) => {
      const text = Array.isArray(s) && s.raw ? String.raw({ raw: s.raw }, ...vals) : String(s);
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(text);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      add(() => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== sheet); });
      return sheet;
    };
    // el (or HTML) kept at anchor (selector | element | () => element; none: <body>), where: append | prepend | before |
    // after; put back whenever the page re-renders it away; removed on stop
    const mount = (node, anchor, where) => {
      const e = typeof node === 'string' ? el(node) : node;
      const w = where || 'append';
      let a = null;
      const there = () => {
        if (!e.isConnected || !a || !a.isConnected) return false;
        if (w === 'append' || w === 'prepend') return e.parentNode === a;
        if (e.parentNode !== a.parentNode) return false;
        const p = a.compareDocumentPosition(e);
        return w === 'after' ? !!(p & Node.DOCUMENT_POSITION_FOLLOWING) : !!(p & Node.DOCUMENT_POSITION_PRECEDING);
      };
      const place = () => {
        if (there()) return;
        a = anchor == null ? document.body : resolve(anchor);
        if (!a || there()) return;
        if (w === 'after') a.after(e); else if (w === 'before') a.before(e); else if (w === 'prepend') a.prepend(e); else a.append(e);
      };
      place();
      const off = onDom(guard('mount', place));
      add(() => { off(); e.remove(); });
      return e;
    };
    // watch(sel, fn): fn(el) once for every element matching sel, now and whenever one appears (fn may return its own
    // undo); watch(fn): fn() now and after every change of the page (make it idempotent). Returns a stop function.
    const watch = (sel, fn) => {
      if (typeof sel === 'function') { const f = guard('watch', sel); f(); return onDom(f); }
      const seen = new WeakSet();
      const f = guard('watch ' + sel, () => {
        for (const e of document.querySelectorAll(sel)) {
          if (seen.has(e)) continue;
          seen.add(e);
          let r;
          try { r = fn(e); } catch (err) { report('watch ' + sel, err); continue; }  // one bad element stops only itself
          if (typeof r === 'function') add(r);
        }
      });
      f();
      return onDom(f);
    };
    const wait = (sel, ms) => new Promise((res, rej) => {
      let off = null;
      const t = setTimeout(() => { if (off) off(); rej(new Error('panel.wait: no ' + sel + ' in ' + (ms || 10000) + ' ms')); }, ms || 10000);
      const f = () => { const e = resolve(sel); if (e) { clearTimeout(t); if (off) off(); res(e); return true; } return false; };
      if (!f()) off = onDom(f);
    });
    const listen = (target, type, fn, opt) => {
      const t = resolve(target);
      if (!t) throw new Error('panel.listen: no ' + target);
      const f = guard(type, fn);
      t.addEventListener(type, f, opt);
      return add(() => t.removeEventListener(type, f, opt));
    };
    const every = (ms, fn) => { const h = setInterval(guard('every', fn), ms); return add(() => clearInterval(h)); };
    const after = (ms, fn) => { const h = setTimeout(guard('after', fn), ms); return add(() => clearTimeout(h)); };
    // fn(dt, t) every frame (seconds), only while the page is visible and `target` (if given) is on screen;
    // reduced motion: one still frame fn(0, 0). Returns a stop function.
    const loop = (fn, target) => {
      let rq = 0, last = 0, seen = true, on = true;
      const go = () => on && seen && !document.hidden && !reduced();
      const frame = (t) => {
        rq = 0;
        const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
        last = t;
        try { fn(dt, t / 1000); } catch (e) { report('loop', e); return; }
        if (go()) rq = requestAnimationFrame(frame);
      };
      const kick = () => {
        if (go()) { if (!rq) { last = 0; rq = requestAnimationFrame(frame); } } else { cancelAnimationFrame(rq); rq = 0; }
      };
      if (reduced()) { try { fn(0, 0); } catch (e) { report('loop', e); } }
      const io = target ? new IntersectionObserver((es) => { seen = es.some((x) => x.isIntersecting); kick(); }) : null;
      if (io) io.observe(resolve(target));
      document.addEventListener('visibilitychange', kick);
      kick();
      return add(() => { on = false; cancelAnimationFrame(rq); rq = 0; if (io) io.disconnect(); document.removeEventListener('visibilitychange', kick); });
    };
    // a canvas w x h (CSS px) with a DPR-sized backing store: c.g = its context (2d: already scaled), c.w, c.h, c.dpr
    const canvas = (w, h, opt) => {
      const c = document.createElement('canvas');
      const d = Math.min(2, window.devicePixelRatio || 1);
      c.width = Math.round(w * d); c.height = Math.round(h * d);
      c.style.width = w + 'px'; c.style.height = h + 'px';
      const type = (opt && opt.ctx) || '2d';
      c.g = c.getContext(type, opt && opt.attrs);
      if (type === '2d' && c.g) c.g.scale(d, d);
      Object.assign(c, { w, h, dpr: d });
      return c;
    };
    // patch(el | sel, {style: {prop: value}, attr: {name: value | null}, class: '+a -b', text}): restored on stop
    const patch = (e, p) => {
      if (typeof e === 'string') { for (const x of document.querySelectorAll(e)) patch(x, p); return null; }
      if (!e) return null;
      if (p.style) {
        const old = [];
        for (const [k, v] of Object.entries(p.style)) {
          const prop = k.startsWith('--') || k.includes('-') ? k : k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
          old.push([prop, e.style.getPropertyValue(prop), e.style.getPropertyPriority(prop)]);
          const s = String(v);
          e.style.setProperty(prop, s.replace(/\s*!important\s*$/, ''), /!important\s*$/.test(s) ? 'important' : '');
        }
        add(() => { for (const [k, v, pr] of old.reverse()) { if (v) e.style.setProperty(k, v, pr); else e.style.removeProperty(k); } });
      }
      if (p.attr) {
        const old = [];
        for (const [k, v] of Object.entries(p.attr)) {
          old.push([k, e.getAttribute(k)]);
          if (v === null || v === false) e.removeAttribute(k); else e.setAttribute(k, v === true ? '' : v);
        }
        add(() => { for (const [k, v] of old.reverse()) { if (v === null) e.removeAttribute(k); else e.setAttribute(k, v); } });
      }
      if (p.class) {
        for (const c of String(p.class).split(/\s+/).filter(Boolean)) {
          const off = c[0] === '-', name = c.replace(/^[+-]/, '');
          if (e.classList.contains(name) === !off) continue;
          e.classList.toggle(name, !off);
          add(() => e.classList.toggle(name, off));
        }
      }
      if ('text' in p) { const t = e.textContent; e.textContent = p.text; add(() => { e.textContent = t; }); }
      return e;
    };
    // move(el, ref, where = after | before | append | prepend): moves an element of the page; put back on stop
    const homes = new Map();
    const move = (e, ref, where) => {
      const r = resolve(ref), w = where || 'after';
      if (!e || !r || e === r) return false;
      const already = w === 'after' ? r.nextElementSibling === e : w === 'before' ? e.nextElementSibling === r
        : w === 'append' ? r.lastElementChild === e : r.firstElementChild === e;
      if (already) return false;
      if (!homes.has(e)) {
        homes.set(e, [e.parentNode, e.nextSibling]);
        add(() => {
          const [p, next] = homes.get(e); homes.delete(e);
          if (e.isConnected && p && p.isConnected) p.insertBefore(e, next && next.parentNode === p ? next : null);  // not one the page re-rendered away
        });
      }
      if (w === 'after') r.after(e); else if (w === 'before') r.before(e); else if (w === 'append') r.append(e); else r.prepend(e);
      return true;
    };
    const api = {
      $, $$, find, el, css, mount, watch, wait, listen, every, after, loop, canvas, patch, move,
      hide: (sel) => css(sel + '{display:none!important}'),
      cleanup: (fn) => add(fn),
      get motion() { return !reduced(); },
    };
    const dispose = () => {
      dead = true;
      for (const f of undo.splice(0).reverse()) { try { f(); } catch (e) { console.warn('[' + id + '] cleanup failed', e); } }
    };
    return { api, dispose, get size() { return undo.length; } };
  }
  // kit:end ---------------------------------------------------------------------------------------------------------
  function runnerSource(list) {
    const defs = list.map((s) => `${JSON.stringify(s.id)}: async function (panel) {\n${s.code}\n}`).join(',\n');
    return `(() => {
  const fresh = {
${defs}
  };
  const say = (o) => document.dispatchEvent(new CustomEvent('cb-script-state', { detail: JSON.stringify(o) }));
  // a runner is already in this page: a newer copy of the code replaces the old definitions (the userscript then
  // hot-swaps the scripts that changed); handlers and listeners of the first runner stay
  if (window.__cbRunner) { window.__cbRunner.update(fresh); say({ state: 'updated', ids: Object.keys(fresh) }); return; }
  const defs = fresh;
  window.__cbRunner = { update: (d) => { for (const k of Object.keys(defs)) delete defs[k]; Object.assign(defs, d); } };
  const SH = (${cbSceneHost.toString()})(say);
  const KIT = ${cbKit.toString()};
  window.__cbScenes = SH.H;  // debugging: __cbScenes.lastSwap, .swaps, .slot, .keeps
  // Every script runs on its own: a run / stop / hot update of one never waits for another. gen[id] counts the
  // runs and stops of a script; a setup that finishes after its script was stopped or restarted is undone at once.
  const live = {}, gen = {};
  const errText = (err) => String((err && err.message) || err);
  const makePanel = (id, values, info) => {
    const L = { handlers: {}, values: Object.assign({}, values), slots: [], layers: [], stop: null, kit: KIT(id, say) };
    const S = SH.api(id, info, L);
    const panel = {
      id,
      scene: S.scene,
      keep: S.keep,
      get values() { return Object.assign({}, L.values); },
      get: (n) => L.values[n],
      set: (n, v) => { L.values[n] = v; say({ id, set: { [n]: v } }); },
      on: (n, fn) => { (L.handlers[n] = L.handlers[n] || []).push(fn); return () => { L.handlers[n] = L.handlers[n].filter((f) => f !== fn); }; },
      slot: (n) => {
        const name = 'cb-' + id + '-' + n;
        const host = (id !== 'elitra-console' && document.querySelector('[data-cb-scripts]')) || document.querySelector('[data-cb-badge]');  // the scripts dock's host, else the badge (the Elitra console's own switch always sits on the badge)
        if (!host) return null;
        let e = L.slots.find((x) => x.getAttribute('slot') === name);
        if (!e) { e = document.createElement('span'); e.setAttribute('slot', name); e.style.cssText = 'display:inline-flex;align-items:center;gap:4px;'; L.slots.push(e); }
        if (!e.isConnected) host.appendChild(e);
        return e;
      },
      flash: (t) => say({ id, flash: String(t) }),
      fetch: (url, opt) => new Promise((resolve, reject) => {
        const rid = Math.random().toString(36).slice(2);
        const on = (e) => {
          let m; try { m = JSON.parse(e.detail); } catch (_) { return; }
          if (m.rid !== rid) return;
          document.removeEventListener('cb-script-fetch-result', on);
          if (m.error) return reject(new Error(m.error));
          resolve({ status: m.status, text: m.text, json: () => JSON.parse(m.text) });
        };
        document.addEventListener('cb-script-fetch-result', on);
        const method = String((opt && opt.method) || 'GET').toUpperCase();
        const body = opt && opt.body != null ? (typeof opt.body === 'string' ? opt.body : JSON.stringify(opt.body)) : undefined;
        document.dispatchEvent(new CustomEvent('cb-script-fetch', { detail: JSON.stringify({ id, rid, url: String(url), method, body }) }));
      }),
      // panel.frame(iframe selector, op, arg): drive a media player inside a (cross-origin) iframe of this page
      //   op: state | play | pause | seek(sec) | volume(0..1) | rate(x) | color (mean frame colour) | list(css or {sel, group})
      //       | click({sel, i | text, group?, g?}) | ui(true/false: hide the player's own controls) | subs(null: list, n: pick)
      //   (only frames that hold a <video>); resolves to the frame's answer, rejects after 4 s
      frame: (sel, op, arg) => new Promise((resolve, reject) => {
        const rid = Math.random().toString(36).slice(2);
        const done = (m) => { clearTimeout(tm); document.removeEventListener('cb-script-frame-result', on); m.error ? reject(new Error(m.error)) : resolve(m.r); };
        const on = (e) => { let m; try { m = JSON.parse(e.detail); } catch (_) { return; } if (m.rid === rid) done(m); };
        const tm = setTimeout(() => done({ error: 'panel.frame: no answer' }), 4000);
        document.addEventListener('cb-script-frame-result', on);
        document.dispatchEvent(new CustomEvent('cb-script-frame', { detail: JSON.stringify({ id, rid, sel: String(sel), op: String(op), arg: arg === undefined ? null : arg }) }));
      }),
    };
    for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(L.kit.api))) if (!(k in panel)) Object.defineProperty(panel, k, d);
    return [panel, L];
  };
  // what a script returned -> how to stop it: a function, {stop}, or {dispose} (scenes; info = {swap, hot})
  const stopOf = (r) => (typeof r === 'function' ? r : r && typeof r.dispose === 'function' ? (info) => r.dispose(info)
    : r && typeof r.stop === 'function' ? (info) => r.stop(info) : null);
  // stop one run of a script; info: {swap: next scene id, hot} when it is replaced (else a plain stop)
  const end = async (id, info) => {
    const L = live[id];
    if (!L) return;
    delete live[id];
    SH.dropLoop(id);
    if (!info || !info.swap) SH.release(id);
    try { if (L.stop) await L.stop(info || { swap: null, hot: false }); } finally {
      L.kit.dispose();
      L.slots.forEach((s) => s.remove());
      L.layers.forEach((s) => s.remove());
    }
  };
  // start a script (mode run) or restart it with new code (mode hot); m.scene: the script is a scene (one per tab)
  const start = async (id, m, mode) => {
    const g = gen[id] = (gen[id] || 0) + 1;
    let sw = null;
    const t0 = performance.now();
    if (mode === 'hot') sw = await SH.retireOwner(id, (info) => end(id, info));  // it holds the scene slot: keep its look
    if (live[id]) await end(id, mode === 'hot' ? { swap: id, hot: true } : null);
    if (gen[id] !== g) return;
    if (!defs[id]) return say({ id, state: 'error', error: 'this script is not on this page yet: reload it' });
    const [panel, L] = makePanel(id, m.values || {}, { from: sw ? sw.from : null, hot: mode === 'hot' });
    live[id] = L;
    if (m.scene) {
      // the scene before it is retired; later, when another scene comes, this one is stopped the same way
      const claimed = await SH.claim(id, async (info) => { await end(id, info); say({ id, state: 'stopped' }); }, 'run', false);
      sw = sw || claimed;
      panel.scene.from = sw ? sw.from : null;
      if (gen[id] !== g || live[id] !== L) { if (sw) SH.settle(sw, null); return; }
    }
    say({ id, state: 'starting' });
    let ready;
    const setup = (async () => defs[id](panel))();
    if (sw) { ready = setup; SH.settle(sw, ready); }
    try {
      const r = await setup;
      if (gen[id] !== g || live[id] !== L) {  // stopped or restarted while it was starting: undo what it did
        const f = stopOf(r);
        if (f) try { await f({ swap: null, hot: false }); } catch (_) { /* nothing to report */ }
        L.kit.dispose();
        L.slots.forEach((s) => s.remove()); L.layers.forEach((s) => s.remove());
        return;
      }
      L.stop = stopOf(r);
      if (r && typeof r.update === 'function') SH.addLoop(id, (dt, t) => r.update(dt, t));
      // m.keep: the script has CSS (on while it runs); L.kit.size: it made things through the kit (undone on stop)
      if (L.stop || L.slots.length || L.layers.length || Object.keys(L.handlers).length || L.kit.size || m.keep) {
        return say({ id, state: 'running', ms: Math.round(performance.now() - t0) });
      }
      delete live[id];
      SH.release(id);
      say({ id, state: 'done' });
    } catch (err) {
      if (live[id] === L) { try { await end(id); } catch (_) { /* already reported */ } }
      SH.release(id);
      say({ id, state: 'error', error: errText(err) });
    }
  };
  document.addEventListener('cb-script-run', async (e) => {
    let m; try { m = JSON.parse(e.detail); } catch (_) { return; }
    const id = m.id;
    if (m.action === 'value' || m.action === 'do') {  // a widget changed a setting / a button of the script
      const L = live[id];
      if (!L) return;
      if (m.action === 'value') L.values[m.name] = m.value;
      for (const fn of (L.handlers[m.name] || []).slice()) {
        try { await fn(m.action === 'value' ? m.value : undefined); } catch (err) { say({ id, flash: m.name + ': ' + errText(err) }); }
      }
      return;
    }
    if (m.action === 'stop') {
      gen[id] = (gen[id] || 0) + 1;
      try { await end(id); } catch (err) { say({ id, flash: 'stop: ' + errText(err) }); }
      SH.dropKeeps(id);
      return say({ id, state: 'stopped' });
    }
    try { await start(id, m, m.action === 'hot' && live[id] ? 'hot' : 'run'); }
    catch (err) { say({ id, state: 'error', error: errText(err) }); }
  });
  say({ state: 'ready', ids: Object.keys(defs) });
})();`;
  }
  // settings of the scripts' widgets: {scriptId: {name: value}}, kept in GM storage; PS.live: values the running
  // script showed with panel.set (not kept)
  const VALUES_KEY = 'cbScriptValues';
  const widgetsOf = (s) => (Array.isArray(s.widgets) && s.widgets.length ? s.widgets : [{ type: 'mode' }]);
  function scriptValues(s) {
    const v = {};
    for (const w of widgetsOf(s)) if (w.value && w.default !== undefined) v[w.value] = w.default;
    return Object.assign(v, (GM_getValue(VALUES_KEY, {}) || {})[s.id] || {});
  }
  const INPUT_WIDGETS = ['slider', 'toggle', 'select'];
  function saveValue(s, name, value) {
    if (!widgetsOf(s).some((w) => w.value === name && INPUT_WIDGETS.includes(w.type))) return;
    const all = GM_getValue(VALUES_KEY, {}) || {};
    all[s.id] = Object.assign({}, all[s.id], { [name]: value });
    GM_setValue(VALUES_KEY, all);
  }
  function setSetting(s, name, value, quiet) {  // a widget changed a setting: keep it, tell the running script
    saveValue(s, name, value);
    if (PS.live[s.id]) delete PS.live[s.id][name];
    if (isActive(s.id)) sendRun({ id: s.id, action: 'value', name, value });
    if (!quiet) render();
  }
  async function setAuto(s, on) {
    const r = await cmdApi({ op: 'script_auto', id: s.id, auto: on });
    if (!r.ok) { flash('не вышло: ' + clip(r.error, 80)); return false; }
    await syncScripts();
    return true;
  }
  // the mode of a script: off (stopped, no auto-run), on (running on this page only), auto (runs on every load)
  const modeOf = (s) => (s.auto ? 'auto' : isActive(s.id) ? 'on' : 'off');
  async function setMode(s, mode) {
    const running = isActive(s.id);
    if (mode !== 'auto' && s.auto && !(await setAuto(s, false))) return;
    if (mode === 'auto' && !s.auto && !(await setAuto(s, true))) return;
    const want = mode === 'off' ? 'stop' : 'run';
    if ((want === 'run') !== running) {
      const m = await scriptAction(s.id, want);
      if (m.state === 'error' && !/^скрипт:/.test(S.note)) flash('не вышло: ' + clip(m.error, 100));
    }
    flash(`«${s.name}»: ` + { off: 'выключен', on: 'включён на этой странице', auto: 'включён и запускается сам' }[mode]);
    render();
  }
  async function doAction(s, what) {
    const running = isActive(s.id);
    if (what === 'toggle') what = running ? 'stop' : 'run';
    if (what === 'stop' && s.auto) return setMode(s, 'off');  // a stop that auto-run would undo on the next load
    if (what === 'run' || what === 'stop') {
      const m = await scriptAction(s.id, what);
      if (m.state === 'error' && !/^скрипт:/.test(S.note)) flash('не вышло: ' + clip(m.error, 100));
      return;
    }
    if (what === 'auto') {
      if (!(await setAuto(s, !s.auto))) return;
      const now = myScripts().find((x) => x.id === s.id) || s;
      return flash(`«${s.name}»: автозапуск ${now.auto ? 'включён' : 'выключен'}`);
    }
    if (!running) {  // an action of the script: start it first
      const m = await scriptAction(s.id, 'run');
      if (m.state !== 'running') return m.state === 'error' ? null : flash(`«${s.name}» не ждёт команд`);
    }
    sendRun({ id: s.id, action: 'do', name: what });
  }
  const sendRun = (a) => document.dispatchEvent(new CustomEvent('cb-script-run', { detail: JSON.stringify(a) }));
  function ensureRunner() {
    if (PS.injected) return;
    const list = myScripts();
    PS.injected = runnerKey(list);
    PS.codes = Object.fromEntries(list.map((s) => [s.id, s.code]));
    PS.ran = Object.assign({}, PS.codes);
    injections++;
    try { GM_addElement('script', { textContent: runnerSource(list) }); } catch (e) { flash('скрипт не вставился: ' + clip(e.message || e, 80)); }
  }
  // run / stop / hot-swap one script; resolves to {id, state: running|done|stopped|error|starting, error}.
  // opts.wait: ms to wait for the setup (default 8000; after it: {state: 'starting'} if the page answered, it goes on);
  // opts.early: resolve as soon as the setup has started. Scripts never wait for each other.
  const FINAL = ['running', 'done', 'stopped', 'error'];
  function scriptAction(id, action, opts) {
    const wait = opts && opts.wait !== undefined ? opts.wait : 8000;
    const early = !!(opts && opts.early);
    return new Promise((resolve) => {
      const w = (m) => {
        if (!FINAL.includes(m.state) && !(early && m.state === 'starting')) return false;
        clearTimeout(timer); resolve(m); return true;
      };
      const timer = setTimeout(() => {
        PS.waiters[id] = (PS.waiters[id] || []).filter((x) => x !== w);
        if (PS.state[id] === 'starting') return resolve({ id, state: 'starting' });
        resolve({ id, state: 'error', error: PS.ready ? `the script did not answer in ${Math.round(wait / 1000)} s`
          : 'Tampermonkey did not run the page script: something was already added to this page (eval?); reload it' });
      }, Math.max(wait, early ? 3000 : 0));
      (PS.waiters[id] = PS.waiters[id] || []).push(w);
      const s = myScripts().find((x) => x.id === id);
      const a = { id, action, values: s ? scriptValues(s) : {}, scene: isScene(s), keep: !!(s && s.css) };
      if (PS.ready) sendRun(a); else { PS.pending.push(a); ensureRunner(); }
    });
  }
  if (IS_TOP) {
    document.addEventListener('cb-script-state', (e) => {
      let m; try { m = JSON.parse(e.detail); } catch (_) { return; }
      if (m.state === 'ready') { PS.ready = true; const q = PS.pending; PS.pending = []; q.forEach(sendRun); return; }
      if (m.state === 'updated') { PS.ready = true; if (PS.onUpdated) PS.onUpdated(); return; }
      if (!m.id) return;
      if (m.flash) { const n = PS.notes[m.id] = PS.notes[m.id] || []; n.push(clip(m.flash, 300)); if (n.length > 5) n.shift(); return flash(clip(m.flash, 140)); }
      if (m.set && typeof m.set === 'object') {  // panel.set from the running script
        const s = myScripts().find((x) => x.id === m.id);
        PS.live[m.id] = Object.assign(PS.live[m.id] || {}, m.set);
        if (s) for (const [k, v] of Object.entries(m.set)) saveValue(s, k, v);
        return render();
      }
      PS.state[m.id] = m.state;
      if (m.state === 'error') PS.err[m.id] = String(m.error || ''); else if (m.state !== 'starting') delete PS.err[m.id];
      if (m.state !== 'running' && m.state !== 'starting') delete PS.live[m.id];
      if (PS.waiters[m.id]) PS.waiters[m.id] = PS.waiters[m.id].filter((w) => !w(m));
      if (m.state === 'error') flash('скрипт: ' + clip(m.error, 100));
      render();
    });
    // panel.fetch of a page script: only for a script of this site that is running (or starting), only GET / POST to
    // http://127.0.0.1 and never to the bridge itself, so a page cannot use the userscript to reach other things.
    const BRIDGE_PORT = new URL(API).port;
    document.addEventListener('cb-script-fetch', (e) => {
      let m; try { m = JSON.parse(e.detail); } catch (_) { return; }
      const reply = (o) => document.dispatchEvent(new CustomEvent('cb-script-fetch-result', { detail: JSON.stringify(Object.assign({ rid: m.rid }, o)) }));
      if (!isActive(m.id) || !myScripts().some((s) => s.id === m.id)) {
        return reply({ error: 'panel.fetch: the script is not running on this page' });
      }
      // A site script (any but the Elitra console itself) may call back into Elitra / Claude only from a tab bound to a console
      // (🔗): an unbound tab's scripts reach no session (no messages, no events). The bound session rides along: X-Claude-Bind.
      const own = m.id === 'elitra-console';
      if (!own && !(IS_TOP && S.bind)) return reply({ error: 'panel.fetch: вкладка не подвязана к консоли (🔗): скрипт сайта не может обращаться к Elitra / Claude' });
      let u; try { u = new URL(m.url); } catch (_) { return reply({ error: 'panel.fetch: bad url' }); }
      if (u.protocol !== 'http:' || u.hostname !== '127.0.0.1' || !u.port || u.port === BRIDGE_PORT) {
        return reply({ error: 'panel.fetch: only http://127.0.0.1:<port>/ (not the bridge)' });
      }
      const method = m.method === 'POST' ? 'POST' : 'GET';
      const headers = Object.assign({ 'X-Claude-Page-Script': String(m.id) }, own ? {} : { 'X-Claude-Tab': S.tab || '', 'X-Claude-Bind': S.bind.id || 'main' });
      if (method === 'POST') headers['Content-Type'] = 'application/json';
      try {
        GM_xmlhttpRequest({
          method, url: u.href, headers, data: method === 'POST' ? String(m.body || '') : undefined,
          timeout: 10000, redirect: 'manual',
          onload: (r) => reply({ status: r.status, text: r.responseText }),
          onerror: () => reply({ error: 'panel.fetch: no answer from ' + u.host }),
          ontimeout: () => reply({ error: 'panel.fetch: timeout' }),
        });
      } catch (err) { reply({ error: 'panel.fetch: ' + ((err && err.message) || err) }); }
    });
    // panel.frame of a page script: the same gate as panel.fetch; the command goes to that one iframe with MEDIA_KEY,
    // a secret the frames got in the 'state' message (the top page never sees messages sent to its child frames)
    const frameReplies = {};
    document.addEventListener('cb-script-frame', (e) => {
      let m; try { m = JSON.parse(e.detail); } catch (_) { return; }
      const reply = (o) => document.dispatchEvent(new CustomEvent('cb-script-frame-result', { detail: JSON.stringify(Object.assign({ rid: m.rid }, o)) }));
      if (!isActive(m.id) || !myScripts().some((s) => s.id === m.id)) {
        return reply({ error: 'panel.frame: the script is not running on this page' });
      }
      let f = null; try { f = document.querySelector(m.sel); } catch (_) { /* bad selector */ }
      if (!f || f.tagName !== 'IFRAME' || !f.contentWindow) return reply({ error: 'panel.frame: no such iframe' });
      frameReplies[m.rid] = { win: f.contentWindow, reply };
      setTimeout(() => { delete frameReplies[m.rid]; }, 5000);
      f.contentWindow.postMessage({ cbBridge: 1, kind: 'media', key: MEDIA_KEY, rid: m.rid, op: m.op, arg: m.arg }, '*');
    });
    window.addEventListener('message', (e) => {
      const d = e.data;
      if (!d || d.cbBridge !== 1 || d.kind !== 'media-r' || d.key !== MEDIA_KEY) return;
      const w = frameReplies[d.rid];
      if (!w || e.source !== w.win) return;
      delete frameReplies[d.rid];
      w.reply(d.error ? { error: String(d.error) } : { r: d.r });
    });
    // another tab synced the scripts (remote): this one hot-swaps what changed too
    try { GM_addValueChangeListener(SCRIPTS_KEY, (k, o, n, remote) => { dropScriptMemo(); render(); if (remote && PS.injected) queueReconcile(); }); scriptMemoTtl = 60000; } catch (e) { /* older Tampermonkey: next load */ }
    // hot update in a tab that is not shared (a shared one learns the revision from /next): while a page script runs
    // here and the tab is visible, /ping's srev is checked every 2 s (one short request; a bridge without srev in
    // /ping: nothing happens)
    setInterval(async () => {
      if (S.shared || document.visibilityState !== 'visible') return;
      if (!Object.keys(PS.state).some((id) => id !== ELITRA_ID && isActive(id))) return;
      const r = await api('GET', '/ping', null, 3000);
      const d = r && r.status === 200 ? json(r) : null;
      if (d && d.srev && d.srev !== scriptCache().rev) syncScripts();
    }, 2000);
  }

  // 3.35: ops that only read (or wait on something outside the page's input) run alongside: the poll goes on at once, so
  // a 30 s screenshot, an 8 s script setup or a slow eval never holds up the next command (head-of-line blocking).
  // Input ops (click, fill, select, navigate…) still run one at a time, in order. A side op started while another op
  // runs leaves the agent cursor alone (its state belongs to the op in progress).
  const SIDE_OPS = /^(text|snapshot|probe|screenshot|script|wait|eval)$/;
  let running = 0;
  async function execute(cmd) {
    if (S.done.includes(cmd.id)) return;  // never run a command twice
    S.done.push(cmd.id); if (S.done.length > 200) S.done = S.done.slice(-100);
    const cursor = !running;
    running++;
    S.busy = true; setStatus('busy', cmd.op);
    if (cursor) acBegin(cmd);  // agent cursor: whose op this is
    let res;
    const t0 = performance.now();
    try { res = { id: cmd.id, ok: true, data: await run(cmd) }; } catch (e) { res = { id: cmd.id, ok: false, error: String((e && e.message) || e) }; }
    res.ms = Math.round(performance.now() - t0);  // time in the page: the bridge splits a slow answer into queued / page / back
    if (--running === 0) S.busy = false;
    if (cursor) acEnd(cmd, res.ok);
    for (let i = 0; i < 3; i++) {  // the bridge waits for this answer
      const r = await api('POST', '/result', res, 10000);
      if (r && r.status === 200) break;
      await sleep(700);
    }
    if (!running) setStatus('online');
    if (cmd.op === 'navigate' && res.ok) {
      S.leaving = true;
      if (cmd.reload) location.reload(); else location.href = cmd.url;  // reload: also a hash URL (Gmail) loads again
      setTimeout(() => { S.leaving = false; }, 8000);  // navigation was cancelled (e.g. "Leave site?"): poll again
    } else if (cmd.op === 'click' && res.ok) {
      // a click may start a page load: let it begin (beforeunload then stops the polling), so the next command goes to
      // the new page. 3.35: 150 ms (was 400 after every click / eval / radio / check / select: +0.4 s on each next op)
      await sleep(150);
    }
  }

  // Long poll: the bridge holds the request up to 10 s and answers at once when a command arrives, so even a
  // background tab (whose timers Chrome throttles) gets commands without delay.
  async function loop(gen) {
    let fails = 0;
    while (S.shared && gen === S.gen) {
      if (S.leaving) { await sleep(500); continue; }
      const qs = new URLSearchParams({ wait: '10', tab: S.tab, frame: S.frame, page: S.page, url: location.href, title: document.title.slice(0, 150), visible: document.visibilityState === 'visible' ? '1' : '0' });
      if (IS_TOP) { qs.set('bind', S.bind ? S.bind.id : ''); qs.set('bindl', S.bind ? S.bind.label : ''); }  // the tab's binding: the bridge lets only that session work here
      S.req = api('GET', '/next?' + qs, null, 25000);
      const r = await S.req;
      S.req = null;
      if (!S.shared || gen !== S.gen) break;
      if (S.leaving) continue;
      const d = r && r.status === 200 ? json(r) : null;
      if (!d) {
        fails++; S.wasDown = true;
        setStatus('offline', r && r.status ? 'ошибка ' + r.status : '');
        await sleep(Math.min(5000, 1000 * fails));
        continue;
      }
      fails = 0; S.lastOk = Date.now();
      if (S.wasDown) {  // the bridge (re)started: tell it where we are
        S.wasDown = false;
        if (IS_TOP) emit({ type: 'page', reason: 'reconnect', url: location.href, title: document.title, summary: summary() });
      }
      if (!S.busy) setStatus('online');
      if (IS_TOP && d.srev !== undefined && d.srev !== scriptCache().rev) syncScripts();  // page scripts changed
      if (d.cmd && SIDE_OPS.test(d.cmd.op)) execute(d.cmd);  // runs alongside: poll again at once
      else if (d.cmd) await execute(d.cmd);
      else if (d.retry) await sleep(d.retry);
    }
  }

  // ------------------------------------------------------------------------------------------ sharing
  const getTab = () => new Promise((res) => { try { GM_getTab((t) => res(t || {})); } catch (e) { res({}); } });
  function frameTree(w, fn) {  // every descendant frame; cross-origin frames still expose frames / postMessage
    for (let i = 0; i < w.frames.length; i++) { try { const f = w.frames[i]; fn(f); frameTree(f, fn); } catch (e) { /* ignore */ } }
  }
  function tellFrames() {
    if (IS_TOP) frameTree(window, (f) => f.postMessage({ cbBridge: 1, kind: 'state', tab: S.tab, shared: S.shared, key: MEDIA_KEY }, '*'));
  }
  function startShared(reason, from) {
    S.shared = true; S.gen++; S.wasDown = false;
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['open', 'aria-hidden'] });
    if (IS_TOP) emit(Object.assign({ type: /^(share|child)$/.test(reason) ? 'share' : 'page', reason, url: location.href, title: document.title, summary: summary() }, from ? { from } : {}));
    else emit({ type: 'page', reason: 'frame', url: location.href, title: document.title });
    setStatus('connecting');
    loop(S.gen);
    tellFrames();
  }
  function stopShared() {
    S.shared = false; S.gen++;
    observer.disconnect();
    if (S.req) S.req.abort();
    setStatus('off');
    tellFrames();
  }
  async function toggleShare(e) {
    if (e && e.isTrusted === false) return;
    const t = await getTab();
    if (!t.id) t.id = 't' + rand();
    S.tab = t.id;
    t.shared = !S.shared;
    GM_saveTab(t);
    if (t.shared) startShared('share');
    else {
      emit({ type: 'unshare', url: location.href }); await flush(); stopShared();
      if (S.bind) { const prev = S.bind; await saveBind(null); releaseTab(prev, 'доступ к вкладке забран'); }  // «Забрать» = no session is bound any more
    }
  }

  // ------------------------------------------------------------------------------------------ «▸ Claude»
  // Folders are bound in the bridge (automation/launchers.json); the bridge starts `claude --continue "<check tab ...>"`
  // there as a session of the terminal host (termhost: a hidden terminal the Elitra console shows, no window). Only the tab
  // id goes along; Claude reads the tab through the bridge. The host unavailable: the note says why and offers «открыть в
  // окне терминала», never taken by itself.
  const cmdApi = async (body) => {
    const r = await api('POST', '/cmd', body, 15000);
    return r ? (json(r) || { ok: false, error: 'bad answer' }) : { ok: false, error: 'мост выключен' };
  };
  const lastLauncher = () => GM_getValue('cbLauncher', null);
  function flash(text, action) {  // action {label, tip, fn}: a button next to the note (kept longer)
    S.note = text; S.noteAction = action || null; render();
    clearTimeout(S.noteTimer); S.noteTimer = setTimeout(() => { S.note = ''; S.noteAction = null; render(); }, action ? 30000 : 7000);
  }
  async function launch(item, inWindow = false) {
    closeMenu();
    if (!S.shared) await toggleShare();
    await flush();
    flash(inWindow ? 'открываю окно терминала…' : 'запускаю Claude…');
    const r = await cmdApi({ op: 'launch', id: item.id, tab: S.tab, window: inWindow });
    if (r.ok) {
      GM_setValue('cbLauncher', { id: item.id, label: item.label });
      flash('Claude запущен: ' + item.label + (r.continue ? ' (--continue)' : '') + (r.window ? ', в окне терминала' : ', в консоли Elitra'));
      // the console (a page script of this page) opens the new terminal session: Claude's start questions wait for Enter there
      if (r.term && r.term.id) document.dispatchEvent(new CustomEvent('cb-term-open', { detail: JSON.stringify({ id: r.term.id }) }));
      // the new Claude works with this tab: a session it was bound to (the only one allowed here) lets it go
      if (S.bind) { const prev = S.bind; await saveBind(null); releaseTab(prev, 'её отдали новому Claude: ▸ Claude'); }
    } else {
      const win = r.can_window && !inWindow ? { label: 'открыть в окне терминала', tip: 'Запустить Claude в отдельном окне Windows Terminal, без консоли Elitra', fn: () => launch(item, true) } : null;
      flash('не вышло: ' + clip(r.error, 120), win);
      if (/no launcher/.test(r.error || '')) { GM_setValue('cbLauncher', null); openMenu(); }
    }
  }
  function quickLaunch(e) {
    if (e && e.isTrusted === false) return;
    const last = lastLauncher();
    if (last) launch(last); else openMenu();
  }
  // The Elitra console server (127.0.0.1:8790) lists the Claude Code sessions connected to its MCP: «Консоль ▾» shows them so the
  // tab can be handed to a running session instead of spawning a new one.
  const ELITRA_API = 'http://127.0.0.1:8790';
  const elitraApi = (method, path, data, timeout = 4000) => new Promise((resolve) => {
    try {
      GM_xmlhttpRequest({
        method, url: ELITRA_API + path, timeout, redirect: 'manual',  // not queued behind the held long poll (see api())
        headers: Object.assign({ 'X-Claude-Page-Script': '1' }, data ? { 'Content-Type': 'application/json' } : {}),
        data: data ? JSON.stringify(data) : undefined,
        onload: (r) => resolve(r.status === 200 ? json(r) : null), onerror: () => resolve(null), ontimeout: () => resolve(null), onabort: () => resolve(null),
      });
    } catch (e) { resolve(null); }
  });
  // ------------------------------------------------------------------------------------------ binding: the tab's session
  // Every browser tab has its own binding: the Claude session responsible for it, {id, label} (id '' = the main one), or none.
  // Kept with the tab (GM_saveTab: survives reloads and navigations to other sites) and published on <html> as data-cb-bind
  // (JSON; no attribute = not bound) for the Elitra console, whose bind button (cb-connect / cb-unbind) and the badge menu
  // «Консоль ▾» (connectOrigin) set it. Bound = the tab is shared and that session got «чекни вкладку tXXXX» (its elitra_link
  // then watches the tab: watch_tab). A session that loses the tab (another one bound, «Отвязать», «Забрать») gets
  // «отпусти вкладку tXXXX» (mcp/tab_events.py: it stops watching it, = unwatch_tab).
  // Two-way (3.26+): the bridge gets the binding with every poll (/next?bind=…) and at once as a `bind` event, and lets only
  // that session work with the tab (its ops without `tab` come here; another session's are refused). A tab the bound session
  // opens with the `open` op is bound to it too (cbOpenShare); «▸ Claude» unbinds the tab (the new Claude works with it).
  async function saveBind(b) {
    S.bind = b && typeof b === 'object' ? { id: String(b.id || ''), label: String(b.label || '') } : null;
    const t = await getTab();
    if (S.bind) t.bind = S.bind; else delete t.bind;
    GM_saveTab(t);
    publishState();
    if (IS_TOP && S.shared) { emit({ type: 'bind', session: S.bind ? S.bind.id : '', label: S.bind ? S.bind.label : '', url: location.href }); await flush(); }
  }
  function releaseTab(prev, why) {  // the session that had this tab lets it go
    if (!prev || !prev.id || !S.tab) return Promise.resolve(null);
    return elitraApi('POST', '/api/send', { origin: prev.id, text: `отпусти вкладку ${S.tab} (${why})` }, 8000);
  }
  async function bindTo(id, label) {  // id '' = the main one (share only); -> false when the session was not told
    if (!S.shared) await toggleShare();
    await flush();
    if (id && !(await elitraApi('POST', '/api/send', { origin: id, text: `чекни вкладку ${S.tab} (${location.href})` }, 8000))) return false;
    const prev = S.bind;
    await saveBind({ id, label });
    if (prev && prev.id !== id) releaseTab(prev, 'за неё теперь отвечает ' + (label || 'другая сессия'));
    return true;
  }
  async function unbindTab() {  // «Отвязать»: no session is responsible and Claude no longer sees the tab (= «Забрать»)
    if (S.shared) return toggleShare();
    const prev = S.bind;
    await saveBind(null);
    releaseTab(prev, 'вкладку отвязали');
  }
  async function connectOrigin(o) {  // a real click on the menu item: switch the console at once, share the tab, tell that session
    closeMenu();
    const label = o.label || o.folder || o.name || o.id;
    // the console reads the session first from this attribute, then from sessionStorage (it survives a reload, see below)
    try { sessionStorage.setItem('elitra-origin', o.id); sessionStorage.setItem('elitra-origin-label', label); } catch (e) { /* storage off */ }
    document.documentElement.setAttribute('data-cb-origin', o.id);
    // a string detail (an object would not cross from this sandbox into the page)
    window.dispatchEvent(new CustomEvent('cb-origin', { detail: JSON.stringify({ id: o.id }) }));
    flash('подключаю к ' + clip(label, 24) + '…');
    const ok = await bindTo(o.id, label);
    flash(ok ? 'подключено к ' + clip(label, 24) : 'Elitra не ответил');
  }
  let menu = null;
  function closeMenu() { if (menu) { menu.remove(); menu = null; } }
  // «Консоль ▾» shows at once what it showed last time (sessions, the Elitra switch) and refreshes in place;
  // hovering the button fetches the lists ahead of the click
  let menuData = GM_getValue('cbMenuData', null), menuFetch = null;
  function fetchMenuData() {
    if (!menuFetch) {
      menuFetch = Promise.all([elitraApi('GET', '/api/origins'), cmdApi({ op: 'scripts' })])
        .then(([org, sr]) => {
          const d = { org, sr };
          if (sr.ok || org) { menuData = d; GM_setValue('cbMenuData', d); }
          return d;
        })
        .finally(() => { menuFetch = null; });  // a click during the hover's fetch shares it; later ones fetch afresh
    }
    return menuFetch;
  }
  async function openMenu(e) {
    if (e && e.isTrusted === false) return;
    if (menu) return closeMenu();
    menu = el('div', 'position:absolute;left:0;bottom:calc(100% + 6px);min-width:240px;max-width:420px;max-height:70vh;overflow:auto;background:#24292f;color:#fff;border-radius:7px;padding:6px;box-shadow:0 3px 12px rgba(0,0,0,.45);font:12px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;');
    const m = menu;
    const rowCss = 'display:flex;align-items:center;gap:6px;padding:3px 4px;border-radius:4px;cursor:pointer;';
    const hover = (row) => { row.addEventListener('mouseenter', () => { row.style.background = 'rgba(255,255,255,.12)'; }); row.addEventListener('mouseleave', () => { row.style.background = ''; }); };
    const live = el('div', '');
    m.appendChild(live);
    const eSlot = el('div', '');  // «⚡ Подключить BrowserUI Elitra к <сайт>»: below the sessions
    m.appendChild(eSlot);
    shadow.appendChild(m);
    let shown = '';
    const fill = (d) => {  // (re)builds the lists from {org, sr}
      const sig = JSON.stringify(d);
      if (menu !== m || sig === shown) return;
      shown = sig;
      live.textContent = ''; eSlot.textContent = '';
      fillMenu(d.org, d.sr || { ok: false });
    };
    if (menuData) fill(menuData);
    fill(await fetchMenuData());
    function fillMenu(org, sr) {
    const origins = (org && Array.isArray(org.origins)) ? org.origins : [];
    if (origins.length) {
      live.appendChild(el('div', 'opacity:.7;padding:2px 4px 4px;', 'Подключить вкладку к открытой консоли:'));
      for (const o of origins) {
        const row = el('div', rowCss);
        row.title = [o.cwd, o.channel && 'канал: ' + o.channel, o.live ? 'активна' : 'не активна'].filter(Boolean).join('\n');
        const dot = el('span', 'flex:none;width:8px;height:8px;border-radius:50%;background:' + (o.live ? '#3fb950' : '#6e7681') + ';');
        if (o.live) { dot.className = 'cbdot'; dot.style.boxShadow = '0 0 6px 1px #3fb950'; }
        const name = el('span', 'flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' + (o.live ? '' : 'opacity:.6;'), clip(o.label || o.folder || o.name || o.id, 28) + (o.title ? ' · ' + clip(o.title, 44) : ''));
        hover(row);
        row.addEventListener('click', (ev) => { if (ev.isTrusted) connectOrigin(o); });
        row.append(dot, name);
        live.appendChild(row);
      }
    }
    }
  }
  // «Привязать» from the Elitra console (cb-connect, detail = JSON {id, label}): what connectOrigin does, without the
  // menu: share the tab, tell that session to check it, bind the tab to it. Answers with cb-connect-result {ok, tab}.
  // cb-unbind (the console's «Отвязать»): release the session, take the tab back; answers cb-unbind-result {ok}.
  // Page JS can fire these events too, so they are honoured only within 5 s of a real click / key press (a page cannot fake those).
  if (IS_TOP) {
    let lastTrusted = 0;
    for (const t of ['pointerdown', 'mousedown', 'click', 'keydown']) window.addEventListener(t, (e) => { if (e.isTrusted) lastTrusted = Date.now(); }, true);
    const gesture = () => Date.now() - lastTrusted < 5000 || !!(navigator.userActivation && navigator.userActivation.isActive);
    const answer = (o) => window.dispatchEvent(new CustomEvent('cb-connect-result', { detail: JSON.stringify(o) }));
    window.addEventListener('cb-connect', async (e) => {
      let d; try { d = JSON.parse(e.detail); } catch (_) { d = null; }
      if (!d || typeof d !== 'object') return answer({ ok: false, error: 'bad request' });
      const id = d.id == null ? '' : String(d.id);
      const main = id === '' || id === 'main';  // the main session: only share the tab, send nothing
      if (!gesture()) return answer({ ok: false, error: 'needs a click' });
      try {
        const ok = await bindTo(main ? '' : id, clip(String(d.label || ''), 60));
        answer({ ok, tab: S.tab });
      } catch (err) { answer({ ok: false, error: String((err && err.message) || err) }); }
    });
    const answerU = (o) => window.dispatchEvent(new CustomEvent('cb-unbind-result', { detail: JSON.stringify(o) }));
    window.addEventListener('cb-unbind', async () => {
      if (!gesture()) return answerU({ ok: false, error: 'needs a click' });
      try { await unbindTab(); answerU({ ok: true, tab: S.tab }); } catch (err) { answerU({ ok: false, error: String((err && err.message) || err) }); }
    });
  }
  // ------------------------------------------------------------------------------------------ one console for all tabs
  // What must be the same in every tab of the Elitra console (page script elitra-console) is kept here, in GM storage
  // (cbConsole), not in a site's localStorage: one value across all sites. Its window (place and size, open / closed,
  // full screen), the viewed session and project. Published on <html> as data-cb-console (JSON; the attribute is there =
  // this userscript keeps them); the console asks for a change with the window event cb-console-set (detail: JSON patch,
  // null deletes a key). A change made in another tab arrives through GM_addValueChangeListener.
  // Every key is per browser tab (where the console is: geo, open, full, min, mini; what it shows: proj, origin, originLabel,
  // term) except sharedKeys(): kept in the tab's data (t.view, S.view) and laid over the shared part of cbConsole. cbConsole
  // keeps the last value of every key = the last choice, which a new tab starts from (a tab opened from another one takes
  // its settings, see armChild). A change of cbConsole made in another tab never moves this tab's console.
  // (function declarations, no consts: publishState may run before this point of boot)
  // the only keys the tabs share live (they describe the sessions' terminals, not the place of the window); keys written
  // through prefs.set today: geo, open, full, min, mini, proj, origin, originLabel, term (per tab), tchat + order (shared)
  function sharedKeys() { return ['tchat', 'order']; }  // (a function: publishState may run before this point of boot)
  function perTab(k) { return !sharedKeys().includes(k); }
  function consolePrefs() { try { const v = GM_getValue('cbConsole', null); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (e) { return {}; } }
  function publishConsole() {
    const de = document.documentElement, v = JSON.stringify(Object.assign({}, ...sharedKeys().map((k) => { const c = consolePrefs(); return k in c ? { [k]: c[k] } : {}; }), S.view));  // the shared keys of cbConsole + this tab's own
    if (de.getAttribute('data-cb-console') !== v) de.setAttribute('data-cb-console', v);
  }
  if (IS_TOP) {
    window.addEventListener('cb-console-set', (e) => {
      let p; try { p = JSON.parse(e.detail); } catch (_) { return; }
      if (!p || typeof p !== 'object' || Array.isArray(p)) return;
      const cur = consolePrefs(), next = Object.assign({}, cur);
      for (const [k, v] of Object.entries(p)) if (/^[a-zA-Z]{1,24}$/.test(k)) { if (v === null) delete next[k]; else next[k] = v; }
      const sig = JSON.stringify(next);
      if (sig.length > 4000) return;
      if (sig !== JSON.stringify(cur)) GM_setValue('cbConsole', next);
      if (Object.keys(p).some(perTab)) {
        for (const k of Object.keys(p)) if (perTab(k)) { if (p[k] === null) delete S.view[k]; else S.view[k] = p[k]; }
        const view = Object.assign({}, S.view);
        getTab().then((t) => { t.view = view; GM_saveTab(t); });
      }
      publishConsole();
    });
    try { GM_addValueChangeListener('cbConsole', () => publishConsole()); } catch (e) { /* older Tampermonkey: the next page load */ }
  }
  if (IS_TOP) {
    document.addEventListener('keydown', (e) => {  // Alt+Shift+C: open Claude in the last folder
      if (e.isTrusted && e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyC') { e.preventDefault(); e.stopPropagation(); quickLaunch(); }
    }, true);
    document.addEventListener('mousedown', (e) => { if (menu && !ours(e)) closeMenu(); }, true);
  }

  // frames: share state comes from the top page (and from GM_getTab where Tampermonkey shares it with frames)
  let frameWanted = false;
  const frameUseful = () => window.innerWidth * window.innerHeight >= 30000 &&
    !!document.querySelector('input:not([type=hidden]),textarea,select,button,[contenteditable=""],[contenteditable=true]');
  async function frameState(tab, shared) {
    if (IS_TOP || !tab) return;
    frameWanted = shared; S.tab = tab;
    if (!shared) { if (S.shared) stopShared(); return; }
    while (frameWanted && !S.shared) {  // only frames with a form talk to the bridge (not ads, not trackers)
      if (frameUseful()) { startShared('frame'); return; }
      await sleep(2000);
    }
  }
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || d.cbBridge !== 1) return;
    if (IS_TOP && d.kind === 'hello' && e.source) e.source.postMessage({ cbBridge: 1, kind: 'state', tab: S.tab, shared: S.shared, key: MEDIA_KEY }, '*');
    if (!IS_TOP && d.kind === 'state' && (e.source === window.parent || e.source === window.top)) { if (d.key) parentKey = d.key; frameState(d.tab, !!d.shared); }
    if (!IS_TOP && d.kind === 'media' && parentKey && d.key === parentKey && e.source === window.parent) mediaOp(d);
    // right Ctrl pressed alone inside one of this page's frames (below): the console toggles as if it were pressed here
    if (IS_TOP && d.kind === 'console-key' && e.source && e.source !== window && ownFrame(e.source)) {
      try { document.dispatchEvent(new Event('elitra-console-toggle')); } catch (_) { /* ignore */ }
    }
  });
  function ownFrame(w) {  // a window nested (at any depth) in this top page
    try { for (let i = 0; w && i < 12; i++) { if (w === window) return true; if (w === w.parent) return false; w = w.parent; } } catch (_) { /* ignore */ }
    return false;
  }
  // Right Ctrl alone shows / hides the console WHATEVER has the focus (asked 2026-12-11), also when the focus is inside an iframe
  // (a video player, …), where the top page never sees the keys: frames tell the top page (kind 'console-key'). A key pressed in
  // between (Ctrl+C, …) or a mouse button cancels it, like the console's own handler (browser/mount.js).
  if (!IS_TOP) {
    let solo = false;
    window.addEventListener('keydown', (e) => {
      if (e.code === 'ControlRight' && !e.repeat) solo = !(e.shiftKey || e.metaKey || e.altKey);
      else if (!e.repeat) solo = false;
    }, true);
    window.addEventListener('pointerdown', () => { solo = false; }, true);
    window.addEventListener('blur', () => { solo = false; });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'ControlRight' && solo) { try { window.top.postMessage({ cbBridge: 1, kind: 'console-key' }, '*'); } catch (_) { /* ignore */ } }
      solo = false;
    }, true);
  }
  // a page script of the top page drives the media player in this frame (panel.frame): only frames with a <video>
  let parentKey = '';
  function mediaOp(d) {
    const answer = (o) => { try { window.parent.postMessage(Object.assign({ cbBridge: 1, kind: 'media-r', key: d.key, rid: d.rid }, o), '*'); } catch (_) { /* ignore */ } };
    const vids = [...document.querySelectorAll('video')];
    if (!vids.length) return answer({ error: 'no video in this frame' });
    const v = vids.map((x) => [x, x.getBoundingClientRect()]).sort((a, b) => (b[1].width * b[1].height) - (a[1].width * a[1].height))[0][0];
    const vis = (x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const press = (x) => x.click();  // a plain click: extra synthetic mouse/pointer events close some players' menus first
    try {
      const a = d.arg;
      switch (d.op) {
        case 'state': return answer({ r: { t: v.currentTime, d: isFinite(v.duration) ? v.duration : 0, paused: v.paused, vol: v.volume, muted: v.muted, rate: v.playbackRate } });
        case 'play': v.play().then(() => answer({ r: true }), (err) => answer({ error: String(err && err.message || err) })); return;
        case 'pause': v.pause(); return answer({ r: true });
        case 'seek': v.currentTime = Math.max(0, Number(a) || 0); return answer({ r: true });
        case 'volume': v.volume = Math.min(1, Math.max(0, Number(a))); if (v.volume > 0) v.muted = false; return answer({ r: true });
        case 'rate': v.playbackRate = Number(a) || 1; return answer({ r: true });
        case 'ui': {  // arg true: hide the player's own controls (only the video, subtitles and ad / resume prompts stay)
          let st = document.getElementById('cb-elx-ui');
          if (!a) { if (st) st.remove(); clearInterval(mediaOp.keepT); return answer({ r: false }); }
          if (!st) { st = document.createElement('style'); st.id = 'cb-elx-ui'; (document.head || document.documentElement).appendChild(st); }
          st.textContent = 'body *{visibility:hidden !important}video,[data-cb-keep],[data-cb-keep] *{visibility:visible !important}';
          // kept: subtitle boxes (a class token like plyr__captions, subtitles_x1, pjs-subtitle — not a modifier like
          // player--captions-active on the player's root) and skip / resume / ad prompts
          const SUBS = /^(?:[\w-]*__)?(?:captions?|subtitles?|subs?)(?:[_-]?(?:text|line|cue|container|wrap|box|window)?)(?:_[\w]{2,8})?$/i;
          const keep = () => {
            for (const x of document.querySelectorAll('[class]')) {
              const cl = typeof x.className === 'string' ? x.className : '';
              if (cl && cl.split(/\s+/).some((t) => SUBS.test(t) && !/--/.test(t))) x.setAttribute('data-cb-keep', '');
            }
            for (const x of document.querySelectorAll('button,a,[role=button],div,span')) {
              if (x.children.length > 3) continue;
              if (/пропуст|skip|продолжить|реклам|continue/i.test(x.textContent || '') && (x.textContent || '').length < 60) (x.closest('button,a,[role=button]') || x).setAttribute('data-cb-keep', '');
            }
          };
          keep(); clearInterval(mediaOp.keepT); mediaOp.keepT = setInterval(keep, 1500);
          return answer({ r: true });
        }
        case 'subs': {  // the player's subtitle menu: the item «Откл / Отключить / Выкл / Off» and its siblings.
          // arg null: list them; a number: press that item
          const off = [...document.querySelectorAll('button,[role=menuitemradio],[role=menuitem],li,div,span')]
            .filter((x) => x.children.length <= 2 && /^(откл(ючить|ючены)?|выкл(ючить)?|off|нет|без субтитров)$/i.test((x.textContent || '').trim()));
          let items = [];
          for (const o of off) {
            const it = o.closest('button,[role=menuitemradio],[role=menuitem],li') || o;
            const sib = [...it.parentElement.children].filter((y) => (y.textContent || '').trim() && y.tagName === it.tagName);
            if (sib.length > items.length) items = sib;
          }
          if (a === null || a === undefined) {
            return answer({ r: items.map((y) => ({ text: (y.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60),
              on: y.getAttribute('aria-checked') === 'true' || /(^|[\s_-])(active|selected|checked|current|is-active)/i.test(String(y.className || '')) })) });
          }
          const y = items[Number(a)]; if (!y) return answer({ error: 'no such subtitle item' });
          y.click(); return answer({ r: true });
        }
        case 'color': {  // the mean colour of the current frame (0..1 sRGB) and its luma: scene lighting that follows the film
          const c = mediaOp.cv || (mediaOp.cv = document.createElement('canvas')); c.width = 32; c.height = 18;
          const g = mediaOp.cg || (mediaOp.cg = c.getContext('2d', { willReadFrequently: true }));
          if (!v.videoWidth) return answer({ r: null });
          g.drawImage(v, 0, 0, 32, 18);
          const px = g.getImageData(0, 0, 32, 18).data; let r = 0, gg = 0, b = 0, hi = 0;
          for (let i = 0; i < px.length; i += 4) { r += px[i]; gg += px[i + 1]; b += px[i + 2]; hi = Math.max(hi, px[i] + px[i + 1] + px[i + 2]); }
          const n = px.length / 4 * 255;
          // a.grid: also the frame itself, 16x9 RGB bytes (2x2 means of the 32x18 sample) - a scene can show it in reflections
          let grid;
          if (a && a.grid) { grid = new Array(16 * 9 * 3);
            for (let y = 0; y < 9; y++) for (let x = 0; x < 16; x++) for (let k = 0; k < 3; k++) {
              const at = (yy, xx) => px[(yy * 32 + xx) * 4 + k];
              grid[(y * 16 + x) * 3 + k] = (at(2 * y, 2 * x) + at(2 * y, 2 * x + 1) + at(2 * y + 1, 2 * x) + at(2 * y + 1, 2 * x + 1)) >> 2; } }
          return answer({ r: { rgb: [r / n, gg / n, b / n], luma: (0.2126 * r + 0.7152 * gg + 0.0722 * b) / n, peak: hi / 765, grid } });
        }
        case 'list': {  // arg: css, or {sel, group}: items matching sel, g = index of their closest `group` ancestor
          const q = typeof a === 'string' ? { sel: a } : (a || {});
          const groups = q.group ? [...document.querySelectorAll(String(q.group))] : [];
          return answer({ r: [...document.querySelectorAll(String(q.sel))].slice(0, 400).map((x) => ({
            text: (x.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80),
            cls: String(x.className && x.className.baseVal !== undefined ? x.className.baseVal : x.className || ''), vis: vis(x),
            on: x.getAttribute('aria-checked') === 'true' || x.getAttribute('aria-selected') === 'true' || x.getAttribute('aria-pressed') === 'true',
            g: q.group ? groups.indexOf(x.closest(String(q.group))) : -1 })) });
        }
        case 'click': {  // arg: {sel, i} or {sel, text}, optionally {group, g} to look only inside the g-th group
          const q = a || {};
          const scope = q.group ? [...document.querySelectorAll(String(q.group))][Number(q.g) || 0] : document;
          if (!scope) return answer({ error: 'no such group' });
          const all = [...scope.querySelectorAll(String(q.sel))];
          const x = q.text != null ? all.find((y) => (y.textContent || '').trim().replace(/\s+/g, ' ') === String(q.text)) : all[Number(q.i) || 0];
          if (!x) return answer({ error: 'nothing to click' });
          press(x); return answer({ r: true });
        }
        default: return answer({ error: 'unknown op ' + d.op });
      }
    } catch (err) { answer({ error: String(err && err.message || err) }); }
  }

  // ------------------------------------------------------------------------------------------ badge (top page only)
  let host = null, sHost = null, box = null, shadow = null;
  const COLORS = { off: '#57606a', online: '#1a7f37', busy: '#9a6700', offline: '#cf222e', connecting: '#57606a' };
  const TEXTS = { online: 'Elitra: вкладка подключена', busy: 'Elitra: выполняю', offline: 'Elitra: сервер выключен', connecting: 'Elitra: подключаюсь…' };
  function setStatus(state, extra) {
    S.status = state; S.extra = extra || '';
    render();
  }
  function el(tag, css, text) { const e = document.createElement(tag); e.style.cssText = css; if (text) e.textContent = text; return e; }
  const STATUS_COLORS = { running: '#2da44e', ok: '#2da44e', on: '#2da44e', up: '#2da44e', starting: '#d4a72c', busy: '#d4a72c',
    stopped: '#8c959f', off: '#8c959f', idle: '#8c959f', failed: '#cf222e', error: '#cf222e', down: '#cf222e' };
  const fill = (text, vals) => String(text).replace(/\{(\w+)\}/g, (_, k) => (vals[k] === undefined ? '' : (typeof vals[k] === 'number' ? Math.round(vals[k] * 100) / 100 : vals[k])));
  // themed: the group sits in a page's own panel (data-cb-scripts-dock): it takes the panel's text colour and draws
  // its borders with currentColor, on a transparent background; else it is white on the badge's dark buttons.
  let themed = false;
  const LINE = () => (themed ? 'currentColor' : 'rgba(255,255,255,.5)');
  const clickOn = (e, fn) => e.addEventListener('click', (ev) => { ev.stopPropagation(); if (ev.isTrusted) fn(); });
  const shownNow = (w, running) => !((w.when === 'running' && !running) || (w.when === 'stopped' && running));
  function widgetEl(s, w, vals, running, css) {  // one widget of a page script (the badge look; inline styles), null = unknown type
    let e = null;
    const click = clickOn;
    const label = w.label === undefined ? '' : fill(w.label, vals);
    switch (w.type) {
      case 'mode': {  // segmented: name | выкл | вкл | авто
        const mode = modeOf(s);
        e = el('span', 'display:inline-flex;align-items:center;border:1px solid ' + LINE() + ';border-radius:5px;overflow:hidden;');
        e.appendChild(el('span', 'padding:1px 7px;white-space:nowrap;' + (themed ? '' : 'background:rgba(0,0,0,.25);'), clip(label || s.name, 22)));
        for (const [m, text, tip, on] of [
          ['off', 'выкл', 'Остановить и не запускать при загрузке', '#57606a'],
          ['on', 'вкл', 'Запустить только на этой странице', '#0969da'],
          ['auto', 'авто', 'Запускать при каждой загрузке: ' + (s.match || []).join(', '), '#1a7f37'],
        ]) {
          const b = el('button', 'font:inherit;border:0;border-left:1px solid ' + LINE() + ';padding:1px 7px;cursor:pointer;' +
            (mode === m ? 'color:#fff;background:' + on + ';font-weight:600;' : (themed ? 'color:inherit;background:transparent;' : 'color:#fff;background:rgba(0,0,0,.15);opacity:.8;')), text);
          b.title = tip;
          click(b, () => { if (modeOf(s) !== m) setMode(s, m); });
          e.appendChild(b);
        }
        break;
      }
      case 'run':
        e = el('button', css, (running ? '■ ' : '▶ ') + clip(label || s.name, 22));
        e.title = running ? `Остановить «${s.name}»` : `Запустить «${s.name}» на этой странице`;
        click(e, () => doAction(s, 'toggle'));
        break;
      case 'auto':
        e = el('button', css + (s.auto ? 'background:#1a7f37;color:#fff;' : ''), (label || 'авто') + (s.auto ? ' ✓' : ''));
        e.title = (s.auto ? 'Запускается сам при каждой загрузке: ' : 'Запускать сам при каждой загрузке: ') + (s.match || []).join(', ') + '. Клик: ' + (s.auto ? 'выключить' : 'включить');
        click(e, () => doAction(s, 'auto'));
        break;
      case 'button':
        e = el('button', css, label || w.do);
        click(e, () => doAction(s, w.do));
        break;
      case 'toggle': {
        const on = !!vals[w.value];
        e = el('button', css + (on ? 'background:#1a7f37;color:#fff;' : ''), (label || w.value) + (on ? ' ✓' : ''));
        click(e, () => setSetting(s, w.value, !on));
        break;
      }
      case 'slider': {
        e = el('label', 'display:inline-flex;align-items:center;gap:4px;cursor:pointer;');
        const out = el('span', 'min-width:2.2em;text-align:right;font-variant-numeric:tabular-nums;');
        const r = document.createElement('input');
        r.type = 'range';
        r.min = w.min ?? 0; r.max = w.max ?? 100; r.step = w.step ?? 1;
        r.value = vals[w.value] ?? w.min ?? 0;
        r.style.cssText = `width:${w.width || 80}px;margin:0;accent-color:${themed ? 'currentColor' : '#fff'};cursor:pointer;`;
        const show = () => { out.textContent = r.value + (w.unit || ''); };
        show();
        r.addEventListener('pointerdown', () => { S.holdRender = true; });
        const release = () => { if (S.holdRender) { S.holdRender = false; if (S.renderPending) { S.renderPending = false; render(); } } };
        r.addEventListener('pointerup', release);
        r.addEventListener('change', release);
        r.addEventListener('input', (ev) => { if (!ev.isTrusted) return; show(); setSetting(s, w.value, Number(r.value), true); });
        if (label) e.appendChild(el('span', '', label));
        e.append(r, out);
        break;
      }
      case 'select': {
        e = el('label', 'display:inline-flex;align-items:center;gap:4px;');
        const sel = el('select', 'font:inherit;border-radius:5px;padding:0 3px;border:1px solid ' + LINE() + ';' + (themed ? 'color:inherit;background:transparent;' : 'color:#fff;background:rgba(0,0,0,.35);'));
        for (const o of w.options) {
          const opt = document.createElement('option');
          const v = typeof o === 'object' ? o.value : o;
          opt.value = JSON.stringify(v); opt.textContent = typeof o === 'object' ? (o.label ?? String(v)) : String(v);
          opt.style.cssText = 'color:#000;';
          if (JSON.stringify(vals[w.value]) === opt.value) opt.selected = true;
          sel.appendChild(opt);
        }
        sel.addEventListener('change', (ev) => { if (ev.isTrusted) setSetting(s, w.value, JSON.parse(sel.value)); });
        if (label) e.appendChild(el('span', '', label));
        e.appendChild(sel);
        break;
      }
      case 'text':
        e = el('span', 'white-space:nowrap;', clip(fill(w.text, vals), 80));
        break;
      case 'status': {
        const st = String(vals[w.value] ?? '');
        e = el('span', 'display:inline-flex;align-items:center;gap:4px;white-space:nowrap;');
        e.append(el('span', `width:8px;height:8px;border-radius:50%;background:${STATUS_COLORS[st.toLowerCase()] || '#8c959f'};box-shadow:0 0 0 1px ${themed ? 'currentColor' : 'rgba(255,255,255,.6)'};`));
        if (label || st) e.append(el('span', '', label || st));
        if (!w.tooltip) e.title = st;
        break;
      }
      case 'slot':
        e = document.createElement('slot');
        e.name = 'cb-' + s.id + '-' + w.name;
        break;
      case 'separator':
        e = el('span', 'width:1px;align-self:stretch;background:' + LINE() + ';margin:1px 2px;');
        break;
      default:
        return null;
    }
    if (e && w.tooltip) e.title = fill(w.tooltip, vals);
    return e;
  }
  // a script's own state next to its widgets: a spinner while its setup runs, a red dot (the error as tooltip) after a failure
  function stateMark(s) {
    const st = PS.state[s.id];
    if (st !== 'starting' && st !== 'error') return null;
    const e = el('span', 'display:inline-block;flex:none;width:9px;height:9px;border-radius:50%;box-sizing:border-box;' + (st === 'starting'
      ? 'border:2px solid currentColor;border-right-color:transparent;' : 'background:#cf222e;box-shadow:0 0 0 1px rgba(255,255,255,.6);'));
    e.setAttribute('data-cb-state', st);
    e.title = st === 'starting' ? `«${s.name}» запускается…` : `«${s.name}»: ошибка — ${PS.err[s.id] || ''}`;
    if (st === 'starting') try { e.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }], { duration: 800, iterations: Infinity }); } catch (err) { /* static */ }
    return e;
  }
  function scriptGroup(s, css) {  // the widgets of one page script, left to right (see widgetsOf)
    const running = isActive(s.id);
    const vals = Object.assign(scriptValues(s), PS.live[s.id] || {}, { name: s.name });
    const g = el('span', 'display:inline-flex;align-items:center;gap:4px;');
    g.title = s.name;
    const mark = stateMark(s);
    if (mark) g.appendChild(mark);
    for (const w of widgetsOf(s)) {
      if (!shownNow(w, running)) continue;
      const e = widgetEl(s, w, vals, running, css);
      if (e) g.appendChild(e);
    }
    return g;
  }
  // Self-update: the bridge serves the newest copy of this script. When its @version is newer than the one running
  // here, the badge shows «⬆ обновить мост»: it opens the install page (Tampermonkey takes over), then the button
  // turns into «↻ перезагрузить», since the new version runs only in pages loaded after the install.
  const MY_VERSION = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || '';
  const isNewer = (a, b) => {
    const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; }
    return false;
  };
  async function checkUpdate() {
    if (!MY_VERSION || document.visibilityState !== 'visible') return;
    const r = await api('GET', '/browser-elitra.user.js', null, 10000);
    const m = r && r.status === 200 && /@version\s+([\d.]+)/.exec(r.responseText || '');
    if (!m) return;  // bridge off: keep what we knew
    const v = isNewer(m[1], MY_VERSION) ? m[1] : '';
    if (v !== (S.update || '')) { S.update = v; S.updateOpened = false; render(); }
  }
  function updateBtn(css) {
    if (!S.update) return null;
    const b = el('button', css + 'background:#8250df;opacity:1;', S.updateOpened ? '↻ перезагрузить после установки'
      : '⬆ обновить Elitra ' + MY_VERSION + ' → ' + S.update);
    b.title = S.updateOpened ? 'Нажал «Обновить» в Tampermonkey? Перезагрузи страницу, чтобы заработала новая версия'
      : 'Откроется установка в Tampermonkey: там нажми «Обновить»';
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (!ev.isTrusted) return;
      if (S.updateOpened) { location.reload(); return; }
      GM_openInTab(API + '/browser-elitra.user.js', { active: true });
      S.updateOpened = true; render();
    });
    return b;
  }
  // The dock look (the console's ⋮ menu): real buttons, on/off switches and a segmented «выкл | вкл | авто», drawn by a
  // stylesheet in the dock's shadow root. Colours come from --cbd-* custom properties that the console's look sets on
  // .ec-dock (they inherit into the shadow tree), so every console theme restyles the dock; the fallbacks fit a dark panel.
  const DOCK_CSS = `
.cbd{display:flex;flex-direction:column;gap:8px;font:var(--cbd-font,12px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif);color:inherit}
.cbd-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.cbd-script{display:flex;flex-direction:column;align-items:flex-start;gap:6px;padding-top:8px;border-top:var(--cbd-sep,1px solid rgba(255,255,255,.12))}
.cbd-name{font-weight:600;white-space:normal;overflow-wrap:anywhere}
.cbd-btn,.cbd-sw,.cbd-seg button{font:inherit;margin:0;min-height:30px;padding:5px 11px;display:inline-flex;align-items:center;gap:7px;line-height:1.2;white-space:nowrap;cursor:pointer;
 color:var(--cbd-btn-fg,inherit);background:var(--cbd-btn-bg,linear-gradient(180deg,rgba(255,255,255,.11),rgba(255,255,255,.05)));border:var(--cbd-btn-border,1px solid rgba(255,255,255,.24));
 border-radius:var(--cbd-radius,7px);box-shadow:var(--cbd-btn-shadow,0 1px 2px rgba(0,0,0,.35));transition:background-color .12s,border-color .12s,box-shadow .12s,transform .12s,color .12s}
.cbd-btn:hover:not(:disabled),.cbd-sw:hover:not(:disabled){background:var(--cbd-hover-bg,rgba(122,162,247,.2));border-color:var(--cbd-hover-line,#7aa2f7);box-shadow:var(--cbd-hover-shadow,0 3px 10px rgba(0,0,0,.4));transform:var(--cbd-lift,translateY(-1px))}
.cbd-btn:active:not(:disabled),.cbd-sw:active:not(:disabled){background:var(--cbd-active-bg,rgba(122,162,247,.1));box-shadow:var(--cbd-active-shadow,inset 0 2px 5px rgba(0,0,0,.5));transform:var(--cbd-press,translateY(1px))}
.cbd :focus-visible{outline:2px solid var(--cbd-focus,#7aa2f7);outline-offset:2px}
.cbd-btn.on,.cbd-btn.primary{background:var(--cbd-on-bg,#4c7bd9);color:var(--cbd-on-fg,#fff);border-color:var(--cbd-on-line,#9bb8fa);font-weight:600}
.cbd-btn.on:hover:not(:disabled),.cbd-btn.primary:hover:not(:disabled){background:var(--cbd-on-hover-bg,#5f8ae6);color:var(--cbd-on-fg,#fff)}
.cbd-btn.update{background:#8250df;color:#fff;border-color:#8250df}
.cbd-tr{flex:none;position:relative;width:30px;height:17px;border-radius:var(--cbd-sw-radius,9px);background:var(--cbd-sw-off,rgba(255,255,255,.16));box-shadow:inset 0 0 0 1px var(--cbd-sw-line,rgba(255,255,255,.35));transition:background-color .12s}
.cbd-tr::after{content:"";position:absolute;top:2px;left:2px;width:13px;height:13px;border-radius:var(--cbd-knob-radius,50%);background:var(--cbd-knob,#fff);box-shadow:0 1px 2px rgba(0,0,0,.45);transition:transform .12s}
.cbd-sw[aria-pressed="true"] .cbd-tr{background:var(--cbd-sw-on,#2ea043)}
.cbd-sw[aria-pressed="true"] .cbd-tr::after{transform:translateX(13px)}
.cbd-st{font-size:.9em;font-weight:700;padding:0 7px;line-height:16px;border-radius:var(--cbd-pill-radius,999px);background:var(--cbd-chip-bg,rgba(255,255,255,.1))}
.cbd-sw[aria-pressed="true"] .cbd-st{background:var(--cbd-sw-on,#2ea043);color:#fff}
.cbd-seg{display:inline-flex;border:var(--cbd-btn-border,1px solid rgba(255,255,255,.24));border-radius:var(--cbd-radius,7px);overflow:hidden;box-shadow:var(--cbd-btn-shadow,0 1px 2px rgba(0,0,0,.35))}
.cbd-seg button{border:0;border-radius:0;box-shadow:var(--cbd-seg-shadow,none);min-width:58px;justify-content:center}
.cbd-seg button+button{border-left:var(--cbd-btn-border,1px solid rgba(255,255,255,.24))}
.cbd-seg button:hover:not(.on){background:var(--cbd-hover-bg,rgba(122,162,247,.2))}
.cbd-seg button:active:not(.on){background:var(--cbd-active-bg,rgba(122,162,247,.1));box-shadow:var(--cbd-active-shadow,inset 0 2px 5px rgba(0,0,0,.5))}
.cbd-seg button.on{background:var(--cbd-on-bg,#4c7bd9);color:var(--cbd-on-fg,#fff);font-weight:700;cursor:default;box-shadow:var(--cbd-seg-on-shadow,none)}
.cbd-dot{flex:none;width:10px;height:10px;border-radius:50%;box-shadow:0 0 0 2px var(--cbd-chip-bg,rgba(255,255,255,.1))}
.cbd-chip{font-family:ui-monospace,Consolas,monospace;padding:5px 9px;line-height:1.2;border-radius:var(--cbd-radius,7px);background:var(--cbd-chip-bg,rgba(255,255,255,.1));border:1px dashed var(--cbd-chip-line,rgba(255,255,255,.3));cursor:copy}
.cbd-chip:hover{border-style:solid}
.cbd-note{padding:4px 9px;border-radius:var(--cbd-radius,7px);background:var(--cbd-chip-bg,rgba(255,255,255,.1))}
@media (prefers-reduced-motion:reduce){.cbd *,.cbd *::after{transition:none!important}.cbd-btn,.cbd-sw{transform:none!important}}`;
  function dEl(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function dBtn(cls, text, tip, fn) { const b = dEl('button', 'cbd-btn' + (cls ? ' ' + cls : ''), text); b.type = 'button'; if (tip) b.title = tip; clickOn(b, fn); return b; }
  function dSwitch(label, on, tip, fn) {  // an on/off switch: track + label + «вкл» / «выкл»
    const b = dEl('button', 'cbd-sw'); b.type = 'button';
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.append(dEl('span', 'cbd-tr'), dEl('span', '', label), dEl('span', 'cbd-st', on ? 'вкл' : 'выкл'));
    if (tip) b.title = tip;
    clickOn(b, fn);
    return b;
  }
  function dockGroup(s) {  // one page script in the dock: «name» + segmented mode, or its widgets as buttons / switches
    const running = isActive(s.id);
    const vals = Object.assign(scriptValues(s), PS.live[s.id] || {}, { name: s.name });
    const g = dEl('div', 'cbd-script');
    g.title = s.name;
    let row = null;
    const put = (e) => { if (!row) { row = dEl('div', 'cbd-row'); g.appendChild(row); } row.appendChild(e); };
    const mark = stateMark(s);
    if (mark) put(mark);
    for (const w of widgetsOf(s)) {
      if (!shownNow(w, running)) continue;
      const label = w.label === undefined ? '' : fill(w.label, vals);
      let e = null;
      if (w.type === 'mode') {
        g.appendChild(dEl('div', 'cbd-name', label || s.name));
        const seg = dEl('div', 'cbd-seg');
        seg.setAttribute('role', 'group');
        seg.setAttribute('aria-label', label || s.name);
        const mode = modeOf(s);
        for (const [m, text, tip] of [['off', 'выкл', 'Остановить и не запускать при загрузке'], ['on', 'вкл', 'Запустить только на этой странице'],
          ['auto', 'авто', 'Запускать при каждой загрузке: ' + (s.match || []).join(', ')]]) {
          const b = dEl('button', mode === m ? 'on' : '', text); b.type = 'button'; b.title = tip;
          b.setAttribute('aria-pressed', mode === m ? 'true' : 'false');
          clickOn(b, () => { if (modeOf(s) !== m) setMode(s, m); });
          seg.appendChild(b);
        }
        g.appendChild(seg);
        row = null;
        continue;
      }
      if (w.type === 'separator') continue;  // the dock lays rows out itself: no stray bars
      if (w.type === 'run') {
        e = dBtn(running ? 'on' : '', (running ? '■ ' : '▶ ') + (label || s.name), running ? `Остановить «${s.name}»` : `Запустить «${s.name}» на этой странице`, () => doAction(s, 'toggle'));
      } else if (w.type === 'auto') {
        e = dSwitch(label || 'авто', !!s.auto, (s.auto ? 'Запускается сам при каждой загрузке: ' : 'Запускать сам при каждой загрузке: ') + (s.match || []).join(', ') + '. Клик: ' + (s.auto ? 'выключить' : 'включить'), () => doAction(s, 'auto'));
      } else if (w.type === 'button') {
        e = dBtn('', label || w.do, '', () => doAction(s, w.do));
      } else if (w.type === 'toggle') {
        const on = !!vals[w.value];
        e = dSwitch(label || w.value, on, '', () => setSetting(s, w.value, !on));
      } else {
        themed = true;
        e = widgetEl(s, w, vals, running, '');
        themed = false;
        if (!e) continue;
      }
      if (w.tooltip) e.title = fill(w.tooltip, vals);
      put(e);
    }
    return g;
  }
  // One dock for everything. The Elitra console (on every site) renders an element [data-cb-badge-dock] in its ⋮ menu
  // ([data-cb-scripts-dock] is the same, kept for compatibility). While it exists, everything the badge has goes into
  // it (share / «Забрать», the tab id, «⬆ обновить мост», notes, the controls of the other page scripts) and the
  // bottom-left badge is hidden. Without a dock (the console failed: CSP, error) the badge shows as before: the user is
  // never locked out. «Without» = no dock for FALLBACK_MS since the page booted or the dock last went away.
  // The old [data-cb-dock] (whole badge moved into the page) is ignored.
  const FLOAT_CSS = 'all:initial;position:fixed;left:8px;bottom:8px;z-index:2147483647;';
  const FALLBACK_MS = 4000;
  const BOOT_AT = Date.now();
  let sBox = null, lastDock = null, lastDockAt = 0, badgeOn = null;
  const scriptsDock = () => { const d = document.querySelector('[data-cb-badge-dock],[data-cb-scripts-dock]'); return d && d.isConnected ? d : null; };
  const badgeWanted = () => !scriptsDock() && Date.now() - Math.max(BOOT_AT, lastDockAt) > FALLBACK_MS;
  function syncDock() {  // re-render when the dock appears, goes or is replaced, or the fallback time is up
    if (!host) return;
    const d = scriptsDock();
    if (d) lastDockAt = Date.now();
    if (host.parentNode !== document.documentElement) document.documentElement.appendChild(host);
    if (d !== lastDock || (sHost && !sHost.isConnected) || badgeWanted() !== badgeOn) render();
  }
  function ensureScriptsHost(dock) {
    if (!dock) { if (sHost) { for (const c of [...sHost.children]) host.appendChild(c); sHost.remove(); sHost = null; sBox = null; } return null; }
    if (!sHost) {
      sHost = document.createElement('div');
      sHost.setAttribute('data-cb-scripts', '');  // page scripts put their panel.slot() elements here when it exists
      sHost.style.cssText = 'all:initial;display:block;color:inherit;font:inherit;';
      const root = sHost.attachShadow({ mode: 'closed' });
      let st = null;
      try { st = GM_addElement(root, 'style', { textContent: DOCK_CSS }); } catch (e) { st = null; }  // GM_addElement: not blocked by a page's CSP
      if (!st || st.parentNode !== root) { st = document.createElement('style'); st.textContent = DOCK_CSS; root.appendChild(st); }
      sBox = dEl('div', 'cbd');
      root.appendChild(sBox);
    }
    if (sHost.parentNode !== dock) dock.appendChild(sHost);
    return sHost;
  }
  const BADGE_STYLE = '@keyframes cbpulse{0%,100%{opacity:1}50%{opacity:.45}}.cbdot{animation:cbpulse 2s ease-in-out infinite}@media (prefers-reduced-motion:reduce){.cbdot{animation:none}}';
  function publishState() {  // the console shows the tab id and the share state: live attributes on <html>
    const de = document.documentElement;
    const t = S.tab || '', sh = S.shared ? '1' : '0';
    if (de.getAttribute('data-cb-tab') !== t) de.setAttribute('data-cb-tab', t);
    if (de.getAttribute('data-cb-shared') !== sh) de.setAttribute('data-cb-shared', sh);
    const b = S.bind ? JSON.stringify(S.bind) : null;
    if (b === null) { if (de.hasAttribute('data-cb-bind')) de.removeAttribute('data-cb-bind'); } else if (de.getAttribute('data-cb-bind') !== b) de.setAttribute('data-cb-bind', b);
    publishConsole();
  }
  function render() {
    if (!IS_TOP || !document.documentElement) return;
    try { syncEarlyCss(isActive); } catch (e) { /* the badge renders anyway */ }  // the early style follows «авто» / running
    try { publishState(); } catch (e) { /* ignore */ }
    if (S.holdRender) { S.renderPending = true; return; }  // a slider is being dragged: do not rebuild under it
    if (!host) {
      host = document.createElement('div');
      host.setAttribute('data-cb-badge', '');  // page scripts put their panel.slot() elements here (shown in <slot>s)
      host.style.cssText = FLOAT_CSS;
      const root = host.attachShadow({ mode: 'closed' });
      const st = document.createElement('style'); st.textContent = BADGE_STYLE; root.appendChild(st);
      shadow = el('div', 'position:relative;');
      box = el('div', 'display:flex;flex-wrap:wrap;align-items:center;gap:4px;font:11px/1.3 system-ui,-apple-system,Segoe UI,sans-serif;color:#fff;');
      shadow.appendChild(box);
      root.appendChild(shadow);
    }
    if (host.parentNode !== document.documentElement) document.documentElement.appendChild(host);
    lastDock = scriptsDock();
    if (lastDock) lastDockAt = Date.now();
    ensureScriptsHost(lastDock);
    badgeOn = badgeWanted();
    const css0 = FLOAT_CSS + (badgeOn ? '' : 'display:none;');
    if (host.getAttribute('data-cb-css') !== css0) { host.style.cssText = css0; host.setAttribute('data-cb-css', css0); }
    if (!badgeOn && menu) closeMenu();
    // slotted elements of page scripts follow whichever host shows their group
    const slotTarget = (c) => ((c.getAttribute('slot') || '').startsWith('cb-' + ELITRA_ID + '-') ? host : (sHost || host));
    for (const h of [host, sHost]) {
      if (h) for (const c of [...h.children]) if ((c.getAttribute('slot') || '').startsWith('cb-') && slotTarget(c) !== h) slotTarget(c).appendChild(c);
    }
    box.replaceChildren();
    const btnCss = 'white-space:nowrap;font:inherit;color:#fff;background:rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.5);border-radius:4px;padding:0 5px;cursor:pointer;';
    const consoleBtn = (css) => {
      const last = lastLauncher();
      const b = el('button', css, 'Консоль ▾');
      b.title = 'Подключить вкладку к открытой консоли Claude (BrowserUI Elitra) или открыть новую в папке' + (last ? ' (Alt+Shift+C: ' + last.label + ')' : '');
      b.addEventListener('click', openMenu);
      b.addEventListener('mouseenter', () => { fetchMenuData(); });
      return b;
    };
    // page scripts of this site: one group per script, its widgets (default: «▶ name» / «■ name» and «авто»);
    // the Elitra console has none (it is always on)
    const scriptBtns = (css) => { themed = false; return myScripts().filter((s) => s.id !== ELITRA_ID).map((s) => scriptGroup(s, css)); };
    const glowBtn = (css) => {
      const on = glowOn();
      const b = el('button', css + (on ? '' : 'opacity:.55;text-decoration:line-through;'), 'подсветка');
      b.title = 'Курсор Claude на странице (рамка у элемента, полёт к следующему, частица, пока он думает; у каждой сессии свой цвет): ' + (on ? 'включена' : 'выключена') + '. Клик: ' + (on ? 'выключить' : 'включить');
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (!ev.isTrusted) return;
        GM_setValue('cbGlow', !on); render();
      });
      return b;
    };
    const note = S.note ? el('span', 'background:#24292f;color:#fff;padding:1px 5px;border-radius:4px;', S.note) : null;
    const noteAct = S.note && S.noteAction;  // e.g. «открыть в окне терминала» after a failed «▸ Claude»
    if (note && noteAct) {
      const a = el('button', 'margin-left:6px;font:inherit;color:#fff;background:#57606a;border:1px solid rgba(255,255,255,.5);border-radius:4px;padding:0 5px;cursor:pointer;', noteAct.label);
      a.title = noteAct.tip || '';
      a.addEventListener('click', (ev) => { ev.stopPropagation(); if (ev.isTrusted) noteAct.fn(); });
      note.appendChild(a);
    }
    const state = `${TEXTS[S.status] || S.status}${S.extra ? ' · ' + S.extra : ''}`;
    const copyId = (ev) => {
      ev.stopPropagation();
      if (!ev.isTrusted) return;
      const done = () => flash('скопировано: ' + S.tab);
      try { navigator.clipboard.writeText(S.tab).then(done, () => flash('ID: ' + S.tab)); } catch (e) { flash('ID: ' + S.tab); }
    };
    if (sBox) {  // everything goes into the page's dock (the console's ⋮ menu), in the console's look (--cbd-* variables)
      sBox.replaceChildren();
      const row = dEl('div', 'cbd-row');
      if (!S.shared) {
        row.appendChild(dBtn('primary', 'Раздать вкладку', 'Claude увидит эту вкладку (переходы, клики, ввод; пароли скрыты) и сможет заполнять поля. Отправляешь всегда ты.', toggleShare));
      } else {
        const dot = dEl('span', 'cbd-dot');
        dot.style.background = COLORS[S.status] || '#57606a';
        dot.title = state;
        row.appendChild(dot);
        if (S.tab) {
          const id = dEl('span', 'cbd-chip', S.tab);
          id.title = state + '\nID этой вкладки для Claude. Клик: скопировать';
          id.addEventListener('click', copyId);
          row.appendChild(id);
        }
        row.appendChild(dBtn('', 'Забрать', 'Забрать доступ: Claude больше не видит эту вкладку', toggleShare));
        const on = glowOn();
        row.appendChild(dSwitch('подсветка', on, 'Курсор Claude на странице (рамка у элемента, полёт к следующему, частица, пока он думает; у каждой сессии свой цвет): ' + (on ? 'включена' : 'выключена') + '. Клик: ' + (on ? 'выключить' : 'включить'),
          () => { GM_setValue('cbGlow', !on); render(); }));
      }
      if (S.update) {
        const up = updateBtn('');
        if (up) { up.style.cssText = ''; up.className = 'cbd-btn update'; row.appendChild(up); }
      }
      if (S.note) row.appendChild(dEl('span', 'cbd-note', S.note));
      if (noteAct) row.appendChild(dBtn('', noteAct.label, noteAct.tip, noteAct.fn));
      sBox.appendChild(row);
      sBox.append(...myScripts().filter((s) => s.id !== ELITRA_ID).map((s) => dockGroup(s)));
    }
    if (sHost) return;  // the badge stays empty (and hidden) while the dock exists
    if (!S.shared) {
      const dim = btnCss + 'background:#57606a;opacity:.6;box-shadow:0 1px 3px rgba(0,0,0,.3);';
      const b = el('button', dim, 'Раздать вкладку');
      b.title = 'Claude увидит эту вкладку (переходы, клики, ввод; пароли скрыты) и сможет заполнять поля. Отправляешь всегда ты.';
      b.addEventListener('click', toggleShare);
      const groups = scriptBtns(btnCss + 'background:#57606a;box-shadow:0 1px 3px rgba(0,0,0,.3);');
      for (const g of groups) g.style.opacity = '.6';  // the group dims as a whole (sliders, slots too)
      const all = [b, consoleBtn(dim), ...groups];
      for (const x of all) {
        x.addEventListener('mouseenter', () => { for (const y of all) y.style.opacity = '1'; });
        x.addEventListener('mouseleave', () => { for (const y of all) y.style.opacity = '.6'; });
      }
      box.append(...all);
      const up = updateBtn(btnCss);
      if (up) box.appendChild(up);
      if (note) box.appendChild(note);
      return;
    }
    const pill = el('div', `display:flex;flex-wrap:wrap;align-items:center;gap:4px;background:${COLORS[S.status] || '#57606a'};padding:2px 4px 2px 6px;border-radius:5px;box-shadow:0 1px 4px rgba(0,0,0,.35);`);
    const dot = el('span', 'flex:none;width:7px;height:7px;border-radius:50%;background:#fff;opacity:' + (S.status === 'online' ? '1' : '.55') + ';');
    dot.title = state;
    pill.appendChild(dot);
    if (S.tab) {  // the tab id Claude knows this tab by («чекни вкладку t…»); click copies it
      const id = el('span', 'font-family:ui-monospace,Consolas,monospace;background:rgba(0,0,0,.22);padding:0 4px;border-radius:3px;cursor:copy;', S.tab);
      id.title = state + '\nID этой вкладки для Claude. Клик: скопировать';
      id.addEventListener('click', copyId);
      pill.appendChild(id);
    }
    const b = el('button', btnCss, 'Забрать');
    b.title = 'Забрать доступ: Claude больше не видит эту вкладку';
    b.addEventListener('click', toggleShare);
    pill.append(b, consoleBtn(btnCss), glowBtn(btnCss), ...scriptBtns(btnCss));
    box.appendChild(pill);
    const up = updateBtn(btnCss);
    if (up) box.appendChild(up);
    if (note) box.appendChild(note);
  }

  // ------------------------------------------------------------------------------------------ start
  // A page Chrome prerenders (Google's search warmup, speculation rules) runs in the same tab before it is shown:
  // it must not claim the tab or poll for it, so it starts only when it becomes the visible page
  const whenShown = (fn) => (document.prerendering ? document.addEventListener('prerenderingchange', fn, { once: true }) : fn());
  if (IS_TOP) whenShown(() => {
    setInterval(() => {  // keep the badge truthful and attached
      if (S.shared && S.status === 'online' && Date.now() - S.lastOk > 25000) setStatus('connecting', 'нет ответа от моста');
      else if (!host || !host.isConnected) render();
    }, 5000);
    setInterval(syncDock, 1000);  // the scripts go into a [data-cb-scripts-dock] that appeared, back out when it is gone
    checkUpdate();
    setInterval(checkUpdate, 120000);  // a newer script on the bridge shows «⬆ обновить мост» on the badge
    document.addEventListener('visibilitychange', checkUpdate);
    (async () => {
      const t = await getTab();
      const fresh = !t.id;  // the first page of this tab the script runs on
      if (fresh) { t.id = 't' + rand(); GM_saveTab(t); }
      S.tab = t.id;
      if (t.bind && !t.shared) { delete t.bind; GM_saveTab(t); }  // taken back in a way that left the binding behind
      S.bind = t.bind && typeof t.bind === 'object' ? { id: String(t.bind.id || ''), label: String(t.bind.label || '') } : null;
      let reason = 'load', from = '', inherited = false, childView = null;
      if (!t.shared) {  // a tab Claude opened with the "open" op shares itself
        const p = GM_getValue('cbOpenShare', null);
        if (p && Date.now() - p.at < 30000 && p.host === location.host) {
          GM_setValue('cbOpenShare', null);
          if (p.bind && typeof p.bind === 'object' && p.bind.id) { S.bind = t.bind = { id: String(p.bind.id), label: String(p.bind.label || '') }; inherited = true; }
          t.shared = true; GM_saveTab(t); reason = 'share';
        }
      }
      // a tab opened from a shared tab (see armChild). A tab Yarik opens himself (Ctrl+T, then a URL or bookmark)
      // has no referrer and the new-tab page in its history, so it does not take the token.
      if (!t.shared && fresh && (document.referrer || history.length === 1)) {
        const p = GM_getValue(CHILD_KEY, null);
        if (p && p.left > 0 && Date.now() - p.at < CHILD_TTL) {
          GM_setValue(CHILD_KEY, p.left > 1 ? Object.assign({}, p, { left: p.left - 1 }) : null);
          if (p.share !== false && p.bind && typeof p.bind === 'object' && p.bind.id) { S.bind = t.bind = { id: String(p.bind.id), label: String(p.bind.label || '') }; inherited = true; }
          if (p.view && typeof p.view === 'object') childView = p.view;
          if (p.share !== false) { t.shared = true; GM_saveTab(t); reason = 'child'; from = p.from || ''; }  // else: only the view
        }
      }
      // the console view of this tab: its own (t.view); a new tab takes its opener's (token) or the last choice (cbConsole)
      if (!t.view || typeof t.view !== 'object') {
        const last = consolePrefs(), v = {};
        for (const k of Object.keys(last)) if (perTab(k)) v[k] = last[k];
        t.view = Object.assign(v, childView || {}); GM_saveTab(t);
      }
      S.view = t.view;
      if (t.shared) startShared(reason, from); else render();  // render also sets data-cb-shared / data-cb-tab on <html>
      if (inherited) emit({ type: 'bind', session: S.bind.id, label: S.bind.label, url: location.href });  // its session watches it (tab_events)
      try { publishState(); } catch (e) { /* ignore */ }  // before any «авто» script (the console) starts
      // «авто» scripts run at once from the stored copy (no waiting for the bridge); the sync that follows applies
      // what changed on the server in place (reconcile)
      PS.autoDone = new Set();
      for (const s of myScripts()) if (s.auto) autoRun(s);
      syncIfChanged();
    })();
  }); else {
    getTab().then((t) => { if (t.shared && t.id && !S.shared) frameState(t.id, true); });
    try { window.top.postMessage({ cbBridge: 1, kind: 'hello' }, '*'); } catch (e) { /* ignore */ }
  }
  };
  const safeBoot = () => { try { boot(); } catch (e) { try { console.error('[browser-elitra] boot failed', e); } catch (_) { /* ignore */ } } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', safeBoot, { once: true }); else safeBoot();
})();
