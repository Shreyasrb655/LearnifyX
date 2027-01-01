import { Rive } from '@rive-app/canvas-single';
// Steve is a Rive file with one number, "mood". If Rive can not start, a simple drawing stays and the lesson goes on.
const HOLD = { 1: 1600, 3: 2400, 4: 2400, 5: 1400, 6: 2200, 7: 1900, 8: 1750 };
export const MOOD = { idle: 0, hi: 1, think: 2, talk: 3, point: 4, happy: 5, party: 6, cheer: 7, oops: 8 };
const PLAIN = '<svg viewBox="0 0 170 180" aria-hidden="true"><path d="M85 52C62 34 36 34 18 42v82c20-7 46-6 67 10 21-16 47-17 67-10V42c-18-8-44-8-67 10z" fill="#fff" stroke="#6a4cf0" stroke-width="7" stroke-linejoin="round"/><path d="M85 52v82" stroke="#6a4cf0" stroke-width="5"/><circle cx="57" cy="78" r="6"/><circle cx="113" cy="78" r="6"/><path d="M73 98q12 11 24 0" fill="none" stroke="#2b2350" stroke-width="5" stroke-linecap="round"/></svg>';
export function steve(box, source) {
  box.innerHTML = PLAIN; let input; let r; let t; const api = { feel(m) { clearTimeout(t); if (!input) return; input.value = m; if (m) t = setTimeout(() => { input.value = 0; }, HOLD[m] ?? 2400); }, destroy() { clearTimeout(t); try { r?.cleanup(); } catch { /* it was never started */ } } };
  try {
    const c = document.createElement('canvas'); c.width = 340; c.height = 360; c.setAttribute('aria-hidden', 'true');
    r = new Rive({ canvas: c, ...source, artboard: 'Steve', stateMachines: 'SteveMotion', autoplay: true, onLoad() { input = r.stateMachineInputs('SteveMotion')?.find((i) => i.name === 'mood'); if (!input) return; box.replaceChildren(c); api.feel(MOOD.hi); } });
  } catch { /* the plain drawing stays */ }
  return api;
}
