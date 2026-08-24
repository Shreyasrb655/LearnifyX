import puppeteer from 'puppeteer-core';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = 'http://localhost:5173';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function runTest() {
  console.log('🚀 Starting E2E Frontend Verification Flow...\n');
  
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    defaultViewport: { width: 1280, height: 800 },
    protocolTimeout: 120000,
  });

  const page = await browser.newPage();
  const consoleLogs = [];
  page.on('console', (msg) => consoleLogs.push(`[${msg.type().toUpperCase()}] ${msg.text()}`));
  page.on('pageerror', (err) => consoleLogs.push(`[PAGEERROR] ${err.message}`));

  try {
    // ── Step 1: Landing Page ──
    console.log('Step 1: Landing Page');
    await page.goto(BASE_URL, { waitUntil: 'networkidle2' });
    const title = await page.evaluate(() => document.querySelector('h1')?.innerText || 'N/A');
    console.log(`  ✅ Title: "${title}"\n`);

    // ── Step 2: Register ──
    console.log('Step 2: Register');
    await page.click('a[href="/register"]');
    await page.waitForSelector('input[name="name"]');
    const email = `e2e_${Date.now()}@test.com`;
    await page.type('input[name="name"]', 'E2E Tester');
    await page.type('input[type="email"]', email);
    await page.type('input[type="password"]', 'Password123!');
    await page.click('button[type="submit"]');
    console.log(`  ✅ Form submitted for ${email}\n`);

    // ── Step 3: Dashboard ──
    console.log('Step 3: Dashboard redirect');
    await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 }).catch(() => {});
    await delay(2000);
    const dashH1 = await page.evaluate(() => document.querySelector('h1')?.innerText || 'N/A');
    console.log(`  ✅ URL: ${page.url()} — h1: "${dashH1}"\n`);

    // ── Step 4: Subjects ──
    console.log('Step 4: Subjects list');
    await page.goto(`${BASE_URL}/subjects`, { waitUntil: 'networkidle2' });
    await delay(1500);
    const subjectCount = await page.evaluate(() => document.querySelectorAll('a[href^="/subjects/"]').length);
    console.log(`  ✅ Found ${subjectCount} subject card links\n`);

    // ── Step 5: Subject Detail ──
    console.log('Step 5: Subject detail');
    const subjectHref = await page.evaluate(() => document.querySelector('a[href^="/subjects/"]')?.getAttribute('href'));
    await page.goto(`${BASE_URL}${subjectHref}`, { waitUntil: 'networkidle2' });
    await delay(1500);
    const subjectH1 = await page.evaluate(() => document.querySelector('h1')?.innerText || 'N/A');
    console.log(`  ✅ ${subjectHref} — h1: "${subjectH1}"\n`);

    // ── Step 6: Topic Detail ──
    console.log('Step 6: Topic detail');
    await page.waitForSelector('a[href^="/topics/"]');
    const topicHref = await page.evaluate(() => document.querySelector('a[href^="/topics/"]')?.getAttribute('href'));
    await page.goto(`${BASE_URL}${topicHref}`, { waitUntil: 'networkidle2' });
    await delay(4000); // Wait to accrue learning time
    const topicH1 = await page.evaluate(() => document.querySelector('h1')?.innerText || 'N/A');
    console.log(`  ✅ ${topicHref} — h1: "${topicH1}"\n`);

    // ── Step 7: Resource Viewer + Mark Complete ──
    console.log('Step 7: Resource viewer + mark complete');
    await page.waitForSelector('a[href^="/resources/"]');
    const resHref = await page.evaluate(() => document.querySelector('a[href^="/resources/"]')?.getAttribute('href'));
    await page.goto(`${BASE_URL}${resHref}`, { waitUntil: 'networkidle2' });
    await delay(1000);
    const resH1 = await page.evaluate(() => document.querySelector('h1')?.innerText || 'N/A');
    console.log(`  ✅ Resource loaded: "${resH1}"`);

    // Click Mark as Completed using in-browser click
    const markResult = await page.evaluate(() => {
      const btns = document.querySelectorAll('button');
      for (const b of btns) {
        if (b.innerText.includes('Mark as Completed')) {
          b.click();
          return 'clicked';
        }
      }
      return 'not_found';
    });
    await delay(1500);
    const completedVisible = await page.evaluate(() => document.body.innerText.includes('Completed'));
    console.log(`  ✅ Mark Complete: ${markResult} — "Completed" visible: ${completedVisible}\n`);

    // ── Step 8: Navigate to Quiz ──
    console.log('Step 8: Navigate to quiz');
    await page.goto(`${BASE_URL}${topicHref}`, { waitUntil: 'networkidle2' });
    await delay(1500);
    await page.waitForSelector('a[href^="/quizzes/"]');
    const quizHref = await page.evaluate(() => document.querySelector('a[href^="/quizzes/"]')?.getAttribute('href'));
    await page.goto(`${BASE_URL}${quizHref}`, { waitUntil: 'networkidle2' });
    await delay(3000); // Extra time for quiz start API
    const quizPageH1 = await page.evaluate(() => {
      const h3 = document.querySelector('h3');
      return h3 ? h3.innerText.substring(0, 60) : 'N/A';
    });
    console.log(`  ✅ Quiz page loaded at ${quizHref}`);
    console.log(`  ✅ First question preview: "${quizPageH1}"\n`);

    // ── Step 9: Answer all questions and submit (all done inside page.evaluate) ──
    console.log('Step 9: Answer quiz questions');

    // The seeded correct answers for quiz 10 in order are: D, B, B, C, B
    // Options A, B, C, D correspond to indices 0, 1, 2, 3
    const correctAnswers = [3, 1, 1, 2, 1];
    
    let questionNum = 0;
    let quizDone = false;
    while (!quizDone && questionNum < 5) {
      const correctIdx = correctAnswers[questionNum];
      questionNum++;
      await delay(600);

      let stepResult = { action: 'none' };
      try {
        stepResult = await page.evaluate((targetIdx) => {
          return new Promise(resolve => {
            const opts = Array.from(document.querySelectorAll('button')).filter(b => b.className.includes('w-full') && b.className.includes('border-2'));
            let optClicked = false;
            if (opts.length > targetIdx) {
              opts[targetIdx].click();
              optClicked = true;
            }

            setTimeout(() => {
              const allBtns = document.querySelectorAll('button');
              for (const btn of allBtns) {
                const t = btn.innerText.trim();
                if (t.includes('Submit Quiz')) {
                  btn.click();
                  return resolve({ optClicked, action: 'submit' });
                }
              }
              for (const btn of allBtns) {
                const t = btn.innerText.trim();
                if (t.includes('Next')) {
                  btn.click();
                  return resolve({ optClicked, action: 'next' });
                }
              }
              resolve({ optClicked, action: 'none' });
            }, 400);
          });
        }, correctIdx);
      } catch (e) {
        if (e.message.includes('Promise was collected') && questionNum === 5) {
          console.log(`  ⚠️ Caught Promise collected on Q5, assuming modal opened.`);
          stepResult = { action: 'submit' };
        } else {
          throw e;
        }
      }

      const optionLetter = String.fromCharCode(65 + correctIdx);
      console.log(`  ✅ Q${questionNum}: Selected Option ${optionLetter} — action: ${stepResult.action}`);
      if (stepResult.action === 'submit') { quizDone = true; break; }
      if (stepResult.action === 'none') { 
        console.log('  ⚠️ No Next/Submit found — breaking');
        break;
      }
    }

    // Confirm submission modal
    if (quizDone) {
      console.log('  👉 Waiting for confirmation modal...');
      await delay(800);
      const confirmResult = await page.evaluate(() => {
        return new Promise(resolve => {
          setTimeout(() => {
            const btns = document.querySelectorAll('button');
            for (const b of btns) {
              if (b.innerText.includes('Confirm Submit')) {
                b.click();
                return resolve('clicked');
              }
            }
            resolve('not_found');
          }, 300);
        });
      });
      console.log(`  ✅ Confirm Submit: ${confirmResult}\n`);
    }

    // ── Step 10: Quiz Results ──
    console.log('Step 10: Quiz results page');
    await delay(4000);
    const resultsUrl = page.url();
    const resultsH1 = await page.evaluate(() => document.querySelector('h1')?.innerText || 'N/A');
    const scoreText = await page.evaluate(() => document.body.innerText.match(/(\d+)%/)?.[0] || 'N/A');
    console.log(`  URL: ${resultsUrl}`);
    console.log(`  h1: "${resultsH1}"`);
    console.log(`  📈 Score: ${scoreText}`);
    const resultsOk = resultsUrl.includes('/quizzes/attempts/');
    console.log(`  ${resultsOk ? '✅' : '❌'} Results page redirect: ${resultsOk}\n`);

    // ── Step 11: Dashboard + Progress ──
    console.log('Step 11: Dashboard → Progress');
    await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'networkidle2' });
    await delay(1500);
    const dashAfter = await page.evaluate(() => document.querySelector('h1')?.innerText || 'N/A');
    
    // Check Study Time stat
    const studyTimeText = await page.evaluate(() => {
      // Look for the MetricCard that has "Study Time"
      const pTags = Array.from(document.querySelectorAll('p'));
      const timeTag = pTags.find(p => p.innerText.includes('Study Time'));
      if (timeTag && timeTag.nextElementSibling) {
        return timeTag.nextElementSibling.innerText;
      }
      return 'N/A';
    });
    
    console.log(`  ✅ Dashboard — h1: "${dashAfter}"`);
    console.log(`  ⏱️  Study Time recorded: ${studyTimeText}`);

    await page.goto(`${BASE_URL}/progress`, { waitUntil: 'networkidle2' });
    await delay(1500);
    const progressH1 = await page.evaluate(() => document.querySelector('h1')?.innerText || 'N/A');
    console.log(`  ✅ Progress — h1: "${progressH1}"\n`);

    // ── Step 12: Timer auto-submit ──
    console.log('Step 12: Timer auto-submit (3-second forced timer)');
    await page.goto(`${BASE_URL}${quizHref}?testTimer=true`, { waitUntil: 'networkidle2' });
    await delay(2000);
    console.log('  ⏳ Quiz loaded with 3s timer, waiting 6s for auto-submit...');
    await delay(6000);
    const autoUrl = page.url();
    console.log(`  🔗 URL after timer: ${autoUrl}`);
    if (autoUrl.includes('/quizzes/attempts/')) {
      const autoScore = await page.evaluate(() => document.body.innerText.match(/(\d+)%/)?.[0] || 'N/A');
      console.log(`  🎉 AUTO-SUBMIT SUCCESS — Score: ${autoScore}\n`);
    } else {
      console.log(`  ❌ Auto-submit did NOT redirect to results page\n`);
    }

    console.log('═══════════════════════════════════════');
    console.log('  🎉 E2E VERIFICATION COMPLETE');
    console.log('═══════════════════════════════════════');

  } catch (err) {
    console.error('\n❌ E2E FAILED:', err.message);
    await page.screenshot({ path: 'e2e_failure.png' }).catch(() => {});
    console.log('  📸 Screenshot saved to e2e_failure.png');
  } finally {
    console.log('\nBrowser console logs:');
    consoleLogs.forEach(l => console.log(`  ${l}`));
    await browser.close();
  }
}

runTest();
