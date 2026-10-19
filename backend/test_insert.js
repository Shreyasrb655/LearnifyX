import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
dotenv.config({ path: './.env' });
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'learnifyx_db'
});
async function run() {
  const [result] = await pool.execute(
    'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
    ['Manual', 'manual@example.com', 'hash', 'STUDENT']
  );
  console.log('User ID:', result.insertId);
  const [result2] = await pool.execute(
    'INSERT INTO student_profiles (user_id, interests) VALUES (?, ?)',
    [result.insertId, JSON.stringify(['Mathematics'])]
  );
  console.log('Profile ID:', result2.insertId);
  process.exit();
}
run();
