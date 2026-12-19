// Invite-only gate, driven by window.__SCHOOLMATE_FAKE_ACCESS__ (no Firebase): signed out → ask → waiting →
// cancel; turned down → ask again; approved → the app; the owner's card in Settings (approve, revoke, delete).
const { chromium, devices } = require('playwright');
const OUT = process.env.OUT || '/tmp/schoolmate-e2e'; require('fs').mkdirSync(OUT, { recursive: true });
const URL = process.env.URL || 'http://localhost:8765/ghosts/schoolmate';
const pass = (c, m) => console.log(`${c ? 'PASS' : 'FAIL'} ${m}`);

(async () => {
  const b = await chromium.launch();
  const errors = [];
  const open = async (access, path = '/') => {
    const ctx = await b.newContext({ ...devices['Pixel 7'] });
    await ctx.addInitScript((a) => {
      const n = new Date(); localStorage.setItem('schoolmate:intro-day', `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`);
      window.__SCHOOLMATE_FAKE_ACCESS__ = a;
    }, access);
    const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept());
    await page.goto(URL + path);
    await page.waitForTimeout(800);
    return page;
  };
  const text = (p) => p.locator('body').innerText();

  let p = await open({ status: 'signed-out' });
  let t = await text(p);
  pass(t.includes('Schoolmate is invite-only') && t.includes('Continue with Google') && !t.includes('Today’s classes') && !(await p.locator('nav a:has-text("Calendar")').count()), 'signed out: "invite-only" + sign in, no app, no navigation');
  pass(!(await p.locator('button[aria-label="Ask Schoolmate"]').count()) && !(await p.locator('button[aria-label="Quick add deadline"]').count()), '…no bot or + button either');
  await p.screenshot({ path: `${OUT}/g1-signed-out.png`, fullPage: true });
  await p.goto(URL + '/calendar/'); await p.waitForTimeout(600);
  pass((await text(p)).includes('Schoolmate is invite-only'), 'going straight to /calendar still shows the gate');

  p = await open({ status: 'none' });
  t = await text(p);
  pass(t.includes('Ask for access') && t.includes('Who are you?'), 'signed in, not asked yet: "Ask for access" with an optional note');
  await p.locator('textarea').fill('Kevin, BBIT at Strathmore');
  await p.screenshot({ path: `${OUT}/g2-ask.png`, fullPage: true });
  await p.click('button:has-text("Request access")');
  await p.waitForSelector('text=Request sent');
  pass((await text(p)).includes('opens by itself as soon as you’re approved'), 'Request access → "Request sent ✋ … opens by itself"');
  await p.screenshot({ path: `${OUT}/g3-pending.png`, fullPage: true });
  await p.click('button:has-text("Cancel request")');
  await p.waitForSelector('text=Ask for access');
  pass(true, 'Cancel request → back to "Ask for access"');

  p = await open({ status: 'denied' });
  t = await text(p);
  pass(t.includes('Not this time') && t.includes('Ask again'), 'turned down: "Not this time 😔" + Ask again');
  await p.click('button:has-text("Ask again")');
  await p.waitForSelector('text=Ask for access');
  pass(true, 'Ask again → "Ask for access"');

  p = await open({ status: 'approved' });
  t = await text(p);
  pass(t.includes('Today’s classes') || t.includes('Good'), 'approved: the app opens');
  await p.goto(URL + '/settings/'); await p.waitForTimeout(600);
  pass(!(await text(p)).includes('Who can use Schoolmate'), 'an approved (not owner) account has no access card in Settings');

  const reqs = [
    { uid: 'k', email: 'kev@example.com', name: 'Kevin', note: 'BBIT, Strathmore', status: 'pending', requestedAt: Date.now() - 3600e3 },
    { uid: 'a', email: 'ann@example.com', name: 'Ann', note: '', status: 'approved', requestedAt: Date.now() - 86400e3 * 2, decidedAt: Date.now() - 86400e3 },
  ];
  p = await open({ status: 'approved', admin: true, requests: reqs }, '/settings/');
  const card = p.locator('div.rounded-xl:has(h2:has-text("Who can use Schoolmate"))');
  t = await card.innerText();
  pass(t.includes('Waiting (1)') && t.includes('Approved (1)') && t.includes('Kevin') && t.includes('“BBIT, Strathmore”') && t.includes('Asked about 1 hour ago'), 'owner: "Who can use Schoolmate" with Kevin waiting (note, when he asked)');
  await card.screenshot({ path: `${OUT}/g4-owner.png` });
  await card.locator('[data-request="kev@example.com"] button:has-text("Approve")').click();
  await p.waitForTimeout(300);
  t = await card.innerText();
  pass(t.includes('Approved (2)') && t.includes('No one waiting'), 'Approve → Kevin moves to Approved');
  await card.locator('button:has-text("Approved (")').click();
  await card.locator('[data-request="kev@example.com"] button:has-text("Revoke")').click();
  await p.waitForTimeout(300);
  t = await card.innerText();
  pass(t.includes('Not approved (1)'), 'Revoke → Not approved');
  await card.locator('button:has-text("Not approved (")').click();
  await card.locator('[data-request="kev@example.com"] button:has-text("Delete")').click();
  await p.waitForTimeout(300);
  pass((await card.innerText()).includes('No one turned down'), 'Delete → gone (he can ask again)');

  // The real gate (no fake): automation normally turns it off, so pretend to be a normal browser.
  const real = async (cache) => {
    const ctx = await b.newContext({ ...devices['Pixel 7'] });
    await ctx.addInitScript((c) => {
      Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true });
      const n = new Date(); localStorage.setItem('schoolmate:intro-day', `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`);
      if (c) localStorage.setItem('schoolmate:access', JSON.stringify(c));
    }, cache);
    const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(URL + '/'); await page.waitForTimeout(3000);
    return page;
  };
  p = await real(null);
  pass((await text(p)).includes('Schoolmate is invite-only'), 'real gate, a stranger: "invite-only" within 3s (not stuck loading)');
  p = await real({ uid: 'someone', status: 'approved', admin: false });
  pass((await text(p)).includes('Schoolmate is invite-only'), 'real gate, approved before on this device but signed out now: the gate, not the app');

  pass(errors.length === 0, 'no errors ' + errors.join(' | '));
  await b.close();
})();
