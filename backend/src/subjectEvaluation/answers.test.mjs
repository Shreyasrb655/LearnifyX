// What counts as an answer at all (EV-04), and the exact cases of GPT's review of 1 January 2027.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { bandPhrase } from '../services/videoRanking.js';
import { SUBJECTS, isRight, questionFor, selectable, solve } from './tasks.js';
const ML = 'Introduction to Machine Learning'; const INF = 'Informed Search and Heuristics';
const rowOf = (q, node) => q.visual.tables[0].rows.find((r) => r.cells[0] === node).id;

test('EV-01: nearest neighbours, seed 6: the three closest points', () => {
  const q = questionFor(ML, 2, 6); assert.deepEqual(q.visual.query, { x: 5, y: 5 }); assert.deepEqual(q.visual.points.map((p) => [p.x, p.y]), [[9, 4], [7, 4], [3, 2], [1, 2], [4, 6], [6, 1], [10, 3], [2, 6], [1, 3]]);
  assert.equal(isRight(ML, 2, 6, ['p5', 'p2', 'p8']), true); assert.equal(isRight(ML, 2, 6, ['p5', 'p2', 'p3']), false); assert.match(q.ask, /straight-line \(Euclidean\)/);
});
test('EV-01: 5000 versions: the third and the fourth point are clearly apart', () => {
  for (let seed = 1; seed <= 5000; seed += 1) { const { visual: v } = questionFor(ML, 2, seed); const d = v.points.map((p) => Math.hypot(p.x - v.query.x, p.y - v.query.y)).sort((a, b) => a - b); assert.ok(d[3] - d[2] >= 0.4, `seed ${seed}`); }
});
for (const [no, name] of [[0, 'greedy'], [1, 'A*']]) test(`EV-04: ${name}: exactly one row of this question`, () => {
  const q = questionFor(INF, no, 6); const [right] = solve(INF, no, 6); const other = selectable(q.visual).find((x) => x !== right); assert.equal(q.visual.count, 1);
  assert.equal(isRight(INF, no, 6, [right]), true); assert.equal(isRight(INF, no, 6, [other]), false); for (const bad of [[], [right, other], [right, right], ['Frontier:99'], ['x'], right, null, {}]) assert.equal(isRight(INF, no, 6, bad), null);
});
test('EV-04: A*, seed 6: U', () => { const q = questionFor(INF, 1, 6); assert.deepEqual(q.visual.tables[0].rows.map((r) => r.cells), [['R', 6, 6], ['U', 8, 3], ['Q', 11, 3], ['P', 10, 11], ['S', 7, 11]]); assert.equal(isRight(INF, 1, 6, [rowOf(q, 'U')]), true); assert.equal(isRight(INF, 1, 6, [rowOf(q, 'R')]), false); });
test('EV-04: every question refuses things that are not on it, and no question says how many are right unless its text does', () => {
  for (const s of Object.values(SUBJECTS)) for (const [t, l] of Object.entries(s)) l.forEach((_, n) => { for (let seed = 1; seed <= 50; seed += 1) {
    const q = questionFor(t, n, seed); const a = solve(t, n, seed); const at = `${t} ${n} ${seed}`;
    if (Array.isArray(a)) { for (const bad of [[...a, 'nowhere'], ['nowhere'], [...a, a[0]], [1]]) assert.equal(isRight(t, n, seed, bad), null, at); if (q.visual.count) assert.match(q.ask, q.visual.count === 3 ? /the 3 / : /Tap the node/, at); }
    else if (typeof a === 'number') for (const bad of [a + 1, -5, 105, '80', NaN, Infinity]) assert.equal(isRight(t, n, seed, bad), null, at);
    else { const [c] = Object.keys(a); for (const bad of [{ ...a, [c]: 'z9' }, { ...a, extra: 'z1' }, Object.fromEntries(Object.entries(a).slice(1)), { ...a, [c]: 1 }]) assert.equal(isRight(t, n, seed, bad), null, at); }
  } });
});
test('EV-04: a marked operation and a visited square are part of the picture, not answers', () => {
  for (let seed = 1; seed <= 100; seed += 1) { const c = questionFor('Transactions and Concurrency Control', 1, seed); const m = c.visual.tables[0].rows.find((r) => r.mark); assert.equal(isRight('Transactions and Concurrency Control', 1, seed, [m.id]), null); const w = questionFor('Knowledge Representation and Logic', 2, seed); assert.equal(isRight('Knowledge Representation and Logic', 2, seed, ['1,1']), null); assert.ok(w.visual.cells.find((x) => x.id === '1,1').seen); }
});
test('EV-05: every simple reflex example says what it does now, and nothing in between', () => {
  const seen = new Set(); for (let seed = 1; seed <= 400; seed += 1) for (const c of questionFor('Intelligent Agents', 2, seed).visual.cards) seen.add(c.text); const all = [...seen].join('\n'); assert.doesNotMatch(all, /below 20 degrees, heater off above 22/); assert.match(all, /below 20 degrees now, else it is off/);
});
test('a level without a number is never written as one (video reasons)', () => { for (const band of ['weak', 'developing', 'strong']) assert.doesNotMatch(bandPhrase({ band, score: null, tier: band === 'weak' ? 'basics' : null, source: 'level_test' }, 'Normalization'), /null|NaN|undefined/); });
