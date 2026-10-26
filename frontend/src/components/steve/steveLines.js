// Steve's canned reaction lines, by event. Warm, upbeat, a little cheeky, never mocking. Keep them short.
export const STEVE_LINES = {
  greeting: ['Hey, ready to learn something?', "Hi! I'm Steve. Let's make today count.", 'Oh hey, you made it! Ready when you are.'],
  poke: ["That tickles! Need a hand? Hit the chat button.", "Hi again! I'm here if you get stuck.", 'Drag me anywhere. I go where the learning goes.'],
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

// A short line for arriving on a page, by path prefix (first match wins).
export const ROUTE_LINES = [
  ['/dashboard', ['Welcome home! What are we learning today?', 'Hey! Pick up where you left off?']],
  ['/subjects', ['So many subjects, so little time. Pick one!', "Let's find something fun to learn."]],
  ['/topics/', ['New lesson! Ask me anything about it.', "Read along, and I'll answer questions from this lesson."]],
  ['/assessments/evaluation', ["No pressure, this just shows me where to start.", "Do your best. It's a map, not a grade."]],
  ['/assessments/topic/', ["You've got this! Hints are on me if you get stuck.", 'Deep breath. You know more than you think.']],
  ['/progress', ['Look how far you have come!', "Let's see that progress."]],
  ['/profile', ['Looking good! Check out your badges.', 'Ooh, the trophy room.']],
  ['/settings', ['Tweaking things? I like it.']],
];

export function routeLines(pathname) {
  return ROUTE_LINES.find(([prefix]) => pathname.startsWith(prefix))?.[1] ?? STEVE_LINES.greeting;
}

let last = '';
/** Random line from a list, avoiding an immediate repeat. */
export function pickLine(lines) {
  if (!lines?.length) return '';
  const options = lines.length > 1 ? lines.filter((l) => l !== last) : lines;
  last = options[Math.floor(Math.random() * options.length)];
  return last;
}
