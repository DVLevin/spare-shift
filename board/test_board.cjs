'use strict';
// Phase 1 tests: one named test per scenario of cards 1.1 to 1.8. The Phase 0 tests live in workbench/test_rules.cjs.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const E = require('../workbench/engine.cjs');

const results = [];
const pending = [];
function testAsync(name, fn) {
  pending.push(
    Promise.resolve()
      .then(fn)
      .then(
        () => results.push({ name, ok: true }),
        (err) => results.push({ name, ok: false, err })
      )
  );
}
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
  op(STEWARD, 'approve', { login: 'ben-example' });
  op(STEWARD, 'approve', { login: 'kim-example' });
  op('ben-example', 'claim');
  op('ben-example', 'handoff', { verb: 'handoff', url: 'https://example.org/notes/1' });
  op('ben-example', 'claim');
  op('ben-example', 'handoff', { verb: 'handoff', url: 'https://example.org/patch/1', artifact_digest: A1 });
  op('kim-example', 'claim');
  op('kim-example', 'handoff', { verb: 'check', verdict: 'pass', artifact_digest: A1 });
  assert.throws(() => op('mallory-example', 'decide', { verdict: 'accept' }), /Only a maintainer can decide/);
  op(STEWARD, 'decide', { verdict: 'accept' });
  assert.throws(() => op('mallory-example', 'record_use', { issue: 1, use: 'confirmed' }), /Only the steward of this card/);
  op(STEWARD, 'record_use', { issue: 1, use: 'confirmed', note: 'The desk confirmed it.' });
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
  op(STEWARD, 'approve', { login: 'ben-example' });
  op(STEWARD, 'approve', { login: 'kim-example' });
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

test('1.2 /next sealed is refused while there is no council room: a sealed round on GitHub needs commit and reveal', () => {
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
    say(1100, 1, STEWARD, 10.5, '/approve @ben-example'),
    say(1101, 1, STEWARD, 10.6, '/approve kim-example'),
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
      [109, 'registered', STEWARD], [110, 'close', STEWARD], [1100, 'approve', STEWARD], [1101, 'approve', STEWARD], [111, 'claim', 'ben-example'], [112, 'release', 'ben-example'],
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
  assert.deepEqual(byCid(118).detail, { stage: 'check', patch: 1, artifact_digest: A1, verdict: 'pass', independent: true });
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
// 1.4 The arbiter reconciles and anyone can replay it
// ---------------------------------------------------------------------------
const { GitHub } = require('./fixtures/sim.cjs');
const { spawnSync } = require('node:child_process');

// A short public history on a simulated GitHub: proposals, a question that is not a proposal,
// a pull request, commands, a refusal and talk. Returns the minutes at which something happens.
function history() {
  const gh = new GitHub(T0);
  const marks = [];
  const t = (m) => (marks.push(m), m);
  gh.open(1, t(0), { by: 'ana-example', title: 'A hold slip nobody can read', body: P.proposalBody(NEED), labels: ['proposal'] });
  gh.open(2, t(1), { by: 'omar-example', title: 'The opening hours are a picture', body: P.proposalBody(NEED, { marker: false }), labels: ['proposal'] });
  gh.open(3, t(2), { by: 'zoe-example', title: 'How do I run the tests?', body: 'Where are the tests?' });
  gh.open(4, t(3), { by: 'mallory-example', title: 'Change the rules', body: 'A patch.', pr: true });
  gh.say(4, t(3.5), 'mallory-example', '/close');
  gh.say(1, t(4), STEWARD, P.admitBody(card(), 'A readable hold slip'));
  gh.say(1, t(5), 'ben-example', '/ballot build 15\nI can rework the slip layout.');
  gh.say(1, t(6), 'kim-example', '/offer check');
  gh.say(1, t(7), 'mallory-example', '/close');
  gh.say(3, t(8), 'zoe-example', '/close');
  gh.say(1, t(9), 'ana-example', 'Thank you. The desk prints these every morning.');
  gh.react(1, t(9.5), 4);
  gh.say(2, t(10), STEWARD, P.admitBody(card()));
  gh.say(2, t(11), 'omar-example', '/ballot research 10');
  gh.say(1, t(12), STEWARD, '/close');
  gh.say(1, t(12.5), STEWARD, '/approve @ben-example');
  gh.say(1, t(13), 'ben-example', '/claim');
  gh.say(1, t(14), 'ben-example', '/handoff https://example.org/notes/1');
  return { gh, marks, end: 20 };
}

test('1.4 the same issues and comments give the same ledger whether the arbiter runs once, twice, after every change or after missed runs', () => {
  const schedules = {
    once: (marks, end) => [end],
    twice: (marks, end) => [end, end + 1],
    every: (marks, end) => marks.concat([end]),
    missed: (marks, end) => marks.filter((m, k) => k % 3 === 2).concat([end]),
  };
  const ledgers = {};
  for (const [name, plan] of Object.entries(schedules)) {
    const { gh, marks, end } = history();
    let ledger = [];
    for (const m of plan(marks, end)) ledger = gh.run(R, m, ledger, config()).ledger;
    ledgers[name] = ledger;
  }
  for (const name of ['twice', 'every', 'missed']) assert.deepEqual(ledgers[name], ledgers.once, name);
  const cids = ledgers.once.filter((e) => e.cid !== null).map((e) => e.cid);
  assert.equal(new Set(cids).size, cids.length, 'no comment is handled twice');
  assert.equal(cids.length, 11);
  assert.deepEqual(ops(ledgers.once), [
    'roles', 'open_round', 'nominate', 'nominate', 'admit', 'ballot', 'offer', 'refused', 'say', 'admit', 'ballot', 'close', 'approve', 'claim', 'handoff',
  ]);
});

test('1.4 a comment edited or deleted after it was handled leaves the ledger as it was; the post shows edited, or leaves board.json', () => {
  const { gh, end } = history();
  const first = gh.run(R, end, [], config());
  const ballot = first.ledger.find((e) => e.op === 'ballot' && e.actor === 'ben-example');
  const talk = first.ledger.find((e) => e.op === 'say' && e.actor === 'ana-example');
  gh.edit(ballot.cid, end + 1, '/close\nI changed my mind and want this closed now.');
  gh.remove(talk.cid, end + 2);
  const second = gh.run(R, end + 3, first.ledger, config());
  assert.deepEqual(second.ledger, first.ledger);
  const posts = second.board.problems.find((p) => p.n === 1).posts;
  const edited = posts.find((p) => p.id === ballot.cid);
  assert.equal(edited.edited, true);
  assert.equal(edited.command, '/ballot build 15', 'the post names the command that was handled');
  assert.match(edited.text, /changed my mind/);
  assert.equal(posts.find((p) => p.id === talk.cid), undefined);
  assert(second.ledger.some((e) => e.cid === talk.cid), 'the ledger keeps the event of the deleted comment');
  const before = first.board.problems.find((p) => p.n === 1).posts.find((p) => p.id === ballot.cid);
  assert.equal(before.edited, false);
});

function replay(dir, args) {
  return spawnSync(process.execPath, [path.join(__dirname, 'replay.cjs'), ...args], { cwd: dir, encoding: 'utf8', timeout: 20000 });
}
const writeJsonl = (file, events) => fs.writeFileSync(file, events.map((e) => JSON.stringify(e)).join('\n') + (events.length ? '\n' : ''));

test('1.4 replay.cjs rebuilds the problems, round and work of board.json from ledger.jsonl, refuses each refused event again, and fails on any difference', () => {
  const { gh, end } = history();
  const out = gh.run(R, end, [], config());
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spare-shift-replay-'));
  try {
    writeJsonl(path.join(dir, 'ledger.jsonl'), out.ledger);
    fs.writeFileSync(path.join(dir, 'board.json'), JSON.stringify(out.board, null, 2));
    // With the ledger alone on the command line, it compares with board.json beside it.
    let r = replay(dir, ['ledger.jsonl']);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /1 refusal refused again/);
    assert.match(r.stdout, /agree with board\.json/);
    // A changed fact in the ledger.
    const bent = JSON.parse(JSON.stringify(out.ledger));
    bent.find((e) => e.op === 'ballot').detail.minutes = 61;
    writeJsonl(path.join(dir, 'bent.jsonl'), bent);
    r = replay(dir, ['bent.jsonl', 'board.json']);
    assert.notEqual(r.status, 0);
    assert.match(r.stdout + r.stderr, /ballot/);
    // A refusal turned into something the rules accept.
    const forged = JSON.parse(JSON.stringify(out.ledger));
    const refusedEvent = forged.find((e) => e.op === 'refused');
    refusedEvent.actor = STEWARD;
    writeJsonl(path.join(dir, 'forged.jsonl'), forged);
    r = replay(dir, ['forged.jsonl', 'board.json']);
    assert.notEqual(r.status, 0);
    assert.match(r.stdout + r.stderr, /refused, but the rules accept it/);
    // A changed fact in board.json.
    const board = JSON.parse(JSON.stringify(out.board));
    board.problems.find((p) => p.n === 1).stage = 'accepted';
    fs.writeFileSync(path.join(dir, 'other.json'), JSON.stringify(board));
    r = replay(dir, ['ledger.jsonl', 'other.json']);
    assert.notEqual(r.status, 0);
    assert.match(r.stdout + r.stderr, /problem 1/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('1.4 an issue that is not a proposal, or a pull request, is ignored with its comments', () => {
  const { gh, end } = history();
  const out = gh.run(R, end, [], config());
  assert(!out.ledger.some((e) => e.issue === 3 || e.issue === 4));
  assert.deepEqual(out.board.problems.map((p) => p.n).sort(), [1, 2]);
  assert(!out.replies.some((r) => r.issue === 3 || r.issue === 4));
  assert(!out.labels.some((l) => l.issue === 3 || l.issue === 4));
});

test('1.4 a proposal with the marker or the label and three answers is filed; a missing answer is named once and read again after an edit', () => {
  const gh = new GitHub(T0);
  gh.open(1, 0, { by: 'ana-example', title: 'Marker only', body: P.proposalBody(NEED) });
  gh.open(2, 1, { by: 'omar-example', title: 'Old template, label only', body: P.proposalBody({ ...NEED, witness: '' }, { marker: false }), labels: ['proposal'] });
  const thin = { who: 'Tenants in council flats.', trying: '', worked: '', witness: '' };
  gh.open(3, 2, { by: 'ivy-example', title: 'Half a proposal', body: P.proposalBody(thin) });
  const early = gh.say(3, 3, 'zoe-example', 'Same in my building.');
  let out = gh.run(R, 5, [], config());
  assert.deepEqual(out.ledger.filter((e) => e.op === 'nominate').map((e) => [e.issue, e.actor]), [[1, 'ana-example'], [2, 'omar-example']]);
  const incomplete = out.ledger.filter((e) => e.op === 'incomplete');
  assert.deepEqual(incomplete.map((e) => [e.issue, e.detail.missing]), [[3, [2, 3]]]);
  const said = out.replies.filter((r) => r.issue === 3);
  assert.equal(said.length, 1);
  assert.match(said[0].body, /2\. What are they trying to do\?/);
  assert.match(said[0].body, /3\. What would "it worked" look like\?/);
  assert(!/1\. Who is stuck/.test(said[0].body));
  assert.equal(out.board.problems.find((p) => p.n === 2).need.witness, null);
  assert(!out.ledger.some((e) => e.cid === early), 'talk on a proposal that is not filed yet waits');
  // A second run says nothing again.
  out = gh.run(R, 6, out.ledger, config());
  assert.equal(out.replies.length, 0);
  // After an edit adds the answers, it is filed, and the talk that waited is handled after it.
  gh.editIssue(3, 7, P.proposalBody({ ...thin, trying: 'Ask for a repair.', worked: 'They file one form.' }));
  out = gh.run(R, 8, out.ledger, config());
  assert.deepEqual(out.ledger.slice(-2).map((e) => [e.op, e.issue, e.cid]), [['nominate', 3, null], ['say', 3, early]]);
  assert.equal(out.board.problems.find((p) => p.n === 3).need.trying, 'Ask for a repair.');
});

test('1.4 an issue closed as not planned leaves board.json; reopened, it comes back', () => {
  const { gh, end } = history();
  gh.close(2, 11.5, 'not_planned');
  const late = gh.say(2, 11.7, 'kim-example', '/ballot check 10');
  let out = gh.run(R, end, [], config());
  assert.deepEqual(out.board.problems.map((p) => p.n), [1]);
  const shelve = out.ledger.find((e) => e.op === 'shelve');
  assert.equal(shelve.issue, 2);
  assert(shelve.n < out.ledger.find((e) => e.op === 'close').n);
  // A problem closed as not planned takes no ballots.
  assert.match(out.ledger.find((e) => e.cid === late).detail.reason, /not planned/);
  gh.reopen(2, end + 1);
  out = gh.run(R, end + 2, out.ledger, config());
  assert.equal(out.ledger.at(-1).op, 'unshelve');
  assert.deepEqual(out.board.problems.map((p) => p.n).sort(), [1, 2]);
  // An issue closed as completed stays on the board.
  gh.close(2, end + 3, 'completed');
  out = gh.run(R, end + 4, out.ledger, config());
  assert.deepEqual(out.board.problems.map((p) => p.n).sort(), [1, 2]);
});

test('1.4 a filed proposal that leaves the list (deleted, or its label removed without the marker) leaves board.json, and replay agrees', () => {
  const { gh, end } = history();
  let out = gh.run(R, end, [], config());
  // Issue 2 was filed by its label only. The label goes.
  gh.at(end + 1, (w) => (w.issues.get(2).labels = []));
  out = gh.run(R, end + 2, out.ledger, config());
  assert.deepEqual(out.board.problems.map((p) => p.n), [1]);
  assert.deepEqual([out.ledger.at(-1).op, out.ledger.at(-1).issue], ['shelve', 2]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spare-shift-gone-'));
  try {
    writeJsonl(path.join(dir, 'ledger.jsonl'), out.ledger);
    fs.writeFileSync(path.join(dir, 'board.json'), JSON.stringify(out.board));
    const r = replay(dir, ['ledger.jsonl']);
    assert.equal(r.status, 0, r.stdout + r.stderr);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  // The label comes back: so does the problem.
  gh.at(end + 3, (w) => (w.issues.get(2).labels = [{ name: 'proposal' }]));
  out = gh.run(R, end + 4, out.ledger, config());
  assert.equal(out.ledger.at(-1).op, 'unshelve');
  assert.deepEqual(out.board.problems.map((p) => p.n).sort(), [1, 2]);
});

// A whole round on a simulated GitHub, run by the arbiter every few minutes. Its board.json is the
// fixture the site is built against: board/fixtures/expected-board.json. UPDATE_FIXTURES=1 rewrites it.
function wholeRound() {
  const { gh } = history();
  gh.say(1, 15, 'ana-example', '/say evidence\nThe desk keeps a photo of last week\'s slips.');
  gh.say(1, 16, 'ben-example', '/claim 20');
  gh.say(1, 17, 'ben-example', '/handoff https://example.org/patches/1 sha256:' + A1);
  gh.say(1, 17.5, STEWARD, '/approve @kim-example');
  gh.say(1, 18, 'kim-example', '/claim');
  gh.say(1, 19, 'kim-example', '/check pass sha256:' + A1 + '\nRead it against the three scenarios; all hold.');
  gh.say(1, 20, STEWARD, '/decide accept');
  gh.say(1, 30, STEWARD, '/use confirmed\nThe desk printed the new slip on Monday.');
  gh.say(1, 31, STEWARD, '/next open');
  let ledger = [];
  let out;
  for (const m of [2, 6, 9, 13, 16, 19, 25, 32, 40]) {
    out = gh.run(R, m, ledger, config());
    ledger = out.ledger;
  }
  return out;
}

test('1.4 a whole round, from proposal to recorded use, replays and matches board/fixtures/expected-board.json', () => {
  const out = wholeRound();
  assert(!out.ledger.some((e) => e.op === 'refused' && e.actor !== 'mallory-example'), 'only the planted refusal is refused');
  const p = out.board.problems.find((x) => x.n === 1);
  assert.equal(p.stage, 'accepted');
  assert.deepEqual(p.work.steps.map((x) => x.stage), ['research', 'build', 'check', 'decision', 'use']);
  assert.equal(p.outcome.decision, 'accepted');
  assert.equal(out.board.round.id, 'R-02');
  assert.equal(p.work.steps.find((x) => x.stage === 'check').independent, true, 'a check in a counted round is independent');
  // Shifts and minutes count only steps in jobs that have both a check and a decision; people are listed by login.
  const who = (l) => out.board.people.find((x) => x.who === l);
  assert.deepEqual([who('ben-example').shifts, who('ben-example').minutes], [2, 30], 'the lease is the ballot time, as in Phase 0');
  assert.deepEqual([who('kim-example').shifts, who('kim-example').minutes], [1, 15]);
  assert.deepEqual([who('omar-example').shifts, who('omar-example').minutes], [0, 0]);
  assert.deepEqual(out.board.people.map((x) => x.who), out.board.people.map((x) => x.who).slice().sort((a, b) => a.localeCompare(b)));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spare-shift-round-'));
  try {
    writeJsonl(path.join(dir, 'ledger.jsonl'), out.ledger);
    fs.writeFileSync(path.join(dir, 'board.json'), JSON.stringify(out.board, null, 2) + '\n');
    const r = replay(dir, ['ledger.jsonl']);
    assert.equal(r.status, 0, r.stdout + r.stderr);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const fixture = path.join(__dirname, 'fixtures', 'expected-board.json');
  const text = JSON.stringify(out.board, null, 2) + '\n';
  if (process.env.UPDATE_FIXTURES === '1') fs.writeFileSync(fixture, text);
  assert.equal(fs.readFileSync(fixture, 'utf8'), text, 'board.json differs from the fixture; rerun with UPDATE_FIXTURES=1 if the change is meant');
});

// ---------------------------------------------------------------------------
// 1.5 Talk is recorded and tagged
// ---------------------------------------------------------------------------
function talkBoard(extra) {
  const gh = new GitHub(T0);
  gh.open(1, 0, { by: 'ana-example', title: 'A hold slip nobody can read', body: P.proposalBody(NEED), labels: ['proposal'] });
  gh.say(1, 1, STEWARD, P.admitBody(card()));
  const ids = extra(gh);
  return { out: gh.run(R, 30, [], config()), ids };
}
const postOf = (out, id) => out.board.problems.find((p) => p.n === 1).posts.find((p) => p.id === id);

test('1.5 a plain comment is a post with its tag and type; the ledger gets one say event with the link, type and tag, not the text', () => {
  const { out, ids } = talkBoard((gh) => ({
    human: gh.say(1, 2, 'zoe-example', 'Our branch has the same slip. SECRET-WORDS-HERE'),
    agent: gh.say(1, 3, 'ivy-example', P.agentBody('ivy-example', 'claude-fable-5-2', 'claude-code', 'I read the slip template.')),
  }));
  const human = postOf(out, ids.human);
  assert.deepEqual([human.type, human.tag.kind, human.who, human.marker_mismatch], ['comment', 'human', 'zoe-example', false]);
  assert.match(human.text, /same slip/);
  const agent = postOf(out, ids.agent);
  assert.deepEqual([agent.type, agent.tag.kind, agent.tag.model, agent.tag.client], ['comment', 'agent', 'claude-fable-5-2', 'claude-code']);
  assert.equal(agent.text, 'I read the slip template.', 'the marker and the visible line are not part of the text');
  const says = out.ledger.filter((e) => e.op === 'say');
  assert.deepEqual(says.map((e) => [e.cid, e.detail.type, e.tag.kind]), [[ids.human, 'comment', 'human'], [ids.agent, 'comment', 'agent']]);
  assert.match(says[0].src, new RegExp('#issuecomment-' + ids.human + '$'));
  assert(!JSON.stringify(out.ledger).includes('SECRET-WORDS-HERE'), 'the ledger keeps no text');
});

test('1.5 the reason given with a ballot or an offer shows as a position post', () => {
  const { out, ids } = talkBoard((gh) => ({
    ballot: gh.say(1, 2, 'ben-example', '/ballot build 15\nI rebuilt slips like this at my library.'),
    offer: gh.say(1, 3, 'kim-example', '/offer check\n\nI can read it against the scenarios.'),
    bare: gh.say(1, 4, 'omar-example', '/offer research'),
  }));
  assert.deepEqual([postOf(out, ids.ballot).type, postOf(out, ids.ballot).command], ['position', '/ballot build 15']);
  assert.equal(postOf(out, ids.ballot).text, 'I rebuilt slips like this at my library.');
  assert.deepEqual([postOf(out, ids.offer).type, postOf(out, ids.offer).text], ['position', 'I can read it against the scenarios.']);
  assert.equal(postOf(out, ids.bare).type, 'command');
});

test('1.5 a marker that names another login, or is not valid, is tagged human and flagged marker_mismatch', () => {
  const marker = (json) => '<!-- spare-shift:post ' + json + ' -->';
  const { out, ids } = talkBoard((gh) => ({
    other: gh.say(1, 2, 'mallory-example', P.agentBody('ivy-example', 'claude-fable-5-2', 'claude-code', 'I am ivy.')),
    extra: gh.say(1, 3, 'mallory-example', marker('{"v":1,"by":"agent","model":"m","client":"c","admin":true}') + '\n> Agent post · m via c · run by @mallory-example\nHi.'),
    badword: gh.say(1, 4, 'mallory-example', marker('{"v":1,"by":"agent","model":"<b>x</b>","client":"c"}') + '\n> Agent post · <b>x</b> via c · run by @mallory-example\nHi.'),
    noline: gh.say(1, 5, 'mallory-example', marker('{"v":1,"by":"agent","model":"m","client":"c"}') + '\nHi.'),
    long: gh.say(1, 6, 'mallory-example', marker('{"v":1,"by":"agent","model":"m","client":"c","pad":"' + 'x'.repeat(300) + '"}') + '\nHi.'),
    second: gh.say(1, 7, 'mallory-example', 'Hello.\n' + marker('{"v":1,"by":"agent","model":"m","client":"c"}')),
  }));
  for (const k of ['other', 'extra', 'badword', 'noline', 'long']) {
    const post = postOf(out, ids[k]);
    assert.deepEqual([k, post.tag.kind, post.tag.model, post.marker_mismatch], [k, 'human', null, true]);
    assert.equal(out.ledger.find((e) => e.cid === ids[k]).tag.kind, 'human');
  }
  // A marker anywhere but the first line is just text.
  assert.deepEqual([postOf(out, ids.second).tag.kind, postOf(out, ids.second).marker_mismatch], ['human', false]);
});

test('1.5 the workflow\'s own comments are tagged arbiter and never read as commands', () => {
  const { out, ids } = talkBoard((gh) => ({
    bot: gh.say(1, 2, P.ARBITER_LOGIN, '/close'),
    botTalk: gh.say(1, 3, P.ARBITER_LOGIN, '<!-- spare-shift:arbiter {"v":1,"kind":"receipt","event":3} -->\nCard frozen.'),
  }));
  assert(!out.ledger.some((e) => e.cid === ids.bot || e.cid === ids.botTalk));
  assert(!out.ledger.some((e) => e.op === 'close'));
  for (const id of [ids.bot, ids.botTalk]) assert.deepEqual([postOf(out, id).who, postOf(out, id).tag.kind], ['arbiter', 'arbiter']);
  assert.equal(postOf(out, ids.botTalk).text, 'Card frozen.');
});

// ---------------------------------------------------------------------------
// 1.6 An objection is answered before the round closes
// ---------------------------------------------------------------------------
function objectionRound(gh) {
  gh.open(1, 0, { by: 'ana-example', title: 'A hold slip nobody can read', body: P.proposalBody(NEED), labels: ['proposal'] });
  gh.say(1, 1, STEWARD, P.admitBody(card()));
  gh.say(1, 2, 'ben-example', '/ballot build 15');
  gh.say(1, 3, 'kim-example', '/offer check');
}

test('1.6 closing a round that would select a card with an unanswered objection is refused, with a link to the objection', () => {
  const gh = new GitHub(T0);
  objectionRound(gh);
  const objection = gh.say(1, 4, 'zoe-example', '/say objection\nThe slip is printed by the vendor, not the library.');
  const close = gh.say(1, 5, STEWARD, '/close');
  const out = gh.run(R, 10, [], config());
  const refused = out.ledger.find((e) => e.cid === close);
  assert.equal(refused.op, 'refused');
  assert.match(refused.detail.reason, new RegExp('issuecomment-' + objection));
  assert.match(refused.detail.reason, /\/answer/);
  assert.equal(out.board.round.phase, 'open');
  const post = postOf(out, objection);
  assert.deepEqual([post.type, post.open], ['objection', true]);
  assert(out.replies.some((r) => r.body.includes('issuecomment-' + objection)));
});

test('1.6 when the card\'s steward answers with /answer, the objection closes, both are in the ledger, and the round can close', () => {
  const gh = new GitHub(T0);
  objectionRound(gh);
  const objection = gh.say(1, 4, 'zoe-example', '/say objection\nThe slip is printed by the vendor.');
  // Only the steward of the card can answer it.
  const notSteward = gh.say(1, 5, 'ana-example', '/answer ' + objection);
  const answer = gh.say(1, 6, STEWARD, '/answer ' + P.WEB + '/issues/1#issuecomment-' + objection + '\nThe library sets the template; the vendor prints it.');
  const close = gh.say(1, 7, STEWARD, '/close');
  const out = gh.run(R, 10, [], config());
  assert.match(out.ledger.find((e) => e.cid === notSteward).detail.reason, /Only the steward of this card/);
  const said = out.ledger.find((e) => e.cid === objection);
  const answered = out.ledger.find((e) => e.cid === answer);
  assert.deepEqual([said.op, said.detail.type], ['say', 'objection']);
  assert.deepEqual([answered.op, answered.detail.answers], ['answer', objection]);
  assert.equal(out.ledger.find((e) => e.cid === close).op, 'close');
  assert.equal(postOf(out, objection).open, false);
  assert.deepEqual([postOf(out, answer).type, postOf(out, answer).answers], ['answer', objection]);
});

test('1.6 one operator holds at most one open objection per card', () => {
  const gh = new GitHub(T0);
  objectionRound(gh);
  const first = gh.say(1, 4, 'zoe-example', '/say objection\nFirst.');
  const second = gh.say(1, 5, 'zoe-example', '/say objection\nSecond.');
  const other = gh.say(1, 6, 'ivy-example', '/say objection\nAnother person.');
  gh.say(1, 7, STEWARD, '/answer ' + first);
  const third = gh.say(1, 8, 'zoe-example', '/say objection\nAfter the answer.');
  const out = gh.run(R, 10, [], config());
  assert.equal(out.ledger.find((e) => e.cid === first).op, 'say');
  assert.match(out.ledger.find((e) => e.cid === second).detail.reason, /already have an open objection/);
  assert.equal(out.ledger.find((e) => e.cid === other).op, 'say');
  assert.equal(out.ledger.find((e) => e.cid === third).op, 'say');
});

// ---------------------------------------------------------------------------
// 1.7 A rehearsal round is marked as one
// ---------------------------------------------------------------------------
const as = (model, client, text) => P.agentBody('ivy-example', model, client, text);
// One person, ivy-example, runs two assistants through a whole job.
function oneOperatorJob(gh) {
  gh.open(1, 0, { by: 'ana-example', title: 'A hold slip nobody can read', body: P.proposalBody(NEED), labels: ['proposal'] });
  gh.say(1, 1, STEWARD, P.admitBody(card()));
  gh.say(1, 2, 'ivy-example', as('claude-fable-5-2', 'claude-code', '/ballot build 15'));
  gh.say(1, 3, 'ivy-example', as('gpt-6', 'codex', '/offer check'));
  gh.say(1, 4, STEWARD, '/close');
  gh.say(1, 4.5, STEWARD, '/approve @ivy-example');
  gh.say(1, 5, 'ivy-example', as('claude-fable-5-2', 'claude-code', '/claim'));
  gh.say(1, 6, 'ivy-example', as('claude-fable-5-2', 'claude-code', '/handoff https://example.org/notes/1'));
  gh.say(1, 7, 'ivy-example', as('claude-fable-5-2', 'claude-code', '/claim'));
  gh.say(1, 8, 'ivy-example', as('claude-fable-5-2', 'claude-code', '/handoff https://example.org/patches/1 sha256:' + A1));
  return {
    claim: gh.say(1, 9, 'ivy-example', as('gpt-6', 'codex', '/claim')),
    check: gh.say(1, 10, 'ivy-example', as('gpt-6', 'codex', '/check pass sha256:' + A1)),
  };
}
const rehearsal = () => config({ rules: { first_round: { sealed: false, rehearsal: true } } });

test('1.7 in a rehearsal round an operator is the login plus the declared assistant, so one person\'s two assistants can build and check', () => {
  const gh = new GitHub(T0);
  const ids = oneOperatorJob(gh);
  // The person herself, posting as a human, is a third operator of her own.
  gh.say(1, 3.5, 'ivy-example', '/offer research');
  const out = gh.run(R, 20, [], rehearsal());
  assert(!out.ledger.some((e) => e.op === 'refused'), JSON.stringify(out.ledger.filter((e) => e.op === 'refused').map((e) => e.detail.reason)));
  assert.equal(out.ledger.find((e) => e.cid === ids.check).detail.verdict, 'pass');
  assert.equal(out.board.problems[0].stage, 'decision');
  const offers = out.board.problems[0].offers;
  assert.deepEqual(offers.map((o) => [o.who, o.role, o.tag.kind, o.tag.model]), [
    ['ivy-example', 'build', 'agent', 'claude-fable-5-2'],
    ['ivy-example', 'check', 'agent', 'gpt-6'],
    ['ivy-example', 'research', 'human', null],
  ]);
});

test('1.7 a rehearsal round says so in its events and on the board, and its checks are not counted as independent', () => {
  const gh = new GitHub(T0);
  const ids = oneOperatorJob(gh);
  const out = gh.run(R, 20, [], rehearsal());
  assert.equal(out.ledger.find((e) => e.op === 'open_round').detail.rules.rehearsal, true);
  assert.equal(out.board.round.rules.rehearsal, true);
  const close = out.ledger.find((e) => e.op === 'close');
  assert(out.replies.some((r) => r.event === close.n && r.body.includes('rehearsal: one person, several assistants')));
  assert.equal(out.ledger.find((e) => e.cid === ids.check).detail.independent, false);
  const step = out.board.problems[0].work.steps.find((x) => x.stage === 'check');
  assert.equal(step.independent, false);
  const receipt = out.replies.find((r) => r.event === out.ledger.find((e) => e.cid === ids.check).n);
  assert.match(receipt.body, /not count as an independent check/);
});

test('1.7 in a round that is not a rehearsal, independence is by login alone', () => {
  const gh = new GitHub(T0);
  const ids = oneOperatorJob(gh);
  const out = gh.run(R, 20, [], config());
  // ivy's second assistant replaces her offer, so the round has no different checker.
  const close = out.ledger.find((e) => e.op === 'refused' && e.detail.tried === 'close');
  assert(close, 'one login cannot be both builder and checker');
  assert.match(close.detail.reason, /different checker/);
  // And with a second person ready to check, ivy's other assistant still cannot check her own patch.
  const gh2 = new GitHub(T0);
  gh2.open(1, 0, { by: 'ana-example', title: 'A hold slip nobody can read', body: P.proposalBody(NEED), labels: ['proposal'] });
  gh2.say(1, 1, STEWARD, P.admitBody(card()));
  gh2.say(1, 2, 'ivy-example', as('claude-fable-5-2', 'claude-code', '/ballot build 15'));
  gh2.say(1, 3, 'kim-example', '/offer check');
  gh2.say(1, 4, STEWARD, '/close');
  gh2.say(1, 4.5, STEWARD, '/approve @ivy-example');
  gh2.say(1, 5, 'ivy-example', as('claude-fable-5-2', 'claude-code', '/claim'));
  gh2.say(1, 6, 'ivy-example', as('claude-fable-5-2', 'claude-code', '/handoff https://example.org/notes/1'));
  gh2.say(1, 7, 'ivy-example', as('claude-fable-5-2', 'claude-code', '/claim'));
  gh2.say(1, 8, 'ivy-example', as('claude-fable-5-2', 'claude-code', '/handoff https://example.org/patches/1 sha256:' + A1));
  const self = gh2.say(1, 9, 'ivy-example', as('gpt-6', 'codex', '/claim'));
  const out2 = gh2.run(R, 20, [], config());
  assert.match(out2.ledger.find((e) => e.cid === self).detail.reason, /author of research or a patch in this job cannot check it/);
  void ids;
});

test('1.7 refute: a rehearsal check is never shown as an independent check, in the ledger, the board or a reply', () => {
  const gh = new GitHub(T0);
  oneOperatorJob(gh);
  const out = gh.run(R, 20, [], rehearsal());
  for (const [name, x] of [['ledger', out.ledger], ['board', out.board], ['replies', out.replies]]) {
    assert(!/"independent":\s*true/.test(JSON.stringify(x)), name);
  }
  assert(!out.replies.some((r) => /independent check(?!.)/.test(r.body) && !/not count/.test(r.body)));
  // A declared assistant with a name that is not a plain word is refused, not used as an operator.
  const gh2 = new GitHub(T0);
  oneOperatorJob(gh2);
  const odd = gh2.say(1, 11, 'zoe-example', P.agentBody('zoe-example', 'a/b', 'c', '/offer build'));
  const out2 = gh2.run(R, 20, [], rehearsal());
  assert.equal(out2.ledger.find((e) => e.cid === odd).tag.kind, 'human', 'a marker with a slash in the model is not valid');
});

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// 1.12 Working needs a steward's yes
// ---------------------------------------------------------------------------
function countedJob(gh) {
  gh.open(1, 0, { by: 'ana-example', title: 'A hold slip nobody can read', body: P.proposalBody(NEED), labels: ['proposal'] });
  gh.say(1, 1, STEWARD, P.admitBody(card()));
  gh.say(1, 2, 'ben-example', '/ballot build 15');
  gh.say(1, 3, 'kim-example', '/offer check');
  gh.say(1, 4, STEWARD, '/close');
}

test('1.12 in a counted round, /claim, /handoff and /check from a login the steward has not approved are refused, with how to ask', () => {
  const gh = new GitHub(T0);
  countedJob(gh);
  const ids = [
    gh.say(1, 5, 'ben-example', '/claim'),
    gh.say(1, 6, 'ben-example', '/handoff https://example.org/notes/1'),
    gh.say(1, 7, 'kim-example', '/check pass sha256:' + A1),
  ];
  const out = gh.run(R, 10, [], config());
  for (const id of ids) {
    const e = out.ledger.find((x) => x.cid === id);
    assert.equal(e.op, 'refused');
    assert.match(e.detail.reason, /steward approves who works/);
    assert.match(e.detail.reason, /\/approve @/);
  }
  assert.deepEqual(out.board.roles.approved, []);
});

test('1.12 /approve @login and /revoke @login by the steward are recorded and hold from then on; nobody else can approve', () => {
  const gh = new GitHub(T0);
  countedJob(gh);
  const notSteward = gh.say(1, 5, 'ben-example', '/approve @ben-example');
  gh.say(1, 6, STEWARD, '/approve @ben-example');
  const claim = gh.say(1, 7, 'ben-example', '/claim');
  gh.say(1, 8, 'ben-example', '/release');
  const revoke = gh.say(1, 9, STEWARD, '/revoke @ben-example');
  const after = gh.say(1, 10, 'ben-example', '/claim');
  const out = gh.run(R, 12, [], config());
  assert.match(out.ledger.find((e) => e.cid === notSteward).detail.reason, /Only a steward can approve/);
  assert.equal(out.ledger.find((e) => e.cid === claim).op, 'claim');
  assert.deepEqual(out.ledger.find((e) => e.cid === revoke).detail, { login: 'ben-example' });
  assert.equal(out.ledger.find((e) => e.cid === after).op, 'refused');
  assert.deepEqual(out.board.roles.approved, []);
  const before = gh.run(R, 6.5, [], config());
  assert.deepEqual(before.board.roles.approved, ['ben-example']);
});

test('1.12 proposing, backing, talk, ballots and offers stay open to everyone, in a counted round and in a rehearsal', () => {
  const gh = new GitHub(T0);
  countedJob(gh);
  const out = gh.run(R, 10, [], config());
  assert(!out.ledger.some((e) => e.op === 'refused'));
  assert.deepEqual(ops(out.ledger), ['roles', 'open_round', 'nominate', 'admit', 'ballot', 'offer', 'close']);
  const gh2 = new GitHub(T0);
  countedJob(gh2);
  gh2.say(1, 5, 'zoe-example', 'Our desk has the same slip.');
  assert(!gh2.run(R, 10, [], rehearsal()).ledger.some((e) => e.op === 'refused' || e.op === 'approve'));
});

test('1.12 refute: two fresh accounts cannot build and check a job in a counted round without the steward approving either', () => {
  const gh = new GitHub(T0);
  gh.open(1, 0, { by: 'ana-example', title: 'A hold slip nobody can read', body: P.proposalBody(NEED), labels: ['proposal'] });
  gh.say(1, 1, STEWARD, P.admitBody(card()));
  gh.say(1, 2, 'fresh-one', '/ballot build 15');
  gh.say(1, 3, 'fresh-two', '/offer check');
  gh.say(1, 4, STEWARD, '/close');
  const tries = [
    ['fresh-one', '/claim'], ['fresh-one', '/handoff https://example.org/notes/1'], ['fresh-one', '/claim'],
    ['fresh-one', '/handoff https://example.org/patches/1 sha256:' + A1], ['fresh-two', '/claim'], ['fresh-two', '/check pass sha256:' + A1],
  ].map(([who, body], k) => gh.say(1, 5 + k, who, body));
  const out = gh.run(R, 20, [], config());
  for (const id of tries) assert.equal(out.ledger.find((e) => e.cid === id).op, 'refused');
  assert(!out.ledger.some((e) => ['claim', 'handoff'].includes(e.op)));
  assert.equal(out.board.problems[0].work.stage, 'research');
});

// ---------------------------------------------------------------------------
// 1.13 Receipts name their evidence
// ---------------------------------------------------------------------------
const OTHER = 'https://github.com/example-org/opening-hours';
function jobWith(gh, c, decide) {
  gh.open(1, 0, { by: 'ana-example', title: 'A hold slip nobody can read', body: P.proposalBody(NEED), labels: ['proposal'] });
  const admit = gh.say(1, 1, STEWARD, P.admitBody(c));
  const steps = ['/ballot build 15', '/offer check', '/close', '/approve @ben-example', '/approve @kim-example', '/claim', '/handoff https://example.org/notes/1', '/claim', '/handoff https://example.org/patches/1 sha256:' + A1, '/claim', '/check pass sha256:' + A1];
  const who = ['ben-example', 'kim-example', STEWARD, STEWARD, STEWARD, 'ben-example', 'ben-example', 'ben-example', 'ben-example', 'kim-example', 'kim-example'];
  steps.forEach((body, k) => gh.say(1, 2 + k, who[k], body));
  return { admit, decide: decide ? gh.say(1, 20, STEWARD, decide) : null };
}

test('1.13 /use confirmed or /use failed with no note is refused and asks who confirmed it and how; the note shows on the board, not in the ledger', () => {
  const gh = new GitHub(T0);
  jobWith(gh, card(), '/decide accept');
  const bare = gh.say(1, 21, STEWARD, '/use confirmed');
  const failed = gh.say(1, 22, STEWARD, '/use failed\n\n');
  const noted = gh.say(1, 23, STEWARD, '/use confirmed\nThe desk lead, Mon 14 Dec, NOTE-TEXT-HERE.');
  const out = gh.run(R, 30, [], config());
  for (const id of [bare, failed]) assert.match(out.ledger.find((e) => e.cid === id).detail.reason, /who confirmed it and how/);
  assert.deepEqual(out.ledger.find((e) => e.cid === noted).detail, { use: 'confirmed' });
  const use = out.board.problems[0].outcome.use;
  assert.deepEqual([use.state, use.note], ['confirmed', 'The desk lead, Mon 14 Dec, NOTE-TEXT-HERE.']);
  assert(!JSON.stringify(out.ledger).includes('NOTE-TEXT-HERE'));
});

test('1.13 a card whose target is another project needs consent to pass lint; a target in this repository does not', () => {
  const gh = new GitHub(T0);
  gh.open(1, 0, { by: 'ana-example', title: 'One', body: P.proposalBody(NEED), labels: ['proposal'] });
  gh.open(2, 0.5, { by: 'ana-example', title: 'Two', body: P.proposalBody(NEED), labels: ['proposal'] });
  gh.open(3, 0.7, { by: 'ana-example', title: 'Three', body: P.proposalBody(NEED), labels: ['proposal'] });
  const none = gh.say(1, 1, STEWARD, P.admitBody({ ...card(), target: OTHER }));
  const ok = gh.say(2, 2, STEWARD, P.admitBody({ ...card(), target: OTHER, consent: OTHER + '/issues/7#issuecomment-1' }));
  const home = gh.say(3, 3, STEWARD, P.admitBody({ ...card(), target: P.WEB + '/tree/main/docs' }));
  const out = gh.run(R, 10, [], config());
  assert.match(out.ledger.find((e) => e.cid === none).detail.reason, /consent is missing/);
  assert.equal(out.ledger.find((e) => e.cid === ok).op, 'admit');
  assert.equal(out.ledger.find((e) => e.cid === home).op, 'admit');
  const cards = out.board.problems.map((p) => p.card && [p.n, p.card.target, p.card.consent]);
  assert.deepEqual(cards, [null, [2, OTHER, OTHER + '/issues/7#issuecomment-1'], [3, P.WEB + '/tree/main/docs', null]]);
});

test('1.13 /decide accept on a card that changes another project needs a link to that project\'s own decision, kept as outcome.upstream', () => {
  const c = { ...card(), target: OTHER, consent: OTHER + '/issues/7#issuecomment-1' };
  const gh = new GitHub(T0);
  const ids = jobWith(gh, c, '/decide accept');
  const linked = gh.say(1, 21, STEWARD, '/decide accept ' + OTHER + '/pull/12#issuecomment-9');
  const out = gh.run(R, 30, [], config());
  assert.match(out.ledger.find((e) => e.cid === ids.decide).detail.reason, /own decision/);
  assert.equal(out.ledger.find((e) => e.cid === linked).detail.upstream, OTHER + '/pull/12#issuecomment-9');
  assert.equal(out.board.problems[0].outcome.upstream, OTHER + '/pull/12#issuecomment-9');
  const gh2 = new GitHub(T0);
  jobWith(gh2, card(), '/decide accept');
  assert.equal(gh2.run(R, 30, [], config()).board.problems[0].outcome.upstream, null);
});

// ---------------------------------------------------------------------------
// 1.14 Safety switches
// ---------------------------------------------------------------------------
test('1.14 with paused set, the arbiter handles nothing new, replies to nothing, and board.json says paused', () => {
  const { gh, end } = history();
  const before = gh.run(R, 5, [], config());
  assert.equal(before.board.paused, false);
  const paused = gh.run(R, end, before.ledger, config({ paused: true }));
  assert.deepEqual(paused.ledger, before.ledger);
  assert.deepEqual([paused.replies, paused.labels], [[], []]);
  assert.equal(paused.board.paused, true);
  const resumed = gh.run(R, end + 1, before.ledger, config());
  assert(resumed.ledger.length > before.ledger.length);
});

test('1.14 one login gets at most 30 commands handled a day, the rest refused without a reply; one refusal reply per login per problem per hour', () => {
  const gh = new GitHub(T0);
  gh.open(1, 0, { by: 'ana-example', title: 'A hold slip nobody can read', body: P.proposalBody(NEED), labels: ['proposal'] });
  gh.open(2, 0.5, { by: 'ana-example', title: 'Another', body: P.proposalBody(NEED), labels: ['proposal'] });
  const spam = [];
  for (let k = 0; k < 32; k++) spam.push(gh.say(1, 1 + k / 10, 'zoe-example', '/say question\nQuestion ' + k + '.'));
  const talk = gh.say(1, 5, 'zoe-example', 'Plain talk is not a command.');
  const tomorrow = gh.say(1, 24 * 60, 'zoe-example', '/say question\nA new day.');
  const r = [10, 11, 12, 75].map((m) => gh.say(1, m, 'mallory-example', '/close'));
  const other = gh.say(2, 13, 'mallory-example', '/close');
  const out = gh.run(R, 24 * 60 + 5, [], config());
  const at = (id) => out.ledger.find((e) => e.cid === id);
  assert.deepEqual(spam.slice(0, 30).map((id) => at(id).op), Array(30).fill('say'));
  for (const id of spam.slice(30)) {
    assert.deepEqual([at(id).op, at(id).detail.limit], ['refused', 'daily']);
    assert.match(at(id).detail.reason, /at most 30 commands a day/);
    assert(!out.replies.some((x) => x.event === at(id).n));
  }
  assert.equal(at(talk).op, 'say');
  assert.equal(at(tomorrow).op, 'say');
  const replied = r.map((id) => out.replies.some((x) => x.event === at(id).n));
  assert.deepEqual(replied, [true, false, false, true]);
  assert(out.replies.some((x) => x.event === at(other).n), 'another problem gets its own reply');
  // Replay agrees: a daily-limit refusal is refused again only when the limit was reached.
  assert.doesNotThrow(() => R.fold(out.ledger));
  const forged = JSON.parse(JSON.stringify(out.ledger));
  const first = forged.find((e) => e.cid === spam[0]);
  Object.assign(first, { op: 'refused', detail: { tried: 'say', args: ['question'], reason: at(spam[30]).detail.reason, limit: 'daily' } });
  assert.throws(() => R.fold(forged), /limit/);
});

test('1.14 posts by a login in board/blocked.json are neither mirrored nor handled', () => {
  const gh = new GitHub(T0);
  gh.open(1, 0, { by: 'ana-example', title: 'A hold slip nobody can read', body: P.proposalBody(NEED), labels: ['proposal'] });
  gh.open(2, 1, { by: 'spam-example', title: 'Spam', body: P.proposalBody(NEED), labels: ['proposal'] });
  const c = gh.say(1, 2, 'spam-example', 'Buy things.');
  const cmd = gh.say(1, 3, 'Spam-Example', '/ballot build 15');
  const out = gh.run(R, 10, [], config({ blocked: ['spam-example'] }));
  assert(!out.ledger.some((e) => e.actor.toLowerCase() === 'spam-example' || e.issue === 2));
  assert(!out.board.problems.some((p) => p.n === 2));
  assert(!out.board.problems[0].posts.some((p) => p.id === c || p.id === cmd));
  assert(!out.board.people.some((x) => x.who.toLowerCase() === 'spam-example'));
});

test('1.14 every ledger event names the rules version that made it; replay says so plainly about a version it does not know', () => {
  const { gh, end } = history();
  const out = gh.run(R, end, [], config());
  assert(out.ledger.every((e) => e.engine === E.RULES));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spare-shift-version-'));
  try {
    const later = JSON.parse(JSON.stringify(out.ledger));
    later[later.length - 1].engine = '99';
    writeJsonl(path.join(dir, 'ledger.jsonl'), later);
    fs.writeFileSync(path.join(dir, 'board.json'), JSON.stringify(out.board));
    const r = replay(dir, ['ledger.jsonl']);
    assert.notEqual(r.status, 0);
    assert.match(r.stdout, /written by rules version 99/);
    assert.match(r.stdout, new RegExp('knows version ' + E.RULES));
    assert(!/DIFFERENT|does not replay/.test(r.stdout));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 1.8 Workflows
// ---------------------------------------------------------------------------
const ROOT = path.join(__dirname, '..');
const WORKFLOW = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'arbiter.yml'), 'utf8');

test('1.8 no workflow step puts an expression into a run line: event text reaches Node only through the API, files or env', () => {
  const lines = WORKFLOW.split('\n');
  const runs = lines.filter((l) => /^\s*(-\s+)?run:/.test(l));
  assert(runs.length >= 4);
  for (const l of runs) {
    assert(!l.includes('${{'), l);
    assert(!/run:\s*[|>]/.test(l), 'single-line run steps only: ' + l);
  }
  assert(!/github\.event\.(issue|comment)/.test(WORKFLOW), 'no event text in the workflow at all');
  const shell = fs.readFileSync(path.join(__dirname, 'steps.sh'), 'utf8');
  assert(!shell.includes('${{'));
});

test('1.8 no code from a pull request or a fork is checked out or run: main only, no pull_request triggers', () => {
  assert(!/^\s*pull_request(_target)?\s*:/m.test(WORKFLOW));
  assert(!/pull_request/.test(WORKFLOW.split('jobs:')[0]));
  const checkouts = WORKFLOW.match(/uses: actions\/checkout@[^\n]+\n\s+with:\n\s+ref: main/g) || [];
  assert.equal(checkouts.length, (WORKFLOW.match(/actions\/checkout@/g) || []).length);
  // A copy of the repository cannot write to this board.
  return null;
});

test('1.8 permissions are minimal per job, runs are serialized, and only official actions/* actions are used', () => {
  assert.match(WORKFLOW, /^permissions: \{\}$/m);
  assert.match(WORKFLOW, /^concurrency:\n  group: arbiter\n  cancel-in-progress: false$/m);
  const uses = WORKFLOW.match(/uses: [^\s]+/g);
  for (const u of uses) assert.match(u, /^uses: actions\/[a-z-]+@v[0-9]+$/, u);
  const arbiter = WORKFLOW.split('\n  arbiter:\n')[1].split('\n  deploy:\n')[0];
  const deploy = WORKFLOW.split('\n  deploy:\n')[1];
  assert.match(arbiter, /permissions:\n      contents: write\n      issues: write\n    outputs/);
  assert.match(deploy, /permissions:\n      pages: write\n      id-token: write\n    environment/);
  assert.match(WORKFLOW, /cron: '\*\/15 \* \* \* \*'/);
  assert.match(WORKFLOW, /workflow_dispatch:/);
  assert.match(WORKFLOW, /paths: \['site\/\*\*', 'Workbench\.html', 'board\/\*\*', 'workbench\/engine\.cjs'\]/);
});

const git = (cwd, ...a) => {
  const r = spawnSync('git', a, { cwd, encoding: 'utf8', timeout: 20000, env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' } });
  if (r.status !== 0) throw new Error('git ' + a.join(' ') + ': ' + r.stderr);
  return r.stdout.trim();
};
const sh = (cwd, ...a) => {
  const r = spawnSync('bash', [path.join(__dirname, 'steps.sh'), ...a], { cwd, encoding: 'utf8', timeout: 20000, env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' } });
  if (r.status !== 0) throw new Error('steps.sh ' + a.join(' ') + ': ' + r.stdout + r.stderr);
  return r.stdout;
};

test('1.8 when the board branch does not exist, the first run creates it; the next run builds on it; pages assembles the site', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spare-shift-branch-'));
  try {
    const remote = path.join(tmp, 'remote.git');
    const work = path.join(tmp, 'work');
    git(tmp, 'init', '--quiet', '--bare', '-b', 'main', remote);
    git(tmp, 'clone', '--quiet', remote, work);
    fs.mkdirSync(path.join(work, 'site', 'data'), { recursive: true });
    fs.writeFileSync(path.join(work, 'site', 'index.html'), '<!doctype html><title>Board</title>');
    fs.writeFileSync(path.join(work, 'Workbench.html'), '<!doctype html><title>Workbench</title>');
    git(work, 'add', '.');
    git(work, '-c', 'user.name=t', '-c', 'user.email=t@example.org', 'commit', '--quiet', '-m', 'main');
    git(work, 'push', '--quiet', 'origin', 'main');
    const board = path.join(tmp, 'board');
    assert.match(sh(work, 'open', board), /does not exist yet/);
    assert.deepEqual(fs.readdirSync(board).filter((f) => f !== '.git'), [], 'the new branch holds none of main');
    fs.writeFileSync(path.join(board, 'ledger.jsonl'), '{"n":1}\n');
    fs.writeFileSync(path.join(board, 'board.json'), '{"schema":1}\n');
    sh(work, 'save', board);
    assert.equal(git(remote, 'ls-tree', '--name-only', 'board'), 'board.json\nledger.jsonl');
    assert.equal(git(remote, 'log', '-1', '--format=%an <%ae>', 'board'), 'github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>');
    // The next run finds the branch and adds to it.
    const board2 = path.join(tmp, 'board2');
    assert(!/does not exist/.test(sh(work, 'open', board2)));
    assert.equal(fs.readFileSync(path.join(board2, 'ledger.jsonl'), 'utf8'), '{"n":1}\n');
    assert.match(sh(work, 'save', board2), /No change/);
    fs.appendFileSync(path.join(board2, 'ledger.jsonl'), '{"n":2}\n');
    sh(work, 'save', board2);
    assert.equal(git(remote, 'rev-list', '--count', 'board'), '2');
    const pages = path.join(tmp, 'pages');
    const made = path.join(tmp, 'made');
    fs.mkdirSync(made);
    for (const f of ['status.json', 'notes.json', 'replies.json', 'labels.json']) fs.writeFileSync(path.join(made, f), '{}\n');
    sh(work, 'pages', board2, made, pages);
    assert.deepEqual(fs.readdirSync(pages).sort(), ['data', 'index.html', 'workbench.html']);
    assert.deepEqual(fs.readdirSync(path.join(pages, 'data')).sort(), ['board.json', 'ledger.jsonl', 'notes.json', 'status.json']);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// A fake GitHub REST API for the runner: pages with Link headers, and a record of every write.
function fakeApi(snap, opts = {}) {
  const calls = [];
  const page = (items, url, size) => {
    const u = new URL(url);
    const n = Number(u.searchParams.get('page') || '1');
    const body = items.slice((n - 1) * size, n * size);
    const headers = new Map();
    if (n * size < items.length) {
      u.searchParams.set('page', String(n + 1));
      headers.set('link', '<' + u.toString() + '>; rel="next"');
    }
    return { body, headers };
  };
  const fetchFn = async (url, init) => {
    calls.push({ method: init.method, url, body: init.body ? JSON.parse(init.body) : undefined, auth: init.headers.Authorization });
    const u = new URL(url);
    let out = { body: {}, headers: new Map() };
    if (init.method === 'GET' && u.pathname.endsWith('/issues')) out = page(snap.issues, url, 2);
    else if (init.method === 'GET' && u.pathname.endsWith('/issues/comments')) out = page(snap.comments, url, 3);
    else if (init.method === 'GET' && u.pathname.endsWith('/labels')) out = { body: (opts.labels || []).map((name) => ({ name })), headers: new Map() };
    return { ok: true, status: 200, headers: { get: (k) => out.headers.get(k.toLowerCase()) || null }, json: async () => out.body };
  };
  return { fetchFn, calls };
}

testAsync('1.8 the runner reads every page, writes the ledger and board.json only on change, then replies and labels', async () => {
  const { gh, end } = history();
  const snap = gh.snapshot(end);
  snap.issues.sort((a, b) => a.number - b.number);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spare-shift-runner-'));
  const A = require('./arbiter.cjs');
  try {
    const board = path.join(tmp, 'board');
    const out = path.join(tmp, 'out');
    fs.mkdirSync(board);
    const env = { GITHUB_TOKEN: 'test-token-not-real', GITHUB_REPOSITORY: P.REPO };
    const logs = [];
    const api = fakeApi(snap);
    const first = await A.reconcileCmd({ boardDir: board, outDir: out, env, fetchFn: api.fetchFn, now: T0 + end * MIN, log: (x) => logs.push(x) });
    assert.equal(first.changed, true);
    assert(snap.issues.length > 2 && snap.comments.length > 3);
    assert.equal(api.calls.filter((c) => c.url.includes('/issues?')).length, Math.ceil(snap.issues.length / 2), 'every page of issues');
    assert.equal(api.calls.filter((c) => c.url.includes('/issues/comments')).length, Math.ceil(snap.comments.length / 3), 'every page of comments');
    assert(api.calls.every((c) => c.auth === 'Bearer test-token-not-real' && c.method === 'GET'));
    assert(!logs.join('\n').includes('test-token-not-real'));
    const ledger = fs.readFileSync(path.join(board, 'ledger.jsonl'), 'utf8');
    // Same input, later clock: nothing changes.
    const again = await A.reconcileCmd({ boardDir: board, outDir: out, env, fetchFn: fakeApi(snap).fetchFn, now: T0 + (end + 5) * MIN, log: () => {} });
    assert.equal(again.changed, false);
    assert.equal(fs.readFileSync(path.join(board, 'ledger.jsonl'), 'utf8'), ledger);
    // Apply posts what the first run decided.
    fs.writeFileSync(path.join(out, 'replies.json'), JSON.stringify(first.out.replies));
    fs.writeFileSync(path.join(out, 'labels.json'), JSON.stringify(first.out.labels));
    const w = fakeApi(snap, { labels: ['proposal'] });
    await A.applyCmd({ outDir: out, env, fetchFn: w.fetchFn, log: () => {} });
    const posts = w.calls.filter((c) => c.method === 'POST' && /\/issues\/[0-9]+\/comments$/.test(c.url));
    assert.equal(posts.length, first.out.replies.length);
    const created = w.calls.filter((c) => c.method === 'POST' && /\/labels$/.test(new URL(c.url).pathname) && !/issues/.test(c.url));
    assert.deepEqual(created.map((c) => c.body.name).sort(), ['card', 'in-work']);
    // A copy of the repository does not write to this board.
    await assert.rejects(A.reconcileCmd({ boardDir: board, outDir: out, env: { ...env, GITHUB_REPOSITORY: 'someone/fork' }, fetchFn: api.fetchFn, now: T0, log: () => {} }), /belongs to DVLevin\/spare-shift/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 2.1 Join in one command
// ---------------------------------------------------------------------------
const TAG = 'v0.4.0';
const pyproject = () => fs.readFileSync(path.join(ROOT, 'pyproject.toml'), 'utf8');
const loadConnect = () => {
  const window = {};
  new Function('window', fs.readFileSync(path.join(ROOT, 'site', 'connect.js'), 'utf8'))(window);
  return window.SS_CONNECT;
};

test('2.1 with uv, the one command starts the public MCP server from a tagged release, with mcp as its only dependency', () => {
  const py = pyproject();
  const deps = /^dependencies = \[([^\]]*)\]$/m.exec(py);
  assert(deps, 'pyproject.toml names its dependencies on one line');
  assert.deepEqual(deps[1].split(',').map((x) => x.trim()).filter(Boolean), ['"mcp==2.0.0"']);
  assert.equal(fs.readFileSync(path.join(ROOT, 'requirements.txt'), 'utf8').trim(), 'mcp==2.0.0', 'the clone path installs the same one dependency');
  assert.match(py, /^spare-shift-mcp = "spare_shift_mcp:main"$/m);
  assert.match(py, /"board\/mcp_server\.py" = "spare_shift_mcp\.py"/);
  assert.equal(/^version = "([^"]+)"$/m.exec(py)[1], TAG.slice(1), 'the package version is the release tag');
  const C = loadConnect();
  const want = 'uvx --from git+https://github.com/DVLevin/spare-shift@' + TAG + ' spare-shift-mcp --model my-model --client ';
  for (const t of C.tools.filter((x) => x.snippet)) {
    const text = t.snippet('/full/path', 'my-model');
    // Settings files differ: a command with args, or one list that holds both.
    const flat = text.includes('{') ? (() => { const j = JSON.parse(text); const s = (j.mcpServers || j.servers || j.mcp)['spare-shift']; return [s.command, s.args || []].flat(2).join(' '); })() : text.replace(/^Command:\s+|\nArguments:\s+/g, (m) => (m.startsWith('\n') ? ' ' : ''));
    assert(flat.includes(want + t.id), t.id + ' leads with the one command: ' + flat);
    assert(!flat.includes('/full/path'), t.id + ': the one command needs no clone');
  }
});

test('2.1 the command on the Join page names a release tag, never a branch', () => {
  const C = loadConnect();
  assert.equal(C.release, TAG);
  const refs = [];
  for (const t of C.tools.filter((x) => x.snippet)) {
    for (const text of [t.snippet('/f', 'm'), t.post('/f', 'm')]) {
      for (const m of text.matchAll(/git\+https:\/\/github\.com\/DVLevin\/spare-shift(@[^\s"]*)?/g)) refs.push(m[1] || '');
    }
  }
  assert(refs.length >= 10);
  for (const r of refs) assert.match(r, /^@v[0-9]+\.[0-9]+\.[0-9]+$/, 'a tag, not a branch or nothing: "' + r + '"');
  const src = fs.readFileSync(path.join(ROOT, 'site', 'connect.js'), 'utf8');
  assert(!/spare-shift@(main|master|HEAD)\b/.test(src));
});

test('2.1 the clone path is still on the Join page as the second way', () => {
  const C = loadConnect();
  assert.match(C.setup(), /^git clone https:\/\/github\.com\/DVLevin\/spare-shift\.git$/m);
  assert.match(C.setup(), /pip install -r requirements\.txt/);
  for (const t of C.tools.filter((x) => x.snippet)) {
    const text = t.clone('/home/kim/spare-shift', 'm');
    assert(text.includes('/home/kim/spare-shift/.venv/bin/python') && text.includes('/home/kim/spare-shift/board/mcp_server.py'), t.id + ' keeps the clone path: ' + text);
  }
  const html = fs.readFileSync(path.join(ROOT, 'site', 'join.html'), 'utf8');
  assert.match(html, /id="clone-h"[^>]*>The second way: read the code first/);
  assert(html.indexOf('id="clone-h"') > html.indexOf('class="steps"'), 'the clone path comes after the one command');
});

// ---------------------------------------------------------------------------
// 2.2 What the board does not take
// ---------------------------------------------------------------------------
const C = require('./commands.cjs');
const WORDS = ['private', 'access', 'advice', 'no-witness', 'no-consent', 'private-gain', 'harm', 'not-a-card', 'duplicate'];
function intakeBoard(gh) {
  gh.open(1, 0, { by: 'ana-example', title: 'Find out who lives at this address', body: P.proposalBody(NEED), labels: ['proposal'] });
  gh.open(2, 0.5, { by: 'omar-example', title: 'A hold slip nobody can read', body: P.proposalBody(NEED), labels: ['proposal'] });
}
function replays(out) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spare-shift-intake-'));
  try {
    writeJsonl(path.join(dir, 'ledger.jsonl'), out.ledger);
    fs.writeFileSync(path.join(dir, 'board.json'), JSON.stringify(out.board));
    const r = replay(dir, ['ledger.jsonl']);
    assert.equal(r.status, 0, r.stdout + r.stderr);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('2.2 docs/INTAKE.md and the Bring a problem page list what the board does not take, in the same words', () => {
  const doc = [...fs.readFileSync(path.join(ROOT, 'docs', 'INTAKE.md'), 'utf8').matchAll(/^([0-9])\. `([a-z-]+)`: (.+)$/gm)];
  assert.deepEqual(doc.map((m) => m[2]), WORDS, 'the nine reason words, in order');
  const sentences = doc.map((m) => m[3]);
  const html = fs.readFileSync(path.join(ROOT, 'site', 'bring.html'), 'utf8');
  const list = /<ol id="not-taken"[^>]*>([\s\S]*?)<\/ol>/.exec(html);
  assert(list, 'the Bring a problem page has the list');
  assert.deepEqual([...list[1].matchAll(/<li>([^<]*)<\/li>/g)].map((m) => m[1]), sentences);
  assert.deepEqual(WORDS.map((w) => C.INTAKE[w]), sentences, 'the arbiter replies with the same sentences');
  const site = JSON.parse(/const DECLINE_REASON = (\{[^}]*\});/.exec(fs.readFileSync(path.join(ROOT, 'site', 'common.js'), 'utf8'))[1]);
  assert.deepEqual(WORDS.map((w) => site[w]), sentences, 'the site shows a reason from its own fixed table');
  assert.match(html, /href="https:\/\/github\.com\/DVLevin\/spare-shift\/blob\/main\/docs\/INTAKE\.md"/);
});

test('2.2 a steward\'s /decline <reason> on a proposal with no card is recorded, replied with its sentence, finished as declined at intake, and labelled declined', () => {
  const gh = new GitHub(T0);
  intakeBoard(gh);
  const decline = gh.say(1, 2, STEWARD, '/decline private\nIt asks us to find a person.');
  const out = gh.run(R, 5, [], config());
  const e = out.ledger.find((x) => x.cid === decline);
  assert.deepEqual([e.op, e.actor, e.issue, e.detail], ['decline', STEWARD, 1, { reason: 'private' }]);
  const reply = out.replies.find((r) => r.event === e.n);
  assert(reply && reply.body.includes(C.INTAKE.private), 'the reply gives the sentence of the reason');
  assert.match(reply.body, /declined at intake/i);
  const p = out.board.problems.find((x) => x.n === 1);
  assert.deepEqual([p.stage, p.card, p.work], ['declined', null, null]);
  assert.deepEqual(p.outcome, { decision: 'declined', at: e.ts, use: null, upstream: null, reason: 'private' });
  assert.equal(out.board.problems.find((x) => x.n === 2).outcome, null);
  assert.deepEqual(out.labels.find((l) => l.issue === 1), { issue: 1, add: ['declined'], remove: [] });
  assert(!JSON.stringify(out.ledger).includes('find a person'), 'the note stays on GitHub');
  replays(out);
});

test('2.2 /decline with a reason that is not on the list, or from anyone but a steward, is refused', () => {
  const gh = new GitHub(T0);
  intakeBoard(gh);
  const ids = {
    other: gh.say(1, 1, 'mallory-example', '/decline private'),
    proposer: gh.say(1, 2, 'ana-example', '/decline duplicate'),
    unknown: gh.say(1, 3, STEWARD, '/decline boring'),
    none: gh.say(1, 4, STEWARD, '/decline'),
    two: gh.say(1, 5, STEWARD, '/decline private harm'),
  };
  gh.say(2, 6, STEWARD, P.admitBody(card()));
  ids.carded = gh.say(2, 7, STEWARD, '/decline duplicate');
  const out = gh.run(R, 10, [], config());
  const why = (k) => out.ledger.find((x) => x.cid === ids[k]);
  for (const k of Object.keys(ids)) assert.equal(why(k).op, 'refused', k);
  for (const k of ['other', 'proposer']) assert.match(why(k).detail.reason, /Only a steward can decline/);
  assert.match(why('unknown').detail.reason, /private, access, advice, no-witness, no-consent, private-gain, harm, not-a-card or duplicate/);
  for (const k of ['none', 'two']) assert.match(why(k).detail.reason, /\/decline <reason>/);
  assert.match(why('carded').detail.reason, /only a proposal without a card/i);
  assert(!out.ledger.some((x) => x.op === 'decline'));
  assert.deepEqual(out.board.problems.map((x) => x.stage), ['proposed', 'carded']);
  replays(out);
});

test('2.2 a declined proposal that is edited returns to proposed when a steward sends /reopen, and the ledger records it', () => {
  const gh = new GitHub(T0);
  intakeBoard(gh);
  gh.say(1, 1, STEWARD, '/decline not-a-card');
  let out = gh.run(R, 2, [], config());
  assert.equal(out.board.problems[0].stage, 'declined');
  gh.editIssue(1, 3, P.proposalBody({ ...NEED, worked: 'The tenant gets an answer from the council within a week.' }));
  const early = gh.say(1, 4, 'ana-example', '/reopen');
  const again = gh.say(2, 4.5, STEWARD, '/reopen');
  const reopen = gh.say(1, 5, STEWARD, '/reopen\nThe proposal now says what "it worked" looks like.');
  const admit = gh.say(1, 6, STEWARD, P.admitBody(card()));
  out = gh.run(R, 10, out.ledger, config());
  assert.match(out.ledger.find((x) => x.cid === early).detail.reason, /Only a steward can reopen/);
  assert.match(out.ledger.find((x) => x.cid === again).detail.reason, /Only a proposal declined at intake can be reopened/);
  const e = out.ledger.find((x) => x.cid === reopen);
  assert.deepEqual([e.op, e.actor, e.issue, e.detail], ['reopen', STEWARD, 1, {}]);
  assert(out.replies.some((r) => r.event === e.n && /reopened/i.test(r.body)));
  assert.equal(out.ledger.find((x) => x.cid === admit).op, 'admit', 'a reopened proposal can get a card');
  const p = out.board.problems[0];
  assert.deepEqual([p.stage, p.outcome], ['carded', null]);
  replays(out);
  // Between the reopen and the card: proposed again, and the label declined comes off.
  gh.at(2.5, (w) => (w.issues.get(1).labels = [{ name: 'proposal' }, { name: 'declined' }]));
  const mid = gh.run(R, 5.5, [], config());
  assert.deepEqual([mid.board.problems[0].stage, mid.board.problems[0].outcome], ['proposed', null]);
  assert.deepEqual(mid.labels.find((l) => l.issue === 1), { issue: 1, add: [], remove: ['declined'] });
  replays(mid);
});

// ---------------------------------------------------------------------------
// 2.4 Round zero, prepared and not run
// ---------------------------------------------------------------------------
test('2.4 the first card of round zero in docs/ROUND-ZERO.md is admitted as written', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'ROUND-ZERO.md'), 'utf8');
  const block = /^````\n(\/admit\n[\s\S]*?)\n````$/m.exec(doc);
  assert(block, 'the /admit comment is in the document');
  const gh = new GitHub(T0);
  gh.open(1, 0, { by: STEWARD, title: 'The Join page commands', body: P.proposalBody(NEED), labels: ['proposal'] });
  const id = gh.say(1, 1, STEWARD, block[1]);
  const out = gh.run(R, 5, [], rehearsal());
  const e = out.ledger.find((x) => x.cid === id);
  assert.equal(e.op, 'admit', e.detail.reason);
  assert.deepEqual(out.board.problems[0].card.scenarios.map((s) => s.given), ['the Codex CLI tab on the Join page', 'the Gemini CLI tab on the Join page', 'the VS Code tab on the Join page']);
  assert.equal(out.board.problems[0].card.consent, null, 'a card about this repository needs no consent');
});

// ---------------------------------------------------------------------------
// Phase 3, in its own file
// ---------------------------------------------------------------------------
require('./test_wake.cjs')({ test, testAsync, T0, MIN, STEWARD, A1, card, config, rehearsal, NEED, proposal, say, run, ops, E, R, P, C, GitHub, replay, replays, writeJsonl, git, sh, ROOT, WORKFLOW });

// ---------------------------------------------------------------------------
// Phase 4, in its own file
// ---------------------------------------------------------------------------
require('./test_council.cjs')({ test, testAsync, T0, MIN, STEWARD, A1, card, config, rehearsal, NEED, proposal, say, run, ops, E, R, P, C, GitHub, replay, replays, writeJsonl, git, sh, ROOT, WORKFLOW });

(async () => {
await Promise.all(pending);
const failed = results.filter((r) => !r.ok);
for (const r of results) {
  console.log((r.ok ? 'ok     ' : 'FAILED ') + r.name);
  if (!r.ok) console.log('       ' + String(r.err && r.err.stack).split('\n').slice(0, 24).join('\n       '));
}
if (failed.length) {
  console.log('FAIL: ' + failed.length + ' of ' + results.length + ' public board tests failed.');
  process.exitCode = 1;
} else {
  console.log('PASS: ' + results.length + ' public board tests.');
}
})();
