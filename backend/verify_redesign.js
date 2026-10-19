import pool from './src/config/database.js';
import axios from 'axios';
import fs from 'fs';
import path from 'path';

const API_URL = 'http://localhost:5000/api';

async function verify() {
  console.log('--- VERIFICATION 1: DATABASE SCHEMA ---');
  const [cols] = await pool.execute(`SHOW COLUMNS FROM student_profiles LIKE 'interests'`);
  console.log('Columns found:');
  console.log(cols);

  console.log('\n--- VERIFICATION 2: SIGN IN UI (SocialAuthButton disabled) ---');
  const btnContent = fs.readFileSync(path.join(process.cwd(), '../frontend/src/components/design/SocialAuthButton.jsx'), 'utf8');
  if (btnContent.includes('disabled')) {
    console.log('SUCCESS: SocialAuthButton has disabled attribute.');
    console.log(btnContent.split('\n').slice(0, 8).join('\n') + '...');
  } else {
    console.log('FAIL: SocialAuthButton is not disabled.');
  }

  console.log('\n--- VERIFICATION 3: REGISTRATION FLOW ---');
  const timestamp = Date.now();
  const testEmail = `new_${timestamp}@example.com`;
  const interests = ['Python Programming', 'Database Management Systems'];
  
  try {
    const res = await axios.post(`${API_URL}/auth/register`, {
      name: 'Test Redesign',
      email: testEmail,
      password: 'Password@123',
      interests: interests
    });
    console.log('API Registration Success:', res.data.message);
    
    // Verify in DB
    const [dbRows] = await pool.execute(`
      SELECT u.email, sp.interests 
      FROM users u 
      JOIN student_profiles sp ON u.id = sp.user_id 
      WHERE u.email = ?
    `, [testEmail]);
    console.log('DB Row Data:', dbRows[0]);
  } catch (err) {
    console.error('Registration failed:', err.response?.data || err.message);
  }

  console.log('\n--- VERIFICATION 4: PROGRESS & SUBJECTS REAL DATA ---');
  try {
    // Log in as demo student
    const loginRes = await axios.post(`${API_URL}/auth/login`, {
      email: 'student@learnifyx.com',
      password: 'Student@123'
    });
    const token = loginRes.data.data.token;

    const progRes = await axios.get(`${API_URL}/progress`, { headers: { Authorization: `Bearer ${token}` } });
    console.log('Progress Dashboard API Output (No fake XP/Streak, real data only):');
    console.log(JSON.stringify(progRes.data.data, null, 2));

    const subjRes = await axios.get(`${API_URL}/subjects`, { headers: { Authorization: `Bearer ${token}` } });
    console.log('\nSubjects API Output (verifiable progress for buttons):');
    console.log(JSON.stringify(subjRes.data.data.filter(s => s.id === 1 || s.id === 2 || s.id === 3), null, 2));
  } catch (err) {
    console.error('API failed:', err.response?.data || err.message);
  }

  process.exit();
}
verify();

