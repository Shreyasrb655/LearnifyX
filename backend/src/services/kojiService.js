import { GoogleGenerativeAI } from '@google/generative-ai';
import { env } from '../config/environment.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Koji: the Gemini-backed learning assistant.
 * Answers are grounded in lesson material passed in as context.
 */

// Tried in order. 404/not-available (and other per-model failures) -> straight to the next.
// Whether a 503/overload gets a retry on the same model depends on the latency profile below.
export const KOJI_MODELS = ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-flash-latest'];

/**
 * How long Koji may spend per call, per model, and in total.
 * - hint: the learner is mid-test, so fail over fast: no 503 retry, 8s per model, ~24s overall,
 *   and hedged: if a model hasn't answered after hedgeAfterMs, the next one starts in parallel
 *   and the first success wins (the slower call is left to finish or time out on its own).
 * - chat: teaching can afford patience (one 503 retry per model) but every attempt and the
 *   whole request are still capped, so a stalled model can't hold the chat open for minutes.
 */
export const KOJI_PROFILES = {
  hint: { perCallTimeoutMs: 8000, retryOverloaded: false, totalBudgetMs: 24000, hedgeAfterMs: 3000 },
  chat: { perCallTimeoutMs: 15000, retryOverloaded: true, totalBudgetMs: 45000 },
};
// Not worth starting a call with less time than this left in the budget.
const MIN_CALL_MS = 2000;

const MAX_OUTPUT_TOKENS = 512;
const MAX_HISTORY_TURNS = 10;
const RESTING_MESSAGE = 'Koji is resting - try again in a moment';

export const KOJI_PERSONA = `You are Koji, a warm, encouraging, slightly playful learning buddy inside LearnifyX (think Brilliant's Koji). You explain clearly and briefly, use simple language and short examples, and make learning feel approachable. You teach ONLY from the lesson material you are given as context - if a question is outside it, gently steer back to the topic and say you're not sure rather than inventing facts. Never reveal a test's answer directly when asked for a hint; nudge the learner toward it. Keep replies concise (a few short paragraphs max).`;

let client = null;
function getClient() {
  if (!env.GEMINI_API_KEY) throw ApiError.internal('Koji is not configured (GEMINI_API_KEY missing)');
  client ??= new GoogleGenerativeAI(env.GEMINI_API_KEY);
  return client;
}

// Never let the key leak into logs or responses.
const redact = (msg) => (env.GEMINI_API_KEY ? String(msg).split(env.GEMINI_API_KEY).join('[REDACTED]') : String(msg));

const isOverloaded = (err) => err?.status === 503 || /\b503\b|overloaded|high demand/i.test(err?.message ?? '');
// Bad/denied key: no other model will do better. Other 400s may be model-specific, so fall through.
const isFatal = (err) => [401, 403].includes(err?.status) || (err?.status === 400 && /api key/i.test(err?.message ?? ''));

/**
 * Turn [{ role: 'user'|'assistant'|'model', text }] into Gemini contents (last N turns only).
 */
function toContents(history = []) {
  return history
    .filter((h) => h && typeof h.text === 'string' && h.text.trim())
    .slice(-MAX_HISTORY_TURNS)
    .map((h) => ({ role: h.role === 'user' ? 'user' : 'model', parts: [{ text: h.text }] }));
}

/**
 * Format a lesson row (title, summary, sections, worked_examples, key_points) as grounding text.
 */
export function lessonToContext(lesson) {
  const parse = (v) => (typeof v === 'string' ? JSON.parse(v) : v) ?? [];
  const lines = [`# Lesson: ${lesson.title}`];
  if (lesson.summary) lines.push('', lesson.summary);
  for (const s of parse(lesson.sections)) lines.push('', `## ${s.heading}`, s.body_md);
  const examples = parse(lesson.worked_examples);
  if (examples.length) {
    lines.push('', '## Worked examples');
    for (const w of examples) lines.push('', `### ${w.title}`, `Problem: ${w.problem}`, `Solution: ${w.solution_md}`);
  }
  const points = parse(lesson.key_points);
  if (points.length) lines.push('', '## Key points', ...points.map((p) => `- ${p}`));
  return lines.join('\n');
}

async function generate(modelName, systemInstruction, contents, timeoutMs) {
  const model = getClient().getGenerativeModel(
    {
      model: modelName,
      systemInstruction,
      // Thinking tokens count against maxOutputTokens and truncated replies at ~20 visible tokens; Koji doesn't need them.
      generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS, thinkingConfig: { thinkingBudget: 0 } },
    },
    { timeout: timeoutMs }
  );
  const result = await model.generateContent({ contents });
  const text = result.response.text().trim();
  if (!text) throw new Error(`Empty reply from ${modelName}`);
  return text;
}

/**
 * Hedged failover: one call per model, no retries. The next model starts as soon as the
 * current one fails, or after hedgeAfterMs if it is merely slow; the first success wins.
 */
function askHedged({ systemInstruction, contents, perCallTimeoutMs, hedgeAfterMs, deadline, profile, totalBudgetMs }) {
  return new Promise((resolve, reject) => {
    let next = 0; // index of the next model to start
    let inFlight = 0;
    let settled = false;
    let hedgeTimer = null;

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(hedgeTimer);
      fn(value);
    };
    const giveUpIfIdle = () => {
      if (inFlight === 0 && next >= KOJI_MODELS.length) finish(reject, new ApiError(503, RESTING_MESSAGE));
    };

    const launch = () => {
      clearTimeout(hedgeTimer);
      if (settled || next >= KOJI_MODELS.length) return giveUpIfIdle();
      const remaining = deadline - Date.now();
      if (remaining < MIN_CALL_MS) {
        next = KOJI_MODELS.length;
        if (inFlight === 0) console.warn(`Koji: ${profile} budget of ${totalBudgetMs}ms used up`);
        return giveUpIfIdle();
      }

      const modelName = KOJI_MODELS[next++];
      inFlight++;
      generate(modelName, systemInstruction, contents, Math.min(perCallTimeoutMs, remaining))
        .then((text) => finish(resolve, { text, modelUsed: modelName }))
        .catch((err) => {
          if (settled) return;
          console.warn(`Koji: ${modelName} failed: ${redact(err?.message ?? err)}`);
          if (isFatal(err)) return finish(reject, new ApiError(503, RESTING_MESSAGE));
          inFlight--;
          launch(); // fail over immediately
        });
      hedgeTimer = setTimeout(launch, hedgeAfterMs);
    };

    launch();
  });
}

/**
 * Ask Koji. Returns { text, modelUsed }; throws ApiError(503) if every model fails
 * or the profile's time budget runs out.
 */
export async function askKoji({
  systemPersona = KOJI_PERSONA,
  groundingContext = '',
  history = [],
  userMessage,
  profile = 'chat',
}) {
  const { perCallTimeoutMs, retryOverloaded, totalBudgetMs, hedgeAfterMs } = KOJI_PROFILES[profile] ?? KOJI_PROFILES.chat;
  const deadline = Date.now() + totalBudgetMs;
  const systemInstruction = groundingContext
    ? `${systemPersona}\n\n--- LESSON MATERIAL (your only source) ---\n${groundingContext}\n--- END LESSON MATERIAL ---`
    : systemPersona;
  const contents = [...toContents(history), { role: 'user', parts: [{ text: userMessage }] }];

  if (hedgeAfterMs) {
    return askHedged({ systemInstruction, contents, perCallTimeoutMs, hedgeAfterMs, deadline, profile, totalBudgetMs });
  }

  const maxAttempts = retryOverloaded ? 2 : 1;
  for (const modelName of KOJI_MODELS) {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining < MIN_CALL_MS) {
        console.warn(`Koji: ${profile} budget of ${totalBudgetMs}ms used up before ${modelName}`);
        throw new ApiError(503, RESTING_MESSAGE);
      }
      try {
        const timeoutMs = Math.min(perCallTimeoutMs, remaining);
        return { text: await generate(modelName, systemInstruction, contents, timeoutMs), modelUsed: modelName };
      } catch (err) {
        console.warn(`Koji: ${modelName} attempt ${attempt} failed: ${redact(err?.message ?? err)}`);
        if (isFatal(err)) throw new ApiError(503, RESTING_MESSAGE);
        if (!(isOverloaded(err) && attempt < maxAttempts)) break;
      }
    }
  }
  throw new ApiError(503, RESTING_MESSAGE);
}

export const kojiService = { askKoji, lessonToContext, KOJI_MODELS, KOJI_PROFILES, KOJI_PERSONA };
