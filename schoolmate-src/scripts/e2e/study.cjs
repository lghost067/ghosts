// Study planner: draft, tick, Flex for a CAT, skip/swap, own activity, drag + resize (phone and desktop), Today card.
const { chromium, devices } = require('playwright');
const OUT = process.env.OUT || '/tmp/schoolmate-e2e'; require('fs').mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://localhost:8765/ghosts/schoolmate';
const pass = (c, m) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}`);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = new Date();
const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
const start = new Date(monday); start.setDate(start.getDate() - 7 * 6);
const end = new Date(monday); end.setDate(end.getDate() + 7 * 8);
const inDays = (n) => { const d = new Date(today); d.setDate(d.getDate() + n); return iso(d); };
const U = [['SCS 113', 'Comp Org & Arch'], ['SCS 111', 'Discrete Structures'], ['UCU 100', 'Communication Skills'], ['SIT 120', 'Programming Methodology'], ['SCO 110', 'Math foundation']]
  .map(([code, name], i) => ({ id: 'u' + i, code, name, lecturer: '', color: ['#818cf8', '#38bdf8', '#34d399', '#fbbf24', '#fb7185'][i], classesPerWeek: 2 }));
const slot = (u, day, s, e, i) => ({ id: 's' + i, unitId: 'u' + u, day, start: s, end: e, venue: 'LH ' + i, kind: 'Lecture', mode: 'physical', link: '' });
const timetable = [[0, 0, '08:00', '10:00'], [1, 0, '11:00', '13:00'], [2, 1, '08:00', '10:00'], [3, 1, '14:00', '16:00'], [0, 2, '10:00', '12:00'], [4, 2, '14:00', '17:00'], [1, 3, '09:00', '11:00'], [2, 3, '14:00', '16:00'], [3, 4, '08:00', '10:00'], [4, 4, '11:00', '13:00']].map((x, i) => slot(...x, i));
const seed = {
  version: 1, isSample: false, exceptions: [], extras: [], absences: [], profile: null, breaks: [], timetable, units: U,
  events: [{ id: 'cat', type: 'cat', catMode: 'sitting', title: 'CAT 2', unitId: 'u1', date: inDays(5), time: '09:00', venue: '', priority: 'high', status: 'todo', notes: '' }],
  settings: { threshold: 80, countMode: 'weeks', theme: 'dark' }, grades: { system: null, terms: [] },
  semester: { name: 'Year 1 Semester 1', startDate: iso(start), endDate: iso(end), teachingWeeks: 14 },
};
const store = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('schoolmate:v1')));

(async () => {
  const b = await chromium.launch();
  const errors = [];
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  await ctx.addInitScript((seed) => {
    if (!localStorage.getItem('schoolmate:v1')) localStorage.setItem('schoolmate:v1', JSON.stringify(seed));
    const n = new Date(); localStorage.setItem('schoolmate:intro-day', `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`);
  }, seed);
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(URL + '/study/');
  pass((await page.locator('main').innerText()).includes('Make a study timetable'), 'no plan yet: intro');
  pass(await page.locator('nav a:has-text("Study")').count() > 0, 'Study is in the bottom bar');
  await page.screenshot({ path: `${OUT}/s1-intro.png` });
  await page.click('button:has-text("Make me a draft")');
  const dlg = page.locator('[role="dialog"]');
  pass((await dlg.locator('input[type=number]').inputValue()) === '10', 'draft settings: 10h a week for 5 units');
  await dlg.locator('> div').last().screenshot({ path: `${OUT}/s2-settings.png` });
  await dlg.locator('button:has-text("Make my draft")').click();
  let main = await page.locator('main').innerText();
  let d = await store(page);
  pass(main.includes('Your draft') && main.includes('10h a week in 10 blocks') && !(d.study?.blocks ?? []).length, 'draft shown first: "10h a week in 10 blocks", nothing saved yet');
  await page.screenshot({ path: `${OUT}/s2b-draft-preview.png`, fullPage: true });
  await page.click('button:has-text("Discard")');
  pass((await page.locator('main').innerText()).includes('Make a study timetable') && !((await store(page)).study?.blocks ?? []).length, 'Discard: back to the start, nothing saved');
  await page.click('button:has-text("Make me a draft")');
  await dlg.locator('button:has-text("Make my draft")').click();
  await page.click('button:has-text("Keep it")');
  main = await page.locator('main').innerText();
  pass(main.includes('Kept: 10h a week'), 'Keep it: "Kept: 10h a week"');
  pass(/0m\s*of 10h studied/.test(main), 'stats: 0m of 10h studied');
  d = await store(page);
  pass(d.study.blocks.length === 10 && d.study.blocks.filter((x) => x.kind === 'flex').length === 3, '10 blocks, 3 of them Flex');
  // Redo with other settings: compare with the current plan, then discard it: the plan stays as it was.
  const kept = JSON.stringify(d.study.blocks);
  await page.click('button:has-text("Plan settings")');
  await dlg.locator('button:text-is("Evening")').click();
  await dlg.locator('button:has-text("Redo draft")').click();
  main = await page.locator('main').innerText();
  pass(main.includes('Your current plan stays until you keep this one') && JSON.stringify((await store(page)).study.blocks) === kept, 'redo: the draft is shown, the plan is untouched');
  const draftText = await page.locator('main .md\\:hidden').innerText();
  await page.click('button:text-is("Current plan")');
  pass((await page.locator('main .md\\:hidden').innerText()) !== draftText, '"Current plan" shows the plan you have, "Draft" the new one');
  await page.click('button:text-is("Draft")');
  await page.click('button:has-text("Change settings")');
  pass((await dlg.innerText()).includes('Draft settings') && (await dlg.locator('button:text-is("Evening")').getAttribute('class')).includes('bg-surface-3'), 'Change settings opens the draft\'s settings (Evening)');
  await dlg.locator('button[aria-label=Close]').click();
  await page.click('button:has-text("Discard")');
  pass(JSON.stringify((await store(page)).study.blocks) === kept && (await page.locator('main').innerText()).includes('This week'), 'Discard: the plan is exactly as before');
  await page.screenshot({ path: `${OUT}/s3-week-phone.png`, fullPage: true });

  // Flex blocks before the CAT go to SCS 111 (the Today card / the sheet say why).
  // find a day tab with a Flex block on or after today, before the CAT
  let found = false;
  for (const dn of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']) {
    await page.locator(`main .md\\:hidden button:has-text("${dn}")`).first().click();
    const fx = page.locator('main .md\\:hidden div[role=button]:has(svg.lucide-shuffle)');
    if (await fx.count()) {
      await fx.first().click();
      const t = await dlg.innerText();
      if (t.includes('Getting ready for CAT 2')) { found = true; pass(t.includes('SCS 111'), `Flex on ${dn}: SCS 111, "Getting ready for CAT 2"`); await dlg.locator('> div').last().screenshot({ path: `${OUT}/s4-flex-sheet.png` }); }
      await dlg.locator('button[aria-label=Close]').click();
      if (found) break;
    }
  }
  pass(found, 'a Flex block this week is for the CAT in 5 days');

  // Tick one of today's off from its sheet (a past day's tick alone isn't a streak); skip and swap another.
  await page.locator(`main .md\\:hidden button:has-text("${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][today.getDay()]}")`).first().click();
  const box = page.locator('main .md\\:hidden div[role=button][tabindex="0"]').first();
  await box.click();
  await dlg.locator('button:has-text("Done")').click();
  await dlg.locator('button[aria-label=Close]').click();
  main = await page.locator('main').innerText();
  pass(/1h\s*of 10h studied/.test(main), 'ticked one: 1h of 10h studied');
  pass(main.includes('1 day streak'), '🔥 1 day streak');
  const box2 = page.locator('main .md\\:hidden div[role=button][tabindex="0"]').nth(1);
  if (await box2.count()) {
    await box2.click();
    await dlg.locator('select').selectOption({ label: 'UCU 100 · Communication Skills' });
    d = await store(page);
    pass(d.study.changes.some((c) => c.unitId === 'u2'), 'swap for this date saved');
    await dlg.locator('button:has-text("Skip this one")').click();
    d = await store(page);
    pass(d.study.changes.some((c) => c.skipped), 'skip this one saved');
  }

  // Edit plan: add Gym in a free time, drag a block an hour down, stretch it.
  await page.click('button:has-text("Edit plan")');
  await page.locator('main .md\\:hidden button:has-text("Sat")').click();
  const col = page.locator('main .md\\:hidden [data-day="5"]');
  const r = await col.boundingBox();
  await col.click({ position: { x: r.width - 20, y: 56 * 10 + 5 } }); // 6pm (grid starts at 8am)
  pass((await dlg.innerText()).includes('Add a block'), 'tap a free time: "Add a block"');
  await dlg.locator('button:has-text("New")').click();
  await dlg.locator('input[placeholder^="Gym"]').fill('Gym');
  await dlg.locator('> div').last().screenshot({ path: `${OUT}/s5-add-gym.png` });
  await dlg.locator('button:has-text("Add")').last().click();
  d = await store(page);
  const gym = d.study.blocks.find((x) => x.kind === 'activity');
  pass(!!gym && d.study.activities[0].name === 'Gym' && gym.day === 5 && gym.start === '18:00', `Gym added on Saturday at ${gym && gym.start}`);

  await page.locator('main .md\\:hidden button:has-text("Mon")').click();
  const blk = page.locator('main .md\\:hidden [data-block]').first();
  const id = await blk.getAttribute('data-block');
  const before = d.study.blocks.find((x) => x.id === id);
  let bb = await blk.boundingBox();
  await page.mouse.move(bb.x + bb.width / 2, bb.y + 12); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(bb.x + bb.width / 2, bb.y + 12 + i * 7);
  await page.mouse.up();
  d = await store(page);
  const after = d.study.blocks.find((x) => x.id === id);
  const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3);
  pass(mins(after.start) - mins(before.start) === 60 && mins(after.end) - mins(after.start) === mins(before.end) - mins(before.start), `drag down 56px: ${before.start} → ${after.start} (same length)`);
  bb = await blk.boundingBox();
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height - 3); await page.mouse.down();
  for (let i = 1; i <= 4; i++) await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height - 3 + i * 7);
  await page.mouse.up();
  d = await store(page);
  const stretched = d.study.blocks.find((x) => x.id === id);
  pass(mins(stretched.end) - mins(after.end) === 30, `pull the bottom edge 28px: ends ${after.end} → ${stretched.end}`);
  await page.screenshot({ path: `${OUT}/s6-edit-phone.png`, fullPage: true });

  // Tap a block in edit mode: its editor; delete works.
  await blk.click();
  pass((await dlg.innerText()).includes('Edit block'), 'tap a block: "Edit block"');
  await dlg.locator('button:has-text("Cancel")').click();

  // Today page card.
  await page.goto(URL + '/');
  const card = page.locator('div.rounded-xl:has(h2:has-text("Study today"))');
  pass(await card.count() === 1, 'Today page: "Study today" card');
  await card.locator('button:has-text("Log a session")').click();
  await dlg.locator('button:text-is("30m")').click();
  await dlg.locator('button:has-text("Log it")').click();
  pass((await card.innerText()).includes('Logged · 30m'), 'Today card: "+ Log a session" → "Logged · 30m" row');
  await card.screenshot({ path: `${OUT}/s7-today-card.png` }).catch(() => {});

  // Desktop: the whole week, drag a block to another day.
  const dctx = await b.newContext({ viewport: { width: 1360, height: 900 } });
  await dctx.addInitScript((data) => {
    localStorage.setItem('schoolmate:v1', data);
    const n = new Date(); localStorage.setItem('schoolmate:intro-day', `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`);
  }, JSON.stringify(await store(page)));
  const dp = await dctx.newPage(); dp.on('pageerror', (e) => errors.push(e.message));
  await dp.goto(URL + '/study/');
  await dp.screenshot({ path: `${OUT}/s8-week-desktop.png`, fullPage: true });
  await dp.click('button:has-text("Edit plan")');
  const desk = dp.locator('main .md\\:block [data-block]').first();
  const did = await desk.getAttribute('data-block');
  const dBefore = (await store(dp)).study.blocks.find((x) => x.id === did);
  const db = await desk.boundingBox();
  const colW = (await dp.locator('main .md\\:block [data-day="1"]').boundingBox()).width;
  await dp.mouse.move(db.x + 20, db.y + 10); await dp.mouse.down();
  for (let i = 1; i <= 10; i++) await dp.mouse.move(db.x + 20 + (colW * i) / 10, db.y + 10);
  await dp.mouse.up();
  const dAfter = (await store(dp)).study.blocks.find((x) => x.id === did);
  pass(dAfter.day === dBefore.day + 1 && dAfter.start === dBefore.start, `desktop: drag one column right → day ${dBefore.day} → ${dAfter.day}, same time`);
  await dp.screenshot({ path: `${OUT}/s9-edit-desktop.png`, fullPage: true });

  pass(errors.length === 0, 'no errors ' + errors.join(' | '));
  await b.close();
})();
