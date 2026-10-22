import { GoogleGenerativeAI } from '@google/generative-ai';
import { env } from '../config/environment.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Koji: the Gemini-backed learning assistant.
 * Answers are grounded in lesson material passed in as context.
 */

// Tried in order. 503/overload -> one retry on the same model, then the next;
// 404/not-available (and other per-model failures) -> straight to the next.
export const KOJI_MODELS = ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-flash-latest'];

const MAX_OUTPUT_TOKENS = 512;
const TIMEOUT_MS = 20000;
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

async function generate(modelName, systemInstruction, contents) {
  const model = getClient().getGenerativeModel(
    {
      model: modelName,
      systemInstruction,
      // Thinking tokens count against maxOutputTokens and truncated replies at ~20 visible tokens; Koji doesn't need them.
      generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS, thinkingConfig: { thinkingBudget: 0 } },
    },
    { timeout: TIMEOUT_MS }
  );
  const result = await model.generateContent({ contents });
  const text = result.response.text().trim();
  if (!text) throw new Error(`Empty reply from ${modelName}`);
  return text;
}

/**
 * Ask Koji. Returns { text, modelUsed }; throws ApiError(503) if every model fails.
 */
export async function askKoji({ systemPersona = KOJI_PERSONA, groundingContext = '', history = [], userMessage }) {
  const systemInstruction = groundingContext
    ? `${systemPersona}\n\n--- LESSON MATERIAL (your only source) ---\n${groundingContext}\n--- END LESSON MATERIAL ---`
    : systemPersona;
  const contents = [...toContents(history), { role: 'user', parts: [{ text: userMessage }] }];

  for (const modelName of KOJI_MODELS) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return { text: await generate(modelName, systemInstruction, contents), modelUsed: modelName };
      } catch (err) {
        console.warn(`Koji: ${modelName} attempt ${attempt} failed: ${redact(err?.message ?? err)}`);
        if (isFatal(err)) throw new ApiError(503, RESTING_MESSAGE);
        if (!(isOverloaded(err) && attempt === 1)) break;
      }
    }
  }
  throw new ApiError(503, RESTING_MESSAGE);
}

export const kojiService = { askKoji, lessonToContext, KOJI_MODELS, KOJI_PERSONA };
