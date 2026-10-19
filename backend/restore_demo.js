// SAFETY GUARD added 19 Oct: this script can modify or destroy database data.
// It will refuse to run unless you explicitly set I_UNDERSTAND_THIS_DELETES_DATA=yes
if (process.env.I_UNDERSTAND_THIS_DELETES_DATA !== 'yes') {
  console.error('Refusing to run: this script can delete database data. ' +
    'Set I_UNDERSTAND_THIS_DELETES_DATA=yes to override.');
  process.exit(1);
}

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
  const [users] = await pool.query('SELECT * FROM users WHERE email IN ("admin@learnifyx.com", "student@learnifyx.com")');
  if (users.length === 0) {
    console.log('Restoring demo accounts...');
    await pool.query("INSERT INTO users (id, name, email, password_hash, role) VALUES (1, 'Admin User', 'admin@learnifyx.com', '$2b$12$3bMkj6EL7xeyFK1njoLErObw7AndvtkCCAHnFhOoJdRQIfZdl3/ES', 'ADMIN')");
    await pool.query("INSERT INTO users (id, name, email, password_hash, role) VALUES (2, 'Demo Student', 'student@learnifyx.com', '$2b$12$AsTaC2IgU/UCBDhhdH0jpOm5T6TBPnqAlyV92qUoXhnjCNHpgaII6', 'STUDENT')");
    await pool.query("INSERT INTO student_profiles (user_id) VALUES (2)");
    console.log('Demo accounts restored!');
  } else {
    console.log('Demo accounts exist.');
  }
  process.exit();
}
run();
