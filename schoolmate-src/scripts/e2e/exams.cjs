const { chromium, devices } = require('playwright');
const OUT = process.env.OUT || '/tmp/schoolmate-e2e'; require('fs').mkdirSync(OUT, { recursive: true });
const BASE = process.env.URL || 'http://localhost:8765/ghosts/schoolmate';
const check = (ok, msg) => console.log((ok ? 'PASS ' : 'FAIL ') + msg);
const DATA = {
  version: 1, isSample: false, exceptions: [], extras: [], absences: [], events: [], profile: null,
  settings: { threshold: 75, countMode: 'calendar', theme: 'dark' },
  semester: { name: 'Year 1 semester 1', startDate: '2026-08-31', endDate: '2027-01-29', teachingWeeks: 11 },
  units: [
    { id: 'u1', code: 'SCS 901', name: 'Made-up Systems', lecturer: 'Dr Amani', color: '#818cf8', classesPerWeek: 1 },
    { id: 'u2', code: 'SCS 902', name: 'Made-up Maths', lecturer: 'Mr Otieno', color: '#38bdf8', classesPerWeek: 1 },
  ],
  timetable: [
    { id: 'a', unitId: 'u1', day: 0, start: '07:00', end: '10:00', venue: 'LAB 4', kind: 'Lecture', mode: 'physical', link: '' },
    { id: 'b', unitId: 'u2', day: 0, start: '13:00', end: '16:00', venue: 'ADB202', kind: 'Lecture', mode: 'physical', link: '' },
    { id: 'c', unitId: 'u2', day: 3, start: '08:00', end: '10:00', venue: 'ADB202', kind: 'Tutorial', mode: 'physical', link: '' },
  ],
  breaks: [
    { id: 's', name: 'Strike', start: '2026-10-02', end: '2026-11-15', effect: 'moved', extendSemester: false },
    { id: 'x', name: 'Christmas', start: '2026-12-23', end: '2027-01-03', effect: 'moved', extendSemester: false },
  ],
};
(async () => {
  const b = await chromium.launch();
  const open = async (when) => {
    const ctx = await b.newContext({ ...devices['Pixel 7'] });
    await ctx.clock.install({ time: new Date(when) });
    await ctx.addInitScript((d) => {
      localStorage.setItem('schoolmate:v1', JSON.stringify(d));
      const n = new Date(); localStorage.setItem('schoolmate:intro-day', `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`);
    }, DATA);
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', e => errs.push(String(e)));
    return { ctx, page, errs };
  };
  const sub = (page) => page.textContent('header p');

  // Mon 14 Dec and Thu 17 Dec: same week number now.
  for (const [when, want] of [['2026-12-14T09:00:00', 'Week 10 of 11'], ['2026-12-17T09:00:00', 'Week 10 of 11'], ['2027-01-04T09:00:00', 'Exam period'], ['2027-01-19T10:00:00', 'Exam period']]) {
    const { ctx, page, errs } = await open(when);
    await page.goto(BASE + '/'); await page.waitForSelector('h1');
    const t = await sub(page);
    check(t.includes(want), `Today on ${when.slice(0, 10)}: ${t}`);
    if (when.startsWith('2027-01-19')) {
      check(await page.isVisible('text=Good luck with your exams'), 'Today in exams: "Good luck with your exams"');
      await page.screenshot({ path: OUT + '/x1-today-exams.png', clip: { x: 0, y: 0, width: 412, height: 600 } });
      await page.goto(BASE + '/calendar/'); await page.waitForSelector('h1');
      const head = await page.textContent('main');
      check(/📝 Exam period/.test(head) && !/Teaching week 1[2-9]/.test(head), 'Calendar week of 18 Jan: "Exam period", no "week 12 of 11"');
      check(await page.isVisible('text=Exam period: no regular classes'), 'Calendar day: "Exam period: no regular classes"');
      check(!(await page.isVisible('text=Made-up Systems')), 'no regular classes shown in exam week');
      await page.waitForSelector('[role="status"]', { state: 'detached', timeout: 10000 }).catch(() => {});
      await page.screenshot({ path: OUT + '/x2-calendar-exams.png', clip: { x: 0, y: 0, width: 412, height: 700 } });
      await page.goto(BASE + '/attendance/'); await page.waitForSelector('h1');
      const body = (await page.textContent('main')).replace(/\s+/g, ' ');
      check(/11\s*Total/.test(body), 'Made-up Systems (1 a week): total 11 = teaching weeks');
      await page.goto(BASE + '/setup/'); await page.waitForSelector('text=Teaching weeks');
      check(await page.isVisible('text=then 4 weeks of exams'), 'Setup: "then 4 weeks of exams"');
      await page.fill('input[type="number"]', '20');
      check(await page.isVisible('text=22 weeks − breaks = 15'), 'Setup: too many weeks → "22 weeks − breaks = 15"');
    }
    if (when.startsWith('2026-12-17')) {
      await page.goto(BASE + '/calendar/'); await page.waitForSelector('h1');
      check(/Teaching week 10 of 11/.test(await page.textContent('main')), 'Calendar week of 14 Dec: Teaching week 10 of 11');
    }
    check(errs.length === 0, 'no errors ' + errs.join(' | '));
    await ctx.close();
  }
  await b.close();
})();
