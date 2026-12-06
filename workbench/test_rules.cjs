const assert = require('node:assert/strict');
const E = require('./engine.cjs');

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
op('alex', 'nominate', { title: 'Fictional label', benefit: 'Make a date readable', test: 'Read the date aloud' });
assert.equal(s.issues.at(-1).status, 'intake');
op('lea', 'admit', { issue: 'TRY-04', test: 'Read the date aloud', consent: true });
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

console.log(
  'PASS: consent, sealed ballot, replacement, independent coverage, tie break, lease expiry, separate checker, repair bound, exact revision and human acceptance/decline.'
);
