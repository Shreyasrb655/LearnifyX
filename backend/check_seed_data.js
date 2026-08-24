import pool from './src/config/database.js';

async function checkSeedData() {
  try {
    console.log('--- SEED DATA VERIFICATION ---');
    
    const [subjects] = await pool.execute('SELECT id, name FROM subjects ORDER BY id ASC');
    console.log('Current Subjects in DB:');
    subjects.forEach(s => console.log(`  - ID: ${s.id}, Name: ${s.name}`));

    const queries = {
      Subjects: 'SELECT COUNT(*) as count FROM subjects',
      Topics: 'SELECT COUNT(*) as count FROM topics',
      Quizzes: 'SELECT COUNT(*) as count FROM quizzes',
      Questions: 'SELECT COUNT(*) as count FROM questions',
      Resources: 'SELECT COUNT(*) as count FROM learning_resources',
      Students: 'SELECT COUNT(*) as count FROM users WHERE role="STUDENT"'
    };

    console.log('\nRow Counts:');
    for (const [table, query] of Object.entries(queries)) {
      const [res] = await pool.execute(query);
      console.log(`  - ${table}: ${res[0].count}`);
    }

  } catch (err) {
    console.error('Error:', err);
  } finally {
    process.exit(0);
  }
}

checkSeedData();
