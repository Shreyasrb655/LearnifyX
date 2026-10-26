// Throwaway Gemini smoke test. Run from backend/: node scripts/gemini_smoketest.mjs
// Never prints the API key.
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import dotenv from 'dotenv';
import { GoogleGenerativeAI } from '@google/generative-ai';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const key = process.env.GEMINI_API_KEY;
if (!key) {
  console.error('GEMINI_API_KEY is not set in backend/.env');
  process.exit(1);
}

const redact = (msg) => String(msg).split(key).join('[REDACTED]');

try {
  // The SDK has no listModels, so use the REST endpoint (key sent as a header, not in the URL).
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', {
    headers: { 'x-goog-api-key': key },
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`listModels HTTP ${res.status}: ${JSON.stringify(body.error ?? body)}`);

  const models = body.models ?? [];
  const generative = models.filter((m) => m.supportedGenerationMethods?.includes('generateContent'));
  console.log(`Available models (${models.length}):`);
  for (const m of models) console.log(`  ${m.name.replace('models/', '')}`);

  // Older flash models (e.g. gemini-2.5-flash) return 404 for new keys, so take the newest stable gemini-X.Y-flash.
  const flash = generative
    .map((m) => m.name.replace('models/', ''))
    .filter((n) => /^gemini-[\d.]+-flash$/.test(n))
    .sort((a, b) => parseFloat(b.split('-')[1]) - parseFloat(a.split('-')[1]));
  if (!flash.length) throw new Error('No flash model with generateContent found');

  // Fall through to the next flash model on errors like 503 (high demand) or 404 (retired).
  const genAI = new GoogleGenerativeAI(key);
  let lastErr;
  for (const modelName of flash) {
    try {
      const result = await genAI.getGenerativeModel({ model: modelName }).generateContent('Reply with exactly: STEVE OK');
      console.log(`\nModel used: ${modelName}`);
      console.log(`Reply: ${JSON.stringify(result.response.text())}`);
      process.exit(0);
    } catch (err) {
      lastErr = err;
      console.log(`\n${modelName} failed: ${redact(err?.message ?? err)}`);
    }
  }
  throw lastErr;
} catch (err) {
  console.error('ERROR:', redact(err?.message ?? err));
  process.exit(1);
}
