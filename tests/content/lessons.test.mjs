// Every scene lesson: each of the 11 topics x 5 approaches and every misconception mini-lesson is played
// step by step by an automated driver (the scene logic, in the engine's order), and the API serves it.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ok } from '../lib/client.mjs';
import { closeDb, student } from '../lib/users.mjs';
import { BACKEND } from '../lib/env.mjs';
import { TOPICS } from '../fixtures/seed.mjs';
// The drivers: every mission solved, every wrong move judged, every approach and mini-lesson played.
// Static imports, so that no test can end the run before both files are loaded (see unit/existing.test.mjs).
import '../../frontend/src/components/scene/scene.test.mjs';
import '../../frontend/src/components/scene/approach/approach.test.mjs';

const APPROACHES = ['discovery', 'worked_example', 'problem_first', 'story', 'recap_drill'];
const dir = path.join(BACKEND, 'scripts/content');
const file = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const lessons = fs.readdirSync(dir).filter((f) => f.endsWith('_scene.json')).map((f) => {
  const t = file(f).topics[0];
  const ap = file(f.replace('_scene', '_approaches')).topics[0];
  const id = TOPICS.find(([, , n]) => n === t.name)?.[0];
  return { f, id, name: t.name, scene: t.scene, approaches: ap.approaches };
});
let s;
before(async () => { s = await student(); });
after(closeDb);

test('the 11 topics each have a scene and all five approaches', () => {
  assert.equal(lessons.length, 11);
  for (const l of lessons) { assert.ok(l.id, `${l.name} is not a topic`); assert.deepEqual(Object.keys(l.approaches.approaches).sort(), APPROACHES.filter((a) => a !== 'discovery').sort(), l.name); }
});

for (const l of lessons) {
  test(`lesson ${l.id} (${l.name}): the API serves the file as written`, async () => {
    const got = await ok('GET', `/topics/${l.id}/lesson`, { token: s.token });
    assert.deepEqual(got.scene ?? got.lesson?.scene, l.scene);
    assert.deepEqual(got.approaches ?? got.lesson?.approaches, l.approaches);
  });
  for (const approach of APPROACHES) {
    test(`lesson ${l.id} ${approach}: can be chosen and opens on it`, async () => {
      const st = await ok('POST', `/personalise/topics/${l.id}/start`, { token: s.token, body: {} });
      assert.ok(st.available.some((x) => x.approach === approach), `${approach} is not offered`);
      assert.equal((await ok('PUT', `/personalise/topics/${l.id}/approach`, { token: s.token, body: { approach } })).choice.approach, approach);
      const p = await ok('GET', `/personalise/topics/${l.id}/profile`, { token: s.token });
      assert.ok(JSON.stringify(p).includes(approach));
    });
  }
}
