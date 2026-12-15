// Accessibility (axe-core) on the main student pages, phone and desktop. Every violation is written to
// test-results/a11y.json for the report; the test fails on serious or critical ones.
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { closeDb, student } from '../lib/users.mjs';
import { signInAs } from './lib.mjs';

const PAGES = [
  ['public', '/'], ['public', '/login'], ['public', '/register'],
  ['student', '/dashboard'], ['student', '/subjects'], ['student', '/subjects/410'], ['student', '/topics/42'],
  ['student', '/assessments/topic/42'], ['student', '/progress'], ['student', '/profile'], ['student', '/settings'],
  ['new', '/assessments/evaluation'],
];
const OUT = path.resolve('test-results', 'a11y.jsonl');
let s; let fresh;
test.beforeAll(async () => { s = await student(); fresh = await student({ cleared: false }); });
test.afterAll(closeDb);

for (const width of [390, 1366]) {
  for (const [role, url] of PAGES) {
    test(`axe ${url} at ${width}px`, async ({ browser }) => {
      const touch = width < 768;
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      if (role !== 'public') await signInAs(page, role === 'new' ? fresh : s);
      await page.goto(url);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(600);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const found = r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, sample: v.nodes.slice(0, 3).map((n) => n.target.join(' ')), why: v.nodes[0]?.failureSummary?.slice(0, 300) }));
      fs.mkdirSync(path.dirname(OUT), { recursive: true });
      fs.appendFileSync(OUT, `${JSON.stringify({ url, width, found })}\n`);
      await ctx.close();
      const bad = found.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(bad, JSON.stringify(bad, null, 1)).toEqual([]);
    });
  }
}
