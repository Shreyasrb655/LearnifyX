// personalise-fixes 6: which Gemini models answer with the key in backend/.env (or GEMINI_API_KEY).
// Lists the key's generateContent models, then sends one tiny prompt to each model in STEVE_MODELS
// (or the names given) with Steve's own generation settings. Uses 1 request per model of the free
// daily quota. Never prints the key.
//   cd backend; node scripts/check_steve_models.mjs [model ...]
import dotenv from 'dotenv';
dotenv.config({ quiet: true });
const { STEVE_MODELS, generationConfigFor, failureReason } = await import('../src/services/steveService.js');

const key = process.env.GEMINI_API_KEY;
if (!key) { console.log('GEMINI_API_KEY is not set'); process.exit(1); }
const hide = (s) => String(s).split(key).join('<key>');
const H = { 'x-goog-api-key': key, 'Content-Type': 'application/json' };
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const list = await fetch(`${BASE}?pageSize=500`, { headers: H }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
if (list.status !== 200) {
  console.log(`List models: ${list.status} ${hide(list.body?.error?.message ?? '')}`);
  console.log(list.status === 400 || list.status === 401 || list.status === 403 ? 'The key itself is refused: a new key is needed.' : 'The API did not answer the list call.');
  process.exit(1);
}
const listed = new Set((list.body.models ?? []).filter((m) => (m.supportedGenerationMethods ?? []).includes('generateContent')).map((m) => m.name.replace('models/', '')));
console.log(`The key works: ${listed.size} generateContent models listed.`);
const names = process.argv.slice(2).length ? process.argv.slice(2) : STEVE_MODELS;
let ok = 0;
for (const m of names) {
  const t = Date.now();
  let line;
  try {
    const res = await fetch(`${BASE}/${m}:generateContent`, { method: 'POST', headers: H, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Reply with the single word: ok' }] }], generationConfig: generationConfigFor(m) }) });
    const b = await res.json().catch(() => ({}));
    if (res.ok) { ok += 1; line = `answers (${JSON.stringify(b.candidates?.[0]?.content?.parts?.[0]?.text ?? '').slice(0, 20)})`; }
    else line = failureReason({ status: res.status, message: b.error?.message ?? '' }, 15000) + (b.error?.message ? ` - ${hide(b.error.message).slice(0, 120)}` : '');
  } catch (e) { line = failureReason(e, 15000); }
  console.log(`${m.padEnd(26)} ${listed.has(m) ? 'listed  ' : 'NOT LISTED'} ${String(Date.now() - t).padStart(6)} ms  ${line}`);
}
console.log(`${ok} of ${names.length} answered.`);
process.exit(0);
