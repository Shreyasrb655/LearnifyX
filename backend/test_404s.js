import axios from 'axios';

const API_URL = 'http://localhost:5000/api';

async function test404s() {
  console.log('--- Testing API 404s with auth ---');
  try {
    const loginRes = await axios.post(`${API_URL}/auth/login`, {
      email: 'student@learnifyx.com',
      password: 'Student@123'
    });
    const token = loginRes.data.token;
    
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
  } catch (err) {
    console.error('Login failed:', err.message);
  }
}

test404s();
