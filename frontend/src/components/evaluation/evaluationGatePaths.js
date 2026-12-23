// eval-gate: the student pages that stay open before the onboarding evaluation is done.
// Everything else under the student layout is a learning page and sends the student to the
// evaluation intro. The server enforces the same rule (403 EVALUATION_REQUIRED).
export const EVALUATION_PATH = '/assessments/evaluation';
export const GATE_MESSAGE = 'Take a short check first so Steve can personalise your lessons';
/** Phase 1C: after the first evaluation that counts toward starting from the basics. */
export const ONCE_MORE = "You're still getting familiar with these topics. Try once more and use \"I don't know this yet\" wherever you need to.";
const OPEN_PATHS = [EVALUATION_PATH, '/profile', '/settings'];

export const isOpenBeforeEvaluation = (pathname) =>
  OPEN_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

/** Gated student pages (the public pages and admin area are not student pages). */
const STUDENT_PREFIXES = ['/dashboard', '/subjects', '/topics', '/resources', '/quizzes', '/assessments', '/progress', '/class-tests'];
export const isGatedStudentPath = (pathname) =>
  !isOpenBeforeEvaluation(pathname) && STUDENT_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
