// The Kevin study-planner mock (test/fixtures/study/mock-kevin.json), typed in through the screens on a phone with the
// clock at Thu 21 Jan 2027: plan settings, all 15 blocks, the skip and the 2 swaps, every tick (one as 45 min), the 2
// sessions with no block (Log a session). Then the saved data is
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
  await box(4, code('u5')).click();                                            // …stopped after 45 min
  pass((await dlg.getByLabel('Minutes studied').inputValue()) === '60', 'a ticked block starts at the whole block (60 min)');
  await dlg.locator('button:text-is("45m")').click();
  await dlg.locator('> div').last().screenshot({ path: `${OUT}/k6-minutes.png` });
  await dlg.locator('button[aria-label=Close]').click();
  await prev();                                                                // week of 4 Jan
  await tab(3); await tick(box(3, code('u5'))); await tick(flexBox(3));        // b06, b07 Thu 7

  // Study with no block: 180 min on Tue 5 Jan (before the semester) and 45 min on Tue 19 Jan (a reading day).
  for (const t of mock.ticks.filter((x) => !x.blockId)) {
    await page.click('button:has-text("Log a session")');
    await dlg.locator('select').selectOption({ value: t.unitId });
    await dlg.locator('input[type=date]').fill(t.date);
    await dlg.getByLabel('Minutes studied').fill(String(t.minutes));
    if (t.date === '2027-01-19') await dlg.locator('> div').last().screenshot({ path: `${OUT}/k7-log.png` });
    await dlg.locator('button:has-text("Log it")').click();
  }
  d = await store();
  pass(d.study.changes.length === 3 && d.study.done.length === 9 && d.study.done.filter((x) => x.key.startsWith('log:')).length === 2, '3 changes (1 skip, 2 swaps), 7 ticks and 2 logged sessions');
  pass(d.study.done.find((x) => x.key.endsWith('@2027-01-15')).mins === 45, 'b11 on Fri 15 saved as 45 min');

  // The week of 4 Jan shows the 5 Jan session under Tue, and tapping it opens it.
  await tab(1);
  const chip = page.locator('main .md\\:hidden button[title="Logged session"]');
  pass((await chip.innerText()).includes('SCS 306') && (await chip.innerText()).includes('3h'), 'Tue 5 Jan: a "SCS 306 3h" logged chip');
  await chip.click();
  pass((await dlg.getByLabel('Minutes studied').inputValue()) === '180' && (await dlg.innerText()).includes('Logged session'), 'tap it: the logged session, 180 min, to edit or delete');
  await dlg.locator('button:has-text("Cancel")').click();

  await page.goto(URL + '/study/');
  let main = await page.locator('main').innerText();
  pass(/1h 45m\s*of 8h 45m studied/.test(main) && main.includes('6 days streak'), 'all typed in: 1h 45m of 8h 45m studied, 6 days streak (the mock\'s numbers)');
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
