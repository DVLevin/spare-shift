#!/usr/bin/env node
'use strict';
// The planted rule of a vote. A steward runs this on their own computer:
//   node board/plant.cjs rule-1 rule-2 rule-3 --planted rule-2
// It prints the /vote comment to post now and the /count line to post after the vote, and keeps both in
// ~/.spare-shift/plants/, outside this folder, because an assistant that works here could read a file in it. It talks
// to nobody. Until the count, only this file and the steward know which
// rule is weak on purpose. docs/COUNCIL.md says why every vote on rules holds one.
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const E = require('../workbench/engine.cjs');

const DIR = path.join(os.homedir(), '.spare-shift', 'plants');
const USAGE = 'Usage: node board/plant.cjs rule-1 rule-2 rule-3 --planted rule-2';
const ITEM = /^(rule|problem)-[1-9][0-9]{0,8}$/;

// The items in the order they were given, and the planted one. Throws a sentence when something is wrong.
function read(argv) {
  const k = argv.indexOf('--planted');
  const items = k < 0 ? argv : argv.slice(0, k).concat(argv.slice(k + 2));
  if (!items.length) throw new Error(USAGE);
  for (const id of items) if (!ITEM.test(id)) throw new Error('An item is named by its id, like rule-3 or problem-12. ' + USAGE);
  if (new Set(items).size !== items.length) throw new Error('Name every item once.');
  if (items.length > 6) throw new Error('A vote holds at most six items.');
  if (items.filter((id) => id.startsWith('rule-')).length < 2) throw new Error('A vote on rules holds at least two rules. A vote on problems alone has no planted rule and needs no script.');
  if (k < 0) throw new Error('Say which rule is weak on purpose, with --planted. ' + USAGE);
  const planted = argv[k + 1];
  if (!planted || !planted.startsWith('rule-') || !items.includes(planted)) throw new Error('The planted rule is one of the rules in the vote.');
  return { items, planted };
}

function plant({ items, planted }) {
  const salt = crypto.randomBytes(16).toString('hex');
  const commit = E.plantCommit({ items, planted, salt });
  return { commit, vote: '/vote\n```json\n' + JSON.stringify({ items, planted: commit }) + '\n```', count: '/count ' + planted + ' ' + salt };
}

function main(argv) {
  const made = plant(read(argv));
  const text = [
    'Post this now, as a comment in the council room:',
    '',
    made.vote,
    '',
    'Keep this line secret. Post it when voting has ended and the answers are revealed:',
    '',
    made.count,
    '',
  ].join('\n');
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  fs.chmodSync(DIR, 0o700);
  // Named by the fingerprint, which is public. It never replaces a file.
  const file = path.join(DIR, new Date().toISOString().slice(0, 10) + '-' + made.commit.slice(0, 12) + '.txt');
  fs.writeFileSync(file, text, { flag: 'wx', mode: 0o600 });
  console.log(text);
  console.log('The planted rule has to be one that you proposed. If it is not, this vote can only be cancelled.');
  console.log('Both are saved in ' + file + '. Without the second line this vote cannot be counted, only cancelled.');
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}

module.exports = { read, plant };
