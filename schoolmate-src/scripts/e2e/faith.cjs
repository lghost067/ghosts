// Faith (test/fixtures/grades/mock-3rd-year.json), typed in through the real screens.
const { chromium, devices } = require('playwright');
const OUT = process.env.OUT || '/tmp/schoolmate-e2e'; require('fs').mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://localhost:8765/ghosts/schoolmate';
const mock = require(require('path').join(__dirname, '../../test/fixtures/grades/mock-3rd-year.json'));
const pass = (c, m) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}`);
const cur = mock.semesters.find((t) => t.status === 'in_progress');
const units = cur.units.map((u, i) => ({ id: 'u' + i, code: u.code, name: u.name, lecturer: '', color: ['#818cf8', '#38bdf8', '#34d399', '#fbbf24', '#fb7185'][i], classesPerWeek: 1 }));
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  await ctx.addInitScript((units) => {
    if (!localStorage.getItem('schoolmate:v1')) localStorage.setItem('schoolmate:v1', JSON.stringify({ version: 1, isSample: false, exceptions: [], extras: [], absences: [], events: [], profile: null, timetable: [], breaks: [],
      settings: { threshold: 75, countMode: 'calendar', theme: 'dark' }, semester: { name: 'Y3S1', startDate: '2026-09-07', endDate: '2027-01-29', teachingWeeks: 13 }, units, grades: { system: null, target: null, terms: [] } }));
    const n = new Date(); localStorage.setItem('schoolmate:intro-day', `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`);
  }, units);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL + '/grades/'); await page.click('button:has-text("Mean mark")');
  const dlg = page.locator('[role="dialog"]');
  // Kilimani's usual split: CATs 20 (two /10), assignment 10, exam 70
  await page.click('button:has-text("Change")');
  await dlg.locator('input[placeholder="N/A"]').nth(0).fill('20'); await dlg.locator('input[placeholder="N/A"]').nth(1).fill('10');
  await dlg.locator('button:has-text("Save")').click();

  const typeCoursework = async (u) => {
    await dlg.locator('button:has-text("Coursework + exam")').click();
    await dlg.locator('input[aria-label="CAT 1 score"]').fill(String(u.cat1 ?? 0)); await dlg.locator('input[aria-label="CAT 1 out of"]').fill('10');
    await dlg.locator('button:has-text("Add CAT")').click();
    // pending (not out yet) → leave empty; missed → 0
    if (u.cat2 !== null || !(u.pending || []).includes('cat2')) await dlg.locator('input[aria-label="CAT 2 score"]').fill(String(u.cat2 ?? 0));
    await dlg.locator('[role="tab"]:has-text("Assignments")').click();
    await dlg.locator('input[aria-label="Assignment 1 score"]').fill(String(u.assignment ?? 0));
    if (u.exam !== null) await dlg.locator('input[aria-label="Exam score"]').fill(String(u.exam));
  };

  for (const t of mock.semesters.filter((x) => x !== cur)) {
    await page.click('button:has-text("Add a past semester")');
    await dlg.locator('input').first().fill(t.term); await dlg.locator('button:has-text("Save")').click();
    const card = page.locator(`div.rounded-xl:has(h2:text-is("${t.term}"))`);
    for (const u of t.units) {
      await card.locator('button:has-text("Add unit")').click();
      await dlg.locator('input').nth(0).fill(u.code); await dlg.locator('input').nth(1).fill(u.name);
      if (u.supplementary) {
        await dlg.getByLabel(/^Final mark/).fill(String(u.supplementary.supp_exam_out_of_100));
        await dlg.locator('[role="checkbox"]').click();
      } else await typeCoursework(u);
      await dlg.getByLabel(/^Credits/).fill(String(u.credit_units));
      await dlg.locator('button:has-text("Save")').click();
    }
  }
  for (const u of cur.units) {
    await page.locator(`li button:has-text("${u.code}")`).first().click();
    await typeCoursework(u);
    await dlg.getByLabel(/^Credits/).fill(String(u.credit_units));
    await dlg.locator('button:has-text("Save")').click();
  }
  const main = async () => (await page.locator('main').innerText()).replace(/\s+/g, ' ');
  let m = await main();
  pass(m.includes('59.5') && m.includes('Second Class Honours (Lower Division)') && m.includes('0.5 marks below Second Class Honours (Upper Division)'), 'standing: 59.5, Second Lower, 0.5 below Upper');
  pass(m.includes('20 units graded across 4 semesters'), '20 units graded across 4 semesters');
  pass(/CSC 113[^]*supp[^]*40 D/.test(m), 'CSC 113: supp, recorded as 40 (D)');
  pass(m.includes('Each semester’s mean 66.6') && m.includes('Overall mean 59.5'), 'progress legend: 66.6 last semester, overall 59.5');
  pass(m.includes('📈 Up every semester'), '"📈 Up every semester"');
  pass(m.includes('Best: CSC 225 (74) · Lowest: CSC 113 (40)'), 'best CSC 225 (74), lowest CSC 113 (40)');
  pass(m.includes('A 4 B 6 C 7 D 3 E 0'), 'grades: A 4 B 6 C 7 D 3 E 0');
  pass(/CSC 314[^]*Coursework 15\/30/.test(m), 'CSC 314 row: coursework 15/30 (CAT 2 not out = 0)');
  await page.addStyleTag({ content: 'nav.fixed, button[aria-label="Quick add deadline"] { display: none !important; }' });
  await page.screenshot({ path: `${OUT}/f1-grades.png`, fullPage: true });
  // per-grade exam needs
  await page.locator('li button:has-text("CSC 311")').first().click();
  let d = (await dlg.innerText()).replace(/\s+/g, ' ');
  pass(d.includes('A 47') && d.includes('B 37') && d.includes('C 27') && d.includes('D 17'), 'CSC 311: exam needed A 47 · B 37 · C 27 · D 17');
  await dlg.locator('button[aria-label="Close"]').click();
  await page.locator('li button:has-text("CSC 314")').first().click();
  d = (await dlg.innerText()).replace(/\s+/g, ' ');
  pass(d.includes('A 55') && d.includes('B 45') && d.includes('Still to come: CAT 2') && d.includes('counting what’s not out yet as 0'), 'CSC 314: A 55 · B 45, "Still to come: CAT 2"');
  await page.waitForTimeout(500); await dlg.locator('.overflow-y-auto').evaluate((e) => (e.scrollTop = e.scrollHeight)); await page.waitForTimeout(200);
  await page.screenshot({ path: `${OUT}/f2-csc314.png` });
  await dlg.locator('button[aria-label="Close"]').click();
  // targets: her semester target 65
  const tcard = page.locator('div.rounded-xl:has(p:text-is("Set a target")), div.rounded-xl:has(p:has-text("Target ·"))').first();
  await tcard.locator('button:has-text("Set")').click();
  await dlg.locator('button:has-text("A mean mark of my choice")').click(); await dlg.getByLabel('Mean mark').fill('65');
  await dlg.locator('button:has-text("Save")').click();
  let t = (await tcard.innerText()).replace(/\s+/g, ' ');
  pass(t.includes('a mean of 65') && /CSC 314.*exam \d+\/70\*/.test(t) && t.includes('counts coursework that isn’t out yet as 0'), `semester 65: needs shown, CSC 314 starred (${(t.match(/Aim for \d+[^C]*/) || [''])[0].trim()})`);
  await tcard.screenshot({ path: `${OUT}/f3-target65.png` });
  // overall Upper with a 128-credit degree
  await tcard.locator('button:has-text("Change")').click();
  await dlg.locator('button:has-text("Overall")').click();
  await dlg.locator('button:has-text("Second Class Honours (Upper Division)")').click();
  await dlg.locator('input[placeholder="e.g. 51"]').fill('128');
  await dlg.locator('button:has-text("Save")').click();
  t = (await tcard.innerText()).replace(/\s+/g, ' ');
  pass(t.includes('Aim for 61 in every unit from here on') && t.includes('Later semesters · 52 credits') && t.includes('61 average'), 'overall Upper, 128 credits: 60.42 → aim for 61, later semesters (52 credits) 61 average');
  await tcard.screenshot({ path: `${OUT}/f4-upper-degree.png` });
  await tcard.locator('button:has-text("Change")').click();
  await dlg.locator('button:has-text("First Class Honours")').click(); await dlg.locator('button:has-text("Save")').click();
  t = (await tcard.innerText()).replace(/\s+/g, ' ');
  pass(t.includes('Aim for 80 in every unit from here on'), 'overall First Class: 79.82 → aim for 80');
  // table
  const pc = page.locator('div.rounded-xl:has(h2:has-text("Progress"))');
  await pc.locator('button:has-text("Table")').click();
  const tab = (await pc.innerText()).replace(/\s+/g, ' ');
  pass(tab.includes('Y1S1 52.5 52.5') && tab.includes('Y1S2 57.7 55.2') && tab.includes('Y2S1 61.4 57.3') && tab.includes('Y2S2 66.6 59.5'), 'table: 52.5/52.5, 57.7/55.2, 61.4/57.3, 66.6/59.5');
  await pc.screenshot({ path: `${OUT}/f5-table.png` });
  await pc.locator('button:has-text("Graph")').click();
  const svg = pc.locator('svg[role="img"]'); const box = await svg.boundingBox();
  await page.touchscreen.tap(box.x + 34 + ((box.width - 44) / 4) * 1.5, box.y + 100);
  const tip = (await pc.innerText()).replace(/\s+/g, ' ');
  pass(tip.includes('▲ 5.2 on Y1 S1') && tip.includes('Second Lower that semester'), 'tap Y1S2: "▲ 5.2 on Y1 S1", "Second Lower that semester"');
  await pc.screenshot({ path: `${OUT}/f6-graph.png` });
  pass(errors.length === 0, 'no errors ' + errors.join(' | '));
  await b.close();
})();
