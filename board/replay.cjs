#!/usr/bin/env node
'use strict';
// Rebuild the board from its ledger and compare it with board.json.
// Usage: node board/replay.cjs ledger.jsonl [board.json]
// With one argument it reads board.json beside the ledger. Exits 1 on any difference.
const fs = require('node:fs');
const path = require('node:path');
const E = require('../workbench/engine.cjs');
const R = require('./reconcile.cjs');

function readLedger(file) {
  const text = fs.readFileSync(file, 'utf8');
  return text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line, k) => {
      try {
        return JSON.parse(line);
      } catch {
        throw new Error('Line ' + (k + 1) + ' of the ledger is not valid JSON.');
      }
    });
}

function main(argv) {
  if (argv.length < 1 || argv.length > 2) {
    console.error('Usage: node board/replay.cjs ledger.jsonl [board.json]');
    return 2;
  }
  const ledgerFile = path.resolve(argv[0]);
  const boardFile = path.resolve(argv[1] || path.join(path.dirname(ledgerFile), 'board.json'));
  const ledger = readLedger(ledgerFile);
  const board = JSON.parse(fs.readFileSync(boardFile, 'utf8'));
  const diffs = [];
  let core;
  try {
    core = R.replayCore(ledger, board);
  } catch (err) {
    console.log(err.code === 'RULES_VERSION' ? err.message : 'The ledger does not replay. ' + err.message);
    return 1;
  }
  const same = (a, b) => E.canonical(a) === E.canonical(b);
  const byN = new Map(board.problems.map((p) => [p.n, p]));
  for (const mine of core.problems) {
    const theirs = R.coreOf(byN.get(mine.n));
    for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) if (!same(mine[k], theirs[k])) diffs.push('problem ' + mine.n + ': ' + k + ' differs');
  }
  for (const n of byN.keys()) if (!core.problems.some((p) => p.n === n)) diffs.push('problem ' + n + ': on board.json but not in the ledger');
  for (const n of core.hidden) diffs.push('problem ' + n + ': in the ledger but not on board.json');
  for (const k of ['id', 'phase', 'rules', 'opened', 'job']) if (!same(core.round[k], board.round[k])) diffs.push('round: ' + k + ' differs');
  if (!same(ledger.slice(-board.events.length), board.events)) diffs.push('events: the tail of board.json differs from the ledger');
  if (board.counts && board.counts.events !== ledger.length) diffs.push('counts: board.json counts ' + board.counts.events + ' events, the ledger holds ' + ledger.length);
  const refusals = ledger.filter((e) => e.op === 'refused').length;
  console.log(ledger.length + ' events replayed, ' + refusals + ' refusal' + (refusals === 1 ? '' : 's') + ' refused again, ' + core.problems.length + ' problems rebuilt.');
  if (diffs.length) {
    diffs.forEach((d) => console.log('DIFFERENT ' + d));
    return 1;
  }
  console.log('The rebuilt problems, round and events agree with board.json.');
  return 0;
}

if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
module.exports = { main, readLedger };
