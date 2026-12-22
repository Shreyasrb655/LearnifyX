// Every lesson on a phone, looking inside the page's scroll box: the page itself never grows, so a lesson
// that is cut off on the right does not show up as sideways scroll.
import { test, expect } from '@playwright/test';
import { closeDb, db, student } from '../lib/users.mjs';
import { cutOff, signInAs } from './lib.mjs';

test.afterAll(closeDb);

for (const [branch, semester, count] of [['CV', 3, 10], ['ISE', 4, 11]]) for (const width of [360, 390]) {
  test(`all ${count} ${branch} lessons fit a ${width}px screen${branch === 'CV' ? ', the Send button too' : ''}`, async ({ browser }) => {
    const [topics] = await db().execute('SELECT t.id FROM topics t JOIN subjects s ON s.id = t.subject_id JOIN lessons l ON l.topic_id = t.id AND l.is_published = 1 WHERE s.branch = ? AND s.semester = ? GROUP BY t.id ORDER BY t.id', [branch, semester]);
    expect(topics.length).toBe(count);
    const ctx = await browser.newContext({ viewport: { width, height: 780 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await signInAs(page, await student({ branch, semester }));
    const wrong = [];
    for (const { id } of topics) {
      await page.goto(`/topics/${id}`);
      await page.waitForLoadState('networkidle');
      wrong.push(...(await cutOff(page)).map((x) => `topic ${id}: ${x}`));
      const send = page.getByRole('button', { name: 'Send', exact: true });
      if (branch === 'CV') {
        const b = await send.boundingBox();
        if (!b || b.x < 0 || b.x + b.width > width) wrong.push(`topic ${id}: Send ends at ${b && Math.round(b.x + b.width)}`);
      }
    }
    expect(wrong, wrong.join('\n')).toEqual([]);
    await ctx.close();
  });
}
