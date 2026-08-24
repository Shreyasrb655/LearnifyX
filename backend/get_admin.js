import pool from './src/config/database.js';

pool.execute('SELECT email FROM users WHERE role="ADMIN"').then(res => {
  console.log(res[0]);
  process.exit(0);
});
