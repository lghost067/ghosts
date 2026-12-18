// Issue #7: a sit-in CAT in a unit's class slot replaces that class. Clock: Mon 18 Jan 2027, 9am.
// The CAT is added through Quick add like a student would; then Today, the class sheet, the calendar and the
// attendance totals are read off the screen. Deleting the CAT puts the class back.
const { chromium, devices } = require('playwright');
const OUT = process.env.OUT || '/tmp/schoolmate-e2e'; require('fs').mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://localhost:8765/ghosts/schoolmate';
const pass = (c, m) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}`);
const units = [
  { id: 'a', code: 'SCS 113', name: 'Comp Org & Arch', lecturer: '', color: '#818cf8', classesPerWeek: 2 },
  { id: 'b', code: 'SCS 111', name: 'Discrete Structures', lecturer: '', color: '#38bdf8', classesPerWeek: 2 },
];
const slot = (id, unitId, day, start, end) => ({ id, unitId, day, start, end, venue: 'LH 1', kind: 'Lecture', mode: 'physical', link: '' });
const seed = {
  version: 1, isSample: false, units, exceptions: [], extras: [], breaks: [], absences: [], events: [], profile: null,
  timetable: [slot('a1', 'a', 0, '08:00', '10:00'), slot('a2', 'a', 2, '14:00', '16:00'), slot('b1', 'b', 0, '11:00', '13:00'), slot('b2', 'b', 3, '11:00', '13:00')],
  settings: { threshold: 80, countMode: 'calendar', theme: 'dark' }, grades: { system: null, terms: [] },
  semester: { name: 'Y1 S2', startDate: '2027-01-04', endDate: '2027-04-02', teachingWeeks: 13 },
};

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  await ctx.clock.install({ time: new Date('2027-01-18T09:00') });
  await ctx.addInitScript((seed) => {
    if (!localStorage.getItem('schoolmate:v1')) localStorage.setItem('schoolmate:v1', JSON.stringify(seed));
    const n = new Date(); localStorage.setItem('schoolmate:intro-day', `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`);
  }, seed);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  const dlg = page.locator('[role="dialog"]');
  const row = (code) => page.locator('main li', { hasText: code }).first();
  // The "How it's calculated" table row for SCS 113: classes a week, total, max skips, left.
  const table = async () => ((await page.locator('main').innerText()).match(/SCS 113\t\d+\t\d+\t\d+\t\d+/) || [''])[0];

  await page.goto(URL + '/attendance/');
  let t = await table();
  pass(t === 'SCS 113\t2\t26\t5\t5', `before: SCS 113 has 26 classes, 5 skips allowed (${t.replace(/\t/g, ' | ')})`);
  const before = t;

  // Today: the 8–10 SCS 113 class is on now, with a Skip button.
  await page.goto(URL + '/');
  pass((await row('SCS 113').innerText()).includes('Skip'), 'Today before the CAT: SCS 113 8–10am with a Skip button');

  // Add a sit-in CAT for SCS 113 today 8:00–9:30 through Quick add.
  await page.click('button[aria-label="Quick add deadline"]');
  await dlg.locator('button:has-text("CAT")').first().click();
  await dlg.getByLabel('Title').fill('CAT 1');
  await dlg.getByLabel('Unit').selectOption('a');
  await dlg.getByLabel('Date', { exact: true }).fill('2027-01-18');
  await dlg.getByLabel(/^Time/).fill('08:00');
  await dlg.getByLabel('Ends').fill('09:30');
  await dlg.locator('> div').last().screenshot({ path: `${OUT}/c0-add-cat.png` });
  await dlg.locator('button:text-is("Add")').click();
  const ev = (await page.evaluate(() => JSON.parse(localStorage.getItem('schoolmate:v1')))).events[0];
  pass(ev && ev.type === 'cat' && ev.unitId === 'a' && ev.date === '2027-01-18' && ev.time === '08:00', `CAT saved: ${ev && `${ev.title} ${ev.date} ${ev.time}–${ev.endTime ?? ''} (${ev.catMode})`}`);

  let r = await row('SCS 113').innerText();
  pass(r.includes('CAT instead') && !r.includes('Skip'), 'Today: SCS 113 now says "CAT instead", no Skip button');
  pass((await row('SCS 111').innerText()).includes('Skip'), 'SCS 111 (another unit, 11am) is untouched');
  await page.locator('main').screenshot({ path: `${OUT}/c1-today.png` });
  await row('SCS 113').click();
  const sheet = await dlg.innerText();
  pass(sheet.includes('CAT 1') && sheet.includes('takes this class’s slot') && !sheet.includes('Mark skipped'), 'class sheet: "CAT 1 (CAT, 8am – 9:30am) takes this class’s slot", nothing to skip');
  await dlg.locator('> div').last().screenshot({ path: `${OUT}/c2-sheet.png` });
  await dlg.locator('button[aria-label=Close]').click();

  await page.goto(URL + '/calendar/');
  const mon = await page.locator('main .md\\:hidden').innerText();
  pass(mon.includes('CAT instead'), 'calendar (phone, Monday): the class shows "CAT instead"');

  await page.goto(URL + '/attendance/');
  t = await table();
  pass(t === 'SCS 113\t2\t25\t5\t5', `attendance: SCS 113 down to 25 classes, still 5 skips allowed (${t.replace(/\t/g, ' | ')})`);
  await page.screenshot({ path: `${OUT}/c3-attendance.png`, fullPage: true });

  // Delete the CAT: the class comes back.
  await page.goto(URL + '/calendar/?view=agenda');
  await page.locator('main', { hasText: 'CAT 1' }).locator('text=CAT 1').first().click();
  await dlg.locator('button:has-text("Delete")').click();
  await page.goto(URL + '/');
  pass((await row('SCS 113').innerText()).includes('Skip'), 'CAT deleted: SCS 113 is a normal class again');
  await page.goto(URL + '/attendance/');
  pass((await table()) === before, 'attendance back to 26');

  pass(errors.length === 0, 'no errors ' + errors.join(' | '));
  await b.close();
})();
