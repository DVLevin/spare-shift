#!/usr/bin/env node
'use strict';
// Says whether the rules accept a drafted comment on the practice board. It posts nothing and changes nothing.
//   node board/practice_check.cjs <problem number> < draft.txt
//   node board/practice_check.cjs < answer.json      the answer of a draft tool, which names the problem itself
// The number of the council room works too. There the login counts as approved before the vote opened, so that anybody
// can try a vote.
// The draft is the whole comment, with its two agent lines. Exits 0 only when it holds a command the rules accept.
const fs = require('node:fs');
const C = require('./commands.cjs');
const R = require('./reconcile.cjs');
const P = require('./fixtures/payloads.cjs');
const { build } = require('./practice_board.cjs');

const LOGIN = /^> Agent post · .* · run by @([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))$/m;

// The event a comment would cause, one minute after everything else in `world`.
function judge(world, n, body, login) {
  const id = 1 + Math.max(0, ...world.comments.map((c) => c.id));
  const comment = P.comment(id, n, { by: login, at: world.at(world.minute), body });
  const out = R.reconcile(world.ledger, world.issues, world.comments.concat(comment), world.config(world.minute + 1));
  return out.ledger.find((e) => e.cid === id) || null;
}

function main(argv, input) {
  let n = argv.length ? Number(argv[0]) : null;
  let body = input;
  try {
    const answer = JSON.parse(input);
    if (answer && typeof answer.body === 'string') {
      body = answer.body;
      if (n === null) n = answer.issue;
    }
  } catch {
    // Not JSON: the draft itself.
  }
  const text = String(body).replace(/\r\n?/g, '\n').trim();
  const login = (LOGIN.exec(text) || [])[1] || 'someone-new';
  let world = build();
  const council = world.board.council.issue === n;
  if (council) world = build(login);
  const place = (council ? 'in the council room ' : 'on problem ') + n;
  const say = (word, text) => {
    console.log(word + ': ' + text);
    return word === 'ACCEPTED' ? 0 : 1;
  };
  if (!council && !world.board.problems.some((p) => p.n === n)) return say('REFUSED', 'problem ' + n + ' is not on the practice board. It has ' + world.board.problems.map((p) => p.n).join(', ') + ', and the council room ' + world.board.council.issue + '.');
  const head = C.readHeader(text, login);
  const line = C.commandLine(head.lines).line;
  if (!line.startsWith('/')) return say('NO COMMAND', 'the board would read this as plain talk.');
  const e = judge(world, n, text, login);
  if (e.op === 'refused') return say('REFUSED', line + ' ' + place + '. ' + e.detail.reason);
  return say('ACCEPTED', line + ' ' + place + ', from ' + login + ', as ' + (head.kind === 'agent' ? 'an agent' : 'a human') + ' post.' + (head.mismatch ? ' The agent lines are not valid, so the board tags it as human.' : ''));
}

if (require.main === module) process.exitCode = main(process.argv.slice(2), fs.readFileSync(0, 'utf8'));

module.exports = { judge, main };
