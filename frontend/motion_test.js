import puppeteer from 'puppeteer-core';
(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox']
  });
  const page = await browser.newPage();
  
  console.log('Testing without reduced-motion...');
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  await page.goto('http://localhost:5173/login');
  let duration = await page.evaluate(() => {
    const btn = document.querySelector('button[type="submit"]');
    return window.getComputedStyle(btn).transitionDuration;
  });
  console.log('Normal transition duration:', duration);

  console.log('Testing with prefers-reduced-motion: reduce...');
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.goto('http://localhost:5173/login');
  duration = await page.evaluate(() => {
    const btn = document.querySelector('button[type="submit"]');
    return window.getComputedStyle(btn).transitionDuration;
  });
  console.log('Reduced transition duration:', duration);
  
  if (duration !== '0.00001s') {
    console.error('❌ prefers-reduced-motion is NOT being respected! Expected 0.00001s, got ' + duration);
    process.exit(1);
  }
  console.log('✅ prefers-reduced-motion is properly respected!');
  await browser.close();
})();
