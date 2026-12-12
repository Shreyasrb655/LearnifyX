// Import first in a test that loads backend modules directly: gives them settings without reading any .env.
// The address is closed on purpose, so a unit test that touches a database fails at once.
import { TEST_JWT_SECRET } from './env.mjs';

Object.assign(process.env, { NODE_ENV: 'test', JWT_SECRET: TEST_JWT_SECRET, DB_HOST: '127.0.0.1', DB_PORT: '1', DB_USER: 'nobody', DB_PASSWORD: 'none', DB_NAME: 'learnifyx_test' });
