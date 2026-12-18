const { chromium, devices } = require('playwright');
const OUT = process.env.OUT || '/tmp/schoolmate-e2e'; require('fs').mkdirSync(OUT, { recursive: true });
const BASE = process.env.URL || 'http://localhost:8765/ghosts/schoolmate';
const FIX = require('path').join(__dirname, '../../test/fixtures/exams/mock-day-blocks.xls');
const check = (ok, msg) => console.log((ok ? 'PASS ' : 'FAIL ') + msg);
const unit = (id, code, name, color) => ({ id, code, name, lecturer: '', color, classesPerWeek: 1 });
const DATA = {
  version: 1, isSample: false, exceptions: [], extras: [], absences: [], profile: null,
  settings: { threshold: 75, countMode: 'calendar', theme: 'dark' },
  semester: { name: 'Year 1 semester 1', startDate: '2026-08-31', endDate: '2027-01-29', teachingWeeks: 11 },
  units: [unit('comm', 'UCU 100', 'Communication Skills', '#34d399'), unit('disc', 'SCS 111', 'Discrete Structures', '#38bdf8'), unit('org', 'SCS 113', 'Comp Org & Arch', '#818cf8'),
    unit('elec', 'SCS 112', 'Introduction to Electronics', '#fb923c'), unit('math', 'SCO 110', 'Math foundation', '#fb7185'), unit('prog', 'SIT 120', 'Programming Methodology', '#fbbf24')],
  timetable: [{ id: 'a', unitId: 'org', day: 0, start: '07:00', end: '10:00', venue: 'LAB 4', kind: 'Lecture', mode: 'physical', link: '' }],
  breaks: [{ id: 's', name: 'Strike', start: '2026-10-02', end: '2026-11-15', effect: 'moved', extendSemester: false },
           { id: 'x', name: 'Christmas', start: '2026-12-23', end: '2027-01-03', effect: 'moved', extendSemester: false }],
  events: [{ id: 'hw', type: 'assignment', title: 'Practice Questions', unitId: 'disc', date: '2026-12-23', time: '07:00', venue: '', priority: 'high', status: 'todo', notes: '' }],
};
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  await ctx.clock.install({ time: new Date('2026-12-22T10:00:00') });
  await ctx.addInitScript((d) => {
    if (!localStorage.getItem('schoolmate:v1')) localStorage.setItem('schoolmate:v1', JSON.stringify(d));
    const n = new Date(); localStorage.setItem('schoolmate:intro-day', `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`);
  }, DATA);
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(String(e)));
  const store = () => page.evaluate(() => JSON.parse(localStorage.getItem('schoolmate:v1')));
  const settle = () => page.waitForSelector('[role="status"]', { state: 'detached', timeout: 15000 }).catch(() => {});

  await page.goto(BASE + '/'); await page.waitForSelector('h1'); await settle();
  check(await page.isVisible('text=Exams start Mon 4 Jan'), 'Today prompt: "Exams start Mon 4 Jan" (11 teaching weeks)');
  await page.screenshot({ path: OUT + '/e1-prompt.png', clip: { x: 0, y: 0, width: 412, height: 560 } });

  await page.click('button:has-text("Import exam timetable")');
  await page.waitForSelector('text=Drop your exam timetable here');
  await page.setInputFiles('[role="dialog"] input[type="file"]', FIX);
  await page.waitForSelector('text=Which course are you?', { timeout: 15000 }); await settle();
  check(await page.inputValue('[role="dialog"] select >> nth=0') === 'Bsc (Comp) Y1 S1', 'course guessed: Bsc (Comp) Y1 S1');
  check(await page.isVisible('text=guessed from your units'), '"guessed from your units" shown');
  const rows = page.locator('[role="dialog"] li');
  check(await rows.count() === 6, `6 exams listed for the course (got ${await rows.count()})`);
  const ticked = await page.locator('[role="dialog"] li [role="checkbox"][aria-checked="true"]').count();
  check(ticked === 5, `5 ticked (your units), Discrete Maths left unticked (got ${ticked})`);
  check(await page.isVisible('text=time from bold print'), 'bold-print badge shown');
  check(/Wed 20 Jan · 11am–1pm/.test(await rows.nth(3).textContent()), 'SCS 112 (bold) at 11am–1pm: ' + (await rows.nth(3).textContent()).slice(0, 80));
  await page.locator('[role="dialog"] .scrollbar-thin').evaluate(el => el.scrollTop = 0);
  await page.screenshot({ path: OUT + '/e2-review.png' });

  await page.selectOption('[role="dialog"] select >> nth=0', 'Bsc (IT) Y1 S1');
  check(await rows.count() === 3, `switching course lists that course's exams (got ${await rows.count()})`);
  await page.selectOption('[role="dialog"] select >> nth=0', 'Bsc (Comp) Y1 S1');

  await page.click('[role="dialog"] button:has-text("Add 5 exams")');
  await page.waitForSelector('text=5 exams added');
  check(await page.isVisible('text=Your first exam is Mon 18 Jan (week 14)'), 'suggests teaching weeks from the first exam (week 14)');
  await page.screenshot({ path: OUT + '/e3-done.png' });
  await page.click('[role="dialog"] button:has-text("Set to 13 weeks")');
  let d = await store();
  check(d.semester.teachingWeeks === 13, 'teaching weeks set to 13');
  const exams = d.events.filter(e => e.type === 'exam');
  check(exams.length === 5 && exams.every(e => e.priority === 'high' && e.unitId), '5 exams saved with units');
  const elec = exams.find(e => e.unitId === 'elec');
  check(elec && elec.date === '2027-01-20' && elec.time === '11:00' && elec.endTime === '13:00' && elec.venue === 'QB2L9' && elec.title === 'Introduction to Electronics', 'exam saved right: ' + JSON.stringify(elec));
  check(exams.some(e => e.unitId === 'math' && e.date === '2027-01-21'), '"Maths found for Computer" saved under your "Math foundation"');
  await page.click('[role="dialog"] button:has-text("Done")');
  check(!(await page.isVisible('text=Import exam timetable')), 'prompt gone once you have exams');

  // Re-import (a newer draft) from Setup: updates instead of duplicating.
  await page.goto(BASE + '/setup/'); await page.waitForSelector('h1'); await settle();
  await page.click('button:has-text("Deadlines")');
  await page.click('button:has-text("Import exam timetable")');
  await page.setInputFiles('[role="dialog"] input[type="file"]', FIX);
  await page.waitForSelector('text=Which course are you?', { timeout: 15000 }); await settle();
  check(await page.locator('[role="dialog"] >> text=/updates your exam/').count() === 5, '5 rows say "updates your exam"');
  await page.click('[role="dialog"] button:has-text("Add 5 exams")');
  await page.waitForSelector('text=5 updated');
  d = await store();
  check(d.events.filter(e => e.type === 'exam').length === 5, 're-import updated, no duplicates');
  await page.click('[role="dialog"] button:has-text("Done")');

  // Calendar agenda shows the time range.
  await page.goto(BASE + '/calendar/'); await page.waitForSelector('h1'); await settle();
  await page.click('button:has-text("Agenda")');
  check(/11am–1pm/.test(await page.textContent('main')), 'agenda shows "11am–1pm"');
  await page.screenshot({ path: OUT + '/e4-agenda.png', fullPage: true });

  // A photo is refused with a clear message.
  await page.goto(BASE + '/setup/'); await page.waitForSelector('h1'); await settle();
  await page.click('button:has-text("Deadlines")');
  await page.click('button:has-text("Import exam timetable")');
  await page.setInputFiles('[role="dialog"] input[type="file"]', { name: 'exams.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff]) });
  await page.waitForSelector('text=Photos and screenshots can’t be read', { timeout: 5000 }).then(() => check(true, 'photo refused with a clear message')).catch(() => check(false, 'photo refused with a clear message'));

  check(errs.length === 0, 'no errors ' + errs.join(' | '));
  await b.close();
})();
