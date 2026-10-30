// Steve's canned reaction lines, by event. Warm, upbeat, a little cheeky, never mocking. Keep them short.
export const STEVE_LINES = {
  greeting: ['Hey, ready to learn something?', "Hi! I'm Steve. Let's make today count.", 'Oh hey, you made it! Ready when you are.'],
  greetingNew: ["Hi, I'm Steve! Welcome to LearnifyX.", "Welcome! I'm Steve, your learning buddy. Click me any time to chat."],
  correct: ['Boom - nailed it!', 'Yes! You got it.', 'Look at you go!', "That's the one. Nice!"],
  wrong: ['Close! Want me to walk you through it?', "Not quite, but you're nearly there. Shall we look at it together?", "Tricky one! Let's break it down."],
  testPassed: ['Test done! Nice work.', 'Passed! Your brain deserves a snack.', "That's a pass. Proud of you!"],
  testStrong: ['Wow, top marks! Brilliant work.', "Perfect form! You're on fire."],
  testLow: ['Every expert started right here. Want to go over it?', "Good effort! Let's review the lesson and try again.", "Not this time, but now we know what to practise. You've got this."],
  badge: (name) => [`New badge: ${name}! Shiny.`, `You earned ${name}. Look at that!`],
  levelUp: (level) => [`Level ${level}! You're climbing fast.`, `Level up! Hello, level ${level}.`],
  aiDown: ["I'm taking a quick nap, the AI is resting. Try again in a moment!", 'Zzz... my brain is offline for a sec. Give it another try soon.'],
  wakeUp: ["Oh! You're back. Let's keep going.", 'Yawn... okay, I\'m up! Where were we?'],
  chatLocked: ["I'll be right here after you submit. Stuck? Use the hint button!"],
  chatLockedEvaluation: ["This one's all you, no hints. I'll be right here after you submit!"],
  replied: ['Here you go!', 'Hope that helps!'],
};

// One line on what makes each lesson click, by topic name. Used by the opener.
const TOPIC_HOOKS = {
  'SQL and Relational Algebra': 'SQL is just asking a table a precise question. WHERE, JOIN and GROUP BY are the moves.',
  'Transactions and Concurrency Control': 'Transactions are how a database keeps money from vanishing mid-transfer.',
  Normalization: 'Normalization is the cure for repeating the same fact in ten places.',
  'Introduction to DBMS and Data Models': 'Why not just use files? That question is this whole lesson.',
  'The Relational Model and ER Modelling': 'Keys are the threads that tie one table to another.',
  'Intelligent Agents': 'Every AI here is an agent: it senses, decides and acts.',
  'Problem Solving and Search': 'Search is how a machine tries paths without getting lost.',
  'Informed Search and Heuristics': 'A good heuristic is an educated guess that saves a lot of walking.',
  'Knowledge Representation and Logic': 'This is how a machine writes down facts and reasons with them.',
  'Reasoning under Uncertainty': 'Real life is rarely certain, so here we reason with probabilities.',
  'Introduction to Machine Learning': 'Instead of writing rules, we let the data teach the machine.',
};

const LEVEL_NOTES = {
  weak: 'This one needs some love, so we go step by step.',
  developing: "You're getting there on this one.",
  strong: "You're strong here, so let's sharpen it.",
};

/** The topic-specific line Steve opens a lesson with. brief is optional: without it he stays general. */
export function topicOpener(topicName, brief) {
  const hello = brief?.first_name ? `Hey ${brief.first_name}! ` : '';
  const hook = TOPIC_HOOKS[topicName] ?? `Let's get into ${topicName}.`;
  const note = LEVEL_NOTES[brief?.topic_level];
  return `${hello}${hook}${note ? ` ${note}` : ''}`;
}

// For a brand-new student (no evaluation, no tests yet), by path prefix; other pages use ROUTE_LINES.
const NEW_ROUTE_LINES = [
  ['/dashboard', ["Your first step: the evaluation card up top. It shows me where to start.", "Welcome in! Start with the evaluation and I'll build your roadmap."]],
];

const DASH_RETURNING = 'Hey! Pick up where you left off?';
const RETURNING_ONLY = new Set([DASH_RETURNING]);

// A short line for arriving on a page, by path prefix (first match wins).
export const ROUTE_LINES = [
  ['/dashboard', ['Welcome home! What are we learning today?', DASH_RETURNING]],
  ['/subjects', ['So many subjects, so little time. Pick one!', "Let's find something fun to learn."]],
  ['/topics/', ['New lesson! Ask me anything about it.', "Read along, and I'll answer questions from this lesson."]],
  ['/assessments/evaluation', ["No pressure, this just shows me where to start.", "Do your best. It's a map, not a grade."]],
  ['/assessments/topic/', ["You've got this! Hints are on me if you get stuck.", 'Deep breath. You know more than you think.']],
  ['/progress', ['Look how far you have come!', "Let's see that progress."]],
  ['/profile', ['Looking good! Check out your badges.', 'Ooh, the trophy room.']],
  ['/settings', ['Tweaking things? I like it.']],
];

/**
 * Lines for arriving on pathname. isNew: true for a brand-new student, false for a returning one,
 * null while unknown (then only lines that suit both, so nobody new hears "pick up where you left off").
 */
export function routeLines(pathname, isNew = null) {
  const match = (table) => table.find(([prefix]) => pathname.startsWith(prefix))?.[1];
  if (isNew) return match(NEW_ROUTE_LINES) ?? match(ROUTE_LINES) ?? STEVE_LINES.greeting;
  const lines = match(ROUTE_LINES) ?? STEVE_LINES.greeting;
  return isNew === false ? lines : lines.filter((l) => !RETURNING_ONLY.has(l));
}

/** Greeting for the first page of a visit. */
export const greetingLines = (isNew) => (isNew ? STEVE_LINES.greetingNew : STEVE_LINES.greeting);

let last = '';
/** Random line from a list, avoiding an immediate repeat. */
export function pickLine(lines) {
  if (!lines?.length) return '';
  const options = lines.length > 1 ? lines.filter((l) => l !== last) : lines;
  last = options[Math.floor(Math.random() * options.length)];
  return last;
}
