// Phase 1C A8: every teacher page in light and dark, at 390 and 1366 px: no text under 3:1 against what is behind it.
// Text between 3:1 and 4.5:1 is listed in test-results/admin-contrast.jsonl (to fix later, not a failure).
// Also: the moon button really switches the theme, the choice survives a reload, and student pages ignore it.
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

test('the moon button switches the teacher pages, the choice stays, and student pages ignore it', async ({ browser }) => {
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, colorScheme: scheme });
    const page = await ctx.newPage();
    await signInAs(page, a);
    await page.goto('/admin/dashboard');
    await page.waitForLoadState('networkidle');
    const look = () => page.evaluate(() => ({ cls: document.documentElement.className, bg: getComputedStyle(document.querySelector('.admin-game')).backgroundColor }));
    await page.waitForTimeout(500);
    const before = await look();
    expect(before.cls, 'no choice made: no class').toBe('');
    await page.getByTestId('theme-toggle').click();
    await page.waitForTimeout(500); // the layout fades its colours over 200 ms
    const after = await look();
    expect(after.cls).toBe(scheme === 'light' ? 'dark' : 'light');
    expect(after.bg, 'the page changed').not.toBe(before.bg);
    expect(await page.evaluate(() => localStorage.getItem('lx_admin_theme'))).toBe(after.cls);
    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    expect((await look()).bg, 'kept after a reload').toBe(after.bg);
    await ctx.close();
  }
  // A student on a browser where a teacher chose dark: the pages follow the computer, as before.
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, colorScheme: scheme });
    const page = await ctx.newPage();
    await page.addInitScript(() => localStorage.setItem('lx_admin_theme', 'dark'));
    await signInAs(page, s);
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');
    expect(await page.evaluate(() => document.documentElement.className)).toBe('');
    await ctx.close();
  }
});

test('the switch on a student\u2019s Settings page changes no page colour, as before (it is not the teacher\u2019s moon button)', async ({ browser }) => {
  const s = await student();
  for (const scheme of ['light', 'dark']) {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 800 }, colorScheme: scheme })).newPage();
    await signInAs(page, s); await page.goto('/settings');
    // A piece of a page that has colours of its own for dark.
    const colours = () => page.evaluate(() => {
      const el = document.createElement('div'); el.className = 'bg-white text-slate-900 dark:bg-slate-800 dark:text-slate-100'; document.body.append(el);
      const c = getComputedStyle(el); const out = [c.backgroundColor, c.color]; el.remove(); return out;
    });
    const before = await colours(); const toggle = page.getByRole('switch', { name: 'Dark mode' });
    await toggle.click(); await expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(await colours(), scheme).toEqual(before);
    await toggle.click(); expect(await colours(), scheme).toEqual(before);
    await page.context().close();
  }
});
