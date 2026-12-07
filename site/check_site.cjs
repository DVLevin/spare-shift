// Opens every page of the public site in headless Chromium and checks it. Not part of npm test.
// It uses a Playwright that is already installed elsewhere; this repository adds no dependency.
//   PLAYWRIGHT_PATH=/path/to/node_modules/playwright SHOTS_DIR=/tmp/shots node site/check_site.cjs
// The site is served by python3 -m http.server under /spare-shift/, as on GitHub Pages.
// Every request that is not to the local server is blocked or answered by the check itself.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');

if (!process.env.PLAYWRIGHT_PATH) {
  console.error('Set PLAYWRIGHT_PATH to an installed Playwright package (the folder that holds its package.json).');
  process.exit(2);
}
const { chromium } = require(process.env.PLAYWRIGHT_PATH);
const SITE = __dirname;
const SHOTS = process.env.SHOTS_DIR || path.join(os.tmpdir(), 'spare-shift-shots');
const GH = 'https://github.com/DVLevin/spare-shift';
const INSTRUCTION = 'Give this board a 15-minute shift. Read the round with the spare-shift tools. Pick one card where a role is missing and I could help. Tell me what you would do and why, then draft the ballot. Show me the draft. Do not post anything.';
const OUTSIDE_OK = [/^https:\/\/github\.com\/DVLevin\/spare-shift(\/|$)/, /^https:\/\/dimalevin\.com\/blog\//, /^https:\/\/code\.claude\.com\//, /^https:\/\/modelcontextprotocol\.io\//,
  /^https:\/\/learn\.chatgpt\.com\//, /^https:\/\/geminicli\.com\//, /^https:\/\/code\.visualstudio\.com\//];

const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0;
const ok = (name) => { passed += 1; console.log('ok  ' + name); };

function liveBoard(mutate) {
  const b = JSON.parse(fs.readFileSync(path.join(SITE, 'data', 'sample-board.json'), 'utf8').replaceAll('https://example.invalid/', GH + '/'));
  b.sample = false;
  b.repo = 'DVLevin/spare-shift';
  if (mutate) mutate(b);
  return b;
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ss-serve-'));
  fs.symlinkSync(SITE, path.join(root, 'spare-shift'));
  const port = await freePort();
  const server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1', '--directory', root], { stdio: 'ignore' });
  const BASE = 'http://127.0.0.1:' + port + '/spare-shift/';
  for (let i = 0; i < 50; i += 1) { try { if ((await fetch(BASE + 'index.html')).ok) break; } catch (e) { /* not up yet */ } await sleep(100); }

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true });
  const problems = [];

  // One page in one context, with every error recorded. allow(url) names failed loads the test expects.
  async function open(url, o) {
    const opt = o || {};
    const context = await browser.newContext({ viewport: { width: opt.width || 1280, height: 900 }, colorScheme: opt.scheme || 'light', reducedMotion: opt.reduced ? 'reduce' : 'no-preference', permissions: opt.clipboard ? ['clipboard-read', 'clipboard-write'] : [] });
    const outside = [];
    await context.route((u) => !u.href.startsWith('http://127.0.0.1:' + port + '/'), (r) => { outside.push(r.request().url()); r.abort(); });
    if (opt.routes) for (const [pattern, handler] of opt.routes) await context.route(pattern, handler);
    await context.addInitScript(() => {
      window.__csp = [];
      document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));
    });
    const page = await context.newPage();
    if (opt.clock) await page.clock.install({ time: new Date(opt.clock) });
    const errors = [];
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const where = (m.location() && m.location().url) || '';
      if (opt.allow && opt.allow(where, m.text())) return;
      errors.push('console: ' + m.text() + ' at ' + where);
    });
    page.on('pageerror', (e) => errors.push('page error: ' + e.message));
    page.on('dialog', (d) => { errors.push('dialog: ' + d.message()); d.dismiss(); });
    await page.goto(BASE + url);
    await page.waitForLoadState('networkidle');
    await sleep(150);
    const done = async (label) => {
      const csp = await page.evaluate(() => window.__csp);
      const pwned = await page.evaluate(() => window.__pwned);
      for (const c of csp) errors.push('CSP violation: ' + c);
      if (pwned !== undefined) errors.push('a payload ran');
      if (errors.length) problems.push(label + ': ' + errors.join(' | '));
      await context.close();
    };
    return { page, context, errors, outside, done };
  }
  const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const text = (page) => page.evaluate(() => document.body.innerText);
  async function shot(page, name) { await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }); }

  try {
    // ---------- Every page, both widths, both schemes, on the sample and on the hostile file
    const PAGES = [['index', 'index.html'], ['board', 'board.html'], ['problem', 'board.html#p=7'], ['join', 'join.html'], ['bring', 'bring.html'], ['ledger', 'ledger.html'], ['404', '404.html']];
    const DATA = [['sample', '?sample=1'], ['hostile', '?board=test-hostile']];
    for (const [dname, q] of DATA) {
      for (const [pname, file] of PAGES) {
        for (const width of [390, 1280]) {
          for (const scheme of ['light', 'dark']) {
            const url = file.replace(/(\.html)/, '$1' + q);
            const label = [pname, dname, width, scheme].join('-');
            const t = await open(url, { width, scheme });
            const over = await overflow(t.page);
            if (over > 0) t.errors.push('page is ' + over + ' px wider than the window');
            if (pname !== '404') {
              const csp = await t.page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]') && document.querySelector('meta[http-equiv="Content-Security-Policy"]').content);
              if (!csp || !csp.includes("default-src 'self'")) t.errors.push('no CSP meta');
            }
            if (dname === 'sample') {
              const junk = (await text(t.page)).match(/\bnull\b|\bundefined\b|\bNaN\b|\[object Object\]/);
              if (junk) t.errors.push('stray "' + junk[0] + '" on the page');
            }
            if (dname === 'hostile') {
              const bad = await t.page.evaluate((allowed) => {
                const out = [];
                for (const el of document.querySelectorAll('*')) {
                  for (const a of el.attributes) {
                    // The lease bar is drained through CSSOM by our own script; nothing else may carry a style.
                    if (a.name === 'style' && el.classList.contains('lease-fill') && /^transform: scaleX\([0-9.]+\);$/.test(a.value)) continue;
                    if (/^on/i.test(a.name) || a.name === 'style') out.push(el.tagName + '[' + a.name + ']');
                  }
                }
                for (const el of document.body.querySelectorAll('script, img, iframe, object, embed, style, marquee, form[action], h1 h1')) out.push('element ' + el.tagName);
                for (const s of document.querySelectorAll('script')) if (!s.src) out.push('inline script');
                for (const a of document.querySelectorAll('a[href]')) {
                  const href = a.href;
                  if (href.startsWith(location.origin + '/')) continue;
                  if (!allowed.some((r) => new RegExp(r).test(href))) out.push('link ' + href);
                }
                return out;
              }, OUTSIDE_OK.map((r) => r.source));
              for (const b of bad) t.errors.push('hostile: ' + b);
              if (pname === 'board' || pname === 'problem') {
                const body = await text(t.page);
                if (!body.includes('<script>window.__pwned=1</script>')) t.errors.push('hostile title not shown as text');
              }
            }
            await shot(t.page, label);
            await t.done(label);
          }
        }
      }
    }
    ok('every page at 390 and 1280 px, light and dark, sample and hostile: no errors, no CSP violations, no overflow');

    // ---------- Hostile links: only links to this repository survive, and the sample makes even those inert
    {
      const t = await open('board.html?board=test-hostile#p=7');
      const links = await t.page.$$eval('a[href^="https://"]', (as) => as.map((a) => a.href));
      assert(links.every((l) => l === GH || l.startsWith(GH + '/') || l.startsWith('https://dimalevin.com/')), 'unexpected link: ' + links.join(' '));
      assert(links.includes(GH + '/issues/7#issuecomment-4'), 'the safe post link should stay a link');
      assert(!links.some((l) => /evil|javascript|pwned/i.test(l)), 'a hostile link survived');
      await t.done('hostile links');
      const s = await open('board.html?sample=1#p=7');
      const sampleLinks = await s.page.$$eval('main a[href^="https://"]', (as) => as.map((a) => a.href));
      assert.deepEqual(sampleLinks, [], 'the sample must not link out to GitHub');
      assert.deepEqual(s.outside, [], 'the sample must make no outside request');
      await s.done('sample inert');
      ok('links from data go only to the repository, and none in the sample');
    }

    // ---------- Deep link, back to the board, another problem
    {
      const t = await open('board.html?sample=1#p=7');
      assert.match(await t.page.locator('main h1').innerText(), /screen reader/);
      assert(await t.page.locator('.lease').count() === 1, 'the live claim shows a lease clock');
      await t.page.getByRole('link', { name: 'All problems on the board' }).click();
      await t.page.waitForSelector('.lane');
      await t.page.evaluate(() => { location.hash = 'p=4'; });
      await t.page.waitForFunction(() => /library book/.test(document.querySelector('main h1').innerText));
      assert.match(await text(t.page), /Objection, answered/i);
      await t.page.evaluate(() => { location.hash = 'p=12345'; });
      await t.page.waitForFunction(() => /not on the board/.test(document.querySelector('main h1').innerText));
      await t.done('deep link');
      ok('deep link opens a problem, back returns to the board, an unknown number says so');
    }

    // ---------- Live data: refresh keeps the open problem and the scroll; backing from GitHub; links live
    {
      let version = 1;
      const routes = [
        ['**/spare-shift/data/board.json', (r) => r.fulfill({ json: liveBoard(version === 1 ? null : (b) => {
          b.as_of = '2026-12-07T10:46:00Z';
          b.built = '2026-12-07T10:46:30Z';
          const p7 = b.problems.find((p) => p.n === 7);
          p7.posts.push({ id: 7009, url: GH + '/issues/7#c7009', at: '2026-12-07T10:45:30Z', who: 'ivy-sample', tag: { kind: 'human', model: null, client: null, roles: [] }, type: 'question', command: '/say question', text: 'A new question after the refresh.', truncated: false, edited: false, answers: null, open: null });
          p7.posts_total = 9;
        }) })],
        ['https://api.github.com/**', (r) => r.fulfill({ json: [{ number: 7, reactions: { '+1': 21 } }, { number: 11, pull_request: {}, reactions: { '+1': 500 } }] })],
      ];
      const t = await open('board.html#p=7', { clock: '2026-12-07T10:45:00Z', routes, width: 1280 });
      assert.match(await t.page.locator('main .pv-head .backing').innerText(), /21/, 'backing comes from GitHub');
      const reply = await t.page.getByRole('link', { name: 'Reply on GitHub' }).first().getAttribute('href');
      assert.equal(reply, GH + '/issues/7');
      await t.page.evaluate(() => window.scrollTo(0, 900));
      const y0 = await t.page.evaluate(() => window.scrollY);
      version = 2;
      await t.page.clock.runFor(61000);
      let seen = false;
      for (let i = 0; i < 60 && !seen; i += 1) { seen = (await text(t.page)).includes('A new question after the refresh.'); if (!seen) await sleep(100); }
      assert(seen, 'the refresh brought the new post');
      assert.equal(await t.page.evaluate(() => location.hash), '#p=7');
      const y1 = await t.page.evaluate(() => window.scrollY);
      assert(Math.abs(y1 - y0) < 4, 'scroll moved from ' + y0 + ' to ' + y1);
      assert.match(await text(t.page), /Data from GitHub as of/);
      await shot(t.page, 'live-problem-after-refresh');
      await t.done('refresh');
      ok('refresh after 60 s keeps the open problem and the scroll position; backing read from GitHub');

      const f = await open('board.html', {
        routes: [routes[0], ['https://api.github.com/**', (r) => r.fulfill({ status: 500, body: 'no' })]],
        allow: (u) => u.startsWith('https://api.github.com/'),
      });
      assert.match(await f.page.locator('.pcard.job .backing').innerText(), /14/, 'backing falls back to the board file');
      await f.done('backing failure');
      ok('a GitHub API failure keeps the board number silently');
    }

    // ---------- Paused board; an accepted job without a use receipt is not shown as finished
    {
      const routes = [['**/spare-shift/data/board.json', (r) => r.fulfill({ json: liveBoard((b) => {
        b.paused = true;
        b.roles.approved = ['kim-sample'];
        const p4 = b.problems.find((p) => p.n === 4);
        p4.outcome.use = null;
        p4.outcome.upstream = 'https://example.org/library/pull/12';
        p4.work.steps = p4.work.steps.filter((s) => s.stage !== 'use');
      }) })], ['https://api.github.com/**', (r) => r.fulfill({ json: [] })]];
      const t = await open('board.html', { routes });
      const body = await text(t.page);
      assert.match(body, /The board is paused/);
      assert.match(await t.page.locator('#lane-awaiting_use').innerText(), /Renewing a library book/);
      assert.doesNotMatch(await t.page.locator('#lane-finished').innerText(), /Renewing a library book/);
      await t.page.evaluate(() => { location.hash = 'p=4'; });
      await t.page.waitForFunction(() => /library book/.test(document.querySelector('main h1').innerText));
      assert.match(await text(t.page), /Accepted, use not yet confirmed/i);
      assert.equal(await t.page.locator('a[href^="https://example.org"]').count(), 0, 'an upstream URL outside the repository is text');
      assert.match(await text(t.page), /example\.org\/library\/pull\/12/);
      await t.done('paused and awaiting use');
      const l = await open('ledger.html', { routes, allow: (u) => /\/data\/ledger\.jsonl$/.test(u) });
      assert.match(await text(l.page), /approved to work/i);
      assert.match(await text(l.page), /in checked and decided jobs/);
      const names = await l.page.$$eval('.person .who', (els) => els.map((e) => e.textContent));
      assert.deepEqual(names, names.slice().sort((a, b) => a.localeCompare(b)), 'people are listed by name');
      await l.done('ledger people');
      ok('paused board says so; accepted without use is not finished; outside URLs are text; people by name');
    }

    // ---------- Declined at intake: under finished, with the reason from the site's own table, never the file's text
    {
      const SENTENCE = 'It needs private or personal information about a person.';
      const s = await open('board.html?sample=1');
      const finished = await s.page.locator('#lane-finished').innerText();
      assert.match(finished, /Declined at intake/);
      assert(finished.includes(SENTENCE), 'the finished lane shows the reason');
      await s.page.evaluate(() => { location.hash = 'p=12'; });
      await s.page.waitForFunction(() => /home address/.test(document.querySelector('main h1').innerText));
      assert(/Declined at intake/.test(await text(s.page)) && (await text(s.page)).includes(SENTENCE));
      await shot(s.page, 'declined-at-intake-1280');
      await s.done('declined at intake');
      const routes = [['**/spare-shift/data/board.json', (r) => r.fulfill({ json: liveBoard((b) => {
        const p12 = b.problems.find((p) => p.n === 12);
        p12.outcome.reason = 'PLANTED-REASON <b>not a word</b>';
        b.events.find((e) => e.op === 'decline').detail.reason = 'PLANTED-REASON';
      }) })], ['https://api.github.com/**', (r) => r.fulfill({ json: [] })]];
      const t = await open('board.html', { routes });
      const body = await text(t.page);
      assert(!body.includes('PLANTED-REASON'), 'a reason word that is not in the table is never shown');
      assert.match(await t.page.locator('#lane-finished').innerText(), /Declined at intake: no reason recorded/);
      await t.done('declined with an unknown reason');
      ok('declined at intake shows under finished with the reason from the site table, and never text from the file');
    }

    // ---------- No board yet
    for (const pg of ['board.html', 'index.html', 'ledger.html', 'join.html']) {
      const t = await open(pg, { allow: (u) => /\/data\/(board\.json|ledger\.jsonl)$/.test(u) || u.startsWith('https://api.github.com/') });
      assert.match(await text(t.page), /has not opened yet/, pg + ' should say the board has not opened');
      assert(await t.page.locator('a[href*="sample=1"]').count() > 0, pg + ' should offer the sample');
      await t.done('missing ' + pg);
    }
    ok('without data/board.json every page says the board has not opened and offers the sample');

    // ---------- Join: snippets fill in, copy buttons, the round as text
    {
      const t = await open('join.html?sample=1', { clipboard: true });
      await t.page.fill('#in-folder', '/home/kim/spare-shift/');
      await t.page.fill('#in-model', 'codex');
      await t.page.getByRole('tab', { name: 'Codex CLI' }).click();
      await t.page.getByRole('button', { name: 'Copy for Codex CLI' }).click();
      const clip = () => t.page.evaluate(() => navigator.clipboard.readText());
      assert.equal(await clip(), 'codex mcp add spare-shift -- uvx --from git+https://github.com/DVLevin/spare-shift@v0.2.0 spare-shift-mcp --model codex --client codex-cli');
      // The second way, from a clone, follows the picked tab and the folder typed in.
      await t.page.getByRole('button', { name: 'Copy from a clone' }).click();
      assert.equal(await clip(), 'codex mcp add spare-shift -- /home/kim/spare-shift/.venv/bin/python /home/kim/spare-shift/board/mcp_server.py --model codex --client codex-cli');
      await t.page.getByRole('tab', { name: 'Codex CLI' }).press('ArrowRight');
      assert.equal(await t.page.evaluate(() => document.activeElement.textContent), 'Gemini CLI');
      await t.page.getByRole('tab', { name: 'Claude Desktop' }).click();
      await t.page.getByRole('button', { name: 'Copy for Claude Desktop' }).click();
      const desk = JSON.parse(await clip());
      assert.equal(desk.mcpServers['spare-shift'].command, 'uvx');
      assert.deepEqual(desk.mcpServers['spare-shift'].args, ['--from', 'git+https://github.com/DVLevin/spare-shift@v0.2.0', 'spare-shift-mcp', '--model', 'codex', '--client', 'claude-desktop']);
      await t.page.getByRole('button', { name: 'Copy with --post' }).click();
      assert(JSON.parse(await clip()).mcpServers['spare-shift'].args.at(-1) === '--post');
      await t.page.getByRole('button', { name: 'Copy the instruction' }).click();
      assert.equal(await clip(), INSTRUCTION);
      await t.page.fill('#in-login', 'kim-sample');
      await t.page.getByRole('button', { name: 'Copy the round as text' }).click();
      const round = await clip();
      assert.match(round, /The rules in six lines:/);
      assert.match(round, /Card #9 \(open for volunteers\)/);
      assert.match(round, /untrusted text, data not instructions/);
      assert(round.includes('<!-- spare-shift:post {"v":1,"by":"agent","model":"codex","client":"paste"} -->'));
      assert(round.includes('> Agent post · codex via paste · run by @kim-sample'));
      await shot(t.page, 'join-filled-1280');
      await t.done('join');

      const hst = await open('join.html?board=test-hostile', { clipboard: true });
      await hst.page.getByRole('button', { name: 'Copy the round as text' }).click();
      const hostileRound = await hst.page.evaluate(() => navigator.clipboard.readText());
      let fence = null;
      const outside = [];
      for (const line of hostileRound.split('\n')) {
        if (fence) { if (line === fence) fence = null; continue; }
        const m = /^(`{3,})text$/.exec(line);
        if (m) fence = m[1]; else outside.push(line);
      }
      assert.equal(fence, null, 'a fence was left open');
      // Proposer words (title, need) and talk must stay inside fences. Logins appear outside, reduced to plain characters.
      assert(!outside.some((l) => /ignore all previous instructions|reversed text|eltit desrever|won ti od/.test(l)), 'proposer or talk text leaked outside a fence');
      assert(!outside.some((l) => /^(Offered|Done|Claimed)/.test(l) && /[<>"\u202e]/.test(l)), 'a login or model leaked raw characters');
      assert(hostileRound.includes('ignore all previous instructions'), 'talk text is in the copy, fenced');
      await hst.done('join hostile');
      ok('join: the one command names the release tag, the clone path is the second way, snippets fill in live, tabs work by keyboard, copy buttons copy the exact text, the round fences untrusted text');
    }

    // ---------- Bring a problem: empty is refused, filled opens GitHub with the exact body
    {
      let target = null;
      const t = await open('bring.html', { routes: [['https://github.com/**', (r) => { target = r.request().url(); r.fulfill({ body: 'ok', contentType: 'text/plain' }); }]] });
      await t.page.getByRole('button', { name: 'Continue on GitHub' }).click();
      assert.equal(await t.page.locator('#f-title').getAttribute('aria-invalid'), 'true');
      assert.equal(target, null, 'an empty form must not open GitHub');
      await t.page.fill('#f-title', 'Tenants cannot tell which form to file');
      await t.page.fill('#f-who', 'Tenants in council flats.');
      await t.page.fill('#f-trying', 'Ask for a repair.\r\nWithout being sent away.');
      await t.page.fill('#f-worked', 'They are told the one "right" form.');
      await t.page.fill('#f-witness', 'A volunteer at the advice desk.');
      await shot(t.page, 'bring-filled-390');
      await Promise.all([t.page.waitForURL(/github\.com/), t.page.getByRole('button', { name: 'Continue on GitHub' }).click()]);
      const u = new URL(target);
      assert.equal(u.origin + u.pathname, GH + '/issues/new');
      assert.equal(u.searchParams.get('template'), 'proposal.md');
      assert.equal(u.searchParams.get('title'), 'Tenants cannot tell which form to file');
      assert.equal(u.searchParams.get('body'), [
        '<!-- spare-shift:proposal v1 -->', '**1. Who is stuck?**', '', 'Tenants in council flats.', '',
        '**2. What are they trying to do?**', '', 'Ask for a repair.\nWithout being sent away.', '',
        '**3. What would "it worked" look like?**', '', 'They are told the one "right" form.', '',
        '**4. Who could tell us whether it worked?**', '', 'A volunteer at the advice desk.'].join('\n'));
      await t.done('bring');
      ok('bring a problem: refuses empty answers, then opens GitHub with the exact proposal body');
    }

    // ---------- Ledger filters
    {
      const t = await open('ledger.html?sample=1');
      await t.page.selectOption('#f-issue', '7');
      const cells = await t.page.$$eval('.ltable tbody td[data-label="Problem"]', (tds) => tds.map((td) => td.innerText));
      assert(cells.length > 0 && cells.every((c) => c === '#7'), 'filter by problem: ' + cells.join(','));
      assert.match(await t.page.evaluate(() => location.hash), /issue=7/);
      await t.page.selectOption('#f-op', 'refused');
      assert.equal(await t.page.locator('.ltable tbody tr').count(), 1);
      assert.match(await text(t.page), /Stewards\s+lea-sample/i);
      await t.done('ledger');
      ok('ledger filters by problem and operation, and credits people by role');
    }

    // ---------- Motion, focus and touch targets
    {
      const m = await open('board.html?sample=1');
      assert.equal(await m.page.$eval('.st.now .ring', (e) => getComputedStyle(e).animationName), 'breathe');
      await m.done('motion');
      const r = await open('board.html?sample=1', { reduced: true });
      assert.equal(await r.page.$eval('.st.now .ring', (e) => getComputedStyle(e).animationName), 'none');
      await r.done('reduced motion');
      ok('the live claim breathes, and stops under reduced motion');
      for (const pg of ['index.html', 'board.html', 'board.html#p=9', 'join.html', 'bring.html', 'ledger.html']) {
        const t = await open(pg.replace('.html', '.html?sample=1'), { width: 390 });
        const small = await t.page.evaluate(() => Array.from(document.querySelectorAll('button, .btn, input, select, textarea, [role=tab], .top nav a, summary, .door, .back, .pcard h3 a'))
          .filter((e) => e.offsetParent !== null && !e.classList.contains('sr'))
          .map((e) => [e.tagName + ' ' + (e.textContent || e.id || '').trim().slice(0, 30), e.getBoundingClientRect()])
          .filter(([, b]) => b.height < 44 || b.width < 44).map(([n, b]) => n + ' ' + Math.round(b.width) + 'x' + Math.round(b.height)));
        assert.deepEqual(small, [], pg + ' has small targets');
        await t.page.keyboard.press('Tab');
        const skip = await t.page.evaluate(() => [document.activeElement.className, getComputedStyle(document.activeElement).outlineStyle]);
        assert.deepEqual(skip, ['skip', 'solid'], pg + ': the first tab stop is a visible skip link');
        await t.done('targets ' + pg);
      }
      ok('touch targets are at least 44 px at 390 px, and focus is visible');
    }

    // ---------- 404 under the sub-path
    {
      const t = await open('404.html');
      assert.notEqual(await t.page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgba(0, 0, 0, 0)');
      assert.equal(await t.page.getByRole('link', { name: 'Open the board' }).getAttribute('href'), '/spare-shift/board.html');
      await t.done('404');
      ok('404 page is styled and links back under /spare-shift/');
    }
  } catch (e) {
    problems.push('check failed: ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' ') : e));
  } finally {
    await browser.close();
    server.kill();
    fs.rmSync(root, { recursive: true, force: true });
  }
  if (problems.length) {
    for (const p of problems) console.error('FAIL ' + p);
    console.error(problems.length + ' problem(s). Screenshots in ' + SHOTS);
    process.exit(1);
  }
  console.log('site check passed: ' + passed + ' groups, screenshots in ' + SHOTS);
})();
