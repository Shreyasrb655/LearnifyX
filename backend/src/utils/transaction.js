import pool from '../config/database.js';

// Deadlock (MySQL, MariaDB, TiDB) and TiDB's write-conflict / schema-changed errors: the database undid
// the whole transaction and says "run it again".
const RETRY_ERRNO = new Set([1213, 8002, 8022, 8028, 9007]);

/**
 * Runs fn(conn) in a transaction: commit when it returns, rollback when it throws. A transaction the
 * database gave up on is run again (3 tries), so fn must do nothing outside `conn` that cannot be repeated.
 * alsoRetry: further error codes worth another run, e.g. ER_DUP_ENTRY when the second run finds the row.
 */
export async function withTransaction(fn, { tries = 3, alsoRetry = [] } = {}) {
  for (let i = 1; ; i++) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const result = await fn(conn);
      await conn.commit();
      return result;
    } catch (err) {
      await conn.rollback().catch(() => {}); // a lost connection: keep the first error
      if (i >= tries || !(RETRY_ERRNO.has(err?.errno) || alsoRetry.includes(err?.code))) throw err;
    } finally {
      conn.release();
    }
    await new Promise((r) => setTimeout(r, 20 * i + Math.random() * 30));
  }
}
