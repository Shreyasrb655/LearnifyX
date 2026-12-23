// How large one answer may be, and what cannot be an answer at all. Pure, shared (see agentRun.js).
// The server refuses anything else before it is stored or graded, so one request cannot hold up everybody.

/**
 * One answer as JSON text. The largest honest one (40 robot steps, a 1,000-character query) is far below it. Every grader
 * takes a few milliseconds at this size, and an answer with 20,000 made-up steps is still marked, near 0, as before.
 */
export const MAX_RESPONSE_CHARS = 100000;
/** What a text box of a question takes (page only). */
export const MAX_TEXT_CHARS = 2000;

const TOO_LONG = `One of your answers is too long (more than ${MAX_RESPONSE_CHARS} characters). Please shorten it and try again.`;
const NOT_READABLE = 'One of your answers could not be read. Please clear that question and answer it again.';

/** Lists in lists only this deep: { tables: [[column]] } is 3. */
const MAX_DEPTH = 6;
// Graders and pages ask for the text of a value with String(). A value that brings its own toString throws there,
// and one nested thousands of levels deep uses up the stack: such an answer could never be graded.
const readable = (v, depth = 0) => v === null || typeof v !== 'object'
  || (depth < MAX_DEPTH && !Object.hasOwn(v, 'toString') && !Object.hasOwn(v, 'valueOf') && Object.values(v).every((x) => readable(x, depth + 1)));

/** Null for an answer that can be graded, else the message for the student. A wrong shape is not refused: it is wrong. */
export function responseProblem(response) {
  if (response === undefined) return null;
  if (!readable(response)) return NOT_READABLE;
  return JSON.stringify(response).length > MAX_RESPONSE_CHARS ? TOO_LONG : null;
}
