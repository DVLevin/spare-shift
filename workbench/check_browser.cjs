// Drives Workbench.html in a headless browser through the whole Phase 0 path. Not part of npm test.
// It uses a Playwright that is already installed elsewhere; this repository adds no dependency.
//   PLAYWRIGHT_PATH=/path/to/node_modules/playwright node workbench/check_browser.cjs
// CHROME_PATH may point to a browser binary. No network: every http(s) request is blocked.
'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

if (!process.env.PLAYWRIGHT_PATH) {
  console.error('Set PLAYWRIGHT_PATH to an installed Playwright package (the folder that holds its package.json).');
  process.exit(2);
}
const { chromium } = require(process.env.PLAYWRIGHT_PATH);

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map((k) => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  }
  return JSON.stringify(value);
}
const nodeDigest = (card) => {
  const { digest, ...body } = card;
  return crypto.createHash('sha256').update(canonical(body), 'utf8').digest('hex');
};
const ARTIFACT = crypto.createHash('sha256').update('patch 1: renew by book id').digest('hex');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true });
  const problems = [];
  const steps = [];
  const step = (name, detail = '') => {
    steps.push(name);
    console.log('ok  ' + name + (detail ? ': ' + detail : ''));
  };
  try {
    const context = await browser.newContext({ viewport: { width: 1200, height: 900 } });
    await context.route(/^https?:/, (r) => r.abort());
    const page = await context.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error') problems.push('console: ' + m.text());
    });
    page.on('pageerror', (e) => problems.push('page error: ' + e.message));
    const url = pathToFileURL(path.resolve(__dirname, '..', 'Workbench.html')).href;
    await page.goto(url + '#board');
    await page.waitForSelector('#page .issue');

    const notice = () => page.locator('#note').innerText();
    const noError = async (what) => {
      const cls = await page.locator('#note').getAttribute('class');
      assert(!/\berr\b/.test(cls || ''), what + ' failed: ' + (await notice()));
    };
    const as = async (who) => {
      await page.selectOption('#actor', who);
      await page.waitForFunction((w) => document.querySelector('#actor').value === w, who);
    };
    const go = async (hash) => {
      await page.evaluate((h) => (location.hash = h), hash);
      await page.waitForFunction((h) => location.hash === '#' + h, hash);
    };
    const confirm = async () => {
      await page.waitForSelector('#confirm[open]');
      await page.click('#confirmBtn');
    };
    const state = () => page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('spare-shift-demo')))));

    // 1. Nominate in plain words.
    await as('alex');
    await go('nominate');
    await page.fill('#nominate [name=who]', 'A volunteer at the reserve desk');
    await page.fill('#nominate [name=goal]', 'Read the pickup date on a faded label');
    await page.fill('#nominate [name=worked]', 'They read the date aloud without help');
    await page.click('#nominate button.primary');
    await page.waitForFunction(() => location.hash === '#brief/TRY-04');
    await noError('nominate');
    step('nominate in plain words', 'TRY-04 is in intake');

    // 2. Admit with a card. The first try leaves out a Then, and the board names it.
    await as('lea');
    await go('brief/TRY-04');
    await page.waitForSelector('#admit');
    await page.fill('#admit [name=title]', 'Read a faded label');
    await page.fill('#admit [name=claim]', 'A desk volunteer can read the pickup date on a faded label.');
    await page.fill('#admit [name=given1]', 'a faded sample label');
    await page.fill('#admit [name=when1]', 'a volunteer looks for the pickup date');
    await page.fill('#admit [name=refute]', 'A patch that only darkens the colour key still fails.');
    await page.fill('#admit [name=inputs]', 'A fictional sample label');
    await page.fill('#admit [name=scope_not]', 'Real patron data');
    await page.fill('#admit [name=accept_if]', 'Lea uses the new label in the demo.');
    await page.check('#admit [name=consent]');
    await page.click('#admit button.primary');
    await page.waitForFunction(() => /scenario 1 has no then/.test(document.querySelector('#note').textContent));
    step('admit refuses a card without a Then', await notice());
    await page.fill('#admit [name=then1]', 'they read the date aloud correctly');
    await page.click('#admit button.primary');
    await page.waitForFunction(() => /admitted/i.test(document.querySelector('#note').textContent));
    await noError('admit');
    let s = await state();
    const tryCard = s.issues.find((i) => i.id === 'TRY-04').card;
    assert.equal(tryCard.digest, nodeDigest(tryCard));
    assert.equal(s.issues.find((i) => i.id === 'TRY-04').steward, 'lea');
    step('admit with a card', 'digest in the browser ' + tryCard.digest.slice(0, 12) + ' equals node:crypto');

    // 3. Ballot, 5 minutes, as Alex on LIB-01.
    await as('alex');
    await go('brief/LIB-01');
    await page.waitForSelector('#ballot');
    await page.selectOption('#ballot [name=role]', 'build');
    await page.selectOption('#ballot [name=minutes]', '5');
    await page.fill('#ballot [name=reason]', 'I can make the handler renew by book id.');
    await page.click('#ballot button.primary');
    await page.waitForFunction(() => /Ballot saved/.test(document.querySelector('#note').textContent));
    step('ballot', 'Alex offers build for 5 minutes');

    // Sealed: Rin sees counts, not Alex's name, and no ballot event of Alex.
    await as('rin');
    await go('brief/LIB-01');
    await page.waitForSelector('#page .coverage');
    const pills = await page.locator('#page .pill').allTextContents();
    assert(!pills.some((p) => p.includes('Alex')), 'Rin sees Alex on a role: ' + pills.join(', '));
    const coverageText = await page.locator('#page .coverage').innerText();
    assert(/Build 1/.test(coverageText) && /Check 1/.test(coverageText), coverageText);
    await go('board');
    await page.waitForSelector('.ledger');
    const rinLedger = await page.locator('.ledger').innerText();
    assert(/Alex · nominate/.test(rinLedger), 'the public nomination should be in the ledger');
    assert(!/Alex · ballot/.test(rinLedger), 'Rin sees the ballot event of Alex');
    step('sealed view for Rin', coverageText.replace(/\s+/g, ' ').trim());

    // 4. Close.
    await as('lea');
    await go('board');
    await page.click('button[data-action=close]');
    await confirm();
    await page.waitForFunction(() => location.hash === '#work');
    await noError('close');
    step('close', 'LIB-01 selected');

    // 5. Research handoff.
    await as('alex');
    await go('work');
    await page.click('button[data-action=claim]');
    await page.waitForSelector('#delivery');
    await noError('claim research');
    const lease = await page.locator('#page').innerText();
    assert(/5 minutes/.test(lease), 'lease from the ballot is not shown as 5 minutes');
    await page.fill('#delivery [name=note]', 'Reproduced: with reversed rows the label-only button renews The Hobbit.');
    await page.click('#delivery button.primary');
    await page.waitForFunction(() => /Evidence recorded/.test(document.querySelector('#note').textContent));
    step('research handoff', 'lease taken from the 5 minute ballot');

    // 6. Build handoff with an artifact digest.
    await page.click('button[data-action=claim]');
    await page.waitForSelector('#delivery [name=artifact]');
    await page.fill('#delivery [name=note]', 'Patch 1: the handler renews by book id, not by row.');
    await page.fill('#delivery [name=artifact]', ARTIFACT);
    await page.click('#delivery button.primary');
    await page.waitForFunction(() => /Evidence recorded/.test(document.querySelector('#note').textContent));
    step('build handoff', 'artifact ' + ARTIFACT.slice(0, 12));

    // 7. Self-check refused.
    await page.click('button[data-action=claim]');
    await page.waitForFunction(() => document.querySelector('#note').classList.contains('err'));
    const refusal = await notice();
    assert(/author/.test(refusal), refusal);
    step('self-check refused', refusal);

    // 8. Independent check by Rin, on the same artifact.
    await as('rin');
    await go('work');
    await page.click('button[data-action=claim]');
    await page.waitForSelector('#delivery [name=result]');
    await noError('claim check');
    await page.fill('#delivery [name=note]', 'Reversed and original order: only Dune changes.');
    await page.selectOption('#delivery [name=result]', 'pass');
    await page.fill('#delivery [name=artifact]', ARTIFACT);
    await page.click('#delivery button.primary');
    await page.waitForFunction(() => /Evidence recorded/.test(document.querySelector('#note').textContent));
    s = await state();
    assert.equal(s.work.verdict.artifact_digest, ARTIFACT);
    assert.equal(s.work.verdict.card_digest, s.issues.find((i) => i.id === 'LIB-01').card.digest);
    step('independent check', 'verdict pass on patch ' + s.work.verdict.patch);

    // 9. Accept.
    await as('lea');
    await go('work');
    await page.click('button[data-action=accept]');
    await confirm();
    await page.waitForFunction(() => /Accepted/.test(document.querySelector('#page').textContent));
    await noError('accept');
    step('accept');

    // 10. Record use.
    await page.waitForSelector('#use');
    await page.selectOption('#use [name=use]', 'confirmed');
    await page.fill('#use [name=note]', 'A borrower renewed Dune in the demo fixture.');
    await page.click('#use button.primary');
    await page.waitForFunction(() => /Use recorded/.test(document.querySelector('#note').textContent));
    await noError('record use');
    assert(/Confirmed/.test(await page.locator('#page').innerText()));
    step('record use', 'Confirmed');

    // 11. Next round.
    await page.click('button[data-action=next]');
    await confirm();
    await page.waitForFunction(() => /R-02/.test(document.querySelector('#rev').textContent));
    await noError('next round');
    s = await state();
    assert.equal(s.round, 'R-02');
    assert.equal(s.issues.find((i) => i.id === 'LIB-01').status, 'closed');
    step('next round', 'R-02 is open');

    // The ledger shows timestamps, and the R-01 events are still there.
    await go('board');
    await page.waitForSelector('.ledger li');
    const stamps = await page.locator('.ledger time').allTextContents();
    assert(stamps.length >= 12 && stamps.every((t) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(t)), stamps.join(' | '));
    assert(/R-01/.test(await page.locator('.ledger').innerText()));
    step('ledger shows timestamps', stamps.length + ' events, first ' + stamps.at(-1));

    // The seeded card digests in the browser equal node:crypto over canonical JSON.
    for (const i of s.issues.filter((x) => x.card)) assert.equal(i.card.digest, nodeDigest(i.card), i.id);
    const sample = 'Dune’s “due” date 😀';
    assert.equal(await page.evaluate((x) => Shift.sha256(x), sample), crypto.createHash('sha256').update(sample).digest('hex'));
    step('browser digests equal Node digests', s.issues.filter((x) => x.card).length + ' cards');

    await context.close();
  } finally {
    await browser.close();
  }
  if (problems.length) {
    console.error('FAIL: console errors\n' + problems.join('\n'));
    process.exit(1);
  }
  console.log('PASS: browser path ran with no console errors (' + steps.length + ' steps).');
})().catch((err) => {
  console.error('FAIL: ' + (err && err.message ? err.message : err));
  process.exit(1);
});
