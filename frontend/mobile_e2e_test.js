import puppeteer from 'puppeteer-core';

(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  
  try {
    const page = await browser.newPage();
    
    // Force mobile viewport
    await page.setViewport({ width: 375, height: 812, isMobile: true, hasTouch: true });
    
    console.log('📱 Starting Mobile E2E Layout Test (375x812)...');

    // 1. Login
    await page.goto('http://localhost:5173/login');
    await page.type('input[type="email"]', 'student@learnifyx.com');
    await page.type('input[type="password"]', 'Student@123');
    await page.click('button[type="submit"]');
    await page.waitForFunction('window.location.pathname === "/dashboard"');
    await new Promise(r => setTimeout(r, 1000));
    
    // Check horizontal overflow function
    const checkOverflow = async (stepName) => {
      const hasOverflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth > window.innerWidth;
      });
      console.log(`  - ${stepName} layout check: ${hasOverflow ? '❌ OVERFLOW DETECTED' : '✅ No overflow'}`);
      if (hasOverflow) throw new Error(`Mobile layout broken (horizontal overflow) on ${stepName}`);
    };

    await checkOverflow('Dashboard');

    await page.goto('http://localhost:5173/subjects');
    await new Promise(r => setTimeout(r, 1000));
    await checkOverflow('Subjects Page');

    // Click first subject
    await page.waitForSelector('a[href^="/subjects/"]');
    const subjectLinks = await page.$$('a[href^="/subjects/"]');
    await page.evaluate(el => el.click(), subjectLinks[0]);
    await new Promise(r => setTimeout(r, 1000));
    await checkOverflow('Subject Detail Page');

    // Click first topic
    await page.waitForSelector('a[href^="/topics/"]');
    const topicLinks = await page.$$('a[href^="/topics/"]');
    await page.evaluate(el => el.click(), topicLinks[0]);
    await new Promise(r => setTimeout(r, 1000));
    await checkOverflow('Topic Detail Page');

    // Click Start Quiz
    const quizLinks = await page.$$('a[href^="/quizzes/"]');
    if (quizLinks.length > 0) {
      await page.evaluate(el => el.click(), quizLinks[0]);
      await new Promise(r => setTimeout(r, 1000));
      await checkOverflow('Quiz Pre-start Page');

      // Click Start Quiz button inside the quiz page
      const startBtns = await page.$$('button');
      // Find button that contains "Start Quiz"
      for (const btn of startBtns) {
        const text = await page.evaluate(el => el.textContent, btn);
        if (text.includes('Start Quiz')) {
          await page.evaluate(el => el.click(), btn);
          await new Promise(r => setTimeout(r, 1000));
          await checkOverflow('Active Quiz Interface');
          break;
        }
      }

      // Now click through the quiz to submit it and check results page!
      for (let i = 0; i < 20; i++) {
         const buttons = await page.$$('button');
         let nextBtn = null;
         let btnText = '';
         for (const btn of buttons) {
           const text = await page.evaluate(el => el.textContent, btn);
           if (text.includes('Next') || text.includes('Submit Quiz')) {
             nextBtn = btn;
             btnText = text;
             break;
           }
         }
         if (!nextBtn) break;
         
         // Pick an option
         const options = await page.$$('div.flex.items-center.p-4.rounded-xl.border-2');
         if (options.length > 0) {
           await page.evaluate(el => el.click(), options[0]);
         }
         
         await page.evaluate(el => el.click(), nextBtn);
         await new Promise(r => setTimeout(r, 500));
         
         if (btnText.includes('Submit Quiz')) {
           // Wait for modal
           await new Promise(r => setTimeout(r, 500));
           const confirmBtns = await page.$$('button');
           for (const btn of confirmBtns) {
             const t = await page.evaluate(el => el.textContent, btn);
             if (t.includes('Confirm Submit')) {
               await page.evaluate(el => el.click(), btn);
               await page.waitForNavigation({ waitUntil: 'networkidle0' }).catch(() => {});
               await checkOverflow('Quiz Result Page');
               break;
             }
           }
           break;
         }
      }
    }

    // Finally, go to Progress page directly
    await page.goto('http://localhost:5173/progress');
    await new Promise(r => setTimeout(r, 1500));
    await checkOverflow('Progress Page');

    console.log('✅ Mobile layout testing passed without horizontal overflows!');
  } catch (error) {
    console.error('❌ FAILED:', error.message);
    process.exit(1);
  } finally {
    await browser.close();
  }
})();
