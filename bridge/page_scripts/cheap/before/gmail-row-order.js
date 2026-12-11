// Gmail: письма в списке стоят там, куда их перетащил Ярик (Двигалкой) — по-настоящему, строкой в списке, а не сдвигом поверх.
// И пункты левого меню тоже. ORDER: в каком списке (list: родитель, items: его пункты), что (row) после чего (after) — по тексту;
// forget: ярлык этого куска у Двигалки — её сдвиг снимается (иначе встал бы дважды).
const ORDER = [
  { list: 'table.F tbody', items: ':scope > tr.zA', row: /Request to Schedule HelloFresh Group Virtual Interview/,
    after: /Akamai Technologies - Please complete your application/, forget: /Request to Schedule HelloFresh/ },
  // меню: «Входящие» в своём блоке, остальные пункты (div.aim) — в соседнем; пункт переезжает туда, после «Отправленные»
  { list: 'div.n3', items: 'div.aim', row: /^Входящие/, after: /^Отправленные/, forget: /«Входящие/ },
];
const KEY = 'elitra-mover';
const txt = (tr) => (tr.innerText || '').trim();

function forgetMoverShift(re) {
  let m; try { m = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return; }
  let changed = false;
  for (const [p, v] of Object.entries(m)) {
    if (v && re.test(v.label || '')) {
      delete m[p]; changed = true;
      try { const el = document.querySelector(p); if (el) { el.style.removeProperty('translate'); el.style.removeProperty('z-index'); el.classList.remove('emv-moved'); } } catch (_) {}
    }
  }
  if (changed) localStorage.setItem(KEY, JSON.stringify(m));
}

function apply() {
  for (const rule of ORDER) {
    for (const list of document.querySelectorAll(rule.list)) {
      const rows = [...list.querySelectorAll(rule.items)];
      const row = rows.find((r) => rule.row.test(txt(r))), after = rows.find((r) => rule.after.test(txt(r)));
      if (!row || !after || row === after || after.nextElementSibling === row) continue;
      forgetMoverShift(rule.forget);
      row.style.removeProperty('translate');
      after.after(row);
      row.removeAttribute('data-fx'); void row.offsetWidth; row.setAttribute('data-fx', '');
    }
  }
}

let raf = 0;
const mo = new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; apply(); }); });
mo.observe(document.body, { childList: true, subtree: true });
apply();
return () => { mo.disconnect(); cancelAnimationFrame(raf); };
