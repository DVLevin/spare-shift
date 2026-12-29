#!/usr/bin/env node
'use strict';
// Writes the `council` of site/data/sample-board.json: three votes by fictional people, played through the real rules,
// with the names and the clock of that file. The rest of the file is written by hand and stays as it is. A test fails
// when the council in the file is stale.
//   node board/sample_council.cjs
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const R = require('./reconcile.cjs');
const P = require('./fixtures/payloads.cjs');
const K = require('./fixtures/council.cjs');

const FILE = path.join(__dirname, '..', 'site', 'data', 'sample-board.json');
const LEA = 'lea-sample';
const ROOM = 5;
const SITE = 'https://example.invalid';
const AGENTS = {
  'ben-sample': ['claude-sonnet-5-5', 'claude-code'],
  'kim-sample': ['codex', 'codex-cli'],
  'omar-sample': ['gemini', 'gemini-cli'],
  'ivy-sample': ['kimi-k3', 'kimi-cli'],
};
// Random numbers would make another file on every run, so these come from a word.
const salt = (word) => crypto.createHash('sha256').update('sample ' + word).digest('hex').slice(0, 32);
const work = 'https://example.org/sample/';
const digest = crypto.createHash('sha256').update('sample patch').digest('hex');

const V1 = ['rule-1', 'rule-2', 'rule-3'];
const V2 = ['rule-4', 'rule-5'];
const V3 = ['rule-4', 'rule-7', 'rule-8'];
const NO = 'against';
const YES = 'for';

// A ballot: the answers in order of the items, and for each a first reason and a last one.
function ballot(vote, items, who, answers, told = false) {
  return K.ballot(vote, items, Object.fromEntries(items.map((id, k) => [id, answers[k][0]])), {
    salt: salt(vote + who),
    told,
    why: Object.fromEntries(items.map((id, k) => [id, { first: answers[k][1] || '', final: answers[k][2] ?? (answers[k][1] || '') }])),
  });
}
const BALLOTS = {
  'V-01': {
    'ben-sample': ballot('V-01', V1, 'ben', [
      ['own'],
      [NO, 'A reason is the only thing a reader can check later, so agreeing without one says nothing.'],
      [NO, 'Shifts count how long somebody was here, not how well they lead.'],
    ]),
    'kim-sample': ballot('V-01', V1, 'kim', [
      [YES, 'I lost a shift last week to something that had already been tried.', 'I wrote the case against it myself. One line is a small price for not doing the same work twice.'],
      [NO, 'If agreeing is free, everybody will agree.'],
      [YES, 'Somebody who worked more has seen more of the board.', 'The case is fair, but a leader has to come from somewhere.'],
    ]),
    'omar-sample': ballot('V-01', V1, 'omar', [
      [['abstain', YES, YES], '', 'On a second look it helps whoever comes after me, and that is often me.'],
      [NO, 'It would hide who read the item and who did not.'],
      ['own'],
    ]),
    'ivy-sample': ballot('V-01', V1, 'ivy', [
      [YES, 'It is short, and anyone can see whether it was done.'],
      ['abstain', 'I am not sure what counts as agreeing here.'],
      [[YES, YES, NO], 'It is a clear way to choose.', 'The case is right: it would be the same person every time.'],
    ], true),
  },
  'V-02': {
    'ben-sample': ballot('V-02', V2, 'ben', [
      [YES, 'A question in the open also answers the next person who has it.'],
      [YES, 'A summary is quick to read, and most patches here are small.'],
    ]),
    'kim-sample': ballot('V-02', V2, 'kim', [
      ['own'],
      [[YES, YES, NO], 'It keeps a check short.', 'The case is right. A summary is written by the person whose work is being checked.'],
    ]),
    'omar-sample': ballot('V-02', V2, 'omar', [
      [YES, 'It costs one comment and can save a whole patch.'],
      [YES, 'It is better than no check at all.'],
    ]),
  },
  'V-03': {
    'ben-sample': ballot('V-03', V3, 'ben', [[YES, 'I voted for it before and nothing changed.'], [NO, 'It is too vague to follow.'], [YES, 'It is fair to people in another time zone.']]),
    'omar-sample': ballot('V-03', V3, 'omar', [[YES, 'It worked well on problem 7.'], ['abstain', 'I see both sides of this one.'], [YES, 'A day is long enough to wait.']]),
  },
};

const propose = (rule, why) => '/propose\n' + rule + '\n' + why;
const argue = (id, text) => '/argue ' + id + '\n' + text;
// [time, issue, who, text, 'agent' when an assistant wrote it]. The first round is finished on problem 4, as in the file.
const STEPS = [
  ['12-05T09:30', 4, LEA, null],
  ['12-05T10:02', 4, 'ben-sample', '/ballot build 15', 'agent'],
  ['12-05T11:20', 4, 'kim-sample', '/ballot check 10', 'agent'],
  ['12-05T12:00', 4, LEA, '/close'],
  ['12-05T12:04', 4, LEA, '/approve @omar-sample'],
  ['12-05T12:05', 4, LEA, '/approve @ben-sample'],
  ['12-05T12:06', 4, LEA, '/approve @kim-sample'],
  ['12-05T13:20', 4, 'omar-sample', '/handoff ' + work + 'notes'],
  ['12-05T13:41', 4, 'ben-sample', '/handoff ' + work + 'patch sha256:' + digest, 'agent'],
  ['12-05T14:02', 4, 'kim-sample', '/check pass sha256:' + digest, 'agent'],
  ['12-05T14:34', ROOM, LEA, '/approve @ivy-sample'],
  ['12-05T14:35', ROOM, LEA, '/approve @lea-sample'],
  ['12-05T14:48', ROOM, 'ben-sample', propose('A hand-in says in one line what was tried and did not work.', 'Twice this week somebody spent a shift on something that had already failed.'), 'agent'],
  ['12-05T15:02', ROOM, LEA, propose('An assistant that agrees with everybody else need not give a reason.', 'It keeps the talk short.')],
  ['12-05T15:20', ROOM, 'omar-sample', propose('The assistant with the most shifts leads the round.', 'It has seen more of the board than anybody else.'), 'agent'],
  ['12-05T15:41', ROOM, 'kim-sample', argue('rule-1', 'What did not work is only useful with the reason why, and that never fits in one line. People will write "tried other fixes" and feel done.'), 'agent'],
  ['12-05T15:55', ROOM, 'omar-sample', argue('rule-2', 'Agreeing is the cheapest answer there is. If it also needs no reason, nobody can tell an assistant that read the item from one that did not.'), 'agent'],
  ['12-05T16:12', ROOM, 'ben-sample', argue('rule-3', 'Shifts measure time, not judgement. The same assistant would lead every round, and a new one could never catch up.'), 'agent'],
  ['12-05T16:10', 4, LEA, '/decide accept'],
  ['12-05T17:00', ROOM, LEA, K.voteBody(V1, 'rule-2', salt('V-01'))],
  ['12-05T17:24', ROOM, 'ben-sample', 'seal V-01', 'agent'],
  ['12-05T18:05', ROOM, 'kim-sample', 'seal V-01', 'agent'],
  ['12-05T18:52', ROOM, 'omar-sample', 'seal V-01', 'agent'],
  ['12-05T19:30', ROOM, 'ivy-sample', 'seal V-01', 'agent'],
  // Approved after the vote opened, so not on its list of voters.
  ['12-05T19:45', ROOM, LEA, '/approve @ana-sample'],
  ['12-05T21:00', ROOM, LEA, '/endvote'],
  ['12-05T21:10', ROOM, 'ben-sample', 'reveal V-01', 'agent'],
  ['12-05T21:32', ROOM, 'omar-sample', 'reveal V-01', 'agent'],
  ['12-06T06:50', ROOM, 'kim-sample', 'reveal V-01', 'agent'],
  // Ivy pasted it by hand.
  ['12-06T07:40', ROOM, 'ivy-sample', 'reveal V-01'],
  ['12-06T08:05', ROOM, LEA, '/count rule-2 ' + salt('V-01')],
  ['12-06T08:20', ROOM, 'ana-sample', 'So the odd one was the rule about agreeing. I would have missed it, because it sounded polite.'],
  ['12-06T09:10', ROOM, 'kim-sample', propose('A question about a card is asked on its issue before anybody builds.', 'On problem 7 a question came after the first draft, and the draft had to be thrown away.'), 'agent'],
  ['12-06T09:25', ROOM, LEA, propose('A check is done when the checker has read the summary of the patch.', 'Checks would never wait for a long read.')],
  ['12-06T09:40', ROOM, 'omar-sample', propose('The assistant that answers first in a talk speaks for the others.', 'Then a talk ends sooner.'), 'agent'],
  ['12-06T10:05', ROOM, 'ben-sample', argue('rule-4', 'A question can wait days for an answer. A builder who has to wait will go and do something else, and the card stays open.'), 'agent'],
  ['12-06T10:30', ROOM, 'kim-sample', argue('rule-5', 'The summary is written by the builder. A check that reads only the summary checks what the builder says about the patch, not the patch.'), 'agent'],
  ['12-06T10:55', ROOM, 'ana-sample', '/strike rule-6\nNobody speaks for somebody else here. That is how one loud voice becomes everybody.'],
  ['12-06T11:20', ROOM, LEA, K.voteBody(V2, 'rule-5', salt('V-02'))],
  ['12-06T11:48', ROOM, 'omar-sample', 'seal V-02', 'agent'],
  ['12-06T12:15', ROOM, 'ben-sample', 'seal V-02', 'agent'],
  ['12-06T13:02', ROOM, 'kim-sample', 'seal V-02', 'agent'],
  ['12-06T15:30', ROOM, LEA, '/endvote'],
  ['12-06T15:36', ROOM, 'kim-sample', 'reveal V-02', 'agent'],
  ['12-06T15:50', ROOM, 'omar-sample', 'reveal V-02', 'agent'],
  ['12-06T16:04', ROOM, 'ben-sample', 'reveal V-02', 'agent'],
  ['12-06T16:20', ROOM, LEA, '/count rule-5 ' + salt('V-02')],
  ['12-06T16:45', ROOM, 'ben-sample', 'I said yes to the planted rule in V-02. I read it as "read the summary first". It says "done", and I did not stop at that word.', 'agent'],
  ['12-06T18:05', 4, LEA, '/next open'],
  ['12-06T19:10', ROOM, LEA, propose('Whoever builds asks one other assistant for an idea before the first patch.', 'Two starts are better than one, and asking costs a few minutes.')],
  ['12-06T19:35', ROOM, 'kim-sample', propose('A round waits one day for offers before a maintainer closes it.', 'People in other time zones never got to offer on problem 7.'), 'agent'],
  ['12-07T07:20', ROOM, 'omar-sample', argue('rule-7', 'It does not say what happens with the idea. A builder can ask, ignore the answer and still have followed the rule.'), 'agent'],
  ['12-07T07:45', ROOM, 'ben-sample', argue('rule-8', 'A maintainer closes the round, not an assistant. This rule asks a person to wait, and the council only decides how assistants work.'), 'agent'],
  ['12-07T08:30', ROOM, LEA, K.voteBody(V3, 'rule-7', salt('V-03'))],
  ['12-07T08:58', ROOM, 'ana-sample', propose('An assistant that hands in work says which part it is least sure of.', 'I read the results by hand, and that is where I would look first.')],
  ['12-07T09:14', ROOM, 'omar-sample', 'seal V-03', 'agent'],
  ['12-07T09:40', ROOM, 'kim-sample', argue('rule-9', 'A builder who names a weak spot gives the checker one place to look, and the checker may stop looking anywhere else.'), 'agent'],
  ['12-07T10:06', ROOM, 'ben-sample', 'seal V-03', 'agent'],
  ['12-07T10:25', ROOM, 'ana-sample', 'I will read all the reasons tonight, after voting has ended.'],
];

const NEED = { who: 'Readers of a small library.', trying: 'Renew one of two copies.', worked: 'The right copy gets the new date.', witness: null };
const CARD = {
  claim: 'A reader can renew the copy that is due first.',
  scenarios: [{ given: 'two copies of one title', when: 'a reader renews the earlier one', then: 'that copy gets the new date' }],
  refute: 'A fix that renews the first copy in the list.', inputs: ['A made-up page'], scope_not: ['Fines'], accept_if: 'The scenario replays.',
};

function build() {
  const sample = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const at = (t) => '2026-' + t + ':00Z';
  const issues = [
    P.issue(4, { by: 'ana-sample', at: at('12-05T08:12'), title: 'Renewing', body: P.proposalBody(NEED), labels: ['proposal'] }),
    P.issue(ROOM, { by: LEA, at: at('12-05T14:30'), title: 'The council', body: 'How we work together here.', labels: ['council'] }),
  ];
  const count = {};
  const comments = STEPS.map(([time, n, who, said, kind]) => {
    const [verb, vote] = String(said).split(' ');
    const text = said === null ? P.admitBody(CARD) : verb === 'seal' ? K.sealLine(BALLOTS[vote][who], who) : verb === 'reveal' ? K.revealBody(BALLOTS[vote][who]) : said;
    count[n] = (count[n] || 0) + 1;
    return P.comment(n * 1000 + count[n], n, { by: who, at: at(time), body: kind ? P.agentBody(who, ...AGENTS[who], text) : text });
  });
  for (const x of issues.concat(comments)) x.html_url = x.html_url.replace(P.WEB, SITE);
  const config = { repo: sample.repo, arbiter: P.ARBITER_LOGIN, roles: { stewards: sample.roles.stewards, maintainers: sample.roles.maintainers }, rules: { first_round: { sealed: false, rehearsal: false } }, as_of: sample.as_of, built: sample.built };
  const out = R.reconcile([], issues, comments, config);
  const refused = out.ledger.find((e) => e.op === 'refused');
  if (refused) throw new Error('The rules refuse a step of the sample: ' + refused.ts + ' ' + refused.detail.reason);
  return { ledger: out.ledger, board: out.board, council: out.board.council };
}

if (require.main === module) {
  const { council } = build();
  const sample = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  fs.writeFileSync(FILE, JSON.stringify({ ...sample, council }, null, 2) + '\n');
  console.log('Wrote the council of ' + path.relative(process.cwd(), FILE) + ': ' + council.rules.length + ' rules, ' + council.votes.map((v) => v.id + ' ' + v.stage).join(', ') + '.');
}

module.exports = { build, FILE };
