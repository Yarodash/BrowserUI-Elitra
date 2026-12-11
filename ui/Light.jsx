// A micro traffic light for a Claude session tab (idea: github.com/Yarodash/TrafficLight). Self-contained block: its own looks (one
// constructable stylesheet, added to the document the light is shown in), no dependency on the rest of the console's CSS.
//   red    = Claude is working: wait
//   yellow = Claude waits for you: a permission or an answer
//   green  = free: ready for your next message
// A dead / lost session: all three lamps dark. Hover: a legend with the current state marked.
import { useLayoutEffect, useRef } from 'react';
import { termKey, termText } from './Term.jsx';

const LAMPS = [
  { id: 'red', ru: 'работает', hint: 'Claude работает, подожди' },
  { id: 'yellow', ru: 'ждёт тебя', hint: 'ждёт разрешения или ответа' },
  { id: 'green', ru: 'свободен', hint: 'готов к новому сообщению' },
];
const LAMP_OF = { busy: 'red', starting: 'red', waiting: 'yellow', idle: 'green' };

/** Which lamp burns for a session info `t` ('' = none: dead / lost / unknown). */
export const lightOf = (t) => LAMP_OF[termKey(t)] || '';

export function lightTip(t) {
  const on = lightOf(t);
  const head = on ? 'Светофор Claude: ' + LAMPS.find((l) => l.id === on).ru : 'Светофор Claude: ' + (termText(t) || 'нет сессии');
  return head + '\n' + LAMPS.map((l) => (l.id === on ? '▶ ' : '   ') + '● ' + { red: 'красный', yellow: 'жёлтый', green: 'зелёный' }[l.id] + ' — ' + l.hint).join('\n');
}

const LIGHT_CSS = /* css */ `
.ecl { flex: none; display: inline-flex; flex-direction: row; align-items: center; gap: 3px; padding: 3px 5px; border-radius: 9px; background: #15151a; border: 1px solid #ffffff22; }
.ecl i { display: block; width: 9px; height: 9px; border-radius: 50%; background: #3a3a42; }
.ecl[data-on="red"] i.red { background: #e53935; box-shadow: 0 0 6px #e53935; animation: ecl-p 1.2s ease-in-out infinite; }
.ecl[data-on="yellow"] i.yellow { background: #f5c518; box-shadow: 0 0 6px #f5c518; animation: ecl-p .9s ease-in-out infinite; }
.ecl[data-on="green"] i.green { background: #28c93f; box-shadow: 0 0 6px #28c93f; }
@keyframes ecl-p { 50% { opacity: .45; } }
@media (prefers-reduced-motion: reduce) { .ecl i { animation: none !important; } }
`;
const sheets = new WeakMap();
function ensureLightSheet(doc) {
  if (!doc || !('adoptedStyleSheets' in doc)) return;
  let sh = sheets.get(doc);
  if (!sh) {
    try {
      sh = new (doc.defaultView || window).CSSStyleSheet();
      sh.replaceSync(LIGHT_CSS);
    } catch (_) { return; }
    sheets.set(doc, sh);
  }
  if (!doc.adoptedStyleSheets.includes(sh)) doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sh];
}

export function TermLight({ t }) {
  const ref = useRef(null);
  useLayoutEffect(() => { ensureLightSheet(ref.current && ref.current.ownerDocument); });  // again if a page reset its sheets
  if (!t) return null;
  const on = lightOf(t);
  return (
    <span ref={ref} className="ecl" data-on={on} role="img" aria-label={on ? 'Claude: ' + LAMPS.find((l) => l.id === on).ru : termText(t)} title={lightTip(t)}>
      <i className="red" /><i className="yellow" /><i className="green" />
    </span>
  );
}
