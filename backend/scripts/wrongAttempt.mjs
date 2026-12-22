// A wrong answer a student could really give, for the seed scripts. The evaluation only counts real attempts
// (src/tasks/logic/meaningful.js), so one-click answers like 'SELECT 1' would seed a rejected evaluation.
const json = (v) => (typeof v === 'string' ? JSON.parse(v) : v ?? null);

/** A right value where the slider can really stop (4.5 is no position on whole hours; 5 is, and is within the tolerance). */
export function onSlider(presentation, value) {
  const s = json(presentation)?.slider;
  return s?.step > 0 ? s.min + Math.round((value - s.min) / s.step) * s.step : value;
}

/** q: a question row with its stored key. Null for a format that needs no special answer (plain questions). */
export function wrongAttempt(q) {
  const key = json(q.correct); const p = json(q.presentation);
  if (q.qtype === 'task') {
    switch (p.task) {
      case 'agent_run': return { task: p.task, actions: key.actions[0] === 'Suck' ? ['Forward', 'Forward'] : ['Suck', 'Suck'] };
      case 'search_order': return { task: p.task, expand: [key.expand.at(-1), key.expand.at(-2)], path: [] }; // from the wrong end
      case 'normalise': return { task: p.task, tables: [[...p.attrs]] }; // "no split needed"
      case 'sql_query': return { task: p.task, sql: `SELECT ${Array(key.columns + 1).fill('1').join(', ')} FROM ${p.tables[0].name}` }; // the right table, the wrong columns
      default: throw new Error(`No wrong attempt for task ${p.task}`);
    }
  }
  if (p?.slider) { // the end farthest from the answer
    const { min, max } = p.slider;
    return Math.abs(max - key.value) > Math.abs(key.value - min) ? max : min;
  }
  if (p?.tap_table) { // one row that does not belong
    const row = p.tables.find((t) => t.name === p.tap_table).rows.find((r) => !key.includes(r.key));
    return [row.key];
  }
  return null;
}
