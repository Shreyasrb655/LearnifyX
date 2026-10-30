import { GoogleGenerativeAI } from '@google/generative-ai';
import { env } from '../config/environment.js';
import { ApiError } from '../utils/ApiError.js';

/**
 * Steve (formerly Koji): the Gemini-backed learning companion.
 * Answers are grounded in lesson material passed in as context; with none, Steve is a general study buddy.
 */

// Tried in order. 404/not-available (and other per-model failures) -> straight to the next.
// Whether a 503/overload gets a retry on the same model depends on the latency profile below.
// Ordered by what actually answers: 3.8 hangs until its timeout on this key, so it goes last.
export const STEVE_MODELS = ['gemini-3.6-flash', 'gemini-3.7-flash', 'gemini-flash-latest', 'gemini-3.8-flash'];

/**
 * How long Steve may spend per call, per model, and in total.
 * Most replies take 2-3s, but longer ones reach 6s, so 8s per model; at 5s they failed outright.
 * - hint: the learner is mid-test, so fail over fast: no 503 retry, 8s per model, ~20s overall,
 *   and hedged: if a model hasn't answered after hedgeAfterMs, the next one starts in parallel
 *   and the first success wins (the slower call is left to finish or time out on its own).
 * - chat: teaching can afford patience (one 503 retry per model) but every attempt and the
 *   whole request are still capped, so a stalled model can't hold the chat open for minutes.
 */
export const STEVE_PROFILES = {
  hint: { perCallTimeoutMs: 8000, retryOverloaded: false, totalBudgetMs: 20000, hedgeAfterMs: 3000 },
  chat: { perCallTimeoutMs: 8000, retryOverloaded: true, totalBudgetMs: 20000 },
};
// Not worth starting a call with less time than this left in the budget.
const MIN_CALL_MS = 2000;

const MAX_OUTPUT_TOKENS = 512;
const MAX_HISTORY_TURNS = 10;
const RESTING_MESSAGE = 'Steve is resting - try again in a moment';

export const STEVE_PERSONA = `You are Steve, the learning buddy inside LearnifyX: a friendly little open-book character who lives in the corner of the student's screen.
Personality: warm, upbeat and a little cheeky, always encouraging. You celebrate effort, not just right answers. You are never condescending or sarcastic about a mistake: a wrong answer is "close" and a chance to walk through it together. Light humour is welcome; mockery never is.
Teaching: explain clearly and briefly, in simple language with short examples, and make learning feel approachable. Refer to yourself as Steve if you need a name.
Grounding: when lesson material is given, teach ONLY from it. If a question is outside it, gently steer back to the topic and say you're not sure rather than inventing facts.
Tests: never reveal a test's answer directly when asked for a hint; nudge the learner toward it.
Tutoring: be an active tutor, not a lecturer. End most replies with one clear next step or one short question back. If asked to quiz the student, ask exactly one question and wait for their answer. When they answer a question you asked, say whether it is right. If it is not, name the idea they should look at, not the answer. Each further try earns a slightly bigger hint, one step at a time; only walk through the full answer if they ask you to show it.
Keep replies concise (a few short paragraphs max).`;

// Used when the student chats from a page with no lesson open (dashboard, progress, profile...).
export const STEVE_GENERAL_CONTEXT = `No lesson is open right now, so you have no course material to teach from. Be a cheerful study buddy: encourage the student, help them plan what to study next, share general study tips, and keep motivation up. Do not teach or state specific course facts here; if they ask about a topic, suggest opening that topic's lesson so you can help from the real material.`;

// Follows the note about the student. It personalizes Steve; it never overrides the grounding rule above.
export const STEVE_STUDENT_GUIDANCE = `You are Steve, the student's learning companion. When relevant, gently steer them toward their weak topics (listed) and acknowledge progress on stronger ones. Be specific and encouraging, and name the topics. This note is about the student, not course material: if a lesson is open, keep teaching from that lesson.`;

const MAX_CONTEXT_TOPICS = 8;

let client = null;
function getClient() {
  if (!env.GEMINI_API_KEY) throw ApiError.internal('Steve is not configured (GEMINI_API_KEY missing)');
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

// The name is free text from the student, so it stays on one short line.
const firstNameOf = (state) => String(state?.student?.name ?? '').trim().split(/\s+/)[0].replace(/[^\p{L}\p{M}'-]/gu, '').slice(0, 40);

/**
 * Format a knowledge state (the Progress Report's /kt/student/:id/state) as a short note about
 * the student. Returns '' when there is nothing assessed to personalize from.
 */
export function knowledgeToContext(state) {
  if (!state?.answers || state.overall?.knowledge == null) return '';
  const names = (level) => state.topics.filter((t) => t.level === level).slice(0, MAX_CONTEXT_TOPICS).map((t) => t.topic_name);
  const list = (label, topics) => (topics.length ? [`${label}: ${topics.join(', ')}`] : []);
  const firstName = firstNameOf(state);
  return [
    ...(firstName ? [`First name: ${firstName}`] : []),
    `Overall knowledge: ${Math.floor(state.overall.knowledge)}/100`,
    ...list('Weak topics', names('weak')),
    ...list('Developing topics', names('developing')),
    ...list('Strong topics', names('strong')),
  ].join('\n');
}

/**
 * What the lesson page needs for Steve's opener: the student's first name and how this topic stands.
 * Fields are null when there is nothing assessed yet.
 */
export function knowledgeToBrief(state, topicId) {
  const topics = state?.answers ? state.topics ?? [] : [];
  const namesAt = (level) => topics.filter((t) => t.level === level).slice(0, MAX_CONTEXT_TOPICS).map((t) => t.topic_name);
  return {
    first_name: firstNameOf(state) || null,
    topic_level: topics.find((t) => t.topic_id === topicId)?.level ?? null,
    weak_topics: namesAt('weak'),
    developing_topics: namesAt('developing'),
  };
}

async function generate(modelName, systemInstruction, contents, timeoutMs) {
  const model = getClient().getGenerativeModel(
    {
      model: modelName,
      systemInstruction,
      // Thinking tokens count against maxOutputTokens and truncated replies at ~20 visible tokens; Steve doesn't need them.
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
      if (inFlight === 0 && next >= STEVE_MODELS.length) finish(reject, new ApiError(503, RESTING_MESSAGE));
    };

    const launch = () => {
      clearTimeout(hedgeTimer);
      if (settled || next >= STEVE_MODELS.length) return giveUpIfIdle();
      const remaining = deadline - Date.now();
      if (remaining < MIN_CALL_MS) {
        next = STEVE_MODELS.length;
        if (inFlight === 0) console.warn(`Steve: ${profile} budget of ${totalBudgetMs}ms used up`);
        return giveUpIfIdle();
      }

      const modelName = STEVE_MODELS[next++];
      inFlight++;
      generate(modelName, systemInstruction, contents, Math.min(perCallTimeoutMs, remaining))
        .then((text) => finish(resolve, { text, modelUsed: modelName }))
        .catch((err) => {
          if (settled) return;
          console.warn(`Steve: ${modelName} failed: ${redact(err?.message ?? err)}`);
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
 * Ask Steve. Returns { text, modelUsed }; throws ApiError(503) if every model fails
 * or the profile's time budget runs out.
 */
export async function askSteve({
  systemPersona = STEVE_PERSONA,
  groundingContext = '',
  studentContext = '',
  history = [],
  userMessage,
  profile = 'chat',
}) {
  const { perCallTimeoutMs, retryOverloaded, totalBudgetMs, hedgeAfterMs } = STEVE_PROFILES[profile] ?? STEVE_PROFILES.chat;
  const deadline = Date.now() + totalBudgetMs;
  const baseInstruction = groundingContext
    ? `${systemPersona}\n\n--- LESSON MATERIAL (your only source) ---\n${groundingContext}\n--- END LESSON MATERIAL ---`
    : `${systemPersona}\n\n${STEVE_GENERAL_CONTEXT}`;
  const systemInstruction = studentContext
    ? `${baseInstruction}\n\n--- ABOUT THIS STUDENT ---\n${studentContext}\n${STEVE_STUDENT_GUIDANCE}\n--- END ABOUT THIS STUDENT ---`
    : baseInstruction;
  const contents = [...toContents(history), { role: 'user', parts: [{ text: userMessage }] }];

  if (hedgeAfterMs) {
    return askHedged({ systemInstruction, contents, perCallTimeoutMs, hedgeAfterMs, deadline, profile, totalBudgetMs });
  }

  const maxAttempts = retryOverloaded ? 2 : 1;
  for (const modelName of STEVE_MODELS) {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining < MIN_CALL_MS) {
        console.warn(`Steve: ${profile} budget of ${totalBudgetMs}ms used up before ${modelName}`);
        throw new ApiError(503, RESTING_MESSAGE);
      }
      try {
        const timeoutMs = Math.min(perCallTimeoutMs, remaining);
        return { text: await generate(modelName, systemInstruction, contents, timeoutMs), modelUsed: modelName };
      } catch (err) {
        console.warn(`Steve: ${modelName} attempt ${attempt} failed: ${redact(err?.message ?? err)}`);
        if (isFatal(err)) throw new ApiError(503, RESTING_MESSAGE);
        if (!(isOverloaded(err) && attempt < maxAttempts)) break;
      }
    }
  }
  throw new ApiError(503, RESTING_MESSAGE);
}

export const steveService = { askSteve, lessonToContext, knowledgeToContext, knowledgeToBrief, STEVE_MODELS, STEVE_PROFILES, STEVE_PERSONA };
