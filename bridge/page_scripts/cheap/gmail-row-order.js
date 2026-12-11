// @name Gmail: порядок писем
// @match mail.google.com
// @auto
// Письма и пункты левого меню стоят там, куда их перетащил Ярик (Двигалкой), настоящей строкой в списке.
// ORDER: в каком списке (list), его пункты (items), что (row) после чего (after) — по тексту;
// forget: ярлык этого куска у Двигалки — её сдвиг снимается (иначе встал бы дважды).
const ORDER = [
  { list: 'table.F tbody', items: ':scope > tr.zA', row: /Request to Schedule HelloFresh Group Virtual Interview/,
    after: /Akamai Technologies - Please complete your application/, forget: /Request to Schedule HelloFresh/ },
  { list: 'div.n3', items: 'div.aim', row: /^Входящие/, after: /^Отправленные/, forget: /«Входящие/ },
];
function forgetMoverShift(re) {
  let m; try { m = JSON.parse(localStorage.getItem('elitra-mover') || '{}'); } catch (_) { return; }
  const hit = Object.entries(m).filter(([, v]) => v && re.test(v.label || ''));
  for (const [p] of hit) {
    delete m[p];
    let el = null; try { el = document.querySelector(p); } catch (_) { /* not a selector */ }
    if (el) { el.style.removeProperty('translate'); el.style.removeProperty('z-index'); el.classList.remove('emv-moved'); }
  }
  if (hit.length) localStorage.setItem('elitra-mover', JSON.stringify(m));
}
const txt = (e) => (e.innerText || '').trim();
panel.watch(() => {
  for (const r of ORDER) for (const list of panel.$$(r.list)) {
    const rows = panel.$$(r.items, list);
    const row = rows.find((e) => r.row.test(txt(e))), after = rows.find((e) => r.after.test(txt(e)));
    if (row && after && panel.move(row, after)) { forgetMoverShift(r.forget); row.style.removeProperty('translate'); }
  }
});
