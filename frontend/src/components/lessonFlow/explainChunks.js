// Steve's "Why?" walkthrough, built only from a step's own authored text (explanation_md or
// reveal_md), so it works with no AI call. The text is cut into 1-2 sentence chunks; a "No" on a
// chunk gets a simpler take on that same chunk: a choice between its two parts, or a plain restatement.

const MAX_CHUNK = 240; // two sentences join only while they stay under this many characters
const SHORT_TAIL = 80; // a short closing sentence joins the chunk before it...
const MAX_WITH_TAIL = 330; // ...while the result stays under this
const MIN_PART = 25; // a clause split is only offered when both halves are this long

// Code spans and a few abbreviations must not be cut at their dots, so they're masked while splitting.
const ABBREVIATIONS = ['e.g.', 'i.e.', 'etc.', 'vs.', 'approx.', 'Fig.', 'No.'];
const MARK = ''; // a private-use character: never in authored text

function mask(text) {
  const saved = [];
  const keep = (s) => `${MARK}${saved.push(s) - 1}${MARK}`;
  let out = text.replace(/`[^`]*`/g, keep);
  for (const a of ABBREVIATIONS) out = out.split(a).join(keep(a));
  out = out.replace(/(\d)\.(\d)/g, (m) => keep(m));
  return { out, unmask: (s) => s.replace(new RegExp(`${MARK}(\\d+)${MARK}`, 'g'), (_, i) => saved[Number(i)]) };
}

/** A paragraph's sentences, never cut inside a code span, a decimal or an abbreviation. */
export function splitSentences(paragraph) {
  const { out, unmask } = mask(paragraph.trim());
  if (!out) return [];
  return out.split(/(?<=[.!?])\s+(?=[A-Z0-9`*_("'“])/).map((s) => unmask(s).trim()).filter(Boolean);
}

// A paragraph that is nothing but a code span (e.g. the finished query) leads into the next chunk.
const isCodeOnly = (p) => /^`[^`]+`[.;:]?$/.test(p.trim());

/** Chunks for one paragraph: up to two sentences each, and a short closing line kept with its chunk. */
function paragraphChunks(p) {
  const out = [];
  let cur = [];
  for (const s of splitSentences(p)) {
    const joined = [...cur, s].join(' ');
    if (cur.length && (cur.length >= 2 || joined.length > MAX_CHUNK)) {
      out.push(cur);
      cur = [s];
    } else cur.push(s);
  }
  if (cur.length) {
    const prev = out[out.length - 1];
    const text = cur.join(' ');
    if (prev && cur.length === 1 && text.length <= SHORT_TAIL && prev.join(' ').length + text.length < MAX_WITH_TAIL) prev.push(text);
    else out.push(cur);
  }
  return out.map((c) => c.join(' '));
}

/** The walkthrough's chunks: markdown strings of one or two sentences each. */
export function chunkExplanation(md) {
  if (typeof md !== 'string' || !md.trim()) return [];
  const paragraphs = md.split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
  const chunks = [];
  let lead = '';
  for (const p of paragraphs) {
    if (isCodeOnly(p)) {
      lead = lead ? `${lead}\n\n${p}` : p;
      continue;
    }
    const parts = paragraphChunks(p);
    if (lead && parts.length) {
      parts[0] = `${lead}\n\n${parts[0]}`;
      lead = '';
    }
    chunks.push(...parts);
  }
  if (lead) chunks.push(lead);
  return chunks;
}

/** Markdown stripped, cut to a few words: a button label for one part of a chunk. */
export function preview(md, words = 6) {
  const plain = md.replace(/[`*_]/g, '').replace(/\s+/g, ' ').trim().replace(/[.,;:]$/, '');
  const list = plain.split(' ');
  return list.length <= words ? plain : `${list.slice(0, words).join(' ').replace(/[.,;:]$/, '')}…`;
}

const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const endWithStop = (s) => (/[.!?]$/.test(s) ? s : `${s}.`);
// The first **bold** term: the word to hold onto.
const keyTerm = (md) => md.match(/\*\*([^*]+)\*\*/)?.[1]?.trim() ?? null;
// The text without its leading code paragraph (the student can still see the code on the card).
const proseOf = (chunk) => chunk.split(/\n\s*\n/).filter((p) => !isCodeOnly(p)).join(' ').trim() || chunk.trim();

// Places a sentence splits into two ideas that each stand on their own, tried in order.
const CLAUSE_SEPARATORS = ['; ', ': ', ', so ', ', but ', ' — ', ' - ', ', and then '];

function clauseSplit(sentence) {
  const { out, unmask } = mask(sentence);
  for (const sep of CLAUSE_SEPARATORS) {
    const at = out.indexOf(sep);
    if (at < 0) continue;
    const left = unmask(out.slice(0, at)).trim();
    let right = unmask(out.slice(at + sep.length)).trim();
    if (left.length < MIN_PART || right.length < MIN_PART) continue;
    const joiner = sep.trim().replace(/^,\s*/, '');
    if (joiner === 'so' || joiner === 'but') right = `${joiner} ${right}`; // keep the link on the second half
    return [endWithStop(left), endWithStop(capitalize(right))];
  }
  return null;
}

/**
 * The simpler take on a chunk the student said "No" to:
 *   { kind: 'choose', parts: [a, b] }  ask which part is the sticking point,
 *   { kind: 'plain', text }            the chunk restated more plainly, or
 *   { kind: 'stuck' }                  nothing simpler can be made from the card's text.
 */
export function simplerTake(chunk) {
  const body = proseOf(chunk);
  const sentences = splitSentences(body);
  if (sentences.length >= 2) return { kind: 'choose', parts: [sentences[0], sentences.slice(1).join(' ')] };
  const parts = clauseSplit(body);
  if (parts) return { kind: 'choose', parts };
  const text = plainly(body);
  return text ? { kind: 'plain', text } : { kind: 'stuck' };
}

/**
 * One part said more plainly: asides in brackets dropped (unless they carry a list) and the key
 * term named. Null when that changes nothing, so Steve doesn't just repeat the same words.
 */
export function plainly(part) {
  const core = endWithStop(part.replace(/\s*\((?:[^(),]*)\)/g, '').replace(/\s+/g, ' ').trim());
  const term = keyTerm(part);
  const changed = core !== endWithStop(part.trim());
  if (!changed && !term) return null;
  const termLine = term ? ` The idea to hold onto is **${term}**.` : '';
  return `${changed ? `Put simply: ${core}` : core}${termLine}`;
}
