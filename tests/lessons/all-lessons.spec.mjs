// Phase 7, step 3.5: every lesson played to the end. 11 topics x 5 ways of teaching = 55 journeys, from Shreyas's starter
// (docs/PHASE7_all_lessons_starter.mjs). Each one plays every step with wrong answers (WRONG, default 0.2), presses the
// scene's other buttons between the steps (POKE, default on), jumps between chapters, opens the help and comes back. A
// lesson that does not reach its end is a FAIL; nothing is skipped.
// It plays the steps through the lesson's dev hook (window.__learnifyxScene, dev builds only), so it needs the Vite dev
// server, not the built app. Not part of "all" and not on GitHub (too long there):
//   node tests/run.mjs lessons [--width=390] [--topics=40,41]
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { closeDb, db, student } from '../lib/users.mjs';
import { signInAs, watch } from '../e2e/lib.mjs';
import { SOLUTIONS as A_SOL } from '../../frontend/src/components/scene/approach/approach.solutions.mjs';
import { WRONG_MOVES, SOLUTIONS as D_SOL } from '../../frontend/src/components/scene/scene.solutions.mjs';

test.use({ baseURL: process.env.TEST_DEV_URL ?? process.env.PLAY_URL ?? 'http://127.0.0.1:5199' });
test.afterAll(closeDb);
const FILES = { 40: 'dbms_intro', 41: 'dbms_er', 42: 'dbms_sql', 43: 'dbms_normalization', 44: 'dbms_transactions', 45: 'ai_agents', 46: 'ai_search', 47: 'ai_informed', 48: 'ai_logic', 49: 'ai_bayes', 50: 'ai_ml' };
const read = (f) => JSON.parse(readFileSync(new URL(`../../backend/scripts/content/${f}`, import.meta.url), 'utf8')).topics[0];
const width = Number(process.env.WIDTH ?? 1366);
const only = process.env.TOPICS?.split(',').map(Number);
const FAST = Number(process.env.FAST ?? 12);
const POKE = (process.env.POKE ?? '1') !== '0';
const APPROACHES = (process.env.APPROACHES ?? 'discovery,worked_example,problem_first,story,recap_drill').split(',');

// The steps whose solution alone cannot follow their wrong move: the button that Steve names in his answer to it.
const UNDO = {
  'filter-3': [{ type: 'unfold', col: 'name' }], 'filter-4': [{ type: 'setThreshold', value: 50000 }],
  'agg-6': [{ type: 'toggleLeftJoin' }], 'agg-7': [{ type: 'group' }], 'order-6': [{ type: 'setSort', dir: 'desc' }], 'sets-3': [{ type: 'flip' }],
  'srch-map-1': [{ type: 'tapNode', node: 'G' }], 'srch-map-4': [{ type: 'tapNode', node: 'G' }],
  'logic-3': [{ type: 'setTool', tool: 'color' }, { type: 'tapObject', id: 'c' }],
};

for (const [id, key] of Object.entries(FILES)) for (const approach of APPROACHES) {
  if (only && !only.includes(Number(id))) continue;
  test(`lesson ${id} ${key} ${approach} ${width}`, async ({ browser }) => {
    test.setTimeout(Number(process.env.LIMIT ?? 600000)); let seed = Number(process.env.SEED ?? 1) * 7919 + Number(id) * 31 + approach.length; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }; const JUMP = Number(process.env.JUMP ?? 0.35); const RELOAD = Number(process.env.RELOAD ?? 0); let jumps = 0; let reloads = 0; const tries = {}; const answered = new Set(); const taught = new Set(); let teach = 0; const TRAP = Number(process.env.TRAP ?? 0.5); const trap = {}; let back = null; const helps = []; const picks = {}; let helpJumped = false; const from = {};
    const scene = read(`ise4_${key}_scene.json`).scene; const more = read(`ise4_${key}_approaches.json`).approaches;
    const all = [...scene.chapters, ...Object.values(more.approaches).flatMap((a) => a.chapters)].flatMap((c) => c.missions);
    const mcs = Object.values(more.misconceptions ?? {}).flatMap((x) => x.lesson?.missions ?? []); const byId = new Map([...all, ...mcs].map((m) => [m.id, m])); const WRONG = Number(process.env.WRONG ?? 0.2); let detours = 0; let lastI = 0; let inDetour = ''; let helpWay = '';
    const pick = (chips, right) => { const bad = chips.filter((c) => c.id !== right); return bad.length && rnd() < WRONG ? bad[Math.floor(rnd() * bad.length)].id : right; };
    const u = await student();
    const ctx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 768 });
    // It presses as fast as the page can draw: after a slow round (1,000 people in the Bayes lesson) it waits, or the page would do nothing else.
    if (POKE) await ctx.addInitScript(() => { const real = window.setTimeout.bind(window); const round = () => { const t0 = performance.now(); const root = document.querySelector('[data-testid="scene-lesson"]');
      if (root && root.dataset.phase !== 'mission' && root.dataset.phase !== 'topic_end') for (const b of root.querySelectorAll('[data-scene-id]')) if (b.tagName === 'BUTTON' && !b.disabled && !b.dataset.testid) { b.click(); sessionStorage.setItem('pokes', String(Number(sessionStorage.getItem('pokes') ?? 0) + 1)); }
      requestAnimationFrame(() => real(round, Math.max(25, 4 * (performance.now() - t0)))); }; real(round, 25); });
    await ctx.addInitScript((k) => { const real = window.setTimeout; window.setTimeout = (f, ms = 0, ...a) => real(f, ms / k, ...a); }, FAST);
    const page = await ctx.newPage();
    const w = watch(page, { allow: [/ERR_TUNNEL/] });
    await signInAs(page, u);
    await page.goto(`/topics/${id}`);
    await expect(page.getByTestId('scene-lesson')).toBeVisible();
    const lesson = page.getByTestId('scene-lesson');
    if ((await lesson.getAttribute('data-approach')) !== approach) {
      await page.getByTestId('approach-switch').click();
      await page.getByTestId(`approach-item-${approach}`).click();
      await expect(lesson).toHaveAttribute('data-approach', approach);
    }
    const plan = approach === 'discovery' ? scene.chapters : more.approaches[approach].chapters; const n = plan.length;
    const key2 = `learnifyx.scene.u${u.id}.${id}${approach === 'discovery' ? '' : `.${approach}`}`; await expect.poll(() => page.evaluate((k) => !!localStorage.getItem(k), key2)).toBe(true);
    const rec = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key2);
    await page.evaluate((k) => { const p = JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify({ ...p, maxChapter: 9 })); }, key2); await page.reload(); await expect(lesson).toBeVisible();
    const whys = async (ids, where) => { const p = await rec(); for (const c of plan.filter((x) => ids.includes(x.id))) { expect(p.chapters, `${where}: ${c.id} is not in the record; ${seen.slice(-8).join(' > ')}`).toContain(c.id); for (const m of c.missions) if (m.why && p.done.includes(m.id)) expect([...answered], `${where}: the why of ${m.id} was skipped; ${seen.slice(-8).join(' > ')}`).toContain(m.id); } };
    const seen = []; if (process.env.VERB) { const p = seen.push.bind(seen); seen.push = (x) => { console.log(x); return p(x); }; } let last = ''; let same = 0;
    const t0 = Date.now(); const longest = { ms: 0, at: '' }; let turn = Date.now();
    for (let guard = 0; guard < 5000; guard += 1) {
      // Out of time is a FAIL that says where the lesson was, how many turns it took and what held it up.
      if (Date.now() - turn > longest.ms) { longest.ms = Date.now() - turn; longest.at = last; } turn = Date.now();
      if (Date.now() - t0 > Number(process.env.LIMIT ?? 600000) - 30000) throw new Error(`not finished in time: ${guard} turns, ${same} on this step, longest turn ${longest.ms} ms at ${longest.at}; now ${await lesson.evaluate((e) => JSON.stringify(e.dataset))}; ${seen.slice(-10).join(' > ')}`);
      const s = await lesson.evaluate((e) => ({ chapter: e.dataset.chapter, mission: e.dataset.mission, phase: e.dataset.phase, kind: e.dataset.stepKind, approach: e.dataset.approach, detour: e.dataset.detour }));
      const inHelp = await page.getByTestId('help-back').count() > 0;
      if (back && !inHelp) { // returned
        const now2 = await lesson.evaluate((e) => `${e.dataset.approach}/${e.dataset.chapter}/${e.dataset.mission}/${e.dataset.phase}`);
        expect(now2.split('/').slice(0, 3).join('/'), `back from help; ${seen.slice(-6).join(' > ')}`).toBe(back); back = null; last = ''; seen.push(`BACK(${now2})`); continue;
      }
      if (!inHelp) expect(s.approach, 'approach').toBe(approach);
      if (inHelp) {
        const now3 = `H:${s.chapter}/${s.mission}/${s.phase}`; if (now3 !== last) { seen.push(now3); last = now3; same = 0; expect(s.phase).not.toBe('topic_end'); }
        if (helpWay === 'button') { await page.getByTestId('help-back').click(); await expect(page.getByTestId('help-back')).toHaveCount(0); continue; }
        if (helpWay === 'browser') { await page.goBack(); await expect(page.getByTestId('help-back')).toHaveCount(0); continue; }
        if (helpWay === 'menu' && !helpJumped && n > 1) { helpJumped = true; const items = page.locator('[data-testid^="chapter-item-"]:not([disabled])'); await page.getByTestId('chapter-menu').click(); if (await items.count() > 1) await items.first().click(); else await page.keyboard.press('Escape'); await page.waitForTimeout(200); continue; }
        if (s.phase === 'chapter_end') { await expect(page.getByTestId('next-chapter')).toHaveCount(0); await page.getByTestId('help-back-end').click(); await expect(page.getByTestId('help-back')).toHaveCount(0); continue; }
      }
      if (!inHelp) { const k = plan.findIndex((c) => c.id === s.chapter); if (k >= 0) lastI = k; } if (s.detour && s.detour !== inDetour) detours += 1; inDetour = s.detour;
      const now = `${s.chapter}/${s.mission}/${s.phase}`;
      if (!inHelp && now !== last) { seen.push(now); last = now; same = 0; 
        if (s.phase === 'chapter_end') await whys([s.chapter], 'chapter end');
        if (s.phase === 'topic_end') { await whys(plan.map((c) => c.id), 'topic end'); break; }
        if (rnd() < RELOAD) { reloads += 1; seen.push('RELOAD'); await page.reload(); await expect(lesson).toBeVisible(); last = ''; continue; }
        if (n > 1 && rnd() < JUMP && jumps < 14) {
          const i = lastI; if (process.env.VERB) console.log('?', s.phase); const to = (i + 1 + Math.floor(rnd() * (n - 1))) % n;
          const before = await lesson.evaluate((e) => `${e.dataset.chapter}/${e.dataset.mission}/${e.dataset.phase}`);
          await page.getByTestId('chapter-menu').click(); await page.getByTestId(`chapter-item-${to}`).click(); await expect(lesson).toHaveAttribute('data-chapter', plan[to].id);
          jumps += 1; from[before.split('/')[2]] = (from[before.split('/')[2]] ?? 0) + 1; seen.push(`JUMP(${before} -> ${plan[to].id})`); last = '';
        }
        await page.waitForTimeout(60); continue; } same += 1;
      expect(same, `stuck at ${now}; ${seen.slice(-4).join(' > ')}`).toBeLessThan(400);
      if (s.phase === 'topic_end' && !inHelp) break;
      // The page may take the button away between the look and the press (the last question of a drill): never wait for it without an end.
      const click = async (sel) => { const b = page.locator(sel).first(); if (await b.count() && await b.isEnabled({ timeout: 1000 }).catch(() => false)) { await b.click({ timeout: 3000 }).catch(() => {}); return true; } return false; };
      if (s.phase === 'chapter_end') { await click('[data-testid="next-chapter"]'); await page.waitForTimeout(80); continue; }
      const m = byId.get(s.mission);
      if (s.phase === 'why') { if (!inHelp) answered.add(s.mission); await click(`[data-testid="predict-chip-why-${pick(m.why.chips, m.why.answer)}"]`); await page.waitForTimeout(80); continue; }
      if (s.phase === 'mission') {
        if (process.env.TEACH && !taught.has(s.mission) && !(await page.getByTestId('predict-veil').count())) { taught.add(s.mission); if (rnd() < Number(process.env.TEACH) && await click('[data-testid="predict-chip-teach"]')) { seen.push('TEACH'); teach += 1; const wait = Math.floor(rnd() * 500); await page.waitForTimeout(wait); if (rnd() < 0.5 && n > 1) { const i = lastI; const to = (i + 1) % n; await page.getByTestId('chapter-menu').click(); await page.getByTestId(`chapter-item-${to}`).click(); await expect(lesson).toHaveAttribute('data-chapter', plan[to].id); seen.push(`TJUMP(${s.mission} -> ${plan[to].id})`); jumps += 1; last = ''; } continue; } }
        if (s.kind === 'worked') { if (!(await click('[data-testid="worked-your-turn"]'))) await click('[data-testid="worked-next"]'); await page.waitForTimeout(40); continue; }
        if (s.kind === 'panels') { if (!(await click('[data-testid="panel-start"]'))) await click('[data-testid="panel-next"]'); await page.waitForTimeout(60); continue; }
        if (s.kind === 'summary') { if (!(await click('[data-testid="summary-done"]'))) await click('[data-testid="summary-next"]'); await page.waitForTimeout(60); continue; }
        if (s.kind === 'drill') {
          if (await click('[data-testid="drill-finish"]')) { await page.waitForTimeout(60); continue; }
          const qid = await page.getByTestId('drill-card').getAttribute('data-question', { timeout: 1000 }).catch(() => null);
          const q = m.questions.find((x) => x.id === qid);
          if (q) await click(`[data-testid="drill-chip-${q.answer}"]`);
          await page.waitForTimeout(60); continue;
        }
        if (await page.getByTestId('predict-veil').count()) { await click(`[data-testid="predict-chip-${pick(m.predict.chips, m.predict.answer)}"]`); await page.waitForTimeout(80); continue; }
        const choices = await page.locator('[data-testid^="predict-chip-choice-"]').evaluateAll((els) => els.map((e) => e.dataset.testid.slice('predict-chip-choice-'.length)));
        if (choices.length) {
          const can = choices.filter((c) => c !== 'topic'); const c = can[Math.floor(rnd() * can.length)]; picks[c] = (picks[c] ?? 0) + 1; seen.push(`PICK(${c} of ${choices})`); trap[s.mission] = 99;
          if (inHelp) expect(choices, 'inside help').toEqual(expect.not.arrayContaining(['simpler', 'other']));
          const idx = lastI; await page.getByTestId(`predict-chip-choice-${c}`).click();
          if (c === 'simpler' || c === 'other') {
            back = `${approach}/${s.chapter}/${s.mission}`; helpWay = ['button', 'browser', 'end', 'menu'][Math.floor(rnd() * 4)]; helpJumped = false; await expect(page.getByTestId('help-back')).toBeVisible();
            const h = await lesson.evaluate((e) => ({ a: e.dataset.approach, c: e.dataset.chapter })); const hp = h.a === 'discovery' ? scene.chapters : more.approaches[h.a].chapters;
            expect(hp.findIndex((x) => x.id === h.c), `help for ${s.chapter} opened ${h.c}`).toBe(idx); if (c === 'simpler') expect(h.a).toBe('worked_example'); helps.push(`${s.chapter}->${h.c} ${helpWay}`); last = '';
          }
          await page.waitForTimeout(100); continue;
        }
        const wrongs = WRONG_MOVES[s.mission] ?? WRONG_MOVES[m.from]; if (trap[s.mission] === undefined) trap[s.mission] = wrongs && !s.detour && !new RegExp(process.env.SKIP ?? "^$").test(s.mission) && rnd() < TRAP ? 0 : 99;
        if (trap[s.mission] < 9 && !s.detour) { trap[s.mission] += 1; same = 0; for (const a of wrongs) await page.evaluate((x) => window.__learnifyxScene?.dispatch(x), a); for (let i = 0; i < 12; i += 1) { await page.waitForTimeout(100); if (await page.locator('[data-testid^="predict-chip-choice-"]').count()) break; } continue; }
        const sol = A_SOL[s.mission] ?? D_SOL[m.from] ?? D_SOL[s.mission];
        expect(sol, `no solution for ${s.mission}`).toBeTruthy();
        if (same % 120 === 81 && wrongs && trap[s.mission] >= 1 && !(UNDO[s.mission] ?? UNDO[m.from])) { for (const a of wrongs) await page.evaluate((x) => window.__learnifyxScene?.dispatch(x), a); } // a wrong toggle is taken back
        if (same % 40 === 1) {
          // After the wrong move: first do what Steve asks for ("Put the bar back on 50,000"). Every other try, because most of these are switches.
          const undo = trap[s.mission] >= 1 && (UNDO[s.mission] ?? UNDO[m.from]);
          if (undo) { tries[s.mission] = (tries[s.mission] ?? 0) + 1; if (tries[s.mission] % 2) for (const a of undo) { await page.evaluate((x) => window.__learnifyxScene?.dispatch(x), a); await page.waitForTimeout(90); } }
          for (const a of sol) { await page.evaluate((x) => window.__learnifyxScene?.dispatch(x), a); await page.waitForTimeout(90); }
        }
      }
      await page.waitForTimeout(60);
    }
    expect(last, seen.slice(-12).join(' > ')).toMatch(/topic_end$/);
    await expect(page.getByTestId('topic-end')).toBeVisible();
    const end = await rec(); const free = new Set(plan.flatMap((c) => c.missions).filter((m) => m.kind === 'panels' || m.kind === 'summary').map((m) => m.id));
    expect(new Set(end.done).size).toBe(end.done.length); expect(end.xp).toBe(10 * end.done.filter((m) => !free.has(m)).length); expect(new Set(end.concepts.map((c) => c.chapter + c.label)).size).toBe(end.concepts.length);
    await page.reload(); await expect(page.getByTestId('topic-end')).toBeVisible();
    const [rows] = await db().execute("SELECT mission_id, chapter_id, outcome, approach, wrong_moves, hints, duration_ms FROM mission_events WHERE user_id = ? AND topic_id = ?", [u.id, id]);
    const whole = rows.filter((r) => r.outcome === 'completed').map((r) => JSON.stringify(r)); // a step played again has another time; one that is saved twice is the same in everything
    expect(whole.filter((r, i) => whole.indexOf(r) !== i), 'saved twice for one time played').toEqual([]);
    const done = new Set(rows.filter((r) => r.outcome === 'completed').map((r) => r.mission_id));
    const played = new Set(seen.map((x) => x.split('/')[1]));
    const missing = [...played].filter((x) => !done.has(x));
    const twice = rows.filter((r) => r.outcome === 'completed').length - done.size; console.log(`${id} ${approach}: ${jumps} jumps ${JSON.stringify(from)}, ${reloads} refreshes, ${teach} theory asked, ${detours} mini-lessons, picks ${JSON.stringify(picks)}, help [${helps.join('; ')}], played and saved again ${twice}; ${played.size} steps, ${done.size} saved${missing.length ? `, not saved: ${missing.join(',')}` : ''}; wrong moves ${rows.reduce((n, r) => n + r.wrong_moves, 0)}`);
    if (POKE) console.log('pokes', await page.evaluate(() => sessionStorage.getItem('pokes')));
    w.check();
    await ctx.close();
  });
}
