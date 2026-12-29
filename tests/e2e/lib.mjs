// Shared steps for the browser suite: sign a test user in, watch for errors, check a page like a reviewer would.
import fs from 'node:fs';
import path from 'node:path';
import { expect } from '@playwright/test';
import { RUN_DIR } from '../lib/env.mjs';

export const WIDTHS = [360, 390, 768, 1366];
const IGNORE = /youtube\.com|ytimg\.com|googlevideo|doubleclick|fonts\.g|gstatic|favicon/;

/** Opens the app as this user (token and device id as a real sign-in leaves them). */
export async function signInAs(page, user) {
  await page.addInitScript(([token, device, id]) => {
    if (!sessionStorage.getItem('e2e-signed')) {
      localStorage.setItem('token', token);
      if (device) localStorage.setItem('lx_device_id', device);
      localStorage.setItem('theme', 'light');
      for (const k of [id, 'anon', 'undefined']) localStorage.setItem(`learnifyx.steveVoice.${k}`, JSON.stringify({ muted: true, talk: 'normal' }));
      sessionStorage.setItem('e2e-signed', '1');
    }
  }, [user.token, user.device_id ?? null, user.id]);
}

/** Presses Sign Out and waits until the sign-in page has loaded. The address says /login a moment before: the app shows that page first, then loads it anew. */
export async function signOut(page) {
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Sign Out' }).click()]);
  await expect(page).toHaveURL(/\/login$/);
}

/** Starts collecting console errors, failed requests and API errors; check() asserts there were none. */
export function watch(page, { allow = [] } = {}) {
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error' && !IGNORE.test(m.text()) && !allow.some((a) => a.test(m.text()))) problems.push(`console: ${m.text().slice(0, 200)}`); });
  page.on('pageerror', (e) => problems.push(`page error: ${e.message.slice(0, 200)}`));
  page.on('requestfailed', (r) => { if (!IGNORE.test(r.url()) && !/ERR_ABORTED|cancelled|NS_BINDING_ABORTED|Load request cancelled/i.test(r.failure()?.errorText ?? '')) problems.push(`failed: ${r.url()} ${r.failure()?.errorText}`); });
  page.on('response', (r) => { if (r.status() >= 400 && r.url().includes('/api/') && !allow.some((a) => a.test(`${r.status()} ${r.url()}`))) problems.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  return { problems, check: () => expect(problems, problems.join('\n')).toEqual([]) };
}

/** What a page must never show, sideways scroll, and (touch layouts) tap targets of 44 px. */
export async function looksRight(page, { touch }) {
  const r = await page.evaluate((isTouch) => {
    const text = document.body.innerText;
    const words = text.match(/\[object Object\]|\bundefined\b|\bNaN\b|\bnull\b|Invalid Date/g) ?? [];
    const scroll = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const small = [];
    if (isTouch) {
      for (const el of document.querySelectorAll('button, [role=button], input:not([type=hidden]), select, textarea, a[href]')) {
        const box = /^(checkbox|radio)$/.test(el.type) && el.closest('label') ? el.closest('label') : el;
        const b = box.getBoundingClientRect(); const cs = getComputedStyle(el);
        if (!b.width || !b.height || cs.visibility === 'hidden' || el.closest('[aria-hidden=true]')) continue;
        if (el.tagName === 'A' && el.closest('p, li') && !el.querySelector('svg')) continue; // a link inside a sentence
        if (Math.min(b.width, b.height) < 24 || b.height < 44 && b.width < 44) small.push(`${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).slice(0, 4).join('.')}` : ''} "${(el.innerText || el.getAttribute('aria-label') || el.name || '').trim().slice(0, 30)}" ${Math.round(b.width)}x${Math.round(b.height)}`);
      }
    }
    return { words, scroll, small: [...new Set(small)] };
  }, touch);
  expect(r.words, 'shows undefined/NaN/null/[object Object]').toEqual([]);
  expect(r.scroll, 'sideways scroll').toBeLessThanOrEqual(1);
  return r.small;
}

/**
 * What a student cannot see or tap on the right, inside the page's own scroll box, where the document does not
 * grow: text, controls and pictures (an empty decoration may hang over). Something inside a narrower box that
 * scrolls (a table, a code block, a formula) is fine, and so is a line that ends in "..."; one that only hides it is not.
 */
export const cutOff = (page) => page.evaluate(() => {
  const box = document.querySelector('[data-steve-page]');
  if (!box) return [];
  const edge = box.getBoundingClientRect().right;
  const inOwnBox = (e) => { for (let p = e; p && p !== box; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.getBoundingClientRect().right <= edge + 1) return true; return false; };
  const dots = (e) => { for (let p = e; p && p !== box; p = p.parentElement) if (getComputedStyle(p).textOverflow === 'ellipsis') return p.getBoundingClientRect().right; return Infinity; };
  const right = (e) => {
    const rects = e.matches('a, button, input, select, textarea, img, svg, canvas, table, pre') ? [e.getBoundingClientRect()] : [];
    for (const n of e.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { const r = document.createRange(); r.selectNodeContents(n); rects.push(...r.getClientRects()); }
    return Math.max(0, ...rects.filter((r) => r.width > 2 && r.height > 2).map((r) => Math.min(r.right, dots(e))));
  };
  return [...box.querySelectorAll('*')]
    .filter((e) => right(e) > edge + 1 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[aria-hidden=true], .sr-only') && !inOwnBox(e))
    .slice(0, 5).map((e) => `${e.tagName.toLowerCase()} "${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 40)}" ends at ${Math.round(right(e))} of ${Math.round(edge)}`);
});

/** Notes a page visit for the coverage gate. */
export function visited(pattern, role, width) {
  fs.mkdirSync(RUN_DIR, { recursive: true });
  fs.appendFileSync(path.join(RUN_DIR, 'visits.jsonl'), `${JSON.stringify({ page: pattern, role, width })}\n`);
}

/** The topic "Start lesson" on the dashboard opens: /topics/42, without the chapter it opens at ("What to do next"). */
export const todaysTopic = async (page) => (await page.locator('section[aria-labelledby="today-a"]').getByRole('link', { name: 'Start lesson' }).getAttribute('href')).split('?')[0];
