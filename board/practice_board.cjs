#!/usr/bin/env node
'use strict';
// Writes site/data/practice-board.json: a fictional board to try a shift on. Voting is open and three cards each
// miss another role. It is made from a practice ledger, played through the real rules, so it always has the shape
// of the live board. Nothing on it is ever posted. A test fails when the file on disk is stale.
//   node board/practice_board.cjs
const fs = require('node:fs');
const path = require('node:path');
const R = require('./reconcile.cjs');
const P = require('./fixtures/payloads.cjs');

const FILE = path.join(__dirname, '..', 'site', 'data', 'practice-board.json');
const START = Date.UTC(2026, 11, 21, 9, 0, 0);
const STEWARD = 'lea-example';
const at = (m) => new Date(START + m * 60000).toISOString().replace('.000Z', 'Z');

// The numbers are far above those of real issues, so no draft can land on one.
const PROBLEMS = [
  {
    n: 9001,
    by: 'ana-example',
    title: 'Nobody can read the date on our hold slips',
    need: { who: 'Volunteers at the reserve desk of a small library.', trying: 'Read the pickup date on a printed hold slip.', worked: 'They read the date aloud without asking anyone.', witness: 'The volunteer on the Thursday shift.' },
    name: 'A hold slip anyone can read',
    card: {
      claim: 'A volunteer can read the pickup date on a grayscale printout of a hold slip.',
      scenarios: [{ given: 'the sample hold slip printed in grayscale', when: 'a volunteer looks for the pickup date', then: 'they find it and read it correctly' }],
      refute: 'A patch that only changes the colours: the date is still marked by colour alone and is lost in grayscale.',
      inputs: ['A made-up sample hold slip, as text'],
      scope_not: ['Real patron data', 'The printing system of the library'],
      accept_if: 'The steward prints the new slip and later records whether the desk could read it.',
    },
    offers: [['ben-example', '/ballot build 30\nI have reworked slips like this one.'], ['omar-example', '/offer research']],
  },
  {
    n: 9002,
    by: 'omar-example',
    title: 'The opening hours are a picture',
    need: { who: 'People who use a screen reader.', trying: 'Find out when the community hall is open.', worked: 'The screen reader reads the hours of each day.', witness: 'A member of the hall who uses a screen reader.' },
    name: 'Opening hours a screen reader can read',
    card: {
      claim: 'A visitor with a screen reader can hear the opening hours of each day.',
      scenarios: [
        { given: 'the sample page with the hours', when: 'a screen reader reads it from the top', then: 'each day is read with its hours, in order' },
        { given: 'a day on which the hall is closed', when: 'the screen reader reaches it', then: 'it says closed and gives no hours' },
      ],
      refute: 'A picture with the text "opening hours" as its description: the hours themselves are still not read.',
      inputs: ['A made-up page with a picture of the hours, and the hours as text'],
      scope_not: ['The real page of any hall', 'A new design for the page'],
      accept_if: 'The steward shows the page to a member who uses a screen reader and records what they heard.',
    },
    offers: [['kim-example', '/ballot check 20\nI can listen to it with a screen reader.'], ['zoe-example', '/offer research']],
  },
  {
    n: 9003,
    by: 'zoe-example',
    title: 'Which form asks for a repair?',
    need: { who: 'Tenants who are new in the building.', trying: 'Ask for a repair in their home.', worked: 'They pick the right one of the five forms the first time.', witness: null },
    name: 'One page that names the right repair form',
    card: {
      claim: 'A new tenant can pick the right one of five repair forms from one page.',
      scenarios: [{ given: 'the five sample forms and the new page', when: 'a tenant with a leaking tap looks for the form', then: 'they pick the form for plumbing' }],
      refute: 'A list of the five form names with no word on when to use each: the tenant still guesses.',
      inputs: ['Five made-up repair forms, as text'],
      scope_not: ['Real tenants and addresses', 'Changes to the forms'],
      accept_if: 'The steward gives the page to two people who have not seen the forms and records which one they pick.',
    },
    offers: [['ivy-example', '/ballot build 25\nI can write the page once we know what each form is for.'], ['kim-example', '/offer check']],
  },
];

const config = (m) => ({
  repo: P.REPO,
  arbiter: P.ARBITER_LOGIN,
  roles: { stewards: [STEWARD], maintainers: [STEWARD] },
  rules: { first_round: { sealed: false, rehearsal: false } },
  as_of: at(m),
  built: at(m),
});

function build() {
  const issues = [];
  const comments = [];
  let m = 0;
  const say = (n, by, body) => comments.push(P.comment(9100000000 + comments.length + 1, n, { by, at: at((m += 1)), body }));
  for (const p of PROBLEMS) {
    issues.push(P.issue(p.n, { by: p.by, at: at((m += 1)), title: p.title, body: P.proposalBody(p.need), labels: ['proposal'], plus1: 2 }));
    say(p.n, STEWARD, P.admitBody(p.card, p.name));
  }
  for (const p of PROBLEMS) for (const [who, body] of p.offers) say(p.n, who, body);
  const end = m + 1;
  const out = R.reconcile([], issues, comments, config(end));
  // The arbiter's replies are on the issues too, as they would be.
  out.replies.forEach((r) => say(r.issue, P.ARBITER_LOGIN, r.body));
  const again = R.reconcile(out.ledger, issues, comments, config(m + 1));
  const board = { ...again.board, sample: true };
  return { ledger: again.ledger, issues, comments, board, minute: m + 1, at, config, text: JSON.stringify(board, null, 2) + '\n' };
}

if (require.main === module) {
  const { board, text } = build();
  fs.writeFileSync(FILE, text);
  console.log('Wrote ' + path.relative(process.cwd(), FILE) + ': ' + board.problems.map((p) => p.n + ' misses ' + p.missing.join(', ')).join('; ') + '.');
}

module.exports = { build, FILE };
