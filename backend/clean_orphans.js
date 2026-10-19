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
  await pool.query('DELETE FROM student_profiles WHERE user_id NOT IN (SELECT id FROM users)');
  console.log('Cleaned orphaned profiles');
  process.exit();
}
run();
