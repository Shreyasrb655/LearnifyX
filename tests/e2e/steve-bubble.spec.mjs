// Steve's speech bubble outside the lesson scenes: no loose pointer beside it, and on phones his sentence is
// shown and announced once, open or closed.
import { test, expect } from '@playwright/test';
import { closeDb, student } from '../lib/users.mjs';
import { signInAs } from './lib.mjs';

test.afterAll(closeDb);

const pointer = (el) => { const c = getComputedStyle(el, '::after'); return { onPage: el.isConnected, drawn: c.content !== 'none', w: c.width, h: c.height, background: c.backgroundColor, left: c.left, bottom: c.bottom, turn: c.transform !== 'none' }; };
/**
 * Opens a civil lesson and stops the page's clock while Steve's line about it is up. He greets first, and that line
 * replaces the greeting (and closes its bubble) when the API answers, so a test must not hold on to the greeting.
 */
async function withLine(page, width) {
  await page.setViewportSize({ width, height: 780 });
  await page.clock.install();
  await signInAs(page, await student({ branch: 'CV', semester: 3 }));
  await page.goto('/topics/51');
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeVisible();
  await expect(page.locator(width < 1024 ? '[data-steve-bar-ui]' : '.steve-bubble').first()).toContainText("Let's get into Simple Stresses");
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 200));
}

for (const width of [360, 1366]) {
  test(`no pointer without a side to point to, at ${width}px`, async ({ page }) => {
    await withLine(page, width);
    if (width < 1024) {
      const line = page.locator('[data-steve-bar] button[aria-expanded]');
      await expect(line).toBeVisible();
      await line.click();
    }
    const bubble = page.locator('.steve-bubble').first();
    await expect(bubble).toBeVisible();
    expect(await bubble.evaluate(pointer), 'a loose square beside the bubble').toMatchObject({ onPage: true, drawn: false });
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

test('on a phone the sentence is shown once and announced once; the bar keeps its height and its keys', async ({ page }) => {
  await page.addInitScript(() => { // what a screen reader is told: text put into a polite live region
    window.said = [];
    document.addEventListener('DOMContentLoaded', () => new MutationObserver((all) => {
      for (const m of all) for (const n of m.type === 'characterData' ? [m.target] : m.addedNodes) {
        const at = n.nodeType === 1 ? n : n.parentElement;
        const region = at?.closest('[data-steve-root] [aria-live], [data-steve-root] [role=status]');
        const text = n.textContent.trim();
        if (region && region.getAttribute('aria-live') !== 'off' && text) window.said.push(text);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true }));
  });
  await withLine(page, 360);
  const bar = page.locator('[data-steve-bar-ui]'); const line = bar.locator('button[aria-expanded]');
  await expect(line).toBeVisible();
  const text = (await line.innerText()).trim();
  expect(text.length).toBeGreaterThan(10);
  const shown = () => page.evaluate((t) => { // where the sentence can be seen
    const r = []; for (const e of document.querySelectorAll('[data-steve-root] *')) if (![...e.children].some((c) => c.innerText?.includes(t)) && e.innerText?.includes(t) && e.getBoundingClientRect().width > 2) r.push(e.tagName); return r.length; }, text);
  const height = (await bar.boundingBox()).height;
  expect(await shown()).toBe(1);
  await expect(line).toHaveAttribute('aria-expanded', 'false');

  await line.focus(); await page.keyboard.press('Enter');
  await expect(line).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('[data-steve-bar] .steve-bubble')).toContainText(text);
  expect(await shown(), 'the sentence is on screen twice').toBe(1);
  await expect(line).toHaveText('Hide message');
  await expect(line).toBeFocused();
  expect((await bar.boundingBox()).height).toBe(height);

  await page.keyboard.press('Space');
  await expect(line).toHaveAttribute('aria-expanded', 'false');
  await expect(line).toHaveText(text); await expect(line).toBeFocused();
  expect((await bar.boundingBox()).height).toBe(height);
  const said = await page.evaluate(() => window.said);
  expect(said.filter((t) => t.includes(text)), 'announced once').toHaveLength(1);
  expect(said.filter((t) => t.includes('Hide message'))).toEqual([]);
});

const line = (page) => page.locator('[data-steve-bar-ui] button[aria-expanded]');
const opened = (page) => page.locator('[data-steve-bar] .steve-bubble');

test('on a phone an opened message stays until the student closes it; one never opened leaves by itself', async ({ page }) => {
  await withLine(page, 390);
  const text = (await line(page).innerText()).trim();
  await line(page).click();
  await expect(opened(page)).toContainText(text);
  await page.clock.runFor(4 * 60000);
  await expect(opened(page), 'closed by itself').toContainText(text);
  // Four minutes without a touch: Steve naps. The tap that closes the message must not first swap it for a greeting.
  await line(page).click();
  await expect(opened(page)).toHaveCount(0);
  await expect(line(page)).toHaveText(text);
  // closed again it is like one never opened: it leaves after its own time
  await page.clock.runFor(15000);
  await expect(line(page)).toHaveCount(0);
  await expect(page.locator('[data-steve-bar-ui]')).toContainText('Ask Steve anything');
});

test('on a phone the close button ends an opened message, and a new message replaces one', async ({ page }) => {
  await withLine(page, 390);
  const text = (await line(page).innerText()).trim();
  await line(page).click();
  await page.clock.runFor(30000);
  await expect(opened(page)).toContainText(text);
  await page.evaluate(() => document.querySelector('a[href="/progress"]').click()); // another page: he says something new
  await expect(line(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(line(page)).not.toHaveText(text);
  await expect(opened(page)).toHaveCount(0);
  await line(page).click();
  await page.clock.runFor(30000);
  await opened(page).getByRole('button', { name: 'Dismiss' }).click();
  await expect(opened(page)).toHaveCount(0);
  await expect(page.locator('[data-steve-bar-ui]')).toContainText('Ask Steve anything');
});

test('on a phone, opening the chat lets an opened message go in its own time', async ({ page }) => {
  await withLine(page, 390);
  await line(page).click();
  await page.clock.runFor(30000);
  await page.getByRole('button', { name: 'Chat with Steve' }).click();
  await expect(page.locator('[data-steve-bar]')).toHaveCount(0);
  await page.clock.runFor(15000);
  await page.getByRole('button', { name: 'Close chat' }).click();
  await expect(page.locator('[data-steve-bar-ui]')).toContainText('Ask Steve anything');
});

test('in lesson steps on a phone, a message opened from its button stays until it is closed', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.clock.install();
  await signInAs(page, await student());
  await page.goto('/topics/42?view=steps');
  const chip = page.getByRole('button', { name: "Show Steve's message" }); const bubble = page.locator('[data-steve-bubble]');
  for (let i = 0; i < 12 && !(await chip.isVisible()); i += 1) await page.clock.runFor(250); // hidden where it would cover the step
  await chip.click();
  await expect(bubble).toBeVisible();
  const text = (await bubble.innerText()).trim();
  await page.clock.runFor(60000);
  await expect(bubble).toHaveText(text);
  await bubble.getByRole('button', { name: 'Dismiss' }).click();
  await expect(bubble).toHaveCount(0);
});
