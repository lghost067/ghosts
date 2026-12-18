// Types two of the mock students in through the real screens, like a student would.
const { chromium, devices } = require('playwright');
const OUT = process.env.OUT || '/tmp/schoolmate-e2e'; require('fs').mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://localhost:8765/ghosts/schoolmate';
const mock = require(require('path').join(__dirname, '../../test/fixtures/grades/mock-grades.json'));
const pass = (c, m) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}`);
const base = (semester, units) => ({ version: 1, isSample: false, exceptions: [], extras: [], absences: [], events: [], profile: null, timetable: [], breaks: [],
  settings: { threshold: 75, countMode: 'calendar', theme: 'dark' }, semester, units, grades: { system: null, terms: [] } });

async function open(b, data) {
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  await ctx.addInitScript((d) => {
    if (!localStorage.getItem('schoolmate:v1')) localStorage.setItem('schoolmate:v1', JSON.stringify(d));
    const n = new Date(); localStorage.setItem('schoolmate:intro-day', `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`);
  }, data);
  const page = await ctx.newPage();
  page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(URL + '/grades/'); await page.waitForSelector('text=How does your uni grade?');
  return { ctx, page, dlg: page.locator('[role="dialog"]') };
}
const main = (p) => p.locator('main').innerText();

(async () => {
  const b = await chromium.launch();

  // ---- Brian Otieno (marks): CATs typed as sums, a missed CAT, a fail, then a supp
  const brian = mock.students.find((s) => s.id === 'stu_002');
  const units = brian.units.map((u, i) => ({ id: 'u' + i, code: u.code, name: u.name, lecturer: '', color: ['#818cf8', '#38bdf8', '#34d399', '#fbbf24', '#fb7185'][i], classesPerWeek: 1 }));
  let { ctx, page, dlg } = await open(b, base({ name: 'Year 1 Semester 1', startDate: '2026-09-07', endDate: '2027-01-29', teachingWeeks: 13 }, units));
  console.log('Brian (stu_002)');
  await page.click('button:has-text("Mean mark")');
  // Kilimani's usual split: CATs 20 (two CATs /10, averaged), an assignment 10, exam 70.
  await page.click('button:has-text("Change")');
  await dlg.locator('input[placeholder="N/A"]').nth(0).fill('20'); await dlg.locator('input[placeholder="N/A"]').nth(1).fill('10');
  await dlg.locator('button:has-text("Save")').click();
  const rows = page.locator('li button');
  for (const [i, u] of brian.units.entries()) {
    await rows.nth(i).click();
    await dlg.locator('button:has-text("Coursework + exam")').click();
    await dlg.locator('input[aria-label="CAT 1 score"]').fill(String(u.cat1 ?? 0)); await dlg.locator('input[aria-label="CAT 1 out of"]').fill('10');
    await dlg.locator('button:has-text("Add CAT")').click();
    await dlg.locator('input[aria-label="CAT 2 score"]').fill(String(u.cat2 ?? 0)); // a missed CAT is a 0
    await dlg.locator('[role="tab"]:has-text("Assignments")').click();
    await dlg.locator('input[aria-label="Assignment 1 score"]').fill(String(u.assignment));
    await dlg.locator('input[aria-label="Exam score"]').fill(String(u.exam));
    await dlg.getByLabel(/^Credits/).fill(String(u.credit_units));
    await dlg.locator('button:has-text("Save")').click();
  }
  for (const [i, u] of brian.units.entries()) {
    const t = await rows.nth(i).innerText();
    pass(t.includes(String(brian.expected.unit_totals[u.code])) && t.trim().endsWith(brian.expected.unit_grades[u.code]), `${u.code}: ${t.replace(/\s+/g, ' ').trim()}`);
  }
  let m = await main(page);
  pass(m.includes('50.1'), 'weighted mean shows 50.1 (50.13)');
  pass(m.includes('Second Class Honours (Lower Division)'), 'Second Class Lower');
  pass(m.includes('Below the pass mark: CSC 113'), '"Below the pass mark: CSC 113 … supp or retake"');
  await page.screenshot({ path: `${OUT}/m1-brian.png`, fullPage: true });
  // the supp: edit CSC 113, tick supp, final mark 55 → recorded as 40
  await rows.nth(2).click();
  await dlg.locator('button:has-text("Final mark")').click();
  await dlg.getByLabel(/^Final mark/).fill('55');
  await dlg.locator('[role="checkbox"]').click();
  pass((await dlg.innerText()).includes('capped at the pass mark (40)'), 'modal says the supp is capped at 40');
  await dlg.locator('button:has-text("Save")').click();
  m = await main(page);
  pass(m.includes('50.7') && !m.includes('Below the pass mark'), `after the supp: mean 50.7, no fails (${(m.match(/\d\d\.\d/) || [])[0]})`);
  pass(page.errors.length === 0, 'no errors ' + page.errors.join(' | '));
  await ctx.close();

  // ---- Daniel Kiprop (GPA): letter grades, semester labels, a retake, both retake policies
  const dan = mock.students.find((s) => s.id === 'stu_004');
  ({ ctx, page, dlg } = await open(b, base(null, [])));
  console.log('\nDaniel (stu_004)');
  await page.click('button:has-text("GPA out of 4")');
  await page.click('button:has-text("Change")');
  for (const [label, op, v] of [["Dean's List", 'atLeast', '3.5'], ['Probation', 'below', '2.0']]) {
    await dlg.locator('button:has-text("Add label")').click();
    const row = dlg.locator('input[aria-label="Label"]').last();
    await row.fill(label);
    await dlg.locator('select[aria-label="When"]').last().selectOption(op);
    await dlg.locator('input[aria-label="GPA"]').last().fill(v);
  }
  await dlg.locator('button:has-text("Save")').click();
  for (const sem of dan.semesters) {
    await page.click('button:has-text("Add a past semester")'); await dlg.locator('input').fill(sem.term); await dlg.locator('button:has-text("Save")').click();
    const card = page.locator(`div.rounded-xl:has(h2:text-is("${sem.term}"))`);
    for (const c of sem.courses) {
      await card.locator('button:has-text("Add unit")').click();
      await dlg.locator('input').nth(0).fill(c.code); await dlg.locator('input').nth(1).fill(c.name);
      await dlg.locator('button:has-text("Just the grade")').click();
      await dlg.locator('select').selectOption(c.grade);
      await dlg.locator('input').nth(2).fill(String(c.credits));
      if (c.is_retake) await dlg.locator('[role="checkbox"]').click();
      await dlg.locator('button:has-text("Save")').click();
    }
  }
  const card = (t) => page.locator(`div.rounded-xl:has(h2:text-is("${t}"))`).innerText();
  const fall = await card('Fall 2026'), spring = await card('Spring 2027');
  pass(fall.includes('GPA 1.61') && fall.includes('Probation'), 'Fall 2026: GPA 1.61 + Probation');
  pass(spring.includes('GPA 2.14') && !spring.includes('Probation') && !spring.includes("Dean's List"), 'Spring 2027: GPA 2.14, no label');
  pass(/MTH 1101[\s\S]*replaced by the retake/.test(fall), 'Fall MTH 1101 (F) marked "replaced by the retake"');
  m = await main(page);
  pass(m.includes('GPA 2.08 out of 4.0') && m.includes('Grading system: Custom') && !m.includes('Below the pass mark'), 'CGPA 2.08 (retake replaces the F); the F no longer counts as a fail');
  await page.screenshot({ path: `${OUT}/m2-daniel.png`, fullPage: true });
  await page.click('button:has-text("Change")');
  await dlg.locator('button:has-text("Both count")').click();
  await dlg.locator('button:has-text("Save")').click();
  m = await main(page);
  pass(m.includes('1.87') && m.includes('Below the pass mark: MTH 1101'), 'both count: CGPA 1.87, and the F still shows');
  await page.click('button:has-text("Change")');
  await dlg.locator('> div').last().screenshot({ path: `${OUT}/m3-editor.png` });
  pass(page.errors.length === 0, 'no errors ' + page.errors.join(' | '));
  await ctx.close();
  await b.close();
})();
