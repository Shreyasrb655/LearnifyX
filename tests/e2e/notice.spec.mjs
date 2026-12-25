// Phase 1 corrections: a real student gets a class-test notice while reading on a phone. The notice floats
// over the top of the page and leaves by itself, so it may cover background text for a moment. It must
// never cover Steve's bar, his speech, its own close button or the last control at the end of the page,
// and everything must work the same once it is gone. overlap.spec.mjs keeps the strict no-notice check.
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { admin, closeDb, student } from '../lib/users.mjs';
import { classTest } from '../lib/live.mjs';
import { signInAs } from './lib.mjs';

const PAGES = ['/dashboard', '/topics/51', '/progress', '/profile'];
// An audience of its own: no other spec sends to CV semester 5, and this one reaches nobody else.
const AUDIENCE = { branch: 'CV', semester: 5 };
test.describe.configure({ mode: 'default' }); // one at a time in this file: each notice goes to the whole audience
let a;
test.beforeAll(async () => { a = await admin(); });
test.afterAll(closeDb);

/** What the notice touches, in screen pixels. */
const MEASURE = () => {
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height }; };
  const shown = (e) => { const r = e.getBoundingClientRect(); const c = getComputedStyle(e); return r.width > 2 && r.height > 2 && c.visibility !== 'hidden' && c.display !== 'none'; };
  const over = (p, q) => Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1;
  const reach = (e) => { // the element itself is what a finger in its middle hits
    const r = e.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return Boolean(hit) && (e.contains(hit) || hit.contains(e));
  };
  const notice = [...document.querySelectorAll('[data-testid=toast]')].filter(shown);
  const bars = [...document.querySelectorAll('[data-fixed-bottom]')].filter(shown);
  const speech = [...document.querySelectorAll('[data-steve-root] .steve-bubble, [data-steve-root] :is([role=status], [data-steve-line])')].filter(shown);
  const controls = [...document.querySelectorAll('[data-steve-page] :is(a[href], button:not([disabled]), input:not([type=hidden]), select, textarea)')].filter(shown);
  const last = controls.sort((p, q) => p.getBoundingClientRect().bottom - q.getBoundingClientRect().bottom).at(-1);
  const close = notice.map((n) => n.querySelector('[data-testid=toast-close]'));
  return {
    notices: notice.map(box), bars: bars.map(box), speech: speech.map(box),
    last: last ? { ...box(last), name: (last.innerText || last.getAttribute('aria-label') || last.name || last.tagName).trim().slice(0, 40), reach: reach(last) } : null,
    closeReach: close.every((c) => c && reach(c)),
    coversBar: notice.some((n) => bars.some((b) => over(box(n), box(b)))),
    coversSpeech: notice.some((n) => speech.some((b) => over(box(n), box(b)))),
    coversLast: Boolean(last) && notice.some((n) => over(box(n), box(last))),
    barReach: bars.every((b) => [...b.querySelectorAll('button')].filter(shown).every(reach)),
    fixedBottom: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fixed-bottom')) || 0,
    pad: parseFloat(getComputedStyle(document.querySelector('[data-steve-page]')).paddingBottom),
    onScreen: notice.every((n) => { const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; }),
  };
};
const LAST = '[data-steve-page] :is(a[href], button:not([disabled]), input:not([type=hidden]), select, textarea)';
/** The end of the page; when only text is left there, the last control is brought to the middle instead. */
const toEnd = (page) => page.evaluate((sel) => {
  window.scrollTo(0, document.documentElement.scrollHeight);
  const last = [...document.querySelectorAll(sel)].filter((e) => e.getBoundingClientRect().height > 2)
    .sort((p, q) => p.getBoundingClientRect().bottom - q.getBoundingClientRect().bottom).at(-1);
  if (last && last.getBoundingClientRect().top < 0) last.scrollIntoView({ block: 'center' });
}, LAST);

function check(m, when) {
  expect(m.coversBar, `${when}: covers Steve's bar`).toBe(false);
  expect(m.coversSpeech, `${when}: covers Steve's speech`).toBe(false);
  expect(m.barReach, `${when}: Steve's buttons can be tapped`).toBe(true);
  expect(m.coversLast, `${when}: covers the last control "${m.last?.name}"`).toBe(false);
  expect(m.last?.reach, `${when}: the last control "${m.last?.name}" can be tapped`).toBe(true);
  expect(m.pad, `${when}: the page leaves room for the bar`).toBeGreaterThanOrEqual(m.fixedBottom);
}

for (const width of [360, 390]) {
  for (const url of PAGES) {
    test(`a class-test notice on ${url} at ${width}px leaves Steve, its close button and the last control free`, async ({ browser }, info) => {
      const s = await student(AUDIENCE);
      const ctx = await browser.newContext({ viewport: { width, height: 780 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      const live = page.waitForEvent('websocket');
      await signInAs(page, s);
      await page.goto(url);
      await live;
      await page.waitForLoadState('networkidle');
      await expect(page.locator(LAST).filter({ visible: true }).first()).toBeVisible(); // the page itself, not "Loading": the network can be quiet before it is there
      await toEnd(page);
      const shot = async (name) => {
        const body = await page.screenshot(process.env.E2E_SHOTS ? { path: path.join(process.env.E2E_SHOTS, `${url.slice(1).replace('/', '-')}-${width}-${name}.png`) } : {});
        await info.attach(name, { body, contentType: 'image/png' });
      };
      const before = await page.evaluate(MEASURE);
      expect(before.notices).toEqual([]);
      check(before, 'without a notice');
      await shot('without-notice');

      const ct = await classTest(a, { ...AUDIENCE, title: 'Week 5 check', starts_at: new Date(Date.now() + 3600e3).toISOString() });
      const notice = page.getByTestId('toast').filter({ hasText: 'Class test scheduled: Week 5 check' });
      await expect(notice).toBeVisible();
      await notice.hover(); // pauses the 5 s timer, as a finger on it does
      // Steve's latest line, opened to read all of it, when he has one on screen
      const line = page.locator('[data-steve-bar] button[aria-expanded=false]');
      if (await line.count()) await line.click({ timeout: 2000 }).catch(() => {});
      await notice.hover();
      await toEnd(page);
      const during = await page.evaluate(MEASURE);
      await shot('with-notice');
      await info.attach('measured', { body: JSON.stringify({ url, width, before, during }, null, 1), contentType: 'application/json' });
      expect(during.notices.length).toBe(1);
      expect([during.onScreen, during.closeReach]).toEqual([true, true]);
      check(during, 'with the notice');

      // Turned to a smaller window and back, the notice still leaves the same things free.
      await page.setViewportSize({ width, height: 560 });
      await toEnd(page);
      await expect(notice).toBeVisible();
      check(await page.evaluate(MEASURE), 'with the notice in a short window');
      await shot('with-notice-short');
      await page.setViewportSize({ width, height: 780 });
      await toEnd(page);

      // Keyboard: the close button takes focus and closes it; the page is as it was, last control included.
      const close = notice.getByTestId('toast-close');
      await close.focus();
      await expect(close).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('toast')).toHaveCount(0);
      await toEnd(page);
      const after = await page.evaluate(MEASURE);
      check(after, 'after closing it');
      expect(Math.abs(after.fixedBottom - Math.max(0, ...after.bars.map((b) => 780 - b.top))), 'only the bar’s own room is kept').toBeLessThanOrEqual(2);
      const last = page.locator(LAST).last();
      await last.focus();
      await expect(last).toBeFocused();
      const [f, lim] = await last.evaluate((e) => [e.getBoundingClientRect().bottom, innerHeight - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fixed-bottom')) || 0)]);
      expect(f, 'the focused last control is above Steve').toBeLessThanOrEqual(lim + 1);
      expect(ct.id).toBeTruthy();
      await ctx.close();
    });
  }
}
