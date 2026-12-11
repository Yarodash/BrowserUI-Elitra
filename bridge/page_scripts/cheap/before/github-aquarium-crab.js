// GitHub: краб в аквариуме (low-poly, как на образце: гранёный панцирь, клешни, глаза на стебельках). Бегает влево-вправо по песку внутри карточки аквариума (#elitra-aquarium).
// Декор: pointer-events: none, анимация — CSS keyframes (на prefers-reduced-motion стоит на месте).
const ID = 'elitra-crab';
const CLAW = '<path d="M11 18 L6 11" stroke="#b32a17" stroke-width="2.2" stroke-linecap="round"/><path d="M3 11 L1 4 L5 6 L7 3 L10 8 L9 12 L5 13 Z" fill="#ee5a3a"/><path d="M1 4 L5 6 L7 3 L10 8 L6 9 Z" fill="#f77a58"/><path d="M5 6 L6 9" stroke="#8f2112" stroke-width=".8"/>';
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 32" width="44" height="32" aria-hidden="true" focusable="false">' +
  // legs (three a side), then the claws, then the faceted shell, then the eyes on stalks
  '<g stroke="#b32a17" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none">' +
  '<path d="M12 21 L5 22 L3 28 M13 24 L7 28 L6 31 M16 26 L12 30 L12 31.5"/>' +
  '<path d="M32 21 L39 22 L41 28 M31 24 L37 28 L38 31 M28 26 L32 30 L32 31.5"/></g>' +
  '<g>' + CLAW + '</g>' +
  '<g transform="translate(44 0) scale(-1 1)">' + CLAW + '</g>' +
  '<path d="M10 18 L14 12 L30 12 L34 18 L22 20 Z" fill="#f2603f"/>' +
  '<path d="M10 18 L22 20 L20 27 L12 24 Z" fill="#d93d27"/>' +
  '<path d="M34 18 L22 20 L24 27 L32 24 Z" fill="#c53320"/>' +
  '<path d="M22 20 L20 27 L24 27 Z" fill="#a82716"/>' +
  '<path d="M18 13 L17 7 M26 13 L27 7" stroke="#c9391f" stroke-width="1.4" stroke-linecap="round"/>' +
  '<circle cx="17" cy="5.5" r="3.2" fill="#fff"/><circle cx="27" cy="5.5" r="3.2" fill="#fff"/>' +
  '<circle cx="17.4" cy="5.9" r="1.6" fill="#0c1018"/><circle cx="27.4" cy="5.9" r="1.6" fill="#0c1018"/>' +
  '<circle cx="17.9" cy="5.3" r=".5" fill="#fff"/><circle cx="27.9" cy="5.3" r=".5" fill="#fff"/>' +
  '</svg>';

function place() {
  const box = document.getElementById('elitra-aquarium');
  if (!box || box.querySelector('#' + ID)) return;
  const c = document.createElement('div');
  c.id = ID;
  c.innerHTML = SVG;
  box.appendChild(c);
}
place();
// The tank is re-created when the aquarium script restarts or GitHub swaps the page: put the crab back.
let pend = 0;
const mo = new MutationObserver(() => {
  if (pend) return;
  pend = requestAnimationFrame(() => { pend = 0; place(); });
});
mo.observe(document.body, { childList: true, subtree: true });

return () => {
  mo.disconnect();
  cancelAnimationFrame(pend);
  document.getElementById(ID)?.remove();
};
