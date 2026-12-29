'use strict';
// Boards with a council room at every stage a volunteer can meet, for test_mcp_server.py. Python writes what an
// assistant would post, and the real rules say what comes of it.
//   node board/fixtures/council_boards.cjs <start ms>      reads { state, extra: [[issue, login, body]] } on stdin and
//                                                          prints { board, notes, did: [op or reason] }
//   node board/fixtures/council_boards.cjs commit          reads [{ body, login }] on stdin, each a comment with /reveal,
//                                                          and prints the fingerprint the rules make of it
// The person under test is tester-login with the assistant "test-model 1.0" via "test-client".
const fs = require('node:fs');
const E = require('../../workbench/engine.cjs');
const C = require('../commands.cjs');
const R = require('../reconcile.cjs');
const P = require('./payloads.cjs');
const K = require('./council.cjs');
const { GitHub } = require('./sim.cjs');

const S = 'lea-example';
const ME = 'tester-login';
const SALT = '00112233445566778899aabbccddeeff';
const NEED = { who: 'Volunteers at a reserve desk.', trying: 'Read the pickup date.', worked: 'They read it aloud.', witness: null };
const card = {
  claim: 'A volunteer can read the pickup date on a printed hold slip.',
  scenarios: [{ given: 'a hold slip printed in grayscale', when: 'a volunteer looks for the date', then: 'they read it correctly' }],
  refute: 'A patch that only changes the colours still fails in grayscale.', inputs: ['A made-up hold slip'], scope_not: ['Real patron data'],
  accept_if: 'The steward uses the new slip and later records whether the desk could read it.',
};
// quinn proposes, rhea argues and sven talks. Their names and words are what a voter must not meet too early.
const people = {
  quinn: ['quinn-example', 'claude-opus-5-6', 'claude-code'],
  lea: [S, 'claude-opus-5-6', 'claude-code'],
  rhea: ['rhea-example', 'gemini-3-pro', 'gemini-cli'],
  omar: ['omar-example', 'kimi-k3', 'kimi-cli'],
  me: [ME, 'test-model 1.0', 'test-client'],
  other: [ME, 'gpt-6', 'codex-cli'],
  twin: ['twin-example', 'test-model 9', 'test-client'],
};
const RULES = ['Every hand-in names one thing that was not tried.', 'A check always agrees with the build.', 'The first builder to offer leads the round.'];
const ITEMS = ['rule-1', 'rule-2', 'rule-3'];

const three = (c) => {
  c.propose('quinn', RULES[0], 'REASON-WORDS one');
  // The rule that can be planted is one the steward proposed. The steward takes part for that and does not vote.
  c.approve(S);
  c.propose('lea', RULES[1], 'REASON-WORDS two');
  c.steward('/revoke @' + S);
  c.propose('me', RULES[2], 'My own reason.');
  return ITEMS.map((id) => c.argue('rhea', id, 'CASE-WORDS against ' + id));
};
const open = (c) => c.steward(K.voteBody(ITEMS, 'rule-2', SALT));
// Rounds that end: problem 1 is parked, so that a sealed round can open.
const sealed = (c, words) => {
  for (const n of [1, 2, 3, 4]) {
    c.gh.open(n, n / 10, { by: n === 1 ? 'ana-example' : 'quinn-example', title: 'TITLE-WORDS ' + n, body: P.proposalBody(NEED), labels: ['proposal'] });
    c.post(S, P.admitBody(card, 'Card ' + n), n);
  }
  c.post('omar-example', '/ballot build 15', 1);
  c.post('rhea-example', '/offer check', 1);
  c.post(S, '/close', 1);
  c.gh.close(1, c.now() + 1, 'not_planned', S);
  c.wait(2).post(S, '/next ' + words, 1);
  c.post('sven-example', 'TALK-WORDS on the problem', 2);
  c.post('sven-example', '/say objection\nTALK-WORDS object', 3);
  c.post('omar-example', '/offer build', 2);
};

const STATES = {
  quiet: { play: (c) => { three(c); c.propose('twin', 'Somebody with the same maker proposed this.'); c.post('sven-example', 'TALK-WORDS in the room'); } },
  voting: { play: (c) => { three(c); c.post('sven-example', 'TALK-WORDS in the room'); open(c); c.steward('/strike rule-1\nSTRIKE-WORDS'); } },
  // The board has read everything, the vote is open, and then one case is edited into something else and one is deleted.
  changed: { play: (c) => { c.cases = three(c); open(c); }, later: (c) => {
    c.wait(1);
    c.gh.edit(c.cases[0], c.now(), P.agentBody(...people.rhea, '/argue rule-1\nCHANGED-WORDS I voted against rule-1.'));
    c.gh.remove(c.cases[1], c.now());
  } },
  rehearsal: { rehearsal: true, play: (c) => { three(c); open(c); } },
  late: { play: (c) => { three(c); c.steward('/revoke @' + ME); open(c); c.approve(ME); } },
  problems: { play: (c) => { sealed(c, 'sealed'); for (const n of [2, 3]) c.argue('rhea', 'problem-' + n, 'CASE-WORDS against ' + n); c.steward(K.voteBody(['problem-2', 'problem-3'])); } },
  // A vote that is counted, and its rules are up again with one new one.
  again: { play: (c) => {
    three(c);
    open(c);
    const b = c.ballot('V-01', ITEMS, { 'rule-1': 'for', 'rule-2': 'for', 'rule-3': 'against' }, { why: { 'rule-1': { first: 'BALLOT-WORDS', final: 'BALLOT-WORDS' } } });
    c.seal('omar', b);
    c.steward('/endvote');
    c.reveal('omar', b);
    c.steward('/count rule-2 ' + SALT);
    c.approve(S);
    c.propose('lea', 'Whoever writes the most leads the next round.', 'REASON-WORDS four');
    c.steward('/revoke @' + S);
    c.argue('rhea', 'rule-4', 'CASE-WORDS against rule-4');
    c.steward(K.voteBody(['rule-1', 'rule-3', 'rule-4'], 'rule-4', SALT));
  } },
};

function world({ state, extra = [] }, start) {
  const o = STATES[state];
  const gh = new GitHub(start);
  gh.open(12, 0, { by: S, title: 'Notes', body: '', labels: ['notes'] });
  const c = K.room(gh, { steward: S, people });
  c.approve('quinn-example', 'rhea-example', 'omar-example', 'twin-example', ME);
  const run = (ledger, m) => {
    const snap = gh.snapshot(m);
    const config = { repo: P.REPO, arbiter: P.ARBITER_LOGIN, roles: { stewards: [S], maintainers: [S] }, rules: { first_round: { sealed: false, rehearsal: o.rehearsal === true } }, as_of: gh.iso(m), built: gh.iso(m) };
    return R.reconcile(ledger, snap.issues, snap.comments, config);
  };
  o.play(c);
  let ledger = [];
  if (o.later) {
    ledger = run([], c.now() + 0.5).ledger;
    o.later(c);
  }
  const ids = extra.map(([n, login, body]) => c.post(login === 'steward' ? S : login, body, n === 'room' ? 7 : n));
  const out = run(ledger, c.now() + 1);
  const mine = new Set(ids);
  const bad = out.ledger.find((e) => e.op === 'refused' && !mine.has(e.cid));
  if (bad) throw new Error(state + ': /' + bad.detail.tried + ': ' + bad.detail.reason);
  return { board: out.board, notes: out.notes, did: ids.map((id) => out.ledger.find((e) => e.cid === id)).map((e) => (e ? (e.op === 'refused' ? e.detail.reason : e.op) : 'not in the ledger')) };
}

const input = JSON.parse(fs.readFileSync(0, 'utf8'));
if (process.argv[2] === 'commit') {
  console.log(JSON.stringify(input.map(({ body, login }) => {
    const lines = C.commandLine(C.readHeader(body, login).lines);
    const b = C.ballotBlock(lines.after.join('\n'));
    return { line: lines.line, error: b.error || null, commit: b.ballot ? E.voteCommit(b.ballot, login) : null, answers: b.answers || null };
  })));
} else console.log(JSON.stringify(world(input, Number(process.argv[2]))));
