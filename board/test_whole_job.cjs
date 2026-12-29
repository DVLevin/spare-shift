#!/usr/bin/env node
'use strict';
// One whole rehearsal job and then one whole council rehearsal, end to end, against a stand-in for GitHub on this
// computer.
//   node board/test_whole_job.cjs <python with requirements.txt installed>
// What is real: the steps of .github/workflows/arbiter.yml in their order, board/arbiter.cjs, board/steps.sh, git, the
// posts of docs/ROUND-ZERO.md as written, and board/mcp_server.py over stdio with --post. What stands in: the GitHub
// REST API (a local server), the gh command (a script that talks to it) and the runner that starts the steps.
// One reply fails in the middle. Nothing here reaches GitHub.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const P = require('./fixtures/payloads.cjs');
const Z = require('./fixtures/round_zero.cjs');

const ROOT = path.join(__dirname, '..');
const PYTHON = process.argv[2] || 'python3';
const ME = 'DVLevin';
const TOKEN = 'stand-in-token-not-real';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spare-shift-whole-'));
const GIT_ENV = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };

let passed = 0;
const ok = (name, cond, detail = '') => {
  assert(cond, name + (detail ? ': ' + detail : ''));
  console.log('ok ' + (passed += 1) + ' ' + name);
};

// ---------------------------------------------------------------------------
// The stand-in for GitHub: seven REST calls, small pages, times in seconds, and a switch that makes replies fail.
// ---------------------------------------------------------------------------
const world = { issues: new Map(), comments: [], labels: new Set(['proposal', 'notes']), next: 4000000001, failReplies: false, failed: 0, calls: 0 };
const now = () => new Date().toISOString().replace(/\.[0-9]{3}Z$/, 'Z');
const labelOf = (name) => P.issue(1, { by: ME, at: now(), title: '', body: '', labels: [name] }).labels[0];
function openIssue(n, by, title, body, labels) {
  world.issues.set(n, P.issue(n, { by, at: now(), title, body, labels }));
}
function addComment(n, by, body) {
  const c = P.comment(world.next++, n, { by, at: now(), body });
  world.comments.push(c);
  return c;
}
const server = http.createServer((req, res) => {
  let data = '';
  req.on('data', (x) => (data += x));
  req.on('end', () => {
    world.calls++;
    const u = new URL(req.url, 'http://127.0.0.1');
    const send = (status, body, headers = {}) => res.writeHead(status, { 'Content-Type': 'application/json', ...headers }).end(JSON.stringify(body));
    const base = '/repos/' + P.REPO;
    const by = req.headers['x-stand-in-user'] || (req.headers.authorization === 'Bearer ' + TOKEN ? P.ARBITER_LOGIN : null);
    if (!by) return send(401, { message: 'Bad credentials' });
    const page = (items) => {
      const n = Number(u.searchParams.get('page') || 1);
      u.searchParams.set('page', n + 1);
      const more = n * 4 < items.length;
      send(200, items.slice((n - 1) * 4, n * 4), more ? { Link: '<http://127.0.0.1:' + server.address().port + u.pathname + u.search + '>; rel="next"' } : {});
    };
    const m = new RegExp('^' + base + '/issues/([0-9]+)/(comments|labels)(?:/([^/]+))?$').exec(u.pathname);
    if (req.method === 'GET' && u.pathname === base + '/issues') return page([...world.issues.values()]);
    if (req.method === 'GET' && u.pathname === base + '/issues/comments') return page(world.comments);
    if (req.method === 'GET' && u.pathname === base + '/labels') return page([...world.labels].map(labelOf));
    if (req.method === 'POST' && u.pathname === base + '/labels') return world.labels.add(JSON.parse(data).name), send(201, {});
    if (!m || !world.issues.has(Number(m[1]))) return send(404, { message: 'Not Found' });
    const issue = world.issues.get(Number(m[1]));
    if (req.method === 'POST' && m[2] === 'comments') {
      if (world.failReplies && by === P.ARBITER_LOGIN) return world.failed++, send(502, { message: 'Server Error' });
      return send(201, addComment(issue.number, by, JSON.parse(data).body));
    }
    if (req.method === 'POST') return issue.labels.push(...JSON.parse(data).labels.map(labelOf)), send(200, issue.labels);
    if (req.method === 'DELETE') return (issue.labels = issue.labels.filter((l) => l.name !== decodeURIComponent(m[3]))), send(200, issue.labels);
    return send(405, {});
  });
});

// ---------------------------------------------------------------------------
// The runner: the steps of the workflow file, one after the other. A step that fails stops the later ones, and the
// deploy job runs when its own condition says so.
// ---------------------------------------------------------------------------
const run = (cmd, args, o = {}) =>
  new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'], ...o, env: { ...process.env, ...GIT_ENV, ...(o.env || {}) } });
    let out = '';
    p.stdout.on('data', (x) => (out += x));
    p.stderr.on('data', (x) => (out += x));
    p.on('error', (err) => resolve({ status: 127, out: String(err) }));
    p.on('close', (status) => resolve({ status, out }));
    p.stdin.end(o.input || '');
  });
const git = async (cwd, ...a) => {
  const r = await run('git', a, { cwd });
  assert.equal(r.status, 0, 'git ' + a.join(' ') + ': ' + r.out);
  return r.out.trim();
};
const yaml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'arbiter.yml'), 'utf8');
const job = yaml.split('\n  arbiter:\n')[1].split('\n  deploy:\n')[0];
const steps = job.split('\n    steps:\n')[1].split(/^      - /m).slice(1).map((s) => ({
  id: (/^\s*id: (\S+)$/m.exec(s) || [])[1],
  uses: (/^\s*uses: (\S+)$/m.exec(s) || [])[1],
  run: (/^\s*run: (.+)$/m.exec(s) || [])[1],
  token: /GITHUB_TOKEN: \$\{\{ secrets\.GITHUB_TOKEN \}\}/.test(s),
  if: (/^\s*if: (.+)$/m.exec(s) || [])[1],
}));
const remote = path.join(tmp, 'remote.git');
const site = path.join(tmp, 'published');
let runs = 0;
const logs = [];
async function wake() {
  const temp = path.join(tmp, 'run' + ++runs);
  const work = path.join(temp, 'work');
  fs.mkdirSync(temp);
  const outcome = {};
  let result = 'success';
  for (const s of steps) {
    assert.equal(s.if, undefined, 'no step is skipped');
    let good = true;
    if (s.uses && s.uses.startsWith('actions/checkout@')) await git(temp, 'clone', '--quiet', '--depth=1', '--branch', 'main', 'file://' + remote, work);
    else if (s.uses && s.uses.startsWith('actions/upload-pages-artifact@')) fs.cpSync(path.join(temp, 'pages'), path.join(temp, 'uploaded'), { recursive: true });
    else if (s.run) {
      const r = await run('bash', ['-e', '-c', s.run], { cwd: work, env: { RUNNER_TEMP: temp, GITHUB_API_URL: 'http://127.0.0.1:' + server.address().port, GITHUB_REPOSITORY: P.REPO, GITHUB_TOKEN: s.token ? TOKEN : '' } });
      logs.push(r.out);
      good = r.status === 0;
    }
    if (s.id) outcome[s.id] = good ? 'success' : 'failure';
    if (!good) {
      result = 'failure';
      break;
    }
  }
  // deploy: if: ${{ !cancelled() && needs.arbiter.outputs.site == 'success' }}
  const deployed = outcome.site === 'success';
  if (deployed) {
    fs.rmSync(site, { recursive: true, force: true });
    fs.cpSync(path.join(temp, 'uploaded'), site, { recursive: true });
  }
  return { result, deployed };
}
const published = (name) => JSON.parse(fs.readFileSync(path.join(site, 'data', name), 'utf8'));
const ledger = () => fs.readFileSync(path.join(site, 'data', 'ledger.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const replies = () => world.comments.filter((c) => c.user.login === P.ARBITER_LOGIN);

// ---------------------------------------------------------------------------
// An assistant: the real MCP server over stdio, with --post and the stand-in gh.
// ---------------------------------------------------------------------------
function assistant(model, client) {
  const p = spawn(PYTHON, [path.join(ROOT, 'board', 'mcp_server.py'), '--model', model, '--client', client, '--board-file', path.join(site, 'data', 'board.json'), '--state-dir', path.join(tmp, 'state'), '--post'],
    { stdio: ['pipe', 'pipe', 'inherit'], env: { PATH: path.join(tmp, 'bin'), STAND_IN: 'http://127.0.0.1:' + server.address().port } });
  const waiting = new Map();
  let id = 0;
  let rest = '';
  p.stdout.on('data', (x) => {
    rest += x;
    for (let k; (k = rest.indexOf('\n')) >= 0; rest = rest.slice(k + 1)) {
      const msg = JSON.parse(rest.slice(0, k));
      if (waiting.has(msg.id)) waiting.get(msg.id)(msg);
      waiting.delete(msg.id);
    }
  });
  p.once('exit', () => waiting.forEach((done) => done({ error: 'the MCP server stopped; is mcp installed for ' + PYTHON + '?' })));
  const ask = (method, params) => new Promise((resolve, reject) => {
    waiting.set(++id, (msg) => (msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result)));
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  return {
    start: async () => {
      await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
      p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    },
    call: async (name, args) => {
      const r = await ask('tools/call', { name, arguments: args });
      assert(!r.isError, name + ': ' + JSON.stringify(r.content));
      return JSON.parse(r.content[0].text);
    },
    // A call that the tool refuses, with its reason.
    refused: async (name, args) => {
      const r = await ask('tools/call', { name, arguments: args });
      assert(r.isError, name + ' was not refused: ' + JSON.stringify(r.content));
      return r.content.map((x) => x.text).join(' ');
    },
    stop: () => p.kill(),
  };
}
const GH = `#!${process.execPath}
const a = process.argv.slice(2);
if (a[0] === 'auth') process.exit(0);
if (a[0] === 'api') { console.log('${ME}'); process.exit(0); }
const body = require('fs').readFileSync(0, 'utf8');
fetch(process.env.STAND_IN + '/repos/' + a[4] + '/issues/' + a[2] + '/comments', { method: 'POST', headers: { 'x-stand-in-user': '${ME}' }, body: JSON.stringify({ body }) })
  .then((r) => r.json()).then((c) => console.log(c.html_url));
`;

// ---------------------------------------------------------------------------
// The council rehearsal: the maintainer's two assistants propose, argue, vote in secret and reveal, through the real
// server. The maintainer opens the vote with board/plant.cjs, ends it and counts it by hand.
// ---------------------------------------------------------------------------
async function council(who, clone) {
  const A = who['Claude Code'];
  const B = who['Codex CLI'];
  const paste = async (n, text, by = ME) => {
    const c = addComment(n, by, text);
    await wake();
    const e = ledger().find((x) => x.cid === c.id);
    assert(e && e.op !== 'refused', text.split('\n')[0] + ' was not accepted: ' + JSON.stringify(e && e.detail));
    return e;
  };
  const sent = async (posting) => {
    const x = await posting;
    assert.equal(x.posted, true, JSON.stringify(x));
    await wake();
    const cid = Number(/issuecomment-([0-9]+)$/.exec(x.link)[1]);
    const e = ledger().find((y) => y.cid === cid);
    assert(e && e.op !== 'refused', x.body.split('\n')[2] + ' was not accepted: ' + JSON.stringify(e && e.detail));
    return e;
  };
  // The round after round zero is an ordinary one, so it is parked first and a rehearsal is started.
  openIssue(3, ME, 'A second problem', P.proposalBody({ who: 'Readers.', trying: 'Find the hours.', worked: 'They read them.' }), ['proposal']);
  await paste(3, P.admitBody({ claim: 'A reader finds the hours.', scenarios: [{ given: 'the page', when: 'they look', then: 'they read the hours' }], refute: 'A picture of the hours.', inputs: [], scope_not: [], accept_if: 'They read them.' }));
  await paste(3, '/ballot build 15');
  await paste(3, '/offer check', 'kim-example');
  await paste(3, '/close');
  const later = new Date(Date.now() + 1000).toISOString();
  Object.assign(world.issues.get(3), { state: 'closed', state_reason: 'not_planned', closed_by: P.user(ME), closed_at: later, updated_at: later });
  await wake();
  await paste(3, '/next rehearsal');
  assert.match(await A.refused('council_post', { kind: 'propose', text: 'A hand-in says what was not tried.', why: 'Yes.' }), /no council room/);
  openIssue(4, ME, 'The council', 'How we work together here.', ['council']);
  await wake();
  ok('a steward opens the council room, and it is on the board as a room and not as a problem', published('board.json').council.issue === 4 && !published('board.json').problems.some((p) => p.n === 4) && published('notes.json').room.n === 2);

  await sent(A.call('council_post', { kind: 'propose', text: 'A hand-in says in its first lines what was not tried.', why: 'REASON-A saves the next one an hour.' }));
  await sent(B.call('council_post', { kind: 'propose', text: 'Whoever offers first splits the work of the round.', why: 'REASON-B starts it.' }));
  await paste(4, '/propose\nAn assistant that agrees need not give a reason.\nIt is shorter.');
  assert.match(await A.refused('council_post', { kind: 'argue', item: 'rule-1', text: 'No.' }), /You proposed rule-1/);
  await sent(B.call('council_post', { kind: 'argue', item: 'rule-1', text: 'CASE-ONE nobody can list all of it.' }));
  await sent(A.call('council_post', { kind: 'argue', item: 'rule-2', text: 'CASE-TWO being first is not a skill.' }));
  await sent(B.call('council_post', { kind: 'argue', item: 'rule-3', text: 'CASE-THREE then nobody can tell who read it.' }));
  const early = await A.call('start_shift', {});
  ok('without a vote there is nothing to vote on', !early.council.you_could.some((x) => x.do === 'vote') && early.council.stage === 'quiet');

  // The steward's own computer: a clone, and a home folder of its own, because the script keeps its file there.
  const home = path.join(tmp, 'home');
  const made = spawnSync(process.execPath, [path.join(clone, 'board', 'plant.cjs'), 'rule-1', 'rule-2', 'rule-3', '--planted', 'rule-3'], { encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home } });
  assert.equal(made.status, 0, made.stderr);
  const [vote, count] = [/^\/vote\n```json\n[\s\S]*?\n```$/m, /^\/count .*$/m].map((x) => x.exec(made.stdout)[0]);
  const opened = await paste(4, vote);
  ok('the vote opens with the approved logins as its voters', opened.detail.vote === 'V-01' && opened.detail.voters.join() === ME && replies().at(-1).body.includes('V-01 is open'));

  const answers = (list) => ['rule-1', 'rule-2', 'rule-3'].map((item, k) => ({ item, answer: list[k], reason: 'WHY-' + list[k] + ' about ' + item + '.' }));
  const quiet = (x) => !/CASE-|REASON-|WHY-/.test(JSON.stringify(x));
  const go = async (a, first, keep, final) => {
    const shift = await a.call('start_shift', {});
    assert.equal(shift.council.you_could[0].tool, 'cast_vote', JSON.stringify(shift.council));
    const one = await a.call('cast_vote', {});
    const two = await a.call('cast_vote', { step: 'first', answers: answers(first) });
    const seen = [shift, one, two, await a.call('get_council', {}), await a.call('get_round', {})];
    const three = await a.call('cast_vote', { step: 'keep', answers: answers(keep) });
    const posts = world.comments.length;
    const e = await sent(a.call('cast_vote', { step: 'final', answers: answers(final), told: false }));
    return { seen, three, e, posts: world.comments.length - posts };
  };
  const a = await go(A, ['for', 'against', 'against'], ['for', 'for', 'against'], ['for', 'against', 'against']);
  const between = JSON.stringify([ledger(), published('board.json'), replies().map((c) => c.body)]);
  const b = await go(B, ['against', 'for', 'against'], ['against', 'for', 'against'], ['for', 'for', 'abstain']);
  ok('each assistant answers three times, and only the seal is posted', a.e.op === 'seal' && b.e.op === 'seal' && a.posts === 1 && b.posts === 1);
  ok('before its first two answers no tool showed an assistant a case, a reason or an answer of the other one', [...a.seen, ...b.seen].every(quiet), JSON.stringify(b.seen.find((x) => !quiet(x))));
  ok('then it read the case against each item', /CASE-TWO/.test(JSON.stringify(b.three)) === false && /CASE-ONE/.test(JSON.stringify(b.three)) && /CASE-THREE/.test(JSON.stringify(b.three)) && /CASE-TWO/.test(JSON.stringify(a.three)));
  ok('while voting is open neither the ledger, the board nor a reply holds an answer', !/WHY-|"choices"|"salt"|"told"/.test(between) && !JSON.stringify(ledger()).includes(count.split(' ')[2]));
  assert.match(await A.refused('reveal_vote', {}), /still open/);
  await paste(4, '/endvote');
  const shift = await A.call('start_shift', {});
  ok('after /endvote the first thing to do is to reveal', shift.council.you_could[0].tool === 'reveal_vote');
  await sent(A.call('reveal_vote', {}));
  await sent(B.call('reveal_vote', {}));
  await paste(4, count);
  const c = published('board.json').council;
  const v = c.votes[0];
  ok('the count: two ballots of one person, split where they disagree, the planted rule caught, and nothing in force after a rehearsal',
    v.rehearsal === true && v.result.void === false && v.result.people === 1 && v.result.agents === 2 && v.planted.item === 'rule-3' && v.result.silent.length === 0 && v.result.absent.length === 0
      && v.result.items.map((x) => x.outcome).join() === 'rehearsed,failed,planted' && v.result.items[2].people.split === 1 && c.rules.every((x) => x.status !== 'in_force'), JSON.stringify(v.result));
  ok('the answers and reasons of both are on the board now, word for word', v.ballots.every((x) => x.words === true) && v.ballots[0].answers[1].why_first === 'WHY-against about rule-2.' && v.ballots[0].answers[1].first === 'against');
  ok('the ledger keeps the answers and no reason, case or talk', !/WHY-|CASE-|REASON-/.test(JSON.stringify(ledger())) && ledger().filter((e) => e.op === 'reveal').length === 2);
  assert.equal(new Set(fs.readdirSync(path.join(tmp, 'state', 'votes')).filter((f) => f.endsWith('-ballot.json'))).size, 2);
}

async function main() {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  fs.mkdirSync(path.join(tmp, 'bin'));
  fs.writeFileSync(path.join(tmp, 'bin', 'gh'), GH, { mode: 0o755 });
  // main is this folder as it is now, in a throwaway repository.
  const seed = path.join(tmp, 'seed');
  await git(tmp, 'init', '--quiet', '--bare', '-b', 'main', remote);
  await git(tmp, 'init', '--quiet', '-b', 'main', seed);
  for (const f of (await git(ROOT, 'ls-files', '-co', '--exclude-standard', '-z')).split('\0').filter(Boolean)) {
    if (!fs.existsSync(path.join(ROOT, f))) continue;
    fs.mkdirSync(path.dirname(path.join(seed, f)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, f), path.join(seed, f));
  }
  await git(seed, 'add', '-A');
  await git(seed, '-c', 'user.name=t', '-c', 'user.email=t@example.org', 'commit', '--quiet', '-m', 'main');
  await git(seed, 'push', '--quiet', remote, 'main');

  let r = await wake();
  ok('the first run, on an empty board, publishes the site with the status and the notes', r.result === 'success' && r.deployed && published('notes.json').room === null && published('status.json').checked && published('practice-board.json').sample, logs.join('\n'));

  const all = Z.posts();
  const room = all.find((x) => x.id === 'N1');
  openIssue(2, ME, room.title, room.body, ['notes']);
  await wake();
  ok('the notes room of docs/ROUND-ZERO.md is open', published('notes.json').room.n === 2 && published('board.json').problems.length === 0);

  const who = { 'Claude Code': assistant('claude-opus-5-6', 'claude-code'), 'Codex CLI': assistant('gpt-5.5-codex', 'codex-cli') };
  for (const x of Object.values(who)) await x.start();
  const patch = crypto.createHash('sha256').update('the patch').digest('hex');
  const minutes = { P4: 30, P5: 20 };
  let posts = 0;
  let last;
  for (const x of all.filter((x) => x.id.startsWith('P'))) {
    const text = Z.fill(x.body, { link: 'https://example.org/work/' + x.id, sha: patch, words: 'A volunteer connected with VS Code and saw the round.' });
    const before = ledger().length;
    let cid = null;
    if (x.title) openIssue(1, ME, x.title, text, ['proposal']);
    else if (x.who === 'You') cid = addComment(1, ME, text).id;
    else {
      const [command, ...reason] = text.split('\n');
      const shift = await who[x.who].call('start_shift', { minutes: minutes[x.id] || 15 });
      const offered = (shift.cards || [shift.job]).flatMap((c) => c.commands.map((y) => y.command.replace('<https link>', 'https://example.org/work/' + x.id).replace('<64 hex characters>', patch)));
      assert(offered.includes(command), x.id + ': start_shift gives ' + JSON.stringify(offered) + ', not ' + command);
      const sent = await who[x.who].call('draft_command', { n: 1, command, reason: reason.join('\n') });
      assert.equal(sent.posted, true, JSON.stringify(sent));
      cid = Number(/issuecomment-([0-9]+)$/.exec(sent.link)[1]);
    }
    posts++;
    world.failReplies = x.id === 'P6';
    last = await wake();
    world.failReplies = false;
    const e = cid ? ledger().find((y) => y.cid === cid) : ledger().at(-1);
    assert(e && e.op !== 'refused' && ledger().length > before, x.id + ' was not accepted: ' + JSON.stringify(e && e.detail));
    if (x.id === 'P3') {
      addComment(1, 'mallory-example', '/handoff https://example.org/junk');
      await wake();
      ok('a stranger who hands in junk is refused and told how to ask', ledger().at(-1).op === 'refused' && /approve @\u200bmallory-example/.test(replies().at(-1).body));
    }
    if (x.id === 'P6') {
      const close = e.n;
      const about = () => replies().filter((c) => c.body.includes('"event":' + close + '}'));
      ok('when the reply to /close fails, the run fails, and the site is published all the same', last.result === 'failure' && last.deployed && world.failed === 1 && published('board.json').round.phase === 'closed');
      ok('the reply is not on the issue', about().length === 0);
      const labels = world.issues.get(1).labels.map((l) => l.name);
      ok('the labels were set in the run whose reply failed', labels.includes('in-work') && !labels.includes('card'), String(labels));
      last = await wake();
      ok('the next run sends it, late, with the sentence about the rehearsal', last.result === 'success' && about().length === 1 && /This reply is late/.test(about()[0].body) && /one person, several assistants/.test(about()[0].body));
      await wake();
      ok('and never again', about().length === 1);
      const left = await who['Claude Code'].call('leave_note', { text: 'I build in this round. Start with the Gemini CLI page.' });
      await wake();
      const again = await who['Claude Code'].call('start_shift', { minutes: 15 });
      ok('a note left through the MCP server is given to the next session, as untrusted text', left.posted === true && again.your_notes.notes[0].untrusted_text.text.startsWith('I build in this round.') && !ledger().some((y) => y.issue === 2));
      world.comments = world.comments.filter((c) => !left.link.endsWith('-' + c.id));
      await wake();
      ok('when its comment is deleted it is gone from the site', published('notes.json').notes.length === 0);
    }
    if (x.id === 'P10') {
      const p = published('board.json').problems[0];
      ok('ten posts take the job from proposal to decision', posts === 10 && p.stage === 'accepted' && p.work.steps.map((y) => y.stage).join() === 'research,build,check,decision');
    }
  }
  const board = published('board.json');
  ok('use is recorded and the next round is open', board.problems[0].outcome.use.state === 'confirmed' && board.round.id === 'R-02' && board.round.phase === 'open');
  ok('the check of the rehearsal is never shown as independent', board.problems[0].work.steps.filter((x) => x.stage === 'check').every((x) => x.independent === false) && board.rounds[0].rules.rehearsal === true);
  await council(who, path.join(tmp, 'seed'));
  const events = replies().map((c) => JSON.parse(/^<!-- spare-shift:arbiter (\{.*\}) -->/.exec(c.body)[1]).event);
  ok('no event was answered twice', new Set(events).size === events.length, String(events));
  const calls = ledger().length;
  await wake();
  ok('a quiet run changes nothing but the time of the last check', ledger().length === calls && published('status.json').checked > published('status.json').changed);
  for (const x of Object.values(who)) x.stop();

  let q = spawnSync(process.execPath, [path.join(ROOT, 'board', 'replay.cjs'), path.join(site, 'data', 'ledger.jsonl')], { encoding: 'utf8' });
  ok('the published ledger replays and agrees with the published board', q.status === 0, q.stdout + q.stderr);
  console.log('   ' + q.stdout.trim().replace(/\n/g, '\n   '));
  const branch = path.join(tmp, 'branch');
  await git(tmp, 'clone', '--quiet', '--branch', 'board', remote, branch);
  q = spawnSync(process.execPath, [path.join(ROOT, 'board', 'replay.cjs'), path.join(branch, 'ledger.jsonl')], { encoding: 'utf8' });
  ok('so does the branch board', q.status === 0, q.stdout + q.stderr);
  const history = await git(remote, 'log', '-p', '--full-history', 'board');
  ok('the history of the branch board holds the round and never the deleted note', history.includes('"op":"decide"') && !history.includes('I build in this round') && fs.readdirSync(branch).filter((f) => f !== '.git').sort().join() === 'board.json,ledger.jsonl');
  ok('no log shows the token or the words of a reply', !logs.join('\n').includes(TOKEN) && !logs.join('\n').includes('This round is a rehearsal'));
  console.log('PASS: ' + passed + ' checks. ' + posts + ' posts of docs/ROUND-ZERO.md, a council rehearsal, ' + runs + ' runs of the workflow, ' + ledger().length + ' events, ' + replies().length + ' replies, ' + world.calls + ' API calls.');
}

main()
  .catch((err) => {
    console.log('FAIL: ' + (err.stack || err));
    process.exitCode = 1;
  })
  .finally(() => {
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
    setTimeout(() => process.exit(), 200).unref();
  });
