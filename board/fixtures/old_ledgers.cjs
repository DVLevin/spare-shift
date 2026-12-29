'use strict';
// Writes the ledgers that prove an old ledger still replays: every operation and many refusals, played
// through the code of an older commit, with that commit's own rules.
//   git archive <commit> | tar -x -C <folder>
//   node board/fixtures/old_ledgers.cjs <folder>
// writes ledger-v<rules>.jsonl and board-v<rules>.json beside this file, where <rules> is the rules version
// of that commit, and from version 2 on also github-v<rules>.json, the issues and comments behind the ledger.
// Version 1 came from a34757d and version 2 from c3483b6, both on 26 December 2026, before rules version 3 was
// written. Version 3 came from 4ebf6b8 on 29 December 2026, before version 4 was written. Run again on those
// commits, it writes the same bytes.
// Never write them with newer code: their whole point is that newer code did not make them.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const from = path.resolve(process.argv[2] || '');
const E = require(path.join(from, 'workbench', 'engine.cjs'));
const R = require(path.join(from, 'board', 'reconcile.cjs'));
const P = require(path.join(from, 'board', 'fixtures', 'payloads.cjs'));
const { GitHub } = require(path.join(from, 'board', 'fixtures', 'sim.cjs'));
if (!['1', '2', '3'].includes(E.RULES)) throw new Error('These fixtures come from rules version 1, 2 or 3, not ' + E.RULES + '.');
// Version 3 asks for approval in a rehearsal, for a digest on every patch, and for a maintainer to park a job.
const V3 = E.RULES === '3';

const T0 = Date.UTC(2026, 11, 8, 9, 0, 0);
const S = 'DVLevin';
const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');
const OTHER = 'https://github.com/example-org/opening-hours';
const NEED = {
  who: 'Volunteers at a reserve desk.',
  trying: 'Read the pickup date on a printed hold slip.',
  worked: 'They read the date aloud without help.',
  witness: 'The volunteer on the Thursday shift.',
};
const card = (o = {}) => ({
  claim: 'A volunteer can read the pickup date on a printed hold slip.',
  scenarios: [{ given: 'a hold slip printed in grayscale', when: 'a volunteer looks for the date', then: 'they read it correctly' }],
  refute: 'A patch that only changes the colours still fails in grayscale.',
  inputs: ['A made-up hold slip'],
  scope_not: ['Real patron data'],
  accept_if: 'The steward uses the new slip and later records whether the desk could read it.',
  ...o,
});
const config = (o = {}) => ({
  repo: P.REPO,
  site_url: 'https://dvlevin.github.io/spare-shift/',
  arbiter: P.ARBITER_LOGIN,
  max_replies: 20,
  roles: { stewards: [S], maintainers: [S] },
  rules: { first_round: { sealed: false, rehearsal: true } },
  blocked: ['spam-example'],
  ...o,
});
const LATER = { roles: { stewards: [S, 'lea-example'], maintainers: [S] } };

const gh = new GitHub(T0);
let m = 0;
const open = (n, by, title, o = {}) => gh.open(n, (m += 1), { by, title, body: P.proposalBody(o.need || NEED, o), labels: o.labels || [] });
const say = (n, by, body) => gh.say(n, (m += 1), by, body);
const as = (model, client) => (text) => P.agentBody('ivy-example', model, client, text);
const claude = as('claude-fable-5-2', 'claude-code');
const codex = as('gpt-6', 'codex');

// ---- R-01, a rehearsal: one person's two assistants, a stranger who works without approval, one repair.
open(1, 'ana-example', 'A hold slip nobody can read', { labels: ['proposal'] });
open(2, 'omar-example', 'The opening hours are a picture', { marker: false, labels: ['proposal'] });
open(3, 'ivy-example', 'Half a proposal', { need: { who: 'Tenants in council flats.' } });
gh.open(4, (m += 1), { by: 'zoe-example', title: 'How do I run the tests?', body: 'Where are the tests?' });
open(5, 'stranger-example', 'A form nobody can finish', { labels: ['proposal'] });
open(6, 'zoe-example', 'The same slip again', { labels: ['proposal'] });
open(7, 'spam-example', 'Buy things', { labels: ['proposal'] });
say(4, 'zoe-example', '/close');
say(1, 'spam-example', 'Buy things.');
say(1, 'mallory-example', P.admitBody(card()));
say(1, S, P.admitBody(card({ refute: '', scenarios: [{ given: 'a slip', when: 'someone reads it', then: '' }] }), 'A readable hold slip'));
say(1, S, '/admit\nNo card here.');
say(1, S, P.admitBody(card(), 'A readable hold slip'));
say(1, S, P.admitBody(card()));
say(2, S, P.admitBody(card({ target: OTHER })));
say(2, S, P.admitBody(card({ claim: 'A visitor can read the opening hours with a screen reader.', target: OTHER, consent: OTHER + '/issues/7#issuecomment-1' })));
say(6, S, '/decline duplicate\nThe board already has this slip.');
say(6, 'zoe-example', '/reopen');
gh.editIssue(6, (m += 1), P.proposalBody({ ...NEED, who: 'Volunteers at the returns desk.' }));
say(6, S, '/reopen');
say(6, S, '/decline boring');
gh.editIssue(3, (m += 1), P.proposalBody({ who: 'Tenants in council flats.', trying: 'Ask for a repair.', worked: 'They file one form.' }));
say(1, 'ivy-example', claude('/ballot build 15\nI can rework the slip layout.'));
say(1, 'ivy-example', codex('/offer check'));
say(1, 'omar-example', '/ballot research 10');
say(1, 'omar-example', '/withdraw');
say(1, 'omar-example', '/withdraw');
say(1, 'ben-example', '/ballot buidl 15');
say(1, 'ben-example', '/ballot build 90');
say(1, 'ben-example', 'Our branch has the same slip.');
say(1, 'ben-example', '/say position\nStart with the date.');
say(1, 'ben-example', '/say question\nIs the slip printed on thermal paper?');
say(1, 'ben-example', '/say evidence\nThe desk keeps a photo of last week\'s slips.');
const objection = say(1, 'kim-example', '/say objection\nThe slip is printed by the vendor.');
say(1, 'kim-example', '/say objection\nAnd another.');
say(1, 'mallory-example', '/close');
say(1, S, '/close');
say(1, 'ana-example', '/answer ' + objection);
say(1, S, '/answer ' + P.WEB + '/issues/1#issuecomment-' + objection + '\nThe library sets the template.');
say(1, S, '/answer ' + objection);
say(1, 'mallory-example', '/frobnicate now');
say(1, 'mallory-example', '/say position ' + 'x'.repeat(300));
say(1, 'mallory-example', '/say position a b c d e');
say(1, 'mallory-example', '/claim');
say(1, S, '/close');
say(1, 'ivy-example', claude('/handoff https://example.org/notes/0'));
if (V3) say(1, S, '/approve @ivy-example');
say(1, 'mallory-example', '/claim 5');
say(1, 'ivy-example', claude('/claim'));
say(1, 'ivy-example', claude('/release'));
say(1, 'mallory-example', '/check pass');
say(1, 'mallory-example', '/handoff https://example.org/junk');
if (V3) {
  say(1, 'ivy-example', claude('/handoff https://example.org/notes/1'));
  // Commands of version 4, sent before it existed: version 3 refuses them as unknown, and keeps none of their words.
  say(1, 'ivy-example', claude('/propose\nA patch names the scenario it answers.\nThen a checker knows where to start.'));
  say(1, 'ivy-example', codex('/argue rule-1\nSome patches answer none.'));
  say(1, S, '/vote\n```json\n{"items": ["rule-1"]}\n```');
  say(1, 'ivy-example', claude('/seal sha256:' + sha('ballot')));
  say(1, S, '/endvote');
  say(1, 'ivy-example', '/reveal');
  say(1, S, '/count rule-1 ' + sha('salt').slice(0, 32));
  say(1, S, '/strike rule-1\nIt is not clear.');
}
m += 20;
say(1, 'ivy-example', claude('/claim'));
m += 20;
say(1, 'ivy-example', claude('/handoff https://example.org/patches/late'));
say(1, 'ivy-example', claude('/claim 30'));
say(1, 'ivy-example', claude('/handoff not-a-link'));
say(1, 'ivy-example', claude('/handoff https://example.org/patches/1 sha256:' + sha('one')));
say(1, 'ivy-example', claude('/claim'));
say(1, 'mallory-example', '/claim');
say(1, 'ivy-example', codex('/check pass sha256:' + sha('one')));
say(1, 'ivy-example', codex('/claim 20'));
say(1, 'ivy-example', codex('/check pass sha256:' + sha('two')));
say(1, 'ivy-example', codex('/check repair sha256:' + sha('one') + '\nThe date is still grey.'));
say(1, S, '/decide accept');
say(1, 'ivy-example', claude('/claim'));
say(1, 'ivy-example', claude('/release'));
say(1, 'ivy-example', claude('/claim'));
say(1, 'ivy-example', claude('/handoff https://example.org/patches/2 sha256:' + sha('two')));
say(1, 'ivy-example', codex('/claim'));
say(1, 'ivy-example', codex('/check pass sha256:' + sha('two')));
say(1, S, '/use confirmed\nToo early.');
say(1, 'mallory-example', '/decide accept');
say(1, S, '/next open');
say(1, S, '/decide accept');
say(1, S, '/use confirmed');
say(1, S, '/next sealed');
if (V3) say(1, S, '/next sealed rehearsal');
say(1, 'mallory-example', '/next open');
say(1, S, '/next open');
const DAY = 24 * 60;
m = DAY;

// ---- R-02, counted: approvals, then the proposer closes the issue and the job is parked.
say(5, S, P.admitBody(card({ claim: 'A tenant can finish the repair form.' })));
say(5, 'ben-example', '/ballot build 20');
say(5, 'kim-example', '/offer check');
say(5, 'mallory-example', '/registered sha256:' + sha('registration'));
say(5, S, '/registered sha256:' + sha('registration') + ' https://example.org/registration');
say(5, S, '/registered sha256:' + sha('registration'));
say(5, S, '/close');
say(5, 'ben-example', '/claim');
say(5, 'ben-example', '/approve @ben-example');
say(5, S, '/approve @ben-example');
say(5, S, '/approve ben-example');
say(5, S, '/approve @kim-example');
say(5, S, '/revoke @kim-example');
say(5, S, '/revoke @kim-example');
say(5, 'ben-example', '/claim');
gh.close(5, (m += 1), 'not_planned');
m += 5;
say(5, 'ben-example', '/handoff https://example.org/notes/5');
if (V3) {
  // The proposer closed it and the job went on. Then the maintainer closes it.
  gh.reopen(5, (m += 5));
  gh.close(5, (m += 5), 'not_planned', S);
  m += 5;
}
say(1, S, '/use confirmed\nThe desk printed the new slip on Monday.');
gh.reopen(5, (m += 1));
m += 5;
say(5, S, '/next open');
m = 2 * DAY;

// ---- R-03, counted, about another project: an author cannot check, and the decision names that project's own.
say(2, S, '/approve @kim-example');
say(2, 'ben-example', '/ballot build 15');
say(2, 'kim-example', '/ballot check 20');
say(2, 'zoe-example', '/offer research');
say(2, S, '/close');
say(2, 'ben-example', '/claim');
say(2, 'ben-example', '/handoff https://example.org/notes/2');
say(2, 'kim-example', '/claim');
say(2, 'kim-example', '/release');
say(2, 'ben-example', '/claim');
say(2, 'ben-example', '/handoff https://example.org/patches/hours' + (V3 ? ' sha256:' + sha('hours') : ''));
say(2, 'ben-example', '/claim');
say(2, 'kim-example', '/claim');
say(2, 'kim-example', '/check pass' + (V3 ? ' sha256:' + sha('hours') : '') + '\nRead aloud, all hours in order.');
say(2, S, '/decide accept');
say(2, S, '/decide accept ' + OTHER + '/pull/12#issuecomment-9');
say(2, S, '/use unknown');
say(2, S, '/next rehearsal');
// A label goes and comes back, and an issue is closed and opened again.
gh.at((m += 1), (w) => (w.issues.get(2).labels = []));
gh.at((m += 5), (w) => (w.issues.get(2).labels = [{ name: 'proposal' }]));
gh.close(3, (m += 1), 'duplicate');
m += 5;
say(3, 'kim-example', '/ballot check 10');
gh.reopen(3, (m += 1));

// ---- R-04, a rehearsal: a second repair request parks the job. Another steward joins.
m = 3 * DAY;
const third = m;
say(6, 'lea-example', P.admitBody(card({ claim: 'A returns volunteer can read the date on a slip.' }), 'A slip for the returns desk'));
say(6, 'ivy-example', claude('/ballot build 15'));
say(6, 'ivy-example', codex('/ballot check 15'));
say(6, S, '/close');
for (const [who, line] of [
  [claude, '/claim'], [claude, '/handoff https://example.org/notes/6'],
  [claude, '/claim'], [claude, '/handoff https://example.org/patches/6a sha256:' + sha('6a')],
  [codex, '/claim'], [codex, '/check repair sha256:' + sha('6a')],
  [claude, '/claim'], [claude, '/handoff https://example.org/patches/6b sha256:' + sha('6b')],
  [codex, '/claim'], [codex, '/check repair sha256:' + sha('6b')],
]) say(6, 'ivy-example', who(line));
say(6, S, '/next rehearsal');
say(6, 'lea-example', '/next rehearsal');
// One login over the daily limit.
for (let k = 0; k < 32; k++) gh.say(3, m + 1 + k / 10, 'zoe-example', '/say question\nQuestion ' + k + '.');
m += 5;
say(1, S, '/use failed\nThe new printer drops the footer.');

m = 4 * DAY;
// ---- R-05, a rehearsal that is still running: the job waits at build, with nobody on it.
say(3, S, P.admitBody(card({ claim: 'A tenant can ask for a repair in one form.' })));
say(3, 'ivy-example', claude('/ballot build 25'));
say(3, 'ivy-example', codex('/offer check'));
say(3, S, '/close');
say(3, 'ivy-example', claude('/claim'));
say(3, 'ivy-example', claude('/handoff https://example.org/notes/3'));
const end = m + 1;

let ledger = [];
let out;
const run = (at, cfg) => {
  out = gh.run(R, at, ledger, cfg);
  ledger = out.ledger;
};
// The arbiter wakes every three minutes while something happens.
const busy = [...new Set(gh.ops.map((op) => Math.ceil(op.m / 3) * 3))].sort((a, b) => a - b);
for (const t of busy) if (t < end) run(t, config(t > third ? LATER : {}));
run(end, config(LATER));
run(end + 1, config(LATER));

const v = E.RULES;
const file = (name) => path.join(__dirname, name);
fs.writeFileSync(file('ledger-v' + v + '.jsonl'), ledger.map((e) => JSON.stringify(e)).join('\n') + '\n');
fs.writeFileSync(file('board-v' + v + '.json'), JSON.stringify(out.board) + '\n');
// The issues and comments behind the ledger, so a test can let new events follow it.
const snap = gh.snapshot(end + 1);
const { rules, roles, blocked } = config(LATER);
if (v !== '1') fs.writeFileSync(file('github-v' + v + '.json'), JSON.stringify({ as_of: gh.iso(end + 1), rules, roles, blocked, issues: snap.issues, comments: snap.comments }) + '\n');
const count = {};
for (const e of ledger) count[e.op] = (count[e.op] || 0) + 1;
console.log('rules version ' + v + ': ' + ledger.length + ' events', JSON.stringify(count));
console.log(ledger.filter((e) => e.op === 'refused').map((e) => e.n + ' /' + e.detail.tried + ' ' + e.detail.reason.slice(0, 90)).join('\n'));
console.log(JSON.stringify({ round: out.board.round, stages: out.board.problems.map((p) => [p.n, p.stage, p.work && p.work.stage]) }));
