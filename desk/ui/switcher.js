const q = document.getElementById('q'), list = document.getElementById('list');
let items = [], shown = [], sel = 0, help = false;
const draw = () => {
  list.classList.toggle('help', help);
  list.replaceChildren(...shown.map((it, i) => {
    const d = document.createElement('div'); d.className = 'it' + (i === sel && !help ? ' sel' : '');
    const k = Object.assign(document.createElement('span'), { className: 'k', textContent: it.kind });
    const t = Object.assign(document.createElement('span'), { className: 't', textContent: it.title });
    const u = Object.assign(document.createElement('span'), { className: 'u', textContent: it.sub || '' });
    d.append(k, t, u);
    d.onclick = () => { if (!help) desk.pick(it); };
    return d;
  }));
  const s = list.querySelector('.sel'); if (s) s.scrollIntoView({ block: 'nearest' });
};
const filter = () => {
  const w = q.value.toLowerCase().split(/\s+/).filter(Boolean);
  shown = items.filter((it) => w.every((x) => (it.title + ' ' + (it.sub || '')).toLowerCase().includes(x)));
  sel = 0; draw();
};
desk.onSwitcher((m) => {
  help = m.mode === 'help'; items = m.items;
  q.style.display = help ? 'none' : ''; q.value = '';
  document.getElementById('hint').textContent = help ? 'Esc — закрыть' : 'Enter — перейти · Esc — закрыть · ↑↓ — выбор';
  filter(); q.focus();
});
q.addEventListener('input', filter);
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { desk.closeSwitcher(); }
  else if (help) return;
  else if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(sel + 1, shown.length - 1); draw(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(sel - 1, 0); draw(); }
  else if (e.key === 'Enter' && shown[sel]) desk.pick(shown[sel]);
});
document.body.addEventListener('mousedown', (e) => { if (e.target === document.body || e.target === document.documentElement) desk.closeSwitcher(); });
desk.switcherReady();
