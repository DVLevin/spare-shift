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
