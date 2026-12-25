import pool from '../config/database.js';

// Deadlock (MySQL, MariaDB, TiDB) and TiDB's write-conflict / schema-changed errors: the database undid
// the whole transaction and says "run it again".
const RETRY_ERRNO = new Set([1213, 8002, 8022, 8028, 9007]);
// TiDB also gives up on a pessimistic lock it had to retry too often, as a generic errno 1105.
const RETRY_MESSAGE = /pessimistic lock retry limit reached/i;
export const isRetryable = (err) => RETRY_ERRNO.has(err?.errno) || (err?.errno === 1105 && RETRY_MESSAGE.test(err?.message ?? ''));

/**
 * Runs fn(conn) in a transaction: commit when it returns, rollback when it throws. A transaction the
 * database gave up on (deadlock 1213, TiDB write conflict, TiDB lock retry limit) is run again from the
 * start, `tries` times in all, with a growing random pause; fn must do nothing outside `conn` that
 * cannot be repeated (then a retry can never give a second reward or a second attempt).
 * alsoRetry: further error codes worth another run, e.g. ER_DUP_ENTRY when the second run finds the row.
 * undone: called each time a run failed, at its last moment under the locks and before the pause: for what fn noted in memory.
 *
 * foreignKeyChecks: false turns the session's foreign key checks off for this transaction only (back on
 * before the connection returns to the pool). Only for a transaction whose every parent id it writes was
 * read from the database in the same transaction. Why: TiDB (v8.5.3, live) checks a foreign key by
 * locking the parent row EXCLUSIVELY until commit, so 30 students handing in at once all queued on the
 * same topics/questions rows (CI run 1: deadlocks; run 2, with those rows locked in order: "pessimistic
 * lock retry limit reached"). With the checks off a hand-in locks only the student's own rows.
 */
export async function withTransaction(fn, { tries = 5, alsoRetry = [], foreignKeyChecks = true, db = pool, undone = () => {} } = {}) {
  for (let i = 1; ; i++) {
    const conn = await db.getConnection();
    let healthy = true;
    try {
      // READ COMMITTED: looking for a row that is not there yet must not lock the gap around it. Under the
      // default level a class joining a test together locked each other's gaps and some got an error page.
      // It must be the last statement before the start: on TiDB it holds for the next statement only, whatever that is. With
      // the foreign key checks after it, a hand-in ran at the default level there, and after waiting for the attempt's lock it
      // still read the answers as they were when it began (GitHub run 46).
      if (!foreignKeyChecks) await conn.query('SET SESSION foreign_key_checks = 0');
      await conn.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await conn.beginTransaction();
      const result = await fn(conn);
      await conn.commit();
      return result;
    } catch (err) {
      undone();
      await conn.rollback().catch(() => {}); // a lost connection: keep the first error
      if (i >= tries || !(isRetryable(err) || alsoRetry.includes(err?.code))) throw err;
    } finally {
      if (!foreignKeyChecks) await conn.query('SET SESSION foreign_key_checks = 1').catch(() => { healthy = false; });
      // A connection whose checks could not be turned back on never goes back to the pool.
      if (healthy) conn.release(); else conn.destroy();
    }
    await new Promise((r) => setTimeout(r, 25 * 2 ** i + Math.random() * 50 * i));
  }
}
