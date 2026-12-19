import fs from 'node:fs';
import mysql from 'mysql2/promise';
import { env } from './environment.js';

// Phase 14: TLS when DB_SSL=true (TiDB Cloud requires it). The server certificate is always
// verified; DB_SSL_CA optionally points at a PEM file, otherwise Node's built-in CA list is used.
function sslOptions() {
  if (!env.DB_SSL) return undefined;
  const ssl = { minVersion: 'TLSv1.2', rejectUnauthorized: true };
  if (env.DB_SSL_CA) ssl.ca = fs.readFileSync(env.DB_SSL_CA, 'utf8');
  return ssl;
}

const pool = mysql.createPool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  ssl: sslOptions(),
  // With DB_TIMEZONE set, JS Dates are written/read in that offset (instead of the server's own zone).
  ...(env.DB_TIMEZONE ? { timezone: env.DB_TIMEZONE } : {}),
  // JSON columns come back as text on every database. MariaDB (local) has no JSON type, so they always
  // did there; on TiDB/MySQL the driver parsed them, and a JSON string such as "A" came back as A, which
  // the code's JSON.parse then refused (CI run 2: '[live] card failed: "A" is not valid JSON').
  jsonStrings: true,
  connectionLimit: env.DB_CONNECTION_LIMIT,
  waitForConnections: true,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
  connectTimeout: 10000,
});

// Phase 14: remember the SQL *template* (placeholders, no values) on a failed query, so the
// production error log can show which statement failed without leaking parameter values.
// mysql2's own err.sql has the values filled in, so it is never logged.
//
// CI on TiDB, 19 Dec: a plain object or array bound to execute() goes out as a JSON-typed parameter
// (MySQL type 245). MariaDB/MySQL accept it, TiDB answers errno 8051 "stmt unknown field type 245",
// so a request body like { name: [] } was a 500 on TiDB only. Refuse it on every database, with the
// same errno, so the local suite sees what production would. Bind JSON.stringify(value) instead.
function jsonTypedParam(values) {
  if (!Array.isArray(values)) return -1;
  return values.findIndex((v) => v !== null && typeof v === 'object' && !(v instanceof Date) && !Buffer.isBuffer(v));
}
function tagSqlErrors(target) {
  for (const method of ['query', 'execute']) {
    const original = target[method].bind(target);
    const wrapped = (sql, ...rest) => {
      const site = {};
      Error.captureStackTrace(site, wrapped); // where in our code the query was made
      const bad = method === 'execute' ? jsonTypedParam(rest[0] ?? sql?.values) : -1;
      if (bad >= 0) {
        const err = new Error(`execute(): parameter ${bad + 1} is an object/array; TiDB rejects JSON-typed parameters (errno 8051). Bind JSON.stringify(value) or validate the input.`);
        Object.assign(err, { errno: 8051, sqlState: 'HY000', sqlTemplate: typeof sql === 'string' ? sql : sql?.sql, callSite: site.stack });
        return Promise.reject(err);
      }
      return original(sql, ...rest).catch((err) => {
        if (err && typeof err === 'object' && !err.sqlTemplate) {
          err.sqlTemplate = typeof sql === 'string' ? sql : sql?.sql;
          err.callSite = site.stack;
        }
        throw err;
      });
    };
    target[method] = wrapped;
  }
  return target;
}
tagSqlErrors(pool);
const getConnection = pool.getConnection.bind(pool);
pool.getConnection = async () => tagSqlErrors(await getConnection());

// Every new connection uses the same session time zone, so NOW()/CURDATE() match the local DB.
if (env.DB_TIMEZONE) {
  pool.pool.on('connection', (conn) => {
    conn.query('SET time_zone = ?', [env.DB_TIMEZONE]);
  });
}

// deploy.ps1 -DryRun: DB_SESSION_SQL_MODE gives every connection TiDB's sql_mode on the local MariaDB.
const SESSION_SQL_MODE = (process.env.DB_SESSION_SQL_MODE || '').trim();
if (SESSION_SQL_MODE) {
  pool.pool.on('connection', (conn) => {
    conn.query('SET SESSION sql_mode = ?', [SESSION_SQL_MODE]);
  });
}

// Test the connection on startup
export async function testConnection() {
  try {
    const connection = await pool.getConnection();
    console.log(`✅ Database connected successfully${env.DB_SSL ? ' (TLS)' : ''}`);
    connection.release();
  } catch (error) {
    console.error('❌ Database connection failed:', error.message);
    process.exit(1);
  }
}

/** Quick DB check for /api/health. Never throws. */
export async function pingDatabase(timeoutMs = 3000) {
  const started = Date.now();
  try {
    await Promise.race([
      pool.query('SELECT 1'),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs)),
    ]);
    return { ok: true, latency_ms: Date.now() - started };
  } catch (error) {
    return { ok: false, error: error.message === 'timeout' ? 'timeout' : (error.code || 'error') };
  }
}

export default pool;
