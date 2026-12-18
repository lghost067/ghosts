// The case from Victor's screenshot: two CATs (averaged), an assignment that counts (a 0), practicals N/A.
const { chromium, devices } = require('playwright');
const OUT = process.env.OUT || '/tmp/schoolmate-e2e'; require('fs').mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://localhost:8765/ghosts/schoolmate';
const pass = (c, m) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}`);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  const units = [['SCS 113', 'Comp Org & Arch'], ['SCS 111', 'Discrete Structures'], ['UCU 100', 'Communication Skills']].map(([code, name], i) => ({ id: 'u' + i, code, name, lecturer: '', color: ['#818cf8', '#38bdf8', '#34d399'][i], classesPerWeek: 1 }));
  await ctx.addInitScript((units) => {
    if (!localStorage.getItem('schoolmate:v1')) localStorage.setItem('schoolmate:v1', JSON.stringify({ version: 1, isSample: false, exceptions: [], extras: [], absences: [], events: [], profile: null, timetable: [], breaks: [],
      settings: { threshold: 75, countMode: 'calendar', theme: 'dark' }, semester: { name: 'Year 1 Semester 1', startDate: '2026-09-07', endDate: '2027-01-29', teachingWeeks: 13 }, units, grades: { system: null, terms: [] } }));
    const n = new Date(); localStorage.setItem('schoolmate:intro-day', `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`);
  }, units);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL + '/grades/'); await page.click('button:has-text("Mean mark")');
  const dlg = page.locator('[role="dialog"]'); const rows = page.locator('li button');
  const txt = () => dlg.innerText();

  await rows.nth(0).click(); await dlg.locator('button:has-text("Coursework + exam")').click();
  await dlg.locator('input[aria-label="CAT 1 score"]').fill('20');
  await dlg.locator('button:has-text("Add CAT")').click();
  pass(await dlg.locator('input[aria-label="CAT 2 out of"]').inputValue() === '30', 'CAT 2 starts out of 30 too');
  await dlg.locator('input[aria-label="CAT 2 score"]').fill('25');
  pass((await txt()).includes('Average 75% → 22.5 of 30'), '20/30 and 25/30 averaged: "Average 75% → 22.5 of 30"');
  pass((await txt()).includes('Coursework 22.5/30 so far'), 'no exam yet: "Coursework 22.5/30 so far"');
  await page.screenshot({ path: `${OUT}/c1-cats.png` });
  // assignments: counts, worth 10, got 0
  await dlg.locator('[role="tab"]:has-text("Assignments")').click();
  pass((await txt()).includes('don’t count towards this unit'), 'assignments start as N/A (the usual split)');
  await dlg.locator('button:text-is("Counts")').click();
  pass((await txt()).includes('exam 60'), 'assignments worth 10 → exam out of 60');
  await dlg.locator('input[aria-label="Assignment 1 score"]').fill('0');
  pass((await txt()).includes('That’s 0% → 0 of 10'), 'a 0 counts: "0 of 10"');
  // a proper split: CATs 20 + assignments 10 + exam 70
  await dlg.locator('[role="tab"]:has-text("CATs")').click();
  await dlg.locator('input[aria-label="CATs worth"]').fill('20');
  pass((await txt()).includes('Average 75% → 15 of 20'), 'CATs now worth 20: 15 of 20');
  pass((await txt()).includes('CATs 20 + Assignments 10 + exam 70'), 'split shows "CATs 20 + Assignments 10 + exam 70"');
  await dlg.locator('input[aria-label="Exam score"]').fill('45');
  pass((await txt()).includes('= 60'), '15 + 0 + 45 = 60');
  await dlg.locator('[role="tab"]:has-text("Assignments")').click();
  await page.screenshot({ path: `${OUT}/c2-assign.png` });
  await dlg.locator('[role="tab"]:has-text("Practicals")').click();
  pass((await txt()).includes('Practicals don’t count'), 'practicals N/A');
  await dlg.locator('button:has-text("Save")').click();
  pass((await rows.nth(0).innerText()).replace(/\s+/g, ' ').includes('60 B'), 'row: 60 B');
  // reopen: everything kept
  await rows.nth(0).click();
  pass(await dlg.locator('input[aria-label="CAT 2 score"]').inputValue() === '25' && await dlg.locator('input[aria-label="CATs worth"]').inputValue() === '20', 'reopened: CATs kept');
  pass((await dlg.locator('[role="tab"]:has-text("Assignments")').innerText()).includes('1 · 10 marks'), 'Assignments tab: "1 · 10 marks"');
  await dlg.locator('button[aria-label="Close"]').click();
  // an assignment that counts but isn't in yet
  await rows.nth(1).click(); await dlg.locator('button:has-text("Coursework + exam")').click();
  await dlg.locator('input[aria-label="CAT 1 score"]').fill('25');
  await dlg.locator('[role="tab"]:has-text("Assignments")').click(); await dlg.locator('button:text-is("Counts")').click();
  await dlg.locator('input[aria-label="Exam score"]').fill('50');
  pass((await txt()).includes('Still to come: assignment'), 'missing assignment: "Still to come: assignment"');
  await dlg.locator('button:text-is("N/A")').click();
  pass((await txt()).includes('= 75'), 'set to N/A: 25 + 50 = 75');
  // bad marks
  await dlg.locator('[role="tab"]:has-text("CATs")').click();
  await dlg.locator('input[aria-label="CAT 1 score"]').fill('45');
  pass(await dlg.locator('button:has-text("Save")').isDisabled() && (await txt()).includes('more than its “out of”'), '45/30 refused');
  await dlg.locator('button[aria-label="Close"]').click();
  // the usual split in the grading system
  await page.click('button:has-text("Change")');
  const sp = dlg.locator('input[placeholder="N/A"]');
  await sp.nth(0).fill('20'); await sp.nth(1).fill('10');
  pass((await txt()).includes('exam out of 70'), 'system: CATs 20 + assignments 10 → "exam out of 70"');
  await dlg.locator('button:has-text("Save")').click();
  await rows.nth(2).click(); await dlg.locator('button:has-text("Coursework + exam")').click();
  pass(await dlg.locator('input[aria-label="CATs worth"]').inputValue() === '20', 'a new unit starts with CATs worth 20');
  await dlg.locator('[role="tab"]:has-text("Assignments")').click();
  pass(await dlg.locator('input[aria-label="Assignments worth"]').isVisible(), '… and assignments counting (worth 10)');
  // Victor's case: CATs 30 + assignments 10 + practicals 10 → exam worth 50, but the paper is out of 70
  await dlg.locator('[role="tab"]:has-text("CATs")').click();
  await dlg.locator('input[aria-label="CATs worth"]').fill('30');
  await dlg.locator('input[aria-label="CAT 1 score"]').fill('24');
  await dlg.locator('input[aria-label="CAT 1 out of"]').fill('30');
  await dlg.locator('[role="tab"]:has-text("Assignments")').click();
  await dlg.locator('input[aria-label="Assignment 1 score"]').fill('5');
  await dlg.locator('[role="tab"]:has-text("Practicals")').click(); await dlg.locator('button:text-is("Counts")').click();
  await dlg.locator('input[aria-label="Practical 1 score"]').fill('10');
  pass(await dlg.locator('input[aria-label="Exam out of"]').inputValue() === '50', 'exam worth 50: "out of" starts at 50');
  await dlg.locator('input[aria-label="Exam out of"]').fill('70');
  await dlg.locator('input[aria-label="Exam score"]').fill('49');
  let tx = await dlg.innerText();
  pass(tx.includes('49/70 = 70% → 35 of 50'), '"49/70 = 70% → 35 of 50"');
  pass(tx.includes('= 74'), '24 + 5 + 10 + 35 = 74');
  await page.screenshot({ path: `${OUT}/c3-exam70.png` });
  await dlg.locator('button:has-text("Save")').click();
  await rows.nth(2).click();
  pass(await dlg.locator('input[aria-label="Exam out of"]').inputValue() === '70', 'reopened: still out of 70');
  await dlg.locator('input[aria-label="Exam score"]').fill('');
  await dlg.locator('button:has-text("Save")').click();
  // target First Class: 45 of the 50 needed → 63/70 on the paper
  await page.click('button:text-is("Set")'); await dlg.locator('button:has-text("Save")').click();
  pass(/UCU 100[\s\S]*exam \d+\/70/.test(await page.locator('main').innerText()), 'target shows the exam need out of 70 for that unit');
  pass(errors.length === 0, 'no errors ' + errors.join(' | '));
  await b.close();
})();
