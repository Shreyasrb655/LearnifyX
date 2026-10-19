// SAFETY GUARD added 19 Oct: this script can modify or destroy database data.
// It will refuse to run unless you explicitly set I_UNDERSTAND_THIS_DELETES_DATA=yes
if (process.env.I_UNDERSTAND_THIS_DELETES_DATA !== 'yes') {
  console.error('Refusing to run: this script can delete database data. ' +
    'Set I_UNDERSTAND_THIS_DELETES_DATA=yes to override.');
  process.exit(1);
}

const axios = require('axios');
const mysql = require('mysql2/promise');

const API_URL = 'http://localhost:5000/api';

async function testConstraints() {
  const db = await mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: 'password',
    database: 'learnifyx',
    port: 3306
  });

  console.log('--- Testing API 404s ---');
  try {
    const res = await axios.get(`${API_URL}/topics/99999`);
    console.log('GET /topics/99999 returned:', res.status);
  } catch (err) {
    console.log('GET /topics/99999 failed with:', err.response?.status, err.response?.data);
  }

  try {
    const res = await axios.get(`${API_URL}/subjects/99999`);
    console.log('GET /subjects/99999 returned:', res.status);
  } catch (err) {
    console.log('GET /subjects/99999 failed with:', err.response?.status, err.response?.data);
  }
  
  console.log('\n--- Testing UNIQUE Constraint ---');
  try {
    const [sub] = await db.execute("INSERT INTO subjects (name) VALUES ('Test Subj Constraint')");
    const subjId = sub.insertId;
    
    await db.execute("INSERT INTO topics (subject_id, name) VALUES (?, 'Test Topic')", [subjId]);
    console.log('Inserted first topic');
    
    try {
      await db.execute("INSERT INTO topics (subject_id, name) VALUES (?, 'Test Topic')", [subjId]);
      console.log('FAIL: Inserted duplicate topic!');
    } catch (err) {
      console.log('SUCCESS: Caught duplicate topic insertion:', err.message);
    }
    
    console.log('\n--- Testing CASCADE Delete ---');
    await db.execute("DELETE FROM subjects WHERE id = ?", [subjId]);
    const [topics] = await db.execute("SELECT * FROM topics WHERE subject_id = ?", [subjId]);
    console.log(`Topics remaining after subject deletion: ${topics.length} (Expected: 0)`);
    
  } catch (err) {
    console.error('Error during constraint test:', err);
  }

  console.log('\n--- Testing RESTRICT Delete ---');
  try {
    const [quizzes] = await db.execute("SELECT DISTINCT quiz_id FROM quiz_attempts LIMIT 1");
    if (quizzes.length > 0) {
      const quizId = quizzes[0].quiz_id;
      console.log(`Attempting to delete quiz ${quizId} which has attempts...`);
      try {
        await db.execute("DELETE FROM quizzes WHERE id = ?", [quizId]);
        console.log('FAIL: Deleted quiz with attempts!');
      } catch (err) {
        console.log('SUCCESS: Caught deletion of quiz with attempts:', err.message);
      }
    } else {
      console.log('No quiz attempts found to test RESTRICT.');
    }
  } catch (err) {
    console.error('Error during RESTRICT test:', err);
  }

  await db.end();
}

testConstraints();
