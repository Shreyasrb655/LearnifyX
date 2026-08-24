import puppeteer from 'puppeteer-core';

(async () => {
  console.log('--- VERIFYING UI IS CLEAN ---');

  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox']
  });
  
  const page = await browser.newPage();
  page.on('console', msg => {
    // filter out annoying react devtools msgs
    if (!msg.text().includes('react-devtools') && !msg.text().includes('[vite]')) {
      console.log('PAGE LOG:', msg.text());
    }
  });

  try {
    console.log('1. Logging in as Admin...');
    await page.goto('http://localhost:5173/login');
    await page.waitForSelector('input[type="email"]');
    await page.type('input[type="email"]', 'admin@learnifyx.com');
    await page.type('input[type="password"]', 'Admin@123');
    await page.click('button[type="submit"]');
    
    // Wait for the redirect to /dashboard which will show Access Denied for Admin
    await page.waitForFunction('window.location.pathname === "/dashboard"', { timeout: 10000 });
    
    // Click the "Return to Dashboard" link which points to /admin/dashboard
    await page.waitForSelector('a[href="/admin/dashboard"]');
    await page.click('a[href="/admin/dashboard"]');

    await page.waitForFunction('window.location.pathname.startsWith("/admin")', { timeout: 10000 });
    
    // Check Admin Subjects
    console.log('2. Checking Admin Subjects...');
    await page.goto('http://localhost:5173/admin/subjects');
    await page.waitForSelector('td');
    
    const adminSubjects = await page.evaluate(() => {
      // Assuming first column contains the names
      const rows = Array.from(document.querySelectorAll('tbody tr'));
      return rows.map(tr => tr.querySelector('td:nth-child(2)')?.textContent?.trim()).filter(Boolean);
    });
    console.log('Admin UI Subjects:');
    adminSubjects.forEach(s => console.log('  - ' + s));
    
    if (adminSubjects.some(s => s.includes('Test'))) {
       console.log('❌ FAIL: Test data found in Admin UI');
    } else {
       console.log('✅ PASS: No test data in Admin UI');
    }

    // Now log in as Student
    console.log('\n3. Logging in as Student...');
    // logout first
    await page.evaluate(() => {
        localStorage.removeItem('token');
        window.location.href = '/login';
    });
    await page.waitForSelector('input[type="email"]');
    await page.type('input[type="email"]', 'student@learnifyx.com'); // existing seed student
    await page.type('input[type="password"]', 'Student@123');
    await page.click('button[type="submit"]');

    await page.waitForFunction('window.location.pathname === "/dashboard"', { timeout: 10000 });
    
    console.log('4. Checking Student Subjects...');
    await page.goto('http://localhost:5173/subjects');
    await page.waitForSelector('h3');
    
    const studentSubjects = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('h3'));
      return cards.map(h => h.textContent.trim());
    });
    console.log('Student UI Subjects:');
    studentSubjects.forEach(s => console.log('  - ' + s));

    if (studentSubjects.some(s => s.includes('Test'))) {
       console.log('❌ FAIL: Test data found in Student UI');
    } else {
       console.log('✅ PASS: No test data in Student UI');
    }

  } catch (err) {
    console.error('❌ Error during E2E test:', err);
  } finally {
    await browser.close();
  }
})();
