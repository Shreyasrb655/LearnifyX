// Scene logic for NfBcnfScene (Normalization ch4, Phase 4): teaching(student, course, instructor).
//   {student, course} -> instructor   and   instructor -> course   (each instructor teaches one course).
// Both keys, {student, course} and {student, instructor}, hold every column between them, so the table is in 3NF.
// But instructor decides course without being a key: not BCNF. Find the true arrows, find the determinant that is not a key,
// watch a course change ripple, split at the determinant, and see what the split costs: {student, course} -> instructor can no
// longer be checked inside one table, so a row that breaks it is taken by both tables. No React.
//
// The rows keep the field names student, course, instructor; config.case 'address' (the changed example) gives them other
// data and labels: addresses(street, city, zip), {street, city} -> zip and zip -> city.

export const COLUMNS = ['student', 'course', 'instructor'];

/** The arrows the student can tap: two hold in the data, one does not. lhs/rhs are column names. */
export const ARROWS = [
  { id: 'fd-key', lhs: ['student', 'course'], rhs: ['instructor'] },
  { id: 'fd-det', lhs: ['instructor'], rhs: ['course'] },
  { id: 'fd-wrong', lhs: ['course'], rhs: ['instructor'] },
];

export const CASES = {
  teaching: {
    table: 'teaching', parts: ['teaches', 'takes'],
    labels: { student: 'student', course: 'course', instructor: 'instructor' },
    rows: [
      { id: 'R1', student: 'Asha', course: 'DBMS', instructor: 'Dr. Rao' },
      { id: 'R2', student: 'Ravi', course: 'DBMS', instructor: 'Dr. Rao' },
      { id: 'R3', student: 'Asha', course: 'AI', instructor: 'Dr. Iyer' },
      { id: 'R4', student: 'Neha', course: 'DBMS', instructor: 'Dr. Sen' },
      { id: 'R5', student: 'Ravi', course: 'AI', instructor: 'Dr. Iyer' },
    ],
    // The twist: one fact about an instructor changes, and every row of theirs must change with it.
    update: { instructor: 'Dr. Iyer', course: 'ML', label: 'Dr. Iyer now teaches ML' },
    // The cost of the split: a row each table takes, although together they break {student, course} -> instructor.
    newRow: { student: 'Asha', instructor: 'Dr. Sen' }, newLabel: 'Asha joins Dr. Sen',
  },
  address: {
    table: 'addresses', parts: ['zips', 'places'],
    labels: { student: 'street', course: 'city', instructor: 'zip' },
    rows: [
      { id: 'A1', student: 'MG Road', course: 'Pune', instructor: '411001' },
      { id: 'A2', student: 'FC Road', course: 'Pune', instructor: '411004' },
      { id: 'A3', student: 'MG Road', course: 'Bengaluru', instructor: '560001' },
      { id: 'A4', student: 'Brigade Road', course: 'Bengaluru', instructor: '560001' },
      { id: 'A5', student: 'JM Road', course: 'Pune', instructor: '411004' },
    ],
    update: null,
    newRow: { student: 'MG Road', instructor: '411004' }, newLabel: 'MG Road gets 411004',
  },
};
export const caseOf = (s) => CASES[s.case] ?? CASES.teaching;

/** Does lhs -> rhs hold in these rows: two rows that agree on lhs agree on rhs. */
export function holds(lhs, rhs, rows) {
  const seen = new Map();
  for (const r of rows) {
    const k = lhs.map((c) => r[c]).join('|'); const v = rhs.map((c) => r[c]).join('|');
    if (seen.has(k) && seen.get(k) !== v) return false;
    seen.set(k, v);
  }
  return true;
}
/** Two rows that show lhs -> rhs does not hold, or null. */
export function counterexample(lhs, rhs, rows) {
  for (const a of rows) for (const b of rows) {
    if (a !== b && lhs.every((c) => a[c] === b[c]) && rhs.some((c) => a[c] !== b[c])) return [a, b];
  }
  return null;
}
/** Every column that attrs decides with these dependencies ({ lhs, rhs }), attrs included. */
export function closure(attrs, fds) {
  const out = new Set(attrs);
  for (let grew = true; grew;) {
    grew = false;
    for (const f of fds) if (f.lhs.every((c) => out.has(c)) && f.rhs.some((c) => !out.has(c))) { f.rhs.forEach((c) => out.add(c)); grew = true; }
  }
  return out;
}
const subsets = (cols) => cols.reduce((all, c) => [...all, ...all.map((s) => [...s, c])], [[]]).filter((s) => s.length);
/** The candidate keys: the smallest sets of columns that decide every column. */
export function keysOf(cols, fds) {
  const supers = subsets(cols).filter((s) => closure(s, fds).size === cols.length);
  return supers.filter((s) => !supers.some((t) => t.length < s.length && t.every((c) => s.includes(c))));
}
const isSuper = (lhs, cols, fds) => closure(lhs, fds).size === cols.length;
/** 3NF: for every lhs -> A, lhs is a superkey or A is part of some key. BCNF: lhs is always a superkey. */
export function normalForms(cols, fds) {
  const prime = new Set(keysOf(cols, fds).flat());
  const third = fds.every((f) => isSuper(f.lhs, cols, fds) || f.rhs.every((c) => prime.has(c)));
  const bcnf = fds.every((f) => isSuper(f.lhs, cols, fds));
  return { third, bcnf };
}

const TRUE = ARROWS.filter((a) => holds(a.lhs, a.rhs, CASES.teaching.rows) && holds(a.lhs, a.rhs, CASES.address.rows));
/** The determinant that is not a key: the true arrow whose left side does not decide every column. */
export const NOT_KEY = TRUE.find((a) => !isSuper(a.lhs, COLUMNS, TRUE)).id;

const init = (config = {}) => ({ case: CASES[config.case] ? config.case : 'teaching', arrows: [], determinant: null, updated: false, split: false, added: false });

function reduce(state, action) {
  const D = caseOf(state); const L = D.labels; const rows = startRows(state);
  const names = (cols) => cols.map((c) => L[c]).join(', ');
  switch (action.type) {
    case 'drawArrow': {
      const a = ARROWS.find((x) => x.id === action.arrow);
      if (!a) return { state };
      const pair = counterexample(a.lhs, a.rhs, rows);
      if (pair) {
        const [x, y] = pair;
        return { state, reject: { line: `${x[a.lhs[0]]} has two ${L[a.rhs[0]]}s: ${x[a.rhs[0]]} and ${y[a.rhs[0]]}. ${names(a.lhs)} does not decide ${names(a.rhs)}.`, highlight: [`bcnf-row-${x.id}`, `bcnf-row-${y.id}`] } };
      }
      if (state.arrows.includes(a.id)) return { state };
      return { state: { ...state, arrows: [...state.arrows, a.id] }, ok: true };
    }
    case 'pickDeterminant': {
      if (!state.arrows.includes(action.arrow)) return { state, reject: { line: 'Find the true arrows first: a determinant is the left side of one.', highlight: TRUE.map((a) => a.id) } };
      const a = ARROWS.find((x) => x.id === action.arrow);
      if (a.id !== NOT_KEY) return { state, reject: { line: `{${names(a.lhs)}} is a key: every row has its own pair. A key may decide anything.`, highlight: [`det-${NOT_KEY}`] } };
      return { state: { ...state, determinant: a.id }, ok: true };
    }
    case 'updateCourse': {
      if (!D.update || state.updated || state.split) return { state };
      return { state: { ...state, updated: true } };
    }
    case 'split': {
      if (state.determinant !== NOT_KEY) return { state, reject: { line: 'Find the determinant that is not a key first: the split cuts there.', highlight: [`det-${NOT_KEY}`] } };
      return { state: { ...state, split: true } };
    }
    case 'addRow': {
      if (!state.split) return { state, reject: { line: 'Split the table first: the new row goes into the two tables.', highlight: ['split-bcnf'] } };
      return { state: { ...state, added: true } };
    }
    default:
      return { state };
  }
}

/** The table as it stands: with the changed course once it was changed. */
function startRows(s) {
  const { rows, update } = caseOf(s);
  return rows.map((r) => (s.updated && update && r.instructor === update.instructor ? { ...r, course: update.course } : r));
}
/** The BCNF split at the determinant: one table for instructor -> course, one for who learns from whom. */
export function splitTables(s) {
  const rows = startRows(s); const { newRow } = caseOf(s);
  const teaches = [...new Map(rows.map((r) => [r.instructor, { instructor: r.instructor, course: r.course }])).values()];
  const takes = rows.map(({ student, instructor }) => ({ student, instructor }));
  return { teaches, takes: s.added ? [...takes, { ...newRow }] : takes };
}

function derive(s) {
  const D = caseOf(s); const rows = startRows(s);
  const { teaches, takes } = splitTables(s);
  const joined = takes.flatMap((t) => teaches.filter((x) => x.instructor === t.instructor).map((x) => ({ ...t, course: x.course })));
  const original = takes.slice(0, rows.length);
  const back = original.flatMap((t) => teaches.filter((x) => x.instructor === t.instructor).map((x) => ({ ...t, course: x.course })));
  const same = (a, b) => COLUMNS.every((c) => a[c] === b[c]);
  // {student, course} -> instructor across both tables: the pairs that now have more than one instructor.
  const by = new Map();
  for (const r of joined) { const k = `${r.student}|${r.course}`; by.set(k, [...new Set([...(by.get(k) ?? []), r.instructor])]); }
  const clash = [...by.entries()].filter(([, v]) => v.length > 1).map(([k, v]) => ({ student: k.split('|')[0], course: k.split('|')[1], instructors: v }));
  const fds = TRUE;
  const forms = normalForms(COLUMNS, fds);
  return {
    arrowsDone: TRUE.every((a) => s.arrows.includes(a.id)),
    trueArrows: TRUE.map((a) => a.id),
    keys: keysOf(COLUMNS, fds),
    in3nf: forms.third, inBcnf: forms.bcnf,
    detFound: s.determinant === NOT_KEY,
    // How many rows the change of one instructor's course rewrote.
    changedRows: s.updated && D.update ? rows.filter((r) => r.instructor === D.update.instructor).length : 0,
    teaches, takes, teachesCount: teaches.length, takesCount: takes.length,
    // The split itself loses no row: joining the two tables again on instructor gives the start back.
    lossless: s.split && back.length === rows.length && rows.every((r) => back.some((b) => same(b, r))),
    joined, clash,
    // Both tables took the new row, and still the dependency is broken: it was lost in the split.
    lostShown: s.added && clash.length > 0,
  };
}

/**
 * The steps in the order the lesson takes them. A move that belongs to a later step than the one on the screen is held back: it would
 * use up what that step asks for (after the split, a course change can no longer be shown; a course changed early leaves nothing to
 * change). It is no mistake and changes nothing. A step whose goal is the split itself may go straight to it.
 */
const STAGE = { drawArrow: 1, pickDeterminant: 2, updateCourse: 3, split: 4, addRow: 5 };
const ASKS = { arrowsDone: 1, detFound: 2, changedRows: 3, split: 4, lostShown: 5 };
function tooEarly(mission, _state, action) {
  const asks = ASKS[mission.success?.path];
  if (!asks || !(STAGE[action.type] > asks)) return null;
  const first = {
    1: { line: 'Not yet: find the two true arrows first. Compare the rows.', highlight: ['fd-key', 'fd-det'] },
    2: { line: 'Not yet: find the determinant that is not a key first.', highlight: TRUE.map((a) => `det-${a.id}`) },
    3: { line: 'Not yet: change the course first and count the rows, then split the table.', highlight: ['update-course'] },
    4: { line: 'Not yet: split the table first. The new row goes into the two tables.', highlight: ['split-bcnf'] },
  };
  return first[asks] ?? null;
}

function narrate(action, prev, next) {
  if (action.type === 'drawArrow' && next.arrows.length === 1 && prev.arrows.length === 0) return 'One true arrow. There is one more.';
  if (action.type === 'addRow' && next.added) {
    const c = next.clash[0];
    return c ? `Both tables took it. Joined, ${c.student} has ${c.course} with ${c.instructors.join(' and ')}: the rule that one pair has one ${caseOf(next).labels.instructor} is broken, and no table could stop it.` : null;
  }
  return null;
}

// A new mission: nothing in this scene is a one-step answer, so everything stays.
const clearSelection = (s) => s;

export { init, clearSelection, reduce, derive, narrate, tooEarly };
