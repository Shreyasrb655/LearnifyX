// Visual test presentation kinds the app can draw, and the label shown above each.
// Keep in step with PRESENTATION_QTYPE in backend/scripts/lib/sceneValidation.mjs.
export const VISUAL_LABELS = {
  tap_rows: 'Tap the rows',
  join_pick: 'Tap the rows the join keeps',
  clause_order: 'Drag into order',
  having_slider: 'Drag the bar',
  count_entry: 'Count the result',
  venn_region: 'Click one region',
};

export const hasVisual = (q) => Boolean(q?.presentation && VISUAL_LABELS[q.presentation.kind]);

/** B4: display-only. A leading "Visual:" in a question's text is dropped on screen (the DB keeps it). */
export const displayPrompt = (text) => String(text ?? '').replace(/^\s*visual\s*:\s*/i, '');
