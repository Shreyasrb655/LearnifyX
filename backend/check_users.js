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
  const [users] = await pool.query('SELECT id, email, role FROM users');
  console.log('Users in DB:');
  console.table(users);

  const [profiles] = await pool.query('SELECT p.id, u.email FROM student_profiles p JOIN users u ON p.user_id = u.id');
  console.log('Profiles in DB:');
  console.table(profiles);

  process.exit();
}
run();
