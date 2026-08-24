import puppeteer from 'puppeteer-core';

(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  
  const page = await browser.newPage();
  
  const consoleLogs = [];
  page.on('console', msg => consoleLogs.push(msg.text()));

  try {
    console.log('🚀 Starting E2E Recommendation Verification Flow...');

    // 1. Log in as student
    await page.goto('http://localhost:5173/login');
    await page.type('input[type="email"]', 'student@learnifyx.com');
    await page.type('input[type="password"]', 'Student@123');
    await page.click('button[type="submit"]');
    
    await page.waitForNavigation({ waitUntil: 'networkidle0' });
    console.log('  ✅ Logged in. URL:', page.url());

    // 2. Wait for Recommendations to load
    await page.waitForSelector('h3', { timeout: 5000 });
    
    const dismissButtons = await page.$$('button[aria-label="Dismiss recommendation"]');
    if (dismissButtons.length > 0) {
      console.log('  ✅ Found ' + dismissButtons.length + ' recommendations with dismiss buttons.');
      
      const beforeCount = dismissButtons.length;
      
      await page.evaluate(el => el.click(), dismissButtons[0]);
      await new Promise(r => setTimeout(r, 1000));
      
      const dismissButtonsAfter = await page.$$('button[aria-label="Dismiss recommendation"]');
      console.log('  ✅ After dismiss click, found ' + dismissButtonsAfter.length + ' recommendations.');
      
      if (dismissButtonsAfter.length === beforeCount - 1) {
        console.log('  ✅ Dismiss click successfully removed the item from UI.');
      } else {
        throw new Error('Dismiss button did not remove item from UI.');
      }
    } else {
      console.log('  ❌ No recommendations found to dismiss. Did the UI render them?');
      throw new Error('No dismiss buttons found');
    }

    console.log('\n═══════════════════════════════════════');
    console.log('  🎉 E2E RECOMMENDATION VERIFICATION COMPLETE');
    console.log('═══════════════════════════════════════\n');

  } catch (error) {
    console.error('\n❌ E2E FLOW FAILED:', error);
    console.error('Browser Console Logs:\n', consoleLogs.join('\n'));
    process.exit(1);
  } finally {
    await browser.close();
  }
})();
