// SAFETY GUARD added 19 Oct: this script can modify or destroy database data.
// It will refuse to run unless you explicitly set I_UNDERSTAND_THIS_DELETES_DATA=yes
if (process.env.I_UNDERSTAND_THIS_DELETES_DATA !== 'yes') {
  console.error('Refusing to run: this script can delete database data. ' +
    'Set I_UNDERSTAND_THIS_DELETES_DATA=yes to override.');
  process.exit(1);
}

import axios from 'axios';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
dotenv.config({ path: './.env' });

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'learnifyx_db'
});

async function run() {
  console.log('Testing interests validation...');
  
  const payload = {
    name: 'Test User',
    email: 'test' + Date.now() + Math.random() + '@example.com',
    password: 'Password1',
    interests: ['Python Programming', 'Fake Subject']
  };

  try {
    await axios.post('http://localhost:5000/api/auth/register', payload);
    console.log('? Invalid interest passed incorrectly!');
  } catch (err) {
    console.log('? Invalid interest blocked correctly:', JSON.stringify(err.response?.data));
  }

  payload.email = 'test' + Date.now() + Math.random() + '@example.com';
  payload.interests = ['Python Programming'];
  try {
    await axios.post('http://localhost:5000/api/auth/register', payload);
    console.log('? Valid interest passed correctly!');
  } catch (err) {
    console.log('? Valid interest blocked incorrectly!', JSON.stringify(err.response?.data));
  }

  // Create a new subject
  console.log('\nCreating new subject "Quantum Computing"...');
  await pool.query('INSERT INTO subjects (name, description) VALUES (?, ?)', ['Quantum Computing', 'QC description']);
  
  payload.email = 'test' + Date.now() + Math.random() + '@example.com';
  payload.interests = ['Python Programming', 'Quantum Computing'];
  try {
    await axios.post('http://localhost:5000/api/auth/register', payload);
    console.log('? Newly created subject "Quantum Computing" passed correctly!');
  } catch (err) {
    console.log('? Newly created subject blocked incorrectly!', JSON.stringify(err.response?.data));
  }

  // Cleanup
  await pool.query('DELETE FROM subjects WHERE name = "Quantum Computing"');
  await pool.query('DELETE FROM users WHERE email LIKE "test%@example.com"');
  console.log('Cleanup done.');
  process.exit();
}
run();
