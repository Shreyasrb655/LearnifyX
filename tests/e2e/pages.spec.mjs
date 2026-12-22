// Every page for students, teachers and visitors at 360, 390, 768 and 1366 px: loads, no console errors,
// no failed requests, nothing undefined on screen, no sideways scroll, nothing cut off, big enough tap targets on phones.
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { pages } from '../inventory.mjs';
import { admin, answersFor, closeDb, student } from '../lib/users.mjs';
import { ok } from '../lib/client.mjs';
import { classTest } from '../lib/live.mjs';
import { WIDTHS, cutOff, looksRight, signInAs, visited, watch } from './lib.mjs';

test.describe.configure({ mode: 'parallel' });
let ids; let s; let a; let empty;
test.beforeAll(async () => {
  s = await student(); a = await admin(); empty = await student({ cleared: false });
  const q = await ok('POST', '/quizzes/1/start', { token: s.token });
  const attempt = await ok('POST', '/quizzes/1/submit', { token: s.token, body: { attemptId: q.id, answers: [1, 2, 3].map((id) => ({ question_id: id, selected_option: 'A' })) } });
  const t = await ok('POST', '/assessments/topic/42/start', { token: s.token, body: { pool: 'visual' } });
  await ok('POST', `/assessments/${t.attempt_id}/submit`, { token: s.token, body: { answers: await answersFor(t.questions, (i) => i % 2 === 0) } });
  const ct = await classTest(a, { starts_at: new Date(Date.now() + 3600e3).toISOString() });
  ids = { subjectId: 410, topicId: 42, resourceId: 1, id: 1, attempt: attempt.attempt_id ?? attempt.id ?? q.id, classTest: ct.id, studentId: s.id };
});
test.afterAll(closeDb);

const fill = (p) => p.replace(':subjectId', ids.subjectId).replace(':topicId', ids.topicId).replace(':resourceId', ids.resourceId).replace('/quizzes/attempts/:id', `/quizzes/attempts/${ids.attempt}`)
  .replace('/class-tests/:id', `/class-tests/${ids.classTest}`).replace(':studentId', ids.studentId).replace(':id', ids.id);
const P = pages();
const cases = [...P.public.map((p) => ['public', p]), ...P.student.map((p) => ['student', p]), ...P.admin.map((p) => ['admin', p]), ['public', '/no-such-page']];

for (const [role, pattern] of cases) {
  test(`${role} ${pattern}`, async ({ browser }) => {
    const small = [];
    for (const width of WIDTHS) {
      const touch = width < 768;
      const ctx = await browser.newContext({ viewport: { width, height: touch ? 800 : 900 }, hasTouch: touch, isMobile: touch });
      const page = await ctx.newPage();
      const user = role === 'student' ? (pattern === '/assessments/evaluation' ? empty : s) : role === 'admin' ? a : null;
      if (user) await signInAs(page, user);
      const w = watch(page);
      const url = fill(pattern);
      await page.goto(url);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(400);
      expect(new URL(page.url()).pathname, 'sent somewhere else').toBe(pattern === '/no-such-page' ? '/' : url); // an unknown address shows the landing page
      small.push(...(await looksRight(page, { touch })).map((x) => `${width}px ${x}`));
      expect(await cutOff(page), `cut off on the right at ${width}px`).toEqual([]);
      w.check();
      visited(pattern, role, width);
      await ctx.close();
    }
    if (process.env.E2E_TAP_REPORT) fs.appendFileSync(process.env.E2E_TAP_REPORT, `${JSON.stringify({ role, pattern, small: [...new Set(small.map((x) => x.replace(/^\d+px /, '')))] })}\n`);
    else expect(small, 'tap targets under 44 px').toEqual([]);
  });
}
