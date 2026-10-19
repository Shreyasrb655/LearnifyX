import pool from './src/config/database.js';
pool.query('SELECT JSON_VALID("[]") as valid').then(res => { console.log(res[0]); process.exit(); });
