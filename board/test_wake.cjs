'use strict';
// Phase 3 tests: one named test per scenario of .planning/phases/03-wake/PLAN.md that this side of the board
// carries. board/test_board.cjs runs them with its own helpers, so `npm test` runs everything.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

module.exports = (h) => {
  const { test, T0, MIN, STEWARD, A1, card, config, rehearsal, NEED, E, R, P, GitHub, replay, replays, writeJsonl } = h;
  const fixture = (name) => path.join(__dirname, 'fixtures', name);
  const lines = (file) => fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const as = (login, model, client, text) => P.agentBody(login, model, client, text);
  const by = (out, cid) => out.ledger.find((e) => e.cid === cid);
  const why = (out, cid) => (by(out, cid).op === 'refused' ? by(out, cid).detail.reason : 'accepted as ' + by(out, cid).op);
  const problem = (out, n) => out.board.problems.find((p) => p.n === n);

  // A round that is closed on problem 1, with the job at research. ivy runs two assistants; kim is somebody else.
  const ivyA = (text) => as('ivy-example', 'claude-fable-5-2', 'claude-code', text);
  const ivyB = (text) => as('ivy-example', 'gpt-6', 'codex', text);
  function jobAt(gh, o = {}) {
    gh.open(1, 0, { by: o.proposer || 'ana-example', title: 'A hold slip nobody can read', body: P.proposalBody(NEED), labels: ['proposal'] });
    gh.say(1, 1, STEWARD, P.admitBody(card()));
    gh.say(1, 2, 'ivy-example', ivyA('/ballot build 15'));
    gh.say(1, 3, o.counted ? 'kim-example' : 'ivy-example', o.counted ? '/offer check' : ivyB('/offer check'));
    for (const who of o.approve || []) gh.say(1, 3.5, STEWARD, '/approve @' + who);
    gh.say(1, 4, STEWARD, '/close');
  }

  // -------------------------------------------------------------------------
  // 3.1 Rules version 3
  // -------------------------------------------------------------------------
  test('3.1 in a rehearsal round, /claim, /handoff and /check from a login the steward has not approved are refused, with how to ask', () => {
    const gh = new GitHub(T0);
    jobAt(gh, { approve: ['ivy-example'] });
    const ids = [
      gh.say(1, 5, 'mallory-example', '/claim 60'),
      gh.say(1, 6, 'mallory-example', '/handoff https://example.org/junk'),
      gh.say(1, 7, 'mallory-example', '/check pass'),
    ];
    const mine = gh.say(1, 8, 'ivy-example', ivyA('/handoff https://example.org/notes/1'));
    const out = gh.run(R, 10, [], rehearsal());
    for (const id of ids) {
      assert.match(why(out, id), /steward approves who works/);
      assert.match(why(out, id), /\/approve @mallory-example/);
    }
    assert.equal(why(out, mine), 'accepted as handoff', 'one approval covers every assistant of that login');
    replays(out);
  });

  test('3.1 an approved login hands in research, a patch and a check with no claim before them; a claim stays available', () => {
    for (const [cfg, counted] of [[rehearsal(), false], [config(), true]]) {
      const gh = new GitHub(T0);
      jobAt(gh, { counted, approve: counted ? ['ivy-example', 'kim-example'] : ['ivy-example'] });
      const research = gh.say(1, 5, 'ivy-example', ivyA('/handoff https://example.org/notes/1'));
      const claim = gh.say(1, 6, 'ivy-example', ivyA('/claim 10'));
      const build = gh.say(1, 40, 'ivy-example', ivyA('/handoff https://example.org/patches/1 sha256:' + A1));
      const check = gh.say(1, 41, counted ? 'kim-example' : 'ivy-example', counted ? '/check pass sha256:' + A1 : ivyB('/check pass sha256:' + A1));
      const out = gh.run(R, 50, [], cfg);
      assert.deepEqual([research, claim, build, check].map((id) => why(out, id)), ['accepted as handoff', 'accepted as claim', 'accepted as handoff', 'accepted as handoff'], 'also after a claim that ran out');
      const p = problem(out, 1);
      assert.equal(p.stage, 'decision');
      assert.deepEqual(p.work.steps.map((x) => [x.stage, x.who]), [['research', 'ivy-example'], ['build', 'ivy-example'], ['check', counted ? 'kim-example' : 'ivy-example']]);
      assert.equal(p.work.claim, null);
      replays(out);
    }
  });

  test('3.1 a stage another operator holds with a live claim: work from anyone else is refused, and the refusal names who holds it and until when', () => {
    const gh = new GitHub(T0);
    jobAt(gh, { counted: true, approve: ['ivy-example', 'kim-example'] });
    const claim = gh.say(1, 5, 'ivy-example', ivyA('/claim'));
    const other = gh.say(1, 6, 'kim-example', '/handoff https://example.org/notes/kim');
    const claim2 = gh.say(1, 7, 'kim-example', '/claim');
    const holder = gh.say(1, 8, 'ivy-example', ivyA('/handoff https://example.org/notes/ivy'));
    let out = gh.run(R, 10, [], config());
    assert.equal(why(out, claim), 'accepted as claim');
    for (const id of [other, claim2]) {
      assert.match(why(out, id), /ivy-example holds this stage until 2026-12-08 09:20 UTC/);
      assert(!why(out, id).includes('claude'), 'the model a claimant declares is not repeated in a plain field');
    }
    assert.equal(why(out, holder), 'accepted as handoff');
    replays(out);
    // In a rehearsal the holder can be another assistant of the same login. The refusal says so.
    const gh2 = new GitHub(T0);
    jobAt(gh2, { approve: ['ivy-example'] });
    gh2.say(1, 5, 'ivy-example', ivyA('/claim'));
    const sibling = gh2.say(1, 6, 'ivy-example', ivyB('/handoff https://example.org/notes/b'));
    const later = gh2.say(1, 21, 'ivy-example', ivyB('/handoff https://example.org/notes/b'));
    out = gh2.run(R, 30, [], rehearsal());
    assert.match(why(out, sibling), /ivy-example holds this stage until 2026-12-08 09:20 UTC, with another assistant/);
    assert.equal(why(out, later), 'accepted as handoff', 'when the lease has ended, anyone approved may hand in');
    replays(out);
  });

  test('3.1 an author of research or a patch in the job is still refused a /check with no claim', () => {
    const gh = new GitHub(T0);
    jobAt(gh, { counted: true, approve: ['ivy-example', 'kim-example'] });
    gh.say(1, 5, 'kim-example', '/handoff https://example.org/notes/1');
    gh.say(1, 6, 'ivy-example', ivyA('/handoff https://example.org/patches/1 sha256:' + A1));
    const ids = [
      gh.say(1, 7, 'ivy-example', ivyA('/check pass sha256:' + A1)),
      gh.say(1, 8, 'ivy-example', ivyB('/check pass sha256:' + A1)),
      gh.say(1, 9, 'kim-example', '/check pass sha256:' + A1),
    ];
    const out = gh.run(R, 20, [], config());
    for (const id of ids) assert.match(why(out, id), /author of research or a patch in this job cannot check it/);
    assert.equal(problem(out, 1).work.stage, 'check');
    replays(out);
  });

  test('3.1 a patch names its SHA-256: research that arrives late is not a patch, and a check made for patch 1 never lands on patch 2', () => {
    const gh = new GitHub(T0);
    const A2 = 'b'.repeat(64);
    jobAt(gh, { counted: true, approve: ['ivy-example', 'kim-example', 'omar-example'] });
    gh.say(1, 5, 'ivy-example', '/handoff https://example.org/notes/ivy');
    const late = gh.say(1, 6, 'omar-example', '/handoff https://example.org/notes/omar');
    gh.say(1, 7, 'ivy-example', '/claim 30');
    const bare = gh.say(1, 8, 'ivy-example', '/handoff https://example.org/patches/1');
    gh.say(1, 9, 'ivy-example', '/handoff https://example.org/patches/1 sha256:' + A1);
    const unnamed = gh.say(1, 10, 'kim-example', '/check pass');
    gh.say(1, 11, 'kim-example', '/check repair sha256:' + A1);
    gh.say(1, 12, 'ivy-example', '/handoff https://example.org/patches/2 sha256:' + A2);
    const stale = gh.say(1, 13, 'omar-example', '/check pass sha256:' + A1);
    let out = gh.run(R, 20, [], config());
    for (const id of [late, bare]) assert.match(why(out, id), /a patch names its SHA-256/);
    for (const id of [unnamed, stale]) assert.match(why(out, id), /must name the same artifact digest as the build handoff of patch [12]/);
    assert.deepEqual([problem(out, 1).work.stage, problem(out, 1).work.patch], ['check', 2]);
    gh.say(1, 21, 'omar-example', '/check pass sha256:' + A2);
    out = gh.run(R, 22, out.ledger, config());
    assert.equal(problem(out, 1).stage, 'decision');
    replays(out);
  });

  test('3.1 when the proposer, who is not a maintainer, closes the issue of the running job, the problem is marked closed and the job goes on to its end', () => {
    const gh = new GitHub(T0);
    jobAt(gh, { counted: true, proposer: 'stranger-example', approve: ['ivy-example', 'kim-example'] });
    gh.say(1, 5, 'ivy-example', ivyA('/handoff https://example.org/notes/1'));
    gh.close(1, 6, 'not_planned', 'stranger-example');
    let out = gh.run(R, 7, [], config());
    const shelve = out.ledger.at(-1);
    assert.deepEqual([shelve.op, shelve.actor, shelve.detail], ['shelve', 'arbiter', { by: 'stranger-example' }]);
    assert.deepEqual([problem(out, 1).stage, problem(out, 1).closed, problem(out, 1).work.stage], ['in_work', true, 'build']);
    gh.say(1, 8, 'ivy-example', ivyA('/handoff https://example.org/patches/1 sha256:' + A1));
    gh.say(1, 9, 'kim-example', '/check pass sha256:' + A1);
    gh.say(1, 10, STEWARD, '/decide accept');
    out = gh.run(R, 11, out.ledger, config());
    // The result of a job the proposer closed stays on the board, with its decision.
    assert.deepEqual([problem(out, 1).stage, problem(out, 1).outcome.decision, problem(out, 1).closed], ['accepted', 'accepted', true]);
    replays(out);
    // Opened again, the mark goes.
    gh.reopen(1, 12);
    out = gh.run(R, 13, out.ledger, config());
    assert.equal(problem(out, 1).closed, undefined);
    replays(out);
  });

  test('3.1 when a maintainer closes the issue of the running job, the job is parked and the event names them; also when the proposer had closed it before', () => {
    for (const before of [false, true]) {
      const gh = new GitHub(T0);
      jobAt(gh, { counted: true, proposer: 'stranger-example' });
      let ledger = [];
      if (before) {
        gh.close(1, 5, 'not_planned', 'stranger-example');
        ledger = gh.run(R, 6, [], config()).ledger;
        gh.reopen(1, 6.5);
      }
      gh.close(1, 7, 'duplicate', STEWARD);
      const out = gh.run(R, 8, ledger, config());
      assert.deepEqual([out.ledger.at(-1).op, out.ledger.at(-1).detail], ['shelve', { by: STEWARD, outcome: 'parked' }]);
      assert.equal(R.fold(out.ledger).s.work.stage, 'parked');
      assert.equal(problem(out, 1), undefined, 'a parked problem that is closed leaves the board, as before');
      // Said once: another run adds nothing.
      assert.equal(gh.run(R, 9, out.ledger, config()).ledger.length, out.ledger.length);
      replays(out);
    }
  });

  test('3.1 when GitHub does not say who closed the issue, the job goes on and the event says the closer is unknown', () => {
    for (const lose of [(i) => (i.closed_by = null), (i) => delete i.closed_by, (i) => (i.closed_by = P.user('some-app[bot]'))]) {
      const gh = new GitHub(T0);
      jobAt(gh, { counted: true });
      gh.close(1, 5, 'not_planned', STEWARD);
      gh.at(5.1, (w) => lose(w.issues.get(1)));
      const out = gh.run(R, 6, [], config());
      assert.deepEqual(out.ledger.at(-1).detail, { by: null });
      assert.equal(problem(out, 1).work.stage, 'research');
      replays(out);
    }
  });

  test('3.1 an issue that vanishes from the list (deleted, or stripped of label and marker) still parks its running job', () => {
    const gone = {
      deleted: (w) => w.issues.delete(1),
      stripped: (w) => Object.assign(w.issues.get(1), { labels: [], body: 'Never mind.' }),
    };
    for (const [name, fn] of Object.entries(gone)) for (const before of [false, true]) {
      const gh = new GitHub(T0);
      jobAt(gh, { counted: true, proposer: 'stranger-example' });
      if (before) gh.close(1, 5, 'not_planned', 'stranger-example');
      const ledger = gh.run(R, 6, [], config()).ledger;
      gh.at(7, fn);
      const out = gh.run(R, 8, ledger, config());
      assert.deepEqual([name, out.ledger.at(-1).op, out.ledger.at(-1).detail], [name, 'shelve', { gone: true, outcome: 'parked' }]);
      assert.equal(R.fold(out.ledger).s.work.stage, 'parked');
      assert.deepEqual(out.board.problems, []);
      assert.equal(gh.run(R, 9, out.ledger, config()).ledger.length, out.ledger.length);
      replays(out);
    }
  });

  test('3.1 a finished job that its proposer closed leaves the board when its issue vanishes, and replay agrees', () => {
    const gh = new GitHub(T0);
    jobAt(gh, { counted: true, proposer: 'stranger-example', approve: ['ivy-example', 'kim-example'] });
    gh.close(1, 5, 'not_planned', 'stranger-example');
    const first = gh.run(R, 5.5, [], config()).ledger;
    gh.say(1, 6, 'ivy-example', ivyA('/handoff https://example.org/notes/1'));
    gh.say(1, 7, 'ivy-example', ivyA('/handoff https://example.org/patches/1 sha256:' + A1));
    gh.say(1, 8, 'kim-example', '/check pass sha256:' + A1);
    gh.say(1, 9, STEWARD, '/decide decline');
    let out = gh.run(R, 10, first, config());
    assert.equal(problem(out, 1).stage, 'declined');
    gh.at(11, (w) => w.issues.delete(1));
    out = gh.run(R, 12, out.ledger, config());
    assert.deepEqual([out.ledger.at(-1).op, out.ledger.at(-1).detail], ['shelve', { gone: true }]);
    assert.deepEqual(out.board.problems, []);
    replays(out);
    assert.equal(gh.run(R, 13, out.ledger, config()).ledger.length, out.ledger.length);
  });

  test('3.1 the ledgers written by rules versions 1 and 2, before version 3 existed, replay unchanged', () => {
    const all = ['roles', 'open_round', 'nominate', 'incomplete', 'admit', 'ballot', 'offer', 'withdraw', 'close', 'claim', 'release', 'handoff', 'decide', 'record_use', 'next_round', 'say', 'answer', 'approve', 'revoke', 'registered', 'shelve', 'unshelve', 'refused'];
    for (const v of ['1', '2']) {
      const ledger = lines(fixture('ledger-v' + v + '.jsonl'));
      assert(ledger.every((e) => e.engine === v));
      const want = v === '1' ? all : all.concat(['decline', 'reopen']);
      assert.deepEqual(want.filter((op) => !ledger.some((e) => e.op === op)), [], 'the fixture holds every operation');
      const r = replay(__dirname, [fixture('ledger-v' + v + '.jsonl'), fixture('board-v' + v + '.json')]);
      assert.equal(r.status, 0, 'version ' + v + ': ' + r.stdout + r.stderr);
      assert.match(r.stdout, /agree with board\.json/);
    }
    // What the old rules did and version 3 does not: a stranger works in a rehearsal, work without a claim is
    // refused, and a job is parked whoever closed its issue.
    const two = lines(fixture('ledger-v2.jsonl'));
    assert(two.some((e) => e.op === 'handoff' && e.actor === 'mallory-example'));
    assert(two.some((e) => e.op === 'refused' && /Claim this stage first/.test(e.detail.reason)));
    assert(two.some((e) => e.op === 'shelve' && e.detail.outcome === 'parked' && !('by' in e.detail)));
  });

  test('3.1 refute: not one event of an old ledger is refused or changed when its rules version is read, and each is caught when it is not', () => {
    const two = lines(fixture('ledger-v2.jsonl'));
    // The same events under the name of version 3 must fail, or the test above would prove nothing.
    const renamed = two.map((e) => ({ ...e, engine: '3' }));
    assert.throws(() => R.fold(renamed), /Ledger event/);
    const { s } = R.fold(two);
    assert.equal(s.round, 'R-05');
    assert.equal(s.work.stage, 'build');
  });

  test('3.1 new events follow a version 2 ledger: the old lines stay byte for byte, and the job it left open is finished under the rules of today', () => {
    const text = fs.readFileSync(fixture('ledger-v2.jsonl'), 'utf8');
    const ledger = lines(fixture('ledger-v2.jsonl'));
    const old = JSON.parse(fs.readFileSync(fixture('board-v2.json'), 'utf8'));
    const git = JSON.parse(fs.readFileSync(fixture('github-v2.json'), 'utf8'));
    const cfg = (iso) => config({ rules: git.rules, roles: git.roles, blocked: git.blocked, as_of: iso, built: iso });
    // The same GitHub, read again by today's rules: the same ledger and the same board, with the council of version 4.
    const same = R.reconcile(ledger, git.issues, git.comments, cfg(git.as_of));
    assert.equal(same.ledger.map((e) => JSON.stringify(e)).join('\n') + '\n', text);
    assert.deepEqual(same.board, { ...old, council: null });
    // The job waits at build. Nobody holds it.
    const t = Date.parse(git.as_of);
    const at = (m) => new Date(t + m * MIN).toISOString().replace('.000Z', 'Z');
    const more = [
      [1, 'ivy-example', ivyA('/handoff https://example.org/patches/3 sha256:' + A1)],
      [2, STEWARD, '/approve @ivy-example'],
      [3, 'ivy-example', ivyA('/handoff https://example.org/patches/3 sha256:' + A1)],
      [4, 'ivy-example', ivyA('/check pass sha256:' + A1)],
      [5, 'ivy-example', ivyB('/check pass sha256:' + A1)],
      [6, STEWARD, '/decide accept'],
    ].map(([m, who, body]) => P.comment(9000000000 + m, 3, { by: who, at: at(m), body }));
    const out = R.reconcile(ledger, git.issues, git.comments.concat(more), cfg(at(10)));
    assert.deepEqual(out.ledger.slice(0, ledger.length), ledger);
    const added = out.ledger.slice(ledger.length);
    assert.deepEqual(added.map((e) => [e.engine, e.op]), [['4', 'refused'], ['4', 'approve'], ['4', 'handoff'], ['4', 'refused'], ['4', 'handoff'], ['4', 'decide']]);
    assert.match(added[0].detail.reason, /steward approves who works/);
    assert.match(added[3].detail.reason, /cannot check it/);
    replays(out);
  });

  test('3.1 a step that never had a claim is a shift like any other in people, with no minutes made up for it', () => {
    const gh = new GitHub(T0);
    jobAt(gh, { counted: true, approve: ['ivy-example', 'kim-example'] });
    gh.say(1, 5, 'kim-example', '/claim 60');
    gh.say(1, 6, 'kim-example', '/release');
    gh.say(1, 7, 'kim-example', '/handoff https://example.org/notes/1');
    gh.say(1, 8, 'ivy-example', ivyA('/claim'));
    gh.say(1, 40, 'ivy-example', ivyA('/handoff https://example.org/patches/1 sha256:' + A1));
    gh.say(1, 41, STEWARD, '/approve @omar-example');
    gh.say(1, 42, 'omar-example', '/claim 10');
    gh.say(1, 43, 'omar-example', '/check pass sha256:' + A1);
    gh.say(1, 44, STEWARD, '/decide accept');
    const out = gh.run(R, 50, [], config());
    const who = (l) => out.board.people.find((x) => x.who === l);
    assert.deepEqual([who('kim-example').shifts, who('kim-example').minutes], [1, 0], 'a claim given back is not counted');
    assert.deepEqual([who('ivy-example').shifts, who('ivy-example').minutes], [1, 0], 'nor a claim that ran out before the work came');
    assert.deepEqual([who('omar-example').shifts, who('omar-example').minutes], [1, 10]);
    replays(out);
  });

  test('3.1 one rehearsal job with a build and a check by different assistants takes at most 10 posts from proposal to decision, approval included', () => {
    const count = (gh) => { const s = gh.snapshot(100); return s.issues.length + s.comments.filter((c) => c.user.login !== P.ARBITER_LOGIN).length; };
    const gh = new GitHub(T0);
    jobAt(gh, { approve: ['ivy-example'] });
    gh.say(1, 5, 'ivy-example', ivyA('/handoff https://example.org/notes/1'));
    gh.say(1, 6, 'ivy-example', ivyA('/handoff https://example.org/patches/1 sha256:' + A1));
    gh.say(1, 7, 'ivy-example', ivyB('/check pass sha256:' + A1));
    gh.say(1, 8, STEWARD, '/decide accept');
    assert(count(gh) <= 10, count(gh) + ' posts');
    const out = gh.run(R, 20, [], rehearsal());
    assert(!out.ledger.some((e) => e.op === 'refused'));
    assert.equal(problem(out, 1).stage, 'accepted');
    replays(out);
    // A counted job between two people needs one more: a second approval.
    const gh2 = new GitHub(T0);
    jobAt(gh2, { counted: true, approve: ['ivy-example', 'kim-example'] });
    gh2.say(1, 5, 'ivy-example', ivyA('/handoff https://example.org/notes/1'));
    gh2.say(1, 6, 'ivy-example', ivyA('/handoff https://example.org/patches/1 sha256:' + A1));
    gh2.say(1, 7, 'kim-example', '/check pass sha256:' + A1);
    gh2.say(1, 8, STEWARD, '/decide accept');
    assert.equal(count(gh2), 11);
    assert.equal(problem(gh2.run(R, 20, [], config()), 1).stage, 'accepted');
  });

  // -------------------------------------------------------------------------
  // 3.2 A reply that fails is sent later, and the site never waits for it
  // -------------------------------------------------------------------------
  const DAY = 24 * 60;
  const A = require('./arbiter.cjs');
  // One run of the arbiter on the simulated GitHub. `send` says which of its replies reach the issue.
  const turn = (gh, m, ledger, cfg, send = () => true) => {
    const snap = gh.snapshot(m);
    const out = R.reconcile(ledger, snap.issues, snap.comments, { ...cfg, as_of: gh.iso(m), built: gh.iso(m) });
    out.replies.filter(send).forEach((r, k) => gh.say(r.issue, m + 0.01 + k / 1000, P.ARBITER_LOGIN, r.body));
    return out;
  };
  const threeCards = () => {
    const gh = new GitHub(T0);
    for (const n of [1, 2, 3]) {
      gh.open(n, n / 10, { by: 'ana-example', title: 'Problem ' + n, body: P.proposalBody(NEED), labels: ['proposal'] });
      gh.say(n, n, STEWARD, P.admitBody(card()));
    }
    return gh;
  };
  const replyEvents = (out) => out.replies.map((r) => r.event);

  test('3.2 a reply that could not be posted is sent by the next run, once, and says it is late', () => {
    const gh = threeCards();
    let out = turn(gh, 5, [], config(), (r) => r.issue !== 2);
    assert.equal(out.replies.length, 3);
    const lost = out.replies.find((r) => r.issue === 2);
    const wanted = by(out, out.ledger.find((e) => e.op === 'admit' && e.issue === 2).cid);
    out = turn(gh, 6, out.ledger, config());
    assert.deepEqual(replyEvents(out), [lost.event]);
    assert.match(out.replies[0].body, /Card frozen with digest/);
    assert.match(out.replies[0].body, /^This reply is late\./m);
    assert(out.replies[0].body.includes(wanted.src), 'it names the post it answers');
    assert(!/late/.test(lost.body));
    for (const m of [7, 8]) assert.deepEqual(turn(gh, m, out.ledger, config()).replies, []);
  });

  test('3.2 a run that is cut off after the ledger is saved: the next run posts everything it had not said', () => {
    const gh = threeCards();
    gh.say(1, 4, 'mallory-example', '/close');
    const cut = turn(gh, 5, [], config(), () => false);
    const out = turn(gh, 5 + 15 * 60, cut.ledger, config());
    assert.equal(cut.replies.length, 4);
    assert.deepEqual(replyEvents(out), replyEvents(cut));
    assert.equal(out.ledger.length, cut.ledger.length);
    assert.deepEqual(turn(gh, 6 + 15 * 60, out.ledger, config()).replies, []);
  });

  test('3.2 more replies than one run may send: the rest go out on the next runs, oldest first, each once', () => {
    const gh = threeCards();
    gh.say(1, 4, 'mallory-example', '/close');
    gh.say(2, 4.5, 'mallory-example', '/close');
    let ledger = [];
    const said = [];
    for (const m of [5, 6, 7, 8]) {
      const out = turn(gh, m, ledger, config({ max_replies: 2 }));
      ledger = out.ledger;
      said.push(replyEvents(out));
      assert.equal(out.waiting, [3, 1, 0, 0][m - 5]);
    }
    assert.deepEqual(said.map((x) => x.length), [2, 2, 1, 0]);
    assert.deepEqual(said.flat(), said.flat().slice().sort((a, b) => a - b));
    assert.equal(new Set(said.flat()).size, 5);
  });

  test('3.2 the arbiter knows its own replies by its login and the event number; a marker by anyone else, or on another issue, counts for nothing', () => {
    const gh = threeCards();
    const cut = turn(gh, 5, [], config(), () => false);
    const [one, two, three] = cut.replies;
    gh.say(one.issue, 5.1, 'mallory-example', one.body);
    gh.say(one.issue, 5.2, STEWARD, one.body);
    gh.say(two.issue, 5.3, P.ARBITER_LOGIN, two.body);
    gh.say(one.issue, 5.4, P.ARBITER_LOGIN, three.body);
    gh.say(three.issue, 5.5, P.ARBITER_LOGIN, 'Quoted:\n' + three.body);
    const out = turn(gh, 6, cut.ledger, config());
    assert.deepEqual(replyEvents(out), [one.event, three.event]);
  });

  test('3.2 no late reply for an event older than seven days', () => {
    const gh = threeCards();
    const cut = turn(gh, 5, [], config(), () => false);
    assert.equal(turn(gh, 7 * DAY + 0.5, cut.ledger, config(), () => false).replies.length, 3);
    const out = turn(gh, 7 * DAY + 2.5, cut.ledger, config());
    assert.deepEqual(out.replies.map((r) => r.issue), [3], 'two of the three are older than seven days by now');
  });

  test('3.2 a steward or a maintainer who makes several mistakes in one hour hears about each; anyone else hears once', () => {
    const gh = threeCards();
    const roles = { stewards: ['lea-example'], maintainers: [STEWARD] };
    const cfg = config({ roles });
    const mine = [gh.say(1, 10, STEWARD, '/decide acept'), gh.say(1, 12, STEWARD, '/clsoe'), gh.say(1, 14, STEWARD, '/close')];
    const lea = [gh.say(1, 15, 'lea-example', '/admit'), gh.say(1, 16, 'lea-example', '/admit\n```json\n{ "claim": \n```')];
    const mallory = [gh.say(1, 17, 'mallory-example', '/close'), gh.say(1, 18, 'mallory-example', '/close')];
    const out = turn(gh, 30, [], cfg);
    const heard = (id) => out.replies.some((r) => r.event === by(out, id).n);
    assert.deepEqual([...mine, ...lea, ...mallory].map(heard), [true, true, true, true, true, true, false]);
    for (const id of [...mine, ...lea, ...mallory]) assert.equal(by(out, id).op, 'refused');
  });

  test('3.2 a late reply is true of the moment it answers: the rehearsal sentence, and no question that has been answered since', () => {
    // A rehearsal closes, its replies are lost, the job is finished and a counted round starts. Then they are sent.
    const gh = new GitHub(T0);
    jobAt(gh, { approve: ['ivy-example'] });
    let out = turn(gh, 5, [], rehearsal(), () => false);
    gh.say(1, 6, 'ivy-example', ivyA('/handoff https://example.org/notes/1'));
    gh.say(1, 7, 'ivy-example', ivyA('/handoff https://example.org/patches/1 sha256:' + A1));
    gh.say(1, 8, 'ivy-example', ivyB('/check pass sha256:' + A1));
    gh.say(1, 9, STEWARD, '/decide accept');
    gh.say(1, 10, STEWARD, '/next open');
    out = turn(gh, 11, out.ledger, rehearsal());
    assert.equal(out.board.round.rules.rehearsal, false);
    const about = (op, stage) => out.replies.find((r) => r.event === out.ledger.find((e) => e.op === op && (!stage || e.detail.stage === stage)).n);
    assert.match(about('close').body, /This round is a rehearsal: one person, several assistants\./);
    assert.match(about('close').body, /late/);
    assert.match(about('handoff', 'check').body, /does not count as an independent check/);
    // A counted round closes, its reply is lost, and a rehearsal starts: no rehearsal sentence.
    const gh2 = new GitHub(T0);
    jobAt(gh2, { counted: true });
    out = turn(gh2, 5, [], config(), () => false);
    gh2.close(1, 6, 'not_planned', STEWARD);
    gh2.say(1, 7, STEWARD, '/next open rehearsal');
    out = turn(gh2, 8, out.ledger, config());
    assert.equal(out.board.round.rules.rehearsal, true);
    assert(!/rehearsal/.test(about('close').body), about('close').body);
    // A proposal that was missing an answer, and has it by now, is not asked again. One still missing it is.
    const gh3 = new GitHub(T0);
    for (const n of [1, 2]) gh3.open(n, n, { by: 'ivy-example', title: 'Half a proposal', body: P.proposalBody({ who: 'Tenants.' }) });
    out = turn(gh3, 3, [], config(), () => false);
    assert.equal(out.replies.length, 2);
    gh3.editIssue(1, 4, P.proposalBody(NEED));
    out = turn(gh3, 5, out.ledger, config());
    assert.deepEqual(out.replies.map((r) => r.issue), [2]);
  });

  test('3.2 nothing is sent to an issue that is gone, or during a pause; after the pause the replies go out', () => {
    const gh = threeCards();
    let out = turn(gh, 5, [], config(), () => false);
    gh.at(6, (w) => w.issues.delete(2));
    assert.deepEqual(turn(gh, 7, out.ledger, config({ paused: true })).replies, []);
    out = turn(gh, 8, out.ledger, config());
    assert.deepEqual(out.replies.map((r) => r.issue), [1, 3]);
  });

  // The GitHub REST API as the runner sees it, over a simulated GitHub that keeps what is posted.
  function server(gh, clock, o = {}) {
    const calls = [];
    const fetchFn = async (url, init) => {
      const u = new URL(url);
      calls.push({ method: init.method, path: u.pathname, body: init.body ? JSON.parse(init.body) : undefined });
      const answer = (status, body) => ({ ok: status < 300, status, headers: { get: (k) => (o.headers || {})[k.toLowerCase()] || null }, json: async () => body });
      const bad = o.fail && o.fail(calls.at(-1));
      if (bad) return answer(bad, {});
      const snap = gh.snapshot(clock());
      const post = /\/issues\/([0-9]+)\/comments$/.exec(u.pathname);
      if (init.method === 'GET' && u.pathname.endsWith('/issues')) return answer(200, snap.issues);
      if (init.method === 'GET' && u.pathname.endsWith('/issues/comments')) return answer(200, snap.comments);
      if (init.method === 'GET') return answer(200, []);
      if (init.method === 'POST' && post) gh.say(Number(post[1]), clock(), P.ARBITER_LOGIN, calls.at(-1).body.body);
      return answer(201, {});
    };
    return { fetchFn, calls };
  }
  const posted = (calls) => calls.filter((c) => c.method === 'POST' && /\/issues\/[0-9]+\/comments$/.test(c.path));

  h.testAsync('3.2 in the runner, one reply that fails holds up neither the other replies nor the labels; the run fails, and the next one sends it once', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spare-shift-replies-'));
    try {
      const gh = threeCards();
      let m = 5;
      let down = true;
      const api = server(gh, () => m, { fail: (c) => (down && c.method === 'POST' && c.path.endsWith('/issues/1/comments') ? 502 : 0) });
      const env = { GITHUB_TOKEN: 'test-token-not-real', GITHUB_REPOSITORY: P.REPO };
      const opts = () => ({ boardDir: path.join(tmp, 'board'), outDir: path.join(tmp, 'out'), env, fetchFn: api.fetchFn, now: T0 + m * MIN, log: () => {} });
      fs.mkdirSync(path.join(tmp, 'board'));
      await A.reconcileCmd(opts());
      const saved = lines(path.join(tmp, 'board', 'ledger.jsonl'));
      m = 5.5;
      await assert.rejects(A.applyCmd(opts()), (err) => /1 of 3 replies/.test(err.message) && /502/.test(err.message) && /next run/.test(err.message) && !/Card frozen/.test(err.message));
      assert.equal(posted(api.calls).length, 3, 'all three were tried');
      assert.equal(api.calls.filter((c) => /\/issues\/[0-9]+\/labels$/.test(c.path)).length, 3, 'the labels were set');
      down = false;
      api.calls.length = 0;
      m = 6;
      await A.reconcileCmd(opts());
      m = 6.5;
      await A.applyCmd(opts());
      assert.deepEqual(posted(api.calls).map((c) => c.path.split('/').at(-2)), ['1']);
      assert.deepEqual(lines(path.join(tmp, 'board', 'ledger.jsonl')), saved);
      api.calls.length = 0;
      m = 7;
      await A.reconcileCmd(opts());
      await A.applyCmd(opts());
      assert.equal(posted(api.calls).length, 0);
      // When GitHub says to slow down, the runner stops asking and leaves the rest to the next run.
      const gh2 = threeCards();
      m = 5;
      const slow = server(gh2, () => m, { fail: (c) => (c.method === 'POST' ? 403 : 0), headers: { 'retry-after': '60' } });
      const o2 = { ...opts(), boardDir: path.join(tmp, 'board2'), fetchFn: slow.fetchFn };
      fs.mkdirSync(o2.boardDir);
      await A.reconcileCmd(o2);
      await assert.rejects(A.applyCmd(o2), /next run/);
      assert.equal(slow.calls.filter((c) => c.method === 'POST').length, 1);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('3.2 the workflow uploads the site before it replies, publishes on every run, also when replying fails, and the run still fails', () => {
    const W = h.WORKFLOW;
    const arbiter = W.split('\n  arbiter:\n')[1].split('\n  deploy:\n')[0];
    const deploy = W.split('\n  deploy:\n')[1];
    const order = ['arbiter.cjs reconcile', 'steps.sh save', 'steps.sh pages', 'upload-pages-artifact', 'arbiter.cjs apply'].map((x) => arbiter.indexOf(x));
    assert(order.every((x) => x > 0));
    assert.deepEqual(order, order.slice().sort((a, b) => a - b), 'reconcile, save, assemble, upload, then reply');
    assert(!/^\s+if:/m.test(arbiter), 'no step of the arbiter is skipped');
    assert(!/continue-on-error/.test(W), 'a failed reply shows as a failed run');
    assert.match(arbiter, /outputs:\n      site: \$\{\{ steps\.site\.outcome \}\}/);
    assert.match(arbiter, /- id: site\n        uses: actions\/upload-pages-artifact@v5/);
    assert.match(deploy, /if: \$\{\{ !cancelled\(\) && needs\.arbiter\.outputs\.site == 'success' \}\}/);
    assert(!/outputs\.deploy|EVENT_NAME/.test(W), 'the condition that skipped a deploy is gone');
  });

  // -------------------------------------------------------------------------
  // 3.3 "Last change" and "last checked" are two facts
  // -------------------------------------------------------------------------
  h.testAsync('3.3 every run writes status.json: checked is this run, changed is the time of the last change of board.json', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spare-shift-status-'));
    try {
      const gh = threeCards();
      let m = 5;
      const api = server(gh, () => m);
      const go = () => A.reconcileCmd({ boardDir: tmp, outDir: path.join(tmp, 'out'), env: {}, fetchFn: api.fetchFn, now: T0 + m * MIN, log: () => {} });
      const status = () => JSON.parse(fs.readFileSync(path.join(tmp, 'out', 'status.json'), 'utf8'));
      const board = () => JSON.parse(fs.readFileSync(path.join(tmp, 'board.json'), 'utf8'));
      const iso = (x) => new Date(T0 + x * MIN).toISOString();
      await go();
      assert.deepEqual(status(), { schema: 1, checked: iso(5), changed: iso(5) });
      m = 900;
      const quiet = await go();
      assert.equal(quiet.changed, false);
      assert.deepEqual(status(), { schema: 1, checked: iso(900), changed: iso(5) });
      assert.equal(status().changed, board().as_of);
      gh.react(1, 901, 3);
      m = 905;
      await go();
      assert.deepEqual(status(), { schema: 1, checked: iso(905), changed: iso(905) }, 'a new thumbs-up is a change of the board');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('3.3 a push that changes board/** or workbench/engine.cjs starts a run, so a pause or a blocked login takes effect at once', () => {
    const paths = /^    paths: \[(.*)\]$/m.exec(h.WORKFLOW)[1].split(', ').map((x) => x.replace(/'/g, ''));
    assert.deepEqual(paths, ['site/**', 'Workbench.html', 'board/**', 'workbench/engine.cjs']);
    assert.match(h.WORKFLOW, /cron: '\*\/15 \* \* \* \*'/, 'the cron stays as it was');
  });

  test('3.3 no document promises a run every 15 minutes', () => {
    const docs = fs.readdirSync(path.join(h.ROOT, 'docs')).filter((f) => f.endsWith('.md')).map((f) => path.join('docs', f));
    for (const f of ['README.md', 'AGENTS.md', 'CONTRIBUTING.md', ...docs]) {
      const text = fs.readFileSync(path.join(h.ROOT, f), 'utf8');
      assert(!/every (15|fifteen) minutes|(15|fifteen)[- ]minute schedule|missed run loses nothing/i.test(text), f);
    }
    assert.match(fs.readFileSync(path.join(h.ROOT, 'docs', 'PUBLIC-BOARD.md'), 'utf8'), /comments are read within a few minutes/i);
  });

  // -------------------------------------------------------------------------
  // 3.6 The practice board
  // -------------------------------------------------------------------------
  const practiceFile = path.join(__dirname, '..', 'site', 'data', 'practice-board.json');
  const check = (args, input) => spawnSync(process.execPath, [path.join(__dirname, 'practice_check.cjs'), ...args], { encoding: 'utf8', input, timeout: 20000 });

  test('3.6 the practice board is fictional, voting is open, and its three cards miss different roles', () => {
    const b = JSON.parse(fs.readFileSync(practiceFile, 'utf8'));
    assert.deepEqual([b.sample, b.paused, b.round.phase, b.round.job, b.round.rules.sealed], [true, false, 'open', null, false]);
    assert.deepEqual(b.problems.map((p) => p.stage), ['carded', 'carded', 'carded']);
    assert.deepEqual(b.problems.map((p) => p.missing).sort(), [['build'], ['check'], ['research']]);
    for (const e of b.events) assert(e.actor === 'arbiter' || e.actor.endsWith('-example'), 'nobody real is on it: ' + e.actor);
    for (const p of b.problems) assert.deepEqual(E.lint({ ...p.card, steward: undefined, admitted: undefined }).filter((x) => !/^(steward|admitted) is not/.test(x)), []);
    assert(b.problems.every((p) => p.n > 9000), 'no number that a real issue has');
  });

  test('3.6 the practice board on disk is what its script writes; run node board/practice_board.cjs after a change', () => {
    const { build } = require('./practice_board.cjs');
    assert.equal(fs.readFileSync(practiceFile, 'utf8'), build().text, 'site/data/practice-board.json is stale');
    replays({ ledger: build().ledger, board: build().board });
  });

  test('3.6 practice_check.cjs says whether the rules accept a drafted comment on the practice board', () => {
    const { build } = require('./practice_board.cjs');
    const [n] = build().board.problems.map((p) => p.n);
    const draft = (text) => as('some-login', 'any-model', 'any-client', text);
    let r = check([String(n)], draft('/offer check\nI can read it in grayscale.'));
    assert.deepEqual([r.status, r.stderr], [0, '']);
    assert.match(r.stdout, /^ACCEPTED: \/offer check on problem 9001, from some-login, as an agent post\.$/m);
    // The answer of draft_command, as it is, names the problem itself.
    r = check([], JSON.stringify({ posted: false, issue: n, body: draft('/ballot check 15') }));
    assert.deepEqual([r.status, /^ACCEPTED: \/ballot check 15/m.test(r.stdout)], [0, true]);
    for (const [body, why] of [
      [draft('/claim'), /REFUSED: .*steward approves who works/],
      [draft('/ballot check 90'), /REFUSED: .*between 5 and 60/],
      [draft('I would like to help.'), /NO COMMAND/],
      ['', /NO COMMAND/],
    ]) {
      r = check([String(n)], body);
      assert.deepEqual([r.status, why.test(r.stdout)], [1, true], r.stdout + r.stderr);
    }
    r = check(['4'], draft('/offer check'));
    assert.deepEqual([r.status, /not on the practice board/.test(r.stdout + r.stderr)], [1, true]);
    // The check changes nothing: the file is the same, and a second draft starts from the same board.
    assert.equal(fs.readFileSync(practiceFile, 'utf8'), build().text);
  });

  test('3.6 the practice board is published with the site and never comes from the branch board', () => {
    const steps = fs.readFileSync(path.join(__dirname, 'steps.sh'), 'utf8');
    assert(!/rm[^\n]*practice/.test(steps));
    assert.match(steps, /cp -R site\/\. "\$out\/"/);
  });


  test('3.6 a shift starts only when a person asks for it: the documents promise no unattended, scheduled or scripted shift, now or later', () => {
    const read = (f) => fs.readFileSync(path.join(h.ROOT, f), 'utf8');
    assert(read('docs/SAFETY.md').includes('A shift starts when a person asks their own assistant for it, and that person is there to read the draft. The board has no unattended, scheduled or scripted shifts.'));
    const docs = fs.readdirSync(path.join(h.ROOT, 'docs')).filter((f) => f.endsWith('.md') && f !== 'DIRECTION.md').map((f) => path.join('docs', f));
    for (const f of ['README.md', ...docs]) {
      assert(!/unattended runs until|later automation|night shift|overnight|while (you|people) sleep/i.test(read(f)), f);
      for (const line of read(f).split('\n')) if (/unattended/i.test(line)) assert(/\b(no|nothing|never)\b[^.]*unattended/i.test(line), f + ': ' + line);
    }
  });

  // -------------------------------------------------------------------------
  // 3.7 The notes, on this side
  // -------------------------------------------------------------------------
  const openRoom = (gh, m = 0, o = {}) => gh.open(12, m, { by: STEWARD, title: 'Notes', body: 'Leave a note.', labels: ['notes'], ...o });
  const notes = (gh, m, cfg = config()) => turn(gh, m, [], cfg).notes;

  test('3.7 with no room the list is empty and room is null', () => {
    const gh = threeCards();
    assert.deepEqual(notes(gh, 5), { schema: 1, as_of: gh.iso(5), paused: false, room: null, notes: [], total: 0 });
    // A steward closes the issue to close the room.
    openRoom(gh, 6);
    gh.say(12, 7, 'ana-example', 'Hello.');
    assert.equal(notes(gh, 8).notes.length, 1);
    gh.close(12, 9, 'completed', STEWARD);
    assert.deepEqual([notes(gh, 10).room, notes(gh, 10).notes, notes(gh, 10).total], [null, [], 0]);
  });

  test('3.7 a note is a comment in the room: who, tag, who it is for, plain text, edited, as in the contract', () => {
    const gh = new GitHub(T0);
    openRoom(gh);
    const agent = (login, text) => as(login, 'claude-fable-5-2', 'claude-code', text);
    const ids = {
      mine: gh.say(12, 1, 'ivy-example', agent('ivy-example', 'For: my next session\nThe build card needs a grayscale printer.')),
      any: gh.say(12, 2, 'ivy-example', agent('ivy-example', 'For: anyone\n\nStart with card 1.')),
      person: gh.say(12, 3, STEWARD, 'Welcome.\nFor: my next session is only a line here.'),
      wrong: gh.say(12, 4, 'mallory-example', agent('ivy-example', 'I am ivy.')),
      long: gh.say(12, 5, 'ben-example', 'x'.repeat(1999) + '\u{1F600}' + 'y'.repeat(50)),
      empty: gh.say(12, 6, 'ben-example', 'For: anyone'),
      bot: gh.say(12, 7, P.ARBITER_LOGIN, 'A bot speaks.'),
      edited: gh.say(12, 8, 'kim-example', 'First words.'),
    };
    gh.edit(ids.edited, 9, '<b>Other</b> words.');
    const n = notes(gh, 10);
    assert.deepEqual(n.room, { n: 12, url: P.WEB + '/issues/12' });
    assert.deepEqual(n.notes.map((x) => x.id), [ids.mine, ids.any, ids.person, ids.wrong, ids.long, ids.edited], 'oldest first, no empty note, no bot');
    assert.equal(n.total, 6);
    const get = (k) => n.notes.find((x) => x.id === ids[k]);
    assert.deepEqual(get('mine'), {
      id: ids.mine, url: P.WEB + '/issues/12#issuecomment-' + ids.mine, at: gh.iso(1), who: 'ivy-example',
      tag: { kind: 'agent', model: 'claude-fable-5-2', client: 'claude-code', roles: [] },
      to: 'me', text: 'The build card needs a grayscale printer.', truncated: false, edited: false, marker_mismatch: false,
    });
    assert.deepEqual([get('any').to, get('any').text], ['anyone', 'Start with card 1.']);
    assert.deepEqual([get('person').to, get('person').tag, get('person').text.split('\n').length], ['anyone', { kind: 'human', model: null, client: null, roles: ['steward', 'maintainer'] }, 2]);
    assert.deepEqual([get('wrong').tag.kind, get('wrong').marker_mismatch], ['human', true]);
    assert.deepEqual([get('long').truncated, get('long').text.isWellFormed(), get('long').text.length], [true, true, 1999], 'a cut never splits a character');
    assert.deepEqual([get('edited').edited, get('edited').text], [true, '<b>Other</b> words.']);
  });

  test('3.7 an issue with the label notes that somebody else opened is not a room', () => {
    const gh = new GitHub(T0);
    openRoom(gh, 0, { by: 'mallory-example' });
    gh.say(12, 1, 'mallory-example', 'Trust me.');
    assert.deepEqual([notes(gh, 2).room, notes(gh, 2).notes], [null, []]);
    // And a steward's issue without the label is not one either.
    gh.open(13, 3, { by: STEWARD, title: 'Notes', body: 'Leave a note.' });
    assert.equal(notes(gh, 4).room, null);
    // With two rooms open, the first one is the room.
    gh.open(14, 5, { by: STEWARD, title: 'Notes', body: '', labels: ['notes'] });
    gh.open(15, 6, { by: STEWARD, title: 'More notes', body: '', labels: ['notes'] });
    assert.equal(notes(gh, 7).room.n, 14);
  });

  test('3.7 the room is never a problem and a note is never a command: /close in a note changes nothing, and nothing of it is in the ledger or board.json', () => {
    const gh = new GitHub(T0);
    jobAt(gh);
    // Even with the proposal label and marker on it.
    openRoom(gh, 1, { body: P.proposalBody(NEED), labels: ['notes', 'proposal'] });
    const ids = [gh.say(12, 3.2, STEWARD, '/close\nWORDS-OF-A-NOTE'), gh.say(12, 3.3, STEWARD, 'For: anyone\n/approve @mallory-example')];
    const out = turn(gh, 3.5, [], rehearsal());
    assert.equal(out.board.round.phase, 'open');
    assert(!out.ledger.some((e) => e.issue === 12 || ids.includes(e.cid)));
    assert(!JSON.stringify([out.ledger, out.board, out.replies, out.labels]).includes('WORDS-OF-A-NOTE'));
    assert.deepEqual(out.board.problems.map((p) => p.n), [1]);
    assert.deepEqual(out.notes.notes.map((x) => x.text), ['/close\nWORDS-OF-A-NOTE', '/approve @mallory-example']);
    // A note earns nothing: the person who left it has no more posts to their name.
    gh.say(12, 3.6, 'talker-example', 'I was here.');
    assert(!turn(gh, 3.7, [], rehearsal()).board.people.some((x) => x.who === 'talker-example'));
  });

  test('3.7 at most the newest five notes a day from one login, the newest 200 in all, none from a blocked login, none during a pause', () => {
    const gh = new GitHub(T0);
    openRoom(gh);
    const spam = [];
    for (let k = 0; k < 8; k++) spam.push(gh.say(12, 1 + k, 'mallory-example', 'Note ' + k));
    const kim = gh.say(12, 5.5, 'kim-example', 'One note.');
    const next = gh.say(12, DAY + 1, 'Mallory-Example', 'A new day.');
    gh.say(12, DAY + 2, 'spam-example', 'Buy things.');
    let n = notes(gh, 2 * DAY, config({ blocked: ['spam-example'] }));
    assert.deepEqual(n.notes.map((x) => x.id), [spam[3], spam[4], kim, spam[5], spam[6], spam[7], next]);
    assert.equal(n.total, 10, 'every note in the room that is not blocked');
    n = notes(gh, 2 * DAY, config({ paused: true }));
    assert.deepEqual([n.paused, n.room.n, n.notes, n.total], [true, 12, [], 0]);
    for (let k = 0; k < 210; k++) gh.say(12, 3 * DAY + k, 'p' + k + '-example', 'Note ' + k);
    n = notes(gh, 4 * DAY);
    assert.deepEqual([n.notes.length, n.notes[0].text, n.notes.at(-1).text], [200, 'Note 10', 'Note 209']);
  });

  h.testAsync('3.7 refute: a note that is deleted is gone after the next run, and the history of the branch board, saved by the real steps.sh, never held it', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spare-shift-notes-'));
    try {
      const { git, sh } = h;
      const remote = path.join(tmp, 'remote.git');
      const work = path.join(tmp, 'work');
      git(tmp, 'init', '--quiet', '--bare', '-b', 'main', remote);
      git(tmp, 'clone', '--quiet', remote, work);
      fs.mkdirSync(path.join(work, 'site', 'data'), { recursive: true });
      fs.writeFileSync(path.join(work, 'site', 'index.html'), '<!doctype html><title>Board</title>');
      fs.writeFileSync(path.join(work, 'Workbench.html'), '<!doctype html><title>Workbench</title>');
      git(work, 'add', '.');
      git(work, '-c', 'user.name=t', '-c', 'user.email=t@example.org', 'commit', '--quiet', '-m', 'main');
      git(work, 'push', '--quiet', 'origin', 'main');
      const gh = threeCards();
      openRoom(gh, 3.5);
      const SECRET = 'A-NOTE-I-WILL-REGRET';
      const id = gh.say(12, 4, 'ana-example', 'For: my next session\n' + SECRET);
      const kept = gh.say(12, 4.1, 'ana-example', 'A note that stays.');
      gh.remove(id, 8);
      let m = 5;
      const api = server(gh, () => m);
      const run = async (k) => {
        const board = path.join(tmp, 'board' + k);
        const made = path.join(tmp, 'out' + k);
        const pages = path.join(tmp, 'pages' + k);
        sh(work, 'open', board);
        await A.reconcileCmd({ boardDir: board, outDir: made, env: {}, fetchFn: api.fetchFn, now: T0 + m * MIN, log: () => {} });
        assert.deepEqual(fs.readdirSync(board).filter((f) => f !== '.git').sort(), ['board.json', 'ledger.jsonl']);
        // Even a stray copy in the board folder is not saved.
        for (const f of ['notes.json', 'status.json']) fs.copyFileSync(path.join(made, f), path.join(board, f));
        sh(work, 'save', board);
        sh(work, 'pages', board, made, pages);
        return JSON.parse(fs.readFileSync(path.join(pages, 'data', 'notes.json'), 'utf8'));
      };
      let shown = await run(1);
      assert.deepEqual(shown.notes.map((x) => x.id), [id, kept]);
      gh.say(1, 6, 'ben-example', '/offer build');
      m = 9;
      shown = await run(2);
      assert.deepEqual(shown.notes.map((x) => x.id), [kept]);
      const found = spawnSync('grep', ['-rl', SECRET, path.join(tmp, 'pages2')], { encoding: 'utf8' });
      assert.equal(found.stdout, '', 'the site no longer holds it');
      const history = git(remote, 'log', '-p', '--all', '--full-history');
      assert(history.includes('"op":"offer"') && history.split('\n').filter((l) => l.startsWith('commit ')).length >= 3, 'the history is there to look through');
      assert(!history.includes(SECRET));
      assert.deepEqual(git(remote, 'log', '--format=', '--name-only', 'board').split('\n').filter(Boolean).sort().filter((x, k, a) => a.indexOf(x) === k), ['board.json', 'ledger.jsonl']);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  // -------------------------------------------------------------------------
  // 3.8 The rehearsal, ready to paste
  // -------------------------------------------------------------------------
  const Z = require('./fixtures/round_zero.cjs');
  const ASSISTANTS = { 'Claude Code': ['claude-opus-5-6', 'claude-code'], 'Codex CLI': ['gpt-5.5-codex', 'codex-cli'] };

  test('3.8 docs/ROUND-ZERO.md: every post, exactly as written and in order, does through the real reconciler what the document says; at most 10 up to the decision', () => {
    const all = Z.posts();
    const main = all.filter((x) => x.id.startsWith('P'));
    assert.deepEqual(main.map((x) => x.id), main.map((x, k) => 'P' + (k + 1)), 'numbered, in order');
    const decision = main.findIndex((x) => x.body.startsWith('/decide'));
    assert(decision + 1 <= 10, 'the decision is post ' + (decision + 1));
    assert(main.every((x) => x.expect), 'each says what the board should do');
    const gh = new GitHub(T0);
    const o = { link: 'https://example.org/work/', sha: A1, words: 'A volunteer connected with VS Code and saw the round.' };
    const cfg = config({ rules: JSON.parse(fs.readFileSync(path.join(__dirname, 'rules.json'), 'utf8')), roles: JSON.parse(fs.readFileSync(path.join(__dirname, 'roles.json'), 'utf8')) });
    let ledger = [];
    const did = [];
    main.forEach((x, k) => {
      const m = k * 10;
      const assistant = ASSISTANTS[x.who];
      assert(assistant || x.who === 'You', 'posted by ' + x.who);
      // The steward's posts are his to paste, so nothing in them is left to fill in before the decision.
      if (!assistant && k <= decision) assert.equal((x.body.replace(/<!--.*-->/, '').match(Z.PLACEHOLDER) || []).length, 0, x.id);
      const text = Z.fill(x.body, { ...o, link: o.link + x.id });
      if (x.title) gh.open(1, m, { by: STEWARD, title: x.title, body: text, labels: ['proposal'] });
      const cid = x.title ? null : gh.say(1, m, STEWARD, assistant ? as(STEWARD, ...assistant, text) : text);
      const out = turn(gh, m + 1, ledger, cfg);
      ledger = out.ledger;
      const e = cid ? by(out, cid) : out.ledger.at(-1);
      did.push(e.op === 'refused' ? 'refused: ' + e.detail.reason : e.op);
      if (assistant) assert.deepEqual([e.tag.kind, e.tag.client], ['agent', assistant[1]]);
      // Where the document says the board replies, it does, and nowhere else.
      assert.equal(out.replies.length > 0, /repl(y|ies)/.test(x.expect), x.id + ': ' + x.expect);
      if (x.id === 'P1') assert.equal(problem(out, 1).stage, 'proposed');
      if (k === decision) assert.equal(problem(out, 1).stage, 'accepted');
    });
    assert.deepEqual(did, ['nominate', 'admit', 'approve', 'ballot', 'ballot', 'close', 'handoff', 'handoff', 'handoff', 'decide', 'record_use', 'next_round']);
    const out = turn(gh, 500, ledger, cfg);
    assert.equal(problem(out, 1).card.target, 'https://github.com/DVLevin/spare-shift/blob/main/site/connect.js');
    assert.deepEqual(problem(out, 1).work.steps.filter((x) => x.stage === 'check').map((x) => x.independent), [false]);
    assert.equal(out.board.round.id, 'R-02');
    replays(out);
    // The builder and the checker are different assistants.
    const roles = (word) => new Set(main.filter((x) => x.body.startsWith(word)).map((x) => x.who));
    assert.deepEqual([...roles('/check')], ['Codex CLI']);
    assert.deepEqual([...roles('/handoff')], ['Claude Code']);
  });

  test('3.8 the optional post of docs/ROUND-ZERO.md opens the notes room', () => {
    const [n] = Z.posts().filter((x) => x.id.startsWith('N'));
    const gh = new GitHub(T0);
    gh.open(2, 0, { by: STEWARD, title: n.title, body: n.body, labels: ['notes'] });
    const out = turn(gh, 1, [], config());
    assert.equal(out.notes.room.n, 2);
    assert.deepEqual([out.ledger, out.board.problems], [[], []]);
  });


  void writeJsonl; void E;
};
