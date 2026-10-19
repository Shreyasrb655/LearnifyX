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
  
  page.on('console', msg => console.log('BROWSER LOG:', msg.text()));
  
  try {
    // 1. Zero data account
    console.log('Logging in as test_zero@learnifyx.com (zero data)...');
    await page.goto('http://localhost:5173/login');
    await page.type('input[type="email"]', 'test_zero@learnifyx.com');
    await page.type('input[type="password"]', 'Test@1234');
    await page.evaluate(() => document.querySelector('button[type="submit"]').click());
    
    await page.waitForNavigation({ waitUntil: 'networkidle0' }).catch(() => {});
    await page.waitForSelector('nav', { timeout: 10000 });
    
    console.log('Taking Dashboard screenshot for zero data...');
    await page.screenshot({ path: path.join(screenshotsDir, 'dashboard_empty.png') });
    
    // Logout
    await page.evaluate(() => {
      const logoutBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Sign Out'));
      if (logoutBtn) logoutBtn.click();
    });
    await page.waitForNavigation({ waitUntil: 'networkidle0' }).catch(() => {});

    // 2. Populated account
    console.log('Logging in as student@learnifyx.com (populated data)...');
    await page.goto('http://localhost:5173/login');
    await page.type('input[type="email"]', 'student@learnifyx.com');
    await page.type('input[type="password"]', 'Student@123');
    await page.evaluate(() => document.querySelector('button[type="submit"]').click());
    
    await page.waitForNavigation({ waitUntil: 'networkidle0' }).catch(() => {});
    await page.waitForSelector('nav', { timeout: 10000 });
    
    console.log('Taking Dashboard screenshot for populated data...');
    await page.screenshot({ path: path.join(screenshotsDir, 'dashboard.png') });
    
    console.log('Navigating to Progress...');
    await page.goto('http://localhost:5173/progress', { waitUntil: 'networkidle0' });
    await page.screenshot({ path: path.join(screenshotsDir, 'progress.png') });

    console.log('Screenshots saved successfully.');
  } catch (error) {
    console.error('Puppeteer test failed:', error);
  } finally {
    await browser.close();
  }
}
run();
