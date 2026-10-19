import puppeteer from 'puppeteer';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const screenshotsDir = path.join(__dirname, 'screenshots');
if (!fs.existsSync(screenshotsDir)) {
  fs.mkdirSync(screenshotsDir);
}

async function run() {
  const browser = await puppeteer.launch({ headless: true, defaultViewport: { width: 1280, height: 800 } });
  const page = await browser.newPage();
  
  try {
    console.log('Logging in as student@learnifyx.com...');
    await page.goto('http://localhost:5173/login');
    await page.type('input[type="email"]', 'student@learnifyx.com');
    await page.type('input[type="password"]', 'Student@123');
    await page.evaluate(() => document.querySelector('button[type="submit"]').click());
    
    await page.waitForNavigation({ waitUntil: 'networkidle0' }).catch(() => {});
    await page.waitForSelector('nav', { timeout: 10000 });
    
    console.log('Navigating to Subjects...');
    await page.goto('http://localhost:5173/subjects', { waitUntil: 'networkidle0' });
    
    console.log('Clicking the filter dropdown...');
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const filterBtn = btns.find(b => b.textContent.includes('All Subjects'));
      if (filterBtn) filterBtn.click();
    });
    
    // wait for dropdown to open
    await new Promise(r => setTimeout(r, 500));
    
    console.log('Clicking "Completed"...');
    await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const completedBtn = btns.find(b => b.textContent.trim() === 'Completed');
      if (completedBtn) completedBtn.click();
    });
    
    // wait for filter to apply
    await new Promise(r => setTimeout(r, 500));
    
    console.log('Taking screenshot...');
    await page.screenshot({ path: path.join(screenshotsDir, 'subjects_completed.png') });
    console.log('Done!');
  } catch (error) {
    console.error('Puppeteer test failed:', error);
  } finally {
    await browser.close();
  }
}
run();
