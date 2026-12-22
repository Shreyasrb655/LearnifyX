// Phase 1B: one ranking policy for the roadmap (API, admin view and every dashboard path). Weak first,
// then developing, then not assessed; strong left out; the KNN order inside a level; the limit last.
import '../lib/unit-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BACKEND, FRONTEND, ROOT } from '../lib/env.mjs';
import * as server from '../../backend/src/services/personalise/rankTopics.js';
import * as browser from '../../frontend/src/components/dashboard/rankTopics.js';
import * as P from '../../backend/src/services/personalise/profileRules.js';
import { WEAK_BELOW, STRONG_FROM } from '../../frontend/src/components/dashboard/topicReason.js';
import * as upNextFile from '../../frontend/src/components/dashboard/upNext.js';
const { buildUpNext } = upNextFile;
const { resolveRoadmap } = await import('../../backend/src/services/roadmapService.js');

const F = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/ranking.json'), 'utf8'));
const ids = (rows) => rows.map((r) => r.topic_id);
const offline = F.topics.map(({ knn_rank, ...t }) => t);

test('the shared ranking file is an exact copy in the frontend (run backend/scripts/sync_task_logic.mjs)', () => {
  assert.equal(fs.readFileSync(path.join(FRONTEND, 'src/components/dashboard/rankTopics.js'), 'utf8'),
    fs.readFileSync(path.join(BACKEND, 'src/services/personalise/rankTopics.js'), 'utf8'));
  assert.deepEqual([server.RANK_WEAK_BELOW, server.RANK_STRONG_FROM], [P.KT_WEAK_BELOW, P.KT_STRONG_FROM]);
  assert.deepEqual([server.RANK_WEAK_BELOW, server.RANK_STRONG_FROM], [WEAK_BELOW, STRONG_FROM]);
});

for (const [side, lib] of [['backend', server], ['frontend', browser]]) {
  test(`${side}: the brief's fixture, online 13 15 12 11 and offline 15 13 12 11; 14 never; limit 1`, () => {
    assert.deepEqual(ids(lib.rankTopics(F.topics)), F.online);
    assert.deepEqual(ids(lib.rankTopics(offline)), F.offline);
    assert.deepEqual(ids(lib.rankTopics(F.topics, { limit: 1 })), [13]);
    assert.deepEqual(ids(lib.rankTopics(offline, { limit: 1 })), [15]);
    assert.deepEqual(lib.rankTopics(F.topics).map((r) => r.rank), [1, 2, 3, 4]);
  });
  test(`${side}: the cuts 0, 61.9, 62, 79.9, 80 and no evidence (never read as 0)`, () => {
    const rows = [[1, 0], [2, 61.9], [3, 62], [4, 79.9], [5, 80], [6, null], [7, undefined]].map(([id, k]) => ({ topic_id: id, knowledge: k, level: 'x' }));
    const got = lib.rankTopics(rows);
    assert.deepEqual(ids(got), [1, 2, 3, 4, 6, 7]);
    assert.deepEqual(got.map((r) => r.group), ['weak', 'weak', 'developing', 'developing', 'unassessed', 'unassessed']);
    assert.equal(lib.rankLevel({ knowledge: 0, level: 'weak' }), 'weak');
    assert.equal(lib.rankLevel({ knowledge: 0, level: 'unassessed' }), 'unassessed', 'a stored 0 with no evidence');
  });
  test(`${side}: one row per topic, unranked after ranked, ties by knowledge then id`, () => {
    const got = lib.rankTopics([{ topic_id: 9, knowledge: 50, knn_rank: 2 }, { topic_id: 3, knowledge: 40 }, { topic_id: 9, knowledge: 10 },
      { topic_id: 8, knowledge: 50, knn_rank: 1 }, { topic_id: 2, knowledge: 40 }, { topic_id: 1, knowledge: 45 }]);
    assert.deepEqual(ids(got), [8, 9, 2, 3, 1]);
    assert.equal(new Set(ids(got)).size, got.length);
  });
  test(`${side}: every topic strong gives nothing (the completion state); all unknown gives a starting topic`, () => {
    assert.deepEqual(lib.rankTopics([{ topic_id: 1, knowledge: 90 }, { topic_id: 2, knowledge: 80 }]), []);
    assert.deepEqual(ids(lib.rankTopics([{ topic_id: 7, knowledge: null }, { topic_id: 3, knowledge: null }], { limit: 1 })), [3]);
  });
}

// ---------- the API's roadmap (student and admin use the same resolveRoadmap) ----------
const reco = (rows, extra = {}) => ({ status: 'ok', fallback: null, neighbours: { k: 12 }, recommendations: rows.map((t, i) => ({
  rank: i + 1, topic_id: t.topic_id, topic_name: t.name, subject_id: 410, subject_name: 'DBMS', knowledge: t.knowledge ?? 0, level: t.level,
  practised_by: 5, improved_by: 3, k: 12, reason: `5 of 12 similar learners went on to it. ${t.level === 'weak' ? 'It is one of your weak topics.' : 'It is not assessed yet.'}` })), ...extra });
const current = new Map(F.topics.map((t) => [t.topic_id, { knowledge: t.knowledge, level: t.level }]));
const eligible = F.topics.map((t) => ({ topic_id: t.topic_id, topic_name: t.name, subject_id: 410, subject_name: 'DBMS' }));

test('API: the KNN order inside each level, the limit after ranking (13 first even at limit 1)', () => {
  const data = reco([...F.topics].sort((a, b) => a.knn_rank - b.knn_rank));
  assert.deepEqual(ids(resolveRoadmap(data, { current, eligible }).recommendations), F.online);
  const one = resolveRoadmap(data, { current, eligible, limit: 1 }).recommendations;
  assert.deepEqual(ids(one), [13]); assert.equal(one[0].rank, 1);
});

test('B1: the only weak topic, last of eleven and cut off by the model, still comes first at limit 1', () => {
  const eleven = Array.from({ length: 11 }, (_, i) => ({ topic_id: 40 + i, name: `T${i}`, knowledge: i === 10 ? 30 : null, level: i === 10 ? 'weak' : 'unassessed' }));
  const cur = new Map(eleven.map((t) => [t.topic_id, { knowledge: t.knowledge, level: t.level }]));
  const cat = eleven.map((t) => ({ topic_id: t.topic_id, topic_name: t.name, subject_id: 410, subject_name: 'DBMS' }));
  for (const shown of [eleven.slice(0, 7), eleven.slice(0, 10)]) { // a shortened list; the weak topic absent from KNN
    const out = resolveRoadmap(reco(shown), { current: cur, eligible: cat, limit: 1 }).recommendations;
    assert.deepEqual(ids(out), [50]);
    assert.equal(out[0].practised_by, 0); assert.doesNotMatch(out[0].reason, /similar learners went|learners like you/i);
  }
  const full = resolveRoadmap(reco(eleven), { current: cur, eligible: cat, limit: 1 }).recommendations;
  assert.deepEqual(ids(full), [50]);
});

test('B1: a student with 14 topics: the model lists at most 11, the weak ones it left out still come first', () => {
  const all = Array.from({ length: 14 }, (_, i) => ({ topic_id: 60 + i, name: `T${i}`, knowledge: i === 12 ? 61.9 : i === 13 ? 40 : null, level: i >= 12 ? 'weak' : 'unassessed' }));
  const cur = new Map(all.map((t) => [t.topic_id, { knowledge: t.knowledge, level: t.level }]));
  const cat = all.map((t) => ({ topic_id: t.topic_id, topic_name: t.name, subject_id: 410, subject_name: 'DBMS' }));
  const got = (limit) => ids(resolveRoadmap(reco(all.slice(0, 11)), { current: cur, eligible: cat, limit }).recommendations);
  assert.deepEqual(got(1), [73]);
  assert.deepEqual(got(3), [73, 72, 60]);
  assert.equal(got(null).length, 14);
  const page14 = all.map((t) => ({ topic_id: t.topic_id, name: t.name, subject: 'DBMS', subject_id: 410, knowledge: t.knowledge, level: t.level }));
  const api = resolveRoadmap(reco(all.slice(0, 11)), { current: cur, eligible: cat, limit: 10 });
  assert.deepEqual(ids(buildUpNext({ reco: api, topics: page14, levelOf: (id) => cur.get(id), limit: 10 })), ids(api.recommendations), 'the dashboard and the API disagree');
});

test('B2: a stale roadmap level never wins over the current estimate; reasons follow the final level', () => {
  const data = reco([{ topic_id: 13, name: 'N', knowledge: 55, level: 'weak' }, { topic_id: 15, name: 'S', knowledge: 30, level: 'weak' }]);
  const now = new Map([[13, { knowledge: 85, level: 'strong' }], [15, { knowledge: 61.9, level: 'weak' }]]);
  const cat = eligible.filter((t) => [13, 15].includes(t.topic_id));
  const out = resolveRoadmap(data, { current: now, eligible: cat }).recommendations;
  assert.deepEqual(ids(out), [15], 'a topic that became strong after a test is left out');
  assert.equal(out[0].knowledge, 61.9); assert.match(out[0].reason, /It is one of your weak topics\.$/);
  const dev = resolveRoadmap(data, { current: new Map([[13, { knowledge: 62, level: 'developing' }], [15, { knowledge: 0, level: 'weak' }]]), eligible: cat }).recommendations;
  assert.deepEqual(ids(dev), [15, 13]); assert.match(dev[1].reason, /still developing\.$/); assert.doesNotMatch(dev[1].reason, /weak topics/);
});

test('B2: evaluation starting levels label the row when that is the evidence (no knowledge state at hand)', () => {
  const data = reco([{ topic_id: 11, name: 'ER', level: 'unassessed' }, { topic_id: 15, name: 'SQL', level: 'unassessed' }]);
  const starts = new Map([[15, { score: 30, band: 'weak' }]]);
  const out = resolveRoadmap(data, { starts, eligible: eligible.filter((t) => [11, 15].includes(t.topic_id)) }).recommendations;
  assert.deepEqual(ids(out), [15, 11]);
  assert.match(out[0].reason, /Your starting level here is Weak, from your evaluation test\.$/);
});

test('B3: a weakest-first fallback is not a KNN order; unknown topics keep no number', () => {
  const data = reco([...F.topics].sort((a, b) => a.knn_rank - b.knn_rank), { fallback: 'weakest_first' });
  const out = resolveRoadmap(data, { current, eligible }).recommendations;
  assert.deepEqual(ids(out), F.offline);
  assert.equal(out.find((r) => r.topic_id === 11).knowledge, null);
  assert.equal(resolveRoadmap(null), null);
  assert.deepEqual(resolveRoadmap({ status: 'no_profile', recommendations: [] }, { current, eligible }).recommendations, [], 'no profile: the dashboard ranks the catalogue (see below)');
});

// ---------- the dashboard (useDashboardData -> buildUpNext) ----------
const levelOf = (id) => { const t = F.topics.find((x) => x.topic_id === id); return t ? { knowledge: t.knowledge, level: t.level } : { knowledge: null, level: 'unassessed' }; };
const page = F.topics.map((t) => ({ topic_id: t.topic_id, name: t.name, subject: 'DBMS', subject_id: 410, knowledge: t.knowledge, level: t.level }));
const apiRows = (rows) => ({ fallback: null, recommendations: rows.map((t) => ({ ...t, topic_name: t.name, subject_name: 'DBMS', subject_id: 410, rank: t.knn_rank, practised_by: 4, k: 10, reason: '4 of 10 similar learners went on to it.' })) });

test('dashboard: the roadmap answered (any order), the ML service down, an empty roadmap: one policy', () => {
  const shuffled = [F.topics[2], F.topics[0], F.topics[4], F.topics[1]].map((t) => ({ ...t }));
  assert.deepEqual(ids(buildUpNext({ reco: apiRows(F.topics), topics: page, levelOf, limit: 10 })), F.online);
  assert.deepEqual(ids(buildUpNext({ reco: apiRows(shuffled), topics: page, levelOf, limit: 10 })), F.online, 'the KNN rank, not the list order');
  assert.deepEqual(ids(buildUpNext({ reco: null, topics: page, levelOf, limit: 10 })), F.offline);
  assert.deepEqual(ids(buildUpNext({ reco: { recommendations: [] }, topics: page, levelOf, limit: 10 })), F.offline);
  assert.deepEqual(ids(buildUpNext({ reco: apiRows(F.topics), topics: page, levelOf, limit: 1 })), [13]);
  assert.deepEqual(ids(buildUpNext({ reco: null, topics: page, levelOf, limit: 1 })), [15]);
});

test('dashboard: the old bug (an unassessed ER lesson ahead of weak SQL at 56) is gone', () => {
  const rows = [{ topic_id: 41, name: 'ER', knowledge: null, level: 'unassessed', knn_rank: 1 }, { topic_id: 42, name: 'SQL', knowledge: 56, level: 'weak', knn_rank: 2 }];
  const lv = (id) => (id === 42 ? { knowledge: 56, level: 'weak' } : { knowledge: null, level: 'unassessed' });
  const out = buildUpNext({ reco: apiRows(rows), topics: rows.map(({ knn_rank, ...t }) => ({ ...t, subject: 'DBMS', subject_id: 410 })), levelOf: lv, limit: 10 });
  assert.deepEqual(ids(out), [42, 41]);
  assert.match(out[0].short, /similar learners|Weak/);
});

test('dashboard: a fallback row never claims similar learners; a refreshed level changes the words', () => {
  const out = buildUpNext({ reco: null, topics: page, levelOf, limit: 10 });
  for (const r of out) assert.doesNotMatch(`${r.short} ${r.reason}`, /similar learners|learners like you/i);
  const after = buildUpNext({ reco: apiRows(F.topics), topics: page, levelOf: (id) => (id === 13 ? { knowledge: 85, level: 'strong' } : levelOf(id)), limit: 10 });
  assert.deepEqual(ids(after), [15, 12, 11], 'a topic that became strong stays in the roadmap');
  const s = after.find((r) => r.topic_id === 15);
  assert.match(s.reason, /\(Weak\)/);
});

// ---------- Phase 1 corrections: only the student's current topics (topic 99 is from an old semester) ----------
const SQL42 = { topic_id: 42, topic_name: 'SQL', subject_id: 410, subject_name: 'DBMS' };
const lv = new Map([[42, { knowledge: 40, level: 'weak' }], [99, { knowledge: 30, level: 'weak' }]]);
const lvOf = (id) => lv.get(Number(id)) ?? { knowledge: null, level: 'unassessed' };
const ui42 = { topic_id: 42, name: 'SQL', subject: 'DBMS', subject_id: 410, ...lv.get(42) };
const ui99 = { topic_id: 99, name: 'Old topic', subject: 'Old subject', subject_id: 900, ...lv.get(99) };
const only99 = { status: 'ok', fallback: null, neighbours: { k: 5 }, recommendations: [{ topic_id: 99, rank: 1, topic_name: 'Old topic', reason: 'x' }] };

test('server: a topic outside the current catalogue never displaces an eligible weak one', () => {
  for (const limit of [1, 5, null]) assert.deepEqual(ids(resolveRoadmap(only99, { eligible: [SQL42], current: lv, limit }).recommendations), [42], `limit ${limit}`);
});
test('dashboard: the raw model rows are filtered again by the page catalogue', () => {
  for (const limit of [1, 5]) assert.deepEqual(ids(buildUpNext({ reco: only99, topics: [ui42], levelOf: lvOf, limit })), [42], `limit ${limit}`);
});
test('dashboard: old topics in the page’s own list are left out too, with the model down or answering', () => {
  for (const reco of [null, only99, resolveRoadmap(only99, { eligible: [SQL42], current: lv, limit: 1 })]) {
    assert.deepEqual(ids(buildUpNext({ reco, topics: [ui99, ui42], currentIds: [42], levelOf: lvOf, limit: 1 })), [42]);
  }
});
test('the chain mastery -> page -> Up next: history stays in the payload, the path shows current topics only', () => {
  const mastery = { current_topic_ids: [42, '43'], subjects: [
    { subject_id: 900, subject: 'Old subject', topics: [{ topic_id: 99, name: 'Old topic' }] },
    { subject_id: 410, subject: 'DBMS', topics: [{ topic_id: '42', name: 'SQL' }, { topic_id: 43, name: 'Normalization' }, { topic_id: 98, name: 'Removed' }] }] };
  const shown = upNextFile.currentSubjects(mastery);
  assert.deepEqual(shown.map((s) => [s.subject_id, s.topics.map((t) => Number(t.topic_id))]), [[410, [42, 43]]]);
  assert.equal(mastery.subjects.length, 2, 'the history was changed');
  assert.deepEqual(upNextFile.currentSubjects({ ...mastery, current_topic_ids: [] }), [], 'an empty catalogue: nothing to study');
  assert.equal(upNextFile.currentSubjects({ subjects: mastery.subjects }), null, 'a missing list is not an empty one');
  assert.equal(upNextFile.currentSubjects(undefined), undefined, 'loading');
});
test('empty, all strong and failed catalogues are three different answers', () => {
  const none = resolveRoadmap(only99, { eligible: [], current: lv });
  assert.deepEqual([none.recommendations, none.catalogue], [[], { current: 0, strong: 0 }]);
  const strong = resolveRoadmap(only99, { eligible: [SQL42], current: new Map([[42, { knowledge: 91, level: 'strong' }], [99, lv.get(99)]]) });
  assert.deepEqual([strong.recommendations, strong.catalogue], [[], { current: 1, strong: 1 }], 'an old topic replaced the strong current ones');
  assert.throws(() => resolveRoadmap(only99, { eligible: null, current: lv }), (e) => e.statusCode === 503);
  assert.deepEqual(resolveRoadmap({ status: 'no_profile', recommendations: [] }, { eligible: [SQL42], current: lv }).catalogue, { current: 1, strong: 0 });
  assert.deepEqual(buildUpNext({ reco: only99, topics: [], levelOf: lvOf, limit: 5 }), []);
  assert.deepEqual(buildUpNext({ reco: only99, topics: [{ ...ui42, knowledge: 91, level: 'strong' }, ui99], currentIds: [42], levelOf: (id) => (Number(id) === 42 ? { knowledge: 91, level: 'strong' } : lvOf(id)), limit: 5 }), []);
});
test('string ids, duplicates and stale names: one row, the catalogue’s own name and subject', () => {
  const data = { ...only99, recommendations: [
    { topic_id: '42', rank: 1, topic_name: 'Old SQL name', subject_id: 900, subject_name: 'Old', knowledge: 90, level: 'strong', reason: '3 of 5 similar learners went on to it. It is already strong.' },
    { topic_id: 42, rank: 2, topic_name: 'Again', reason: 'y' }, { topic_id: '99', rank: 3, topic_name: 'Old topic', reason: 'x' }] };
  const [r, ...more] = resolveRoadmap(data, { eligible: [{ ...SQL42, topic_id: '42' }], current: lv }).recommendations;
  assert.deepEqual([more.length, r.topic_id, r.topic_name, r.subject_id, r.subject_name, r.knowledge, r.level, r.knn_rank], [0, 42, 'SQL', 410, 'DBMS', 40, 'weak', 1]);
  assert.match(r.reason, /^3 of 5 similar learners went on to it\. It is one of your weak topics\.$/);
  const [u, ...rest] = buildUpNext({ reco: data, topics: [{ ...ui42, topic_id: '42' }], levelOf: lvOf, limit: 5 });
  assert.deepEqual([rest.length, u.topic_id, u.name, u.subject, u.subject_id], [0, 42, 'SQL', 'DBMS', 410]);
});
test('a late roadmap never swaps a lesson already on screen, in any subject tab; reasons and the rest follow it', () => {
  const T = (topic_id, subject_id, knowledge) => ({ topic_id, name: `T${topic_id}`, subject: `S${subject_id}`, subject_id, knowledge, level: knowledge === null ? 'unassessed' : 'weak' });
  const topics = [T(1, 10, 20), T(2, 10, 30), T(3, 20, 25), T(4, 20, 40), T(5, 20, null)];
  const levelOf = (id) => topics.find((t) => t.topic_id === Number(id));
  const early = buildUpNext({ reco: null, topics, levelOf });
  const keep = upNextFile.shownLessons(early);
  assert.deepEqual(keep, [1, 3], 'the first lesson, then the other tab’s');
  const reco = { fallback: false, recommendations: [4, 2, 3, 1].map((topic_id, i) => ({ topic_id, rank: i + 1, practised_by: 7, k: 12, mean_gain: 5, reason: '7 of 12 similar learners went on to it. It is one of your weak topics.' })) };
  assert.deepEqual(ids(buildUpNext({ reco, topics, levelOf })).slice(0, 2), [4, 2], 'without a lesson on screen the model decides');
  const late = buildUpNext({ reco, topics, levelOf, keep });
  assert.deepEqual(ids(late), [1, 3, 4, 2, 5]);
  assert.match(late[0].short, /7 of 12 similar learners/);
  assert.deepEqual(ids(buildUpNext({ reco, topics, levelOf, keep, limit: 1 })), [1]);
  assert.deepEqual(ids(buildUpNext({ reco, topics: topics.slice(1), levelOf, keep: [1, 3] }))[0], 3, 'a topic that is gone is not brought back');
});
