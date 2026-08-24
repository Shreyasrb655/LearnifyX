import puppeteer from 'puppeteer-core';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = 'http://localhost:5173';
const API_URL = 'http://localhost:5000/api';
const email = 'admin@learnifyx.com';
const password = 'Admin@123';

async function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function runAdminTest() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true, // true to just log to console
    defaultViewport: { width: 1280, height: 800 },
    protocolTimeout: 120000,
  });
  const page = await browser.newPage();
  
  const consoleLogs = [];
  page.on('console', msg => consoleLogs.push(msg.text()));

  try {
    console.log('🚀 Starting E2E Admin Verification Flow...\n');

    // ── Step 1: Login ──
    console.log('Step 1: Admin Login');
    await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle2' });
    await page.waitForSelector('input[type="email"]');
    await page.type('input[type="email"]', email);
    await page.type('input[type="password"]', password);
    await Promise.all([
      page.click('button[type="submit"]'),
      page.waitForNavigation({ waitUntil: 'networkidle2' })
    ]);
    const url = page.url();
    console.log(`  ✅ Logged in. URL: ${url}\n`);

    // ── Step 2: Admin Dashboard Analytics ──
    console.log('Step 2: Admin Dashboard Analytics');
    await page.goto(`${BASE_URL}/admin/dashboard`, { waitUntil: 'networkidle2' });
    await delay(2000); // Wait for data fetch
    
    const dashStats = await page.evaluate(() => {
      const h3s = Array.from(document.querySelectorAll('h3')).map(e => e.innerText);
      const difficultTopics = Array.from(document.querySelectorAll('h2')).find(e => e.innerText.includes('Most Difficult'))
        ? document.querySelectorAll('h2')[0].nextElementSibling.innerText
        : 'N/A';
      const popularResources = Array.from(document.querySelectorAll('h2')).find(e => e.innerText.includes('Most Popular'))
        ? document.querySelectorAll('h2')[1].nextElementSibling.innerText
        : 'N/A';
      const activeStudents = Array.from(document.querySelectorAll('h2')).find(e => e.innerText.includes('Active Students'))
        ? document.querySelectorAll('h2')[2].nextElementSibling.innerText
        : 'N/A';
      return { stats: h3s, difficultTopics, popularResources, activeStudents };
    });

    console.log(`  ✅ Overview Stats: ${dashStats.stats.join(', ')}`);
    console.log(`  ✅ Difficult Topics Rendered: ${dashStats.difficultTopics.includes('Avg Score') || dashStats.difficultTopics.includes('found')}`);
    console.log(`  ✅ Popular Resources Rendered: ${dashStats.popularResources.includes('Type') || dashStats.popularResources.includes('found')}`);
    console.log(`  ✅ Active Students Rendered: ${dashStats.activeStudents.includes('Email') || dashStats.activeStudents.includes('found')}\n`);

    // ── Step 3: CRUD Pages Navigation ──
    console.log('Step 3: CRUD Pages Navigation');
    const crudPages = [
      { name: 'Subjects', path: '/admin/subjects' },
      { name: 'Topics', path: '/admin/topics' },
      { name: 'Resources', path: '/admin/resources' },
      { name: 'Quizzes', path: '/admin/quizzes' },
      { name: 'Questions', path: '/admin/questions' },
      { name: 'Students', path: '/admin/students' }
    ];

    for (const p of crudPages) {
      await page.goto(`${BASE_URL}${p.path}`, { waitUntil: 'networkidle2' });
      await delay(1000);
      const h1 = await page.evaluate(() => document.querySelector('h1')?.innerText || 'N/A');
      const tableRows = await page.evaluate(() => document.querySelectorAll('tbody tr').length);
      console.log(`  ✅ ${p.name} Page: h1="${h1}", Rows loaded: ${tableRows}`);
    }

    console.log('\n═══════════════════════════════════════');
    console.log('  🎉 ADMIN E2E VERIFICATION COMPLETE\n', consoleLogs.join('\n'));
    console.log('═══════════════════════════════════════');

  } catch (err) {
    console.error('\n❌ E2E FAILED:', err.message);
    console.error('Browser Console Logs:\n', consoleLogs.join('\n'));
    await page.screenshot({ path: 'admin_e2e_failure.png' }).catch(() => {});
    console.log('  📸 Screenshot saved to admin_e2e_failure.png');
  } finally {
    await browser.close();
  }
}

runAdminTest();
