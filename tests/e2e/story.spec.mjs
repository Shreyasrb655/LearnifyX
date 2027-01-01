// The story lessons and their switch. By default (VITE_STORY_LESSONS not set) students must not see anything of them.
// With VITE_STORY_LESSONS=on for the whole run, each lesson opens from the dashboard, plays, and saves nothing.
import { test, expect } from '@playwright/test';
import { closeDb, student } from '../lib/users.mjs';
import { signInAs, watch } from './lib.mjs';

const ON = process.env.VITE_STORY_LESSONS === 'on';
test.afterAll(closeDb);

for (const width of [390, 1366]) {
  test(`story lessons are ${ON ? 'on' : 'off'} at ${width} px`, async ({ browser }) => {
    test.setTimeout(90000);
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    await page.route(/ytimg\.com/, (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' })); // the dashboard's video picture needs no network here
    const w = watch(page);
    await signInAs(page, await student());
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    if (!ON) {
      await expect(page.getByTestId('story-shelf')).toHaveCount(0);
      await page.goto('/story/join');
      await expect(page.locator('.story')).toHaveCount(0);
    } else {
      const saved = []; page.on('request', (r) => { if (r.method() !== 'GET' && /\/api\//.test(r.url())) saved.push(`${r.method()} ${new URL(r.url()).pathname}`); });
      for (const [name, guess] of [['INNER and LEFT JOIN', 'John, badge'], ['BFS and DFS', 'House B'], ['Bubble sort', 'Player 50']]) {
        if (process.env.VITE_NEW_DESIGN === 'on') await page.getByRole('button', { name: name === 'BFS and DFS' ? 'Intro to AI' : 'DBMS', exact: true }).click(); // there each subject shows its own lesson
        await page.getByTestId('story-shelf').getByRole('link', { name }).click();
        await expect(page.getByRole('heading', { name })).toBeVisible();
        await expect(page.locator('.steve canvas')).toBeVisible(); // the Rive file has started
        await page.locator(`.stage [aria-label^="${guess}"]`).press('Enter');
        await page.getByRole('button', { name: 'That is my guess' }).click();
        await page.getByRole('button', { name: 'Hint' }).click();
        await page.getByRole('button', { name: 'Continue' }).click();
        await page.getByRole('button', { name: /^Next/ }).click();
        await expect(page.getByRole('button', { name: /^Next/ })).toBeEnabled({ timeout: 15000 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        await page.getByRole('button', { name: 'Back' }).click();
        await expect(page).toHaveURL(/\/dashboard$/);
      }
      expect(saved.filter((s) => /attempt|answer|progress|knowledge|xp/i.test(s))).toEqual([]);
    }
    w.check();
    await page.close();
  });
}
