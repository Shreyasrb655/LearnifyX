import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
dotenv.config({ path: './.env' });

// SAFETY NOTICE added 19 Oct: this script changes the database SCHEMA (ALTER TABLE).
const targetDb = process.env.DB_NAME || 'learnifyx_db';
console.log(`migrate.js will ALTER the schema of database "${targetDb}":`);
console.log('  - ALTER TABLE student_profiles ADD COLUMN interests JSON DEFAULT NULL');
if (process.env.I_UNDERSTAND_THIS_CHANGES_SCHEMA !== 'yes') {
  console.error(`Refusing to run: this will ALTER the schema of database "${targetDb}". ` +
    'Review the changes, then set I_UNDERSTAND_THIS_CHANGES_SCHEMA=yes to proceed.');
  process.exit(1);
}

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'learnifyx_db'
});

async function run() {
  try {
    await pool.query('ALTER TABLE student_profiles ADD COLUMN interests JSON DEFAULT NULL');
    console.log('Migration applied successfully.');
  } catch (err) {
    if (err.code === 'ER_DUP_FIELDNAME') {
      console.log('Column already exists.');
    } else {
      console.error(err);
    }
  }
  process.exit();
}
run();
