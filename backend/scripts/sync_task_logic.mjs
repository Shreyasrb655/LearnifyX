// Copies the task logic (single source: backend/src/tasks/logic) and the topic ranking policy
// (backend/src/services/personalise/rankTopics.js) into the frontend, which cannot import from the backend
// folder (they deploy separately). verify_task_keys.mjs fails if the copies differ.
//   node scripts/sync_task_logic.mjs
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url));
const from = path.join(here, '../src/tasks/logic');
const to = path.join(here, '../../frontend/src/components/tasks/logic');
mkdirSync(to, { recursive: true });
for (const f of readdirSync(from)) { copyFileSync(path.join(from, f), path.join(to, f)); console.log('copied', f); }
copyFileSync(path.join(here, '../src/services/personalise/rankTopics.js'), path.join(here, '../../frontend/src/components/dashboard/rankTopics.js'));
console.log('copied rankTopics.js');
