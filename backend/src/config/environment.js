import dotenv from 'dotenv';

dotenv.config();

const smtpPort = parseInt(process.env.SMTP_PORT || '587', 10);

function parseBoolean(value, fallback = false) {
  if (value === undefined) {
    return fallback;
  }

  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

function requireEnv(name) {
  const value = process.env[name];
  if (value === undefined) {
    console.error(`❌ Missing required environment variable: ${name}`);
    console.error(`   Copy .env.example to .env and fill in the values.`);
    process.exit(1);
  }
  return value;
}

export const env = {
  // Admin self-signup access code. Empty disables admin sign-up.
  ADMIN_SIGNUP_CODE: (process.env.ADMIN_SIGNUP_CODE || '').trim(),

  // Server
  PORT: parseInt(process.env.PORT || '5000', 10),
  NODE_ENV: process.env.NODE_ENV || 'development',

  // Database
  DB_HOST: process.env.DB_HOST || 'localhost',
  DB_PORT: parseInt(process.env.DB_PORT || '3306', 10),
  DB_USER: process.env.DB_USER || 'root',
  DB_PASSWORD: requireEnv('DB_PASSWORD'),
  DB_NAME: process.env.DB_NAME || 'learnifyx_db',
  DB_CONNECTION_LIMIT: parseInt(process.env.DB_CONNECTION_LIMIT || '10', 10),

  // JWT
  JWT_SECRET: requireEnv('JWT_SECRET'),
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',

  // CORS
  CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:5173',

  // Where emailed links (password reset) point. Defaults to the first CORS origin.
  FRONTEND_URL: (process.env.FRONTEND_URL || (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',')[0])
    .trim()
    .replace(/\/+$/, ''),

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

  // Internal Python ML service (ml-service/), reached only from this backend
  ML_SERVICE_URL: (process.env.ML_SERVICE_URL || 'http://localhost:8000').trim().replace(/\/+$/, ''),
  ML_SERVICE_TOKEN: process.env.ML_SERVICE_TOKEN || '',
  ML_SERVICE_TIMEOUT_MS: parseInt(process.env.ML_SERVICE_TIMEOUT_MS || '15000', 10),
};
