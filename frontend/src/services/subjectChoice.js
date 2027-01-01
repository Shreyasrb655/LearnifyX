// The subject that a visitor chose on the home page. It travels in the address (?subject=ai) through sign-up or sign-in, so it
// survives a reload and Back, belongs to this one visit and is never stored. By the subject's real name, not by a database id.
const NAMES = { dbms: 'Database Management Systems', ai: 'Introduction to Artificial Intelligence' };
/** The chosen subject's short name, or null for none and for anything unknown. */
export const chosenSubject = (search) => { const s = new URLSearchParams(search).get('subject'); return Object.hasOwn(NAMES, s ?? '') ? s : null; };
export const chosenSubjectName = (search) => NAMES[chosenSubject(search)] ?? null;
/** The same address with the choice on it, if there is one. */
export const withSubject = (path, subject) => (Object.hasOwn(NAMES, subject ?? '') ? `${path}?subject=${subject}` : path);
