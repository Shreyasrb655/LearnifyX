// Student routes outside the tests: profile, subjects, lessons, resources, old quizzes, sessions,
// recommendations, rewards, videos, personalisation, Steve, notifications.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { api, fails, ok, shape } from '../lib/client.mjs';
import { admin, closeDb, db, signIn, student, unique } from '../lib/users.mjs';
import { BACKEND } from '../lib/env.mjs';
import { TOPICS } from '../fixtures/seed.mjs';

let s; let other; let a;
const get = (p, who = s) => ok('GET', p, { token: who.token });
const send = (m, p, body, who = s) => ok(m, p, { token: who.token, body });
const refuse = (m, p, body, status = 400, who = s) => fails(m, p, { token: who.token, body }, status);
before(async () => { s = await student(); other = await student(); a = await admin(); });
after(closeDb);

test('profile: read, change, keep signing in with the new email, refuse bad values', async () => {
  const x = await student();
  const p = await get('/students/profile', x);
  shape(p, { id: 'number', first_name: 'string', last_name: 'string', email: 'string', usn: 'string', branch: 'string', semester: 'number' });
  assert.ok(!('password_hash' in p));
  const email = `New.Address.${unique()}@Gmail.com`;
  const q = await send('PUT', '/students/profile', { first_name: ' Anu ', last_name: 'Rao', email }, x);
  assert.equal(q.name, 'Anu Rao'); assert.equal(q.first_name, 'Anu');
  const login = await signIn(x, { email });
  assert.equal(login.status, 200, 'the changed email must work at the next sign-in');
  const t = { ...x, token: login.json.data.token };
  for (const bad of [{ email: 'not-an-email' }, { first_name: 'x'.repeat(101) }, { email: ['a@b.c'] }, { bio: 'x'.repeat(2001) }]) await refuse('PUT', '/students/profile', bad, 400, t);
  await refuse('PUT', '/students/profile', { email: s.email }, 409, t);
  // usn, branch, semester and role are not editable here
  const r = await send('PUT', '/students/profile', { first_name: 'Anu', usn: 'HACK', branch: 'ECE', semester: 1, role: 'ADMIN' }, t);
  assert.equal(r.usn, p.usn); assert.equal(r.branch, 'ISE'); assert.equal(r.semester, 4); assert.equal(r.role, 'STUDENT');
});

test('subjects and topics: lists, one subject, topics by subject, lesson', async () => {
  const mine = await get('/subjects/mine');
  assert.deepEqual(mine.subjects.map((x) => x.id).sort(), [410, 411, 412, 413]);
  const dbms = mine.subjects.find((x) => x.id === 410);
  assert.deepEqual(dbms.topics.map((t) => t.id), [40, 41, 42, 43, 44]);
  assert.ok(dbms.topics.every((t) => t.has_lesson === true));
  assert.deepEqual(dbms.topics.map((t) => t.question_count > 0), [false, false, true, true, false], 'only topics with checked tasks have a test');
  assert.ok((await get('/subjects')).length > 80);
  assert.equal((await get('/subjects/410')).topics.length, 5);
  assert.equal((await get('/subjects/410/topics')).topics.length, 5);
  const topics = await get('/topics?subjectId=410');
  assert.deepEqual(topics.map((t) => t.id), [40, 41, 42, 43, 44]);
  await refuse('GET', '/topics');
  shape(await get('/topics/42'), { id: 'number', name: 'string', learning_resources: 'array', quizzes: 'array' });
  for (const [id] of TOPICS) {
    const l = await get(`/topics/${id}/lesson`);
    shape(l, { topic: 'object', lesson: 'object', mastery: 'object', test: 'object' });
    assert.ok(l.lesson.scene.chapters.length >= 3 && l.lesson.approaches, `topic ${id} has no scene lesson`);
  }
});

test('the sign-up subject picker', async () => {
  assert.deepEqual((await ok('GET', '/subjects/by-selection?branch=CV&semester=3')).map((x) => x.name), ['Strength of Materials', 'Surveying']);
  assert.ok((await ok('GET', '/subjects/by-selection?branch=ISE&semester=1&cycle=physics')).some((x) => x.name === 'Engineering Physics'));
  for (const q of ['', '?branch=ISE', '?branch=XX&semester=4', '?branch=ISE&semester=9', '?branch=ISE&semester=1', '?branch=ISE&semester=2&cycle=maths']) await fails('GET', `/subjects/by-selection${q}`, {}, 400);
  assert.ok((await ok('GET', '/auth/subjects')).length > 80);
});

test('a first-year student sees the subjects of their cycle', async () => {
  const x = await student({ semester: 1, cycle: 'chemistry' });
  assert.ok((await get('/subjects/mine', x)).subjects.some((q) => q.name === 'Engineering Chemistry'));
});

test('resources: list, open, mark complete once, and progress follows', async () => {
  const x = await student();
  assert.deepEqual((await get('/resources?topicId=42', x)).map((r) => r.is_completed), [0, 0]);
  await refuse('GET', '/resources');
  assert.equal((await get('/resources/1', x)).title, 'SQL cheat sheet');
  await send('POST', '/resources/1/complete', undefined, x);
  await send('POST', '/resources/1/complete', undefined, x); // twice is fine, counted once
  const p = (await get('/progress/topics', x)).find((t) => t.topic_id === 42);
  assert.equal(p.resources_completed, 1); assert.equal(Number(p.completion_percentage), 50);
  const overall = (await get('/progress', x)).find((q) => q.subject_id === 410);
  assert.equal(overall.topics_with_progress, 1); assert.equal(overall.overall_completion, 50);
});

test('old quizzes: start, submit, result, history, performance', async () => {
  const x = await student();
  assert.equal((await get('/quizzes?topicId=42', x))[0].attempt_count, 0);
  assert.ok((await get('/quizzes', x)).length >= 1);
  const quiz = await get('/quizzes/1', x);
  assert.ok(quiz.questions.every((q) => !('correct_option' in q) && !('explanation' in q)), 'the key must not be sent');
  const at = await send('POST', '/quizzes/1/start', undefined, x);
  const answers = [{ question_id: 1, selected_option: 'A', time_taken: 5 }, { question_id: 2, selected_option: 'A' }, { question_id: 3, selected_option: 'C' }];
  await refuse('POST', '/quizzes/1/submit', { answers }, 400, x);
  await refuse('POST', '/quizzes/1/submit', { attemptId: at.id, answers: [{ question_id: 1, selected_option: 'E' }] }, 400, x);
  await refuse('POST', '/quizzes/1/submit', { attemptId: at.id, answers: Array(3).fill(answers[0]) }, 400, x); // one right answer sent three times
  await refuse('POST', '/quizzes/1/submit', { attemptId: at.id, answers: [{ question_id: 99999, selected_option: 'A' }] }, 400, x);
  await refuse('POST', '/quizzes/1/submit', { attemptId: at.id, answers }, 404, other); // someone else's attempt
  const r = await send('POST', '/quizzes/1/submit', { attemptId: at.id, answers }, x);
  assert.equal(Number(r.percentage).toFixed(2), '66.67'); assert.equal(r.correct_answers, 2); assert.equal(r.wrong_answers, 1);
  await refuse('POST', '/quizzes/1/submit', { attemptId: at.id, answers }, 400, x);
  const res = await get(`/quizzes/attempts/${at.id}`, x);
  assert.equal(res.answers.length, 3); assert.equal(res.answers[1].correct_option, 'B');
  await refuse('GET', `/quizzes/attempts/${at.id}`, undefined, 404, other);
  const h = await get('/quizzes/history?page=1&limit=5', x);
  assert.equal(h.total, 1); assert.equal(h.data[0].quiz_title, 'SQL basics quiz');
  const o = await get('/performance/overview', x);
  assert.equal(o.total_attempts, 1); assert.equal(Math.round(o.best_score), 67); assert.equal(Math.round(o.overall_average), 67);
  assert.equal((await get('/performance/topics', x))[0].topic_id, 42);
  assert.equal((await get('/performance/trends?limit=3', x)).length, 1);
});

test('old quizzes: two submits at the same moment count once', async () => {
  const x = await student();
  const at = await send('POST', '/quizzes/1/start', undefined, x);
  const body = { attemptId: at.id, answers: [{ question_id: 1, selected_option: 'A' }] };
  const both = await Promise.all([1, 2, 3].map(() => api('POST', '/quizzes/1/submit', { token: x.token, body })));
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 400, 400]);
  const [[{ n }]] = await db().execute('SELECT COUNT(*) AS n FROM quiz_answers WHERE attempt_id = ?', [at.id]);
  assert.equal(n, 1);
});

test('study sessions: start, end once, only your own', async () => {
  const { session_id: id } = await send('POST', '/sessions/start', { topic_id: 42 });
  await refuse('POST', `/sessions/${id}/end`, undefined, 404, other);
  await send('POST', `/sessions/${id}/end`);
  await refuse('POST', `/sessions/${id}/end`);
  await refuse('POST', '/sessions/start', {});
  await refuse('POST', '/sessions/start', { topic_id: 99999 }, 404);
});

test('recommendations: own subjects only, dismissing sticks, parallel loads never double them', async () => {
  const x = await student();
  const first = await get('/recommendations', x);
  assert.ok(first.length > 0 && first.length <= 6);
  assert.ok(first.every((r) => r.topic_id >= 40 && r.topic_id <= 50));
  await refuse('POST', `/recommendations/${first[0].id}/dismiss`, undefined, 404, other);
  const again = await get('/recommendations', x);
  await send('POST', `/recommendations/${again[0].id}/dismiss`, undefined, x);
  for (const list of await Promise.all(Array.from({ length: 8 }, () => get('/recommendations', x)))) {
    assert.equal(new Set(list.map((r) => r.topic_id)).size, list.length, 'pages loaded at the same moment show a topic twice');
  }
  const now = await get('/recommendations', x);
  assert.equal(new Set(now.map((r) => r.topic_id)).size, now.length, 'a topic is recommended twice');
  const [[{ n }]] = await db().execute('SELECT COUNT(*) AS n FROM recommendations WHERE user_id = ? AND is_dismissed = 0', [x.id]);
  assert.equal(n, now.length);
  assert.ok(!now.some((r) => r.topic_id === again[0].topic_id), 'a dismissed topic came back');
});

test('rewards and Steve’s looks', async () => {
  const x = await student();
  const r = await get('/rewards', x);
  shape(r, { total_xp: 'number', current_streak: 'number', longest_streak: 'number', badges: 'array', skins: 'array', quests: 'array', level: 'object', selected_skin: 'string' });
  assert.equal(r.total_xp, 0); assert.equal(r.level.level, 1);
  await refuse('POST', '/rewards/skin', { skin_key: 'byte' }, 403, x);
  await refuse('POST', '/rewards/skin', { skin_key: 'ocean' }, 400, x);
  await refuse('POST', '/rewards/skin', {}, 400, x);
  await db().execute('INSERT INTO user_rewards (user_id, total_xp) VALUES (?, 120) ON DUPLICATE KEY UPDATE total_xp = 120', [x.id]);
  await send('POST', '/rewards/skin', { skin_key: 'byte' }, x);
  assert.equal((await get('/rewards', x)).selected_skin, 'byte');
});

test('videos: three picks, feedback, the two-question check, and the teacher’s view of it', async () => {
  const x = await student();
  const v = await get('/students/me/videos?topicId=42', x);
  assert.equal(v.videos.length, 3); shape(v.videos[0], { id: 'number', youtubeId: 'string', title: 'string', level: 'string', pace: 'string', whyLine: 'string' });
  assert.equal((await get('/students/me/videos?topicId=42&limit=1', x)).videos.length, 1);
  for (const q of ['', '?topicId=abc', '?topicId=42&limit=0']) await refuse('GET', `/students/me/videos${q}`, undefined, 400, x);
  const id = v.videos[0].id;
  await refuse('GET', `/students/me/videos/${id}/check`, undefined, [400, 403, 409], x); // not watched yet
  for (const bad of [{}, { helpful: 'yes' }]) await refuse('POST', `/students/me/videos/${id}/feedback`, bad, 400, x);
  await send('POST', `/students/me/videos/${id}/feedback`, { opened: true, context: 'lesson_end' }, x);
  await send('POST', `/students/me/videos/${id}/feedback`, { watched: true, seconds: 45 }, x);
  assert.deepEqual(await send('POST', `/students/me/videos/${id}/feedback`, { helpful: false }, x), { videoId: id, helpful: 0, watched: true });
  const c = await get(`/students/me/videos/${id}/check`, x);
  assert.equal(c.questions.length, 2); assert.ok(c.questions.every((q) => !('correct' in q) && !('explanation' in q)));
  const done = await send('POST', `/students/me/videos/${id}/check`, { answers: {} }, x);
  assert.equal(done.passed, false); assert.equal(done.total, 2);
  const next = await get(`/students/me/videos/${id}/check`, x); // a second check asks other questions
  assert.ok(next.questions.every((q) => !c.questions.some((o) => o.id === q.id)));
  const bank = JSON.parse(fs.readFileSync(path.join(BACKEND, 'scripts/content/video_checks_ise4.json'), 'utf8')).topics['42'];
  const key = Object.fromEntries(next.questions.map((q) => [q.id, bank.find((b) => b.id === q.id).correct]));
  assert.equal((await send('POST', `/students/me/videos/${id}/check`, { answers: key }, x)).passed, true);
  const seen = await ok('GET', `/admin/students/${x.id}/videos`, { token: a.token });
  assert.equal(seen[0].videoId, id); assert.equal(seen[0].helpful, false); assert.equal(seen[0].watchSeconds, 45); assert.equal(seen[0].check.passed, true);
});

test('videos: the teacher adds (checked with YouTube), edits, hides', async () => {
  const yt = unique('v').slice(-8).padStart(11, 'newVideo_01');
  const add = (body, status) => (status ? refuse('POST', '/admin/videos', body, status, a) : send('POST', '/admin/videos', body, a));
  const x = await add({ topicId: 42, url: `https://youtu.be/${yt}?t=3`, kind: 'recap', level: 'basic', minutes: 4 });
  assert.equal(x.youtubeId, yt); assert.equal(x.title, `Mock video ${yt}`); assert.equal(x.level, 'basic');
  await add({ topicId: 42, url: `https://www.youtube.com/watch?v=${yt}` }, 400); // already there
  for (const url of ['https://vimeo.com/12345', 'https://evil.example/watch?v=newVideo_02', '', null, 'https://youtu.be/dead_video1', 'https://youtu.be/noem_video1']) await add({ topicId: 42, url }, 400);
  await add({ topicId: 99999, url: 'https://youtu.be/newVideo_03' }, 404);
  const y = await send('PATCH', `/admin/videos/${x.id}`, { level: 'advanced', pace: 'dense' }, a);
  assert.equal(y.level, 'advanced'); assert.equal(y.pace, 'dense'); assert.equal(y.classifiedBy, 'admin');
  for (const bad of [{}, { level: 'expert' }, { pace: 'fast' }]) await refuse('PATCH', `/admin/videos/${x.id}`, bad, 400, a);
  assert.equal((await send('PATCH', `/admin/videos/${x.id}`, { approved: false }, a)).approved, false);
  assert.equal((await ok('GET', '/admin/videos?topicId=42', { token: a.token })).videos.find((q) => q.id === x.id).approved, false);
  await db().execute('DELETE FROM videos WHERE id = ?', [x.id]);
});

test('personalisation: open a lesson, switch approach, record missions and misconceptions', async () => {
  const x = await student();
  const st = await send('POST', '/personalise/topics/42/start', {}, x);
  shape(st, { profile: 'object', choice: 'object', available: 'array' });
  assert.equal(st.available.length, 5);
  for (const ap of st.available.map((q) => q.approach)) assert.equal((await send('PUT', '/personalise/topics/42/approach', { approach: ap }, x)).choice.approach, ap);
  await refuse('PUT', '/personalise/topics/42/approach', { approach: 'osmosis' }, 400, x);
  const m = { approach: 'story', chapter_id: 'c1', mission_id: 'm1', outcome: 'completed', duration_ms: 20000, wrong_moves: 1, hints: 0 };
  await send('POST', '/personalise/topics/42/missions', m, x);
  for (const bad of [{ ...m, approach: 'x' }, { ...m, outcome: 'won' }, {}]) await refuse('POST', '/personalise/topics/42/missions', bad, 400, x);
  const mc = { misconception_id: 'sql.where_having', mission_id: 'm1', approach: 'story', event: 'fired' };
  assert.equal((await send('POST', '/personalise/topics/42/misconceptions', mc, x)).remediate, false);
  assert.equal((await send('POST', '/personalise/topics/42/misconceptions', mc, x)).remediate, true, 'the second time opens the mini-lesson');
  await send('POST', '/personalise/topics/42/misconceptions', { ...mc, event: 'remediated' }, x);
  assert.equal((await send('POST', '/personalise/topics/42/misconceptions', mc, x)).remediate, false);
  await refuse('POST', '/personalise/topics/42/misconceptions', {}, 400, x);
  shape(await get('/personalise/topics/42/profile', x), { profile: 'object', recommended: 'object' });
  const seen = await ok('GET', `/personalise/admin/students/${x.id}`, { token: a.token });
  assert.ok(seen.choices.length >= 6); assert.equal(seen.profiles[0].topic_id, 42);
});

test('Ask Steve: answers, uses the lesson, stays polite when the AI is down, hints on tests only', async () => {
  for (const base of ['/steve', '/koji']) {
    shape(await send('POST', `${base}/chat`, { message: 'What is a join?', topic_id: 42 }), { reply: 'string', modelUsed: 'string' });
    shape(await get(`${base}/brief?topic_id=42`), { first_name: 'string', weak_topics: 'array' });
  }
  assert.match((await send('POST', '/steve/chat', { message: 'What is a join?', topic_id: 42 })).reply, /lesson open/);
  assert.doesNotMatch((await send('POST', '/steve/chat', { message: 'Hello', history: [{ role: 'user', text: 'Hi' }, { role: 'assistant', text: 'Hey' }] })).reply, /lesson open/);
  assert.match((await send('POST', '/steve/chat', { message: 'One model busy [[steve-busy]]' })).reply, /One model busy/);
  await refuse('POST', '/steve/chat', { message: 'Please [[steve-down]]' }, 503);
  for (const bad of [{}, { message: '' }, { message: 'x'.repeat(2001) }, { message: 'Hi', history: 'x' }, { message: 'Hi', history: [{ role: 'system', text: 'x' }] }, { message: 'Hi', topic_id: 'x' }]) await refuse('POST', '/steve/chat', bad);
  await refuse('POST', '/steve/chat', { message: 'Hi', topic_id: 99999 }, 404);
  const [[q]] = await db().query("SELECT id FROM assessment_questions WHERE qtype = 'task' AND is_evaluation = 0 AND task_verified = 1 ORDER BY id LIMIT 1");
  const [[e]] = await db().query('SELECT id FROM assessment_questions WHERE is_evaluation = 1 AND is_active = 1 ORDER BY id LIMIT 1');
  for (const base of ['/steve', '/koji']) shape(await send('POST', `${base}/hint`, { question_id: q.id, message: 'I am stuck' }), { hint: 'string' });
  await refuse('POST', '/steve/hint', { question_id: e.id }, 403);
  await refuse('POST', '/steve/hint', { question_id: 99999999 }, 404);
});

test('announcements reach the right students; the bell counts, opens one, opens all', async () => {
  const x = await student(); const cv = await student({ branch: 'CV', semester: 3 });
  const before_ = (await get('/notifications', x)).unread;
  const sent = await ok('POST', '/admin/announcements', { token: a.token, body: { title: 'Lab moved', body: 'Lab is in room 4 today.', branch: 'ISE', semester: 4 } });
  assert.ok(sent);
  const n = await get('/notifications', x);
  assert.equal(n.unread, before_ + 1); assert.equal(n.items[0].title, 'Lab moved');
  assert.ok(!(await get('/notifications', cv)).items.some((i) => i.title === 'Lab moved'), 'another class got it too');
  await refuse('POST', `/notifications/${n.items[0].id}/read`, undefined, 404, cv);
  await send('POST', `/notifications/${n.items[0].id}/read`, undefined, x);
  assert.equal((await get('/notifications', x)).unread, before_);
  await send('POST', '/notifications/read-all', undefined, x);
  assert.equal((await get('/notifications', x)).unread, 0);
  assert.equal((await ok('GET', '/admin/announcements', { token: a.token }))[0].title, 'Lab moved');
  await ok('POST', '/admin/announcements', { token: a.token, body: { title: 'College closed', body: 'No classes on Friday.' } }); // no class picked: everyone
  for (const u of [x, cv]) assert.equal((await get('/notifications', u)).items[0].title, 'College closed');
  for (const bad of [{}, { title: { a: 1 }, body: 'Fine' }, { title: 'Fine title', body: ['x'] }, { title: 'x', body: 'Too short a title' }, { title: 'Fine title', body: '' }, { title: 'Fine title', body: 'x'.repeat(501) }, { title: 'Fine title', body: 'Fine', branch: 'XX', semester: 4 }]) await refuse('POST', '/admin/announcements', bad, 400, a);
});

test('profile: a student with no profile row yet gets one on the first change', async () => {
  const x = await student();
  await db().execute('DELETE FROM student_profiles WHERE user_id = ?', [x.id]);
  await send('PUT', '/students/profile', { bio: 'Likes SQL' }, x);
  const [[row]] = await db().execute('SELECT bio FROM student_profiles WHERE user_id = ?', [x.id]);
  assert.equal(row?.bio, 'Likes SQL');
});
