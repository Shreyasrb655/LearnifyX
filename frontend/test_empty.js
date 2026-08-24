import puppeteer from 'puppeteer-core';
(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox']
  });
  const page = await browser.newPage();
  
  await page.goto('http://localhost:5173/login');
  await page.type('input[type="email"]', 'student@learnifyx.com');
  await page.type('input[type="password"]', 'Student@123');
  await page.click('button[type="submit"]');
  await page.waitForFunction('window.location.pathname === "/dashboard"');
  
  // Go to the empty topic
  await page.goto('http://localhost:5173/topics/29');
  await new Promise(r => setTimeout(r, 1000));
  
  const text = await page.evaluate(() => document.body.innerText);
  console.log(text.includes('No resources available.') ? '✅ Found empty resources state' : '❌ Missing empty resources state');
  console.log(text.includes('No quizzes available.') ? '✅ Found empty quizzes state' : '❌ Missing empty quizzes state');
  
  await browser.close();
})();
