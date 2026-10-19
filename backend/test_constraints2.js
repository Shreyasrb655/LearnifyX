// SAFETY GUARD added 19 Oct: this script can modify or destroy database data.
// It will refuse to run unless you explicitly set I_UNDERSTAND_THIS_DELETES_DATA=yes
if (process.env.I_UNDERSTAND_THIS_DELETES_DATA !== 'yes') {
  console.error('Refusing to run: this script can delete database data. ' +
    'Set I_UNDERSTAND_THIS_DELETES_DATA=yes to override.');
  process.exit(1);
}

import axios from 'axios';
import pool from './src/config/database.js';

const API_URL = 'http://localhost:5000/api';

async function testAll() {
  console.log('--- Testing API 404s with auth ---');
  let token = '';
  try {
    const loginRes = await axios.post(`${API_URL}/auth/login`, {
      email: 'student@learnifyx.com',
      password: 'Student@123'
    });
    token = loginRes.data.data.token;
    console.log('Logged in successfully, token retrieved.');
  } catch (err) {
    console.error('Login failed:', err.message);
    process.exit(1);
  }
    
  try {
    const res = await axios.get(`${API_URL}/topics/99999`, { headers: { Authorization: `Bearer ${token}` } });
    console.log('GET /topics/99999 returned:', res.status);
  } catch (err) {
    console.log('GET /topics/99999 failed with:', err.response?.status, err.response?.data?.message || err.response?.data);
  }

  try {
    const res = await axios.get(`${API_URL}/subjects/99999`, { headers: { Authorization: `Bearer ${token}` } });
    console.log('GET /subjects/99999 returned:', res.status);
  } catch (err) {
    console.log('GET /subjects/99999 failed with:', err.response?.status, err.response?.data?.message || err.response?.data);
  }

  console.log('\n--- Testing UNIQUE Constraint ---');
  let subjId;
  try {
    const [sub] = await pool.execute("INSERT INTO subjects (name) VALUES ('Test Subj Constraint')");
    subjId = sub.insertId;
    
    await pool.execute("INSERT INTO topics (subject_id, name) VALUES (?, 'Test Topic')", [subjId]);
    console.log('Inserted first topic');
    
    try {
      await pool.execute("INSERT INTO topics (subject_id, name) VALUES (?, 'Test Topic')", [subjId]);
      console.log('FAIL: Inserted duplicate topic!');
    } catch (err) {
      console.log('SUCCESS: Caught duplicate topic insertion:', err.message);
    }
  } catch (err) {
    console.error('Error during UNIQUE constraint test:', err);
  }
    
  console.log('\n--- Testing CASCADE Delete ---');
  try {
    if (subjId) {
      await pool.execute("DELETE FROM subjects WHERE id = ?", [subjId]);
      const [topics] = await pool.execute("SELECT * FROM topics WHERE subject_id = ?", [subjId]);
      console.log(`Topics remaining after subject deletion: ${topics.length} (Expected: 0)`);
    } else {
      console.log('Skipping cascade test, subject creation failed.');
    }
  } catch (err) {
    console.error('Error during CASCADE delete test:', err);
  }

  console.log('\n--- Testing RESTRICT Delete ---');
  try {
    const [quizzes] = await pool.execute("SELECT DISTINCT quiz_id FROM quiz_attempts LIMIT 1");
    if (quizzes.length > 0) {
      const quizId = quizzes[0].quiz_id;
      console.log(`Attempting to delete quiz ${quizId} which has attempts...`);
      try {
        await pool.execute("DELETE FROM quizzes WHERE id = ?", [quizId]);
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

  process.exit(0);
}

testAll();
