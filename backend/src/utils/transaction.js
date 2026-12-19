import pool from '../config/database.js';

// Deadlock (MySQL, MariaDB, TiDB) and TiDB's write-conflict / schema-changed errors: the database undid
// the whole transaction and says "run it again".
const RETRY_ERRNO = new Set([1213, 8002, 8022, 8028, 9007]);

// Parent rows a transaction may lock up front, and the column they are locked by.
const LOCKABLE = { topics: 'id', assessment_questions: 'id' };

/**
 * Lock parent rows in ascending id order, inside a transaction, before inserting child rows that point
 * at them. TiDB checks a foreign key by locking the parent row EXCLUSIVELY until commit (MySQL takes a
 * shared lock). 30 students handing in a class test insert answers whose question/topic parents are the
 * same rows in different orders (each student gets the bank in their own order), so on TiDB they
 * deadlocked each other: 100 deadlocks and 17 failed submits in the first CI run on TiDB. Taking the
 * shared parents first, always in the same order, makes them queue instead of deadlock.
 */
export async function lockParentRows(conn, table, ids) {
  const col = LOCKABLE[table];
  if (!col) throw new Error(`lockParentRows: ${table} is not lockable`);
  const sorted = [...new Set(ids.map(Number).filter(Number.isInteger))].sort((a, b) => a - b);
  if (!sorted.length) return;
  await conn.query(`SELECT ${col} FROM ${table} WHERE ${col} IN (?) ORDER BY ${col} FOR UPDATE`, [sorted]);
}

/**
 * Runs fn(conn) in a transaction: commit when it returns, rollback when it throws. A transaction the
 * database gave up on is run again (5 tries), so fn must do nothing outside `conn` that cannot be repeated.
 * alsoRetry: further error codes worth another run, e.g. ER_DUP_ENTRY when the second run finds the row.
 */
export async function withTransaction(fn, { tries = 5, alsoRetry = [] } = {}) {
  for (let i = 1; ; i++) {
    const conn = await pool.getConnection();
    try {
      // READ COMMITTED: looking for a row that is not there yet must not lock the gap around it. Under the
      // default level a class joining a test together locked each other's gaps and some got an error page.
      await conn.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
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
