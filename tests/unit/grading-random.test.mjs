// Randomised proof of the scoring rule, over the real task and question bank, with a fixed seed:
// a correct answer scores exactly 1, anything else scores below 1 also after rounding to the three decimals
// the database keeps, and every score is between 0 and 1. What is "correct" is decided here, by a separate
// check, never by the grader. Each task, and each question type, gets at least 5,000 wrong answers.
import '../lib/unit-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BACKEND, FRONTEND } from '../lib/env.mjs';
import { mulberry32 } from '../fixtures/seed.mjs';
import { TASKS } from '../../backend/src/tasks/bank.js';
import { gradeAnswer } from '../../backend/src/services/grading.js';
import { computeKey } from '../../backend/src/tasks/index.js';
import * as search from '../../backend/src/tasks/logic/searchOrder.js';
import * as robot from '../../backend/src/tasks/logic/agentRun.js';
import * as normal from '../../backend/src/tasks/logic/normalise.js';
import { gradeResult } from '../../backend/src/tasks/logic/sqlTask.js';
import * as searchPage from '../../frontend/src/components/tasks/logic/searchOrder.js';
import * as robotPage from '../../frontend/src/components/tasks/logic/agentRun.js';

const SEED = 20261222;
const WRONG = 5000; // wrong answers per task or question type; the right ones come on top
const round3 = (n) => Math.round(n * 1000) / 1000;
const show = (v) => JSON.stringify(v)?.slice(0, 160);

/** Random tools on one seeded generator. */
function dice(name) {
  const r = mulberry32(SEED + [...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7));
  const int = (n) => Math.floor(r() * n);
  const pick = (xs) => xs[int(xs.length)];
  const shuffle = (xs) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i -= 1) { const j = int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  return { r, int, pick, shuffle };
}

/** A list changed at random; one in four only gets extra entries at the end (the reported defect). */
function mutateList(list, alphabet, { r, int, pick, shuffle }) {
  let a = [...list];
  const extra = () => Array.from({ length: 1 + int(r() < 0.1 ? 60 : 5) }, () => pick(alphabet));
  const roll = r();
  if (roll < 0.05) return a;
  if (roll < 0.3) return [...a, ...extra()];
  for (let n = 1 + int(3); n > 0; n -= 1) {
    const i = int(a.length + 1);
    [() => a.splice(i, 1), () => a.splice(i, 0, pick(alphabet)), () => { if (i < a.length) a[i] = pick(alphabet); }, () => { a = a.slice(0, i); }, () => { a = shuffle(a); },
      () => { a = [...a, ...extra()]; }, () => { a = [pick(alphabet), ...a]; }, () => { a = [...a, ...a]; }, () => { a = []; }, () => a.push(null)][int(10)]();
  }
  return a;
}
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Grades answers from next() until WRONG of them were wrong; collects every broken rule. */
async function prove(t, next) {
  const bad = []; let wrong = 0; let right = 0; let most = 0; let full = 0;
  for (let n = 0; wrong < WRONG; n += 1) {
    assert.ok(n < WRONG * 20, 'the mutations make too few wrong answers');
    const { answer, correct, g, check } = await next(n);
    const s = g.partial_score;
    const say = (why) => { if (bad.length < 5) bad.push(`${why}: score ${s}, is_correct ${g.is_correct}, answer ${show(answer)}`); else bad.push(''); };
    if (correct) right += 1; else { wrong += 1; most = Math.max(most, round3(s)); full += round3(s) >= 1; }
    if (!(Number.isFinite(s) && s >= 0 && s <= 1)) say('not between 0 and 1');
    if (g.is_correct !== correct) say(correct ? 'a right answer marked wrong' : 'a wrong answer marked right');
    if (correct && s !== 1) say('a right answer without full marks');
    if (!correct && round3(s) >= 1) say('a wrong answer with full marks');
    const why = check?.(); if (why) say(why);
  }
  t.diagnostic(`${wrong} wrong and ${right} right answers; ${full} wrong ones got full marks; best score of a wrong one ${most}`);
  assert.ok(right > 0, 'no right answer was tried');
  assert.equal(bad.length, 0, `${bad.length} broken:\n${bad.filter(Boolean).join('\n')}`);
}

/** The rubric tells the same story as the score, and answers with a missing or wrong step keep the older partial credit. */
function rubricProblem(g, correct, steps, matched) {
  const { rubric } = g;
  if (Math.abs(rubric.counted / rubric.of - g.partial_score) > 1e-12) return `rubric ${rubric.counted}/${rubric.of} is not the score`;
  if ((rubric.first_mistake === null) !== correct) return `first_mistake is ${rubric.first_mistake}`;
  if (!correct && rubric.steps[rubric.first_mistake - 1]?.ok !== false) return 'first_mistake does not point at a failed step';
  if (matched < steps && g.partial_score !== matched / steps) return `partial credit changed from ${matched}/${steps}`;
  return null;
}
const prefix = (want, got) => { let n = 0; while (n < want.length && got[n] === want[n]) n += 1; return n; };

for (const task of TASKS.filter((x) => x.kind === 'search_order')) {
  test(`random answers, ${task.id} (${task.spec.algo}): only the right one gets full marks`, async (t) => {
    const d = dice(task.id); const key = search.solve(task.spec); const ids = [...task.spec.nodes.map((n) => n.id), 'ZZ'];
    await prove(t, () => {
      const which = d.int(3); // the expansions, the path, or both change
      const answer = { task: 'search_order', expand: which === 1 ? key.expand : mutateList(key.expand, ids, d), path: which === 0 ? key.path : mutateList(key.path, ids, d) };
      const correct = same(answer.expand, key.expand) && same(answer.path, key.path);
      const g = search.grade(task.spec, key, answer);
      const e = prefix(key.expand, answer.expand);
      const matched = e < key.expand.length ? e : e + prefix(key.path, answer.path);
      return { answer, correct, g, check: () => rubricProblem(g, correct, key.expand.length + key.path.length, matched)
        ?? (JSON.stringify(searchPage.grade(task.spec, key, answer)) === JSON.stringify(g) ? null : 'the page grades it differently') };
    });
  });
}

for (const task of TASKS.filter((x) => x.kind === 'agent_run')) {
  test(`random answers, ${task.id} (${task.spec.program}): only the right one gets full marks`, async (t) => {
    const d = dice(task.id); const key = robot.solve(task.spec);
    await prove(t, () => {
      const answer = { task: 'agent_run', actions: mutateList(key.actions, [...robot.ACTIONS, 'Jump'], d) };
      const correct = same(answer.actions, key.actions);
      const g = robot.grade(task.spec, key, answer);
      return { answer, correct, g, check: () => rubricProblem(g, correct, key.actions.length, prefix(key.actions, answer.actions))
        ?? (JSON.stringify(robotPage.grade(task.spec, key, answer)) === JSON.stringify(g) ? null : 'the page grades it differently') };
    });
  });
}

// ---------- normalisation: correctness worked out again from the definitions ----------
const closed = (xs, fds) => { const c = new Set(xs); for (let i = 0; i <= fds.length; i += 1) for (const [l, r] of fds) if (l.every((a) => c.has(a))) r.forEach((a) => c.add(a)); return c; };
const parts = (xs) => xs.reduce((all, x) => [...all, ...all.map((s) => [...s, x])], [[]]);
function inForm(table, fds, target) {
  const subs = parts(table); const isSuper = (x) => { const c = closed(x, fds); return table.every((a) => c.has(a)); };
  const supers = subs.filter(isSuper);
  const keys = supers.filter((k) => !supers.some((o) => o.length < k.length && o.every((a) => k.includes(a))));
  const prime = new Set(keys.flat());
  return subs.every((x) => [...closed(x, fds)].filter((a) => table.includes(a) && !x.includes(a)).every((a) => {
    if (target === '2NF') return prime.has(a) || !keys.some((k) => x.length < k.length && x.every((c) => k.includes(c)));
    return isSuper(x) || (target === '3NF' && prime.has(a));
  }));
}
/** Lossless join, by the chase: 0 marks a known value; some row must become all known. */
function joinsBack(attrs, tables, fds) {
  const rows = tables.map((t, i) => Object.fromEntries(attrs.map((a) => [a, t.includes(a) ? 0 : i + 1])));
  for (let again = true; again;) {
    again = false;
    for (const [l, r] of fds) for (const x of rows) for (const y of rows) if (l.every((a) => x[a] === y[a])) for (const a of r) if (x[a] !== y[a]) {
      const [low, high] = [Math.min(x[a], y[a]), Math.max(x[a], y[a])];
      for (const z of rows) if (z[a] === high) z[a] = low;
      again = true;
    }
  }
  return rows.some((x) => attrs.every((a) => x[a] === 0));
}
for (const task of TASKS.filter((x) => x.kind === 'normalise')) {
  test(`random answers, ${task.id} (${task.spec.target}): only a right split gets full marks`, async (t) => {
    const { attrs, fds, target } = task.spec; const d = dice(task.id); const key = normal.solve(task.spec); const known = new Map();
    const isRight = (raw) => {
      const tables = raw.map((x) => [...new Set(x)]).filter((x) => x.length);
      const id = JSON.stringify(tables.map((x) => [...x].sort()).sort());
      if (!known.has(id)) known.set(id, tables.length >= 2 && tables.every((x) => x.every((a) => attrs.includes(a))) && attrs.every((a) => tables.some((x) => x.includes(a)))
        && !tables.some((x) => x.length === attrs.length) && tables.every((x) => inForm(x, fds, target)) && joinsBack(attrs, tables, fds));
      return known.get(id);
    };
    await prove(t, () => {
      let tables = d.r() < 0.3 ? Array.from({ length: 1 + d.int(4) }, () => attrs.filter(() => d.r() < 0.5)) : key.tables.map((x) => [...x]);
      for (let n = d.int(4); n > 0; n -= 1) {
        const i = d.int(tables.length); const x = tables[i] ?? [];
        [() => x.splice(d.int(x.length), 1), () => x.push(d.pick(attrs)), () => tables.splice(i, 1), () => { tables[i] = [...x, ...d.pick(tables)]; }, () => tables.push(attrs.filter(() => d.r() < 0.5)),
          () => x.push('made_up'), () => { tables = d.shuffle(tables.map(d.shuffle)); }, () => tables.push([])][d.int(8)]();
        if (!tables.length) tables = [[]];
      }
      const answer = { task: 'normalise', tables };
      const g = normal.grade(task.spec, key, answer);
      return { answer, correct: isRight(tables), g, check: () => ((g.rubric.first_mistake === null) === g.is_correct ? null : `first_mistake is ${g.rubric.first_mistake}`) };
    });
  });
}

// ---------- SQL: the comparison of result tables (running 5,000 queries would only test SQLite) ----------
for (const task of TASKS.filter((x) => x.kind === 'sql_query')) {
  test(`random results, ${task.id}: only the right rows get full marks`, async (t) => {
    const d = dice(task.id); const key = await computeKey('sql_query', task.spec, { reference: task.reference });
    const line = (r) => JSON.stringify(r);
    await prove(t, () => {
      let rows = key.rows.map((r) => [...r]); let { columns } = key;
      for (let n = d.int(3); n > 0; n -= 1) {
        const i = d.int(rows.length);
        [() => rows.splice(i, 1), () => rows.push([...(rows[i] ?? key.rows[0])]), () => { rows = d.shuffle(rows); }, () => { if (rows[i]) rows[i][d.int(columns)] = d.pick(['x', -1, null, 0.5]); },
          () => { columns += 1; rows = rows.map((r) => [...r, 1]); }, () => { rows = []; }][d.int(6)]();
      }
      const inOrder = same(rows.map(line), key.rows.map(line)); const sameRows = same(rows.map(line).sort(), key.rows.map(line).sort());
      const correct = columns === key.columns && (key.ordered ? inOrder : sameRows);
      return { answer: rows, correct, g: gradeResult(key, { columns, rows }) };
    });
  });
}

// ---------- question types, over every question of the course content ----------
const BANK = {};
const content = path.join(BACKEND, 'scripts/content');
const collect = (o) => { if (!o || typeof o !== 'object') return; if (o.qtype && 'correct' in o) (BANK[o.qtype] ??= []).push(o); Object.values(o).forEach(collect); };
for (const f of fs.readdirSync(content).filter((x) => x.endsWith('.json'))) collect(JSON.parse(fs.readFileSync(path.join(content, f), 'utf8')));

const up = (v) => String(v).trim().toUpperCase();
const messy = (v, d) => d.pick([v, v, v.toLowerCase(), ` ${v} `]); // case and spaces are not mistakes
const TYPES = {
  ordering: (q, d) => { const answer = mutateList(q.correct, [...q.correct, 'Z'], d).map((v) => (v === null ? v : messy(v, d))); return { answer, correct: same(answer.map(up), q.correct.map(up)) }; },
  multi: (q, d) => {
    const answer = mutateList(q.correct, [...(q.options ?? []).map((o) => o.key), 'Z'], d).map((v) => (v === null ? 'Y' : messy(v, d)));
    const got = new Set(answer.map(up)); return { answer, correct: got.size === new Set(q.correct).size && q.correct.every((v) => got.has(up(v))) };
  },
  mcq: (q, d) => { const answer = d.pick([...(q.options ?? []).map((o) => messy(o.key, d)), 'Z', '', null, `${q.correct}${q.correct}`, 7]); return { answer, correct: answer !== null && up(answer) === up(q.correct) }; },
  numeric: (q, d) => {
    const { value, tolerance = 0 } = q.correct; const far = (tolerance || 1e-6) * (1 + d.r() * 50) + 1e-6;
    const [v, correct] = d.pick([[value, true], [value + tolerance * d.r() * 0.99, true], [value - tolerance * d.r() * 0.99, true], [value + far, false], [value - far, false], [value + far, false], [-value - 1 - 2 * tolerance, Math.abs(2 * value + 1 + 2 * tolerance) <= tolerance], ['', false], ['x', false], [null, false], [Infinity, false]]);
    const answer = d.pick([v, typeof v === 'number' ? String(v) : v, { value: v }]); return { answer, correct };
  },
  fill_blank: (q, d) => {
    const right = d.pick(q.correct); const tidy = (v) => String(v).trim().toLowerCase().replace(/\s+/g, ' ');
    const answer = d.pick([right, ` ${right.toUpperCase()} `, `${right}x`, right.slice(1), `${right} ${right}`, 'zz', '', [right], [`not ${right}`]]);
    return { answer, correct: q.correct.some((c) => tidy(c) === tidy(Array.isArray(answer) ? answer[0] : answer)) };
  },
  code_output: (q, d) => { const answer = d.pick([q.correct, `${q.correct}  \r\n`, `${q.correct}1`, `x${q.correct}`, `${q.correct}\n${q.correct}`, '', 'zz']); return { answer, correct: answer.trim() === q.correct.trim() }; },
};
for (const [qtype, make] of Object.entries(TYPES)) {
  test(`random answers, ${qtype} questions: only a right one gets full marks`, async (t) => {
    const d = dice(qtype); const items = BANK[qtype];
    assert.ok(items?.length > 0, 'no such question in the content');
    await prove(t, (n) => { const q = items[n % items.length]; const { answer, correct } = make(q, d); return { answer: { key: q.correct, answer }, correct, g: gradeAnswer(qtype, q.correct, answer) }; });
  });
}

test('the page and the server share the same task logic, file for file', () => {
  const [server, page] = [path.join(BACKEND, 'src/tasks/logic'), path.join(FRONTEND, 'src/components/tasks/logic')];
  assert.deepEqual(fs.readdirSync(page).sort(), fs.readdirSync(server).sort());
  for (const f of fs.readdirSync(server)) assert.equal(fs.readFileSync(path.join(page, f), 'utf8'), fs.readFileSync(path.join(server, f), 'utf8'), f);
});
