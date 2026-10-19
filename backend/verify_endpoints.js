// SAFETY GUARD added 19 Oct: this script can modify or destroy database data.
// It will refuse to run unless you explicitly set I_UNDERSTAND_THIS_DELETES_DATA=yes
if (process.env.I_UNDERSTAND_THIS_DELETES_DATA !== 'yes') {
  console.error('Refusing to run: this script can delete database data. ' +
    'Set I_UNDERSTAND_THIS_DELETES_DATA=yes to override.');
  process.exit(1);
}

import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '.env') });

const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '3306', 10),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'learnifyx_db',
};

const BASE_URL = 'http://localhost:5000/api';

async function verify() {
  console.log('=== LEARNIFYX ENDPOINT VERIFICATION ===\n');

  const connection = await mysql.createConnection(dbConfig);
  let studentToken = '';
  let adminToken = '';
  let registeredUserId = null;

  try {
    // ----------------------------------------------------
    // 1. AUTHENTICATION FLOW
    // ----------------------------------------------------
    console.log('--- 1. Auth Flow ---');

    // POST /api/auth/register with valid data
    const email = `testuser_${Date.now()}@example.com`;
    const regPayload = {
      name: 'Verification User',
      email: email,
      password: 'SecretPassword@123',
    };
    
    console.log(`\n[POST] /api/auth/register with ${email}:`);
    const regRes = await fetch(`${BASE_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(regPayload),
    });
    const regData = await regRes.json();
    console.log('Status:', regRes.status);
    console.log('Response Body:', JSON.stringify(regData, null, 2));

    if (regData.success) {
      registeredUserId = regData.data.user.id;
      // Verification: Check password_hash is absent
      const hasHash = 'password_hash' in regData.data.user;
      console.log(`Verification: password_hash is ABSENT: ${!hasHash ? '✅ PASS' : '❌ FAIL'}`);
      
      // Verification: Check database student profile
      const [profiles] = await connection.query('SELECT * FROM student_profiles WHERE user_id = ?', [registeredUserId]);
      console.log(`Verification: student_profile row created: ${profiles.length > 0 ? '✅ PASS' : '❌ FAIL'}`);
    }

    // POST /api/auth/register with duplicate email
    console.log(`\n[POST] /api/auth/register with duplicate email (${email}):`);
    const dupRes = await fetch(`${BASE_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(regPayload),
    });
    const dupData = await dupRes.json();
    console.log('Status:', dupRes.status);
    console.log('Response Body:', JSON.stringify(dupData, null, 2));
    console.log(`Verification: Returns 4xx error (409 Conflict): ${dupRes.status === 409 ? '✅ PASS' : '❌ FAIL'}`);

    // POST /api/auth/login with seeded student credentials
    const studentCredentials = {
      email: 'student@learnifyx.com',
      password: 'Student@123',
    };
    console.log('\n[POST] /api/auth/login with student credentials:');
    const loginRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(studentCredentials),
    });
    const loginData = await loginRes.json();
    console.log('Status:', loginRes.status);
    console.log('Response Body:', JSON.stringify(loginData, null, 2));
    
    if (loginData.success && loginData.data.token) {
      studentToken = loginData.data.token;
      console.log('Verification: JWT Token received: ✅ PASS');
    }

    // POST /api/auth/login with wrong password
    const wrongCredentials = {
      email: 'student@learnifyx.com',
      password: 'WrongPassword',
    };
    console.log('\n[POST] /api/auth/login with wrong password:');
    const wrongRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(wrongCredentials),
    });
    const wrongData = await wrongRes.json();
    console.log('Status:', wrongRes.status);
    console.log('Response Body:', JSON.stringify(wrongData, null, 2));
    console.log(`Verification: Returns clean 401: ${wrongRes.status === 401 && !wrongData.stack ? '✅ PASS' : '❌ FAIL'}`);

    // GET /api/auth/me with no token
    console.log('\n[GET] /api/auth/me with no token:');
    const meNoTokenRes = await fetch(`${BASE_URL}/auth/me`);
    const meNoTokenData = await meNoTokenRes.json();
    console.log('Status:', meNoTokenRes.status);
    console.log('Response Body:', JSON.stringify(meNoTokenData, null, 2));
    console.log(`Verification: Returns clean 401: ${meNoTokenRes.status === 401 ? '✅ PASS' : '❌ FAIL'}`);

    // GET /api/auth/me with malformed token
    console.log('\n[GET] /api/auth/me with malformed token:');
    const meBadTokenRes = await fetch(`${BASE_URL}/auth/me`, {
      headers: { 'Authorization': 'Bearer malformed_token_string' },
    });
    const meBadTokenData = await meBadTokenRes.json();
    console.log('Status:', meBadTokenRes.status);
    console.log('Response Body:', JSON.stringify(meBadTokenData, null, 2));
    console.log(`Verification: Caught by error handler (returns 401): ${meBadTokenRes.status === 401 ? '✅ PASS' : '❌ FAIL'}`);


    // ----------------------------------------------------
    // 2. QUIZ FLOW END-TO-END
    // ----------------------------------------------------
    console.log('\n--- 2. Quiz Flow End-To-End ---');

    // GET /api/quizzes/1 - check that correct options are hidden
    console.log('\n[GET] /api/quizzes/1 (quiz detail for taking):');
    const quizRes = await fetch(`${BASE_URL}/quizzes/1`, {
      headers: { 'Authorization': `Bearer ${studentToken}` },
    });
    const quizData = await quizRes.json();
    console.log('Status:', quizRes.status);
    const firstQuestion = quizData.data.questions[0];
    console.log('Sample Question fields returned:', Object.keys(firstQuestion));
    const hidesAnswers = !('correct_option' in firstQuestion || 'explanation' in firstQuestion);
    console.log(`Verification: correct_option/explanation HIDDEN: ${hidesAnswers ? '✅ PASS' : '❌ FAIL'}`);

    // POST /api/quizzes/1/start
    console.log('\n[POST] /api/quizzes/1/start:');
    const startRes = await fetch(`${BASE_URL}/quizzes/1/start`, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${studentToken}`,
      },
    });
    const startData = await startRes.json();
    console.log('Status:', startRes.status);
    console.log('Response Body:', JSON.stringify(startData, null, 2));

    const attemptId = startData.data.id;
    console.log(`Verification: Quiz attempt starting gets attempt ID: ${attemptId ? '✅ PASS' : '❌ FAIL'}`);

    // POST /api/quizzes/1/submit with valid timing
    const answersPayload = {
      attemptId: attemptId,
      answers: [
        { question_id: 1, selected_option: 'B', time_taken: 10 },
        { question_id: 2, selected_option: 'C', time_taken: 15 },
        { question_id: 3, selected_option: 'C', time_taken: 12 },
        { question_id: 4, selected_option: 'B', time_taken: 8 },
        { question_id: 5, selected_option: 'B', time_taken: 11 },
      ],
    };

    console.log(`\n[POST] /api/quizzes/1/submit for attempt ${attemptId}:`);
    const submitRes = await fetch(`${BASE_URL}/quizzes/1/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${studentToken}`,
      },
      body: JSON.stringify(answersPayload),
    });
    const submitData = await submitRes.json();
    console.log('Status:', submitRes.status);
    console.log('Response Body:', JSON.stringify(submitData, null, 2));

    if (submitData.success) {
      console.log(`Verification: Includes score, percentage, correct/wrong counts: ${
        'score' in submitData.data && 'percentage' in submitData.data && 'correct_answers' in submitData.data ? '✅ PASS' : '❌ FAIL'
      }`);

      // Confirm row in quiz_attempts database
      const [attemptsDb] = await connection.query('SELECT * FROM quiz_attempts WHERE id = ?', [attemptId]);
      console.log(`Verification: Row exists in quiz_attempts database: ${attemptsDb.length > 0 ? '✅ PASS' : '❌ FAIL'}`);

      // Confirm rows in quiz_answers database
      const [answersDb] = await connection.query('SELECT * FROM quiz_answers WHERE attempt_id = ?', [attemptId]);
      console.log(`Verification: Row count in quiz_answers matches submissions: ${answersDb.length === 5 ? '✅ PASS' : '❌ FAIL'}`);
    }

    // GET /api/quizzes/attempts/:attemptId - verify it reveals correct_option and explanation
    console.log(`\n[GET] /api/quizzes/attempts/${attemptId}:`);
    const attemptRes = await fetch(`${BASE_URL}/quizzes/attempts/${attemptId}`, {
      headers: { 'Authorization': `Bearer ${studentToken}` },
    });
    const attemptData = await attemptRes.json();
    console.log('Status:', attemptRes.status);
    const resultQuestion = attemptData.data.answers[0];
    const revealsAnswers = 'correct_option' in resultQuestion && 'explanation' in resultQuestion;
    console.log(`Verification: correct_option/explanation REVEALED after submit: ${revealsAnswers ? '✅ PASS' : '❌ FAIL'}`);


    // ----------------------------------------------------
    // TIMER ENFORCEMENT VERIFICATION
    // ----------------------------------------------------
    console.log('\n--- 2b. Timer Enforcement ---');

    // Start a new attempt
    const startRes2 = await fetch(`${BASE_URL}/quizzes/1/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${studentToken}`,
      },
    });
    const startData2 = await startRes2.json();
    const attemptId2 = startData2.data.id;
    console.log(`Started attempt ${attemptId2} for timer check.`);

    // Manipulate started_at in DB to simulate timeout (set started_at to 15 minutes ago)
    console.log('Simulating timeout by setting started_at to 15 minutes ago in database...');
    await connection.query('UPDATE quiz_attempts SET started_at = DATE_SUB(NOW(), INTERVAL 15 MINUTE) WHERE id = ?', [attemptId2]);

    // Submit answers
    const answersPayload2 = {
      attemptId: attemptId2,
      answers: answersPayload.answers,
    };
    console.log(`[POST] /api/quizzes/1/submit for timed-out attempt ${attemptId2}:`);
    const submitRes2 = await fetch(`${BASE_URL}/quizzes/1/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${studentToken}`,
      },
      body: JSON.stringify(answersPayload2),
    });
    const submitData2 = await submitRes2.json();
    console.log('Status:', submitRes2.status);
    console.log('Response Body:', JSON.stringify(submitData2, null, 2));
    console.log(`Verification: Returns 400 Bad Request / time limit exceeded: ${submitRes2.status === 400 ? '✅ PASS' : '❌ FAIL'}`);


    // ----------------------------------------------------
    // 3. ADMIN CRUD VERIFICATION
    // ----------------------------------------------------
    console.log('\n--- 3. Admin CRUD (Topics Table) ---');

    // Get Admin Token
    const adminCredentials = {
      email: 'admin@learnifyx.com',
      password: 'Admin@123',
    };
    const adminLoginRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(adminCredentials),
    });
    const adminLoginData = await adminLoginRes.json();
    adminToken = adminLoginData.data.token;

    // Create topic via POST /api/admin/topics
    const newTopicPayload = {
      subject_id: 1,
      name: 'Verification Test Topic',
      description: 'Temporary topic created for endpoint validation.',
      difficulty: 'INTERMEDIATE',
      order_index: 99,
    };
    console.log('\n[POST] /api/admin/topics (Create):');
    const createTopicRes = await fetch(`${BASE_URL}/admin/topics`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${adminToken}`,
      },
      body: JSON.stringify(newTopicPayload),
    });
    const createTopicData = await createTopicRes.json();
    console.log('Status:', createTopicRes.status);
    console.log('Response Body:', JSON.stringify(createTopicData, null, 2));

    const newTopicId = createTopicData.data.id;

    // Verify Row in DB
    const [topicDb1] = await connection.query('SELECT * FROM topics WHERE id = ?', [newTopicId]);
    console.log(`Verification: Topic exists in database: ${topicDb1.length > 0 ? '✅ PASS' : '❌ FAIL'}`);

    // Update topic via PUT /api/admin/topics/:id
    const updateTopicPayload = {
      name: 'Updated Verification Test Topic',
      difficulty: 'ADVANCED',
    };
    console.log(`\n[PUT] /api/admin/topics/${newTopicId} (Update):`);
    const updateTopicRes = await fetch(`${BASE_URL}/admin/topics/${newTopicId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${adminToken}`,
      },
      body: JSON.stringify(updateTopicPayload),
    });
    const updateTopicData = await updateTopicRes.json();
    console.log('Status:', updateTopicRes.status);
    console.log('Response Body:', JSON.stringify(updateTopicData, null, 2));

    // Verify update in DB
    const [topicDb2] = await connection.query('SELECT * FROM topics WHERE id = ?', [newTopicId]);
    console.log(`Verification: Database fields updated: ${
      topicDb2[0].name === 'Updated Verification Test Topic' && topicDb2[0].difficulty === 'ADVANCED' ? '✅ PASS' : '❌ FAIL'
    }`);

    // Delete topic via DELETE /api/admin/topics/:id
    console.log(`\n[DELETE] /api/admin/topics/${newTopicId} (Delete):`);
    const deleteTopicRes = await fetch(`${BASE_URL}/admin/topics/${newTopicId}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${adminToken}`,
      },
    });
    const deleteTopicData = await deleteTopicRes.json();
    console.log('Status:', deleteTopicRes.status);
    console.log('Response Body:', JSON.stringify(deleteTopicData, null, 2));

    // Verify deletion in DB
    const [topicDb3] = await connection.query('SELECT * FROM topics WHERE id = ?', [newTopicId]);
    console.log(`Verification: Topic deleted from database: ${topicDb3.length === 0 ? '✅ PASS' : '❌ FAIL'}`);

  } catch (err) {
    console.error('Error during verification:', err);
  } finally {
    await connection.end();
    // Clean up registered user if created
    if (registeredUserId) {
      const conn = await mysql.createConnection(dbConfig);
      await conn.query('DELETE FROM users WHERE id = ?', [registeredUserId]);
      await conn.end();
      console.log('\nCleaned up verification registration test user.');
    }
    console.log('\n=== VERIFICATION COMPLETED ===');
  }
}

verify();
