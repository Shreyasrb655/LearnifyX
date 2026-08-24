import puppeteer from 'puppeteer-core';

(async () => {
  console.log('--- PHASE 7: ADMIN CREATE MODALS E2E TEST ---\n');

  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    headless: true,
    args: ['--no-sandbox']
  });
  
  const page = await browser.newPage();
  page.on('console', msg => console.log('PAGE LOG:', msg.text()));

  try {
    // Login as Admin
    console.log('1. Logging in as Admin...');
    await page.goto('http://localhost:5173/login');
    await page.waitForSelector('input[type="email"]');
    await page.type('input[type="email"]', 'admin@learnifyx.com');
    await page.type('input[type="password"]', 'Admin@123');
    await page.click('button[type="submit"]');
    
    // Wait for the redirect to /dashboard which will show Access Denied for Admin
    await page.waitForFunction('window.location.pathname === "/dashboard"');
    
    // Click the "Return to Dashboard" link which points to /admin/dashboard
    await page.waitForSelector('a[href="/admin/dashboard"]');
    await page.click('a[href="/admin/dashboard"]');

    await page.waitForFunction('window.location.pathname.startsWith("/admin")');
    console.log('✅ Admin login successful.');

    // Function to test a specific resource page
    async function testResourceCreate(entity, url, fillFormCallback, verifyTitle) {
      console.log(`\nTesting ${entity} Create...`);
      await page.goto(`http://localhost:5173${url}`);
      await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(b => b.textContent.includes('Add New')));
      
      // Click "Add New"
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const addBtn = btns.find(b => b.textContent.includes('Add New'));
        if (addBtn) addBtn.click();
      });

      await page.waitForSelector('input');
      await new Promise(r => setTimeout(r, 1000)); // give it time to render inputs fully
      
      // Fill the form
      await fillFormCallback(page);
      
      // Submit the form
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button[type="submit"]'));
        const saveBtn = btns.find(b => b.textContent.includes('Save'));
        if (saveBtn) saveBtn.click();
      });

      await new Promise(r => setTimeout(r, 1000)); // wait for fetch update

      // Verify it appears in the UI
      const foundInUI = await page.evaluate((titleToFind) => {
        const rows = document.querySelectorAll('td');
        for (const cell of rows) {
          if (cell.textContent.includes(titleToFind)) return true;
        }
        return false;
      }, verifyTitle);

      if (foundInUI) {
        console.log(`✅ UI verified: "${verifyTitle}" found in the list.`);
      } else {
        console.log(`❌ UI FAIL: "${verifyTitle}" not found in the list!`);
        await page.screenshot({ path: `fail_${entity}.png` });
      }
    }

    const testTime = Date.now();

    // Subject
    const subjectName = `Test Subject ${testTime}`;
    await testResourceCreate('Subject', '/admin/subjects', async (p) => {
      await p.type('input[type="text"]', subjectName);
    }, subjectName);

    // Helper to set React input values
    async function setReactValue(p, index, value, isSelect = false) {
      await p.evaluate((idx, val, isSel) => {
        const form = document.querySelector('form');
        const inputs = Array.from(form.querySelectorAll('input, select, textarea'));
        const el = inputs[idx];
        const setter = Object.getOwnPropertyDescriptor(
          isSel ? window.HTMLSelectElement.prototype : 
          (el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype),
          'value'
        ).set;
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }, index, value, isSelect);
    }

    // Topic
    const topicName = `Test Topic ${testTime}`;
    await testResourceCreate('Topic', '/admin/topics', async (p) => {
      await setReactValue(p, 0, '1');
      await setReactValue(p, 1, topicName);
      await setReactValue(p, 2, 'BEGINNER', true);
      await setReactValue(p, 3, 'Test Desc');
    }, topicName);

    // Resource
    const resourceTitle = `Test Resource ${testTime}`;
    await testResourceCreate('Resource', '/admin/resources', async (p) => {
      await setReactValue(p, 0, '1');
      await setReactValue(p, 1, resourceTitle);
      await setReactValue(p, 2, 'ARTICLE', true);
      await setReactValue(p, 3, 'http://test.com');
      await setReactValue(p, 4, 'BEGINNER', true);
    }, resourceTitle);

    // Quiz
    const quizTitle = `Test Quiz ${testTime}`;
    await testResourceCreate('Quiz', '/admin/quizzes', async (p) => {
      await setReactValue(p, 0, '1');
      await setReactValue(p, 1, quizTitle);
      await setReactValue(p, 2, 'Desc'); // description
      await setReactValue(p, 3, 'BEGINNER', true); // difficulty
      await setReactValue(p, 4, '30'); // time_limit
    }, quizTitle);

    // Question
    const qText = `Test Question ${testTime}?`;
    await testResourceCreate('Question', '/admin/questions', async (p) => {
      await setReactValue(p, 0, '1');
      await setReactValue(p, 1, qText);
      await setReactValue(p, 2, 'OptA');
      await setReactValue(p, 3, 'OptB');
      await setReactValue(p, 4, 'OptC');
      await setReactValue(p, 5, 'OptD');
      await setReactValue(p, 6, 'A', true);
    }, qText);

    // Student
    const studentName = `Admin Created Student ${testTime}`;
    await testResourceCreate('Student', '/admin/students', async (p) => {
      await setReactValue(p, 0, studentName);
      await setReactValue(p, 1, `admin_created_${Date.now()}@test.com`);
      await setReactValue(p, 2, 'Password@123');
    }, studentName);

  } catch (err) {
    console.error('❌ Error during E2E test:', err);
    await page.screenshot({ path: 'fail_login.png' });
  } finally {
    await browser.close();
  }
})();
