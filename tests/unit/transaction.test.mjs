// withTransaction: which errors are run again, how often, and that foreign key checks always come back on
// before a connection returns to the pool (CI runs 1 and 2 on TiDB: hand-ins of a whole class at once).
import './../lib/unit-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { isRetryable, withTransaction } from '../../backend/src/utils/transaction.js';

/** A pool whose connections record every statement and their fate. */
function fakePool({ failRestore = false } = {}) {
  const log = [];
  let n = 0;
  return {
    log,
    async getConnection() {
      const id = ++n;
      const say = (s) => log.push(`${id}:${s}`);
      return {
        query: async (sql) => {
          say(sql);
          if (failRestore && sql === 'SET SESSION foreign_key_checks = 1') throw new Error('lost connection');
        },
        beginTransaction: async () => say('BEGIN'),
        commit: async () => say('COMMIT'),
        rollback: async () => say('ROLLBACK'),
        release: () => say('release'),
        destroy: () => say('destroy'),
      };
    },
  };
}
const dbError = (errno, message = 'x', code) => Object.assign(new Error(message), { errno, code });

test('which errors run the whole transaction again', () => {
  assert.ok(isRetryable(dbError(1213, 'Deadlock found when trying to get lock')));
  assert.ok(isRetryable(dbError(9007, 'Write conflict')));
  assert.ok(isRetryable(dbError(1105, 'pessimistic lock retry limit reached')));
  assert.ok(!isRetryable(dbError(1105, 'something else')));
  assert.ok(!isRetryable(dbError(1062, 'Duplicate entry')));
  assert.ok(!isRetryable(new Error('a bug')));
  assert.ok(!isRetryable(undefined));
});

test('a deadlock is retried from the start, and the result of the run that commits is returned', async () => {
  const db = fakePool();
  let runs = 0;
  const out = await withTransaction(async () => { runs += 1; if (runs < 3) throw dbError(1213, 'Deadlock'); return 'done'; }, { db });
  assert.equal(out, 'done');
  assert.equal(runs, 3);
  assert.equal(db.log.filter((l) => l.endsWith(':ROLLBACK')).length, 2);
  assert.equal(db.log.filter((l) => l.endsWith(':COMMIT')).length, 1);
  assert.equal(db.log.filter((l) => l.endsWith(':release')).length, 3, 'every connection goes back');
});

test('retries are bounded: after `tries` deadlocks the error reaches the caller', async () => {
  const db = fakePool();
  let runs = 0;
  await assert.rejects(withTransaction(async () => { runs += 1; throw dbError(1213, 'Deadlock'); }, { db, tries: 3 }), /Deadlock/);
  assert.equal(runs, 3);
  assert.equal(db.log.filter((l) => l.endsWith(':COMMIT')).length, 0);
});

test('any other error is not retried', async () => {
  const db = fakePool();
  let runs = 0;
  await assert.rejects(withTransaction(async () => { runs += 1; throw dbError(1062, 'Duplicate entry'); }, { db }), /Duplicate/);
  assert.equal(runs, 1);
  let again = 0;
  await withTransaction(async () => { again += 1; if (again === 1) throw dbError(1062, 'dup', 'ER_DUP_ENTRY'); }, { db, alsoRetry: ['ER_DUP_ENTRY'] });
  assert.equal(again, 2, 'alsoRetry adds a code');
});

test('foreign key checks: off only inside the transaction, back on before release, also after a failure', async () => {
  for (const fail of [false, true]) {
    const db = fakePool();
    const run = withTransaction(async () => { if (fail) throw new Error('boom'); }, { db, foreignKeyChecks: false });
    if (fail) await assert.rejects(run, /boom/); else await run;
    const s = db.log.map((l) => l.replace(/^\d+:/, ''));
    assert.ok(s.indexOf('SET SESSION foreign_key_checks = 0') < s.indexOf('BEGIN'));
    assert.ok(s.indexOf('SET SESSION foreign_key_checks = 1') < s.indexOf('release'));
    assert.equal(s.at(-1), 'release');
  }
  const plain = fakePool();
  await withTransaction(async () => {}, { db: plain });
  assert.ok(!plain.log.some((l) => l.includes('foreign_key_checks')), 'left alone by default');
});

test('READ COMMITTED is set right before the transaction starts: on TiDB any statement in between uses it up', async () => {
  for (const foreignKeyChecks of [true, false]) {
    const db = fakePool(); let runs = 0;
    await withTransaction(async () => { runs += 1; if (runs < 3) throw dbError(1213, 'Deadlock'); }, { db, foreignKeyChecks });
    const s = db.log.map((l) => l.replace(/^\d+:/, '')); const starts = s.flatMap((l, i) => (l === 'BEGIN' ? [s[i - 1]] : []));
    assert.deepEqual(starts, Array(3).fill('SET TRANSACTION ISOLATION LEVEL READ COMMITTED'));
  }
});

test('a connection whose checks cannot be turned back on is destroyed, never reused', async () => {
  const db = fakePool({ failRestore: true });
  await withTransaction(async () => 1, { db, foreignKeyChecks: false });
  assert.deepEqual(db.log.filter((l) => /release|destroy/.test(l)), ['1:destroy']);
});
