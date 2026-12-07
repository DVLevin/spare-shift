'use strict';
// Phase 1 tests: one named test per scenario of cards 1.1 to 1.8. The Phase 0 tests live in workbench/test_rules.cjs.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const E = require('../workbench/engine.cjs');

const results = [];
function test(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
  } catch (err) {
    results.push({ name, ok: false, err });
  }
}

const T0 = Date.UTC(2026, 11, 8, 9, 0, 0);
const MIN = 60 * 1000;
const STEWARD = 'DVLevin';
const A1 = crypto.createHash('sha256').update('patch one').digest('hex');

function card() {
  return {
    claim: 'A volunteer can read the pickup date on a printed hold slip.',
    scenarios: [{ given: 'a hold slip printed in grayscale', when: 'a volunteer looks for the date', then: 'they read it correctly' }],
    refute: 'A patch that only changes the colours still fails in grayscale.',
    inputs: ['A made-up hold slip'],
    scope_not: ['Real patron data'],
    accept_if: 'The steward uses the new slip and later records whether the desk could read it.',
  };
}

// A public board with its roles, its first round, and problem #1 admitted by the steward.
function publicRound(rules = { sealed: false, rehearsal: false }) {
  let s = E.publicBoard();
  let t = T0;
  s = E.apply(s, 'arbiter', 'roles', { stewards: [STEWARD], maintainers: [STEWARD] }, t);
  s = E.apply(s, 'arbiter', 'open_round', { rules }, t);
  s = E.apply(s, 'ana-example', 'nominate', { issue: 1 }, (t += MIN));
  s = E.apply(s, STEWARD, 'admit', { issue: 1, card: card(), consent: true }, (t += MIN));
  return s;
}

// ---------------------------------------------------------------------------
// 1.1 Anyone signed in to GitHub can be an operator
// ---------------------------------------------------------------------------
test('1.1 a login nobody has seen before casts a ballot and the board accepts it', () => {
  let s = publicRound();
  s = E.apply(s, 'first-time-visitor', 'ballot', { issue: 1, role: 'build', minutes: 15 }, T0 + 10 * MIN);
  assert.equal(s.ballots['first-time-visitor'].issue, 1);
  assert.equal(s.issues[0].roles['first-time-visitor'], 'build');
  assert.equal(s.events.at(-1).actor, 'first-time-visitor');
  assert.deepEqual(s.events.at(-1).detail, { role: 'build', minutes: 15 });
  // A ballot reason is optional on the public board; the reason lives in the talk, not in the engine.
  assert.equal(s.ballots['first-time-visitor'].reason, null);
  // Something that is not a GitHub login is not an operator.
  assert.throws(() => E.apply(s, 'not a login!', 'ballot', { issue: 1, role: 'build', minutes: 15 }, T0 + 11 * MIN), /operator/);
});

test('1.1 a login outside board/roles.json is refused admit, close, decide, use and next, and told which role is needed', () => {
  let s = publicRound();
  let t = T0 + 10 * MIN;
  const op = (who, name, args = {}) => (s = E.apply(s, who, name, args, (t += MIN)));
  op('ana-example', 'nominate', { issue: 2 });
  assert.throws(() => op('mallory-example', 'admit', { issue: 2, card: card(), consent: true }), /Only a steward can admit/);
  op('ben-example', 'ballot', { issue: 1, role: 'build', minutes: 15 });
  op('kim-example', 'offer', { issue: 1, role: 'review' });
  assert.throws(() => op('mallory-example', 'close'), /Only a maintainer can close/);
  op(STEWARD, 'close');
  op('ben-example', 'claim');
  op('ben-example', 'handoff', { verb: 'handoff', url: 'https://example.org/notes/1' });
  op('ben-example', 'claim');
  op('ben-example', 'handoff', { verb: 'handoff', url: 'https://example.org/patch/1', artifact_digest: A1 });
  op('kim-example', 'claim');
  op('kim-example', 'handoff', { verb: 'check', verdict: 'pass', artifact_digest: A1 });
  assert.throws(() => op('mallory-example', 'decide', { verdict: 'accept' }), /Only a maintainer can decide/);
  op(STEWARD, 'decide', { verdict: 'accept' });
  assert.throws(() => op('mallory-example', 'record_use', { issue: 1, use: 'confirmed' }), /Only the steward of this card/);
  op(STEWARD, 'record_use', { issue: 1, use: 'confirmed' });
  assert.throws(() => op('mallory-example', 'next_round', { rules: { sealed: false, rehearsal: false } }), /Only a steward can start the next round/);
  op(STEWARD, 'next_round', { rules: { sealed: false, rehearsal: false } });
  assert.equal(s.round, 'R-02');
  // Roles compare case-insensitively, as GitHub logins do.
  op('dvlevin', 'nominate', { issue: 3 });
  op('dvlevin', 'admit', { issue: 3, card: card(), consent: true });
});

test('1.1 refute: a role comes only from the roles the arbiter recorded, never from what a call claims', () => {
  const s = publicRound();
  const t = T0 + 10 * MIN;
  for (const args of [
    { issue: 1, roles: ['steward'] },
    { issue: 1, steward: true, maintainer: true },
    { issue: 1, agent: { model: 'steward', client: 'maintainer' } },
  ]) {
    assert.throws(() => E.apply(s, 'mallory-example', 'close', args, t), /maintainer/);
  }
  // Only the arbiter records roles, and the login "arbiter" cannot act as a volunteer.
  assert.throws(() => E.apply(s, 'mallory-example', 'roles', { stewards: ['mallory-example'], maintainers: ['mallory-example'] }, t), /arbiter/);
  assert.throws(() => E.apply(s, 'arbiter', 'ballot', { issue: 1, role: 'build', minutes: 15 }, t), /reserved/);
});

// ---------------------------------------------------------------------------
// 1.2 The rules of a round are written down
// ---------------------------------------------------------------------------
// Runs problem #1 of publicRound() to an accepted job, so a next round can start.
function acceptedJob(s, t) {
  const op = (who, name, args = {}) => (s = E.apply(s, who, name, args, (t += MIN)));
  op('ben-example', 'ballot', { issue: 1, role: 'build', minutes: 15 });
  op('kim-example', 'offer', { issue: 1, role: 'review' });
  op(STEWARD, 'close');
  op('ben-example', 'claim');
  op('ben-example', 'handoff', { verb: 'handoff', url: 'https://example.org/notes/1' });
  op('ben-example', 'claim');
  op('ben-example', 'handoff', { verb: 'handoff', url: 'https://example.org/patch/1', artifact_digest: A1 });
  op('kim-example', 'claim');
  op('kim-example', 'handoff', { verb: 'check', verdict: 'pass', artifact_digest: A1 });
  op(STEWARD, 'decide', { verdict: 'accept' });
  return { s, t };
}

test('1.2 when a round opens, one ledger event records its rules: sealed, rehearsal and pilot', () => {
  let s = E.publicBoard();
  s = E.apply(s, 'arbiter', 'roles', { stewards: [STEWARD], maintainers: [STEWARD] }, T0);
  s = E.apply(s, 'arbiter', 'open_round', { rules: { sealed: false, rehearsal: true } }, T0);
  const opened = s.events.filter((e) => e.op === 'open_round');
  assert.equal(opened.length, 1);
  assert.equal(opened[0].round, 'R-01');
  assert.equal(opened[0].actor, 'arbiter');
  assert.deepEqual(opened[0].detail, { rules: { sealed: false, rehearsal: true, pilot: true } });
  assert.deepEqual(s.rules, { sealed: false, rehearsal: true, pilot: true });
  assert.throws(() => E.apply(s, 'arbiter', 'open_round', { rules: { sealed: false } }, T0), /already open/);
  // The next round records its own rules on its next_round event.
  let { s: done, t } = acceptedJob(publicRound(), T0 + 10 * MIN);
  done = E.apply(done, STEWARD, 'next_round', { rules: { sealed: false, rehearsal: false } }, t + MIN);
  assert.deepEqual(done.events.at(-1).detail, { next_round: 'R-02', outcome: 'accepted', rules: { sealed: false, rehearsal: false, pilot: true } });
  assert.deepEqual(done.rounds.map((r) => [r.id, r.rules.rehearsal, r.job]), [['R-01', false, 1], ['R-02', false, null]]);
});

test('1.2 in an open round that is not sealed, ballots and offers are in the ledger with names before the round closes', () => {
  let s = publicRound();
  s = E.apply(s, 'ben-example', 'ballot', { issue: 1, role: 'build', minutes: 15 }, T0 + 10 * MIN);
  s = E.apply(s, 'kim-example', 'offer', { issue: 1, role: 'review' }, T0 + 11 * MIN);
  s = E.apply(s, 'kim-example', 'withdraw', { issue: 1 }, T0 + 12 * MIN);
  assert.equal(s.phase, 'open');
  assert.deepEqual(
    E.ledger(s).filter((e) => ['ballot', 'offer', 'withdraw'].includes(e.op)).map((e) => [e.actor, e.op, e.issue]),
    [['ben-example', 'ballot', 1], ['kim-example', 'offer', 1], ['kim-example', 'withdraw', 1]]
  );
  // The demo board stays sealed.
  let demo = E.apply(E.seed(), 'alex', 'ballot', { issue: 'LIB-01', role: 'build', reason: 'I can fix it.', minutes: 15 }, T0);
  assert.deepEqual(E.ledger(demo).map((e) => e.op), []);
});

test('1.2 with no /registered every round is a pilot round; after it, new rounds are not, and the current one stays a pilot', () => {
  let s = publicRound();
  assert.equal(s.rules.pilot, true);
  assert.throws(() => E.apply(s, 'ben-example', 'registered', { digest: A1 }, T0 + 5 * MIN), /maintainer/);
  assert.throws(() => E.apply(s, STEWARD, 'registered', { digest: 'abc' }, T0 + 5 * MIN), /SHA-256/);
  s = E.apply(s, STEWARD, 'registered', { digest: A1.toUpperCase(), url: 'https://example.org/registration' }, T0 + 5 * MIN);
  assert.deepEqual(s.events.at(-1).detail, { digest: A1, url: 'https://example.org/registration' });
  assert.equal(s.rules.pilot, true, 'the round that was open when the registration was filed stays a pilot round');
  assert.throws(() => E.apply(s, STEWARD, 'registered', { digest: A1 }, T0 + 6 * MIN), /already recorded/);
  let { s: done, t } = acceptedJob(s, T0 + 10 * MIN);
  done = E.apply(done, STEWARD, 'next_round', { rules: { sealed: false, rehearsal: false } }, t + MIN);
  assert.deepEqual(done.rules, { sealed: false, rehearsal: false, pilot: false });
});

test('1.2 /next sealed is refused: a sealed round on GitHub needs commit and reveal, which is not built yet', () => {
  let { s, t } = acceptedJob(publicRound(), T0 + 10 * MIN);
  assert.throws(() => E.apply(s, STEWARD, 'next_round', { rules: { sealed: true, rehearsal: false } }, t + MIN), /commit and reveal/);
  let first = E.apply(E.publicBoard(), 'arbiter', 'roles', { stewards: [STEWARD], maintainers: [STEWARD] }, T0);
  assert.throws(() => E.apply(first, 'arbiter', 'open_round', { rules: { sealed: true } }, T0), /commit and reveal/);
});

// ---------------------------------------------------------------------------
// The arbiter on payloads in the shape of the GitHub REST API
// ---------------------------------------------------------------------------
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const P = require('./fixtures/payloads.cjs');
let R;
try {
  R = require('./reconcile.cjs');
} catch (err) {
  R = { reconcile() { throw err; } };
}

// GitHub writes times without milliseconds.
const at = (m) => new Date(T0 + m * MIN).toISOString().replace('.000Z', 'Z');
const ms = (iso) => Date.parse(iso);
function config(o = {}) {
  return {
    repo: P.REPO,
    site_url: 'https://dvlevin.github.io/spare-shift/',
    arbiter: P.ARBITER_LOGIN,
    max_replies: 20,
    roles: { stewards: [STEWARD], maintainers: [STEWARD] },
    rules: { first_round: { sealed: false, rehearsal: false } },
    as_of: at(500),
    built: at(501),
    ...o,
  };
}
const NEED = {
  who: 'Volunteers at a reserve desk.',
  trying: 'Read the pickup date on a printed hold slip.',
  worked: 'They read the date aloud without help.',
  witness: 'The volunteer on the Thursday shift.',
};
const proposal = (n, by, m, o = {}) =>
  P.issue(n, { by, at: at(m), title: o.title || 'A hold slip nobody can read', body: P.proposalBody(o.need || NEED, o), labels: o.labels || [], ...o.issue });
const say = (id, n, by, m, body, o = {}) => P.comment(id, n, { by, at: at(m), body, ...o });
const run = (issues, comments, ledger = [], o = {}) => R.reconcile(ledger, issues, comments, config(o));
const ops = (ledger) => ledger.map((e) => e.op);

// ---------------------------------------------------------------------------
// 1.3 Commands
// ---------------------------------------------------------------------------
test('1.3 each command becomes its engine operation, with the comment author as actor and the comment time as the clock', () => {
  const link = (id) => P.WEB + '/issues/1#issuecomment-' + id;
  const comments = [
    say(101, 1, STEWARD, 1, P.admitBody(card(), 'A readable hold slip')),
    say(102, 1, 'ben-example', 2, '/ballot build 15\nI can rework the slip layout.'),
    say(103, 1, 'kim-example', 3, '/offer check'),
    say(104, 1, 'omar-example', 4, '/ballot research 10'),
    say(105, 1, 'omar-example', 5, '/withdraw'),
    say(106, 1, 'kim-example', 6, '/say question\nIs the slip printed on thermal paper?'),
    say(107, 1, 'omar-example', 7, '/say objection\nThe sample slip has no date at all.'),
    say(108, 1, STEWARD, 8, '/answer ' + link(107) + '\nIt does, in the footer. The card stays as frozen.'),
    say(109, 1, STEWARD, 9, '/registered sha256:' + A1),
    say(110, 1, STEWARD, 10, '/close'),
    say(111, 1, 'ben-example', 11, '/claim'),
    say(112, 1, 'ben-example', 12, '/release'),
    say(113, 1, 'ben-example', 13, '/claim 20'),
    say(114, 1, 'ben-example', 14, '/handoff https://example.org/notes/1'),
    say(115, 1, 'ben-example', 15, '/claim'),
    say(116, 1, 'ben-example', 16, '/handoff https://example.org/pull/2 sha256:' + A1),
    say(117, 1, 'kim-example', 17, '/claim'),
    say(118, 1, 'kim-example', 18, '/check pass sha256:' + A1),
    say(119, 1, STEWARD, 19, '/decide accept'),
    say(120, 1, STEWARD, 20, '/use confirmed\nThe desk read three slips.'),
    say(121, 1, STEWARD, 21, '/next open'),
  ];
  const out = run([proposal(1, 'ana-example', 0)], comments);
  const user = out.ledger.filter((e) => e.cid !== null);
  assert.deepEqual(ops(out.ledger.slice(0, 3)), ['roles', 'open_round', 'nominate']);
  assert.deepEqual(
    user.map((e) => [e.cid, e.op, e.actor]),
    [
      [101, 'admit', STEWARD], [102, 'ballot', 'ben-example'], [103, 'offer', 'kim-example'], [104, 'ballot', 'omar-example'],
      [105, 'withdraw', 'omar-example'], [106, 'say', 'kim-example'], [107, 'say', 'omar-example'], [108, 'answer', STEWARD],
      [109, 'registered', STEWARD], [110, 'close', STEWARD], [111, 'claim', 'ben-example'], [112, 'release', 'ben-example'],
      [113, 'claim', 'ben-example'], [114, 'handoff', 'ben-example'], [115, 'claim', 'ben-example'], [116, 'handoff', 'ben-example'],
      [117, 'claim', 'kim-example'], [118, 'handoff', 'kim-example'], [119, 'decide', STEWARD], [120, 'record_use', STEWARD],
      [121, 'next_round', STEWARD],
    ]
  );
  for (const e of user) {
    const c = comments.find((x) => x.id === e.cid);
    assert.equal(ms(e.ts), ms(c.created_at), 'clock of ' + e.cid);
    assert.equal(e.src, c.html_url);
  }
  const byCid = (id) => user.find((e) => e.cid === id);
  assert.deepEqual(byCid(103).detail, { role: 'check' });
  assert.deepEqual(byCid(113).detail, { stage: 'research', minutes: 15, until: new Date(ms(at(13)) + 15 * MIN).toISOString() });
  assert.equal(byCid(116).detail.artifact_digest, A1);
  assert.deepEqual(byCid(118).detail, { stage: 'check', patch: 1, artifact_digest: A1, verdict: 'pass' });
  assert.deepEqual(byCid(120).detail, { use: 'confirmed' });
  assert.equal(byCid(121).detail.rules.pilot, false, 'the round after /registered is not a pilot');
  assert.equal(out.ledger.filter((e) => e.op === 'refused').length, 0);
});

test('1.3 a command the rules refuse gets one reply with the reason, and the ledger records what was tried', () => {
  const issues = [proposal(1, 'ana-example', 0)];
  const comments = [say(201, 1, 'mallory-example', 1, '/close'), say(202, 1, 'ben-example', 2, '/ballot buidl 15')];
  const first = run(issues, comments);
  const refused = first.ledger.filter((e) => e.op === 'refused');
  assert.deepEqual(refused.map((e) => [e.cid, e.actor, e.detail.tried, e.detail.args]), [[201, 'mallory-example', 'close', []], [202, 'ben-example', 'ballot', ['buidl', '15']]]);
  assert.match(refused[0].detail.reason, /Only a maintainer can close/);
  assert.match(refused[1].detail.reason, /Roles are research, build and check/);
  assert.equal(first.replies.length, 2);
  assert.deepEqual(first.replies.map((r) => r.issue), [1, 1]);
  assert.match(first.replies[0].body, /Only a maintainer can close/);
  assert.match(first.replies[0].body, /issuecomment-201/);
  assert.match(first.replies[0].body, /^<!-- spare-shift:arbiter \{"v":1,"kind":"refusal"/);
  // The next run, with the same comments and the replies now on GitHub, says nothing again.
  const replies = first.replies.map((r, k) => say(900 + k, r.issue, P.ARBITER_LOGIN, 3, r.body));
  const second = run(issues, comments.concat(replies), first.ledger);
  assert.deepEqual(second.ledger, first.ledger);
  assert.equal(second.replies.length, 0);
});

test('1.3 only a command on the first line counts: not a second command, a later line, a quote or a code block', () => {
  const comments = [
    say(301, 1, 'ben-example', 1, '/ballot build 15\n/close'),
    say(302, 1, 'kim-example', 2, 'I agree with this.\n/close'),
    say(303, 1, 'kim-example', 3, '> /close'),
    say(304, 1, 'kim-example', 4, '```\n/close\n```'),
    say(305, 1, 'kim-example', 5, '    /close'),
    say(306, 1, 'kim-example', 6, '`/close`'),
  ];
  const issues = [proposal(1, 'ana-example', 0)];
  const pre = [say(300, 1, STEWARD, 0.5, P.admitBody(card()))];
  const out = run(issues, pre.concat(comments));
  const user = out.ledger.filter((e) => e.cid !== null && e.cid !== 300);
  assert.deepEqual(user.map((e) => [e.cid, e.op, e.detail.type || null]), [
    [301, 'ballot', null], [302, 'say', 'comment'], [303, 'say', 'comment'], [304, 'say', 'comment'], [305, 'say', 'comment'], [306, 'say', 'comment'],
  ]);
  assert(!out.ledger.some((e) => e.op === 'close' || e.op === 'refused'));
});

test('1.3 /admit with a card that fails lint gets a reply naming what is missing', () => {
  const bad = card();
  delete bad.refute;
  bad.scenarios[0].then = '';
  const out = run([proposal(1, 'ana-example', 0)], [
    say(401, 1, STEWARD, 1, P.admitBody(bad)),
    say(402, 1, STEWARD, 2, '/admit\nNo card here.'),
    say(403, 1, STEWARD, 3, '/admit\n\n```json\n{ "claim": "unfinished\n```'),
  ]);
  const refused = out.ledger.filter((e) => e.op === 'refused');
  assert.equal(refused.length, 3);
  assert.match(refused[0].detail.reason, /scenario 1 has no then/);
  assert.match(refused[0].detail.reason, /refute is missing/);
  assert.match(out.replies[0].body, /scenario 1 has no then; refute is missing/);
  assert.match(refused[1].detail.reason, /json code block/);
  assert.match(refused[2].detail.reason, /not valid JSON/);
  assert.equal(out.ledger.filter((e) => e.op === 'admit').length, 0);
});

test('1.3 refute: no comment text reaches a shell, a file path or the engine as code', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spare-shift-refute-'));
  const cwd = process.cwd();
  try {
    process.chdir(dir);
    const hostile = [
      '/handoff $(touch pwned-shell)',
      '/ballot `touch pwned-tick` 15',
      '/handoff ../../pwned-path',
      "/say position\nrequire('child_process').execSync('touch pwned-node')",
      '/admit\n\n```json\n{"__proto__": {"polluted": true}, "constructor": {"prototype": {"polluted": true}}}\n```',
      '/answer javascript:alert(1)',
    ];
    const issues = [proposal(1, 'ana-example', 0)];
    const out = run(issues, hostile.map((body, k) => say(500 + k, 1, k === 4 ? STEWARD : 'mallory-example', 1 + k, body)));
    assert.deepEqual(fs.readdirSync(dir), [], 'no file was written');
    assert.equal({}.polluted, undefined, 'no prototype was changed');
    assert.equal(out.ledger.filter((e) => e.op === 'refused').length, 5);
    assert.equal(out.ledger.filter((e) => e.op === 'say').length, 1);
    // The ledger holds no talk text.
    assert(!JSON.stringify(out.ledger).includes('execSync'));
  } finally {
    process.chdir(cwd);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  // The core and the parser load nothing that reaches a shell, a file or code from text.
  for (const file of ['reconcile.cjs', 'commands.cjs']) {
    const src = fs.readFileSync(path.join(__dirname, file), 'utf8');
    for (const bad of ['child_process', "require('node:fs')", "require('fs')", 'node:vm', 'eval(', 'new Function', 'fetch(']) {
      assert(!src.includes(bad), file + ' mentions ' + bad);
    }
  }
});

// ---------------------------------------------------------------------------
const failed = results.filter((r) => !r.ok);
for (const r of results) {
  console.log((r.ok ? 'ok     ' : 'FAILED ') + r.name);
  if (!r.ok) console.log('       ' + String(r.err && r.err.stack).split('\n').slice(0, 4).join('\n       '));
}
if (failed.length) {
  console.log('FAIL: ' + failed.length + ' of ' + results.length + ' public board tests failed.');
  process.exitCode = 1;
} else {
  console.log('PASS: ' + results.length + ' public board tests.');
}
