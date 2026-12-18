const { chromium, devices } = require('playwright');
const OUT = process.env.OUT || '/tmp/schoolmate-e2e'; require('fs').mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://localhost:8765/ghosts/schoolmate';
const pass = (c, m) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}`);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  await ctx.addInitScript(() => { const n = new Date(); localStorage.setItem('schoolmate:intro-day', `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`); });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && !/apis\.google|ERR_|Failed to load/.test(m.text()) && errors.push(m.text()));
  await page.goto(URL + '/grades/'); await page.waitForSelector('h1');
  await page.waitForSelector('text=How does your uni grade?');
  await page.screenshot({ path: `${OUT}/g1-pick.png` });
  await page.click('button:has-text("Mean mark")');
  await page.waitForSelector('text=No marks yet');
  const rows = page.locator('li button');
  pass(await rows.count() === 6, `6 sample units listed (${await rows.count()})`);
  const dlg = page.locator('[role="dialog"]');
  // 1: final mark
  await rows.nth(0).click(); await dlg.locator('input').first().fill('72'); 
  pass((await dlg.innerText()).includes('A'), 'preview shows the grade');
  await dlg.locator('button:has-text("Save")').click();
  // 2: CAT + exam
  await rows.nth(1).click(); await dlg.locator('button:has-text("Coursework + exam")').click();
  pass(!(await dlg.locator('button:has-text("Just the grade")').count()), 'no "just the grade" for a mean mark');
  await dlg.locator('input[aria-label="CAT 1 score"]').fill('24'); await dlg.locator('input[aria-label="Exam score"]').fill('45');
  pass((await dlg.innerText()).includes('69'), 'CAT 24 + exam 45 previews 69');
  await dlg.locator('button:has-text("Save")').click();
  // 3: mark
  await rows.nth(2).click(); await dlg.locator('input').first().fill('58'); await dlg.locator('button:has-text("Save")').click();
  // 4: CAT only
  await rows.nth(3).click(); await dlg.locator('button:has-text("Coursework + exam")').click(); await dlg.locator('input[aria-label="CAT 1 score"]').fill('20');
  pass((await dlg.innerText()).includes('Coursework 20/30 so far'), 'CAT alone: "Coursework 20/30 so far"');
  await dlg.locator('button:has-text("Save")').click();
  pass((await rows.nth(3).innerText()).includes('Coursework 20/30'), 'row shows "Coursework 20/30"');
  // bad input
  await rows.nth(4).click(); await dlg.locator('input').first().fill('120');
  pass(await dlg.locator('button:has-text("Save")').isDisabled(), '120 refused');
  await dlg.locator('button[aria-label="Close"]').click();
  let sum = await page.locator('main').innerText();
  pass(sum.includes('66.3') && sum.includes('Second Class Honours (Upper Division)'), 'mean 66.3, Second Class Upper');
  pass(sum.includes('3.7 marks below First Class Honours'), '"3.7 marks below First Class Honours"');
  // past semester
  await page.click('button:has-text("Add a past semester")'); await dlg.locator('input').fill('Year 1 Semester 1'); await dlg.locator('button:has-text("Save")').click();
  const past = page.locator('div.rounded-xl:has(h2:has-text("Year 1 Semester 1"))');
  for (const [c, n, m] of [['scs 111', 'Discrete Structures', '75'], ['UCU 100', 'Communication Skills', '64']]) {
    await past.locator('button:has-text("Add unit")').click();
    await dlg.locator('input').nth(0).fill(c); await dlg.locator('input').nth(1).fill(n); await dlg.locator('input').nth(2).fill(m);
    await dlg.locator('button:has-text("Save")').click();
  }
  sum = await page.locator('main').innerText();
  pass(sum.includes('67.6') && sum.toLowerCase().includes('overall') && sum.includes('across 2 semesters'), 'overall 67.6 across 2 semesters');
  pass(sum.includes('SCS 111'), 'code upper-cased');
  await page.screenshot({ path: `${OUT}/g2-grades.png`, fullPage: true });
  // persists
  await page.reload(); await page.waitForSelector('text=Overall');
  pass((await page.locator('main').innerText()).includes('67.6'), 'still there after reload');
  // system editor
  await page.click('button:has-text("Change")');
  await page.waitForSelector('text=Degree classes');
  await dlg.locator('> div').last().screenshot({ path: `${OUT}/g3-system.png` });
  await dlg.locator('button:has-text("GPA out of 4 preset")').click();
  await dlg.locator('button:has-text("Save")').click();
  sum = await page.locator('main').innerText();
  pass(sum.includes('GPA') && sum.includes('Grading system: GPA out of 4'), 'switched to GPA out of 4');
  // 72 A- 3.7, 69 B+ 3.3, 58 B- 2.7, 75 A 4, 64 B 3 → 16.7/5 = 3.34
  pass(sum.includes('3.34'), `GPA 3.34 from the same marks`);
  await page.screenshot({ path: `${OUT}/g4-gpa.png` });
  // back to mean, then change pass mark → custom
  await page.click('button:has-text("Change")'); await dlg.locator('button:has-text("Mean mark preset")').click(); await dlg.locator('button:has-text("Save")').click();
  pass((await page.locator('main').innerText()).includes('Grading system: Mean mark'), 'back to the mean mark preset');
  // profile card
  await page.goto(URL + '/profile/'); await page.click('button:has-text("Create profile")');
  await page.waitForSelector('text=Mean 67.6');
  pass(true, 'profile shows "Mean 67.6"');
  await page.screenshot({ path: `${OUT}/g5-profile.png` });
  // erase everything keeps grades
  await page.goto(URL + '/settings/'); page.once('dialog', (d) => d.accept()); await page.click('button:has-text("Erase everything")').catch(() => {});
  await page.goto(URL + '/grades/'); await page.waitForSelector('h1');
  const after = await page.locator('main').innerText();
  pass(after.toLowerCase().includes('year 1 semester 1') && after.toLowerCase().includes('year 3 · semester 1') && after.includes('67.6'), `grades survive "Erase everything" (this semester moves to past) (${after.match(/\d+\.\d/)?.[0]})`);
  pass(errors.length === 0, 'no errors ' + errors.join(' | '));
  await ctx.close();
  // narrow phone nav
  const c2 = await b.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p2 = await c2.newPage(); await p2.goto(URL + '/grades/'); await p2.waitForSelector('h1');
  await p2.locator('nav').last().screenshot({ path: `${OUT}/g6-nav-360.png` });
  await b.close();
})();
