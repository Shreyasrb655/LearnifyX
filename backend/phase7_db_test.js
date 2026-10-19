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

async function runTests() {
  console.log('--- PHASE 7: API AND DATABASE VERIFICATION ---\n');
  
  // 1. Get auth token for testing
  let token = '';
  try {
    const loginRes = await axios.post(`${API_URL}/auth/login`, {
      email: 'admin@learnifyx.com',
      password: 'Admin@123'
    });
    token = loginRes.data.data.token;
    console.log('✅ Admin login successful, token retrieved.');
  } catch (err) {
    console.error('❌ Login failed:', err.message);
    process.exit(1);
  }

  const reqConfig = { headers: { Authorization: `Bearer ${token}` } };

  console.log('\n--- 1. Testing Invalid/Nonexistent IDs (404 Checks) ---');
  const endpoints = [
    '/subjects/99999',
    '/topics/99999',
    '/quizzes/99999',
    '/resources/99999'
  ];

  for (const ep of endpoints) {
    try {
      await axios.get(`${API_URL}${ep}`, reqConfig);
      console.log(`❌ GET ${ep} unexpectedly succeeded!`);
    } catch (err) {
      if (err.response && err.response.status === 404) {
        console.log(`✅ GET ${ep} returned 404 as expected.`);
      } else {
        console.log(`❌ GET ${ep} failed with unexpected status: ${err.response?.status}`);
      }
    }
  }

  console.log('\n--- 2. Testing Database Constraints (UNIQUE) ---');
  let newSubjId;
  try {
    const [res] = await pool.execute("INSERT INTO subjects (name) VALUES ('Constraint Test Subject')");
    newSubjId = res.insertId;
    console.log(`Created test subject (ID: ${newSubjId})`);
    
    await pool.execute("INSERT INTO topics (subject_id, name, difficulty) VALUES (?, 'Test Topic Unique', 'BEGINNER')", [newSubjId]);
    console.log(`✅ Inserted first topic successfully.`);
    
    try {
      await pool.execute("INSERT INTO topics (subject_id, name, difficulty) VALUES (?, 'Test Topic Unique', 'BEGINNER')", [newSubjId]);
      console.log(`❌ FAIL: Duplicate topic inserted successfully! (UNIQUE constraint missing)`);
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') {
        console.log(`✅ Duplicate topic insertion blocked by DB: ${err.message}`);
      } else {
        console.log(`❌ Unexpected error on duplicate insert: ${err.message}`);
      }
    }
  } catch (err) {
    console.error(`❌ Error during UNIQUE constraint test: ${err.message}`);
  }

  console.log('\n--- 3. Testing Cascading Deletes (CASCADE) ---');
  try {
    if (newSubjId) {
      await pool.execute("DELETE FROM subjects WHERE id = ?", [newSubjId]);
      console.log(`Deleted test subject (ID: ${newSubjId})`);
      
      const [topics] = await pool.execute("SELECT * FROM topics WHERE subject_id = ?", [newSubjId]);
      if (topics.length === 0) {
        console.log(`✅ Topics successfully cascade-deleted (Expected: 0, Found: ${topics.length})`);
      } else {
        console.log(`❌ CASCADE failed: Found ${topics.length} topics remaining!`);
      }
    }
  } catch (err) {
    console.error(`❌ Error during CASCADE test: ${err.message}`);
  }

  console.log('\n--- 4. Testing Restricted Deletes (RESTRICT) ---');
  try {
    // Find a quiz that has attempts
    const [attempts] = await pool.execute("SELECT DISTINCT quiz_id FROM quiz_attempts LIMIT 1");
    if (attempts.length > 0) {
      const quizId = attempts[0].quiz_id;
      console.log(`Found quiz with attempts (ID: ${quizId}). Attempting to delete...`);
      
      try {
        await pool.execute("DELETE FROM quizzes WHERE id = ?", [quizId]);
        console.log(`❌ FAIL: Successfully deleted quiz with active attempts! (RESTRICT constraint missing)`);
      } catch (err) {
        if (err.code === 'ER_ROW_IS_REFERENCED_2') {
          console.log(`✅ Quiz deletion blocked by DB RESTRICT constraint: ${err.message}`);
        } else {
          console.log(`❌ Unexpected error on restricted delete: ${err.message}`);
        }
      }
    } else {
      console.log(`⚠️ No quiz attempts found to test RESTRICT constraint.`);
    }
  } catch (err) {
    console.error(`❌ Error during RESTRICT test: ${err.message}`);
  }

  console.log('\n--- VERIFICATION COMPLETE ---');
  process.exit(0);
}

runTests();
