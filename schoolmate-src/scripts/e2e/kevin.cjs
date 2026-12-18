// Kevin (test/fixtures/grades/mock-realistic.json): no credits, a supp, a special. Typed in through the real screens.
const { chromium, devices } = require('playwright');
const OUT = process.env.OUT || '/tmp/schoolmate-e2e'; require('fs').mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://localhost:8765/ghosts/schoolmate';
const mock = require(require('path').join(__dirname, '../../test/fixtures/grades/mock-realistic.json'));
const pass = (c, m) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}`);
const cur = mock.semesters.find((t) => t.status === 'in_progress');
const units = cur.units.map((u, i) => ({ id: 'u' + i, code: u.code, name: u.name, lecturer: '', color: ['#818cf8', '#38bdf8', '#34d399', '#fbbf24', '#fb7185', '#a78bfa'][i], classesPerWeek: 1 }));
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
      // A supp: the supp's mark, "Supp / retake" ticked (capped at 40). A special: typed in like any exam.
      if (u.supp_retake) {
        await dlg.getByLabel(/^Final mark/).fill(String(u.supp.supp_exam_out_of_100));
        await dlg.locator('[role="checkbox"]').click();
      } else await typeCoursework(u);
      await dlg.locator('button:has-text("Save")').click();
    }
  }
  for (const u of cur.units) {
    await page.locator(`li button:has-text("${u.code}")`).first().click();
    await typeCoursework(u);
    await dlg.locator('button:has-text("Save")').click();
  }
  const main = async () => (await page.locator('main').innerText()).replace(/\s+/g, ' ');
  let m = await main();
  pass(m.includes('58.6') && m.includes('Second Class Honours (Lower Division)') && m.includes('1.4 marks below Second Class Honours (Upper Division)'), 'standing: 58.6, Second Lower, 1.4 below Upper (not 58.83, the semester-means trap)');
  pass(m.includes('27 units graded across 4 semesters'), '27 units graded across 4 semesters');
  pass(/SCS 107[^]*supp[^]*40 D/.test(m), 'SCS 107: supp 55 → recorded as 40 (D)');
  pass(/SMA 201\s*Linear Algebra 58 C/.test(m), 'SMA 201 (special): 58 C, not capped');
  pass(m.includes('Each semester’s mean 64.3') && m.includes('Overall mean 58.6'), 'progress legend: 64.3 last semester, overall 58.6');
  pass(m.includes('📈 Up every semester') && m.includes('Best: SCS 206 (74) · Lowest: SCS 107 (40)') && m.includes('A 3 B 11 C 8 D 5 E 0'), 'trend up; best SCS 206 (74), lowest SCS 107 (40); A 3 B 11 C 8 D 5 E 0');
  pass(/SCS 307[^]*Coursework 15\/30/.test(m) && /SCS 311[^]*Coursework 21\/30/.test(m), 'rows: SCS 307 coursework 15/30 (CAT 2 not out), SCS 311 21/30');
  await page.addStyleTag({ content: 'nav.fixed, button[aria-label="Quick add deadline"] { display: none !important; }' });
  await page.screenshot({ path: `${OUT}/k1-grades.png`, fullPage: true });
  for (const [code, a, b] of [['SCS 301', 47, 37], ['SCS 303', 53, 43], ['SCS 305', 44, 34], ['SCS 307', 55, 45], ['SCS 309', 46, 36], ['SCS 311', 49, 39]]) {
    await page.locator(`li button:has-text("${code}")`).first().click();
    const d = (await dlg.innerText()).replace(/\s+/g, ' ');
    pass(d.includes(`A ${a}`) && d.includes(`B ${b}`), `${code}: exam needed A ${a} · B ${b}`);
    if (code === 'SCS 307') {
      await page.waitForTimeout(400); await dlg.locator('.overflow-y-auto').evaluate((e) => (e.scrollTop = e.scrollHeight)); await page.waitForTimeout(200);
      await page.screenshot({ path: `${OUT}/k2-scs307.png` });
    }
    await dlg.locator('button[aria-label="Close"]').click();
  }
  const tcard = page.locator('div.rounded-xl:has(p:text-is("Set a target")), div.rounded-xl:has(p:has-text("Target ·"))').first();
  await tcard.locator('button:has-text("Set")').click();
  await dlg.locator('button:has-text("Overall")').click();
  pass((await dlg.innerText()).includes('Units in your whole degree'), 'no credits used: asks for "Units in your whole degree"');
  await dlg.locator('button:has-text("Second Class Honours (Upper Division)")').click();
  await dlg.locator('input[placeholder="e.g. 51"]').fill('51');
  await dlg.locator('button:has-text("Save")').click();
  let t = (await tcard.innerText()).replace(/\s+/g, ' ');
  pass(t.includes('Aim for 62 in every unit from here on') && t.includes('Later semesters · 18 units') && t.includes('62 average'), 'overall Upper, 51 units: 61.54 → aim for 62; later semesters (18 units) 62 average');
  pass(/SCS 307.*exam 47\/70\*/.test(t), 'SCS 307: exam 47/70* (CAT 2 as 0 for now)');
  await tcard.screenshot({ path: `${OUT}/k3-upper.png` });
  await tcard.locator('button:has-text("Change")').click();
  await dlg.locator('button:has-text("First Class Honours")').click(); await dlg.locator('button:has-text("Save")').click();
  t = (await tcard.innerText()).replace(/\s+/g, ' ');
  pass(t.includes('Aim for 83 in every unit from here on'), 'overall First Class: 82.79 → aim for 83');
  await tcard.screenshot({ path: `${OUT}/k4-first.png` });
  const pc = page.locator('div.rounded-xl:has(h2:has-text("Progress"))');
  await pc.locator('button:has-text("Table")').click();
  const tab = (await pc.innerText()).replace(/\s+/g, ' ');
  pass(tab.includes('Y1S1 53.3 53.3') && tab.includes('Y1S2 56.6 54.9') && tab.includes('Y2S1 61.1 57.0') && tab.includes('Y2S2 64.3 58.6'), 'table: 53.3/53.3, 56.6/54.9, 61.1/57.0, 64.3/58.6');
  await pc.locator('button:has-text("Graph")').click();
  const svg = pc.locator('svg[role="img"]'); await svg.scrollIntoViewIfNeeded(); await page.waitForTimeout(300); const box = await svg.boundingBox();
  await page.touchscreen.tap(box.x + 34 + ((box.width - 44) / 4) * 3.5, box.y + 100);
  const tip = (await pc.innerText()).replace(/\s+/g, ' ');
  pass(tip.includes('▲ 3.2 on Y2 S1') && tip.includes('Second Upper that semester'), 'tap Y2S2: "▲ 3.2 on Y2 S1", "Second Upper that semester"');
  await pc.screenshot({ path: `${OUT}/k5-graph.png` });
  pass(errors.length === 0, 'no errors ' + errors.join(' | '));
  await b.close();
})();
