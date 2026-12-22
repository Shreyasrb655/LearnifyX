// Steve's speech bubble outside the lesson scenes: no loose pointer beside it.
import { test, expect } from '@playwright/test';
import { closeDb, student } from '../lib/users.mjs';
import { signInAs } from './lib.mjs';

test.afterAll(closeDb);

const pointer = (el) => { const c = getComputedStyle(el, '::after'); return { drawn: c.content !== 'none', w: c.width, h: c.height, background: c.backgroundColor, left: c.left, bottom: c.bottom, turn: c.transform !== 'none' }; };
/** Opens a civil lesson and stops the page's clock while Steve's opening line is up. */
async function withLine(page, width) {
  await page.setViewportSize({ width, height: 780 });
  await page.clock.install();
  await signInAs(page, await student({ branch: 'CV', semester: 3 }));
  await page.goto('/topics/51');
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeVisible();
}
const freeze = async (page) => page.clock.pauseAt(await page.evaluate(() => Date.now() + 200));

for (const width of [360, 1366]) {
  test(`no pointer without a side to point to, at ${width}px`, async ({ page }) => {
    await withLine(page, width);
    if (width < 1024) {
      const line = page.locator('[data-steve-bar] button[aria-expanded]');
      await expect(line).toBeVisible();
      await freeze(page);
      await line.click();
    }
    const bubble = page.locator('.steve-bubble').first();
    await expect(bubble).toBeVisible();
    expect((await bubble.evaluate(pointer)).drawn, 'a loose square beside the bubble').toBe(false);
  });
}

test('the lesson scenes keep their pointers, colours included', async ({ page }) => {
  await withLine(page, 1366);
  const got = await page.evaluate((read) => {
    const look = new Function(`return ${read}`)();
    const out = {};
    for (const vibrant of ['', 'scene-vibrant']) for (const side of ['down', 'left']) for (const tone of ['plain', 'nudge']) {
      const box = document.createElement('div'); box.className = `scene-surface ${vibrant}`;
      box.innerHTML = `<p class="steve-bubble steve-bubble-${side} tone-${tone}" style="position:relative;width:200px;height:60px">Hi</p>`;
      document.body.append(box); out[`${vibrant || 'light'} ${side} ${tone}`] = look(box.firstChild); box.remove();
    }
    return out;
  }, String(pointer));
  const plain = got['light down plain'].background;
  for (const [name, p] of Object.entries(got)) {
    const nudge = name.endsWith('nudge'); const vibrant = name.startsWith('scene');
    expect(p, name).toMatchObject({ drawn: true, turn: true, ...(name.includes('down') ? { left: '44px', bottom: '-8.5px' } : { left: '-8.5px', bottom: '14px' }) });
    expect(p.background, name).toBe(nudge ? 'rgb(253, 194, 116)' : vibrant ? 'rgb(149, 32, 155)' : plain);
  }
  expect(plain).not.toBe('rgba(0, 0, 0, 0)');
});
