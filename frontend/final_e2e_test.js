import puppeteer from 'puppeteer-core';

(async () => {
  console.log('--- PHASE 7: FINAL E2E WORKFLOW TEST ---\n');
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  
  const page = await browser.newPage();
  page.on('console', msg => {
    if (msg.type() === 'error') console.log(`[Browser Error]: ${msg.text()}`);
  });

  const timestamp = Date.now();
  const email = `final_student_${timestamp}@learnifyx.com`;
  const password = 'Student@123';

  try {
    // 1. Register
    console.log(`1. Registering new user: ${email}`);
    await page.goto('http://localhost:5173/register');
    await page.waitForSelector('input[type="text"]');
    await page.type('input[type="text"]', 'Final Student');
    await page.type('input[type="email"]', email);
    await page.type('input[type="password"]', password);
    await page.click('button[type="submit"]');
    
    // After register, it navigates to /dashboard
    await page.waitForFunction('window.location.pathname === "/dashboard"');
    console.log('✅ Registration successful, redirected to dashboard.');
    await new Promise(r => setTimeout(r, 2000)); // wait for animation/loading

    const initialStats = await page.evaluate(() => {
      const stats = Array.from(document.querySelectorAll('.text-2xl.font-bold'));
      return stats.map(el => el.textContent.trim());
    });
    console.log(`   Initial Stats: Score=${initialStats[1]}, Quizzes=${initialStats[2]}, Time=${initialStats[3]}`);

    // 2. Navigate to Subjects -> Topic -> Quiz
    console.log('\n2. Navigating to Subjects...');
    await page.goto('http://localhost:5173/subjects');
    await page.waitForFunction('window.location.pathname === "/subjects"');
    await new Promise(r => setTimeout(r, 1000));

    // Click first subject
    await page.waitForSelector('a[href^="/subjects/"]');
    await page.evaluate(() => {
      document.querySelector('a[href^="/subjects/"]').click();
    });
    await page.waitForFunction('window.location.pathname.startsWith("/subjects/")');
    console.log('✅ Entered Subject Page.');
    await new Promise(r => setTimeout(r, 1000));

    // Click first topic
    await page.waitForSelector('a[href^="/topics/"]');
    const topicUrl = await page.evaluate(() => {
      const el = document.querySelector('a[href^="/topics/"]');
      el.click();
      return el.getAttribute('href');
    });
    await page.waitForFunction('window.location.pathname.startsWith("/topics/")');
    console.log(`✅ Entered Topic Page (${topicUrl}).`);
    await new Promise(r => setTimeout(r, 2000));

    // 3. Take Quiz
    console.log('\n3. Starting Quiz...');
    await page.waitForSelector('a[href^="/quizzes/"]');
    await page.evaluate(() => {
      document.querySelector('a[href^="/quizzes/"]').click();
    });
    await page.waitForFunction('window.location.pathname.startsWith("/quizzes/")');
    await new Promise(r => setTimeout(r, 1000));

    console.log('   Answering quiz questions...');
    let hasNext = true;
    let questionCount = 0;
    while (hasNext) {
      questionCount++;
      // Select option A (first button inside the option list container)
      await page.waitForSelector('.space-y-3 button');
      const options = await page.$$('.space-y-3 button');
      if (options.length > 0) {
        await page.evaluate(el => el.click(), options[0]);
      }

      await new Promise(r => setTimeout(r, 500));

      // Click Next or Submit
      const nextBtn = await page.$('button.bg-brand-600');
      if (nextBtn) {
        await page.evaluate(el => el.click(), nextBtn);
        await new Promise(r => setTimeout(r, 500));
      } else {
        const submitBtn = await page.$('button.bg-green-600');
        if (submitBtn) {
          await page.evaluate(el => el.click(), submitBtn);
          hasNext = false;
        } else {
          console.log('Error: Could not find Next or Submit button!');
          break;
        }
      }
    }
    
    // Confirm submit modal
    await new Promise(r => setTimeout(r, 1000));
    console.log(`✅ Finished ${questionCount} questions. Submitting quiz...`);
    // Wait for the modal submit button to be visible
    await page.waitForSelector('button.bg-brand-600.text-white');
    // Click the confirm button in the modal
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button.bg-brand-600.text-white'));
      const confirmBtn = btns.find(b => b.textContent.includes('Confirm Submit'));
      if (confirmBtn) confirmBtn.click();
    });

    await page.waitForFunction('window.location.pathname.includes("/attempts/")');
    console.log('✅ Quiz submitted, landed on results page.');
    await new Promise(r => setTimeout(r, 2000));

    // 4. Verify Dashboard & Recommendations
    console.log('\n4. Returning to Dashboard to verify recommendations...');
    await page.goto('http://localhost:5173/dashboard');
    await page.waitForFunction('window.location.pathname === "/dashboard"');
    await new Promise(r => setTimeout(r, 2000));

    const finalStats = await page.evaluate(() => {
      const stats = Array.from(document.querySelectorAll('.text-2xl.font-bold'));
      return stats.map(el => el.textContent.trim());
    });
    console.log(`   Final Stats: Score=${finalStats[1]}, Quizzes=${finalStats[2]}, Time=${finalStats[3]}`);

    const recommendations = await page.evaluate(() => {
      const recs = Array.from(document.querySelectorAll('.flex.flex-col.p-4.rounded-xl'));
      return recs.map(rec => {
        const title = rec.querySelector('h3')?.textContent || 'Unknown Title';
        const reason = rec.querySelector('p.text-sm')?.textContent || 'Unknown Reason';
        return { title, reason };
      });
    });

    if (recommendations.length > 0) {
      console.log('✅ SUCCESS: Recommendations found on dashboard!');
      recommendations.forEach((r, i) => {
        console.log(`   - ${r.title} (${r.reason})`);
      });
    } else {
      console.log('❌ FAIL: No recommendations found on dashboard.');
    }

    console.log('\n--- VERIFICATION COMPLETE ---');

  } catch (err) {
    console.error('❌ Error during E2E test:', err);
  } finally {
    await browser.close();
  }
})();
