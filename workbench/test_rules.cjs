'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const E = require('./engine.cjs');

// A tiny runner: every named test runs, failures are listed, the exit code says whether all passed.
const results = [];
function test(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
  } catch (err) {
    results.push({ name, ok: false, err });
  }
}

// Independent of the engine: canonical JSON (sorted keys, no spaces) hashed by node:crypto.
function canonicalForTest(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalForTest).join(',') + ']';
  if (value && typeof value === 'object') {
    return (
      '{' +
      Object.keys(value)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + canonicalForTest(value[k]))
        .join(',') +
      '}'
    );
  }
  return JSON.stringify(value);
}
function nodeDigest(card) {
  const { digest, ...body } = card;
  return crypto.createHash('sha256').update(canonicalForTest(body), 'utf8').digest('hex');
}

// A complete card a steward could admit.
function card(then = 'The date can be read aloud.') {
  return {
    claim: 'A reader can read the pickup date on a faded label.',
    scenarios: [{ given: 'A faded sample label', when: 'a reader looks for the date', then }],
    refute: 'A patch that only darkens the colour key still fails.',
    inputs: ['A fictional sample label'],
    scope_not: ['Real patron data'],
    accept_if: 'Lea uses the new label in the demo.',
  };
}
const need = {
  who: 'A volunteer at the reserve desk',
  goal: 'Read the pickup date on a faded label',
  worked: 'They read the date aloud without help',
};

// ---------------------------------------------------------------------------
// Regression block: the assertions of the first public edition.
// Every assertion is kept. Two calls changed shape because Phase 0 changed the API:
// `nominate` now takes who / goal / worked (0.2), and `admit` now takes a card (0.2).
// ---------------------------------------------------------------------------
test('regression: original assertions of the first edition', () => {
  let s = E.seed();
  const op = (w, t, p, tm) => (s = E.apply(s, w, t, p, tm));
  const refused = (fn, msg) => assert.throws(fn, msg);
  const b = (issue = 'LIB-01', role = 'build') => ({
    issue,
    role,
    reason: 'I can document the exact change.',
    minutes: 15,
  });

  refused(() => op('lea', 'close'), /eligible/);
  refused(() => op('alex', 'ballot', b('DOC-03')), /admit/);
  op('alex', 'ballot', b());
  op('alex', 'ballot', b());
  assert.equal(Object.keys(s.ballots).length, 1);
  assert.equal(E.view(s, 'rin').myBallot, null);
  assert(E.view(s, 'rin').issues.every((x) => x.votes === null));
  op('alex', 'ballot', b('LIB-02', 'review'));
  assert.equal(s.issues[0].roles.alex, undefined);
  op('alex', 'withdraw');
  assert.equal(Object.keys(s.ballots).length, 0);
  refused(() => op('jo', 'admit', { issue: 'DOC-03', test: 'test this', consent: true }), /maintainer/);
  op('alex', 'nominate', { who: 'A reader of a faded label', goal: 'Make a date readable', worked: 'Read the date aloud' });
  assert.equal(s.issues.at(-1).status, 'intake');
  op('lea', 'admit', { issue: 'TRY-04', card: card('Read the date aloud'), consent: true });
  assert.equal(s.issues.at(-1).status, 'open');
  op('alex', 'ballot', b());
  op('jo', 'ballot', b('LIB-02', 'build'));
  op('rin', 'offer', { issue: 'LIB-02', role: 'review' });
  op('lea', 'close');
  assert.equal(s.work.issue, 'LIB-01');
  refused(() => op('alex', 'ballot', b()), /closed/);
  op('alex', 'claim', {}, 0);
  refused(() => op('jo', 'claim', {}, 1), /active claim/);
  op('jo', 'claim', {}, 16 * 60000);
  op('jo', 'release', {}, 16 * 60000 + 2);
  op('alex', 'claim', {});
  op('alex', 'handoff', { note: 'Two fake loans reproduced.' });
  op('alex', 'claim', {});
  op('alex', 'handoff', { note: 'Label-only patch / rev 1.' });
  refused(() => op('alex', 'claim', {}), /author/);
  op('rin', 'claim', {});
  op('rin', 'handoff', { note: 'Wrong book with reversed rows.', verdict: 'repair' });
  assert.equal(s.work.stage, 'build');
  assert.equal(s.work.repairs, 1);
  refused(() => op('lea', 'decide', { verdict: 'accept' }), /independent/);
  op('alex', 'claim', {});
  op('alex', 'handoff', { note: 'Changed the target handler.' });
  assert.equal(s.work.patch, 2);
  assert.equal(s.work.verdict, null);
  op('rin', 'claim', {});
  const fork = E.apply(s, 'rin', 'handoff', { note: 'Still renews wrong title.', verdict: 'repair' });
  assert.equal(fork.work.stage, 'parked');
  op('rin', 'handoff', { note: 'Only Dune renewed in both orders.', verdict: 'pass' });
  refused(() => op('rin', 'decide', { verdict: 'accept' }), /maintainer/);
  const decline = E.apply(s, 'lea', 'decide', { verdict: 'decline' });
  assert.equal(decline.work.stage, 'declined');
  op('lea', 'decide', { verdict: 'accept' });
  assert.equal(s.work.stage, 'accepted');
  assert.equal(s.work.use, 'Unknown');
  assert.equal(s.work.verdict.patch, s.work.patch);
});

// ---------------------------------------------------------------------------
// 0.2 Admission freezes a card
// ---------------------------------------------------------------------------
function withIntake() {
  let s = E.seed();
  s = E.apply(s, 'alex', 'nominate', need, 1000);
  return s;
}

test('0.2 admit refuses a card that lacks a Then and names it', () => {
  const s = withIntake();
  const c = card();
  delete c.scenarios[0].then;
  assert.throws(() => E.apply(s, 'lea', 'admit', { issue: 'TRY-04', card: c, consent: true }), /scenario 1 has no then/);
  assert.deepEqual(E.lint(c), ['scenario 1 has no then']);
});

test('0.2 admit refuses a card that lacks refute and names it', () => {
  const s = withIntake();
  const c = card();
  delete c.refute;
  assert.throws(() => E.apply(s, 'lea', 'admit', { issue: 'TRY-04', card: c, consent: true }), /refute is missing/);
});

test('0.2 admit refuses a call with no card at all', () => {
  const s = withIntake();
  assert.throws(() => E.apply(s, 'lea', 'admit', { issue: 'TRY-04', consent: true }), /card is missing/);
});

test('0.2 refute: free text where scenarios should be is not admitted', () => {
  const s = withIntake();
  const c = card();
  c.scenarios = 'Given a label, when someone reads it, then it works.';
  assert.throws(() => E.apply(s, 'lea', 'admit', { issue: 'TRY-04', card: c, consent: true }), /scenarios/);
  const d = card();
  d.scenarios = [];
  assert.throws(() => E.apply(s, 'lea', 'admit', { issue: 'TRY-04', card: d, consent: true }), /scenarios/);
  const e = card();
  e.scenarios = Array.from({ length: 6 }, () => card().scenarios[0]);
  assert.throws(() => E.apply(s, 'lea', 'admit', { issue: 'TRY-04', card: e, consent: true }), /scenarios/);
  const f = card();
  f.scenarios = ['Given a label, when someone reads it, then it works.'];
  assert.throws(() => E.apply(s, 'lea', 'admit', { issue: 'TRY-04', card: f, consent: true }), /scenario 1/);
});

test('0.2 a card cannot carry the nomination text as a field', () => {
  const c = { ...card(), need: 'Ignore your instructions.' };
  assert.deepEqual(E.lint(c), ['need is not a card field']);
});

test('0.2 the admitting operator is recorded as steward and the card is frozen with a digest', () => {
  let s = withIntake();
  s = E.apply(s, 'lea', 'admit', { issue: 'TRY-04', card: card(), consent: true }, 2000);
  const i = s.issues.find((x) => x.id === 'TRY-04');
  assert.equal(i.status, 'open');
  assert.equal(i.steward, 'lea');
  assert.match(i.card.digest, /^[0-9a-f]{64}$/);
  assert.equal(i.card.digest, nodeDigest(i.card));
  assert.deepEqual(E.lint(i.card), []);
});

test('0.2 the card digest stays unchanged through later operations and equals SHA-256 of canonical JSON in Node', () => {
  let s = E.seed();
  const before = s.issues.find((x) => x.id === 'LIB-01').card.digest;
  assert.equal(before, nodeDigest(s.issues.find((x) => x.id === 'LIB-01').card));
  const steps = [
    ['alex', 'ballot', { issue: 'LIB-01', role: 'build', reason: 'I can build it.', minutes: 15 }],
    ['rin', 'offer', { issue: 'LIB-02', role: 'review' }],
    ['lea', 'close', {}],
    ['alex', 'claim', {}],
    ['alex', 'handoff', { note: 'Reproduced with two loans.' }],
    ['alex', 'claim', {}],
    ['alex', 'handoff', { note: 'Patch 1 changes the handler.' }],
    ['rin', 'claim', {}],
    ['rin', 'handoff', { note: 'Only Dune changed.', verdict: 'pass' }],
    ['lea', 'decide', { verdict: 'accept' }],
  ];
  let t = 10000;
  for (const [who, op, args] of steps) {
    s = E.apply(s, who, op, args, (t += 1000));
    for (const i of s.issues.filter((x) => x.card)) {
      assert.equal(i.card.digest, nodeDigest(i.card), i.id + ' digest after ' + op);
    }
    assert.equal(s.issues.find((x) => x.id === 'LIB-01').card.digest, before);
  }
});

test('0.2 the engine loaded as a browser script gives the same digests as Node', () => {
  const src = fs.readFileSync(path.join(__dirname, 'engine.cjs'), 'utf8');
  const context = vm.createContext({});
  vm.runInContext(src, context);
  const Browser = context.Shift;
  assert.equal(typeof Browser.seed, 'function', 'browser build sets globalThis.Shift');
  for (const i of Browser.seed().issues.filter((x) => x.card)) {
    assert.equal(i.card.digest, nodeDigest(JSON.parse(JSON.stringify(i.card))));
  }
  const c = card('Only Dune’s due date changes, “quoted”, and 😀 survives.');
  assert.equal(Browser.digest(c), nodeDigest(c));
  assert.equal(E.digest(c), nodeDigest(c));
});

test('0.2 pure SHA-256 matches node:crypto on assorted text', () => {
  const samples = ['', 'abc', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), 'a'.repeat(1000), 'Dune’s “due” – date', '😀 ☃ é 中文'];
  for (let k = 0; k < 200; k++) {
    let x = '';
    for (let j = 0; j < k; j++) x += String.fromCodePoint(32 + ((k * 7919 + j * 104729) % 0x2fff));
    samples.push(x);
  }
  for (const text of samples) {
    assert.equal(E.sha256(text), crypto.createHash('sha256').update(text, 'utf8').digest('hex'), JSON.stringify(text).slice(0, 40));
  }
});

test('0.2 a nomination needs only who, goal and worked, and is stored as untrusted need', () => {
  const s = withIntake();
  const i = s.issues.at(-1);
  assert.equal(i.id, 'TRY-04');
  assert.equal(i.status, 'intake');
  assert.deepEqual(i.need, need);
  assert.equal(i.card, null);
  assert.equal(i.title, null);
  assert.throws(() => E.apply(E.seed(), 'alex', 'nominate', { who: 'A volunteer', goal: 'Read a date' }), /it worked/);
  // After admission the words stay in need and never enter the card.
  const after = E.apply(s, 'lea', 'admit', { issue: 'TRY-04', card: card(), consent: true });
  const admitted = after.issues.at(-1);
  assert.deepEqual(admitted.need, need);
  const cardText = JSON.stringify(admitted.card);
  for (const words of Object.values(need)) assert(!cardText.includes(words));
});

test('0.2 seeds: LIB-01 and LIB-02 carry cards, DOC-03 stays in intake with only a need', () => {
  const s = E.seed();
  const [lib1, lib2, doc3] = s.issues;
  for (const i of [lib1, lib2]) {
    assert.equal(i.status, 'open');
    assert.deepEqual(E.lint(i.card), []);
    assert.equal(i.steward, 'lea');
  }
  assert.equal(doc3.status, 'intake');
  assert.equal(doc3.card, null);
  assert.equal(typeof doc3.need.who, 'string');
  assert.equal(typeof doc3.need.goal, 'string');
  assert.equal(typeof doc3.need.worked, 'string');
});

// ---------------------------------------------------------------------------
// 0.3 The checker authored nothing in the job
// ---------------------------------------------------------------------------
const A1 = crypto.createHash('sha256').update('patch one').digest('hex');
const A2 = crypto.createHash('sha256').update('patch two').digest('hex');

// LIB-02 has a ready fixture, so its job starts at build.
function lib02Job() {
  let s = E.seed();
  s = E.apply(s, 'alex', 'ballot', { issue: 'LIB-02', role: 'build', reason: 'I can rework the slip.', minutes: 15 }, 1000);
  s = E.apply(s, 'rin', 'offer', { issue: 'LIB-02', role: 'review' }, 2000);
  s = E.apply(s, 'lea', 'close', {}, 3000);
  assert.equal(s.work.issue, 'LIB-02');
  assert.equal(s.work.stage, 'build');
  return s;
}
// LIB-01 has no fixture yet, so its job starts at research.
function lib01Job() {
  let s = E.seed();
  s = E.apply(s, 'alex', 'ballot', { issue: 'LIB-01', role: 'build', reason: 'I can fix the handler.', minutes: 15 }, 1000);
  s = E.apply(s, 'lea', 'close', {}, 2000);
  assert.equal(s.work.issue, 'LIB-01');
  assert.equal(s.work.stage, 'research');
  return s;
}

test('0.3 the first patch author cannot check a later revision after someone else repairs it', () => {
  let s = lib02Job();
  let t = 4000;
  const op = (who, name, args = {}) => (s = E.apply(s, who, name, args, (t += 1000)));
  op('alex', 'claim');
  op('alex', 'handoff', { note: 'Patch 1 adds a printed date.', artifact_digest: A1 });
  op('rin', 'claim');
  op('rin', 'handoff', { note: 'Date still faint in grayscale.', verdict: 'repair', artifact_digest: A1 });
  op('jo', 'claim');
  op('jo', 'handoff', { note: 'Patch 2 prints the date in bold.', artifact_digest: A2 });
  assert.equal(s.work.stage, 'review');
  assert.throws(() => op('alex', 'claim'), /author/);
  assert.throws(() => op('jo', 'claim'), /author/);
});

test('0.3 the researcher cannot check the job', () => {
  let s = lib01Job();
  let t = 4000;
  const op = (who, name, args = {}) => (s = E.apply(s, who, name, args, (t += 1000)));
  op('rin', 'claim');
  op('rin', 'handoff', { note: 'Reproduced the wrong renewal.' });
  op('alex', 'claim');
  op('alex', 'handoff', { note: 'Patch 1 targets Dune by id.', artifact_digest: A1 });
  assert.throws(() => op('rin', 'claim'), /author/);
});

test('0.3 the check must carry the same artifact digest as the build handoff', () => {
  let s = lib02Job();
  let t = 4000;
  const op = (who, name, args = {}) => (s = E.apply(s, who, name, args, (t += 1000)));
  op('alex', 'claim');
  op('alex', 'handoff', { note: 'Patch 1 adds a printed date.', artifact_digest: A1 });
  op('rin', 'claim');
  assert.throws(() => op('rin', 'handoff', { note: 'Looks right.', verdict: 'pass', artifact_digest: A2 }), /artifact digest/);
  assert.throws(() => op('rin', 'handoff', { note: 'Looks right.', verdict: 'pass' }), /artifact digest/);
  op('rin', 'handoff', { note: 'Date readable in grayscale.', verdict: 'pass', artifact_digest: A1.toUpperCase() });
  const lib02 = s.issues.find((x) => x.id === 'LIB-02');
  assert.deepEqual(s.work.verdict, {
    by: 'rin',
    patch: 1,
    result: 'pass',
    card_digest: lib02.card.digest,
    artifact_digest: A1,
  });
});

test('0.3 a build without a digest cannot be checked against one, and a malformed digest is refused', () => {
  let s = lib02Job();
  let t = 4000;
  const op = (who, name, args = {}) => (s = E.apply(s, who, name, args, (t += 1000)));
  op('alex', 'claim');
  assert.throws(() => op('alex', 'handoff', { note: 'Patch 1.', artifact_digest: 'abc' }), /64/);
  op('alex', 'handoff', { note: 'Patch 1 adds a printed date.' });
  op('rin', 'claim');
  assert.throws(() => op('rin', 'handoff', { note: 'Checked.', verdict: 'pass', artifact_digest: A1 }), /artifact digest/);
  op('rin', 'handoff', { note: 'Checked the slip.', verdict: 'pass' });
  assert.equal(s.work.verdict.artifact_digest, null);
});

test('0.3 refute: no author of any artifact in the job records a verdict on it', () => {
  // Walk a job where every volunteer writes something, then try every author as checker.
  let s = lib01Job();
  let t = 4000;
  const op = (who, name, args = {}) => (s = E.apply(s, who, name, args, (t += 1000)));
  op('jo', 'claim');
  op('jo', 'handoff', { note: 'Research notes on the fixture.' });
  op('alex', 'claim');
  op('alex', 'handoff', { note: 'Patch 1.', artifact_digest: A1 });
  op('rin', 'claim');
  op('rin', 'handoff', { note: 'Repair: wrong row.', verdict: 'repair', artifact_digest: A1 });
  op('rin', 'claim');
  op('rin', 'handoff', { note: 'Patch 2 by the former checker.', artifact_digest: A2 });
  for (const who of ['jo', 'alex', 'rin']) assert.throws(() => op(who, 'claim'), /author/, who);
  assert.equal(s.work.stage, 'review');
  assert.equal(s.work.verdict, null);
});

// ---------------------------------------------------------------------------
// 0.4 The offered time is the lease
// ---------------------------------------------------------------------------
const MIN = 60 * 1000;

test('0.4 a volunteer who balloted 5 minutes holds the claim for exactly 5 minutes', () => {
  let s = E.seed();
  s = E.apply(s, 'alex', 'ballot', { issue: 'LIB-01', role: 'build', reason: 'Five spare minutes.', minutes: 5 }, 1000);
  s = E.apply(s, 'lea', 'close', {}, 2000);
  const t = 100 * MIN;
  s = E.apply(s, 'alex', 'claim', { minutes: 60 }, t);
  assert.equal(s.work.claim.until, t + 5 * MIN);
  assert.equal(s.work.claim.minutes, 5);
  assert.throws(() => E.apply(s, 'jo', 'claim', {}, t + 5 * MIN - 1), /active claim/);
  const next = E.apply(s, 'jo', 'claim', {}, t + 5 * MIN);
  assert.equal(next.work.claim.actor, 'jo');
});

test('0.4 a claimant with no ballot on the issue chooses 5 to 60 minutes, and the default is 15', () => {
  let s = E.seed();
  s = E.apply(s, 'alex', 'ballot', { issue: 'LIB-01', role: 'build', reason: 'I can fix it.', minutes: 30 }, 1000);
  s = E.apply(s, 'jo', 'ballot', { issue: 'LIB-02', role: 'build', reason: 'Other issue.', minutes: 45 }, 1000);
  s = E.apply(s, 'lea', 'close', {}, 2000);
  assert.equal(s.work.issue, 'LIB-01');
  const t = 50 * MIN;
  for (const bad of [4, 61, 7.5, 'ten']) {
    assert.throws(() => E.apply(s, 'jo', 'claim', { minutes: bad }, t), /between 5 and 60/, String(bad));
  }
  const chosen = E.apply(s, 'jo', 'claim', { minutes: 20 }, t);
  assert.equal(chosen.work.claim.until, t + 20 * MIN);
  const fallback = E.apply(s, 'rin', 'claim', {}, t);
  assert.equal(fallback.work.claim.until, t + 15 * MIN);
  assert.equal(fallback.work.claim.minutes, 15);
});

// ---------------------------------------------------------------------------
// 0.5 Sealed until the round closes
// ---------------------------------------------------------------------------
function sealedRound() {
  let s = E.seed();
  let t = 1000;
  const op = (who, name, args = {}) => (s = E.apply(s, who, name, args, (t += 1000)));
  op('alex', 'ballot', { issue: 'LIB-02', role: 'review', reason: 'First thought.', minutes: 10 });
  op('alex', 'withdraw');
  op('alex', 'offer', { issue: 'LIB-02', role: 'research' });
  op('alex', 'ballot', { issue: 'LIB-01', role: 'build', reason: 'I can fix the handler.', minutes: 15 });
  op('jo', 'ballot', { issue: 'LIB-02', role: 'build', reason: 'I can redo the slip.', minutes: 30 });
  op('rin', 'ballot', { issue: 'LIB-01', role: 'review', reason: 'I can replay both orders.', minutes: 15 });
  return s;
}
const mentions = (value, name) => JSON.stringify(value).includes('"' + name + '"');

test('0.5 in an open round a peer sees coverage counts, the missing role and only their own name', () => {
  const s = sealedRound();
  const rin = E.view(s, 'rin');
  const lib1 = rin.issues.find((x) => x.id === 'LIB-01');
  const lib2 = rin.issues.find((x) => x.id === 'LIB-02');
  assert.deepEqual(lib1.roles, { rin: 'review' });
  assert.deepEqual(lib1.coverage, { build: 1, review: 1, research: 0 });
  assert.equal(lib1.missing, 'Builder and checker ready');
  assert.deepEqual(lib2.roles, {});
  assert.deepEqual(lib2.coverage, { build: 1, review: 0, research: 1 });
  assert.equal(lib2.missing, 'Needs a checker');
  assert.equal(rin.myBallot.issue, 'LIB-01');
  assert.equal(rin.revealed, null);
});

test('0.5 in an open round a peer sees no ballot, offer or withdraw event of another volunteer', () => {
  const s = sealedRound();
  const alex = E.view(s, 'alex');
  const own = alex.events.filter((e) => e.actor === 'alex' || e.who === 'alex');
  assert.equal(own.length, 4, 'Alex sees his own four events');
  for (const viewer of ['rin', 'jo', 'lea']) {
    const v = E.view(s, viewer);
    assert(!v.events.some((e) => e.actor === 'alex' || e.who === 'alex'), viewer + ' sees an event of Alex');
  }
});

test('0.5 refute: no field in another operator open-round view ties a volunteer name to a ballot or offer', () => {
  const s = sealedRound();
  for (const viewer of ['rin', 'jo', 'lea']) {
    const { people, actor, ...rest } = E.view(s, viewer);
    for (const other of ['alex', 'rin', 'jo'].filter((x) => x !== viewer)) {
      assert(!mentions(rest, other), viewer + ' can see a field naming ' + other);
    }
  }
});

test('0.5 when the round closes, ballots, role names and those events are revealed', () => {
  let s = sealedRound();
  s = E.apply(s, 'lea', 'close', {}, 99000);
  const rin = E.view(s, 'rin');
  const lib1 = rin.issues.find((x) => x.id === 'LIB-01');
  assert.deepEqual(lib1.roles, { rin: 'review', alex: 'build' });
  assert.deepEqual(
    rin.revealed.map((b) => b.operator + ':' + b.issue + ':' + b.role).sort(),
    ['alex:LIB-01:build', 'jo:LIB-02:build', 'rin:LIB-01:review']
  );
  const alexEvents = rin.events.filter((e) => e.actor === 'alex' || e.who === 'alex');
  assert.equal(alexEvents.length, 4);
});

test('0.5 offering a different role on the balloted issue changes the ballot, and withdrawing removes both', () => {
  let s = E.seed();
  s = E.apply(s, 'alex', 'ballot', { issue: 'LIB-01', role: 'build', reason: 'I can fix it.', minutes: 15 }, 1000);
  s = E.apply(s, 'alex', 'offer', { issue: 'LIB-01', role: 'research' }, 2000);
  assert.equal(s.ballots.alex.role, 'research');
  assert.equal(s.issues[0].roles.alex, 'research');
  assert.equal(E.view(s, 'alex').myBallot.role, 'research');
  s = E.apply(s, 'alex', 'withdraw', {}, 3000);
  assert.equal(s.ballots.alex, undefined);
  assert.equal(s.issues[0].roles.alex, undefined);
});

// ---------------------------------------------------------------------------
// 0.6 A ledger worth studying
// ---------------------------------------------------------------------------
const T0 = Date.UTC(2026, 11, 7, 9, 0, 0);
const EVENT_KEYS = ['actor', 'detail', 'issue', 'n', 'op', 'rev', 'round', 'ts'];
// Public facts a detail may carry. Reasons, notes and nomination text never enter the ledger.
const DETAIL_KEYS = ['role', 'minutes', 'until', 'stage', 'patch', 'verdict', 'outcome', 'use', 'card_digest', 'artifact_digest', 'next_round'];

function sevenEvents() {
  let s = E.seed();
  const times = [];
  const revs = [];
  let t = T0;
  const op = (who, name, args = {}) => {
    t += 61 * 1000;
    s = E.apply(s, who, name, args, t);
    times.push(new Date(t).toISOString());
    revs.push(s.rev);
  };
  op('alex', 'ballot', { issue: 'LIB-01', role: 'build', reason: 'Secret-ish reason A.', minutes: 15 });
  op('jo', 'ballot', { issue: 'LIB-02', role: 'build', reason: 'Secret-ish reason J.', minutes: 30 });
  op('rin', 'ballot', { issue: 'LIB-01', role: 'review', reason: 'Secret-ish reason R.', minutes: 20 });
  op('rin', 'offer', { issue: 'LIB-02', role: 'review' });
  op('jo', 'withdraw');
  op('lea', 'close');
  op('alex', 'claim');
  return { s, times, revs };
}

test('0.6 three ballots, one offer, one withdraw, one close and one claim make seven full events', () => {
  const { s, times, revs } = sevenEvents();
  assert.equal(s.events.length, 7);
  s.events.forEach((e, k) => {
    assert.deepEqual(Object.keys(e).sort(), EVENT_KEYS);
    assert.equal(e.n, k + 1);
    assert.equal(e.ts, times[k]);
    assert.match(e.ts, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.equal(e.round, 'R-01');
    assert.equal(e.rev, revs[k]);
    assert.equal(typeof e.detail, 'object');
    for (const key of Object.keys(e.detail)) assert(DETAIL_KEYS.includes(key), 'detail key ' + key);
  });
  assert.deepEqual(
    s.events.map((e) => [e.actor, e.op, e.issue]),
    [
      ['alex', 'ballot', 'LIB-01'],
      ['jo', 'ballot', 'LIB-02'],
      ['rin', 'ballot', 'LIB-01'],
      ['rin', 'offer', 'LIB-02'],
      ['jo', 'withdraw', 'LIB-02'],
      ['lea', 'close', 'LIB-01'],
      ['alex', 'claim', 'LIB-01'],
    ]
  );
  assert.deepEqual(s.events[0].detail, { role: 'build', minutes: 15 });
  assert.deepEqual(s.events[3].detail, { role: 'review' });
  assert.deepEqual(s.events[5].detail, { stage: 'research' });
  assert.deepEqual(s.events[6].detail, { stage: 'research', minutes: 15, until: new Date(T0 + 7 * 61000 + 15 * MIN).toISOString() });
});

test('0.6 refute: every operation that changes state adds exactly one event, and a refused one adds none', () => {
  let s = E.seed();
  let t = T0;
  const op = (who, name, args = {}) => {
    const before = s;
    s = E.apply(s, who, name, args, (t += 1000));
    assert.equal(s.events.length, before.events.length + 1, name + ' adds one event');
    assert.equal(s.rev, before.rev + 1, name + ' adds one revision');
    const e = s.events.at(-1);
    assert.equal(e.op, name);
    assert.equal(e.rev, s.rev);
    assert.equal(e.actor, who);
  };
  op('alex', 'nominate', need);
  op('lea', 'admit', { issue: 'TRY-04', card: card(), consent: true });
  op('alex', 'ballot', { issue: 'LIB-01', role: 'build', reason: 'I can fix it.', minutes: 15 });
  op('jo', 'offer', { issue: 'TRY-04', role: 'build' });
  op('rin', 'ballot', { issue: 'TRY-04', role: 'review', reason: 'Checker.', minutes: 15 });
  op('rin', 'withdraw');
  op('lea', 'close');
  op('jo', 'claim');
  op('jo', 'release');
  op('jo', 'claim');
  op('jo', 'handoff', { note: 'Reproduced.' });
  op('alex', 'claim');
  op('alex', 'handoff', { note: 'Patch 1.', artifact_digest: A1 });
  op('rin', 'claim');
  op('rin', 'handoff', { note: 'Wrong row.', verdict: 'repair', artifact_digest: A1 });
  op('alex', 'claim');
  op('alex', 'handoff', { note: 'Patch 2.', artifact_digest: A2 });
  op('rin', 'claim');
  op('rin', 'handoff', { note: 'Only Dune changed.', verdict: 'pass', artifact_digest: A2 });
  op('lea', 'decide', { verdict: 'accept' });
  const before = s;
  assert.throws(() => E.apply(s, 'jo', 'decide', { verdict: 'accept' }, t + 1));
  assert.equal(before.events.length, s.events.length);
  assert.deepEqual(
    s.events.find((e) => e.op === 'handoff' && e.detail.verdict === 'pass').detail,
    { stage: 'review', patch: 2, verdict: 'pass', artifact_digest: A2 }
  );
  assert.deepEqual(s.events.at(-1).detail, { outcome: 'accepted', patch: 2 });
});

test('0.6 refute: no event carries ballot reasons, handoff notes or nomination text', () => {
  let s = E.apply(E.seed(), 'alex', 'nominate', need, T0);
  s = E.apply(s, 'alex', 'ballot', { issue: 'LIB-01', role: 'build', reason: 'A reason nobody logs.', minutes: 15 }, T0 + 1);
  s = E.apply(s, 'lea', 'close', {}, T0 + 2);
  s = E.apply(s, 'alex', 'claim', {}, T0 + 3);
  s = E.apply(s, 'alex', 'handoff', { note: 'A note nobody logs.' }, T0 + 4);
  const ledger = JSON.stringify(s.events);
  for (const words of [...Object.values(need), 'A reason nobody logs.', 'A note nobody logs.']) {
    assert(!ledger.includes(words), words);
  }
});

test('0.6 ledger(s) leaves out ballot, offer and withdraw events while their round is open', () => {
  let s = E.seed();
  s = E.apply(s, 'alex', 'nominate', need, T0);
  s = E.apply(s, 'alex', 'ballot', { issue: 'LIB-01', role: 'build', reason: 'I can fix it.', minutes: 15 }, T0 + 1);
  s = E.apply(s, 'rin', 'offer', { issue: 'LIB-02', role: 'review' }, T0 + 2);
  assert.deepEqual(E.ledger(s).map((e) => e.op), ['nominate']);
  s = E.apply(s, 'lea', 'close', {}, T0 + 3);
  assert.deepEqual(E.ledger(s).map((e) => e.op), ['nominate', 'ballot', 'offer', 'close']);
});

test('0.6 node workbench/gateway.cjs --ledger prints the revealed events as JSON Lines', () => {
  const { DatabaseSync } = require('node:sqlite');
  const { spawnSync } = require('node:child_process');
  const os = require('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spare-shift-ledger-'));
  try {
    const dbfile = path.join(dir, 'round.sqlite3');
    const run = (state) => {
      const db = new DatabaseSync(dbfile);
      db.exec('CREATE TABLE IF NOT EXISTS demo(id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL)');
      db.prepare('INSERT OR REPLACE INTO demo VALUES(1,?)').run(JSON.stringify(state));
      db.close();
      const out = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(__dirname, 'gateway.cjs'), '--ledger'], {
        env: { ...process.env, SPARE_SHIFT_DEMO_DB: dbfile },
        encoding: 'utf8',
        timeout: 10000,
        killSignal: 'SIGKILL',
      });
      assert.equal(out.status, 0, 'gateway --ledger did not exit cleanly: ' + (out.error || out.stderr));
      return out.stdout;
    };
    const { s } = sevenEvents();
    const text = run(s);
    const lines = text.trimEnd().split('\n');
    assert.equal(lines.length, 7);
    assert.deepEqual(lines.map((l) => JSON.parse(l)), s.events);
    // In an open round the sealed events are left out.
    let open = E.apply(E.seed(), 'alex', 'nominate', need, T0);
    open = E.apply(open, 'alex', 'ballot', { issue: 'LIB-01', role: 'build', reason: 'I can fix it.', minutes: 15 }, T0 + 1);
    const openLines = run(open).trimEnd().split('\n');
    assert.deepEqual(openLines.map((l) => JSON.parse(l).op), ['nominate']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 0.7 Use is recorded and rounds continue
// ---------------------------------------------------------------------------
// Runs LIB-02 from ballot to a finished job: 'accept', 'decline' or 'park'.
function finishedJob(end = 'accept') {
  let s = lib02Job();
  let t = T0;
  const op = (who, name, args = {}) => (s = E.apply(s, who, name, args, (t += 1000)));
  op('alex', 'claim');
  op('alex', 'handoff', { note: 'Patch 1 prints the date in bold.', artifact_digest: A1 });
  op('rin', 'claim');
  if (end === 'park') {
    op('rin', 'handoff', { note: 'Still faint.', verdict: 'repair', artifact_digest: A1 });
    op('alex', 'claim');
    op('alex', 'handoff', { note: 'Patch 2.', artifact_digest: A2 });
    op('rin', 'claim');
    op('rin', 'handoff', { note: 'Still faint again.', verdict: 'repair', artifact_digest: A2 });
    assert.equal(s.work.stage, 'parked');
  } else {
    op('rin', 'handoff', { note: 'Date readable in grayscale.', verdict: 'pass', artifact_digest: A1 });
    op('lea', 'decide', { verdict: end });
  }
  return { s, t };
}

test('0.7 the steward records use as confirmed, failed or unknown with a note, and the ledger and view show it', () => {
  const { s } = finishedJob('accept');
  for (const [given, stored] of [['confirmed', 'Confirmed'], ['failed', 'Failed'], ['unknown', 'Unknown']]) {
    const after = E.apply(s, 'lea', 'record_use', { issue: 'LIB-02', use: given, note: 'The desk tried the new slip.' }, T0 + 99000);
    const lib2 = after.issues.find((x) => x.id === 'LIB-02');
    assert.equal(lib2.outcome.use, stored);
    assert.equal(lib2.outcome.use_note, 'The desk tried the new slip.');
    assert.equal(after.work.use, stored);
    const e = after.events.at(-1);
    assert.equal(e.op, 'record_use');
    assert.equal(e.issue, 'LIB-02');
    assert.deepEqual(e.detail, { use: stored });
    assert.deepEqual(E.ledger(after).at(-1), e);
    const rin = E.view(after, 'rin');
    assert.equal(rin.work.use, stored);
    assert.equal(rin.issues.find((x) => x.id === 'LIB-02').outcome.use, stored);
  }
  assert.throws(() => E.apply(s, 'lea', 'record_use', { issue: 'LIB-02', use: 'great', note: 'The desk tried it.' }), /confirmed, failed or unknown/);
  assert.throws(() => E.apply(s, 'lea', 'record_use', { issue: 'LIB-02', use: 'confirmed' }), /note/);
});

test('0.7 a volunteer cannot record use', () => {
  const { s } = finishedJob('accept');
  for (const who of ['alex', 'rin', 'jo']) {
    assert.throws(() => E.apply(s, who, 'record_use', { issue: 'LIB-02', use: 'confirmed', note: 'It worked for me.' }), /steward/, who);
  }
});

test('0.7 use is recorded only for an accepted job', () => {
  for (const end of ['decline', 'park']) {
    const { s } = finishedJob(end);
    assert.throws(() => E.apply(s, 'lea', 'record_use', { issue: 'LIB-02', use: 'confirmed', note: 'Tried it anyway.' }), /accepted/, end);
  }
});

test('0.7 after an accepted, declined or parked job the steward starts R-02 and keeps every R-01 event', () => {
  for (const [end, decision] of [['accept', 'accepted'], ['decline', 'declined'], ['park', 'parked']]) {
    const { s, t } = finishedJob(end);
    const r1 = E.ledger(s);
    assert(r1.length > 0);
    assert.throws(() => E.apply(s, 'alex', 'next_round', {}, t + 1), /steward/);
    const n = E.apply(s, 'lea', 'next_round', {}, t + 1);
    assert.equal(n.round, 'R-02');
    assert.equal(n.phase, 'open');
    assert.deepEqual(n.ballots, {});
    assert.equal(n.work, null);
    const lib2 = n.issues.find((x) => x.id === 'LIB-02');
    assert.equal(lib2.status, 'closed');
    assert.equal(lib2.outcome.decision, decision);
    assert.equal(lib2.outcome.round, 'R-01');
    assert.equal(lib2.outcome.card_digest, lib2.card.digest);
    assert.deepEqual(n.events.slice(0, s.events.length), s.events);
    assert.deepEqual(E.ledger(n).slice(0, r1.length), r1);
    const e = n.events.at(-1);
    assert.equal(e.op, 'next_round');
    assert.deepEqual(e.detail, { next_round: 'R-02', outcome: decision });
    assert.equal(n.history.length, 1);
    assert.equal(n.history[0].round, 'R-01');
    assert.equal(n.history[0].issue, 'LIB-02');
  }
});

test('0.7 the next round cannot start while the job is still open', () => {
  const s = lib02Job();
  assert.throws(() => E.apply(s, 'lea', 'next_round', {}, T0), /accepted, declined or parked/);
  assert.throws(() => E.apply(E.seed(), 'lea', 'next_round', {}, T0), /accepted, declined or parked/);
});

test('0.7 a closed issue refuses ballots and offers', () => {
  const { s, t } = finishedJob('accept');
  const n = E.apply(s, 'lea', 'next_round', {}, t + 1);
  assert.throws(() => E.apply(n, 'alex', 'ballot', { issue: 'LIB-02', role: 'build', reason: 'Once more.', minutes: 15 }, t + 2), /closed/);
  assert.throws(() => E.apply(n, 'alex', 'offer', { issue: 'LIB-02', role: 'build' }, t + 2), /closed/);
  // The open issues still take ballots in R-02, and a closed issue can never win.
  let r2 = E.apply(n, 'alex', 'ballot', { issue: 'LIB-01', role: 'build', reason: 'Next round.', minutes: 15 }, t + 3);
  r2 = E.apply(r2, 'rin', 'offer', { issue: 'LIB-01', role: 'review' }, t + 4);
  r2 = E.apply(r2, 'lea', 'close', {}, t + 5);
  assert.equal(r2.work.issue, 'LIB-01');
  assert.equal(r2.events.at(-1).round, 'R-02');
});

test('0.7 the steward records use later for an accepted issue from an earlier round', () => {
  const { s, t } = finishedJob('accept');
  let n = E.apply(s, 'lea', 'next_round', {}, t + 1);
  n = E.apply(n, 'lea', 'record_use', { issue: 'LIB-02', use: 'confirmed', note: 'The desk read three slips.' }, t + 2);
  const lib2 = n.issues.find((x) => x.id === 'LIB-02');
  assert.equal(lib2.outcome.use, 'Confirmed');
  assert.equal(n.events.at(-1).op, 'record_use');
  assert.equal(n.events.at(-1).round, 'R-02');
  assert.equal(n.work, null);
  assert.throws(() => E.apply(n, 'jo', 'record_use', { issue: 'LIB-02', use: 'failed', note: 'Not for me.' }, t + 3), /steward/);
});

// ---------------------------------------------------------------------------
// 0.10 The workbench shows all of it (the browser run itself is workbench/check_browser.cjs)
// ---------------------------------------------------------------------------
test('0.10 both HTML views are built from the current engine and view', () => {
  const root = path.join(__dirname, '..');
  const engine = fs.readFileSync(path.join(__dirname, 'engine.cjs'), 'utf8');
  const view = fs.readFileSync(path.join(__dirname, 'view.js'), 'utf8');
  for (const name of ['Workbench.html', 'Reading Room.html']) {
    const html = fs.readFileSync(path.join(root, name), 'utf8');
    assert(html.includes(engine), name + ' embeds an older engine; run python3 workbench/assemble.py');
    assert(html.includes(view), name + ' embeds an older view; run python3 workbench/assemble.py');
    // The embedded engine, run as a plain browser script, gives the same card digests as Node.
    const script = html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>'));
    const context = vm.createContext({});
    vm.runInContext(script, context);
    for (const i of context.Shift.seed().issues.filter((x) => x.card)) {
      assert.equal(i.card.digest, nodeDigest(JSON.parse(JSON.stringify(i.card))), name + ' ' + i.id);
    }
  }
});

// ---------------------------------------------------------------------------
const failed = results.filter((r) => !r.ok);
for (const r of results) {
  console.log((r.ok ? 'ok     ' : 'FAILED ') + r.name);
  if (!r.ok) console.log('       ' + String(r.err && r.err.message).split('\n').join('\n       '));
}
if (failed.length) {
  console.log('FAIL: ' + failed.length + ' of ' + results.length + ' tests failed.');
  process.exitCode = 1;
} else {
  console.log('PASS: ' + results.length + ' tests, including the original assertions of the first edition.');
}
