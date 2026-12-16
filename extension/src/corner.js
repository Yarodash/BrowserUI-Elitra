// The three buttons at the bottom right, ✳ 🔗 ⋮, in a tab where the console is not loaded: its own ones (ui/App.jsx .ec-cluster) look and sit
// the same and replace them. The first press loads the console and does what that button does. Shown only while the mouse is near.
import { S, on } from './core.js';
import { kvGet } from './rpc.js';
import { openConsole } from './console.js';
import { acHue } from './cursor.js';

export const CORNER_CSS = `.c{display:flex;gap:6px;pointer-events:none}
.c button{all:unset;box-sizing:border-box;position:relative;width:34px;height:34px;display:flex;align-items:center;justify-content:center;border-radius:50%;cursor:pointer;
  background:#161b22e6;border:1px solid #3d4654;color:#8b949e;box-shadow:0 2px 8px rgba(0,0,0,.35);font:700 20px/1 system-ui,-apple-system,Segoe UI,sans-serif;
  opacity:0;pointer-events:none;transition:opacity .15s,background .12s,color .12s,transform .12s}
.c button:first-child{font-size:18px}
.c.near button,.c:has(button:focus-visible) button{opacity:1;pointer-events:auto}
.c button:hover{background:#232b38;color:#f0f3f6;transform:scale(1.1)}
.c button:active{transform:scale(.96)}
.c button:focus-visible{outline:2px solid #7aa2f7;outline-offset:2px}
.c .bound{color:hsl(var(--bh) 92% 70%);border-color:hsl(var(--bh) 70% 55% / .6);background:hsl(var(--bh) 70% 30% / .9)}
.c .shared{border-color:#3fb950;color:#7ee787;box-shadow:0 0 0 1px #3fb950,0 0 10px 2px #3fb95099}
@media (prefers-reduced-motion:reduce){.c button{transition:none}}`;

let row = null, link = null, dots = null;
function button(text, fn) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = text;
  b.addEventListener('click', (e) => { e.stopPropagation(); if (e.isTrusted) fn(); });
  row.appendChild(b);
  return b;
}
const label = (b, text) => { b.title = text; b.setAttribute('aria-label', text.split('\n')[0]); };
export function corner() {
  row = document.createElement('div'); row.className = 'c';
  label(button('✳', () => openConsole()), 'Открыть консоль Claude (правый Ctrl)');
  link = button('', () => openConsole('.ec-bindbtn .ec-bl'));
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS(svg.namespaceURI, 'path');
  for (const [k, v] of Object.entries({ width: 16, height: 16, viewBox: '0 0 12 12', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  path.setAttribute('d', 'M4.6 7.4l2.8-2.8 M5.2 3.6l.9-.9a2.1 2.1 0 0 1 3 3l-.9.9 M6.8 8.4l-.9.9a2.1 2.1 0 0 1-3-3l.9-.9');
  svg.appendChild(path); link.appendChild(svg);
  dots = button('⋮', () => openConsole('.ec-dots'));
  if (matchMedia('(hover: none)').matches) row.classList.add('near');  // a touch screen: always there
  else watch();
  return row;
}
export function paintCorner() {
  const b = S.bind, o = b && ((kvGet('menu') || {}).origins || []).find((x) => x.id === b.id);
  link.className = b ? 'bound' : '';
  if (b) link.style.setProperty('--bh', o && Number.isInteger(o.hue) ? o.hue : acHue(b.id));
  label(link, b ? 'Привязка вкладки: ' + (b.label || 'главная') : 'Привязать вкладку к сессии');
  dots.className = S.shared ? 'shared' : '';
  label(dots, 'Claude и скрипты сайта' + (S.shared ? '\nВкладка раздана Claude' : ''));
}
function watch() {  // within 150 px of the buttons
  let raf = 0, timer = 0, x = -9999, y = -9999;
  const check = () => {
    raf = 0;
    const r = row.getBoundingClientRect();
    if (!r.width) return;  // the console has its own
    if (Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)) <= 150) { clearTimeout(timer); timer = 0; row.classList.add('near'); }
    else if (!timer && row.classList.contains('near')) timer = setTimeout(() => { timer = 0; row.classList.remove('near'); }, 250);
  };
  const at = (px, py) => { x = px; y = py; raf = raf || requestAnimationFrame(check); };
  on(window, 'pointermove', (e) => at(e.clientX, e.clientY), { capture: true, passive: true });
  on(document.documentElement, 'mouseleave', () => at(-9999, -9999));
}
