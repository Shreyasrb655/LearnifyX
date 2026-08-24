import puppeteer from 'puppeteer-core';

(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox']
  });
  const page = await browser.newPage();

  const errors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') {
      errors.push({ page: page.url(), text: msg.text() });
    }
  });
  page.on('pageerror', err => {
    errors.push({ page: page.url(), text: err.message });
  });

  // === STUDENT FLOW ===
  console.log('=== STUDENT FLOW ===');
  await page.goto('http://localhost:5173/login');
  await new Promise(r => setTimeout(r, 1000));
  await page.type('input[type="email"]', 'student@learnifyx.com');
  await page.type('input[type="password"]', 'Student@123');
  await page.click('button[type="submit"]');
  await page.waitForFunction('window.location.pathname === "/dashboard"');
  await new Promise(r => setTimeout(r, 2000));
  console.log('  /dashboard ✓');

  const studentPages = ['/subjects', '/subjects/1', '/topics/1', '/progress', '/quizzes/1', '/profile', '/settings'];
  for (const path of studentPages) {
    await page.goto('http://localhost:5173' + path);
    await new Promise(r => setTimeout(r, 1500));
    console.log('  ' + path + ' ✓');
  }

  // === ADMIN FLOW ===
  console.log('=== ADMIN FLOW ===');
  // Clear auth state and login as admin
  await page.evaluate(() => localStorage.clear());
  await page.goto('http://localhost:5173/login');
  await new Promise(r => setTimeout(r, 1000));
  await page.type('input[type="email"]', 'admin@learnifyx.com');
  await page.type('input[type="password"]', 'Admin@123');
  await page.click('button[type="submit"]');
  // Admin login goes to /dashboard, but RoleRoute redirects to... let's just wait for URL to stabilize
  await new Promise(r => setTimeout(r, 3000));
  const adminLandingUrl = await page.url();
  console.log('  Admin landed at: ' + new URL(adminLandingUrl).pathname);

  const adminPages = [
    '/admin/dashboard',
    '/admin/subjects',
    '/admin/topics',
    '/admin/quizzes',
    '/admin/questions',
    '/admin/resources',
    '/admin/students',
  ];
  for (const path of adminPages) {
    await page.goto('http://localhost:5173' + path);
    await new Promise(r => setTimeout(r, 1500));
    console.log('  ' + path + ' ✓');
  }

  // === REPORT ===
  console.log('\n=== CONSOLE ERRORS REPORT ===');
  if (errors.length === 0) {
    console.log('✅ Zero console errors across all pages!');
  } else {
    console.log('❌ ' + errors.length + ' console error(s) found:');
    errors.forEach((e, i) => {
      console.log('  ' + (i + 1) + '. [' + new URL(e.page).pathname + '] ' + e.text.substring(0, 200));
    });
  }

  await browser.close();
})();
