// Scene lesson progress per student and topic in localStorage (cosmetic only: mastery/XP move in the topic test).
// { chapter, maxChapter, mission, done: [missionIds], chapters: [ids of the chapters played to their end], concepts: [{ chapter, label }], xp }
// chapter: the student's own place. maxChapter: how far the chapter menu is open. Neither says that a chapter is done, and the topic is
// finished when every chapter of the plan is in "chapters": a link can open the last chapter first.
// Blocked storage just means progress isn't remembered.

// id: sceneId(user, topic). The student is part of it: two students on one computer each have their own place.
const keyFor = (id) => `learnifyx.scene.${id}`;
export const sceneId = (userId, topicId) => `u${userId ?? 'anon'}.${topicId}`;
export const EMPTY = { chapter: 0, mission: 0, done: [], chapters: [], concepts: [], xp: 0 };

/** The chapters of this plan that were not played to their end yet, in the order of the lesson. */
export const chaptersLeft = (progress, chapters) => chapters.filter((c) => !progress.chapters.includes(c.id));
export const isFinished = (progress, chapters) => chaptersLeft(progress, chapters).length === 0;
/** The progress after this chapter was played to its end, however it was opened. */
export const withChapter = (progress, id) => (progress.chapters.includes(id) ? progress : { ...progress, chapters: [...progress.chapters, id] });
/** Which chapter comes after chapter i: the first one that is missing, also an earlier one; in a replay simply the next. -1: the end of the topic. */
export function chapterAfter(progress, chapters, i, { replay = false } = {}) {
  if (replay) return i + 1 < chapters.length ? i + 1 : -1;
  const [next] = chaptersLeft(progress, chapters);
  return next ? chapters.indexOf(next) : -1;
}
/** Where the lesson opens: at the student's place, or at the first missing chapter when that one is done. */
export const placeOf = (progress, chapters) => (progress.chapters.includes(chapters[progress.chapter]?.id) ? Math.max(0, chapterAfter(progress, chapters)) : progress.chapter);

/** A record from before "chapters": a chapter is done when all its missions are. Theory that a problem-first student may skip is not needed. */
const proven = (chapters, done) => chapters.filter((c) => c.missions.every((m) => m.gate === 'theory' || done.includes(m.id))).map((c) => c.id);

export function loadSceneProgress(id, chapters) {
  try {
    const raw = JSON.parse(localStorage.getItem(keyFor(id)) ?? 'null');
    if (!raw || typeof raw !== 'object') return { ...EMPTY };
    const chapter = Math.min(Math.max(0, raw.chapter | 0), chapters.length - 1);
    const { finished: _old, ...kept } = raw; // from before "chapters": it was also set by the last chapter alone
    const done = Array.isArray(raw.done) ? raw.done : [];
    const mission = Math.min(Math.max(0, raw.mission | 0), chapters[chapter].missions.length - 1);
    return {
      ...EMPTY,
      ...kept,
      chapter,
      mission,
      done,
      chapters: Array.isArray(raw.chapters) ? raw.chapters : proven(chapters, done),
      concepts: Array.isArray(raw.concepts) ? raw.concepts : [],
    };
  } catch {
    return { ...EMPTY };
  }
}

export function saveSceneProgress(id, progress) {
  try {
    localStorage.setItem(keyFor(id), JSON.stringify(progress));
  } catch {
    /* not remembered */
  }
}
