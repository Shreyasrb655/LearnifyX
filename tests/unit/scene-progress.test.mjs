// How far a student is in a lesson (frontend/src/components/scene/engine/sceneProgress.js), with the real lessons: P2-01.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/env.mjs';
import { addMissing, chapterAfter, chaptersLeft, EMPTY, isFinished, keptProgress, loadSceneProgress, mergeProgress, placeOf, saveSceneProgress, sceneId, watchSceneProgress, withChapter } from '../../frontend/src/components/scene/engine/sceneProgress.js';
import { APPROACH_ORDER, buildPlan } from '../../frontend/src/components/scene/approach/approachPlan.js';

const store = new Map(); globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
const dir = path.join(ROOT, 'backend/scripts/content'); const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).topics[0];
const LESSONS = fs.readdirSync(dir).filter((f) => /^ise4_.*_scene\.json$/.test(f)).map((f) => { const s = read(f); return { name: s.name, scene: s.scene, approaches: read(f.replace('_scene', '_approaches')).approaches }; });
const SCENES = new Proxy({}, { get: () => ({}) });
const PLANS = LESSONS.flatMap((l) => APPROACH_ORDER.map((a) => ({ name: `${l.name} ${a}`, chapters: buildPlan(l, a, SCENES).chapters })));
const norm = (a = 'discovery') => PLANS.find((p) => p.name === `Normalization ${a}`).chapters;
/** Plays these chapters (by place) to their end: after each one, the place of the next chapter (-1: the topic is finished). */
const played = (chapters, order, p = EMPTY) => order.map((i) => { p = withChapter(p, chapters[i].id); return chapterAfter(p, chapters, i); });
const orders = (n) => (n === 0 ? [[]] : orders(n - 1).flatMap((o) => Array.from({ length: n }, (_, i) => [...o.slice(0, i), n - 1, ...o.slice(i)])));

test('every lesson, every approach: the topic is finished when every chapter was played, in any order, and not one earlier', () => {
  for (const { name, chapters } of PLANS) {
    for (const o of chapters.length <= 4 ? orders(chapters.length) : [[...chapters.keys()], [...chapters.keys()].reverse()]) {
      const next = played(chapters, o); assert.equal(next.at(-1), -1, name);
      next.slice(0, -1).forEach((n, k) => assert.equal(n, Math.min(...o.slice(k + 1)), `${name}: after ${o.slice(0, k + 1)}`));
    }
  }
});

test('only the last or the middle chapter, the same chapter twice, a lesson of one chapter', () => {
  const c = norm(); assert.deepEqual([played(c, [2]), played(c, [1]), played(c, [2, 2]), played(c, [1, 0, 2])], [[0], [0], [0, 0], [0, 2, -1]]);
  assert.equal(withChapter(withChapter(EMPTY, 'ch-3nf'), 'ch-3nf').chapters.length, 1); assert.deepEqual(played(c.slice(0, 1), [0]), [-1]);
  assert.deepEqual(chaptersLeft(withChapter(EMPTY, 'ch-3nf'), c).map((x) => x.id), ['ch-1nf', 'ch-2nf']);
});

test('a replay goes chapter by chapter to the end, although nothing is missing', () => {
  const c = norm(); const all = c.reduce((p, x) => withChapter(p, x.id), EMPTY);
  assert.deepEqual([0, 1, 2].map((i) => chapterAfter(all, c, i, { replay: true })), [1, 2, -1]); assert.ok(isFinished(all, c));
});

test('the lesson opens at the student\'s own place; when that chapter is done, at the first one that is missing', () => {
  const c = norm(); const at = (chapter, ...ids) => placeOf({ ...EMPTY, chapter, chapters: ids }, c);
  assert.deepEqual([at(0), at(0, 'ch-3nf'), at(1, 'ch-1nf'), at(0, 'ch-1nf'), at(2, 'ch-3nf'), at(1, 'ch-1nf', 'ch-2nf')], [0, 0, 1, 1, 0, 2]);
});

test('a record from before counts what its missions prove, never its "finished"; theory that may be skipped is not needed', () => {
  const load = (chapters, raw) => { store.set('learnifyx.scene.x', typeof raw === 'string' ? raw : JSON.stringify(raw)); return loadSceneProgress('x', chapters); };
  const ids = (cs) => cs.flatMap((x) => x.missions.map((m) => m.id)); const c = norm();
  const wrong = load(c, { chapter: 2, done: ids([c[2]]), xp: 40, finished: true }); assert.deepEqual([wrong.chapters, wrong.xp, isFinished(wrong, c), placeOf(wrong, c), 'finished' in wrong], [['ch-3nf'], 40, false, 0, false]);
  assert.equal(isFinished(load(c, { chapter: 2, done: ids(c), finished: true }), c), true); assert.deepEqual(load(c, { done: ids(c).slice(0, 3), finished: true }).chapters, []);
  const pf = norm('problem_first'); assert.deepEqual(load(pf, { done: ['pf-1nf-4', 'pf-1nf-3'] }).chapters, ['pf-ch-1nf']); assert.deepEqual(load(pf, { done: ['pf-1nf-1', 'pf-1nf-2'] }).chapters, []);
  const we = norm('worked_example'); assert.deepEqual(load(we, { done: ids([we[1]]) }).chapters, ['we-ch-2nf']);
  assert.deepEqual(load(c, { chapter: 2, done: ids(c), chapters: ['ch-1nf'] }).chapters, ['ch-1nf'], 'a new record says it itself');
  for (const raw of ['', 'null', '{', '7', '{"done":3,"chapters":"x"}']) assert.deepEqual(load(c, raw).chapters, [], raw);
});

test('each student and each approach has a record of its own', () => {
  const c = norm(); const [a, b] = [sceneId(1, 43), sceneId(2, 43)];
  saveSceneProgress(a, withChapter(withChapter(EMPTY, 'ch-1nf'), 'ch-3nf')); assert.deepEqual(loadSceneProgress(b, c), { ...EMPTY }); saveSceneProgress(b, withChapter(EMPTY, 'ch-2nf'));
  assert.deepEqual([loadSceneProgress(a, c).chapters, loadSceneProgress(b, c).chapters, loadSceneProgress(`${a}.story`, c).chapters], [['ch-1nf', 'ch-3nf'], ['ch-2nf'], []]);
});

test('two tabs with the same lesson: what the other one finished stays, XP counts each mission once, a broken record is replaced', () => {
  const id = sceneId(7, 43); const chapters = norm(); store.clear(); const ids = (i) => chapters[i].missions.map((m) => m.id); const xp = (n) => n * 10;
  const tab = (i) => ({ ...withChapter(EMPTY, chapters[i].id), chapter: i, maxChapter: i, done: ids(i), xp: xp(ids(i).length), concepts: [{ chapter: chapters[i].id, label: `c${i}` }] });
  saveSceneProgress(id, tab(0)); saveSceneProgress(id, tab(2)); saveSceneProgress(id, tab(2)); const p = loadSceneProgress(id, chapters);
  assert.deepEqual([[...p.chapters].sort(), p.done.length, p.xp, p.maxChapter, p.concepts.length], [[chapters[0].id, chapters[2].id].sort(), 9, 90, 2, 2]); assert.equal(isFinished(p, chapters), false); // 1NF 4 steps + 3NF 5 (Phase 4 added the join)
  assert.equal(mergeProgress(tab(1), null).xp, 40); store.set(`learnifyx.scene.${id}`, '{broken'); saveSceneProgress(id, tab(1)); assert.deepEqual(loadSceneProgress(id, chapters).chapters, [chapters[1].id]); store.clear();
});

test('two tabs: story panels and recap slides give no lesson XP, so the other tab\'s do not either', () => {
  for (const a of ['story', 'recap_drill', 'worked_example']) {
    const id = sceneId(8, 43); const chapters = norm(a); store.clear(); const xp = (ms) => 10 * ms.filter((m) => !['panels', 'summary'].includes(m.kind)).length;
    const tab = (c) => ({ ...withChapter(EMPTY, c.id), done: c.missions.map((m) => m.id), xp: xp(c.missions) });
    saveSceneProgress(id, tab(chapters[0]), chapters); saveSceneProgress(id, tab(chapters[1]), chapters);
    assert.equal(loadSceneProgress(id, chapters).xp, xp([...chapters[0].missions, ...chapters[1].missions]), a);
  }
  store.clear();
});

test('two tabs: nothing new is the same record and no write, or two tabs would wake each other for ever', () => {
  const id = sceneId(9, 43); const chapters = norm(); store.clear(); const tab = (i) => ({ ...withChapter(EMPTY, chapters[i].id), chapter: i, maxChapter: i, done: chapters[i].missions.map((m) => m.id), xp: 40 });
  const mine = tab(0); assert.equal(mergeProgress(mine, tab(0), chapters), mine); assert.equal(mergeProgress(mine, { chapter: 2, mission: 3 }, chapters), mine); assert.equal(mergeProgress(mine, { done: 'x', chapters: 7, concepts: {}, maxChapter: 'x' }, chapters), mine);
  let writes = 0; const real = localStorage.setItem; localStorage.setItem = (k, v) => { writes += 1; real(k, v); };
  saveSceneProgress(id, mine, chapters); saveSceneProgress(id, mine, chapters); addMissing(id, mine, chapters); assert.equal(writes, 1);
  saveSceneProgress(id, tab(2), chapters); addMissing(id, mine, chapters); addMissing(id, tab(2), chapters); assert.equal(writes, 2); localStorage.setItem = real;
  // Both wrote at the same moment and the later one had not seen the earlier one: what is missing is added, the other tab's place stays.
  store.set(`learnifyx.scene.${id}`, JSON.stringify(tab(2))); addMissing(id, tab(0), chapters); const p = keptProgress(id);
  assert.deepEqual([p.chapter, [...p.chapters].sort(), p.done.length, p.xp], [2, [chapters[0].id, chapters[2].id].sort(), 9, 80]); // 4 + 5 steps; xp: tab(2)'s 40 + tab(0)'s 4 steps
  store.clear(); addMissing(id, mine, chapters); assert.equal(store.size, 0); // a record that was removed does not come back by itself
});

test('two tabs: only this student\'s record of this lesson and this approach is heard, and a blocked or broken storage changes nothing', () => {
  const heard = new Map(); globalThis.window = { addEventListener: (t, f) => heard.set(t, f), removeEventListener: (t, f) => { if (heard.get(t) === f) heard.delete(t); } };
  let n = 0; const id = sceneId(9, 43); const stop = watchSceneProgress(id, () => { n += 1; }); const tell = (key) => heard.get('storage')({ type: 'storage', key });
  for (const other of [`${id}.story`, sceneId(10, 43), sceneId(9, 44)]) tell(`learnifyx.scene.${other}`); tell('token'); tell(null); assert.equal(n, 0);
  tell(`learnifyx.scene.${id}`); heard.get('pageshow')({ type: 'pageshow' }); assert.equal(n, 2); stop(); assert.equal(heard.size, 0); delete globalThis.window;
  for (const broken of ['{', '[]', '7', 'null']) { store.set(`learnifyx.scene.${id}`, broken); assert.equal(keptProgress(id), null); }
  const real = localStorage.getItem; localStorage.getItem = () => { throw new Error('blocked'); }; assert.equal(keptProgress(id), null); saveSceneProgress(id, EMPTY, []); addMissing(id, EMPTY, []); localStorage.getItem = real; store.clear();
});

// Phase 4: Set operations, Aggregation and Logical order got new steps at their end, marked "added_later". A record saved before
// "chapters" existed (before Phase 2 went live) is judged by its steps: the old ones are enough, so nobody loses a finished chapter.
const SQL_SCENE = LESSONS.find((l) => l.name === 'SQL and Relational Algebra').scene.chapters;
const ADDED = SQL_SCENE.filter((c) => c.max_missions).map((c) => c.id);
const PHASE4 = PLANS.filter((p) => p.name.startsWith('SQL and Relational Algebra'));
test('Phase 4: the new steps come at the end of their chapter, after the old ones, and are marked added later', () => {
  assert.ok(ADDED.length >= 1 && ADDED.every((id) => ['ch-sets', 'ch-agg', 'ch-order'].includes(id)));
  for (const id of ADDED) {
    const ms = SQL_SCENE.find((c) => c.id === id).missions;
    assert.equal(ms.filter((m) => !m.added_later).length, 5, `${id}: the five old steps stay`);
    assert.ok(ms.length > 5 && ms.length <= 7, `${id}: at most 7 steps`);
    assert.ok(ms.slice(5).every((m) => m.added_later), `${id}: the new steps are the last ones`);
  }
  assert.ok(PHASE4.some((p) => p.chapters.some((c) => c.missions.some((m) => m.added_later))), 'the other paths mark their new steps too');
});
test('Phase 4: an old record without "chapters" that did every old step keeps the chapter; one old step missing does not', () => {
  for (const { name, chapters } of PLANS) {
    chapters.forEach((ch, i) => {
      const old = ch.missions.filter((m) => !m.added_later && m.gate !== 'theory').map((m) => m.id);
      const id = `old-${name}-${ch.id}`;
      store.set(`learnifyx.scene.${id}`, JSON.stringify({ chapter: i, mission: 0, done: old, xp: 10 * old.length }));
      assert.ok(loadSceneProgress(id, chapters).chapters.includes(ch.id), `${name} ${ch.id}: the old steps are enough`);
      if (!old.length) return;
      store.set(`learnifyx.scene.${id}`, JSON.stringify({ chapter: i, mission: 0, done: old.slice(1), xp: 10 }));
      assert.ok(!loadSceneProgress(id, chapters).chapters.includes(ch.id), `${name} ${ch.id}: a missing old step still counts`);
    });
  }
});
test('Phase 4: a record with "chapters" is never judged by steps, so a new student plays every step, the new ones too', () => {
  for (const { name, chapters } of PHASE4) {
    const all = chapters.flatMap((c) => c.missions.map((m) => m.id));
    store.set('learnifyx.scene.new-student', JSON.stringify({ chapter: 0, mission: 0, done: all, chapters: [], xp: 0 }));
    assert.deepEqual(loadSceneProgress('new-student', chapters).chapters, [], `${name}: done steps alone finish no chapter`);
  }
});
test('Phase 4: a student in the middle of a lengthened chapter keeps the place and the XP', () => {
  const chapters = PLANS.find((p) => p.name === 'SQL and Relational Algebra discovery').chapters;
  for (const id of ADDED) {
    const i = chapters.findIndex((c) => c.id === id);
    const done = chapters.slice(0, i).flatMap((c) => c.missions.map((m) => m.id)).concat(chapters[i].missions.slice(0, 3).map((m) => m.id));
    const saved = { chapter: i, maxChapter: i, mission: 3, done, chapters: chapters.slice(0, i).map((c) => c.id), concepts: [], xp: 10 * done.length };
    store.set('learnifyx.scene.middle', JSON.stringify(saved));
    const p = loadSceneProgress('middle', chapters);
    assert.deepEqual([p.chapter, p.mission, p.xp, p.done.length, p.chapters.length], [i, 3, saved.xp, done.length, i], id);
    assert.ok(!p.chapters.includes(id), `${id}: still to finish`);
    // The last old step (index 4) is still the same step: an old place on it opens it.
    store.set('learnifyx.scene.middle', JSON.stringify({ ...saved, mission: 4 }));
    assert.equal(chapters[i].missions[loadSceneProgress('middle', chapters).mission].added_later, undefined, `${id}: the place is an old step`);
  }
});
test('Phase 4: the five old steps of Set operations, Aggregation and Logical order, done before "chapters", finish the chapter', () => {
  const chapters = PLANS.find((p) => p.name === 'SQL and Relational Algebra discovery').chapters;
  const OLD = { 'ch-sets': ['sets-1', 'sets-2', 'sets-3', 'sets-4', 'sets-5'], 'ch-agg': ['agg-1', 'agg-2', 'agg-3', 'agg-4', 'agg-5'], 'ch-order': ['order-1', 'order-2', 'order-3', 'order-4', 'order-5'] };
  assert.deepEqual(ADDED.filter((id) => !OLD[id]), []);
  for (const [id, done] of Object.entries(OLD).filter(([id]) => ADDED.includes(id))) {
    store.set('learnifyx.scene.before-phase2', JSON.stringify({ chapter: chapters.findIndex((c) => c.id === id), mission: 4, done, xp: 50 }));
    const p = loadSceneProgress('before-phase2', chapters);
    assert.ok(p.chapters.includes(id), `${id}: finished before Phase 4, still finished`);
    assert.equal(p.xp, 50);
  }
});
