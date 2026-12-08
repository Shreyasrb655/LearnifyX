import dotenv from 'dotenv';

dotenv.config();

const smtpPort = parseInt(process.env.SMTP_PORT || '587', 10);
const NODE_ENV = process.env.NODE_ENV || 'development';
const isProduction = NODE_ENV === 'production';

function parseBoolean(value, fallback = false) {
  if (value === undefined || value === '') {
    return fallback;
  }

  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

function fail(message) {
  console.error(`❌ ${message}`);
  console.error('   Locally: copy backend/.env.example to backend/.env. On Render: set it in the service\'s Environment tab.');
  process.exit(1);
}

function requireEnv(name) {
  const value = process.env[name];
  if (value === undefined || (isProduction && value.trim() === '')) {
    fail(`Missing required environment variable: ${name}`);
  }
  return value;
}

// In production the values that have localhost defaults must be set explicitly.
function prodRequired(name, devDefault) {
  const value = (process.env[name] || '').trim();
  if (value) return value;
  if (isProduction) fail(`Missing required environment variable in production: ${name}`);
  return devDefault;
}

// Phase 14: Express "trust proxy". Locally only loopback (the Vite proxy); on Render one hop
// (Render's load balancer), so req.ip is the client's address for rate limiting and device labels.
function parseTrustProxy(value) {
  if (value === undefined || value.trim() === '') return isProduction ? 1 : 'loopback';
  const v = value.trim();
  if (/^\d+$/.test(v)) return parseInt(v, 10);
  if (v === 'true') return true;
  if (v === 'false') return false;
  return v; // e.g. 'loopback' or a comma-separated list of addresses/subnets
}

const JWT_SECRET = requireEnv('JWT_SECRET');
if (isProduction && JWT_SECRET.length < 32) {
  fail('JWT_SECRET must be at least 32 characters in production.');
}

const CORS_ORIGIN = prodRequired('CORS_ORIGIN', 'http://localhost:5173');
const ML_SERVICE_URL = prodRequired('ML_SERVICE_URL', 'http://localhost:8000').replace(/\/+$/, '');
const ML_SERVICE_TOKEN = (process.env.ML_SERVICE_TOKEN || '').trim();
if (isProduction && ML_SERVICE_TOKEN.length < 32) {
  // The hosted ML service is on the public internet, so it must check the shared token.
  fail('ML_SERVICE_TOKEN must be set (32+ characters, same value as the ML service) in production.');
}

const DB_TIMEZONE = (process.env.DB_TIMEZONE || '').trim();
if (DB_TIMEZONE && !/^[+-](0\d|1[0-4]):[0-5]\d$/.test(DB_TIMEZONE)) {
  fail('DB_TIMEZONE must look like +05:30 or -04:00 (leave it empty to use the database default).');
}

export const env = {
  // Admin self-signup access code. Empty disables admin sign-up.
  ADMIN_SIGNUP_CODE: (process.env.ADMIN_SIGNUP_CODE || '').trim(),

  // Server
  PORT: parseInt(process.env.PORT || '5000', 10),
  NODE_ENV,
  IS_PRODUCTION: isProduction,
  TRUST_PROXY: parseTrustProxy(process.env.TRUST_PROXY),

  // Database
  DB_HOST: process.env.DB_HOST || 'localhost',
  DB_PORT: parseInt(process.env.DB_PORT || '3306', 10),
  DB_USER: process.env.DB_USER || 'root',
  DB_PASSWORD: requireEnv('DB_PASSWORD'),
  DB_NAME: process.env.DB_NAME || 'learnifyx_db',
  DB_CONNECTION_LIMIT: parseInt(process.env.DB_CONNECTION_LIMIT || '10', 10),
  // TLS to the database. TiDB Cloud requires it; local MariaDB does not use it.
  DB_SSL: parseBoolean(process.env.DB_SSL, false),
  // Optional PEM CA file path. Empty = Node's built-in CA list (enough for TiDB Cloud).
  DB_SSL_CA: (process.env.DB_SSL_CA || '').trim(),
  // Session time zone (e.g. +05:30) so NOW()/dates match the local MariaDB. Empty = server default.
  DB_TIMEZONE,

  // JWT
  JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',

  // CORS (comma-separated list of allowed browser origins)
  CORS_ORIGIN,

  // Where emailed links (password reset) point. Defaults to the first CORS origin.
  FRONTEND_URL: (process.env.FRONTEND_URL || CORS_ORIGIN.split(',')[0])
    .trim()
    .replace(/\/+$/, ''),

  // Rate limits for login / register / password reset (per client IP)
  AUTH_RATE_LIMIT_WINDOW_MIN: parseInt(process.env.AUTH_RATE_LIMIT_WINDOW_MIN || '15', 10),
  AUTH_RATE_LIMIT_MAX: parseInt(process.env.AUTH_RATE_LIMIT_MAX || '20', 10),

  // Quiz Timer
  QUIZ_TIMER_GRACE_SECONDS: parseInt(process.env.QUIZ_TIMER_GRACE_SECONDS || '30', 10),

  // Email
  SMTP_HOST: process.env.SMTP_HOST || '',
  SMTP_PORT: smtpPort,
  SMTP_SECURE: parseBoolean(process.env.SMTP_SECURE, smtpPort === 465),
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  MAIL_FROM: process.env.MAIL_FROM || process.env.SMTP_USER || '',

  // Gemini (Steve assistant)
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',

  // YouTube Data API (video fallback search)
  YOUTUBE_API_KEY: (process.env.YOUTUBE_API_KEY || '').trim(),

  // Internal Python ML service (ml-service/), reached only from this backend
  ML_SERVICE_URL,
  ML_SERVICE_TOKEN,
  ML_SERVICE_TIMEOUT_MS: parseInt(process.env.ML_SERVICE_TIMEOUT_MS || '15000', 10),
};
