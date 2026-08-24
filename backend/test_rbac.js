import axios from 'axios';

async function testRBAC() {
  try {
    console.log('Logging in as student...');
    const loginRes = await axios.post('http://localhost:5000/api/auth/login', {
      email: 'student@learnifyx.com',
      password: 'Student@123'
    });
    
    const token = loginRes.data.data.token;
    console.log('Got student token. Attempting to hit POST /api/admin/subjects...');
    
    try {
      await axios.post('http://localhost:5000/api/admin/subjects', 
        { name: 'Hacked Subject', description: 'Should not work' },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      console.log('❌ RBAC FAIL: Student was able to create a subject!');
    } catch (err) {
      if (err.response && err.response.status === 403) {
        console.log('✅ RBAC SUCCESS: Backend returned 403 Forbidden.');
      } else {
        console.log(`❌ RBAC FAIL: Backend returned ${err.response?.status || err.message}`);
      }
    }
  } catch (err) {
    console.error('Test setup failed:', err.message);
  }
}

testRBAC();
