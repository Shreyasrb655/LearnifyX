// The three switches in any combination: the app starts, shows what is on and nothing of what is off, and the teacher's pages stay.
// Run it once for each combination (SUBJECT_EVALUATION, VITE_NEW_DESIGN, VITE_STORY_LESSONS: on or not set).
import { test, expect } from '@playwright/test';
import { admin, closeDb, student } from '../lib/users.mjs';
import { signInAs, watch } from './lib.mjs';

const [EV, DESIGN, STORIES] = ['SUBJECT_EVALUATION', 'VITE_NEW_DESIGN', 'VITE_STORY_LESSONS'].map((k) => process.env[k] === 'on');
test.afterAll(closeDb);
test(`evaluation ${EV ? 'on' : 'off'}, design ${DESIGN ? 'on' : 'off'}, stories ${STORIES ? 'on' : 'off'}`, async ({ browser }) => {
  test.setTimeout(90000);
  const open = async (u) => { const c = await browser.newContext({ viewport: { width: 1366, height: 800 } }); await c.route(/ytimg\.com/, (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' })); const page = await c.newPage(); const w = watch(page); if (u) await signInAs(page, u); return { page, w, c }; };
  const v = await open(); await v.page.goto('/'); await expect(v.page.getByRole('heading').first()).toBeVisible(); await expect(v.page.getByTestId('new-home')).toHaveCount(DESIGN ? 1 : 0); await v.c.close();
  const n = await open(await student({ cleared: false })); await n.page.goto('/dashboard'); await expect(n.page).toHaveURL(/evaluation$/); await expect(n.page.getByRole('heading').first()).toBeVisible(); await expect(n.page.locator('.ev')).toHaveCount(EV ? 1 : 0); await expect(n.page.locator('.nd-top')).toHaveCount(DESIGN ? 1 : 0); n.w.check(); await n.c.close();
  const s = await open(await student()); await s.page.goto('/dashboard'); await expect(s.page.getByRole('heading', { level: 1 })).toBeVisible(); await expect(s.page.locator(`[data-dashboard=${DESIGN ? 'new' : 'path'}]`)).toBeVisible(); await s.page.waitForTimeout(800); expect(await s.page.locator('a[href^="/story/"]').count() > 0).toBe(STORIES); await expect(s.page.getByTestId('evaluation-card')).toHaveCount(EV ? 1 : 0);
  for (const p of ['/subjects', '/progress', '/profile', '/settings']) { await s.page.goto(p); await expect(s.page.getByRole('heading', { level: 1 })).toBeVisible(); } await s.page.goto('/story/join'); await expect(s.page.locator('.story .lv')).toHaveCount(STORIES ? 1 : 0); s.w.check(); await s.c.close();
  const a = await open(await admin()); for (const p of ['/admin/monitor', '/admin/dashboard']) { await a.page.goto(p); await expect(a.page.getByRole('heading').first()).toBeVisible(); expect(await a.page.evaluate(() => document.documentElement.className)).not.toMatch(/nd-/); } a.w.check(); await a.c.close();
});
