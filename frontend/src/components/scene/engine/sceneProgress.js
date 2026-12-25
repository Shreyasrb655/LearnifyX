// Scene lesson progress per student and topic in localStorage (cosmetic only: mastery/XP move in the topic test).
// { chapter, mission, done: [missionIds], concepts: [{ chapter, label }], xp, finished }
// Blocked storage just means progress isn't remembered.

// id: sceneId(user, topic). The student is part of it: two students on one computer each have their own place.
const keyFor = (id) => `learnifyx.scene.${id}`;
export const sceneId = (userId, topicId) => `u${userId ?? 'anon'}.${topicId}`;
export const EMPTY = { chapter: 0, mission: 0, done: [], concepts: [], xp: 0, finished: false };

export function loadSceneProgress(id, chapters) {
  try {
    const raw = JSON.parse(localStorage.getItem(keyFor(id)) ?? 'null');
    if (!raw || typeof raw !== 'object') return { ...EMPTY };
    const chapter = Math.min(Math.max(0, raw.chapter | 0), chapters.length - 1);
    const mission = Math.min(Math.max(0, raw.mission | 0), chapters[chapter].missions.length - 1);
    return {
      ...EMPTY,
      ...raw,
      chapter,
      mission,
      done: Array.isArray(raw.done) ? raw.done : [],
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
