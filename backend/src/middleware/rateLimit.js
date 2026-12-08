import { rateLimit } from 'express-rate-limit';
import { env } from '../config/environment.js';

/**
 * Phase 14: rate limits for the sign-in style endpoints, per client IP (req.ip, which relies on
 * the "trust proxy" setting). On by default in production, off locally so test drivers that
 * create many accounts keep working; AUTH_RATE_LIMIT=on|off overrides.
 */
const enabled = (process.env.AUTH_RATE_LIMIT || (env.IS_PRODUCTION ? 'on' : 'off')).toLowerCase() !== 'off';
const windowMs = env.AUTH_RATE_LIMIT_WINDOW_MIN * 60 * 1000;

function limiter({ limit, message, skipSuccessfulRequests = false, window = windowMs }) {
  if (!enabled) return (req, res, next) => next();
  return rateLimit({
    windowMs: window,
    limit,
    skipSuccessfulRequests,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ success: false, message }),
  });
}

// Only failed logins count, so a class signing in from one school network isn't blocked.
export const loginLimiter = limiter({
  limit: env.AUTH_RATE_LIMIT_MAX,
  skipSuccessfulRequests: true,
  message: 'Too many failed sign-in attempts. Please wait a few minutes and try again.',
});

export const registerLimiter = limiter({
  limit: env.AUTH_RATE_LIMIT_MAX,
  window: 60 * 60 * 1000,
  message: 'Too many accounts created from this network. Please try again later.',
});

export const passwordResetLimiter = limiter({
  limit: Math.max(5, Math.floor(env.AUTH_RATE_LIMIT_MAX / 2)),
  message: 'Too many password reset requests. Please wait a few minutes and try again.',
});
