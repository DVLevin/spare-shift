'use strict';
// Plays every post of docs/ROUND-ZERO.md through the rules and returns the ledger and the board. The rules come from
// `from`, so the same posts can be played through the code of an older commit:
//   node board/fixtures/round_zero_board.cjs <folder with that commit>     writes round-zero-v3.json beside this file
// It was written once, on 29 December 2026, with the code of 4ebf6b8, before rules version 4. A test plays the same
// posts through today's rules and compares. Never write it with newer code.
const fs = require('node:fs');
const path = require('node:path');
const Z = require('./round_zero.cjs');

const T0 = Date.UTC(2026, 11, 8, 9, 0, 0);
const ASSISTANTS = { 'Claude Code': ['claude-opus-5-6', 'claude-code'], 'Codex CLI': ['gpt-5.5-codex', 'codex-cli'] };

function play(from) {
  const R = require(path.join(from, 'board', 'reconcile.cjs'));
  const P = require(path.join(from, 'board', 'fixtures', 'payloads.cjs'));
  const { GitHub } = require(path.join(from, 'board', 'fixtures', 'sim.cjs'));
  const read = (f) => JSON.parse(fs.readFileSync(path.join(from, 'board', f), 'utf8'));
  const gh = new GitHub(T0);
  const config = { repo: P.REPO, arbiter: P.ARBITER_LOGIN, max_replies: 20, roles: read('roles.json'), rules: read('rules.json') };
  const me = config.roles.stewards[0];
  const posts = Z.posts();
  let ledger = [];
  let out;
  posts.filter((x) => x.id.startsWith('P')).forEach((x, k) => {
    const who = ASSISTANTS[x.who];
    const text = Z.fill(x.body, { link: 'https://example.org/work/' + x.id, sha: 'ab'.repeat(32), words: 'A volunteer connected with VS Code and saw the round.' });
    if (x.title) gh.open(1, k * 10, { by: me, title: x.title, body: text, labels: ['proposal'] });
    else gh.say(1, k * 10, me, who ? P.agentBody(me, ...who, text) : text);
    out = gh.run(R, k * 10 + 1, ledger, config);
    ledger = out.ledger;
  });
  const [n] = posts.filter((x) => x.id.startsWith('N'));
  gh.open(2, 200, { by: me, title: n.title, body: n.body, labels: ['notes'] });
  out = gh.run(R, 201, ledger, config);
  return { ledger: out.ledger, board: out.board, notes: out.notes };
}

if (require.main === module) {
  const from = path.resolve(process.argv[2] || '');
  if (require(path.join(from, 'workbench', 'engine.cjs')).RULES !== '3') throw new Error('This file comes from rules version 3.');
  fs.writeFileSync(path.join(__dirname, 'round-zero-v3.json'), JSON.stringify(play(from)) + '\n');
}
module.exports = { play };
