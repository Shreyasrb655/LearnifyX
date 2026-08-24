import puppeteer from 'puppeteer-core';

(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox']
  });
  const page = await browser.newPage();
  
  try {
    console.log('Logging in...');
    await page.goto('http://localhost:5173/login');
    await page.type('input[type="email"]', 'student@learnifyx.com');
    await page.type('input[type="password"]', 'Student@123');
    await page.click('button[type="submit"]');
    await page.waitForFunction('window.location.pathname === "/dashboard"');
    
    // Simulate Backend down
    console.log('Simulating backend down via network interception...');
    await page.setRequestInterception(true);
    page.on('request', request => {
      if (request.url().includes('/api/subjects') || request.url().includes('/api/dashboard')) {
        request.abort();
      } else {
        request.continue();
      }
    });
    
    console.log('Navigating to subjects page...');
    await page.goto('http://localhost:5173/subjects');
    await new Promise(r => setTimeout(r, 2000));
    
    let errText = await page.evaluate(() => document.body.innerText);
    console.log(errText.includes('Try Again') ? '✅ Found Try Again button' : '❌ Missing Try Again button');
    console.log(errText.includes('Error Loading Subjects') || errText.includes('Failed to load') ? '✅ Found Error Message' : '❌ Missing Error Message');
    
    if (!errText.includes('Try Again')) throw new Error('Error UI did not render');
    
    // Simulate Backend Recovery
    console.log('Simulating backend recovery...');
    page.removeAllListeners('request');
    page.on('request', request => request.continue());
    
    console.log('Clicking Try Again...');
    const retryBtns = await page.$$('button');
    for (const btn of retryBtns) {
      const txt = await page.evaluate(el => el.textContent, btn);
      if (txt.includes('Try Again')) {
        await page.evaluate(el => el.click(), btn);
        break;
      }
    }
    await new Promise(r => setTimeout(r, 2000));
    
    const recoveredText = await page.evaluate(() => document.body.innerText);
    console.log(recoveredText.includes('My Subjects') && !recoveredText.includes('Try Again') ? '✅ Recovery successful, loaded subjects' : '❌ Recovery failed');
    
  } finally {
    await browser.close();
  }
})();
