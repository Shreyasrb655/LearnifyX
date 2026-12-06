import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { env } from './config/environment.js';
import { errorHandler } from './middleware/errorHandler.js';
import routes from './routes/index.js';
import { isLanOrigin } from './utils/lan.js';

const app = express();
// The Vite dev proxy (and any local reverse proxy) sends X-Forwarded-For: trust it from loopback
// only, so req.ip is the real device's address in the devices list.
app.set('trust proxy', 'loopback');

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
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// ─── Health Check ────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ success: true, message: 'LearnifyX API is running', timestamp: new Date().toISOString() });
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
