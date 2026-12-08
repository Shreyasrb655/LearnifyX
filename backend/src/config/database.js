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
  connectionLimit: env.DB_CONNECTION_LIMIT,
  waitForConnections: true,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 0,
  connectTimeout: 10000,
});

// Every new connection uses the same session time zone, so NOW()/CURDATE() match the local DB.
if (env.DB_TIMEZONE) {
  pool.pool.on('connection', (conn) => {
    conn.query('SET time_zone = ?', [env.DB_TIMEZONE]);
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
