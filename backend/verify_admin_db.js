import pool from './src/config/database.js';

async function verifyCreation() {
  console.log('--- VERIFYING ADMIN DB CREATIONS ---');
  try {
    const checkTable = async (table, textCol) => {
      const [rows] = await pool.execute(`SELECT * FROM ${table} ORDER BY created_at DESC LIMIT 1`);
      if (rows.length > 0 && String(rows[0][textCol]).includes('Test')) {
        console.log(`✅ SUCCESS: Found newly created in ${table} - ${rows[0][textCol]}`);
      } else {
        console.log(`❌ FAIL: No recent 'Test' item in ${table}.`);
      }
    };

    const checkStudent = async () => {
      const [rows] = await pool.execute(`SELECT * FROM users WHERE email LIKE '%admin_created_%' ORDER BY created_at DESC LIMIT 1`);
      if (rows.length > 0) {
        console.log(`✅ SUCCESS: Found newly created admin student - ${rows[0].name} (${rows[0].email})`);
      } else {
        console.log(`❌ FAIL: No recent admin created student found.`);
      }
    };

    await checkTable('subjects', 'name');
    await checkTable('topics', 'name');
    await checkTable('learning_resources', 'title');
    await checkTable('quizzes', 'title');
    await checkTable('questions', 'question_text');
    await checkStudent();

  } catch (err) {
    console.error(err);
  } finally {
    process.exit(0);
  }
}

verifyCreation();
