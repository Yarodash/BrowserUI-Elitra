// BrowserUI-Elitra: own right-click menu, everywhere on the page (the console included).
// Right-click: what you pointed at, a prompt for Claude and the microphone. The browser's own menu: right-click
// again while this one is open, Shift+right-click, or the first item (then right-click once more: a page cannot
// open the browser's menu itself). An element can say what it is with data-ec-ctx="…" (tasks in the console do).
// The microphone is D:/claude_voice_record/dictate.py, run by server.py only while this menu polls it.
// Looks: .ecm* rules in web/console.css. Returns stop().
function elitraMenu(api) {
  const AUTO = 'elitra-autorec';
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  let ui = null, voice = null, bypassUntil = 0, toastEl = null, toastTimer = null;

  function describe(target) {
    const parts = [];
    const own = target.closest('[data-ec-ctx]');
    if (own) parts.push(own.getAttribute('data-ec-ctx'));
    const sel = String(getSelection() || '').trim().replace(/\s+/g, ' ');
    if (sel) parts.push('выделено: «' + clip(sel, 400) + '»');
    const a = target.closest('a[href]');
    if (a) parts.push('ссылка: ' + (clip((a.innerText || '').trim().replace(/\s+/g, ' '), 80) + ' ').trimStart() + a.href);
    const img = target.closest('img');
    if (img && img.src) parts.push('картинка: ' + (img.alt ? img.alt + ' ' : '') + img.src);
    if (!parts.length) {
      const t = target.closest('button, [role=button], summary, label, h1, h2, h3, h4, li, td, p, .ec-row') || target;
      const text = clip((t.innerText || t.textContent || '').trim().replace(/\s+/g, ' '), 160);
      parts.push('элемент <' + t.tagName.toLowerCase() + '>' + (text ? ' «' + text + '»' : ''));
    }
    return { short: parts[0], full: parts.join('\n') };
  }

  function toast(text) {
    if (!toastEl) toastEl = el('div', 'ecm-toast');
    toastEl.textContent = text;
    document.body.appendChild(toastEl);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.remove(), 2600);
  }

  // ---------------------------------------------------------------- open / close
  function open(e) {
    const ctx = describe(e.target);
    const menu = el('div', 'ecm');
    const native = el('button', 'ecm-item', '🖱  Меню браузера');
    native.appendChild(el('span', 'ecm-hint', 'ПКМ ещё раз · Shift+ПКМ'));
    native.onclick = () => {
      close();
      bypassUntil = Date.now() + 8000;
      toast('Нажмите правую кнопку ещё раз — откроется меню браузера');
    };
    const what = el('div', 'ecm-ctx', ctx.short);
    what.title = ctx.full;
    const input = el('textarea', 'ecm-input');
    input.placeholder = 'Что сделать с этим? Ctrl+Enter — отправить Claude';
    const mic = el('button', 'ecm-mic', '🎙');
    mic.title = 'Микрофон: диктовка через D:/claude_voice_record';
    const auto = el('label', 'ecm-auto');
    const cb = el('input');
    cb.type = 'checkbox';
    cb.checked = localStorage.getItem(AUTO) === '1';
    auto.append(cb, document.createTextNode('автозапись'));
    auto.title = 'Включать микрофон сразу, как открывается это меню';
    const send = el('button', 'ecm-send', 'Отправить');
    const row = el('div', 'ecm-row');
    row.append(mic, auto, el('span', 'ecm-grow'), send);
    const status = el('div', 'ecm-status');
    menu.append(native);
    if (elitraState.draft) {  // Claude changed how this site looks: keep it or throw it away
      const keepB = el('button', 'ecm-item ecm-save', '💾  Сохранить навсегда');
      keepB.appendChild(el('span', 'ecm-hint', 'правку вида сайта'));
      keepB.onclick = () => siteDraft(true);
      const dropB = el('button', 'ecm-item', '↩  Отменить правку');
      dropB.onclick = () => siteDraft(false);
      menu.append(keepB, dropB);
    }
    menu.append(el('div', 'ecm-sep'), what, input, row, status);
    document.body.appendChild(menu);
    const x = Math.min(e.clientX, innerWidth - menu.offsetWidth - 8), y = Math.min(e.clientY, innerHeight - menu.offsetHeight - 8);
    menu.style.left = Math.max(8, x) + 'px';
    menu.style.top = Math.max(8, y) + 'px';
    ui = { menu, input, mic, status, ctx };

    mic.onclick = () => (voice ? micOff() : micOn());
    cb.onchange = () => {
      localStorage.setItem(AUTO, cb.checked ? '1' : '0');
      if (cb.checked && !voice) micOn();
    };
    send.onclick = sendIt;
    menu.addEventListener('keydown', (ev) => {
      ev.stopPropagation();  // keep the site's keyboard shortcuts out
      if (ev.key === 'Escape') close();
      else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey) && !ev.isComposing) { ev.preventDefault(); sendIt(); }
    });
    input.focus({ preventScroll: true });
    if (cb.checked) micOn();
  }
  function close() {
    if (!ui) return;
    micOff();
    ui.menu.remove();
    ui = null;
  }

  // ---------------------------------------------------------------- microphone
  async function micOn() {
    if (voice || !ui) return;
    voice = { after: 0, timer: null };
    ui.mic.classList.add('on');
    ui.status.textContent = '🎙 включаю микрофон…';
    try {
      const s = await api.post('/api/voice/start', { language: 'ru' });
      if (!voice) return;
      voice.after = s.next;
      tick();
    } catch (err) {
      voice = null;
      if (ui) { ui.mic.classList.remove('on'); ui.status.textContent = 'микрофон не включился: ' + err.message; }
    }
  }
  function micOff() {
    if (!voice) return;
    clearTimeout(voice.timer);
    voice = null;
    api.post('/api/voice/stop', {}).catch(() => {});
    if (ui) { ui.mic.classList.remove('on'); ui.status.textContent = ''; }
  }
  async function tick() {
    if (!voice || !ui) return;
    try {
      const s = await api.get('/api/voice?after=' + voice.after);
      if (!voice || !ui) return;
      for (const p of s.phrases) {
        const v = ui.input.value;
        ui.input.value = v + (v && !/\s$/.test(v) ? ' ' : '') + p.text;
        voice.after = p.id;
      }
      if (!s.on) {
        voice = null;
        ui.mic.classList.remove('on');
        ui.status.textContent = '🎙 ' + (s.status || 'выключен');
        return;
      }
      ui.status.textContent = s.wait ? '🎙 слушаю дальше…' : '🎙 говорите · ' + (s.status || '');
    } catch (err) {
      if (ui) ui.status.textContent = 'нет связи с сервером: ' + err.message;
    }
    if (voice) voice.timer = setTimeout(tick, 300);
  }

  async function siteDraft(keep) {
    close();
    try {
      await api.post(keep ? '/api/site/save' : '/api/site/discard', { host: location.hostname });
      elitraState.draft = false;
      toast(keep ? '💾 Сохранено: так будет всегда' : '↩ Правка отменена');
    } catch (err) { toast('не вышло: ' + err.message); }
  }

  // ---------------------------------------------------------------- send
  async function sendIt() {
    if (!ui) return;
    const text = ui.input.value.trim();
    if (!text) { ui.input.focus(); return; }
    const mine = ui;
    mine.status.textContent = '… отправка';
    try {
      const r = await api.post('/api/send', { text: text + '\n\n[ПКМ на ' + location.href + ']\n' + mine.ctx.full });
      if (!r || !r.id) throw new Error((r && r.error) || 'нет ответа');
      micOff();
      mine.status.textContent = '✓ отправлено Claude';
      setTimeout(() => { if (ui === mine) close(); }, 700);
    } catch (err) {
      mine.status.textContent = '✗ не отправлено: ' + err.message;
    }
  }

  // ---------------------------------------------------------------- page events
  function onContext(e) {
    if (ui && ui.menu.contains(e.target)) return;  // inside the menu (paste into the field…): the browser's menu
    if (ui) { close(); return; }                     // right-click again: the browser's menu
    if (e.shiftKey || Date.now() < bypassUntil) { bypassUntil = 0; return; }
    e.preventDefault();
    open(e);
  }
  function onDown(e) { if (ui && !ui.menu.contains(e.target) && e.button === 0) close(); }
  function onKey(e) { if (ui && e.key === 'Escape') close(); }
  document.addEventListener('contextmenu', onContext, true);
  document.addEventListener('mousedown', onDown, true);
  document.addEventListener('keydown', onKey, true);
  return () => {
    close();
    document.removeEventListener('contextmenu', onContext, true);
    document.removeEventListener('mousedown', onDown, true);
    document.removeEventListener('keydown', onKey, true);
    if (toastEl) toastEl.remove();
  };
}
