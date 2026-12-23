// Phase 1C A8: every teacher page in light and dark, at 390 and 1366 px: no text under 3:1 against what is behind it.
// Text between 3:1 and 4.5:1 is listed in test-results/admin-contrast.jsonl (to fix later, not a failure).
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { pages } from '../inventory.mjs';
import { admin, answersFor, closeDb, student } from '../lib/users.mjs';
import { ok } from '../lib/client.mjs';
import { classTest } from '../lib/live.mjs';
import { RUN_DIR } from '../lib/env.mjs';
import { contrasts } from '../../backend/scripts/page_contrast.mjs';
import { signInAs } from './lib.mjs';

test.describe.configure({ mode: 'parallel' });
const LIST = path.join(RUN_DIR, '..', 'admin-contrast.jsonl');
let a; let ids; let s;
test.beforeAll(async () => {
  a = await admin();
  s = await student({ branch: 'ISE', semester: 4 });
  // A class test with one handed-in attempt, so its results table has rows ("Answered", "Focus lost", "Submitted / ended").
  const ct = await classTest(a);
  const joined = await ok('POST', `/class-tests/${ct.id}/join`, { token: s.token });
  await ok('POST', `/assessments/${joined.attempt_id}/submit`, { token: s.token, body: { answers: (await answersFor(joined.questions)).slice(0, 2) } });
  ids = { subjectId: 410, topicId: 42, resourceId: 1, id: 1, classTest: ct.id, studentId: s.id };
});
test.afterAll(closeDb);

const fill = (p) => p.replace('/class-tests/:id', `/class-tests/${ids.classTest}`).replace(':studentId', ids.studentId)
  .replace(':subjectId', ids.subjectId).replace(':topicId', ids.topicId).replace(':resourceId', ids.resourceId).replace(':id', ids.id);

const P = pages();
for (const pattern of P.admin) {
  for (const scheme of ['light', 'dark']) {
    test(`contrast ${scheme} ${pattern}`, async ({ browser }) => {
      for (const width of [390, 1366]) {
        const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
        const page = await ctx.newPage();
        await signInAs(page, a);
        await page.goto(fill(pattern));
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(700); // colour transitions settle
        const all = await contrasts(page);
        const bad = all.filter((x) => x.ratio < 3);
        const low = all.filter((x) => x.ratio >= 3 && x.ratio < 4.5 && !x.big);
        if (low.length) fs.appendFileSync(LIST, `${JSON.stringify({ page: pattern, scheme, width, low: low.map((x) => `${x.ratio} "${x.text}"`).slice(0, 30) })}\n`);
        const kinds = new Map(bad.map((x) => [`${x.ratio}:1 ${x.tag} (${x.color})`, x.text])); // one line per kind of fault
        expect([...kinds].map(([k, t]) => `${k} e.g. "${t}"`), `${scheme} ${width}px: text under 3:1`).toEqual([]);
        await ctx.close();
      }
    });
  }
}
