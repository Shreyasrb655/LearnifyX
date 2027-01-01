// The rules of the new evaluation test (approved 1 January 2027). One test for a whole subject, up to 3 questions per topic.
// It only finds the level a topic is taught at. It never touches the learning score.
export const PER_TOPIC = 3;
export const LEVELS = ['dont_know', 'average', 'strong'];
export const LEVEL_NAME = { dont_know: "Doesn't know it yet", average: 'Average', strong: 'Strong' };
/** The knowledge band the lessons use for each level. */
export const BAND = { dont_know: 'weak', average: 'developing', strong: 'strong' };

/** marks: 'right' | 'wrong' | 'unsure', in order. A topic ends after 3 questions, after "I don't know this", or after 2 wrong answers. */
export const topicDone = (marks) => marks.length >= PER_TOPIC || marks.includes('unsure') || marks.filter((m) => m === 'wrong').length >= 2;
/** 3 right: Strong. 2 right: Average. Everything else, also nothing at all: doesn't know it yet. */
export const levelFor = (marks) => LEVELS[Math.max(0, marks.filter((m) => m === 'right').length - 1)];

const marksOf = (answers, topicId) => answers.filter((a) => a.topic === topicId).map((a) => a.mark);
/** The question that comes next: { topic, no }, or null when the test is over. */
export function nextQuestion(topicIds, answers) {
  for (const id of topicIds) { const m = marksOf(answers, id); if (!topicDone(m)) return { topic: id, no: m.length }; }
  return null;
}
export const levelsOf = (topicIds, answers) => Object.fromEntries(topicIds.map((id) => [id, levelFor(marksOf(answers, id))]));
export const doneTopics = (topicIds, answers) => topicIds.filter((id) => topicDone(marksOf(answers, id))).length;
