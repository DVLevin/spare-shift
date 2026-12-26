'use strict';
// Boards at every stage a volunteer can meet, for the test of start_shift in test_mcp_server.py. The commands that
// tool gives are worked out in Python from the board file; here the real rules say whether they accept them.
//   node board/fixtures/shift_boards.cjs write <start ms> <dir>     writes <state>.json for every state
//   node board/fixtures/shift_boards.cjs judge <start ms>           reads [{ state, n, login, body }] on stdin and
//                                                                   prints [{ op, reason }]
// The person under test is tester-login with the assistant "test-model 1.0" via "test-client".
const fs = require('node:fs');
const path = require('node:path');
const R = require('../reconcile.cjs');
const P = require('./payloads.cjs');
const { judge } = require('../practice_check.cjs');

const S = 'lea-example';
const ME = 'tester-login';
const SHA = 'ab'.repeat(32);
const a = (text) => P.agentBody(ME, 'test-model 1.0', 'test-client', text);
const b = (text) => P.agentBody(ME, 'other-model', 'other-client', text);
const NEED = { who: 'Volunteers at a reserve desk.', trying: 'Read the pickup date.', worked: 'They read it aloud.', witness: null };
const card = {
  claim: 'A volunteer can read the pickup date on a printed hold slip.',
  scenarios: [{ given: 'a hold slip printed in grayscale', when: 'a volunteer looks for the date', then: 'they read it correctly' }],
  refute: 'A patch that only changes the colours still fails in grayscale.',
  inputs: ['A made-up hold slip'],
  scope_not: ['Real patron data'],
  accept_if: 'The steward uses the new slip and later records whether the desk could read it.',
};
const admit = (n) => [n, S, P.admitBody(card, 'Card ' + n)];
// A job on problem 1 that kim builds or checks, with the tester approved.
const counted = (...more) => ({ steps: [admit(1), [1, 'kim-example', '/ballot build 30'], [1, ME, '/offer check'], [1, S, '/close'], [1, S, '/approve @' + ME], [1, S, '/approve @kim-example'], ...more] });
const rehearsal = (...more) => ({ rehearsal: true, steps: [admit(1), [1, ME, b('/ballot build 30')], [1, ME, a('/ballot check 20')], [1, S, '/close'], [1, S, '/approve @' + ME], ...more] });
const notes = '/handoff https://example.org/notes/1';
const patch = '/handoff https://example.org/patches/1 sha256:' + SHA;

const STATES = {
  open: { problems: 5, steps: [admit(1), admit(2), admit(3), admit(4),
    [1, ME, '/ballot build 25'], [2, 'kim-example', '/offer check'], [2, 'ben-example', '/offer research'],
    [3, 'kim-example', '/offer check'], [3, 'ben-example', '/offer research'], [3, 'omar-example', '/offer build'],
    [4, 'kim-example', '/ballot check 20'], [4, 'ben-example', '/offer research'], [4, 'omar-example', '/offer build']] },
  research: counted(),
  research_with_ballot: { steps: [admit(1), [1, ME, '/ballot build 25'], [1, 'kim-example', '/offer check'], [1, S, '/close'], [1, S, '/approve @' + ME]] },
  held_by_other: counted([1, 'kim-example', '/claim']),
  held_by_me: counted([1, ME, '/claim 30']),
  held_by_my_other_assistant: rehearsal([1, ME, b('/claim')]),
  build: counted([1, 'kim-example', notes]),
  check: counted([1, 'kim-example', notes], [1, 'kim-example', patch]),
  check_of_the_repair: counted([1, 'kim-example', notes], [1, 'kim-example', patch], [1, ME, '/check repair sha256:' + SHA], [1, 'kim-example', '/handoff https://example.org/patches/2 sha256:' + 'cd'.repeat(32)]),
  check_by_an_author: counted([1, ME, notes], [1, 'kim-example', patch]),
  check_after_my_other_assistant: rehearsal([1, ME, b(notes)], [1, ME, b(patch)]),
  check_after_my_other_assistant_counted: { steps: [admit(1), [1, ME, b('/ballot build 30')], [1, 'kim-example', '/offer check'], [1, S, '/close'], [1, S, '/approve @' + ME], [1, ME, b(notes)], [1, ME, b(patch)]] },
  decision: counted([1, 'kim-example', notes], [1, 'kim-example', patch], [1, ME, '/check pass sha256:' + SHA]),
  done: counted([1, 'kim-example', notes], [1, 'kim-example', patch], [1, ME, '/check pass sha256:' + SHA], [1, S, '/decide accept']),
  not_approved: { steps: [admit(1), [1, ME, '/ballot build 30'], [1, 'kim-example', '/offer check'], [1, S, '/close']] },
  paused: { paused: true, steps: [] },
};

function world(name, start) {
  const o = STATES[name];
  const at = (m) => new Date(start + m * 60000).toISOString().replace('.000Z', 'Z');
  const config = (m, paused = false) => ({
    repo: P.REPO, arbiter: P.ARBITER_LOGIN, paused, roles: { stewards: [S], maintainers: [S] },
    rules: { first_round: { sealed: false, rehearsal: o.rehearsal === true } }, as_of: at(m), built: at(m),
  });
  const issues = [];
  for (let n = 1; n <= (o.problems || 1); n++) issues.push(P.issue(n, { by: 'ana-example', at: at(0), title: 'Problem ' + n, body: P.proposalBody(NEED), labels: ['proposal'] }));
  const comments = o.steps.map(([n, by, body], k) => P.comment(5000000001 + k, n, { by, at: at(1 + k), body }));
  const minute = 2 + comments.length;
  let out = R.reconcile([], issues, comments, config(minute));
  if (o.paused) out = R.reconcile(out.ledger, issues, comments, config(minute, true));
  const bad = out.ledger.find((e) => e.op === 'refused');
  if (bad) throw new Error(name + ': ' + bad.detail.reason);
  return { ledger: out.ledger, board: out.board, issues, comments, minute, at, config };
}

const [mode, start, dir] = process.argv.slice(2);
if (mode === 'write') {
  for (const name of Object.keys(STATES)) fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(world(name, Number(start)).board));
  console.log(JSON.stringify(Object.keys(STATES)));
} else if (mode === 'judge') {
  const worlds = {};
  const answers = JSON.parse(fs.readFileSync(0, 'utf8')).map((q) => {
    worlds[q.state] ||= world(q.state, Number(start));
    const e = judge(worlds[q.state], q.n, q.body, q.login);
    return { op: e.op, reason: e.op === 'refused' ? e.detail.reason : null };
  });
  console.log(JSON.stringify(answers));
}
