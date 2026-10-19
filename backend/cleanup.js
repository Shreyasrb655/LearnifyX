// SAFETY GUARD added 19 Oct: this script can modify or destroy database data.
// It will refuse to run unless you explicitly set I_UNDERSTAND_THIS_DELETES_DATA=yes
if (process.env.I_UNDERSTAND_THIS_DELETES_DATA !== 'yes') {
  console.error('Refusing to run: this script can delete database data. ' +
    'Set I_UNDERSTAND_THIS_DELETES_DATA=yes to override.');
  process.exit(1);
}

import pool from './src/config/database.js';

async function cleanup() {
  console.log('--- CLEANING UP TEST DATA ---');
  try {
    // Delete Test Questions
    const [qRes] = await pool.execute(`DELETE FROM questions WHERE question_text LIKE 'Test Question %'`);
    console.log(`Deleted ${qRes.affectedRows} test questions.`);

    // Delete Test Quizzes
    const [qzRes] = await pool.execute(`DELETE FROM quizzes WHERE title LIKE 'Test Quiz %'`);
    console.log(`Deleted ${qzRes.affectedRows} test quizzes.`);

    // Delete Test Resources
    const [rRes] = await pool.execute(`DELETE FROM learning_resources WHERE title LIKE 'Test Resource %'`);
    console.log(`Deleted ${rRes.affectedRows} test resources.`);

    // Delete Test Topics (this also handles Test Empty Topic)
    const [tRes] = await pool.execute(`DELETE FROM topics WHERE name LIKE 'Test Topic %' OR name LIKE 'Test Empty Topic%'`);
    console.log(`Deleted ${tRes.affectedRows} test topics.`);

    // Delete Test Subjects
    const [sRes] = await pool.execute(`DELETE FROM subjects WHERE name LIKE 'Test Subject %'`);
    console.log(`Deleted ${sRes.affectedRows} test subjects.`);

    // Delete Test Students
    const [uRes] = await pool.execute(`DELETE FROM users WHERE name LIKE 'Admin Created Student %' OR email LIKE 'admin_created_%'`);
    console.log(`Deleted ${uRes.affectedRows} test students.`);
    
    // Verify subjects count
    const [subjects] = await pool.execute('SELECT id, name FROM subjects ORDER BY id ASC');
    console.log('\n--- REMAINING SUBJECTS ---');
    subjects.forEach(s => console.log(`ID: ${s.id} -> ${s.name}`));

  } catch (err) {
    console.error('Error during cleanup:', err);
  } finally {
    process.exit(0);
  }
}

cleanup();
