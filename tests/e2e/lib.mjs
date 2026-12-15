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

/** Notes a page visit for the coverage gate. */
export function visited(pattern, role, width) {
  fs.mkdirSync(RUN_DIR, { recursive: true });
  fs.appendFileSync(path.join(RUN_DIR, 'visits.jsonl'), `${JSON.stringify({ page: pattern, role, width })}\n`);
}
