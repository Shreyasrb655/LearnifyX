// SAFETY GUARD added 19 Oct: this script can modify or destroy database data.
// It will refuse to run unless you explicitly set I_UNDERSTAND_THIS_DELETES_DATA=yes
if (process.env.I_UNDERSTAND_THIS_DELETES_DATA !== 'yes') {
  console.error('Refusing to run: this script can delete database data. ' +
    'Set I_UNDERSTAND_THIS_DELETES_DATA=yes to override.');
  process.exit(1);
}

import pool from './src/config/database.js';

async function injectRealData() {
  try {
    // Delete existing just in case
    await pool.execute('DELETE FROM learning_progress WHERE user_id = 2');
    await pool.execute('DELETE FROM learning_sessions WHERE user_id = 2');
    await pool.execute('DELETE FROM quiz_attempts WHERE user_id = 2');

    // DBMS (Topics 1,2,3,4,5) -> 100% completion
    for (let i = 1; i <= 5; i++) {
      await pool.execute('INSERT INTO learning_sessions (user_id, topic_id, started_at, ended_at, duration) VALUES (2, ?, NOW(), NOW(), 600)', [i]);
      await pool.execute('INSERT INTO learning_progress (user_id, topic_id, completion_percentage, quizzes_completed, average_score) VALUES (2, ?, 100.00, 1, 85.00)', [i]);
    }
    
    // Python (Topics 6,7,8) -> 50% completion
    for (let i = 6; i <= 8; i++) {
      await pool.execute('INSERT INTO learning_sessions (user_id, topic_id, started_at, ended_at, duration) VALUES (2, ?, NOW(), NOW(), 600)', [i]);
      await pool.execute('INSERT INTO learning_progress (user_id, topic_id, completion_percentage, quizzes_completed, average_score) VALUES (2, ?, 50.00, 1, 60.00)', [i]);
    }
    
    // Inject backing quiz attempts
    // Quiz 1 (Topic 1, DBMS): 6/7 = 85.71%
    await pool.execute("INSERT INTO quiz_attempts (user_id, quiz_id, score, total_questions, correct_answers, wrong_answers, percentage, time_taken, attempt_number, started_at, completed_at) VALUES (2, 1, 85.71, 7, 6, 1, 85.71, 120, 1, NOW(), NOW())");
    // Quiz 2 (Topic 3, DBMS): 5/5 = 100%
    await pool.execute("INSERT INTO quiz_attempts (user_id, quiz_id, score, total_questions, correct_answers, wrong_answers, percentage, time_taken, attempt_number, started_at, completed_at) VALUES (2, 2, 100.00, 5, 5, 0, 100.00, 120, 1, NOW(), NOW())");
    // Quiz 3 (Topic 4, DBMS): 4/5 = 80%
    await pool.execute("INSERT INTO quiz_attempts (user_id, quiz_id, score, total_questions, correct_answers, wrong_answers, percentage, time_taken, attempt_number, started_at, completed_at) VALUES (2, 3, 80.00, 5, 4, 1, 80.00, 120, 1, NOW(), NOW())");
    
    // Quiz 4 (Topic 6, Python): 5/5 = 100%
    await pool.execute("INSERT INTO quiz_attempts (user_id, quiz_id, score, total_questions, correct_answers, wrong_answers, percentage, time_taken, attempt_number, started_at, completed_at) VALUES (2, 4, 100.00, 5, 5, 0, 100.00, 120, 1, NOW(), NOW())");
    // Quiz 5 (Topic 8, Python): 3/5 = 60%
    await pool.execute("INSERT INTO quiz_attempts (user_id, quiz_id, score, total_questions, correct_answers, wrong_answers, percentage, time_taken, attempt_number, started_at, completed_at) VALUES (2, 5, 60.00, 5, 3, 2, 60.00, 120, 1, NOW(), NOW())");

    console.log('Real backing data reconciled successfully.');
  } catch(e) {
    console.error(e);
  }
  process.exit();
}
injectRealData();
