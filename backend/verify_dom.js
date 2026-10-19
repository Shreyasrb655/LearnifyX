import puppeteer from 'puppeteer';

async function run() {
  const browser = await puppeteer.launch({ headless: true });
  const page = await browser.newPage();
  
  page.on('console', msg => console.log('BROWSER LOG:', msg.text()));
  page.on('response', response => {
    if (response.url().includes('/api/auth/login')) {
      console.log('LOGIN RESPONSE:', response.status());
    }
  });
  
  try {
    console.log('Navigating to login...');
    await page.goto('http://localhost:5173/login');
    await page.type('input[type="email"]', 'student@learnifyx.com');
    await page.type('input[type="password"]', 'Student@123');
    
    console.log('Clicking sign in...');
    await page.evaluate(() => {
      document.querySelector('button[type="submit"]').click();
    });
    
    // Wait for the h3 elements (subject names) on subjects directly?
    // We just need to wait a second and goto subjects directly!
    await new Promise(r => setTimeout(r, 2000));
    
    console.log('Navigating to Subjects page...');
    await page.goto('http://localhost:5173/subjects');
    
    // Wait for the h3 elements (subject names) to render
    await page.waitForSelector('h3.line-clamp-2', { timeout: 10000 });
    
    const subjects = await page.$$eval('.grid > div', cards => {
      return cards.map(card => {
        const titleEl = card.querySelector('h3');
        const progressEl = card.querySelector('span');
        const buttonEl = card.querySelector('a');
        
        return {
          title: titleEl ? titleEl.innerText : 'Unknown',
          progress: progressEl ? progressEl.innerText : 'Unknown',
          buttonText: buttonEl ? buttonEl.innerText : 'No button',
          buttonClass: buttonEl ? buttonEl.className : ''
        };
      });
    });

    console.log('\n--- DOM VERIFICATION: SUBJECTS PAGE ---');
    console.log(`Found ${subjects.length} subjects rendered.`);
    
    subjects.forEach(s => {
      console.log(`\nSubject: ${s.title} (${s.progress})`);
      console.log(`Button Text: "${s.buttonText}"`);
      const isMuted = s.buttonClass.includes('bg-card-border');
      const isCream = s.buttonClass.includes('bg-btn-primary');
      console.log(`Button Styling Class: ${isMuted ? 'bg-card-border (Muted/Secondary)' : isCream ? 'bg-btn-primary (Cream/Primary)' : s.buttonClass}`);
    });

  } catch (error) {
    console.error('Puppeteer test failed:', error);
  } finally {
    await browser.close();
  }
}
run();
