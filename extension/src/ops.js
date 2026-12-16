import { IS_TOP, clip, sleep, squash } from './core.js';
import { hidden } from './away.js';
import { bg, kvGet, kvSet } from './rpc.js';
import { acIntoView, acNote, acReduced, acType, acTypes, actionGlow, glowHide, glowOn } from './cursor.js';
import { as_bool, find, findTarget, looksLikeSend, pickCombo, setEditable, setValue, snapshot, upload } from './dom.js';
import { hoverOp, hvAway } from './hover.js';
import { dragOp, keysOp, pressOp, realClick, uploadFiles, videoOp } from './real.js';
import { saveOp } from './save.js';
import { PS, addStyle, myScripts, scriptAction, syncScripts } from './scripts.js';

// probe {selectors: [css], props?: [css property], into?: css, script?: id}: for each selector the number of matches
// and, for the first one, rect [x, y, w, h] (viewport px), doc [x, y] (page px: a screenshot clip), shown (has a
// size, not display: none / visibility: hidden / opacity 0), inView, text (start), css {prop: value}; into: scroll
// that element into view first (when it is not fully in view); script: its state, error and last notes.
// Reads the DOM from the content script, so it needs no code in the page.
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

export async function run(cmd) {
  switch (cmd.op) {
    case 'snapshot': actionGlow(null, 'читаю страницу'); return snapshot();
    case 'text': {
      const tel = cmd.selector ? find(cmd.selector) : document.body;
      actionGlow(cmd.selector ? tel : null, cmd.selector ? 'читаю' : 'читаю страницу');
      return { url: location.href, title: document.title, text: tel.innerText.slice(0, Number(cmd.max) || 20000) };
    }
    case 'navigate': return { navigating: cmd.url };  // done after the result is sent, see execute()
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
      if (cmd.real !== undefined || cmd.x !== undefined || cmd.button || cmd.double || cmd.modifiers) return realClick(cmd);
      const el = findTarget(cmd.selector, cmd.text);
      // a plain click does not refuse send / submit buttons (Yarik, 2026-12-10): Claude presses them only when he explicitly asked to.
      // A click the model did not look at first (MCP `chain` / queued jobs send nosend) refuses them
      if (cmd.nosend && looksLikeSend(el)) throw new Error('refused: a send / submit button («' + clip(squash(el.innerText || el.value || el.getAttribute('aria-label') || ''), 60) + '»): a chain never sends; click it only when Yarik explicitly asked to send');
      if (glowOn() && !acReduced() && !hidden()) { actionGlow(el, 'клик'); await acIntoView(el, 'center'); }
      else { el.scrollIntoView({ block: 'center' }); actionGlow(el, 'клик'); }
      hvAway(el);  // the virtual mouse of an earlier hover leaves
      el.click();
      return { clicked: clip(squash(el.innerText || el.value || el.tagName), 80) };
    }
    case 'select': {
      const el = find(cmd.selector);
      actionGlow(el, 'выбор');
      hvAway(el);
      if (Array.isArray(cmd.values)) {  // <select multiple>
        if (!el.multiple) throw new Error('values: only for a <select multiple>, this one takes `text`');
        const want = cmd.values.map(String), miss = want.filter((v) => ![...el.options].some((o) => o.value === v || o.text.trim() === v));
        if (miss.length) throw new Error('option not found: ' + miss.join(', '));
        for (const o of el.options) o.selected = want.includes(o.value) || want.includes(o.text.trim());
        el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
        return { selected: [...el.selectedOptions].map((o) => o.text.trim()) };
      }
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
    case 'press': return pressOp(cmd);
    case 'keys': return keysOp(cmd);
    case 'drag': return dragOp(cmd);
    case 'video': return videoOp(cmd);
    case 'save': return saveOp(cmd);
    case 'upload': actionGlow(null, 'загружаю файл'); return cmd.paths ? uploadFiles(cmd) : upload(cmd.selector, cmd.path);
    case 'screenshot':  // the worker captures the tab and gives the picture to the bridge, which answers with the saved file
      if (!IS_TOP) throw new Error('screenshot: top page only');
      glowHide(true);  // the highlight is not part of the picture
      return bg('screenshot', { cid: cmd.id, fullPage: !!cmd.fullPage, clip: cmd.clip || null }).finally(() => glowHide(false));
    case 'ext_reload': return bg('reload');  // apply changed files of the extension without chrome://extensions
    case 'scroll': {
      if (cmd.dx !== undefined || cmd.dy !== undefined) {  // by pixels: the page, or the list that `selector` is (or is in)
        let box = cmd.selector ? find(cmd.selector) : document.scrollingElement || document.documentElement;
        if (cmd.selector) while (box.parentElement && !(/(auto|scroll)/.test(getComputedStyle(box).overflow) && (box.scrollHeight > box.clientHeight || box.scrollWidth > box.clientWidth))) box = box.parentElement;
        actionGlow(null, 'прокрутка');
        box.scrollBy({ left: Number(cmd.dx) || 0, top: Number(cmd.dy) || 0, behavior: 'instant' });
        await sleep(100);
        return { x: Math.round(box.scrollLeft), y: Math.round(box.scrollTop), bottom: box.scrollTop + box.clientHeight >= box.scrollHeight - 2 };
      }
      const sel = cmd.selector ? find(cmd.selector) : document.body; sel.scrollIntoView({ block: 'center' }); actionGlow(cmd.selector ? sel : null, 'прокрутка'); return { ok: true }; }
    case 'wait': await sleep(Math.min(Number(cmd.ms || 1000), 15000)); return { waited: Number(cmd.ms || 1000) };
    case 'eval': actionGlow(null, 'скрипт'); return { value: await bg('eval', { js: String(cmd.js) }) };  // in the page's own world
    case 'script': {  // run / stop a page script of this site ({script: id, action: run|stop}), see «page scripts»
      if (!IS_TOP) throw new Error('page scripts run in the top page only');
      await syncScripts();
      const sc = myScripts().find((s) => s.id === cmd.script);
      if (!sc) throw new Error(`no script ${cmd.script} for ${location.hostname}`);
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
      const all = { ...kvGet('css') };
      if (cmd.persist) { if (cmd.css) all[location.host] = cmd.css; else delete all[location.host]; await kvSet('css', all); }
      if (cmd.css) addStyle(cmd.css);
      return { host: location.host, saved: !!all[location.host] };
    }
    default: throw new Error('unknown op: ' + cmd.op);
  }
}
