// What a student does in a test, for any task kind: one real action makes a question answered.
import { expect } from '@playwright/test';

export async function answer(page) {
  const q = page.getByTestId('eval-question').or(page.locator('[data-task]')).first();
  await q.waitFor();
  const kind = (await page.getByTestId('eval-question').getAttribute('data-eval-kind', { timeout: 500 }).catch(() => null))
    ?? `task_${await page.locator('[data-task]').first().getAttribute('data-task')}`;
  const k = kind.replace(/^(task|scene)_/, '');
  if (k === 'agent_run') await page.locator('[data-action]:enabled').first().click();
  else if (k === 'search_order') await page.locator('[data-node]:enabled').first().click();
  else if (k === 'sql_query') await page.getByTestId('sql-input').fill('SELECT 1');
  else if (k === 'normalise') { await page.getByTestId('norm-new-table').click(); await page.locator('[data-add]:enabled').first().click(); }
  else if (/slider/.test(k)) { const t = page.getByRole('slider').first(); await t.focus(); await t.press('ArrowRight'); }
  else if (await page.locator('tr[role=checkbox]').count()) await page.locator('tr[role=checkbox]').first().click();
  else if (await page.locator('[data-region]').count()) await page.locator('[data-region]').first().click();
  else if (await page.getByRole('button', { name: 'This order is my answer' }).count()) await page.getByRole('button', { name: 'This order is my answer' }).click();
  else if (await page.getByRole('button', { name: 'One more' }).count()) await page.getByRole('button', { name: 'One more' }).click();
  else await page.locator('[data-eval-option]').first().click();
}

/** Answers the first `n` questions (all when n is omitted), then hands the test in. */
export async function takeTest(page, { n = Infinity } = {}) {
  const count = page.getByTestId('question-count');
  for (let i = 0; ; i += 1) {
    if (i < n) await answer(page);
    const next = page.getByRole('button', { name: /^Next/ });
    if (await next.isVisible().catch(() => false)) { await next.click(); continue; }
    break;
  }
  await page.getByRole('button', { name: /^Submit test|Finish and submit now/ }).first().click();
  const anyway = page.getByRole('button', { name: /Submit anyway/ });
  if (await anyway.isVisible({ timeout: 2000 }).catch(() => false)) await anyway.click();
  void count;
}

/** Closes the reward pop-ups (badge, level, skin) a student clicks through. */
export async function closePopups(page) {
  for (let i = 0; i < 6; i += 1) {
    const b = page.getByRole('dialog').getByRole('button', { name: /awesome|got it|nice|close|continue|cool/i }).first();
    try { await b.waitFor({ state: 'visible', timeout: i ? 2500 : 6000 }); } catch { return; }
    await b.click();
  }
}
