// node tests/fixtures/build.mjs [--db=local|tidb]: rebuild learnifyx_test (migrations + seed) without running tests.
import { dbTarget } from '../lib/env.mjs';
import { migrateFromEmpty } from '../lib/db.mjs';
import { seed } from './seed.mjs';

const target = process.argv.find((a) => a.startsWith('--db='))?.slice(5) ?? 'local';
const t = Date.now();
const db = dbTarget(target);
await migrateFromEmpty({ target: db });
await seed(db, { log: (l) => console.log(`  ${l}`) });
console.log(`learnifyx_test ready on ${target} in ${Math.round((Date.now() - t) / 100) / 10} s`);
