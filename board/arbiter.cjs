#!/usr/bin/env node
'use strict';
// The thin runner around board/reconcile.cjs. The only file of the board that talks to the network,
// and only to the GitHub REST API of this repository, with the workflow's token from the environment.
//   node board/arbiter.cjs reconcile --board <dir> --out <dir>
//   node board/arbiter.cjs apply --out <dir>
// It never prints the token, an issue body or a comment body.
const fs = require('node:fs');
const path = require('node:path');
const E = require('../workbench/engine.cjs');
const R = require('./reconcile.cjs');

const LABELS = {
  proposal: ['0e8a16', 'A proposal: who is stuck and what would help.'],
  card: ['1d76db', 'A steward froze a shift card for this problem.'],
  'in-work': ['fbca04', 'This problem is the job of the round.'],
  accepted: ['5319e7', 'The work was checked and accepted.'],
  declined: ['b60205', 'The work was checked and declined.'],
  parked: ['c5def5', 'The job stopped; stopping is a valid outcome.'],
};

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

function loadConfig(dir, now) {
  const base = readJson(path.join(dir, 'config.json'));
  return {
    ...base,
    roles: readJson(path.join(dir, 'roles.json')),
    rules: readJson(path.join(dir, 'rules.json')),
    blocked: fs.existsSync(path.join(dir, 'blocked.json')) ? readJson(path.join(dir, 'blocked.json')).logins : [],
    as_of: new Date(now).toISOString(),
    built: new Date(now).toISOString(),
  };
}

function readLedger(file) {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line));
}

const toJsonl = (events) => events.map((e) => JSON.stringify(e)).join('\n') + (events.length ? '\n' : '');

// ---------------------------------------------------------------------------
// GitHub REST
// ---------------------------------------------------------------------------
function client(env, fetchFn) {
  const base = (env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, '');
  const token = env.GITHUB_TOKEN || '';
  const call = async (method, url, body) => {
    const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'spare-shift-arbiter' };
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const full = url.startsWith('https://') || url.startsWith('http://') ? url : base + url;
    const res = await fetchFn(full, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!res.ok) {
      const err = new Error('GitHub answered ' + res.status + ' to ' + method + ' ' + new URL(full).pathname + '.');
      err.status = res.status;
      // GitHub asks to slow down: too many calls, in one way or another.
      err.slow = res.status === 429 || (res.status === 403 && (Boolean(res.headers.get('retry-after')) || res.headers.get('x-ratelimit-remaining') === '0'));
      throw err;
    }
    return res;
  };
  // Every page, following the Link header.
  const list = async (url) => {
    const all = [];
    let next = url;
    for (let page = 0; next; page++) {
      if (page >= 200) throw new Error('More than 200 pages from ' + url + '; stopping.');
      const res = await call('GET', next);
      all.push(...(await res.json()));
      const link = res.headers.get('link') || '';
      const m = /<([^>]+)>;\s*rel="next"/.exec(link);
      next = m ? m[1] : null;
    }
    return all;
  };
  return { call, list };
}

function checkRepo(config, env) {
  if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(config.repo)) throw new Error('board/config.json names no repository.');
  // A copy of this repository runs its own board, or none: it never writes to the board named in config.json.
  if (env.GITHUB_REPOSITORY && env.GITHUB_REPOSITORY.toLowerCase() !== config.repo.toLowerCase()) {
    throw new Error('This board belongs to ' + config.repo + ', and this run is in ' + env.GITHUB_REPOSITORY + '. Change board/config.json to run a board of your own.');
  }
}

// ---------------------------------------------------------------------------
// reconcile: read GitHub and the board branch, write the next ledger and board.json into the board folder, and
// into the out folder the actions to take and the two files made for the site alone, status.json and notes.json.
// Those two never go to the branch board: steps.sh save takes only the ledger and board.json.
// ---------------------------------------------------------------------------
const withoutClock = (b) => {
  const c = { ...b };
  delete c.as_of;
  delete c.built;
  return c;
};

async function reconcileCmd({ boardDir, outDir, env = process.env, fetchFn = globalThis.fetch, now = Date.now(), configDir = __dirname, log = console.log }) {
  const config = loadConfig(configDir, now);
  checkRepo(config, env);
  const gh = client(env, fetchFn);
  const issues = await gh.list('/repos/' + config.repo + '/issues?state=all&per_page=100&sort=created&direction=asc');
  const comments = await gh.list('/repos/' + config.repo + '/issues/comments?per_page=100&sort=created&direction=asc');
  const ledgerFile = path.join(boardDir, 'ledger.jsonl');
  const boardFile = path.join(boardDir, 'board.json');
  const before = readLedger(ledgerFile);
  const out = R.reconcile(before, issues, comments, config);
  // The ledger only grows.
  before.forEach((e, k) => {
    if (E.canonical(e) !== E.canonical(out.ledger[k])) throw new Error('The ledger would change at event ' + (k + 1) + '; stopping.');
  });
  let changed = false;
  if (!fs.existsSync(ledgerFile) || out.ledger.length !== before.length) {
    fs.writeFileSync(ledgerFile, toJsonl(out.ledger));
    changed = true;
  }
  const old = fs.existsSync(boardFile) ? readJson(boardFile) : null;
  if (!old || E.canonical(withoutClock(old)) !== E.canonical(withoutClock(out.board))) {
    fs.writeFileSync(boardFile, JSON.stringify(out.board, null, 2) + '\n');
    changed = true;
  }
  fs.mkdirSync(outDir, { recursive: true });
  const write = (name, value) => fs.writeFileSync(path.join(outDir, name), JSON.stringify(value, null, 2) + '\n');
  write('replies.json', out.replies);
  write('labels.json', out.labels);
  write('notes.json', out.notes);
  // When this run looked, and when the board last changed: board.json is written only on a change.
  const status = { schema: 1, checked: config.as_of, changed: readJson(boardFile).as_of || null };
  write('status.json', status);
  log(
    'Read ' + issues.length + ' issues and ' + comments.length + ' comments. Ledger: ' + out.ledger.length + ' events (' + (out.ledger.length - before.length) + ' new). ' +
      'Replies: ' + out.replies.length + (out.waiting ? ' (' + out.waiting + ' more wait for the next run)' : '') + '. Label changes: ' + out.labels.length + '. ' +
      (changed ? 'The board changed.' : 'No change.')
  );
  return { changed, status, out };
}

// ---------------------------------------------------------------------------
// apply: post the replies and set the labels that reconcile wrote. Runs after the ledger is saved and the site is
// uploaded, so a failure here never handles a comment twice and never holds up the site. One failure does not stop
// the others. The command still fails at the end, so somebody sees it, and the next run sends what is missing.
// ---------------------------------------------------------------------------
async function applyCmd({ outDir, env = process.env, fetchFn = globalThis.fetch, configDir = __dirname, log = console.log }) {
  const config = loadConfig(configDir, Date.now());
  checkRepo(config, env);
  const gh = client(env, fetchFn);
  const repo = '/repos/' + config.repo;
  const replies = readJson(path.join(outDir, 'replies.json'));
  const labels = readJson(path.join(outDir, 'labels.json'));
  const failed = [];
  let slow = false;
  // The error names the call and GitHub's answer, never the words of a reply.
  const attempt = async (what, fn) => {
    if (slow) return failed.push(what + ': not tried, GitHub asked to slow down') && false;
    try {
      await fn();
      return true;
    } catch (err) {
      slow = err.slow === true;
      failed.push(what + ': ' + err.message);
      return false;
    }
  };
  let posted = 0;
  for (const r of replies) {
    const n = Number(r.issue);
    if (await attempt('reply to event ' + Number(r.event) + ' on issue ' + n, () => gh.call('POST', repo + '/issues/' + n + '/comments', { body: r.body }))) posted++;
  }
  const needed = [...new Set(labels.flatMap((l) => l.add))].filter((name) => LABELS[name]);
  if (needed.length) {
    await attempt('labels of the repository', async () => {
      const have = new Set((await gh.list(repo + '/labels?per_page=100')).map((l) => l.name));
      for (const name of needed) if (!have.has(name)) await gh.call('POST', repo + '/labels', { name, color: LABELS[name][0], description: LABELS[name][1] });
    });
  }
  let set = 0;
  for (const l of labels) {
    const n = Number(l.issue);
    const add = l.add.filter((x) => LABELS[x]);
    const ok = await attempt('labels of issue ' + n, async () => {
      if (add.length) await gh.call('POST', repo + '/issues/' + n + '/labels', { labels: add });
      for (const name of l.remove.filter((x) => LABELS[x])) {
        try {
          await gh.call('DELETE', repo + '/issues/' + n + '/labels/' + encodeURIComponent(name));
        } catch (err) {
          if (err.status !== 404) throw err;
        }
      }
    });
    if (ok) set++;
  }
  log('Posted ' + posted + ' of ' + replies.length + ' replies. Set labels on ' + set + ' of ' + labels.length + ' issues.');
  if (failed.length) {
    throw new Error((replies.length - posted) + ' of ' + replies.length + ' replies and labels of ' + (labels.length - set) + ' issues did not go through. The next run tries again.\n' + failed.join('\n'));
  }
}

function arg(argv, name) {
  const k = argv.indexOf(name);
  if (k < 0 || k + 1 >= argv.length) throw new Error('Missing ' + name + '.');
  return path.resolve(argv[k + 1]);
}

async function main(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === 'reconcile') await reconcileCmd({ boardDir: arg(rest, '--board'), outDir: arg(rest, '--out') });
  else if (cmd === 'apply') await applyCmd({ outDir: arg(rest, '--out') });
  else throw new Error('Usage: arbiter.cjs reconcile --board <dir> --out <dir> | apply --out <dir>');
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}

module.exports = { reconcileCmd, applyCmd, loadConfig, client, LABELS };
