// Phase 13 B2: what Steve says and does during the evaluation test.
//
// The evaluation is a diagnostic, so Steve only encourages, and only from progress, time and effort.
// coachLine(event, ctx) is a pure function of the fields listed in CTX_FIELDS: where the learner is,
// how many questions are answered, how long they have spent. It never receives the learner's response
// or whether it is right (the browser does not know: the served questions carry no answer key), and
// any extra field passed in is ignored. Same inputs, same line, pose and mood, so a right answer and a
// wrong answer given at the same point in the test get exactly the same Steve.
//
// Poses and moods are limited to calm ones: no celebrate, oops, encourage or lean (Phase 9's result
// reactions), no pointing (it could read as a hint).

export const CALM_POSES = ['idle', 'talk', 'think', 'happy'];
export const CALM_MOODS = ['idle', 'wave', 'think', 'happy'];

/** The only context fields coachLine reads. */
export const CTX_FIELDS = ['index', 'total', 'answered', 'secondsOnQuestion', 'elapsedSeconds', 'subject', 'newSubject', 'idleLevel'];

/** Steve's voice in the evaluation: a little slower and lower than in lessons. */
export const CALM_VOICE = { rate: 0.94, pitch: 1.0 };

/** Idle thresholds (seconds on one question with no input). */
export const IDLE_STEPS = [45, 120];

// Rotating lines are chosen by position, not at random, so the same moment always gets the same line.
const pick = (list, n) => list[((n % list.length) + list.length) % list.length];

const STEADY = [
  "You're moving along nicely.",
  'Nice and steady.',
  'Good pace. Keep going.',
  "You're doing fine. One at a time.",
];

const line = (id, text, pose = 'talk', mood = 'idle') => ({ id, text, pose, mood });

/**
 * events:
 *   start    the test opens (fresh)            resume   an unfinished test reopens
 *   question the learner moved to a question    answered a question went from blank to answered
 *   idle     no input on this question for a while (ctx.idleLevel 1 or 2)
 * Returns { id, text, pose, mood } or null (Steve stays quiet and idle).
 */
export function coachLine(event, rawCtx = {}) {
  const ctx = {};
  for (const k of CTX_FIELDS) ctx[k] = rawCtx[k];
  const total = Math.max(1, Number(ctx.total) || 1);
  const answered = Math.max(0, Number(ctx.answered) || 0);
  const index = Math.max(0, Number(ctx.index) || 0);
  const half = Math.ceil(total / 2);
  const left = total - answered;

  switch (event) {
    case 'start':
      return line('start', "Let's map what you already know. Answer what you can, there's no rush.", 'talk', 'wave');
    case 'resume':
      return line('resume', `Welcome back. You've answered ${answered} of ${total}. Carry on whenever you're ready.`, 'talk', 'wave');
    case 'question':
      if (index === total - 1) return line('last', 'Last one. Take it calmly.', 'talk', 'idle');
      if (ctx.newSubject && ctx.subject) return line(`subject:${ctx.subject}`, `On to ${ctx.subject} now.`, 'talk', 'idle');
      return null;
    case 'answered':
      if (answered >= total) return line('all', "That's every question. Submit whenever you're ready.", 'happy', 'happy');
      if (answered === half) return line('half', 'Halfway there!', 'happy', 'happy');
      if (answered === 1) return line('first', 'Nice start.', 'talk', 'idle');
      if (left === 3) return line('three', 'Just three to go.', 'talk', 'idle');
      if ((Number(ctx.secondsOnQuestion) || 0) >= 25) return line(`focus:${answered}`, 'Nice focus. You really thought that one through.', 'talk', 'think');
      if (answered % 4 === 0) return line(`steady:${answered}`, pick(STEADY, answered / 4), 'talk', 'idle');
      return null;
    case 'idle':
      if (ctx.idleLevel === 2) return line(`idle2:${index}`, "No rush. Come back to it later, or say you don't know this yet. Both are fine.", 'think', 'think');
      return line(`idle1:${index}`, 'Take your time. Read it once more if you like.', 'think', 'think');
    default:
      return null;
  }
}
