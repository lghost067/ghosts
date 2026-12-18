const { chromium, devices } = require('playwright');
const OUT = process.env.OUT || '/tmp/schoolmate-e2e'; require('fs').mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://localhost:8765/ghosts/schoolmate';
const pass = (c, m) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}`);
const U = [['SCS 113', 'Comp Org & Arch'], ['SCS 111', 'Discrete Structures'], ['UCU 100', 'Communication Skills'], ['SIT 120', 'Programming Methodology']]
  .map(([code, name], i) => ({ id: 'u' + i, code, name, lecturer: '', color: ['#818cf8', '#38bdf8', '#34d399', '#fbbf24'][i], classesPerWeek: 1 }));
const r = (id, p) => ({ id, unitId: null, code: id.toUpperCase(), name: id, credits: null, mark: null, coursework: null, exam: null, examOf: null, grade: '', supp: false, ...p });
const mean = { preset: 'mean', basis: 'mark', scaleMax: 100, bands: [{ grade: 'A', min: 70, points: null }, { grade: 'B', min: 60, points: null }, { grade: 'C', min: 50, points: null }, { grade: 'D', min: 40, points: null }, { grade: 'E', min: 0, points: null }],
  classes: [{ label: 'First Class Honours', min: 70 }, { label: 'Second Class Honours (Upper Division)', min: 60 }, { label: 'Second Class Honours (Lower Division)', min: 50 }, { label: 'Pass', min: 40 }],
  passMark: 40, catOutOf: 30, assignmentWeight: null, practicalWeight: null, capSupp: true, retake: 'replace', termFlags: [] };
const grades = { system: mean, target: { value: 70, scope: 'semester' }, terms: [
  { id: 'y1s1', name: 'Year 1 Semester 1', goal: 60, results: [r('a1', { mark: 58 }), r('a2', { mark: 66 }), r('a3', { mark: 61 })] },
  { id: 'y1s2', name: 'Year 1 Semester 2', goal: 65, results: [r('b1', { mark: 62 }), r('b2', { mark: 70 }), r('b3', { mark: 59 })] },
  { id: 'y2s1', name: 'Year 2 Semester 1', goal: 65, results: [r('c1', { mark: 71 }), r('c2', { mark: 68 }), r('c3', { mark: 66 })] },
  { id: 'now', name: 'Year 2 Semester 2', semesterStart: '2026-09-07', goal: 70, results: [r('d1', { unitId: 'u0', code: 'SCS 113', mark: 74 }), r('d2', { unitId: 'u1', code: 'SCS 111', mark: 69 })] },
] };
async function open(b, theme, vp) {
  const ctx = await b.newContext(vp ? { viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { ...devices['Pixel 7'] });
  await ctx.addInitScript(({ U, grades, theme }) => {
    localStorage.setItem('schoolmate:v1', JSON.stringify({ version: 1, isSample: false, exceptions: [], extras: [], absences: [], events: [], profile: null, timetable: [], breaks: [],
      settings: { threshold: 75, countMode: 'calendar', theme }, semester: { name: 'Year 2 Semester 2', startDate: '2026-09-07', endDate: '2027-01-29', teachingWeeks: 13 }, units: U, grades }));
    const n = new Date(); localStorage.setItem('schoolmate:intro-day', `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`);
  }, { U, grades, theme });
  const page = await ctx.newPage(); page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(URL + '/grades/'); await page.waitForSelector('svg[role="img"]');
  // Screenshots only: hide the fixed bottom bar and + button so they don't cover the card.
  await page.addStyleTag({ content: 'nav.fixed, button[aria-label="Quick add deadline"] { display: none !important; }' });
  return { ctx, page };
}
(async () => {
  const b = await chromium.launch();
  let { ctx, page } = await open(b, 'dark');
  const card = page.locator('div.rounded-xl:has(h2:has-text("Progress"))');
  let t = (await card.innerText()).replace(/\s+/g, ' ');
  pass(t.includes('Each semester’s mean 71.5 so far') && t.includes('Overall mean 65.8'), 'legend: latest 71.5 so far, overall 65.8 (724/11)');
  pass(t.includes('Targets hit: 2 of 3 semesters'), 'targets hit: 2 of 3 (Y1S2 missed 65 with 63.7; current in progress)');
  pass(t.includes('Y1 S1') && t.includes('Y2 S2') && t.includes('First Class 70') && t.includes('Second Upper 60'), 'axis names + cut-off labels');
  await card.screenshot({ path: `${OUT}/p1-dark.png` });
  // tap Y1 S2
  const svg = card.locator('svg[role="img"]'); const box = await svg.boundingBox();
  const left = 34, right = 10, band = (box.width - left - right) / 4;
  await page.touchscreen.tap(box.x + left + band * 1.5, box.y + 100);
  t = await card.innerText();
  pass(t.includes('Year 1 Semester 2') && t.includes('missed by 1.3'), 'tap Y1 S2: tooltip "Year 1 Semester 2 … missed by 1.3"');
  await card.screenshot({ path: `${OUT}/p2-tooltip.png` });
  await page.touchscreen.tap(box.x + left + band * 3.5, box.y + 100);
  pass((await card.innerText()).includes('in progress'), 'current semester: "in progress"');
  // keyboard
  await svg.focus(); for (let k = 0; k < 3; k++) await page.keyboard.press('ArrowLeft');
  pass((await card.innerText()).includes('Year 1 Semester 1'), 'keyboard: arrow keys move back to Y1 S1');
  // table
  await card.locator('button:has-text("Table")').click();
  t = await card.innerText();
  pass(t.includes('60 ✓') && t.includes('65 ✗ (−1.3)') && t.includes('70 …'), 'table: ✓, ✗ (−1.3), … in progress');
  await card.screenshot({ path: `${OUT}/p3-table.png` });
  // a past semester's target via Edit semester
  await card.locator('button:has-text("Graph")').click();
  await page.locator('button[aria-label="Edit Year 1 Semester 1"]').click();
  const dlg = page.locator('[role="dialog"]');
  await dlg.locator('select').selectOption('First Class Honours'); await dlg.locator('button:has-text("Save")').click();
  pass((await card.innerText()).includes('Targets hit: 1 of 3'), 'past semester target changed to First Class → 1 of 3');
  pass(page.errors.length === 0, 'no errors ' + page.errors.join(' | '));
  await ctx.close();
  ({ ctx, page } = await open(b, 'light'));
  await page.locator('div.rounded-xl:has(h2:has-text("Progress"))').screenshot({ path: `${OUT}/p4-light.png` });
  await ctx.close();
  ({ ctx, page } = await open(b, 'dark', { width: 360, height: 800 }));
  await page.locator('div.rounded-xl:has(h2:has-text("Progress"))').screenshot({ path: `${OUT}/p5-360.png` });
  pass(page.errors.length === 0, '360px: no errors');
  await b.close();
})();
