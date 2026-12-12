// Teacher (admin) content management, students, analytics and monitoring routes.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { api, fails, ok, shape } from '../lib/client.mjs';
import { PASSWORD, admin, closeDb, db, student, studentForm, unique } from '../lib/users.mjs';

let a; let s;
const get = (p) => ok('GET', p, { token: a.token });
const send = (m, p, body) => ok(m, p, { token: a.token, body });
const refuse = (m, p, body, status = 400) => fails(m, p, { token: a.token, body }, status);
before(async () => { a = await admin(); s = await student(); });
after(closeDb);

test('subjects: create, change, delete, and refuse bad input', async () => {
  const x = await send('POST', '/admin/subjects', { name: '  Compilers  ', description: 'Parsing' });
  shape(x, { id: 'number', name: 'string', description: 'string' });
  assert.equal(x.name, 'Compilers');
  const y = await send('PUT', `/admin/subjects/${x.id}`, { name: 'Compiler Design' });
  assert.equal(y.name, 'Compiler Design'); assert.equal(y.description, 'Parsing');
  await refuse('PUT', `/admin/subjects/${x.id}`, {});
  for (const body of [{}, { name: '' }, { name: 'A' }, { name: 'x'.repeat(201) }, { name: 'Fine', description: 5 }]) await refuse('POST', '/admin/subjects', body);
  await send('DELETE', `/admin/subjects/${x.id}`);
  await fails('GET', `/subjects/${x.id}`, { token: a.token }, 404);
  await refuse('DELETE', `/admin/subjects/${x.id}`, undefined, 404);
});

test('topics: create, change, delete, and refuse bad input', async () => {
  const x = await send('POST', '/admin/topics', { subject_id: 412, name: 'Greedy algorithms', difficulty: 'INTERMEDIATE', order_index: 2 });
  assert.ok(x.id > 0);
  const y = await send('PUT', `/admin/topics/${x.id}`, { name: 'Greedy method' });
  assert.equal(y.name, 'Greedy method'); assert.equal(y.difficulty, 'INTERMEDIATE');
  const list = await get('/admin/topics');
  assert.equal(list.find((t) => t.id === x.id).subject_name, 'Analysis and Design of Algorithms');
  for (const body of [{}, { subject_id: 'x', name: 'Fine' }, { subject_id: 412, name: 'A' }, { subject_id: 412, name: 'Fine', difficulty: 'HARD' }, { subject_id: 999999, name: 'Fine' }]) await refuse('POST', '/admin/topics', body);
  await refuse('PUT', `/admin/topics/${x.id}`, { difficulty: 'HARD' });
  await send('DELETE', `/admin/topics/${x.id}`);
  await refuse('DELETE', `/admin/topics/${x.id}`, undefined, 404);
});

test('resources: create (difficulty optional), change, delete, and refuse bad input', async () => {
  const x = await send('POST', '/admin/resources', { topic_id: 43, title: 'Normal forms sheet', resource_type: 'PDF', resource_url: 'https://example.com/nf.pdf' });
  const [[row]] = await db().execute('SELECT difficulty FROM learning_resources WHERE id = ?', [x.id]);
  assert.equal(row.difficulty, 'BEGINNER', 'the column default applies when no difficulty is sent');
  const y = await send('PUT', `/admin/resources/${x.id}`, { title: 'Normal forms, one page', duration: 5 });
  assert.equal(y.title, 'Normal forms, one page'); assert.equal(y.duration, 5);
  assert.ok((await get('/admin/resources?limit=500')).some((r) => r.id === x.id && r.topic_name === 'Normalization'));
  for (const body of [{}, { topic_id: 43, title: 'Fine', resource_type: 'SONG', resource_url: 'https://example.com' }, { topic_id: 43, title: 'Fine', resource_type: 'PDF' }, { topic_id: 999999, title: 'Fine', resource_type: 'PDF', resource_url: 'https://example.com' }]) await refuse('POST', '/admin/resources', body);
  for (const url of ['javascript:alert(1)', 'data:text/html,<script>1</script>', 'not a link']) await refuse('POST', '/admin/resources', { topic_id: 43, title: 'Bad link', resource_type: 'ARTICLE', resource_url: url });
  await refuse('PUT', `/admin/resources/${x.id}`, { resource_url: 'javascript:alert(1)' });
  await send('DELETE', `/admin/resources/${x.id}`);
  await refuse('DELETE', `/admin/resources/${x.id}`, undefined, 404);
});

test('quizzes and their questions: create, change, delete, and the question count follows', async () => {
  const q = await send('POST', '/admin/quizzes', { topic_id: 44, title: 'Locks quiz', difficulty: 'ADVANCED', time_limit: 120 });
  shape(q, { id: 'number', title: 'string', total_questions: 'number' });
  const form = { quiz_id: q.id, question_text: 'What does two-phase locking guarantee?', option_a: 'Serialisability', option_b: 'Speed', option_c: 'Durability', option_d: 'Nothing', correct_option: 'A' };
  const one = await send('POST', '/admin/questions', form);
  assert.equal(one.difficulty, 'MEDIUM');
  const count = async () => (await get('/admin/quizzes')).find((x) => x.id === q.id).total_questions;
  assert.equal(await count(), 1);
  assert.equal((await send('PUT', `/admin/questions/${one.id}`, { correct_option: 'B' })).correct_option, 'B');
  assert.equal((await send('PUT', `/admin/quizzes/${q.id}`, { title: 'Locking quiz' })).title, 'Locking quiz');
  assert.ok((await get('/admin/questions')).some((x) => x.id === one.id && x.quiz_title === 'Locking quiz'));
  assert.deepEqual((await get(`/admin/questions?quizId=${q.id}`)).map((x) => x.id), [one.id]);
  for (const body of [{}, { ...form, correct_option: 'E' }, { ...form, question_text: 'Hm' }, { ...form, option_c: '' }, { ...form, quiz_id: 999999 }]) await refuse('POST', '/admin/questions', body);
  for (const body of [{}, { topic_id: 44, title: 'Fine', difficulty: 'ADVANCED', time_limit: 5 }, { topic_id: 999999, title: 'Fine', difficulty: 'ADVANCED', time_limit: 60 }]) await refuse('POST', '/admin/quizzes', body);
  await send('DELETE', `/admin/questions/${one.id}`);
  assert.equal(await count(), 0);
  await refuse('DELETE', `/admin/questions/${one.id}`, undefined, 404);
  await send('DELETE', `/admin/quizzes/${q.id}`);
  await refuse('DELETE', `/admin/quizzes/${q.id}`, undefined, 404);
});

test('field names in an update are never turned into SQL', async () => {
  const q = await send('POST', '/admin/quizzes', { topic_id: 44, title: 'Probe quiz', difficulty: 'ADVANCED', time_limit: 120 });
  const [[before]] = await db().query('SELECT COUNT(*) AS n FROM users WHERE role = ?', ['ADMIN']);
  for (const key of ["title = 'hacked' WHERE 1=1 -- ", 'id', 'title=(SELECT password_hash FROM users LIMIT 1), description', 'nonsense']) {
    await api('PUT', `/admin/quizzes/${q.id}`, { token: a.token, body: { [key]: 'x' } });
    await api('PUT', '/admin/questions/1', { token: a.token, body: { [key]: 'x' } });
  }
  const [titles] = await db().query("SELECT id, title, description FROM quizzes WHERE id >= ? AND (title = 'hacked' OR title = 'x' OR description = 'x' OR title LIKE '$2%')", [q.id]);
  assert.deepEqual(titles, []);
  assert.equal((await get('/admin/quizzes')).find((x) => x.id === q.id)?.title, 'Probe quiz', 'the id was not changed either');
  const r = await api('PUT', `/admin/quizzes/${q.id}`, { token: a.token, body: { nonsense: 'x' } });
  assert.ok(r.status < 500, `unknown field: ${r.status}`);
  const [[after_]] = await db().query('SELECT COUNT(*) AS n FROM users WHERE role = ?', ['ADMIN']);
  assert.equal(after_.n, before.n);
  await send('DELETE', `/admin/quizzes/${q.id}`);
});

// Gmail ignores dots and capitals, so sign-up and sign-in store and look up the same plain form.
test('a teacher adds a student who can then sign in; the sign-up rules apply', async () => {
  const form = studentForm({ email: `First.Last.${unique()}@Gmail.com` });
  const made = await send('POST', '/admin/students', form);
  shape(made, { id: 'number', name: 'string', email: 'string' });
  assert.ok(!('password_hash' in made));
  const login = await api('POST', '/auth/login', { body: { email: form.email, password: form.password } });
  assert.equal(login.status, 200, `the new student cannot sign in: ${login.text}`);
  for (const bad of [{}, { ...studentForm(), password: 'short' }, { ...studentForm(), email: 'nope' }, { ...studentForm(), branch: 'XYZ' }, { ...studentForm(), semester: 9 }, { ...studentForm(), first_name: '' }]) await refuse('POST', '/admin/students', bad);
  await refuse('POST', '/admin/students', form, 409);
  await refuse('POST', '/admin/students', { ...studentForm(), usn: form.usn }, 409);
  await refuse('POST', '/admin/students', { ...studentForm(), role: 'ADMIN' });
});

test('student list, one student, and deleting a student removes everything of theirs', async () => {
  const x = await student();
  await ok('POST', '/sessions/start', { token: x.token, body: { topic_id: 42 } });
  const one = await get(`/admin/students/${x.id}`);
  assert.equal(one.email, x.email); assert.ok(!('password_hash' in one));
  const row = (await get('/admin/students?limit=500')).students.find((u) => u.id === x.id);
  shape(row, { id: 'number', name: 'string', email: 'string', device_label: 'string', refused_logins: 'number' });
  await fails('GET', `/admin/students/${a.id}`, { token: a.token }, 404); // a teacher is not a student
  await refuse('DELETE', `/admin/students/${a.id}`, undefined, 404);
  await send('DELETE', `/admin/students/${x.id}`);
  for (const t of ['learning_sessions', 'learning_progress', 'student_profiles', 'user_sessions', 'device_lock_events', 'kt_state_cache']) {
    const [cols] = await db().query(`SHOW COLUMNS FROM ${t} LIKE '%user_id%'`);
    const [[{ n }]] = await db().query(`SELECT COUNT(*) AS n FROM ${t} WHERE ${cols[0]?.Field ?? 'student_id'} = ?`, [x.id]);
    assert.equal(n, 0, `${t} still has rows of the deleted student`);
  }
  await fails('GET', '/auth/me', { token: x.token }, 401);
});

test('analytics answer with numbers and lists', async () => {
  shape(await get('/admin/analytics/overview'), { total_students: 'number', total_subjects: 'number', total_topics: 'number', total_quizzes: 'number', total_resources: 'number', total_quizzes_taken: 'number', active_sessions_today: 'number' });
  shape(await get('/admin/analytics/performance'), { difficult_topics: 'array', popular_resources: 'array', most_difficult_topics: 'array', most_popular_subjects: 'array', active_students: 'number' });
  const t = await get('/admin/analytics/trends');
  shape(t, { active_students: 'array', daily_attempts: 'array', daily_registrations: 'array' });
  const [[top]] = await db().query("SELECT COUNT(*) AS n FROM assessment_attempts WHERE kind = 'topic' AND status = 'completed' GROUP BY user_id ORDER BY n DESC LIMIT 1");
  assert.equal(t.active_students[0].quizzes_taken, top.n);
});

test('the monitor lists every student once, without the teacher, and matches the single-student page', async () => {
  const all = await get('/admin/monitor/cohort');
  const ids = all.students.map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(all.kpis.total_students, ids.length);
  const [[{ n }]] = await db().query("SELECT COUNT(*) AS n FROM users WHERE role = 'STUDENT'");
  assert.equal(ids.length, n);
  const real = await get('/admin/monitor/cohort?include_synthetic=0');
  assert.ok(real.students.every((x) => !x.is_synthetic)); assert.equal(real.kpis.synthetic_students, 0);
  const one = await get('/admin/monitor/students/102');
  const listed = all.students.find((x) => x.id === 102);
  for (const k of ['tests', 'evaluations', 'study_minutes', 'engagement', 'total_xp', 'last_active']) assert.deepEqual(one[k], listed[k], k);
});

test('device lock switch: needs a real true or false', async () => {
  assert.equal((await get('/admin/device-lock')).enabled, true);
  for (const enabled of [undefined, 'yes', 1, null]) await refuse('PUT', '/admin/device-lock', { enabled });
  assert.equal((await send('PUT', '/admin/device-lock', { enabled: false })).enabled, false);
  assert.equal((await send('PUT', '/admin/device-lock', { enabled: true })).enabled, true);
  await send('POST', `/admin/students/${s.id}/reset-device`);
  await refuse('POST', `/admin/students/${a.id}/reset-device`, undefined, 404);
});

test('PASSWORD used by the fixtures follows the sign-up rules', () => { assert.match(PASSWORD, /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/); });
