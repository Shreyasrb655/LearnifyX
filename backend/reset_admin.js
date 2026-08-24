import pool from './src/config/database.js';
import bcrypt from 'bcryptjs';

async function run() {
  const hash = await bcrypt.hash('Admin@123', 12);
  await pool.execute('UPDATE users SET password_hash = ? WHERE email = "admin@learnifyx.com"', [hash]);
  console.log('Password updated to Admin@123');
  process.exit(0);
}

run();
