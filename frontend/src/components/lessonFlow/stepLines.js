// The one short line Steve says when a lesson step loads: what to do on THIS step, or what to watch
// for. Canned and built from the step's own content (no AI call). A step may carry an authored
// `steve_line` in the content JSON, which always wins.

// What to watch for in each lesson widget (ids from lessonWidgets/widgetRegistry.js).
const WIDGET_LINES = {
  FlatFilesVsDbms: 'Count the copies of the phone number before and after you switch the DBMS on.',
  KeysIntegrity: 'Follow a foreign key to its primary key, then see what a delete does to the rows pointing at it.',
  SqlExplorer: 'Change one clause at a time and watch which rows survive each step.',
  NormalizationLab: 'Edit the same fact twice: once in the wide table, once after you normalize it.',
  AtomicitySim: 'Watch the total of A and B. Atomicity is about whether that total can ever go wrong.',
  AgentsVisual: 'Trace the loop: percepts come in, actions go out. Then build the taxi one part at a time.',
  SearchExplorer: 'Watch which node leaves the frontier on each step. That order is the whole difference between BFS and DFS.',
  HeuristicVisual: 'Watch the two pieces of f(n) separately: the cost so far and the guess to the goal.',
  LogicVisual: 'Keep an eye on which fact and which rule combine to give the new conclusion.',
  BayesVisual: 'Watch how far the belief moves when the result comes in, and why it moves less than you expect.',
  MlVisual: 'Read the four counts first. Every score on the next panes is built from them.',
};

const QTYPE_DO = {
  mcq: 'pick one option',
  multi: 'tick every option that fits',
  numeric: 'work out the number',
  fill_blank: 'fill in the blank',
  ordering: 'put the items in order',
  true_false: 'decide true or false',
};

// The first **bold** term in some markdown, if any.
const boldTerm = (md) => (typeof md === 'string' ? md.match(/\*\*([^*]+)\*\*/)?.[1]?.trim() : null) || null;
const strip = (s) => s.replace(/[`*_]/g, '').trim();

// A bold term is only worth naming when it reads as a word or short phrase (not a formula or a label
// like "Problem:") and doesn't just repeat the title.
function usableTerm(term, title) {
  if (!term) return null;
  const t = strip(term);
  if (t.length > 32 || /[:=→\\|]$|[=→\\]/.test(t)) return null;
  if (title.toLowerCase().includes(t.toLowerCase()) || t.toLowerCase().includes(title.toLowerCase())) return null;
  return t;
}

function conceptLine(step) {
  const title = strip(step.title ?? '');
  const term = usableTerm(boldTerm(step.body_md), title);
  let line = term ? `${title}. The idea to hold onto here is ${term}.` : `${title}. Read it once, then say it back in your own words.`;
  if (step.reveal_md) line += ' Try it in your head before you press Show me.';
  return line;
}

function predictLine(step, index) {
  const lead = index === 0 ? "Let's start with a guess." : 'Guess first, then reveal.';
  if (step.question?.qtype === 'numeric') return `${lead} Commit to a number before you look. There's no score here.`;
  if (/"[^"]+"/.test(step.prompt ?? '')) return `${lead} Read the example in the question closely; no score here, so trust your gut.`;
  return `${lead} A wrong guess is fine: it makes the real answer stick.`;
}

function checkpointLine(step) {
  const verb = QTYPE_DO[step.question?.qtype] ?? 'answer it';
  if (step.widget) return `Your turn: use the explorer above to test your idea, then ${verb}.`;
  return `Your turn: ${verb}. If you miss, the card gives a hint, not the answer.`;
}

function assemblyLine(step) {
  const n = Array.isArray(step.solution) ? step.solution.length : 0;
  const blanks = n ? `${n} blank${n === 1 ? '' : 's'}` : 'the blanks';
  return `Build it piece by piece: fill the ${blanks} in order, then Check. Read the finished line out loud.`;
}

/** Steve's line for this step, or null when there is nothing worth saying. */
export function stepLine(step, { index = 0 } = {}) {
  if (!step) return null;
  if (typeof step.steve_line === 'string' && step.steve_line.trim()) return step.steve_line.trim();
  switch (step.type) {
    case 'concept': return conceptLine(step);
    case 'predict': return predictLine(step, index);
    case 'widget': return WIDGET_LINES[step.widget] ?? 'Play with this one. Change one thing at a time and watch what moves.';
    case 'checkpoint': return checkpointLine(step);
    case 'token_assembly': return assemblyLine(step);
    default: return null;
  }
}

/** True when Steve should lean toward the step's interactive part as it appears. */
export const pointsAtStep = (step) => Boolean(step && (step.type === 'widget' || step.type === 'token_assembly' || (step.type === 'checkpoint' && step.widget)));
