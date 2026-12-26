// Phase 4: Set operations, Aggregation and Logical order may hold up to 7 steps (max_missions in the content).
// The step dots and the lesson header must still fit on a 360 px and a 390 px phone and on a 1366 px laptop.
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { ok } from '../lib/client.mjs';
import { closeDb, student } from '../lib/users.mjs';
import { ROOT } from '../lib/env.mjs';
import { cutOff, signInAs } from './lib.mjs';
test.afterAll(closeDb); test.setTimeout(120000);

const SQL = 42;
const LONG = JSON.parse(fs.readFileSync(path.join(ROOT, 'backend/scripts/content/ise4_dbms_sql_scene.json'), 'utf8'))
  .topics[0].scene.chapters.filter((c) => c.max_missions).map((c) => [c.id, c.missions.length]);

for (const width of [360, 390, 1366]) {
  test(`${width}px: the step dots and the header of the long SQL chapters fit`, async ({ browser }) => {
    expect(LONG.length).toBeGreaterThan(0);
    const phone = width < 768;
    const ctx = await browser.newContext({ viewport: { width, height: phone ? 780 : 768 }, ...(phone ? { hasTouch: true, isMobile: true } : {}) });
    const page = await ctx.newPage();
    const u = await student();
    await ok('PUT', `/personalise/topics/${SQL}/approach`, { token: u.token, body: { approach: 'discovery' } });
    await signInAs(page, u);
    const wrong = [];
    for (const [id, steps] of LONG) {
      await page.goto(`/topics/${SQL}?chapter=${id}`);
      await expect(page.getByTestId('scene-lesson')).toHaveAttribute('data-chapter', id, { timeout: 30000 });
      const dots = page.getByTestId('mission-dots').locator('span');
      await expect(dots).toHaveCount(steps);
      const band = await page.getByTestId('lesson-band').boundingBox();
      for (let i = 0; i < steps; i++) {
        const b = await dots.nth(i).boundingBox();
        if (!b || b.x < band.x - 0.5 || b.x + b.width > band.x + band.width + 0.5 || b.x + b.width > width) wrong.push(`${id} dot ${i + 1} at ${b && Math.round(b.x)}-${b && Math.round(b.x + b.width)}, band ${Math.round(band.x)}-${Math.round(band.x + band.width)}`);
      }
      // The header holds the chapter button, the dots and the XP without anything sticking out or covering another.
      const overlap = await page.getByTestId('lesson-band').evaluate((el) => {
        const boxes = [el.querySelector('[data-testid="chapter-menu"]'), el.querySelector('[data-testid="mission-dots"]'), el.querySelector('[data-testid="lesson-xp"]')].map((x) => x.getBoundingClientRect());
        const hit = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
        return { sticks: el.scrollWidth > el.clientWidth + 1, hits: [[0, 1], [1, 2], [0, 2]].filter(([a, b]) => hit(boxes[a], boxes[b])).map((p) => p.join('-')) };
      });
      if (overlap.sticks) wrong.push(`${id}: the header is wider than the screen`);
      if (overlap.hits.length) wrong.push(`${id}: header parts overlap (${overlap.hits.join(', ')}; 0 chapter, 1 dots, 2 XP)`);
      wrong.push(...(await cutOff(page)).map((x) => `${id}: ${x}`));
      await page.screenshot({ path: path.join(ROOT, `test-results/long-chapters-${id}-${width}.png`) });
    }
    expect(wrong, wrong.join('\n')).toEqual([]);
    await ctx.close();
  });
}
