const $ = (id) => document.getElementById(id);
const addr = $('addr');
let state = { tabs: [] };
$('newtab').onclick = () => desk.newTab();
$('back').onclick = () => desk.back();
$('fwd').onclick = () => desk.forward();
$('reload').onclick = () => desk.reload();
$('keys').onclick = () => desk.help();
$('con').onclick = () => desk.toggleConsole();
addr.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { desk.go(addr.value); addr.blur(); }
  else if (e.key === 'Escape') { addr.value = state.url || ''; addr.blur(); }
});
addr.addEventListener('focus', () => addr.select());
desk.onFocusAddress(() => { addr.focus(); addr.select(); });
desk.onState((s) => {
  state = s;
  $('back').disabled = !s.canBack; $('fwd').disabled = !s.canFwd;
  $('reload').textContent = s.loading ? 'Стоп' : 'Обновить';
  $('con').classList.toggle('on', s.consoleOpen);
  if (document.activeElement !== addr) addr.value = s.url || '';
  const list = $('tablist');
  list.replaceChildren(...s.tabs.map((t) => {
    const d = document.createElement('div');
    d.className = 'tab' + (t.active ? ' active' : '') + (t.loading ? ' loading' : '');
    d.title = t.title || t.url;
    let ico;
    if (t.favicon && !t.loading) { ico = document.createElement('img'); ico.src = t.favicon; ico.onerror = () => ico.replaceWith(Object.assign(document.createElement('span'), { className: 'ph' })); }
    else ico = Object.assign(document.createElement('span'), { className: 'ph' });
    const title = Object.assign(document.createElement('span'), { className: 't', textContent: t.title || t.url || 'Новая вкладка' });
    const x = Object.assign(document.createElement('button'), { className: 'x', textContent: '✕', title: 'Закрыть вкладку' });
    x.onclick = (e) => { e.stopPropagation(); desk.closeTab(t.id); };
    d.onmousedown = (e) => { if (e.button === 1) { e.preventDefault(); desk.closeTab(t.id); } else if (e.button === 0) desk.activate(t.id); };
    d.append(ico, title, x);
    return d;
  }));
});
desk.ready();
