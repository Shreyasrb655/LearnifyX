// personalise-fixes: nothing fixed may cover page content on phones. Steve's bar (and the scene
// lesson's Steve dock) is fixed to the bottom at 360 and 390 px, so every student page must
//  1. pad its bottom by at least the bar's real height (--fixed-bottom is the measured height),
//  2. at the end of the page, show every heading, line, button and image fully above the bar,
//  3. in a worked example, keep the line Steve is saying above his dock.
import { test, expect } from '@playwright/test';
import { closeDb, student } from '../lib/users.mjs';
import { signInAs } from './lib.mjs';

const PAGES = ['/dashboard', '/subjects', '/subjects/410', '/topics/42', '/topics/51', '/progress', '/profile', '/settings'];
let s;
// A class of its own (CV semester 3 has seeded topics and lessons): the class tests that other specs schedule
// for ISE semester 4 while this one runs would put a notice on the page. notice.spec.mjs covers the notice.
test.beforeAll(async () => { s = await student({ branch: 'CV', semester: 3 }); });
test.afterAll(closeDb);

/** Fixed elements on screen (not full-screen overlays, not the closed off-canvas sidebar). */
const FIXED_AND_CONTENT = () => {
  const vis = (e) => {
    const c = getComputedStyle(e);
    const r = e.getBoundingClientRect();
    return c.display !== 'none' && c.visibility !== 'hidden' && Number(c.opacity) > 0.05 && r.width > 2 && r.height > 2
      && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  };
  const fixed = [...document.querySelectorAll('body *')]
    .filter((e) => getComputedStyle(e).position === 'fixed' && vis(e) && !e.closest('[role=dialog]'))
    .filter((e) => { const r = e.getBoundingClientRect(); return !(r.width >= innerWidth - 1 && r.height >= innerHeight - 1); });
  const content = [...document.querySelectorAll('[data-steve-page] :is(p, h1, h2, h3, h4, li, button, a, img, input, select, textarea, td, th, label, [role=button])')]
    .filter(vis).filter((e) => !fixed.some((f) => f.contains(e)));
  const hits = [];
  for (const f of fixed) {
    const fr = f.getBoundingClientRect();
    for (const c of content) {
      const r = c.getBoundingClientRect();
      const ox = Math.min(fr.right, r.right) - Math.max(fr.left, r.left);
      const oy = Math.min(fr.bottom, r.bottom) - Math.max(fr.top, r.top);
      if (ox > 1 && oy > 1) hits.push(`${f.getAttribute('data-testid') ?? f.className.toString().slice(0, 40)} covers <${c.tagName.toLowerCase()}> "${(c.innerText || c.getAttribute('alt') || '').trim().slice(0, 40)}"`);
    }
  }
  const bars = [...document.querySelectorAll('[data-fixed-bottom]')].filter(vis).map((e) => innerHeight - e.getBoundingClientRect().top);
  const page = document.querySelector('[data-steve-page]');
  return {
    hits: [...new Set(hits)],
    bar: Math.max(0, ...bars),
    published: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fixed-bottom')) || 0,
    pad: page ? parseFloat(getComputedStyle(page).paddingBottom) : 0,
  };
};

for (const width of [360, 390]) {
  for (const url of PAGES) {
    test(`no fixed element covers ${url} at ${width}px`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: { width, height: 780 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      await signInAs(page, s);
      await page.goto(url);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(800);

      const first = await page.evaluate(FIXED_AND_CONTENT);
      expect(first.bar, 'Steve is a fixed bar at this width').toBeGreaterThan(40);
      expect(Math.abs(first.published - first.bar), `--fixed-bottom ${first.published} = bar ${first.bar}`).toBeLessThanOrEqual(2);
      expect(first.pad, `page bottom padding ${first.pad} >= bar ${first.bar}`).toBeGreaterThanOrEqual(first.bar);

      // The end of the page sits fully above the bar.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(400);
      const end = await page.evaluate(FIXED_AND_CONTENT);
      expect(end.hits, end.hits.join('\n')).toEqual([]);

      // A worked example's current line is never under Steve's dock.
      if (url.startsWith('/topics/') && await page.locator('[data-testid=worked-player]').count()) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.locator('[data-testid=worked-player]').scrollIntoViewIfNeeded();
        for (let i = 0; i < 3; i += 1) {
          const next = page.locator('[data-testid=worked-next]');
          if (!(await next.count())) break;
          await next.click();
          await page.waitForTimeout(700);
          const covered = await page.evaluate(() => {
            const now = document.querySelector('[data-testid^=worked-beat-][data-state=now]');
            if (!now) return null;
            const fb = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fixed-bottom')) || 0;
            const r = now.getBoundingClientRect();
            return r.bottom > innerHeight - fb + 1 ? `${now.dataset.testid} bottom ${Math.round(r.bottom)} > ${Math.round(innerHeight - fb)}` : null;
          });
          expect(covered).toBeNull();
        }
      }
      await ctx.close();
    });
  }
}
