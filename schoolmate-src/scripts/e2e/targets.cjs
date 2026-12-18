const { chromium, devices } = require('playwright');
const OUT = process.env.OUT || '/tmp/schoolmate-e2e'; require('fs').mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://localhost:8765/ghosts/schoolmate';
const pass = (c, m) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}`);
const U = [['SCS 113', 'Comp Org & Arch'], ['SCS 111', 'Discrete Structures'], ['UCU 100', 'Communication Skills'], ['SIT 120', 'Programming Methodology'], ['SCS 112', 'Introduction to Electronics'], ['SCO 110', 'Math foundation']]
  .map(([code, name], i) => ({ id: 'u' + i, code, name, lecturer: '', color: ['#818cf8', '#38bdf8', '#34d399', '#fbbf24', '#fb7185', '#a78bfa'][i], classesPerWeek: 1 }));
const cw = (...cats) => ({ cats: { weight: 30, marks: cats.map((score) => ({ score, outOf: 30 })) }, assignments: null, practicals: null });
const r = (i, p) => ({ id: 'r' + i, unitId: 'u' + i, code: U[i].code, name: U[i].name, credits: null, mark: null, coursework: null, exam: null, grade: '', supp: false, ...p });
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  await ctx.addInitScript(({ U, grades }) => {
    if (!localStorage.getItem('schoolmate:v1')) localStorage.setItem('schoolmate:v1', JSON.stringify({ version: 1, isSample: false, exceptions: [], extras: [], absences: [], events: [], profile: null, timetable: [], breaks: [],
      settings: { threshold: 75, countMode: 'calendar', theme: 'dark' }, semester: { name: 'Year 1 Semester 1', startDate: '2026-09-07', endDate: '2027-01-29', teachingWeeks: 13 }, units: U, grades }));
    const n = new Date(); localStorage.setItem('schoolmate:intro-day', `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`);
  }, { U, grades: { system: null, target: null, terms: [{ id: 't', name: 'Year 1 Semester 1', semesterStart: '2026-09-07', results: [r(0, { coursework: cw(20, 25) }), r(1, { coursework: cw(18) }), r(2, { mark: 72 })] }] } });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL + '/grades/'); await page.click('button:has-text("Mean mark")');
  const dlg = page.locator('[role="dialog"]');
  const card = page.locator('div.rounded-xl:has(p:text-is("Set a target")), div.rounded-xl:has(p:has-text("Target ·"))').first();
  pass((await card.innerText()).includes('First Class Honours'), 'prompt: "Set a target … First Class Honours"');
  await card.locator('button:has-text("Set")').click();
  await dlg.locator('> div').last().screenshot({ path: `${OUT}/t2-modal.png` });
  await dlg.locator('button:has-text("Save")').click();
  let t = await card.innerText();
  pass(t.includes('Aim for 70 in each unit left'), 'First Class: "Aim for 70 in each unit left" (69.6, rounded up)');
  pass(/SCS 113[\s\S]*exam 48\/70/.test(t), 'SCS 113 (coursework 22.5/30): exam 48/70');
  pass(/SCS 111[\s\S]*exam 52\/70/.test(t), 'SCS 111 (coursework 18/30): exam 52/70');
  pass(/SIT 120[\s\S]*70 total/.test(t), 'units with nothing in yet: "70 total"');
  pass(!/UCU 100/.test(t), 'UCU 100 (72 already) not listed');
  const rows = await page.locator('main').innerText();
  pass(rows.includes('🎯 exam 48/70') && rows.includes('🎯 70 total'), 'unit rows show 🎯 needs too');
  await page.screenshot({ path: `${OUT}/t1-plan.png`, fullPage: true });
  // out of reach
  await card.locator('button:has-text("Change")').click();
  await dlg.locator('button:has-text("A mean mark of my choice")').click();
  await dlg.getByLabel('Mean mark').fill('95'); await dlg.locator('button:has-text("Save")').click();
  t = await card.innerText();
  pass(t.includes('Out of reach this semester') && t.includes('gets you 92.1'), 'mean 95: out of reach, best 92.1');
  await card.screenshot({ path: `${OUT}/t3-out.png` });
  await card.locator('button:has-text("Aim for First Class Honours instead")').click();
  pass((await card.innerText()).includes('Aim for 70'), '"Aim for First Class Honours instead" switches back');
  // locked in
  await card.locator('button:has-text("Change")').click();
  await dlg.locator('button:has-text("A mean mark of my choice")').click();
  await dlg.getByLabel('Mean mark').fill('15'); await dlg.locator('button:has-text("Save")').click();
  pass((await card.innerText()).includes('Locked in'), 'mean 15: locked in');
  // overall + persisted
  await card.locator('button:has-text("Change")').click();
  await dlg.locator('button:has-text("Overall")').click();
  await dlg.locator('button:has-text("Second Class Honours (Upper Division)")').click();
  await dlg.locator('button:has-text("Save")').click();
  await page.reload(); await page.waitForSelector('text=Target · overall');
  t = await card.innerText();
  pass(t.includes('Second Class Honours (Upper Division)') && t.includes('Aim for 58'), 'overall Upper after reload: aim for 58 ((360−72)/5 = 57.6)');
  // remove
  await card.locator('button:has-text("Change")').click(); await dlg.locator('button:has-text("Remove")').click();
  pass((await page.locator('main').innerText()).includes('Set a target') && !(await page.locator('main').innerText()).includes('🎯'), 'removed: back to "Set a target", no 🎯 in rows');
  pass(errors.length === 0, 'no errors ' + errors.join(' | '));
  await b.close();
})();
