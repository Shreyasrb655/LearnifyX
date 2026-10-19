import http from 'http';

const data = JSON.stringify({
  name: "Shreyas R B",
  email: "shreyasrb100@gmail.com",
  password: "Student@123",
  interests: []
});

const req = http.request('http://localhost:5000/api/auth/register', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': data.length
  }
}, (res) => {
  let body = '';
  res.on('data', d => body += d);
  res.on('end', () => console.log('STATUS:', res.statusCode, 'BODY:', body));
});

req.on('error', e => console.error(e));
req.write(data);
req.end();
