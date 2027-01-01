// Paths, database targets and process environments for the test suite.
// Safety: the suite only ever opens databases named learnifyx_test or learnifyx_test_*. From backend/.env
// it reads the local server address and login (DB_HOST, DB_PORT, DB_USER, DB_PASSWORD) and nothing else.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const BACKEND = path.join(ROOT, 'backend');
export const FRONTEND = path.join(ROOT, 'frontend');
export const ML = path.join(ROOT, 'ml-service');
export const RESULTS = path.join(ROOT, 'test-results');
// Working folder of the test servers: it holds no .env, so dotenv finds nothing to load.
export const RUN_DIR = path.join(RESULTS, '.run');
export const backendRequire = createRequire(path.join(BACKEND, 'package.json'));

export const DB_NAME = 'learnifyx_test';
export const TIDB_IMAGE = 'pingcap/tidb:v8.5.3'; // what TiDB Cloud Starter reports (8.0.11-TiDB-v8.5.3-serverless)
export const TIDB_SQL_MODE = 'ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';
export const TEST_TIMEZONE = '+05:30'; // as both services run in production (render.yaml)

export function guardDbName(name) {
  if (!/^learnifyx_test(_[a-z0-9]+)?$/.test(String(name))) throw new Error(`Refusing to use database "${name}": tests only run on learnifyx_test`);
  return name;
}

function backendDotenv() {
  const out = {};
  const file = path.join(BACKEND, '.env');
  if (!fs.existsSync(file)) return out;
  const parsed = backendRequire('dotenv').parse(fs.readFileSync(file));
  for (const k of ['DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD']) if (parsed[k] !== undefined) out[k] = parsed[k];
  return out;
}

/** { target, host, port, user, password }. TEST_DB_* overrides win (CI uses them). */
export function dbTarget(target = process.env.TEST_DB_TARGET || 'local') {
  if (target === 'tidb') {
    return {
      target, host: process.env.TEST_TIDB_HOST || '127.0.0.1', port: Number(process.env.TEST_TIDB_PORT || 4000),
      user: process.env.TEST_TIDB_USER || 'root', password: process.env.TEST_TIDB_PASSWORD || '',
    };
  }
  const env = backendDotenv();
  const host = process.env.TEST_DB_HOST || env.DB_HOST || 'localhost';
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) throw new Error(`Refusing to test against DB_HOST ${host}: the local target must be on this computer`);
  return {
    target: 'local', host, port: Number(process.env.TEST_DB_PORT || env.DB_PORT || 3306),
    user: process.env.TEST_DB_USER || env.DB_USER || 'root', password: process.env.TEST_DB_PASSWORD ?? env.DB_PASSWORD ?? '',
  };
}

/** DB_* variables for the API, the ML service and backend/scripts, always on a test database. */
export function dbEnv(db, name = DB_NAME) {
  guardDbName(name);
  return {
    DB_HOST: db.host, DB_PORT: String(db.port), DB_USER: db.user, DB_PASSWORD: db.password, DB_NAME: name,
    DB_SSL: 'false', DB_TIMEZONE: TEST_TIMEZONE, DB_SESSION_SQL_MODE: db.target === 'local' ? TIDB_SQL_MODE : '',
  };
}

// Only what a process needs to run at all: the shell's own variables never reach the services.
export function baseEnv() {
  const keep = ['PATH', 'Path', 'PATHEXT', 'SystemRoot', 'SYSTEMROOT', 'windir', 'COMSPEC', 'TEMP', 'TMP', 'TMPDIR', 'HOME', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'LANG', 'CI', 'PLAYWRIGHT_BROWSERS_PATH', 'NUMBER_OF_PROCESSORS', 'ProgramFiles', 'ProgramData', 'FORCE_COLOR', 'LD_LIBRARY_PATH', 'VITE_STORY_LESSONS', 'SUBJECT_EVALUATION', 'VITE_NEW_DESIGN'];
  return Object.fromEntries(keep.filter((k) => process.env[k] !== undefined).map((k) => [k, process.env[k]]));
}

// Test-only values, never used outside this suite.
export const TEST_ADMIN_CODE = 'test-suite-admin-code';
export const TEST_JWT_SECRET = 'test-suite-jwt-secret-not-used-anywhere-else-0001';

export function apiEnv(db, { port, mlUrl, webUrl, smtpPort, extra = {}, name = DB_NAME }) {
  return {
    ...baseEnv(), ...dbEnv(db, name),
    NODE_ENV: 'test', PORT: String(port),
    JWT_SECRET: TEST_JWT_SECRET, JWT_EXPIRES_IN: '7d', ADMIN_SIGNUP_CODE: TEST_ADMIN_CODE,
    CORS_ORIGIN: webUrl, FRONTEND_URL: webUrl, ML_SERVICE_URL: mlUrl, ML_SERVICE_TIMEOUT_MS: '15000',
    SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtpPort), SMTP_SECURE: 'false', SMTP_USER: 'test', SMTP_PASS: 'test', MAIL_FROM: 'LearnifyX <noreply@test.local>',
    GEMINI_API_KEY: 'test-gemini-key', YOUTUBE_API_KEY: 'test-youtube-key', // answered by tests/lib/mock-external.mjs
    TEST_EXTERNAL_LOG: path.join(RUN_DIR, 'external.log'),
    RENDER_GIT_COMMIT: 'testcommit0000000000000000000000000000000',
    ...extra,
  };
}

export function mlEnv(db, { name = DB_NAME, extra = {} } = {}) {
  return { ...baseEnv(), ...dbEnv(db, name), PYTHONUNBUFFERED: '1', PYTHONDONTWRITEBYTECODE: '1', RENDER_GIT_COMMIT: 'testcommit0000000000000000000000000000000', ML_SERVICE_TOKEN: '', ...extra };
}

export function pythonExe() {
  if (process.env.TEST_PYTHON) return process.env.TEST_PYTHON;
  for (const p of [path.join(ML, '.venv/Scripts/python.exe'), path.join(ML, '.venv/bin/python')]) if (fs.existsSync(p)) return p;
  return process.platform === 'win32' ? 'python' : 'python3';
}
