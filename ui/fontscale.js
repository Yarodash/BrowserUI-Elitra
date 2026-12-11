// The console's reading-text size (prefs `font`: a number, absent / null = 1): the feed and the terminal follow it, the chrome does not.
import { createContext } from 'react';

export const FONT_STEPS = [1, 1.15, 1.3, 1.5, 1.75];
export const FontCtx = createContext({ scale: 1, set() {} });
export const pctText = (v) => Math.round(v * 100) + ' %';
/** Anything stored (number / numeric string) -> the nearest step; junk -> 1. */
export function normFont(v) {
  const n = typeof v === 'string' ? parseFloat(v) : v;
  if (typeof n !== 'number' || !isFinite(n)) return 1;
  return FONT_STEPS.reduce((b, x) => (Math.abs(x - n) < Math.abs(b - n) ? x : b), 1);
}
