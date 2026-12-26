// Scene lesson progress per student and topic in localStorage (cosmetic only: mastery/XP move in the topic test).
// { chapter, maxChapter, mission, done: [missionIds], chapters: [ids of the chapters played to their end], concepts: [{ chapter, label }], xp,
//   stamp: 1, later: [ids of chapters added to the topic after this student had finished it] }
// chapter: the student's own place. maxChapter: how far the chapter menu is open. Neither says that a chapter is done, and the topic is
// finished when every chapter of the plan is in "chapters" or in "later": a link can open the last chapter first.
// Blocked storage just means progress isn't remembered.
//
// Phase 4, a chapter added to a topic later (BCNF in Normalization, `added_later: true` on the chapter): decided once, when a record
// without the stamp is first loaded. All its old chapters done: the new ones are "later" for it, and the topic stays finished. Not all
// done, no record, or a stamped record: every chapter is needed. A plan without such a chapter decides nothing and gives no stamp: after a
// deploy the page can be new while the lesson in the database is still the old one, and then nobody can know yet. The decision is kept under a second key too (key#later), which the
// code from before never writes: a tab still running it can save the record without the stamp, but cannot take the decision away.

// id: sceneId(user, topic). The student is part of it: two students on one computer each have their own place.
const keyFor = (id) => `learnifyx.scene.${id}`;
export const sceneId = (userId, topicId) => `u${userId ?? 'anon'}.${topicId}`;
export const XP_PER_MISSION = 10;
export const STAMP = 1;
export const EMPTY = { chapter: 0, mission: 0, done: [], chapters: [], concepts: [], xp: 0, stamp: STAMP, later: [] };
const laterKey = (id) => `${keyFor(id)}#later`;

/** Does this chapter count for the topic: played to its end, or added after this student had finished the topic. The one rule. */
const counts = (progress, id) => progress.chapters.includes(id) || (progress.later ?? []).includes(id);
/** The chapters of this plan still to do, in the order of the lesson. isFinished, chapterAfter, placeOf and "Still to do" all use it. */
export const chaptersLeft = (progress, chapters) => chapters.filter((c) => !counts(progress, c.id));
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
export const placeOf = (progress, chapters) => (counts(progress, chapters[progress.chapter]?.id) ? Math.max(0, chapterAfter(progress, chapters)) : progress.chapter);

/**
 * A record from before "chapters": a chapter is done when all its missions are. Theory that a problem-first student may skip is not needed,
 * nor a step added to the chapter later (Phase 4, `added_later`): such a record was saved before that step existed.
 */
const proven = (chapters, done) => chapters.filter((c) => c.missions.every((m) => m.gate === 'theory' || m.added_later || done.includes(m.id))).map((c) => c.id);

const idList = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
/** The decision kept under the second key: { later } or null. */
function keptLater(id) {
  try {
    const d = JSON.parse(localStorage.getItem(laterKey(id)) ?? 'null');
    return d && typeof d === 'object' && Array.isArray(d.later) ? { later: idList(d.later) } : null;
  } catch {
    return null;
  }
}
/** The chapters added later for this record: decided once (see the top of this file), then kept. */
function laterOf(id, raw, done, chapters) {
  const kept = keptLater(id) ?? (raw?.stamp ? { later: idList(raw.later) } : null);
  if (kept) return kept.later;
  const added = chapters.filter((c) => c.added_later);
  if (!added.length) return []; // not decided, not saved
  const old = chapters.filter((c) => !c.added_later);
  const later = raw && old.every((c) => done.includes(c.id)) ? added.map((c) => c.id) : [];
  try { localStorage.setItem(laterKey(id), JSON.stringify({ later })); } catch { /* not remembered */ }
  return later;
}

/**
 * What the XP of a record says about steps this page does not know. A page opened before a content load still has the old lesson, while the
 * other tab already plays the new one. known: XP of the steps this lesson has (a story panel or a recap slide gives none). unknown: the steps
 * it does not have; other: the XP the record holds for them, at most one mission's XP each.
 */
function xpParts(progress, chapters) {
  const steps = new Map(chapters.flatMap((c) => c.missions).map((m) => [m.id, m.kind === 'panels' || m.kind === 'summary' ? 0 : XP_PER_MISSION]));
  const done = [...new Set(progress.done)]; const known = done.reduce((n, id) => n + (steps.get(id) ?? 0), 0);
  const unknown = done.filter((id) => !steps.has(id)); const most = known + XP_PER_MISSION * unknown.length;
  return { steps, unknown, most, other: Math.min(XP_PER_MISSION * unknown.length, Math.max(0, (Number(progress.xp) || 0) - known)) };
}

export function loadSceneProgress(id, chapters) {
  try {
    const raw = JSON.parse(localStorage.getItem(keyFor(id)) ?? 'null');
    const stamp = chapters.some((c) => c.added_later) ? STAMP : undefined;
    if (!raw || typeof raw !== 'object') return { ...EMPTY, stamp, later: laterOf(id, null, [], chapters) };
    const chapter = Math.min(Math.max(0, raw.chapter | 0), chapters.length - 1);
    const { finished: _old, ...kept } = raw; // from before "chapters": it was also set by the last chapter alone
    const done = Array.isArray(raw.done) ? raw.done : [];
    const mission = Math.min(Math.max(0, raw.mission | 0), chapters[chapter].missions.length - 1);
    const ended = Array.isArray(raw.chapters) ? raw.chapters : proven(chapters, done);
    return {
      ...EMPTY,
      ...kept,
      chapter,
      mission,
      done,
      xp: Math.min(Number(raw.xp) || 0, xpParts({ ...raw, done }, chapters).most), // never more than its steps are worth, whatever an older tab added
      chapters: ended,
      concepts: Array.isArray(raw.concepts) ? raw.concepts : [],
      stamp: raw.stamp ? STAMP : stamp,
      later: laterOf(id, raw, ended, chapters),
    };
  } catch {
    return { ...EMPTY };
  }
}

/**
 * mine, with everything that kept (the stored record, or another tab's) has finished as well: each mission's XP once, story panels
 * and recap slides none, a step this lesson does not have what the other record holds for it. The student's place stays the one of mine. Nothing new in kept: mine itself, so nobody has to do anything.
 */
export function mergeProgress(mine, kept, chapters = []) {
  if (!kept || typeof kept !== 'object') return mine;
  const more = (key) => [...new Set(Array.isArray(kept[key]) ? kept[key] : [])].filter((x) => !mine[key].includes(x));
  const done = more('done'); const ended = more('chapters'); const maxChapter = Math.max(mine.maxChapter ?? 0, kept.maxChapter | 0);
  const concepts = (Array.isArray(kept.concepts) ? kept.concepts : []).filter((c) => c && !mine.concepts.some((x) => x.chapter === c.chapter && x.label === c.label));
  // The stamp and the note are kept from either side. A record without the stamp (a tab with the code from before) brings no note.
  const mineLater = idList(mine.later); const later = kept.stamp ? idList(kept.later).filter((x) => !mineLater.includes(x)) : [];
  const stamp = mine.stamp || kept.stamp ? STAMP : undefined;
  if (!done.length && !ended.length && !concepts.length && !later.length && maxChapter === (mine.maxChapter ?? 0) && stamp === mine.stamp) return mine;
  const own = xpParts(mine, chapters); const other = xpParts({ ...kept, done: Array.isArray(kept.done) ? kept.done : [] }, chapters);
  const shared = other.unknown.some((x) => own.unknown.includes(x)); const strange = done.some((x) => !own.steps.has(x));
  const extra = !strange ? 0 : shared ? Math.max(0, other.other - own.other) : other.other;
  return {
    ...mine, maxChapter, done: [...mine.done, ...done], chapters: [...mine.chapters, ...ended], concepts: [...mine.concepts, ...concepts],
    xp: mine.xp + done.reduce((n, x) => n + (own.steps.get(x) ?? 0), 0) + extra, ...(stamp ? { stamp, later: [...mineLater, ...later] } : {}),
  };
}

/** What is stored now, as it is; null when there is nothing, it is broken, or storage is blocked. */
export function keptProgress(id) {
  try {
    const raw = JSON.parse(localStorage.getItem(keyFor(id)) ?? 'null');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  } catch {
    return null;
  }
}
const store = (id, progress) => {
  try {
    const text = JSON.stringify(progress);
    if (localStorage.getItem(keyFor(id)) !== text) localStorage.setItem(keyFor(id), text); // the same again would wake the other tabs
  } catch {
    /* not remembered */
  }
};
export function saveSceneProgress(id, progress, chapters) {
  store(id, mergeProgress(progress, keptProgress(id), chapters));
}
/** Two tabs that save at the same moment: the later one may not have seen the earlier one. What is missing of mine is added; the place stays. */
export function addMissing(id, mine, chapters) {
  const raw = keptProgress(id);
  if (!raw) return;
  const list = (key) => (Array.isArray(raw[key]) ? raw[key] : []);
  const kept = { ...EMPTY, stamp: undefined, ...raw, done: list('done'), chapters: list('chapters'), concepts: list('concepts') }; // no stamp: written by the code from before
  const all = mergeProgress(kept, mine, chapters);
  if (all !== kept) store(id, all);
}
/** Calls back when another tab saved this student's progress in this lesson, or when this page comes back from the browser's cache. */
export function watchSceneProgress(id, onChange) {
  const heard = (e) => { if (e.type === 'pageshow' || e.key === keyFor(id)) onChange(); };
  window.addEventListener('storage', heard); window.addEventListener('pageshow', heard);
  return () => { window.removeEventListener('storage', heard); window.removeEventListener('pageshow', heard); };
}
