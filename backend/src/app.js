import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { env } from './config/environment.js';
import { bodyInBounds } from './middleware/bodyLimits.js';
import { errorHandler } from './middleware/errorHandler.js';
import routes from './routes/index.js';
import { isLanOrigin } from './utils/lan.js';
import { pingDatabase } from './config/database.js';
import { mlHealth } from './services/mlService.js';

const app = express();
// Locally the Vite dev proxy sends X-Forwarded-For, so trust it from loopback only. On Render
// (production) the default is one hop, Render's load balancer. TRUST_PROXY overrides both.
app.set('trust proxy', env.TRUST_PROXY);

// ─── Security ────────────────────────────────────────────
app.use(helmet());

// ─── CORS ────────────────────────────────────────────────
// Configured origins, plus (outside production) any localhost / private-LAN origin, so a phone on
// the same Wi-Fi can use the app. The Vite proxy makes most calls same-origin anyway.
const origins = env.CORS_ORIGIN.split(',').map(o => o.trim()).filter(Boolean);
export function corsOriginAllowed(origin) {
  if (!origin) return true; // same-origin / non-browser requests
  if (origins.includes(origin)) return true;
  return env.NODE_ENV !== 'production' && isLanOrigin(origin);
}
app.use(cors({
  origin: (origin, cb) => cb(null, corsOriginAllowed(origin)),
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// ─── Body Parsing ────────────────────────────────────────
// The largest honest body, a hand-in, is under 100 KB. Reading 10 MB of brackets held the server for seconds.
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(bodyInBounds);

// ─── Health Check ────────────────────────────────────────
// /api/health/live: process is up (Render's health check; no DB or ML call, so it never wakes
// the ML service). /api/health: also reports the database and the ML service; 503 if the DB is down.
// commit: the git commit this build runs (Render sets RENDER_GIT_COMMIT); deploy.ps1 waits for it.
// node: the Node version (deploy.ps1 checks Render runs 24.x).
const COMMIT = process.env.RENDER_GIT_COMMIT || null;
app.get('/api/health/live', (req, res) => {
  res.json({ success: true, status: 'ok', commit: COMMIT, node: process.version, timestamp: new Date().toISOString() });
});
app.get('/api/health', async (req, res) => {
  const [database, ml] = await Promise.all([pingDatabase(), mlHealth()]);
  const ok = database.ok;
  res.status(ok ? 200 : 503).json({
    success: ok,
    status: !ok ? 'down' : ml.ok ? 'ok' : 'degraded',
    message: ok ? 'LearnifyX API is running' : 'Database unreachable',
    environment: env.NODE_ENV,
    database,
    ml,
    commit: COMMIT,
    timestamp: new Date().toISOString(),
  });
});

// ─── API Routes ──────────────────────────────────────────
app.use('/api', routes);

// ─── 404 Handler ─────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.method} ${req.originalUrl} not found`,
  });
});

// ─── Centralized Error Handler ───────────────────────────
app.use(errorHandler);

export default app;
