// The Kevin study-planner mock (test/fixtures/study/mock-kevin.json), typed in through the screens on a phone with the
// clock at Thu 21 Jan 2027: plan settings, all 15 blocks, the skip and the 2 swaps, every tick. Then the saved data is
// checked by the engine test (--data), and the stats card, ↷ / clash boxes and a shift explanation are read off the screen.
// The semester, units, classes, one-off changes and tests are seeded (they're not what's being tested).
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const OUT = process.env.OUT || '/tmp/schoolmate-e2e'; fs.mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://localhost:8765/ghosts/schoolmate';
const pass = (c, m) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}`);
const root = __dirname + '/../..';
const mock = JSON.parse(fs.readFileSync(root + '/test/fixtures/study/mock-kevin.json', 'utf8'));
execSync(`npx tsx scripts/test-study-mock.mts --seed ${OUT}/kevin-seed.json`, { cwd: root });
const seed = fs.readFileSync(`${OUT}/kevin-seed.json`, 'utf8');
const code = (id) => mock.units.find((u) => u.id === id).code;
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  await ctx.clock.install({ time: new Date('2027-01-21T12:00') });
  await ctx.addInitScript((seed) => {
    if (!localStorage.getItem('schoolmate:v1')) localStorage.setItem('schoolmate:v1', seed);
    const n = new Date(); localStorage.setItem('schoolmate:intro-day', `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`);
  }, seed);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  const dlg = page.locator('[role="dialog"]');
  const tab = (d) => page.locator(`main .md\\:hidden button:has-text("${SHORT[d]}")`).first().click();
  const col = (d) => page.locator(`main .md\\:hidden [data-day="${d}"]`);
  const store = () => page.evaluate(() => JSON.parse(localStorage.getItem('schoolmate:v1')));

  await page.goto(URL + '/study/');
  await page.click('button:has-text("I’ll build it myself")');

  // Plan settings: 15 min around classes, the study hours per day, Sundays off.
  await page.click('button:has-text("Plan settings")');
  await dlg.locator('button:text-is("15m")').click();
  for (let d = 0; d < 7; d++) {
    const w = mock.studySettings.windows[d];
    if (!w) { if (await dlg.getByLabel(`${DAYS[d]} from`).count()) await dlg.getByRole('checkbox', { name: DAYS[d] }).click(); continue; }
    await dlg.getByLabel(`${DAYS[d]} from`).fill(w.start);
    await dlg.getByLabel(`${DAYS[d]} until`).fill(w.end);
  }
  await dlg.locator('button:text-is("Save")').click();
  let d = await store();
  pass(d.study.prefs.gapMins === 15 && d.study.prefs.windows.every((w, i) => JSON.stringify(w) === JSON.stringify(mock.studySettings.windows[i] ?? null)) && d.study.prefs.pauseOnBreaks, 'plan settings: 15 min, study hours per day, Sunday off, pause on breaks');

  // The starting block becomes b01; the rest are added by tapping a free time (Fri 9:15pm) and typing day and times.
  const fill = async (blk) => {
    if (blk.kind === 'unit') await dlg.locator('button', { hasText: code(blk.unitId) }).first().click();
    else if (blk.kind === 'flex') await dlg.locator('button:has-text("Flex")').first().click();
    else if (await dlg.locator('button', { hasText: blk.label }).count()) await dlg.locator('button', { hasText: blk.label }).first().click();
    else { await dlg.locator('button:has-text("New")').click(); await dlg.locator('input[placeholder^="Gym"]').fill(blk.label); }
    await dlg.locator('select').first().selectOption(String(blk.day));
    await dlg.getByLabel('From', { exact: true }).fill(blk.start);
    await dlg.getByLabel('To', { exact: true }).fill(blk.end);
  };
  const [first, ...rest] = mock.blocks;
  await tab(0);
  await col(0).locator('[data-block]').first().click();
  await fill(first);
  await dlg.locator('button:text-is("Save")').click();
  for (const blk of rest) {
    await tab(4);
    const r = await col(4).boundingBox();
    await col(4).click({ position: { x: r.width - 12, y: 56 * 13.25 + 4 } });
    await fill(blk);
    await dlg.locator('button:text-is("Add")').click();
  }
  d = await store();
  pass(d.study.blocks.length === 15 && d.study.activities.map((a) => a.name).join() === 'Gym,Work (part-time)', `15 blocks typed in (11 study, 4 own: ${d.study.activities.map((a) => a.name).join(', ')})`);
  await tab(1);
  await page.screenshot({ path: `${OUT}/k1-edit-tue.png`, fullPage: true });

  // This week, and back: skip, swaps and ticks from the session sheets and checkboxes.
  await page.click('button:has-text("This week")');
  const box = (day, text) => col(day).locator('div[role=button]', { hasText: text }).first();
  const flexBox = (day) => col(day).locator('div[role=button]:has(svg.lucide-shuffle)').first();
  const tick = (l) => l.locator('[role=checkbox]').click();
  const swap = async (l, unitId) => { await l.click(); await dlg.locator('select').selectOption({ value: unitId }); await dlg.locator('button[aria-label=Close]').click(); };
  const prev = () => page.click('button[aria-label="Previous week"]');

  await tab(3); await swap(flexBox(3), 'u5');                                  // b07 Thu 21 → Embedded
  await tab(2); await tick(box(2, code('u4')));                                // b05 Wed 20 (moved to 5pm)
  await prev();                                                                // week of 11 Jan
  await tab(5); await box(5, code('u1')).click(); await dlg.locator('button:has-text("Skip this one")').click(); // b08 Sat 16
  await tick(flexBox(5));                                                      // b09 Sat 16
  await tab(6); await swap(box(6, code('u2')), 'u4'); await tick(box(6, code('u4'))); // b10 Sun 17 → SPM, ticked
  await tab(3); await tick(flexBox(3));                                        // b07 Thu 14
  await tab(4); await tick(box(4, code('u5')));                                // b11 Fri 15 (a clash: still tickable)
  await prev();                                                                // week of 4 Jan
  await tab(3); await tick(box(3, code('u5'))); await tick(flexBox(3));        // b06, b07 Thu 7
  d = await store();
  pass(d.study.changes.length === 3 && d.study.done.length === 7, `3 changes (1 skip, 2 swaps) and the 7 ticks that have a block`);
  pass(d.study.done.find((x) => x.key.endsWith('@2027-01-15')).mins === 60, 'the tick on b11 (Fri 15) saves the whole block, 60 min (the mock has 45)');

  // On screen, before the 2 ticks with no block and the 45-min one (the screens can't make those).
  await page.click('button:has-text("This week")').catch(() => {});
  await page.goto(URL + '/study/');
  let main = await page.locator('main').innerText();
  pass(/1h\s*of 8h 45m studied/.test(main) && main.includes('5 days streak'), 'stats card from the screens alone: 1h of 8h 45m, 5 days streak (mock: 1h 45m, 6 days, see below)');

  // Add what the screens can't: 180 min on 5 Jan and 45 min on 19 Jan with no block, and b11's tick as 45 min.
  await page.evaluate((ticks) => {
    const d = JSON.parse(localStorage.getItem('schoolmate:v1'));
    d.study.done = d.study.done.map((x) => (x.key.endsWith('@2027-01-15') ? { ...x, mins: 45 } : x));
    for (const t of ticks) d.study.done.push({ key: `manual-${t.date}@${t.date}`, date: t.date, unitId: t.unitId, mins: t.minutes, at: 0 });
    localStorage.setItem('schoolmate:v1', JSON.stringify(d));
  }, mock.ticks.filter((t) => !t.blockId));
  await page.reload();
  main = await page.locator('main').innerText();
  pass(/1h 45m\s*of 8h 45m studied/.test(main) && main.includes('6 days streak'), 'with those added: 1h 45m of 8h 45m studied, 6 days streak');
  await page.screenshot({ path: `${OUT}/k2-this-week.png`, fullPage: true });

  // What the screen shows: ↷ and clash boxes, and why b10 moved on Sunday.
  await tab(6);
  await box(6, code('u2')).click();
  const why = await dlg.innerText();
  pass(why.includes('8:15am – 9:45am') && why.includes('Usually 10am') && why.includes('SCS 302 (extra class)'), 'Sun 24: b10 at 8:15–9:45am, "Usually 10am. Moved because SCS 302 (extra class) is on then."');
  await dlg.locator('> div').last().screenshot({ path: `${OUT}/k3-sunday-sheet.png` });
  await dlg.locator('button[aria-label=Close]').click();
  await prev();
  await tab(1);
  const tue = await col(1).innerText();
  pass((tue.match(/↷/g) || []).length === 2 && tue.includes('SCS 306') && tue.includes('SCS 302'), 'Tue 12: SCS 306 and the Flex (SCS 302) both ↷ around the moved Cloud lecture');
  await page.screenshot({ path: `${OUT}/k4-tue-12.png`, fullPage: true });
  await tab(3);
  pass((await box(3, code('u5')).innerText()).includes('Clashes with a class'), 'Thu 14: SCS 310 says "Clashes with a class" (the make-up class leaves no room)');

  // The engine on what the screens saved.
  fs.writeFileSync(`${OUT}/kevin-saved.json`, JSON.stringify(await store()));
  let report = '';
  try { report = execSync(`npx tsx scripts/test-study-mock.mts --data ${OUT}/kevin-saved.json`, { cwd: root }).toString(); } catch (e) { report = e.stdout.toString(); }
  const bad = report.split('\n').filter((l) => l.startsWith('✗'));
  pass(bad.length === 0, `engine on the typed-in data: ${report.split('\n').filter((l) => l.startsWith('✓')).length} checks match${bad.length ? '\n  ' + bad.join('\n  ') : ''}`);

  // Desktop picture of the week of 11 Jan.
  const dctx = await b.newContext({ viewport: { width: 1360, height: 1000 } });
  await dctx.clock.install({ time: new Date('2027-01-21T12:00') });
  await dctx.addInitScript((data) => { localStorage.setItem('schoolmate:v1', data); const n = new Date(); localStorage.setItem('schoolmate:intro-day', `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`); }, JSON.stringify(await store()));
  const dp = await dctx.newPage(); dp.on('pageerror', (e) => errors.push(e.message));
  await dp.goto(URL + '/study/'); await dp.click('button[aria-label="Previous week"]');
  await dp.screenshot({ path: `${OUT}/k5-desktop-week-11.png`, fullPage: true });

  pass(errors.length === 0, 'no errors ' + errors.join(' | '));
  await b.close();
})();
