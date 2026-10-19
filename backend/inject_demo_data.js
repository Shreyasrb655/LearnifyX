// SAFETY GUARD added 19 Oct: this script can modify or destroy database data.
// It will refuse to run unless you explicitly set I_UNDERSTAND_THIS_DELETES_DATA=yes
if (process.env.I_UNDERSTAND_THIS_DELETES_DATA !== 'yes') {
  console.error('Refusing to run: this script can delete database data. ' +
    'Set I_UNDERSTAND_THIS_DELETES_DATA=yes to override.');
  process.exit(1);
}

import pool from './src/config/database.js';

async function injectData() {
  try {
    // Delete existing just in case
    await pool.execute('DELETE FROM learning_progress WHERE user_id = 2');

    // DBMS (Topics 1,2,3,4,5) -> 100% completion
    for (let i = 1; i <= 5; i++) {
      await pool.execute('INSERT INTO learning_progress (user_id, topic_id, completion_percentage, quizzes_completed, average_score) VALUES (2, ?, 100.00, 1, 85.00)', [i]);
    }
    
    // Python (Topics 6,7,8) -> 50% completion
    for (let i = 6; i <= 8; i++) {
      await pool.execute('INSERT INTO learning_progress (user_id, topic_id, completion_percentage, quizzes_completed, average_score) VALUES (2, ?, 50.00, 1, 60.00)', [i]);
    }
    // Python Topics 9,10,11 remain 0 (no record)

    console.log('Progress data injected!');
  } catch(e) {
    console.error(e);
  }
  process.exit();
}
injectData();
