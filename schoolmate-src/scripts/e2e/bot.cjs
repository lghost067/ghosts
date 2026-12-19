// The Schoolmate bot with a fake Gemini (window.__SCHOOLMATE_FAKE_BOT__), so no quota is used: the glowing button,
// the chat, streaming + formatting, sharing off/on (what's sent), history after a reload, clear, the 30-a-day cap.
// Then without the fake: not signed in → "Sign in to chat with Schoolmate".
const { chromium, devices } = require('playwright');
const OUT = process.env.OUT || '/tmp/schoolmate-e2e'; require('fs').mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://localhost:8765/ghosts/schoolmate';
const pass = (c, m) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}`);

(async () => {
  const b = await chromium.launch();
  const errors = [];
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  await ctx.clock.install({ time: new Date('2026-12-21T09:00') });
  await ctx.addInitScript(() => {
    const n = new Date(); localStorage.setItem('schoolmate:intro-day', `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`);
    window.__botCalls = [];
    window.__SCHOOLMATE_FAKE_BOT__ = (history, message, context) => {
      window.__botCalls.push({ history: history.length, message, context });
      return `Here's the plan for **${message.slice(0, 20)}**:\n\n- Review your notes\n- Do *past papers*\n\n1. First \`step\`\n2. Second step`;
    };
  });
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(URL + '/');
  const btn = page.locator('button[aria-label="Ask Schoolmate"]');
  await btn.waitFor();
  pass(await btn.isVisible() && (await btn.getAttribute('class')).includes('sm-bot-glow'), 'the glowing "Ask Schoolmate" button is on Today');
  await page.screenshot({ path: `${OUT}/b1-button.png` });
  const fab = await page.locator('button[aria-label="Quick add deadline"]').boundingBox();
  const bb = await btn.boundingBox();
  pass(bb.y + bb.height <= fab.y, 'it sits above the + button on a phone (no overlap)');

  await btn.click();
  const panel = page.locator('[role=dialog][aria-label="Schoolmate chat"]');
  let t = await panel.innerText();
  pass(t.includes('I’m Schoolmate') && t.includes('Google’s Gemini') && t.includes('Help me plan my study week'), 'chat opens: hello, the Gemini privacy note, suggestions');
  const share = panel.getByRole('checkbox', { name: /Let Schoolmate see/ });
  pass((await share.getAttribute('aria-checked')) === 'false', 'sharing my data is off by default');
  await page.screenshot({ path: `${OUT}/b2-empty.png` });

  await panel.locator('button:has-text("Help me plan my study week")').click();
  const answer = panel.locator('[data-bot-answer]').last();
  await page.waitForFunction(() => document.querySelector('[data-bot-answer]')?.textContent.includes('Second step'));
  let calls = await page.evaluate(() => window.__botCalls);
  pass(calls.length === 1 && calls[0].message === 'Help me plan my study week' && calls[0].context === null, 'a suggestion sends it, with no data (sharing off)');
  pass(await answer.locator('strong').count() === 1 && await answer.locator('ul li').count() === 2 && await answer.locator('ol li').count() === 2 && await answer.locator('em').count() === 1 && await answer.locator('code').count() === 1, 'the answer is formatted: bold, bullets, numbered list, italics, code');

  await share.click();
  await panel.getByLabel('Message').fill('What should I focus on?');
  await panel.getByLabel('Message').press('Enter');
  await page.waitForFunction(() => window.__botCalls.length === 2 && document.querySelectorAll('[data-bot-answer]').length === 2 && document.querySelectorAll('[data-bot-answer]')[1].textContent.includes('Second step'));
  calls = await page.evaluate(() => window.__botCalls);
  const c = calls[1].context || '';
  pass(calls[1].history === 2 && c.includes('My Schoolmate data') && c.includes('Attendance (80% rule)') && c.includes('skips used'), 'sharing on: the next question carries my data summary and the chat so far');
  pass(!/Dr\.|Prof\.|Mr\.|Ms\.|LH \d|Lab \d|Hall/.test(c), 'the summary has no lecturer names or venues (sample data)');
  await page.screenshot({ path: `${OUT}/b3-chat.png` });

  // History stays after a reload, and sharing stays on.
  await page.reload();
  await btn.click();
  t = await panel.innerText();
  pass(t.includes('Help me plan my study week') && t.includes('What should I focus on?') && (await share.getAttribute('aria-checked')) === 'true', 'after a reload: the chat and the sharing choice are still there');

  // Clear.
  await panel.locator('button[aria-label="Clear chat"]').click();
  pass(!(await panel.innerText()).includes('What should I focus on?') && (await panel.innerText()).includes('I’m Schoolmate'), 'Clear chat empties it');

  // Daily cap: 30 a day.
  await page.evaluate(() => { const n = new Date(); localStorage.setItem('schoolmate:bot-count:test', JSON.stringify({ day: `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`, n: 29 })); });
  await page.reload(); await btn.click();
  t = await panel.innerText();
  pass(t.includes('1 of 30 messages left today'), 'with 29 used: "1 of 30 messages left today"');
  await panel.getByLabel('Message').fill('last one');
  await panel.getByLabel('Message').press('Enter');
  await page.waitForFunction(() => window.__botCalls.length === 1 && document.querySelector('[data-bot-answer]')?.textContent.includes('Second step'));
  t = await panel.innerText();
  pass(t.includes('used today’s 30 messages') && await panel.getByLabel('Message').isDisabled() && await panel.locator('button[aria-label=Send]').isDisabled(), 'the 30th sent, then the box is off: "You’ve used today’s 30 messages"');
  await page.screenshot({ path: `${OUT}/b4-cap.png` });
  await panel.locator('button[aria-label="Close chat"]').click();
  pass(await btn.isVisible(), 'closing brings the button back');

  // Desktop: a side panel.
  const dctx = await b.newContext({ viewport: { width: 1360, height: 900 } });
  await dctx.addInitScript(() => {
    const n = new Date(); localStorage.setItem('schoolmate:intro-day', `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`);
    window.__SCHOOLMATE_FAKE_BOT__ = () => '**Tip:** study in 45-minute blocks.';
  });
  const dp = await dctx.newPage(); dp.on('pageerror', (e) => errors.push(e.message));
  await dp.goto(URL + '/study/');
  await dp.locator('button[aria-label="Ask Schoolmate"]').click();
  await dp.waitForTimeout(600); // the pop-in animation
  const box = await dp.locator('[role=dialog][aria-label="Schoolmate chat"]').boundingBox();
  pass(box.width === 400 && box.x + box.width <= 1360 - 20, 'desktop: a 400px panel in the bottom-right corner');
  await dp.screenshot({ path: `${OUT}/b5-desktop.png` });

  // A bot that never answers: "Thinking…" after 4s, then "took too long" (limit shortened to 6s for the test).
  const hctx = await b.newContext({ ...devices['Pixel 7'] });
  await hctx.addInitScript(() => {
    const n = new Date(); localStorage.setItem('schoolmate:intro-day', `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`);
    window.__SCHOOLMATE_FAKE_BOT__ = () => new Promise(() => {});
    window.__SCHOOLMATE_BOT_TIMEOUT__ = 6000;
  });
  const hp = await hctx.newPage(); hp.on('pageerror', (e) => errors.push(e.message));
  await hp.goto(URL + '/');
  await hp.locator('button[aria-label="Ask Schoolmate"]').click();
  const hpanel = hp.locator('[role=dialog][aria-label="Schoolmate chat"]');
  await hpanel.getByLabel('Message').fill('hello?');
  await hpanel.getByLabel('Message').press('Enter');
  await hp.waitForTimeout(4500);
  pass((await hpanel.innerText()).includes('Thinking…'), 'a slow answer: "Thinking…" after a few seconds');
  await hp.waitForSelector('[data-bot-error]', { timeout: 8000 }).catch(() => {});
  const err = await hpanel.locator('[data-bot-error]').innerText().catch(() => '');
  pass(err.includes('took too long') && err.includes('timeout') && (await hpanel.innerText()).includes('hello?'), 'no answer: "Schoolmate took too long…" with the code "timeout", the question kept');
  pass(!(await hpanel.getByLabel('Message').isDisabled()), '…and you can ask again');
  await hp.screenshot({ path: `${OUT}/b7-timeout.png` });

  // Debug mode (?botdebug=1, remembered): a "debug" tag, and each answer says how long each step took.
  await dp.goto(URL + '/?botdebug=1');
  await dp.locator('button[aria-label="Ask Schoolmate"]').click();
  const dpanel = dp.locator('[role=dialog][aria-label="Schoolmate chat"]');
  pass((await dpanel.innerText()).includes('debug'), 'debug mode: a "debug" tag in the header');
  await dpanel.getByLabel('Message').fill('speed test'); await dpanel.getByLabel('Message').press('Enter');
  await dp.waitForSelector('[data-bot-timing]');
  const timing = await dpanel.locator('[data-bot-timing]').innerText();
  pass(/first words \d+(\.\d)?s · done \d+(\.\d)?s/.test(timing), `…and timings under the answer ("${timing}")`);
  await dp.goto(URL + '/?botdebug=0'); await dp.locator('button[aria-label="Ask Schoolmate"]').click();
  pass(!(await dp.locator('[data-bot-timing]').count()) && !(await dpanel.innerText()).includes('debug'), '?botdebug=0 turns it off again');

  // The bug from the live test: questions that failed in a row must not break the next one.
  const fctx = await b.newContext({ ...devices['Pixel 7'] });
  await fctx.addInitScript(() => {
    const n = new Date(); localStorage.setItem('schoolmate:intro-day', `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`);
    window.__seen = [];
    let calls = 0;
    window.__SCHOOLMATE_FAKE_BOT__ = (history, message) => {
      window.__seen.push(history.map((h) => h.role[0]).join(''));
      calls++;
      if (calls === 2 || calls === 3) throw new Error('network down');
      return `answer to ${message}`;
    };
  });
  const fp = await fctx.newPage(); fp.on('pageerror', (e) => errors.push(e.message));
  await fp.goto(URL + '/');
  await fp.locator('button[aria-label="Ask Schoolmate"]').click();
  const fpanel = fp.locator('[role=dialog][aria-label="Schoolmate chat"]');
  for (const q of ['first', 'second', 'third', 'fourth']) {
    await fpanel.getByLabel('Message').fill(q); await fpanel.getByLabel('Message').press('Enter');
    await fp.waitForFunction((n) => window.__seen.length === n, ['first', 'second', 'third', 'fourth'].indexOf(q) + 1);
    await fp.waitForTimeout(300);
  }
  const seen = await fp.evaluate(() => window.__seen);
  const last = await fpanel.locator('[data-bot-answer]').last().innerText();
  pass(seen.join('|') === '|um|um|um' && last.includes('answer to fourth'), `after 2 failed questions in a row, the 4th still works; memory sent each time: ${seen.map((x) => x || '(none)').join(', ')}`);

  // No fake bot, not signed in: asked to sign in.
  const sctx = await b.newContext({ ...devices['Pixel 7'] });
  await sctx.addInitScript(() => { const n = new Date(); localStorage.setItem('schoolmate:intro-day', `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`); });
  const sp = await sctx.newPage(); sp.on('pageerror', (e) => errors.push(e.message));
  await sp.goto(URL + '/');
  await sp.locator('button[aria-label="Ask Schoolmate"]').click();
  await sp.waitForSelector('text=Sign in to chat with Schoolmate', { timeout: 15000 }).catch(() => {});
  const st = await sp.locator('[role=dialog]').innerText();
  pass(st.includes('Sign in to chat with Schoolmate') && !(await sp.getByLabel('Message').count()), 'not signed in: "Sign in to chat with Schoolmate", no message box');
  await sp.screenshot({ path: `${OUT}/b6-signin.png` });

  pass(errors.length === 0, 'no errors ' + errors.join(' | '));
  await b.close();
})();
