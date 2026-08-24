import puppeteer from 'puppeteer-core';
(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox']
  });
  const page = await browser.newPage();
  
  await page.goto('http://localhost:5173/login');
  let bgColor = await page.evaluate(() => window.getComputedStyle(document.body).backgroundColor);
  console.log('Light mode body bg:', bgColor);

  console.log('Toggling dark mode...');
  // Find a theme toggle button or just emulate media feature
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  
  // Since we rely on ThemeContext storing in localStorage and applying class...
  await page.evaluate(() => {
    localStorage.setItem('theme', 'dark');
    document.documentElement.classList.add('dark');
  });
  
  bgColor = await page.evaluate(() => window.getComputedStyle(document.body).backgroundColor);
  console.log('Dark mode body bg:', bgColor);
  
  await browser.close();
})();
