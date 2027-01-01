// The new design and its switch VITE_NEW_DESIGN. Not set: the present pages. With VITE_NEW_DESIGN=on for the whole run: the real
// sign-in and the real data work inside the new pages, nothing runs over the side, and the text is readable (axe, WCAG AA).
import { test, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { closeDb, db, PASSWORD, student } from '../lib/users.mjs';
import { signInAs, watch } from './lib.mjs';

const ON = process.env.VITE_NEW_DESIGN === 'on';
test.afterAll(closeDb);
const fits = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
async function readable(page, where) {
  await page.waitForTimeout(700); // the short fade of a new page
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).exclude('iframe').analyze();
  expect(r.violations.map((v) => `${where}: ${v.id}: ${v.nodes.slice(0, 4).map((n) => `${n.target} ${n.any[0]?.message ?? ''}`).join(' | ')}`)).toEqual([]);
}
const quiet = async (page) => { await page.route(/ytimg\.com/, (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' })); await page.route(/fonts\.g(oogleapis|static)\.com/, (r) => r.fulfill({ contentType: 'text/css', body: '' })); };

for (const width of [390, 1366]) {
  test(`the new design is ${ON ? 'on' : 'off'}: home and sign-in, ${width} px`, async ({ browser }) => {
    test.setTimeout(90000);
    const u = await student(); const ctx = await browser.newContext({ viewport: { width, height: 850 } }); await ctx.addInitScript((d) => localStorage.setItem('lx_device_id', d), u.device_id);
    const page = await ctx.newPage(); await quiet(page); const w = watch(page, { allow: [/401|400/] });
    await page.goto('/'); await expect(page.getByRole('heading', { level: ON ? 1 : 2 }).first()).toBeVisible();
    await expect(page.getByTestId('new-home')).toHaveCount(ON ? 1 : 0);
    if (!ON) { await page.goto('/login'); await expect(page.locator('#login-email')).toBeVisible(); await expect(page.getByTestId('new-auth')).toHaveCount(0); expect(await page.evaluate(() => document.documentElement.className)).not.toMatch(/nd-/); await ctx.close(); return; }
    await expect(page.locator('.campus canvas[data-ready]')).toBeVisible(); await fits(page); await readable(page, 'home');
    await page.getByRole('button', { name: 'Introduction to AI', exact: true }).click(); await page.getByRole('button', { name: 'Reasoning under Uncertainty' }).click(); await expect(page.locator('.island canvas[data-ready]')).toBeVisible();
    await page.getByRole('button', { name: 'Day sky' }).click(); await readable(page, 'home by day');
    await page.getByRole('link', { name: 'Sign in' }).first().click(); await expect(page.getByTestId('new-auth')).toBeVisible(); await readable(page, 'sign-in'); await fits(page);
    await page.getByRole('button', { name: 'Say hello to Pip' }).click(); await expect(page.getByText('I find the shortest path.')).toBeVisible();
    await page.locator('#login-email').fill(u.email); await page.locator('#login-password').fill('wrong-Password1'); await page.getByRole('button', { name: 'Sign In' }).click(); await expect(page.locator('.auth-card')).toContainText(/invalid|incorrect|wrong/i); await readable(page, 'sign-in refused');
    await page.locator('#login-password').fill(PASSWORD); await page.getByRole('button', { name: 'Sign In' }).click(); await expect(page).toHaveURL(/\/dashboard$/); await expect(page.locator('[data-dashboard=new]')).toBeVisible();
    await page.getByRole('button', { name: /^Account of/ }).click(); await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Sign out' }).click()]); await expect(page).toHaveURL(/\/login$/);
    w.check(); await ctx.close();
  });

  test(`the new design is ${ON ? 'on' : 'off'}: student pages with real data, ${width} px`, async ({ browser }) => {
    test.setTimeout(120000);
    const ctx = await browser.newContext({ viewport: { width, height: 850 } }); const page = await ctx.newPage(); await quiet(page); const w = watch(page); const u = await student(); await signInAs(page, u); await page.goto('/dashboard'); await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    if (!ON) { await expect(page.locator('[data-dashboard=path]')).toBeVisible(); await expect(page.locator('.nd-top')).toHaveCount(0); await ctx.close(); return; }
    const [topics] = await db().execute("SELECT t.name FROM topics t JOIN subjects s ON s.id = t.subject_id WHERE s.name = 'Introduction to Artificial Intelligence' ORDER BY t.order_index, t.id");
    await page.getByRole('button', { name: 'Intro to AI' }).click(); const path = page.locator('.nd-map li'); await expect(path).toHaveCount(topics.length); // the topics of the database, not those of the preview
    for (const [i, t] of topics.entries()) { await path.nth(i).getByRole('button').click(); await expect(page.locator('#nd-topic')).toHaveText(t.name); await expect(page.locator('.nd-hero canvas[data-ready]')).toBeVisible(); }
    await expect(page.locator('body')).not.toContainText(/42 of 71|sample data|offline preview|84%/i); await readable(page, 'dashboard'); await fits(page);
    await path.nth(1).getByRole('button').click(); await page.getByRole('button', { name: 'DFS' }).click(); await expect(page.locator('.nd-hero canvas[data-ready]')).toBeVisible();
    await page.getByRole('link', { name: /Open this lesson|Start lesson/ }).click(); await expect(page.getByTestId('scene-lesson')).toBeVisible({ timeout: 20000 }); await fits(page);
    for (const at of ['/subjects', '/progress', '/profile', '/settings']) { await page.goto(at); await expect(page.getByRole('heading', { level: 1 })).toBeVisible(); await readable(page, at); await fits(page); }
    w.check(); await ctx.close();
  });
}
