// The content check that loading runs (backend/scripts/lib/sceneValidation.mjs): Phase 4's chapter length rule.
// Every chapter has 3-5 missions; only a chapter that says max_missions (6 or 7) may have more, and every mission past
// the fifth must be marked added_later, so a record saved before it existed still counts the chapter as done.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/env.mjs';
import { validateScene } from '../../backend/scripts/lib/sceneValidation.mjs';

const sql = JSON.parse(fs.readFileSync(path.join(ROOT, 'backend/scripts/content/ise4_dbms_sql_scene.json'), 'utf8')).topics[0].scene;
const check = (scene) => { const errors = []; validateScene(scene, 'test', errors); return errors; };
const withSets = (fn) => { const s = structuredClone(sql); fn(s.chapters.find((c) => c.id === 'ch-sets')); return s; };

test('the SQL lesson as it is passes', () => assert.deepEqual(check(sql), []));

test('only Set operations, Aggregation and Logical order may have more than 5 steps, each by its own setting', () => {
  const dir = path.join(ROOT, 'backend/scripts/content');
  const long = fs.readdirSync(dir).filter((f) => f.endsWith('_scene.json'))
    .flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).topics.flatMap((t) => t.scene.chapters))
    .filter((c) => c.max_missions !== undefined || c.missions.length > 5);
  assert.ok(long.length >= 1);
  for (const c of long) {
    assert.ok(['ch-sets', 'ch-agg', 'ch-order'].includes(c.id), `${c.id} may not be longer than 5 steps`);
    assert.equal(c.max_missions, c.missions.length, `${c.id}: the setting is the chapter's real length`);
  }
});

test('a sixth step without max_missions is refused: the general limit is still 5', () => {
  const s = withSets((c) => { delete c.max_missions; c.missions = c.missions.slice(0, 6); });
  assert.deepEqual(check(s), ['test chapter[3] "ch-sets": a chapter needs 3-5 missions']);
});

test('more steps than max_missions, or a max_missions above 7, is refused', () => {
  assert.deepEqual(check(withSets((c) => { c.missions.push({ ...c.missions[5], id: 'sets-extra' }); })), ['test chapter[3] "ch-sets": a chapter needs 3-6 missions (max_missions)']);
  assert.deepEqual(check(withSets((c) => { c.max_missions = 8; })), ['test chapter[3] "ch-sets": max_missions must be 6 or 7']);
  assert.deepEqual(check(withSets((c) => { c.max_missions = 5; })), ['test chapter[3] "ch-sets": max_missions must be 6 or 7']);
});

test('a step past the fifth that is not marked added_later is refused, and added_later is only ever true', () => {
  assert.deepEqual(check(withSets((c) => { delete c.missions[5].added_later; })), ['test chapter[3] "ch-sets": a mission past the fifth must be added_later']);
  const e = check(withSets((c) => { c.missions[5].added_later = 'yes'; }));
  assert.ok(e.includes('test chapter[3] "ch-sets" mission[5] "sets-6": added_later must be true when given'), e.join('\n'));
});
