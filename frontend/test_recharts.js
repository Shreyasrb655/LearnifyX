import puppeteer from 'puppeteer-core';

(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox']
  });
  const page = await browser.newPage();
  
  try {
    await page.goto('http://localhost:5173/login');
    await page.type('input[type="email"]', 'student@learnifyx.com');
    await page.type('input[type="password"]', 'Student@123');
    await page.click('button[type="submit"]');
    await page.waitForFunction('window.location.pathname === "/dashboard"');
    await new Promise(r => setTimeout(r, 2000));
    
    // Light mode check
    let lightTickColor = await page.evaluate(() => {
      const tick = document.querySelector('.recharts-cartesian-axis-tick-value');
      return tick ? window.getComputedStyle(tick).fill : null;
    });
    console.log('Light Mode tick color:', lightTickColor);
    
    // Toggle dark mode
    await page.evaluate(() => {
      localStorage.setItem('theme', 'dark');
      document.documentElement.classList.add('dark');
    });
    await new Promise(r => setTimeout(r, 1000));
    
    // Dark mode check
    let darkTickColor = await page.evaluate(() => {
      const tick = document.querySelector('.recharts-cartesian-axis-tick-value');
      return tick ? window.getComputedStyle(tick).fill : null;
    });
    console.log('Dark Mode tick color:', darkTickColor);

  } finally {
    await browser.close();
  }
})();
