// Where the floating Steve goes while the step-by-step lesson flow is open. The flow marks the page:
//   <body data-steve-layout="lesson-flow">, its ~680px column [data-steve-column], its fixed
//   Back/Continue bar [data-steve-bar], and an empty slot in that bar [data-steve-dock].
// Wide screens: Steve and his bubble live in the empty right margin beside the column, just above
// the bar. Narrow screens: Steve sits small in the bar's slot, and his bubble sits above the bar
// (the companion hides it behind a tap-to-show chip if it would cover a control or the question).
// Everywhere else this returns null and the companion behaves exactly as before.

export const LESSON_FLOW_LAYOUT = 'lesson-flow';
export const isLessonFlowLayout = () => document.body?.dataset.steveLayout === LESSON_FLOW_LAYOUT;

const GAP = 12; // space kept from the column, the bar and the window edge
const BADGE = 8; // the chat badge pokes out past Steve's left edge
const MIN_BUBBLE = 140; // narrowest margin bubble still worth reading
const DOCK_SIZE = 40;
const heightOf = (w) => Math.round(w * (148 / 140)); // same ratio as SteveCompanion

/**
 * { kind: 'margin' | 'dock', x, y, w, bubble: style for the fixed bubble, top?, barTop? } or null.
 * size: Steve's normal width; frameTop: bottom edge of the app header.
 */
export function lessonFlowLayout(size, frameTop) {
  if (!isLessonFlowLayout()) return null;
  const col = document.querySelector('[data-steve-column]');
  const bar = document.querySelector('[data-steve-bar]');
  if (!col || !bar) return null;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const c = col.getBoundingClientRect();
  const b = bar.getBoundingClientRect();

  const margin = vw - c.right;
  const room = margin - 2 * GAP - BADGE;
  if (room >= 100 && margin - 2 * GAP >= MIN_BUBBLE) {
    const w = Math.min(size, room);
    const h = heightOf(w);
    const x = Math.round(c.right + GAP + BADGE + (room - w) / 2);
    const y = Math.round(b.top - h - 16);
    return {
      kind: 'margin', x, y, w,
      bubble: { right: GAP, bottom: Math.round(vh - y + 10), maxWidth: Math.round(margin - 2 * GAP) },
    };
  }

  const dock = bar.querySelector('[data-steve-dock]');
  if (!dock) return null;
  const d = dock.getBoundingClientRect();
  const w = DOCK_SIZE;
  const h = heightOf(w);
  return {
    kind: 'dock',
    x: Math.round(d.left + (d.width - w) / 2),
    y: Math.round(d.top + (d.height - h) / 2),
    w,
    bubble: { left: 16, right: 16, bottom: Math.round(vh - b.top + 8) },
    top: Math.round(frameTop + 8),
    barTop: Math.round(b.top),
  };
}
