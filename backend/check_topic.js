import pool from './src/config/database.js';

async function checkResources() {
  const [topic] = await pool.execute('SELECT name FROM topics WHERE id = 23');
  console.log('Topic 23:', topic[0].name);

  const [resources] = await pool.execute('SELECT title, difficulty FROM learning_resources WHERE topic_id = 23');
  console.log('Resources:', resources);

  const [recs] = await pool.execute('SELECT * FROM recommendations ORDER BY created_at DESC LIMIT 5');
  console.log('Recent recommendations:', recs);

  process.exit(0);
}

checkResources();
