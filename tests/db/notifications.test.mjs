// The bell's list is read oldest first and turned round: the same list as newest first gave, and no error 8133 on TiDB's
// test server when a notification is saved at that moment (docs/PHASE1_GITHUB_DATABASE_ERROR.md).
import test, { after, before, mock } from 'node:test';
import assert from 'node:assert/strict';
import { openServices, person } from '../lib/in-process.mjs';
import { connect } from '../lib/db.mjs';
import { dbTarget } from '../lib/env.mjs';

let s; let db; let list; let notify;
before(async () => { s = await openServices('bell'); db = s.db; ({ listNotifications: list, notify } = s.notifications); });
after(() => s?.drop());
const send = (users, title, refKey = null) => notify(users.map((u) => u.id), { type: 'announcement', title, body: `About ${title}`, link: '/x', refKey });

test('the bell: the newest 30 of this student, newest first, with what was read and how many were not', async () => {
  const [u, other, none] = [await person(db), await person(db), await person(db)];
  for (let i = 1; i <= 35; i += 1) { await send(i % 2 ? [u, other] : [other, u], `N${i}`); if (i % 5 === 0) await send([other], `Only the other ${i}`); }
  const titles = (from, count) => Array.from({ length: count }, (_, i) => `N${from - i}`);
  const all = await list(u.id); assert.deepEqual([all.items.map((x) => x.title), all.unread], [titles(35, 30), 35]);
  assert.deepEqual(Object.keys(all.items[0]).sort(), ['body', 'created_at', 'id', 'link', 'read', 'read_at', 'title', 'type']);
  const third = all.items[2]; const read = await s.notifications.markRead(u.id, third.id);
  assert.deepEqual([read.unread, read.items.filter((x) => x.read).map((x) => x.title)], [34, ['N33']]);
  for (const [limit, count] of [[1, 1], ['7', 7], [100, 35], [1000, 35], [-3, 1], ['x', 30], [undefined, 30]]) assert.deepEqual((await list(u.id, limit)).items.map((x) => x.title), titles(35, count), `limit ${limit}`);
  assert.deepEqual(await list(none.id), { unread: 0, items: [] });
  assert.equal((await s.notifications.markAllRead(u.id)).unread, 0); assert.equal((await list(other.id)).unread, 42);
});

test('a notification saved while the list is read is not seen by that read, and is no error', async () => {
  const u = await person(db); for (const t of ['first', 'second']) await send([u], t);
  const seen = []; const real = { execute: s.pool.execute.bind(s.pool), query: s.pool.query.bind(s.pool) };
  for (const how of ['execute', 'query']) mock.method(s.pool, how, (sql, args) => { if (/FROM notifications/.test(sql)) seen.push({ sql, args }); return real[how](sql, args); });
  try { await list(u.id); } finally { mock.restoreAll(); }
  assert.ok(seen.length >= 2); for (const { sql } of seen) assert.doesNotMatch(sql, /\bDESC\b/i);
  const reader = await connect({ target: dbTarget(), name: s.name });
  try {
    for (const [i, { sql, args }] of seen.entries()) {
      const [before_] = await reader.query(sql, args);
      await reader.query('START TRANSACTION WITH CONSISTENT SNAPSHOT'); await reader.query('SELECT id FROM users WHERE id = ?', [u.id]);
      await send([u], `meanwhile ${i}`);
      assert.deepEqual((await reader.query(sql, args))[0], before_, sql); // TiDB's test server gave error 8133 here, read newest first
      await reader.query('COMMIT'); assert.equal((await list(u.id)).items[0].title, `meanwhile ${i}`);
    }
  } finally { await reader.end(); }
});
