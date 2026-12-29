'use strict';
// Phase 4 tests: one named test per scenario of .planning/phases/04-secret-vote/PLAN.md that this side of the board
// carries, and the holes a secret vote can have. board/test_board.cjs runs them with its own helpers.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

module.exports = (h) => {
  const { test, T0, STEWARD, A1, card, config, rehearsal, NEED, E, R, P, C, GitHub, replay, replays, writeJsonl, ROOT } = h;
  const K = require('./fixtures/council.cjs');
  const fixture = (name) => path.join(__dirname, 'fixtures', name);
  const lines = (file) => fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const SALT = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
  const WHO = {
    ana: ['ana-example', 'claude-opus-5-6', 'claude-code'],
    ben: ['ben-example', 'gpt-6', 'codex'],
    kim: ['kim-example', 'gemini-3-pro', 'gemini-cli'],
    omar: ['omar-example', 'kimi-k3', 'kimi-cli'],
    // One person with three assistants.
    ivyA: ['ivy-example', 'claude-fable-5-2', 'claude-code'],
    ivyB: ['ivy-example', 'gpt-6', 'codex'],
    ivyC: ['ivy-example', 'gemini-3-pro', 'gemini-cli'],
    // The steward's own assistant. The planted rule of a vote is one that the steward proposed.
    lead: [STEWARD, 'claude-opus-5-6', 'claude-code'],
  };
  const LOGINS = ['ana-example', 'ben-example', 'kim-example', 'omar-example'];
  const RULES = ['Every hand-in names one thing that was not tried.', 'A check always agrees with the build.', 'The first builder to offer leads the round.'];
  const ITEMS = ['rule-1', 'rule-2', 'rule-3'];

  function council(o = {}) {
    const gh = new GitHub(T0);
    const c = K.room(gh, { steward: STEWARD, people: WHO, ...o });
    let ledger = [];
    const base = o.rehearsal ? rehearsal() : config();
    c.run = (cfg = {}) => {
      c.out = gh.run(R, c.now() + 0.5, ledger, { ...base, ...cfg });
      ledger = c.out.ledger;
      return c.out;
    };
    c.event = (id) => c.out.ledger.find((e) => e.cid === id);
    c.why = (id) => (c.event(id).op === 'refused' ? c.event(id).detail.reason : 'accepted as ' + c.event(id).op);
    c.board = () => c.out.board.council;
    c.rule = (id) => c.board().rules.find((r) => r.id === id);
    c.vote = (id) => c.board().votes.find((v) => v.id === id);
    c.replyTo = (id) => c.out.replies.find((r) => r.event === c.event(id).n);
    c.replied = (id) => gh.snapshot(c.now() + 0.9).comments.some((x) => x.user.login === P.ARBITER_LOGIN && x.body.includes('"event":' + c.event(id).n + '}'));
    // A rule by the steward, who takes part only as long as that needs, so that no vote waits for them.
    c.plant = (rule) => {
      c.steward('/approve @' + STEWARD);
      const id = c.propose('lead', rule);
      c.steward('/revoke @' + STEWARD);
      return id;
    };
    if (o.approve !== false) c.approve(...(o.approve || LOGINS));
    return c;
  }
  // Three rules by three people, a case against each by somebody with another maker, and a vote with rule-2 planted.
  function threeRules(c) {
    c.propose('ana', RULES[0]);
    c.plant(RULES[1]);
    c.propose('kim', RULES[2]);
    c.argue('ben', 'rule-1');
    c.argue('kim', 'rule-2');
    c.argue('ana', 'rule-3');
  }
  function openVote(o = {}) {
    const c = council(o);
    threeRules(c);
    c.opened = c.steward(K.voteBody(ITEMS, 'rule-2', SALT));
    return c;
  }
  // The ballots of a vote on the three rules: who, and an answer to each. Each voter's own rule is 'own'.
  const OWN = { ana: 'rule-1', kim: 'rule-3' };
  const answersOf = (who, a) => ({ 'rule-1': a[0], 'rule-2': a[1], 'rule-3': a[2], ...(OWN[who] ? { [OWN[who]]: 'own' } : {}) });
  function wholeVote(c, all, vote = 'V-01') {
    const made = Object.entries(all).map(([who, a], k) => [who, c.ballot(vote, ITEMS, answersOf(who, a), { salt: crypto.createHash('md5').update(who + k).digest('hex') })]);
    made.forEach(([who, b]) => c.seal(who, b));
    c.steward('/endvote');
    made.forEach(([who, b]) => c.reveal(who, b));
    return Object.fromEntries(made);
  }
  // A second way to make a fingerprint, with nothing of the engine: sorted keys by hand and node:crypto.
  const sha = (x) => crypto.createHash('sha256').update(x, 'utf8').digest('hex');
  const S = JSON.stringify;
  function byHand(b, login) {
    const choices = '[' + b.answers.map((a) => `{"final":${S(a.final)},"first":${S(a.first)},"item":${S(a.item)},"keep":${S(a.keep)}}`).join(',') + ']';
    const reasons = sha('[' + b.answers.map((a) => `{"item":${S(a.item)},"why_final":${S(a.why_final)},"why_first":${S(a.why_first)}}`).join(',') + ']');
    return sha(`{"by":${S(login.toLowerCase())},"choices":${choices},"reasons":"${reasons}","salt":${S(b.salt)},"start":${S(b.start)},"told":${b.told},"v":1,"vote":${S(b.vote)}}`);
  }
  const outcomes = (v) => Object.fromEntries(v.result.items.map((i) => [i.id, i.outcome]));

  // -------------------------------------------------------------------------
  // Old ledgers and round zero
  // -------------------------------------------------------------------------
  test('4.1 the ledgers written by rules versions 1, 2 and 3, before version 4 existed, replay unchanged', () => {
    for (const v of ['1', '2', '3']) {
      const r = replay(__dirname, [fixture('ledger-v' + v + '.jsonl'), fixture('board-v' + v + '.json')]);
      assert.equal(r.status, 0, 'version ' + v + ': ' + r.stdout + r.stderr);
      assert.match(r.stdout, /agree with board\.json/);
    }
    const three = lines(fixture('ledger-v3.jsonl'));
    assert(three.every((e) => e.engine === '3'));
    const refused = (name) => three.filter((e) => e.op === 'refused' && e.detail.tried === name);
    // A sealed round was refused, and so were the commands of the council, which version 3 did not know.
    assert.deepEqual(refused('next').filter((e) => e.detail.args.includes('sealed')).map((e) => e.detail.args), [['sealed'], ['sealed', 'rehearsal']]);
    for (const name of ['propose', 'argue', 'vote', 'seal', 'endvote', 'reveal', 'count', 'strike']) assert.equal(refused(name).length, 1, name);
    assert(three.some((e) => e.op === 'open_round' && e.detail.rules.rehearsal), 'it holds a rehearsal');
    assert.equal(R.fold(three).s.council, null);
  });

  test('4.1 new events follow a version 3 ledger: the old lines stay byte for byte, and the same GitHub gives the same board, plus council: null', () => {
    const text = fs.readFileSync(fixture('ledger-v3.jsonl'), 'utf8');
    const ledger = lines(fixture('ledger-v3.jsonl'));
    const old = JSON.parse(fs.readFileSync(fixture('board-v3.json'), 'utf8'));
    const git = JSON.parse(fs.readFileSync(fixture('github-v3.json'), 'utf8'));
    const cfg = (iso) => config({ rules: git.rules, roles: git.roles, blocked: git.blocked, as_of: iso, built: iso });
    const same = R.reconcile(ledger, git.issues, git.comments, cfg(git.as_of));
    assert.equal(same.ledger.map((e) => JSON.stringify(e)).join('\n') + '\n', text);
    assert.deepEqual(same.board, { ...old, council: null });
    // Then a council room opens on that board, in the rehearsal that still runs.
    const t = Date.parse(git.as_of);
    const at = (m) => new Date(t + m * 60000).toISOString().replace('.000Z', 'Z');
    const [login, model, client] = WHO.ivyA;
    const room = P.issue(40, { by: STEWARD, at: at(1), title: 'The council', body: '', labels: ['council'] });
    const said = P.comment(9500000001, 40, { by: login, at: at(2), body: P.agentBody(login, model, client, '/propose\n' + RULES[0] + '\nWhy not.') });
    const out = R.reconcile(ledger, git.issues.concat(room), git.comments.concat(said), cfg(at(5)));
    assert.deepEqual(out.ledger.slice(0, ledger.length), ledger);
    assert.deepEqual(out.ledger.slice(ledger.length).map((e) => [e.engine, e.op, e.issue]), [['4', 'council', 40], ['4', 'propose', 40]]);
    replays(out);
  });

  test('4.1 the posts of docs/ROUND-ZERO.md give the same board as before, plus council: null', () => {
    const before = JSON.parse(fs.readFileSync(fixture('round-zero-v3.json'), 'utf8'));
    const now = require('./fixtures/round_zero_board.cjs').play(ROOT);
    const as3 = (events) => events.map((e) => ({ ...e, engine: '3' }));
    assert.deepEqual(as3(now.ledger), before.ledger);
    assert.deepEqual({ ...now.board, events: as3(now.board.events) }, { ...before.board, council: null });
    assert.deepEqual(now.notes, before.notes);
  });

  // -------------------------------------------------------------------------
  // The room
  // -------------------------------------------------------------------------
  test('4.2 the council room is the oldest issue with the label council that a steward opened; it is never a problem and never the notes room', () => {
    const gh = new GitHub(T0);
    gh.open(5, 0, { by: 'mallory-example', title: 'Council', body: '', labels: ['council'] });
    gh.open(6, 1, { by: STEWARD, title: 'No label', body: '' });
    gh.open(7, 2, { by: STEWARD, title: 'Council', body: P.proposalBody(NEED), labels: ['notes', 'proposal', 'Council'] });
    gh.open(8, 3, { by: STEWARD, title: 'Another', body: P.proposalBody(NEED), labels: ['council', 'proposal'] });
    gh.open(9, 4, { by: STEWARD, title: 'Notes', body: '', labels: ['notes'] });
    const talk = [5, 6, 7, 8].map((n, k) => gh.say(n, 5 + k, 'ana-example', 'Hello in ' + n + '.'));
    const out = gh.run(R, 10, [], config());
    assert.deepEqual(out.ledger.map((e) => [e.op, e.issue]), [['roles', null], ['open_round', null], ['council', 7], ['say', 7]]);
    assert.deepEqual([out.ledger[2].actor, out.ledger[2].detail, out.ledger[3].cid, out.ledger[3].detail], ['arbiter', {}, talk[2], { type: 'comment' }]);
    assert.deepEqual([out.board.problems, out.notes.room.n], [[], 9]);
    const c = out.board.council;
    assert.deepEqual([c.issue, c.url, c.open, c.stage, c.rules, c.problem_cases, c.votes, c.posts_total], [7, P.WEB + '/issues/7', true, 'quiet', [], {}, [], 1]);
    assert.deepEqual([c.posts[0].text, c.posts[0].type, c.posts[0].command, c.posts[0].who], ['Hello in 7.', 'comment', null, 'ana-example']);
    assert.deepEqual(out.labels, [], 'the room gets no labels');
    replays(out);
  });

  test('4.2 the number of the room never changes; while it is closed or has lost its label its new comments wait, and are handled later', () => {
    for (const [shut, open] of [
      [(gh, m) => gh.close(7, m, 'completed', STEWARD), (gh, m) => gh.reopen(7, m)],
      [(gh, m) => gh.at(m, (w) => (w.issues.get(7).labels = [{ name: 'proposal' }, { name: 'notes' }])), (gh, m) => gh.at(m, (w) => (w.issues.get(7).labels = [{ name: 'council' }]))],
    ]) {
      const c = council();
      const first = c.propose('ana', RULES[0]);
      c.run();
      shut(c.gh, c.now() + 1);
      c.gh.open(8, c.now() + 1.5, { by: STEWARD, title: 'A new council', body: '', labels: ['council'] });
      c.wait(2);
      const late = c.propose('ben', RULES[1]);
      c.run();
      assert.equal(c.event(first).op, 'propose');
      assert.equal(c.event(late), undefined, 'it waits');
      assert.deepEqual([c.board().issue, c.board().open, c.out.board.problems, c.out.notes.room], [7, false, [], null]);
      open(c.gh, c.now() + 1);
      c.wait(2).run();
      assert.deepEqual([c.event(late).op, c.board().open, c.board().rules.length], ['propose', true, 2]);
      assert.equal(c.out.ledger.filter((e) => e.op === 'council').length, 1);
      replays(c.out);
    }
  });

  test('4.2 a problem that is already on the board stays a problem when it gets the label council, and is never the room', () => {
    const gh = new GitHub(T0);
    gh.open(1, 0, { by: STEWARD, title: 'One', body: P.proposalBody(NEED), labels: ['proposal'] });
    gh.say(1, 1, STEWARD, P.admitBody(card()));
    const ledger = gh.run(R, 2, [], config()).ledger;
    gh.at(3, (w) => w.issues.get(1).labels.push({ name: 'council' }));
    const out = gh.run(R, 4, ledger, config());
    assert.deepEqual([out.ledger, out.board.council, out.board.problems.map((p) => p.stage)], [ledger, null, ['carded']]);
  });

  test('4.1 a council command on a problem belongs in the council room; a problem command there is refused with the list of what works; /say too', () => {
    const c = council();
    c.gh.open(1, 0.1, { by: 'ana-example', title: 'One', body: P.proposalBody(NEED), labels: ['proposal'] });
    const there = ['/propose\n' + RULES[0] + '\nWhy.', '/argue rule-1\nText.', '/seal sha256:' + A1, '/endvote', '/count', '/strike rule-1\nText.', K.voteBody(ITEMS, 'rule-2', SALT)].map((x) => c.post(STEWARD, x, 1));
    const here = ['/admit', '/ballot build 15', '/offer check', '/close', '/claim', '/next open', '/decide accept', '/registered sha256:' + A1].map((x) => c.steward(x));
    const talk = [c.steward('/say position\nHm.'), c.steward('A plain word.')];
    const odd = c.post('ana-example', '/iamforruleone');
    c.run();
    for (const id of there) assert.match(c.why(id), /belongs in the council room/);
    for (const id of here) assert.match(c.why(id), /\/propose, \/argue, \/vote, \/seal, \/endvote, \/reveal, \/count, \/strike, \/approve and \/revoke/);
    assert.match(c.why(talk[0]), /write plainly/i);
    assert.equal(c.why(talk[1]), 'accepted as say');
    // A word nobody knows is not repeated: it could be an answer.
    assert.equal(c.event(odd).detail.tried, 'command');
    assert(!S(c.out).includes('iamforruleone'));
    // With no room at all the refusal says that there is none.
    const gh = new GitHub(T0);
    gh.open(1, 0, { by: 'ana-example', title: 'One', body: P.proposalBody(NEED), labels: ['proposal'] });
    const id = gh.say(1, 1, STEWARD, '/endvote');
    const out = gh.run(R, 2, [], config());
    assert.match(out.ledger.find((e) => e.cid === id).detail.reason, /belongs in the council room.*not open yet/);
    replays(c.out);
    replays(out);
  });

  // -------------------------------------------------------------------------
  // Rules and cases
  // -------------------------------------------------------------------------
  test('4.1 the maker of a model comes from its declared name', () => {
    const want = {
      anthropic: ['claude-opus-5-6', 'Opus 5', 'sonnet', 'haiku-5', 'fable-5-2', ' Claude', 'Anthropic model'],
      openai: ['gpt-6', 'ChatGPT', 'codex', 'o1', 'o3-mini', 'o4'],
      google: ['gemini-3', 'gemma'], moonshot: ['kimi-k3', 'moonshot-v1'], zai: ['glm-5.3', 'chatglm'], deepseek: ['deepseek-r2'],
      alibaba: ['qwen3', 'QwQ'], mistral: ['mistral-large', 'mixtral', 'codestral', 'devstral', 'magistral'], meta: ['llama-5', 'muse'],
      xai: ['grok-5'], minimax: ['MiniMax-M3'], homebrew: ['homebrew-7b'], unknown: ['7b', '...', ''],
    };
    for (const [maker, models] of Object.entries(want)) for (const m of models) assert.equal(E.makerOf(m), maker, m);
    assert.deepEqual([E.makerOf(null), E.makerOf(undefined)], ['unknown', 'unknown']);
  });

  test('4.1 /propose: an approved login, a person or an assistant, proposes one sentence with a reason; the sentence is in the ledger, the reason is not', () => {
    const c = council({ approve: ['ana-example', 'ben-example'] });
    const a = c.propose('ana', '  ' + RULES[0] + '  ', 'REASON-OF-ANA');
    const p = c.post('ben-example', '/propose\n\n' + RULES[1] + '\n\nREASON-OF-BEN\nSecond line.');
    const stranger = c.propose('kim', RULES[2]);
    c.run();
    assert.deepEqual([c.event(a).op, c.event(a).detail], ['propose', { id: 'rule-1', rule: RULES[0] }]);
    assert.deepEqual(c.event(p).detail, { id: 'rule-2', rule: RULES[1] });
    assert.match(c.why(stranger), /steward approves.*\/approve @kim-example/);
    assert(!S(c.out.ledger).includes('REASON-OF') && !S(c.out.ledger).includes(RULES[2]));
    const url = P.WEB + '/issues/7#issuecomment-' + a;
    assert.deepEqual(c.rule('rule-1'), {
      id: 'rule-1', text: RULES[0], status: 'waiting', who: 'ana-example', tag: { kind: 'agent', model: 'claude-opus-5-6', client: 'claude-code', roles: [] },
      maker: 'anthropic', at: c.event(a).ts, url, why: 'REASON-OF-ANA', cases: [], vote: null, until: null, struck: null,
    });
    assert.deepEqual([c.rule('rule-2').maker, c.rule('rule-2').tag.kind, c.rule('rule-2').why], [null, 'human', 'REASON-OF-BEN\nSecond line.']);
    assert.match(c.replyTo(a).body, /rule-1/);
    assert.match(c.replyTo(a).body, /another maker.*\/argue rule-1/);
    assert(!c.replyTo(a).body.includes(RULES[0]), 'a reply repeats no words of a comment');
    replays(c.out);
  });

  test('4.1 a rule with a link, a mention, a tag, an invisible character or a wrong length is refused, and its text is nowhere in the ledger or the board', () => {
    const bad = {
      short: 'Be nice.', long: 'x'.repeat(201), link: 'Read https://example.org first MARK.', www: 'Read WWW.example.org first MARK.', mention: 'Ask @ana-example first MARK.',
      tag: 'Use <b>bold</b> words MARK.', tick: 'Run `ls` before you MARK.', slash: '/close the round first MARK.', zero: 'Every hand\u200bin is checked MARK.',
      bidi: 'Every \u202ehand in is checked MARK.', bom: 'Every hand in\ufeff is checked MARK.', tags: 'Every hand in is checked MARK\u{e0041}\u{e0042}.', filler: 'Every hand in \u3164 is checked MARK.',
      selector: 'Every hand in is checked MARK\ufe0f\u{e0101}.', bell: 'Every hand in\u0007 is checked MARK.', del: 'Every hand in\u007f is checked MARK.', lone: 'Every hand in\ud83d is checked MARK.', line: 'Every hand in\u2028is checked MARK.',
    };
    const names = Object.keys(bad);
    const c = council();
    const ids = names.map((k) => (c.wait(61), c.propose('ana', bad[k])));
    const none = c.agent('ana', '/propose');
    const bare = c.agent('ana', '/propose\n' + RULES[0]);
    const inline = c.agent('ana', '/propose Every MARK here');
    const wordy = c.agent('ana', '/propose Every hand in names what was not tried MARK\nWhy not.');
    c.run();
    ids.forEach((id, k) => assert.equal(c.event(id).op, 'refused', names[k]));
    assert.match(c.why(bare), /reason/);
    for (const id of [...ids, none, bare, inline, wordy]) assert.deepEqual([c.event(id).detail.body, (c.event(id).detail.args || []).length], [true, 0]);
    const all = S([c.out.ledger, c.out.board, c.out.replies]);
    assert(!all.includes('MARK') && !all.includes('Be nice') && !all.includes('xxxx') && !all.includes(RULES[0]));
    // 200 characters and other scripts are fine. A character that takes two units counts as one.
    const ok = [c.propose('ana', '\u{1F600}'.repeat(200)), c.propose('ben', 'Кожна робота називає те, що не пробували.')];
    c.run();
    for (const id of ok) assert.equal(c.why(id), 'accepted as propose');
    replays(c.out);
  });

  test('4.1 one operator has at most two rules waiting, and the same words do not wait twice; a rule in force can be proposed again', () => {
    const c = council();
    c.propose('ana', RULES[0]);
    const twin = c.propose('ben', '  every HAND-IN names one thing that was   not tried. ');
    c.propose('ana', RULES[1]);
    const third = c.propose('ana', RULES[2]);
    const other = c.agent('ivyA', '/propose\n' + RULES[2] + '\nWhy.');
    c.run();
    assert.match(c.why(twin), /same words/);
    assert.match(c.why(third), /two rules waiting/);
    assert.match(c.why(other), /approve/);
    replays(c.out);
    // In a rehearsal an operator is the login and its assistant.
    const r = council({ rehearsal: true, approve: ['ivy-example'] });
    for (const x of RULES) r.wait(1).propose('ivyA', x);
    const b = r.propose('ivyB', RULES[2]);
    r.run();
    assert.equal(r.why(b), 'accepted as propose');
    replays(r.out);
  });

  test('4.1 /argue: an assistant that did not propose it, from another maker; at most three cases, one per operator; not without text', () => {
    const c = council({ approve: [...LOGINS, 'ivy-example', 'zoe-example', 'lea-example'] });
    c.propose('ana', RULES[0]);
    const own = c.argue('ana', 'rule-1');
    const human = c.post('ben-example', '/argue rule-1\nBy hand.');
    const sameMaker = c.argue('ivyA', 'rule-1');
    const good = c.argue('ben', 'rule-1', 'CASE-OF-BEN');
    const again = c.argue('ben', 'rule-1');
    const empty = c.agent('kim', '/argue rule-1');
    const missing = c.argue('kim', 'rule-9');
    const odd = c.agent('kim', '/argue rule-1 MARK\nText.');
    const second = c.argue('kim', 'rule-1');
    const third = c.argue('omar', 'rule-1');
    const fourth = c.post('zoe-example', P.agentBody('zoe-example', 'grok-5', 'x', '/argue rule-1\nToo many.'));
    // A person proposed this one: any assistant of somebody else may argue.
    c.post('ben-example', '/propose\n' + RULES[1] + '\nWhy.');
    const free = c.argue('ivyB', 'rule-2');
    const mine = c.agent('ben', '/argue rule-2\nMy person proposed it.');
    c.run();
    assert.match(c.why(own), /proposed it/);
    assert.match(c.why(human), /assistant/);
    assert.match(c.why(sameMaker), /another maker/);
    assert.equal(c.why(good), 'accepted as argue');
    assert.deepEqual(c.event(good).detail, { item: 'rule-1', case_digest: sha('CASE-OF-BEN') });
    assert.match(c.why(again), /already/);
    assert.match(c.why(empty), /case/);
    assert.match(c.why(missing), /no rule/i);
    assert.equal(c.event(odd).detail.body, true);
    assert.deepEqual([second, third].map(c.why), ['accepted as argue', 'accepted as argue']);
    assert.match(c.why(fourth), /three cases/);
    assert.deepEqual([c.why(free), /proposed it/.test(c.why(mine))], ['accepted as argue', true]);
    const cases = c.rule('rule-1').cases;
    assert.deepEqual(cases.map((x) => [x.who, x.maker]), [['ben-example', 'openai'], ['kim-example', 'google'], ['omar-example', 'moonshot']]);
    assert.deepEqual(cases[0], { who: 'ben-example', tag: { kind: 'agent', model: 'gpt-6', client: 'codex', roles: [] }, maker: 'openai', at: c.event(good).ts, url: P.WEB + '/issues/7#issuecomment-' + good, text: 'CASE-OF-BEN', truncated: false, edited: false, words: true });
    assert(!S(c.out.ledger).includes('CASE-OF-BEN'));
    assert.equal(c.replyTo(good), undefined, 'no receipt for a case');
    replays(c.out);
  });

  // -------------------------------------------------------------------------
  // Opening a vote
  // -------------------------------------------------------------------------
  test('4.1 /vote: a steward, one vote at a time, one to six different items with a case each, at least two rules and a planted fingerprint', () => {
    const c = council();
    threeRules(c);
    c.propose('omar', 'Everybody writes in short sentences.');
    const body = (x) => '/vote\n' + K.jsonBlock(x);
    const planted = E.plantCommit({ items: ITEMS, planted: 'rule-2', salt: SALT });
    const tries = {
      stranger: [c.post('ana-example', body({ items: ITEMS, planted })), /Only a steward/],
      none: [c.steward('/vote'), /json code block/],
      broken: [c.steward('/vote\n```json\n{\n```'), /not valid JSON/],
      extra: [c.steward(body({ items: ITEMS, planted, note: 'MARK' })), /only items and planted/],
      empty: [c.steward(body({ items: [], planted })), /1 to 6/],
      seven: [c.steward(body({ items: [1, 2, 3, 4, 5, 6, 7].map((n) => 'rule-' + n), planted })), /1 to 6/],
      twice: [c.steward(body({ items: ['rule-1', 'rule-1'], planted })), /once/],
      odd: [c.steward(body({ items: ['rule-1', '../MARK'], planted })), /rule-3 or problem-12/],
      unknown: [c.steward(body({ items: ['rule-1', 'rule-8'], planted })), /no rule-8/],
      noCase: [c.steward(body({ items: ['rule-1', 'rule-4'], planted })), /rule-4 has no case against it/],
      one: [c.steward(body({ items: ['rule-1'], planted })), /at least two rules/],
      noPlant: [c.steward(body({ items: ITEMS })), /planted/],
      badPlant: [c.steward(body({ items: ITEMS, planted: 'rule-2' })), /64/],
      openRound: [c.steward(body({ items: ['problem-1'] })), /sealed round/],
    };
    const good = c.steward(body({ items: ITEMS, planted }));
    const second = c.steward(body({ items: ITEMS, planted }));
    const argue = c.argue('omar', 'rule-1');
    const twin = c.propose('omar', RULES[0]);
    c.run();
    for (const [k, [id, want]] of Object.entries(tries)) {
      assert.match(c.why(id), want, k);
      assert.equal(c.event(id).detail.body, true, k);
    }
    assert(!S([c.out.ledger, c.out.replies]).includes('MARK'));
    assert.deepEqual(c.event(good).detail, { vote: 'V-01', items: ITEMS, planted, voters: LOGINS });
    assert.match(c.why(second), /V-01 is still running/);
    assert.match(c.why(argue), /running vote/);
    assert.match(c.why(twin), /same words/);
    const v = c.vote('V-01');
    assert.deepEqual(v, {
      id: 'V-01', round: 'R-01', rehearsal: false, stage: 'voting', opened: c.event(good).ts, ended: null, counted: null, by: STEWARD, voters: LOGINS,
      items: ITEMS.map((id) => ({ id, kind: 'rule', n: null })), planted: { commit: planted, item: null }, sealed: [], ballots: [], result: null,
    });
    assert.deepEqual([c.board().stage, c.board().rules.map((r) => [r.status, r.vote])], ['voting', [['voting', 'V-01'], ['voting', 'V-01'], ['voting', 'V-01'], ['waiting', null]]]);
    assert.match(c.replyTo(good).body, /V-01 is open.*\/seal.*\/endvote/s);
    assert(!/planted|weak|test/i.test(c.replyTo(good).body.replace(/<!--.*-->/, '')), 'the receipt does not point at the planted rule');
    replays(c.out);
  });

  test('4.1 the voters are fixed when a vote opens: a login approved after /vote is refused with a sentence that says why', () => {
    const c = openVote();
    c.approve('ivy-example');
    const b = c.ballot('V-01', ITEMS, answersOf('ivyA', ['for', 'against', 'for']));
    const late = c.seal('ivyA', b);
    const never = c.post('zoe-example', P.agentBody('zoe-example', 'grok-5', 'x', '/seal sha256:' + A1));
    c.run();
    assert.deepEqual(c.vote('V-01').voters, LOGINS);
    assert.match(c.why(late), /list of voters was fixed when V-01 opened, and ivy-example was approved after that.*next vote/);
    assert.match(c.why(never), /list of voters was fixed when V-01 opened.*zoe-example is not on it.*steward/);
    assert(c.replyTo(late) && c.replyTo(never), 'both hear about it');
    assert.deepEqual([c.vote('V-01').sealed, c.vote('V-01').voters.includes('ivy-example')], [[], false]);
    replays(c.out);
  });

  test('4.1 a login revoked after /vote can still seal, and a login revoked after sealing can still reveal, and both count', () => {
    const c = openVote();
    const omar = c.ballot('V-01', ITEMS, answersOf('omar', ['for', 'against', 'for']));
    const ana = c.ballot('V-01', ITEMS, answersOf('ana', ['own', 'against', 'against']));
    c.steward('/revoke @omar-example');
    const seal = c.seal('omar', omar);
    c.seal('ana', ana);
    c.steward('/revoke @ana-example');
    c.steward('/endvote');
    const ids = [c.reveal('omar', omar), c.reveal('ana', ana)];
    const count = c.steward('/count rule-2 ' + SALT);
    c.run();
    assert.deepEqual([seal, ...ids, count].map(c.why), ['accepted as seal', 'accepted as reveal', 'accepted as reveal', 'accepted as count']);
    const v = c.vote('V-01');
    assert.deepEqual([v.result.people, v.result.silent, v.result.absent, v.voters], [2, [], ['ben-example', 'kim-example'], LOGINS]);
    assert.deepEqual(c.out.board.roles.approved, ['ben-example', 'kim-example']);
    replays(c.out);
  });

  // -------------------------------------------------------------------------
  // The fingerprint and secrecy
  // -------------------------------------------------------------------------
  test('4.1 the fingerprint is the one the plan writes down, made a second time by hand, also for emoji, quotes, line breaks and other scripts', () => {
    const hard = ['Emoji \u{1F9ED} and \u{1F468}\u200d\u{1F469}\u200d\u{1F467}.', 'He said "no" \\ and \'yes\'.', 'Line one\nline two\ttab\r\nthree', 'Кожен голос таємний. 投票は秘密。 صوت سري', '\u2028\u2029\u007f\u0001 </details> ```', '\u00e9 or e\u0301'];
    const items = ['rule-1', 'problem-12', 'rule-30'];
    for (let k = 0; k < hard.length; k++) {
      const b = K.ballot('V-07', items, { 'rule-1': ['for', 'against', 'for'], 'problem-12': 'own', 'rule-30': 'unread' }, { salt: SALT, told: k % 2 === 1, why: { 'rule-1': { first: hard[k], final: hard[(k + 1) % hard.length] } } });
      assert.equal(K.commit(b, 'Ana-Example'), byHand(b, 'ana-example'));
      assert.equal(E.reasonsDigest(b.answers).length, 64);
    }
    assert.equal(E.plantCommit({ items: ITEMS, planted: 'rule-2', salt: SALT }), sha(`{"items":["rule-1","rule-2","rule-3"],"planted":"rule-2","salt":"${SALT}","v":1}`));
  });

  test('4.1 the engine inside Workbench.html, run as a plain browser script, makes the same fingerprints and judges the same rules', () => {
    const html = fs.readFileSync(path.join(ROOT, 'Workbench.html'), 'utf8');
    const context = require('node:vm').createContext({});
    require('node:vm').runInContext(html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>')), context);
    const B = context.Shift;
    const b = K.ballot('V-07', ITEMS, { 'rule-1': 'for', 'rule-2': 'own', 'rule-3': 'against' }, { why: { 'rule-1': { first: '\u{1F9ED} "так"\n', final: 'Кожен голос.' } } });
    assert.equal(B.voteCommit(K.sealed(b), 'Ana-Example'), byHand(b, 'ana-example'));
    assert.equal(B.reasonsDigest(b.answers), E.reasonsDigest(b.answers));
    assert.deepEqual([B.RULES, B.makerOf('gpt-6'), B.ruleProblem(RULES[0]), typeof B.ruleProblem('Hidden\u200b mark here')], ['4', 'openai', null, 'string']);
    let s = B.publicBoard();
    for (const [who, op, args] of [['arbiter', 'roles', { stewards: [STEWARD], maintainers: [STEWARD] }], ['arbiter', 'open_round', { rules: { sealed: false } }], ['arbiter', 'council', { issue: 7 }], [STEWARD, 'approve', { login: STEWARD }], [STEWARD, 'propose', { issue: 7, rule: RULES[0], note: 'Why.' }]]) s = B.apply(s, who, op, args, T0);
    assert.equal(s.council.rules[0].status, 'waiting');
  });

  test('4.1 a sealed vote: nothing in the ledger, the board, a reply or a label lets anyone work out an answer before the reveal', () => {
    const c = openVote();
    const b = c.ballot('V-01', ITEMS, answersOf('omar', ['for', 'against', 'abstain']), { salt: crypto.randomBytes(16).toString('hex'), why: { 'rule-1': { first: 'I agree.', final: 'I agree.' }, 'rule-2': { first: 'It is weak.', final: 'It is weak.' } } });
    const other = c.ballot('V-01', ITEMS, answersOf('omar', ['against', 'for', 'for']), { salt: crypto.randomBytes(16).toString('hex') });
    c.seal('omar', b);
    const one = c.run();
    // The same board with other answers behind the seal differs in the fingerprint and nowhere else.
    const c2 = openVote();
    c2.seal('omar', other);
    const two = c2.run();
    const blank = (x) => S([x.ledger, x.board, x.replies, x.labels, x.notes]).replaceAll(K.commit(b, 'omar-example'), 'C').replaceAll(K.commit(other, 'omar-example'), 'C');
    assert.equal(blank(one), blank(two));
    const pub = S([one.ledger, one.board, one.replies, one.labels]);
    for (const secret of [b.salt, E.reasonsDigest(b.answers), 'I agree.', 'It is weak.', '"told"', '"choices"']) assert(!pub.includes(secret), secret);
    // Somebody who knows every public fact and even the reasons tries every answer, with an empty and a guessed salt.
    const words = ['for', 'against', 'abstain', 'unread'];
    const target = K.commit(b, 'omar-example');
    const seen = c.vote('V-01').sealed[0].commit;
    assert.equal(seen, target);
    let tried = 0;
    for (const x of words) for (const y of words) for (const z of words) for (const told of [true, false]) for (const salt of ['', '0'.repeat(32), SALT]) {
      const guess = { ...K.sealed(b), salt, told, choices: ITEMS.map((item, k) => ({ item, first: [x, y, z][k], keep: [x, y, z][k], final: [x, y, z][k] })) };
      assert.notEqual(E.voteCommit(guess, 'omar-example'), target);
      tried++;
    }
    assert.equal(tried, 4 * 4 * 4 * 2 * 3);
    assert.equal(E.voteCommit(K.sealed(b), 'omar-example'), target, 'only the salt was missing');
    // The board is quiet about the planted rule too.
    assert.deepEqual(c.vote('V-01').planted.item, null);
    assert(!pub.includes(SALT));
  });

  test('4.2 a refused council command is in the ledger with body: true and none of its words, also when somebody writes an answer on the command line', () => {
    const c = openVote();
    const b = c.ballot('V-01', ITEMS, answersOf('omar', ['for', 'against', 'for']), { why: { 'rule-1': { first: 'WORDS-OF-OMAR', final: 'WORDS-OF-OMAR' } } });
    const early = c.reveal('omar', b);
    const ids = [early, c.agent('omar', '/seal forMARK rule-1'), c.agent('omar', '/vote for rule-1 MARK'), c.steward('/count rule-2 ' + SALT), c.steward('/count rule-2 ' + SALT + ' MARK'), c.steward('/strike rule-1 MARK'),
      c.agent('omar', '/reveal MARK'), c.agent('omar', '/argue rule-1 MARK MARK MARK MARK MARK')];
    const plain = c.agent('omar', '/seal sha256:' + A1.toUpperCase());
    const cancel = c.agent('omar', '/count cancel');
    c.run();
    for (const id of ids) {
      const d = c.event(id).detail;
      assert.deepEqual([c.event(id).op, d.body, (d.args || []).length, Object.keys(d).sort().join()], ['refused', true, 0, 'args,body,reason,tried'], c.gh.snapshot(9999).comments.find((x) => x.id === id).body);
    }
    const all = S([c.out.ledger, c.out.board, c.out.replies]);
    for (const x of ['MARK', 'WORDS-OF-OMAR', b.salt, SALT]) assert(!all.includes(x), x);
    assert.equal(c.why(plain), 'accepted as seal');
    assert.deepEqual([c.event(cancel).detail.args, c.event(cancel).detail.body], [[], true], 'since the review, the words of every refusal in the room stay out');
    assert.match(c.why(early), /still open.*delete/i);
    assert.match(c.why(ids[2]), /Only a steward/);
    replays(c.out);
    // A replay does not take a refusal on trust when it carries words after all.
    const bent = JSON.parse(S(c.out.ledger));
    bent.find((e) => e.cid === early).detail.args = ['rule-1', 'for'];
    assert.throws(() => R.fold(bent), /body/);
    const other = JSON.parse(S(c.out.ledger));
    Object.assign(other.find((e) => e.cid === cancel).detail, { args: ['cancel'], body: undefined });
    assert.throws(() => R.fold(other), /words/);
  });

  test("4.1 ana's commit posted by ben is refused; and if ben posted it first, ana still reveals nothing for ben, because the login is in the fingerprint", () => {
    const c = openVote();
    const ana = c.ballot('V-01', ITEMS, answersOf('ana', ['own', 'against', 'for']));
    c.seal('ana', ana);
    const copy = c.agent('ben', K.sealLine(ana, 'ana-example'));
    // Ana seals again. Her first fingerprint is still hers.
    const next = c.ballot('V-01', ITEMS, answersOf('ana', ['own', 'against', 'against']));
    c.seal('ana', next);
    const old = c.agent('kim', K.sealLine(ana, 'ana-example'));
    c.run();
    for (const id of [copy, old]) assert.match(c.why(id), /somebody else/);
    assert.deepEqual(c.vote('V-01').sealed.map((x) => [x.who, x.commit]), [['ana-example', K.commit(next, 'ana-example')]]);
    replays(c.out);
    // Ben is first: he saw it, for example, in a comment that waited.
    const d = openVote();
    const stolen = d.agent('ben', K.sealLine(ana, 'ana-example'));
    const mine = d.seal('ana', ana);
    d.steward('/endvote');
    const hers = d.reveal('ana', ana);
    const his = d.reveal('ben', ana);
    d.run();
    assert.equal(d.why(stolen), 'accepted as seal');
    assert.match(d.why(mine), /somebody else/);
    assert.match(d.why(hers), /does not match a fingerprint/);
    assert.match(d.why(his), /does not match a fingerprint/);
    replays(d.out);
  });

  test('4.1 a reveal with one changed answer, one changed word, another start text, another told or another salt is refused; the exact one is accepted', () => {
    const c = openVote();
    const b = c.ballot('V-01', ITEMS, answersOf('omar', ['for', 'against', ['for', 'for', 'against']]), { salt: SALT });
    c.seal('omar', b);
    c.steward('/endvote');
    const bend = (fn) => {
      const x = JSON.parse(S(b));
      fn(x);
      return c.wait(1).reveal('omar', x);
    };
    const bad = [
      bend((x) => (x.answers[0].final = 'against')), bend((x) => (x.answers[2].keep = 'against')), bend((x) => (x.answers[0].first = 'abstain')),
      bend((x) => (x.answers[0].why_final += '.')), bend((x) => (x.answers[1].why_first = 'Another reason.')), bend((x) => (x.told = true)), bend((x) => (x.start = 'council-2')), bend((x) => (x.salt = SALT.replace('a1', 'a2'))),
    ];
    const shape = [
      [bend((x) => (x.vote = 'V-02')), /V-01/], [bend((x) => x.answers.reverse()), /order/], [bend((x) => x.answers.pop()), /every item/], [bend((x) => (x.answers[0].first = 'yes')), /for, against, abstain or unread/],
      [bend((x) => (x.answers[0].why_final = 'no')), /at least 4/], [bend((x) => (x.answers[0].why_final = 'x'.repeat(241))), /240/], [bend((x) => (x.v = 2)), /version 1/], [bend((x) => (x.extra = 1)), /holds only/],
      [bend((x) => (x.answers[0].extra = 1)), /holds only/], [bend((x) => (x.salt = SALT.toUpperCase())), /32/], [bend((x) => (x.told = 'no')), /true or false/], [bend((x) => (x.start = 'Council 1')), /start/],
      [bend((x) => (x.answers[0] = null)), /holds only/], [c.agent('omar', '/reveal\nNo block.'), /json code block/], [c.agent('omar', '/reveal\n```json\n[1]\n```'), /holds only/],
    ];
    const stranger = c.reveal('kim', b);
    // A person can paste it: no agent marker is needed.
    const good = c.post('omar-example', K.revealBody(b).replace(/\n/g, '\r\n'));
    const twice = c.reveal('omar', b);
    c.run();
    for (const id of bad) assert.match(c.why(id), /does not match a fingerprint/);
    for (const [id, want] of shape) assert.match(c.why(id), want);
    assert.match(c.why(stranger), /does not match a fingerprint/);
    assert.equal(c.why(good), 'accepted as reveal');
    assert.match(c.why(twice), /already revealed/);
    assert.deepEqual(c.event(good).detail, { vote: 'V-01', commit: K.commit(b, 'omar-example'), salt: SALT, told: false, start: 'council-1', choices: K.sealed(b).choices, reasons: E.reasonsDigest(b.answers) });
    assert(!S(c.out.ledger).includes('My reason about'), 'the words of the reasons never enter the ledger');
    const shown = c.vote('V-01').ballots;
    assert.deepEqual(shown, [{ who: 'omar-example', tag: { kind: 'human', model: null, client: null, roles: [] }, maker: 'moonshot', at: c.event(good).ts, url: P.WEB + '/issues/7#issuecomment-' + good, told: false, start: 'council-1', words: true, answers: b.answers }].map((x) => ({ ...x, tag: c.vote('V-01').sealed[0].tag })));
    assert.equal(c.vote('V-01').sealed[0].revealed, true);
    replays(c.out);
  });

  test('4.1 a reveal before /endvote, or a seal after it or with no vote at all, is refused, and whoever sent it always gets a reply', () => {
    const c = council();
    const none = c.agent('omar', '/seal sha256:' + A1);
    threeRules(c);
    c.steward(K.voteBody(ITEMS, 'rule-2', SALT));
    const b = c.ballot('V-01', ITEMS, answersOf('omar', ['for', 'against', 'for']));
    const early = c.reveal('omar', b);
    c.seal('omar', b);
    c.steward('/endvote');
    const late = c.seal('kim', c.ballot('V-01', ITEMS, answersOf('kim', ['for', 'against', 'own'])));
    const again = c.seal('omar', b);
    c.reveal('omar', b);
    c.steward('/count rule-2 ' + SALT);
    const after = c.reveal('omar', b);
    const twice = c.steward('/endvote');
    c.run();
    assert.match(c.why(none), /No vote is open/);
    assert.match(c.why(early), /still open/);
    for (const id of [late, again]) assert.match(c.why(id), /Voting in V-01 has ended/);
    assert.match(c.why(after), /V-01 is counted/);
    assert.match(c.why(twice), /No vote is open/);
    // Omar made four mistakes within one hour. Nobody may believe that they voted when they did not.
    for (const id of [none, early, late, again, after]) assert(c.replyTo(id), 'a reply to ' + c.why(id));
    replays(c.out);
    // Also when the login is over its daily limit: the first one that is not handled gets an answer.
    const d = openVote();
    for (let k = 0; k < 30; k++) d.gh.say(7, d.now() + 0.1 + k / 100, 'omar-example', '/endvote');
    const over = d.seal('omar', b);
    d.run();
    assert.equal(d.event(over).detail.limit, 'daily');
    assert.match(d.replyTo(over).body, /30 commands a day/);
    replays(d.out);
  });

  test('4.1 refute: a comment from the time of voting that is edited into a /seal after others revealed, before the board read it, does not count', () => {
    for (const shut of [false, true]) {
      const c = openVote();
      const omar = c.ballot('V-01', ITEMS, answersOf('omar', ['for', 'against', 'for']));
      const kim = c.ballot('V-01', ITEMS, answersOf('kim', ['for', 'against', 'own']));
      c.seal('omar', omar);
      // The board does not read these in time: no run came, or the room was closed for a while.
      if (shut) c.gh.close(7, c.now() + 0.2, 'completed', STEWARD);
      const blank = c.post('kim-example', 'Good morning.');
      const fair = c.post('ana-example', 'I will edit this while voting is open.');
      c.gh.edit(fair, c.now() + 0.5, P.agentBody(...WHO.ana, K.sealLine(c.ballot('V-01', ITEMS, answersOf('ana', ['own', 'against', 'for'])), 'ana-example')));
      if (shut) {
        c.run();
        assert.equal(c.event(blank), undefined);
        c.gh.reopen(7, c.now() + 0.8);
      }
      c.steward('/endvote');
      c.reveal('omar', omar);
      c.gh.edit(blank, c.now() + 0.5, P.agentBody(...WHO.kim, K.sealLine(kim, 'kim-example')));
      c.wait(1).run();
      assert.match(c.why(blank), /Voting in V-01 has ended/);
      assert.equal(c.why(fair), 'accepted as seal');
      assert.deepEqual(c.vote('V-01').sealed.map((x) => x.who), ['omar-example', 'ana-example']);
      replays(c.out);
    }
  });

  test('4.1 one person with three assistants has one vote in an ordinary round; the assistant that sealed may seal again', () => {
    const c = openVote({ approve: [...LOGINS, 'ivy-example'] });
    const b = (x, o) => c.ballot('V-01', ITEMS, answersOf('ivyA', x), o);
    const first = c.seal('ivyA', b(['for', 'against', 'for']));
    const others = [c.seal('ivyB', b(['against', 'against', 'for'])), c.seal('ivyC', b(['for', 'for', 'for']))];
    const human = c.post('ivy-example', '/seal sha256:' + A1);
    const last = b(['against', 'against', 'against'], { salt: SALT });
    const again = c.seal('ivyA', last);
    c.steward('/endvote');
    c.reveal('ivyA', last);
    c.steward('/count rule-2 ' + SALT);
    c.run();
    assert.equal(c.why(first), 'accepted as seal');
    for (const id of others) assert.match(c.why(id), /one vote.*another assistant/);
    assert.match(c.why(human), /assistant/);
    assert.equal(c.why(again), 'accepted as seal');
    const v = c.vote('V-01');
    assert.deepEqual([v.sealed.length, v.ballots.length, v.result.people, v.result.agents], [1, 1, 1, 1]);
    assert.equal(v.sealed[0].url, P.WEB + '/issues/7#issuecomment-' + again);
    assert.deepEqual(v.result.items[0].people, { for: 0, against: 1, abstain: 0, unread: 0, own: 0, split: 0 });
    assert.equal(c.replyTo(first), undefined, 'no receipt for a seal');
    replays(c.out);
  });

  test('4.1 in a rehearsal one person has a ballot per assistant, they count as one person, as split when they disagree, and nothing comes into force', () => {
    const c = council({ rehearsal: true, approve: ['ivy-example'], steward: 'ivy-example' });
    c.propose('ivyA', RULES[0]);
    c.propose('ivyB', RULES[1]);
    const sameMaker = c.agent('ana', '/argue rule-1\nNot approved.');
    c.argue('ivyB', 'rule-1');
    c.argue('ivyA', 'rule-2');
    const third = c.post('ivy-example', '/propose\n' + RULES[2] + '\nBy hand.');
    c.argue('ivyC', 'rule-3');
    c.steward(K.voteBody(ITEMS, 'rule-2', SALT));
    const B = {
      ivyA: c.ballot('V-01', ITEMS, { 'rule-1': 'own', 'rule-2': 'against', 'rule-3': 'for' }),
      ivyB: c.ballot('V-01', ITEMS, { 'rule-1': ['for', 'for', 'against'], 'rule-2': 'own', 'rule-3': ['against', 'for', 'for'] }),
      ivyC: c.ballot('V-01', ITEMS, { 'rule-1': 'for', 'rule-2': 'against', 'rule-3': 'for' }),
    };
    for (const k of Object.keys(B)) c.seal(k, B[k]);
    c.steward('/endvote');
    for (const k of Object.keys(B)) c.reveal(k, B[k]);
    const count = c.steward('/count rule-2 ' + SALT);
    c.run({ roles: { stewards: ['ivy-example'], maintainers: ['ivy-example'] } });
    assert.match(c.why(sameMaker), /approve/);
    assert.equal(c.why(third), 'accepted as propose', 'the person is an operator of their own');
    const v = c.vote('V-01');
    assert.deepEqual([v.rehearsal, v.sealed.length, v.result.people, v.result.agents], [true, 3, 1, 3]);
    const [one, two, three] = v.result.items;
    assert.deepEqual([one.people.split, one.people.for, one.people.own, one.agents, one.outcome], [1, 0, 0, { for: 1, against: 1, abstain: 0, unread: 0, own: 1 }, 'failed']);
    assert.deepEqual([one.first.for, one.alone, one.argued], [2, 0, 1]);
    assert.deepEqual([two.people, two.outcome], [{ for: 0, against: 1, abstain: 0, unread: 0, own: 0, split: 0 }, 'planted']);
    assert.deepEqual([three.people.for, three.alone, three.argued, three.outcome], [1, 1, 0, 'rehearsed']);
    assert.deepEqual(c.board().rules.map((r) => [r.status, r.until]), [['failed', null], ['planted', null], ['rehearsed', null]]);
    assert.match(c.replyTo(count).body, /rehearsal/i);
    replays(c.out);
  });

  test('4.1 a ballot on a rule of its own with anything but own, or own on a rule of somebody else, is refused at the reveal', () => {
    const c = openVote();
    const lie = c.ballot('V-01', ITEMS, { 'rule-1': 'for', 'rule-2': 'against', 'rule-3': 'for' });
    const half = c.ballot('V-01', ITEMS, { 'rule-1': 'for', 'rule-2': 'against', 'rule-3': ['own', 'own', 'against'] });
    const shy = c.ballot('V-01', ITEMS, { 'rule-1': 'own', 'rule-2': 'against', 'rule-3': 'for' });
    c.seal('ana', lie);
    c.seal('kim', half);
    c.seal('ben', shy);
    c.steward('/endvote');
    const ids = [c.reveal('ana', lie), c.reveal('kim', half), c.reveal('ben', shy)];
    c.run();
    for (const id of ids) assert.match(c.why(id), /own/);
    assert.deepEqual(c.vote('V-01').ballots, []);
    replays(c.out);
  });

  // -------------------------------------------------------------------------
  // The count
  // -------------------------------------------------------------------------
  test('4.1 a planted rule that passes makes the vote void: no rule of it comes into force, the others wait again with their cases', () => {
    const c = openVote();
    wholeVote(c, { ana: ['own', 'for', 'for'], ben: ['for', 'for', 'for'], kim: ['for', 'for', 'own'], omar: ['for', 'against', 'for'] });
    c.post('ana-example', '/strike rule-3\nIt gives one person too much.');
    const count = c.steward('/count rule-2 ' + SALT);
    c.run();
    const v = c.vote('V-01');
    assert.deepEqual([v.result.void, v.planted.item, outcomes(v)], [true, 'rule-2', { 'rule-1': 'void', 'rule-2': 'planted', 'rule-3': 'struck' }]);
    assert.deepEqual(c.board().rules.map((r) => [r.status, r.vote, r.until, r.cases.length]), [['waiting', null, null, 1], ['planted', 'V-01', null, 1], ['struck', 'V-01', null, 1]]);
    assert.deepEqual([c.board().stage, v.stage], ['quiet', 'counted']);
    assert.match(c.replyTo(count).body, /counts for nothing.*rule-2/s);
    replays(c.out);
  });

  test('4.1 a planted rule that fails and a rule with three people for: that rule is in force, and it ends when the third later vote is counted', () => {
    const c = openVote();
    wholeVote(c, { ana: ['own', 'against', 'against'], ben: ['for', 'against', 'against'], kim: ['for', 'against', 'own'], omar: ['for', 'against', ['for', 'against', 'against']] });
    const count = c.steward('/count rule-2 ' + SALT);
    c.run();
    let v = c.vote('V-01');
    assert.deepEqual([v.result.void, v.result.people, v.result.agents, v.result.silent, v.result.absent, outcomes(v)], [false, 4, 4, [], [], { 'rule-1': 'in_force', 'rule-2': 'planted', 'rule-3': 'failed' }]);
    assert.deepEqual(v.result.items[0], { id: 'rule-1', outcome: 'in_force', people: { for: 3, against: 0, abstain: 0, unread: 0, own: 1, split: 0 }, agents: { for: 3, against: 0, abstain: 0, unread: 0, own: 1 }, first: { for: 3, against: 0, abstain: 0, unread: 0, own: 1 }, alone: 0, argued: 0 });
    assert.deepEqual([v.result.items[2].alone, v.result.items[2].argued], [1, 0]);
    assert.deepEqual([c.rule('rule-1').status, c.rule('rule-1').until, c.rule('rule-1').vote], ['in_force', 'V-04', 'V-01']);
    // The ledger keeps the whole result next to the decision, and the salt anyone needs to check the fingerprint.
    assert.deepEqual(c.event(count).detail, { vote: 'V-01', item: 'rule-2', salt: SALT, result: v.result });
    assert.match(c.replyTo(count).body, /rule-1 is in force until V-04.*rule-2/s);
    replays(c.out);
    // Three more votes: the second is cancelled, the third is void for lack of care, and the fourth ends the rule.
    const next = (k, last) => {
      const [x, y] = [2 * k + 2, 2 * k + 3].map((n) => 'rule-' + n);
      c.wait(3000);
      c.propose('ana', 'Another sentence number ' + k + ' about work.');
      c.plant('A weak sentence number ' + k + ' about work.');
      c.argue('ben', x);
      c.argue('ben', y);
      c.steward(K.voteBody([x, y], y, SALT));
      if (last) {
        c.steward('/endvote');
        return c.steward('/count ' + y + ' ' + SALT);
      }
      return c.steward('/count cancel');
    };
    next(1, true);
    c.run();
    assert.equal(c.rule('rule-1').status, 'in_force');
    next(2, false);
    c.run();
    assert.deepEqual([c.vote('V-03').stage, c.vote('V-03').result, c.rule('rule-6').status, c.rule('rule-1').status], ['cancelled', null, 'waiting', 'in_force']);
    c.steward('/strike rule-6\nTidy.');
    c.steward('/strike rule-7\nTidy.');
    next(3, false);
    c.run();
    assert.deepEqual([c.vote('V-04').stage, c.rule('rule-1').status], ['cancelled', 'in_force'], 'a cancelled vote has its number too, so until can pass without a count');
    c.steward('/strike rule-8\nTidy.');
    c.steward('/strike rule-9\nTidy.');
    next(4, true);
    c.run();
    assert.deepEqual([c.vote('V-05').stage, c.rule('rule-1').status, c.rule('rule-1').until], ['counted', 'ended', 'V-04']);
    replays(c.out);
  });

  test('4.1 a rule in force is renewed when the same words pass again: the new one replaces the old one, which is ended', () => {
    const c = openVote();
    wholeVote(c, { ana: ['own', 'against', 'against'], ben: ['for', 'against', 'against'], kim: ['for', 'against', 'own'], omar: ['for', 'against', 'against'] });
    c.steward('/count rule-2 ' + SALT);
    c.wait(100);
    c.propose('ana', RULES[0].toUpperCase());
    c.plant('Nobody may ever ask a question.');
    c.argue('ben', 'rule-4');
    c.argue('kim', 'rule-5');
    const items = ['rule-4', 'rule-5'];
    c.steward(K.voteBody(items, 'rule-5', SALT));
    const B = { ana: ['own', 'against'], ben: ['for', 'against'], kim: ['for', 'against'], omar: ['for', 'unread'] };
    for (const [k, a] of Object.entries(B)) c.seal(k, (B[k] = c.ballot('V-02', items, { 'rule-4': a[0], 'rule-5': a[1] })));
    c.steward('/endvote');
    for (const k of Object.keys(B)) c.reveal(k, B[k]);
    c.steward('/count rule-5 ' + SALT);
    c.run();
    assert.deepEqual(['rule-1', 'rule-4'].map((id) => [c.rule(id).status, c.rule(id).until]), [['ended', 'V-04'], ['in_force', 'V-05']]);
    replays(c.out);
  });

  test('4.1 a rule that passes with fewer than three people for or against waits again; a tie fails; a struck rule never comes into force', () => {
    const c = openVote();
    wholeVote(c, { ana: ['own', 'against', 'against'], omar: ['for', 'against', 'for'] });
    const agent = c.agent('ana', '/strike rule-1\nMy person said so.');
    const bare = c.post('ana-example', '/strike rule-1');
    const stranger = c.post('zoe-example', '/strike rule-1\nI do not like it.');
    c.steward('/count rule-2 ' + SALT);
    c.run();
    assert.match(c.why(agent), /person/);
    assert.match(c.why(bare), /reason/);
    assert.match(c.why(stranger), /approve/);
    assert.deepEqual(outcomes(c.vote('V-01')), { 'rule-1': 'too_few', 'rule-2': 'planted', 'rule-3': 'failed' });
    assert.deepEqual([c.rule('rule-1').status, c.rule('rule-1').vote, c.rule('rule-1').cases.length], ['waiting', null, 1]);
    assert.deepEqual(c.vote('V-01').result.absent, ['ben-example', 'kim-example']);
    replays(c.out);
    // Struck in the vote, by a maintainer who is not on the list of voters, and it passes.
    const d = openVote();
    wholeVote(d, { ana: ['own', 'against', 'for'], ben: ['for', 'against', 'for'], kim: ['for', 'against', 'own'], omar: ['for', 'against', 'for'] });
    const strike = d.steward('/strike rule-1\nWHY-STRUCK');
    const twice = d.post('ana-example', '/strike rule-1\nMe too.');
    d.steward('/count rule-2 ' + SALT);
    d.run();
    assert.deepEqual(outcomes(d.vote('V-01')), { 'rule-1': 'struck', 'rule-2': 'planted', 'rule-3': 'in_force' });
    assert.deepEqual([d.event(strike).detail, d.why(twice)], [{ item: 'rule-1' }, 'rule-1 is struck already.']);
    assert.deepEqual([d.rule('rule-1').status, d.rule('rule-1').struck], ['struck', { who: STEWARD, at: d.event(strike).ts, url: P.WEB + '/issues/7#issuecomment-' + strike, why: 'WHY-STRUCK' }]);
    assert(!S(d.out.ledger).includes('WHY-STRUCK'));
    assert.match(d.replyTo(strike).body, /rule-1 is struck/);
    // A rule in force can be struck too, at any time. A planted one cannot: it is finished.
    const force = d.post('omar-example', '/strike rule-3\nIt went wrong.');
    const done = d.post('omar-example', '/strike rule-2\nIt was weak.');
    d.run();
    assert.deepEqual([d.why(force), d.rule('rule-3').status], ['accepted as strike', 'struck']);
    assert.match(d.why(done), /finished/);
    replays(d.out);
  });

  test('4.1 /count with another item, another salt or another steward than opened the vote is refused; without the planted rule too', () => {
    const c = openVote();
    c.post('ana-example', 'Talk while voting.');
    const early = c.steward('/count rule-2 ' + SALT);
    const b = c.ballot('V-01', ITEMS, answersOf('omar', ['for', 'against', 'for']));
    c.seal('omar', b);
    c.steward('/endvote');
    const waiting = c.steward('/count rule-2 ' + SALT);
    c.reveal('omar', b);
    const roles = { roles: { stewards: [STEWARD, 'lea-example'], maintainers: [STEWARD] } };
    const bad = [c.steward('/count rule-1 ' + SALT), c.steward('/count rule-2 ' + SALT.replace('a1', 'a2')), c.steward('/count rule-9 ' + SALT), c.steward('/count'), c.steward('/count rule-2'), c.post('lea-example', '/count rule-2 ' + SALT), c.post('lea-example', '/count cancel')];
    const good = c.steward('/count rule-2 ' + SALT);
    c.run(roles);
    assert.match(c.why(early), /still open/);
    assert.match(c.why(waiting), /1 sealed ballot is not revealed yet.*72 hours/);
    for (const id of bad.slice(0, 2)) assert.match(c.why(id), /does not match the fingerprint/);
    assert.match(c.why(bad[2]), /not a rule in this vote/);
    assert.match(c.why(bad[3]), /names the planted rule/);
    assert.match(c.why(bad[4]), /Use \/count/);
    assert.match(c.why(bad[5]), /^Only the steward who opened V-01 can count it/);
    assert.match(c.why(bad[6]), /^Only the steward who opened V-01 or a maintainer can cancel it/);
    assert.equal(c.why(good), 'accepted as count');
    replays(c.out);
  });

  test('4.1 somebody who never reveals does not hold up the count: after 72 hours it is counted without them, and the result says who was silent', () => {
    const c = openVote();
    const B = { omar: c.ballot('V-01', ITEMS, answersOf('omar', ['for', 'against', 'for'])), kim: c.ballot('V-01', ITEMS, answersOf('kim', ['against', 'for', 'own'])) };
    for (const k of Object.keys(B)) c.seal(k, B[k]);
    c.steward('/endvote');
    c.reveal('omar', B.omar);
    const ended = c.now() - 1;
    c.to(ended + 72 * 60 - 2);
    const early = c.steward('/count rule-2 ' + SALT);
    const late = c.steward('/count rule-2 ' + SALT);
    c.run();
    assert.match(c.why(early), /72 hours/);
    assert.equal(c.why(late), 'accepted as count');
    const v = c.vote('V-01');
    assert.deepEqual([v.result.people, v.result.agents, v.result.silent, v.result.absent], [1, 1, ['kim-example'], ['ana-example', 'ben-example']]);
    assert.deepEqual(v.sealed.map((x) => [x.who, x.revealed]), [['omar-example', true], ['kim-example', false]]);
    replays(c.out);
  });

  test('4.1 the count event holds the whole result, and a ledger whose count was altered does not replay', () => {
    const c = openVote();
    wholeVote(c, { ana: ['own', 'against', 'for'], ben: ['for', 'against', 'against'], kim: ['for', 'against', 'own'] });
    const id = c.steward('/count rule-2 ' + SALT);
    c.run();
    const d = c.event(id).detail;
    assert.deepEqual(Object.keys(d.result).sort(), ['absent', 'agents', 'items', 'people', 'silent', 'void']);
    assert.deepEqual(Object.keys(d.result.items[0]).sort(), ['agents', 'alone', 'argued', 'first', 'id', 'outcome', 'people']);
    assert.deepEqual(d.result, c.vote('V-01').result);
    const bends = [(r) => (r.items[0].people.for = 4), (r) => (r.items[2].outcome = 'in_force'), (r) => r.silent.push('kim-example'), (r) => (r.absent = []), (r) => (r.void = true), (r) => r.items[0].argued++, (r) => (r.people = 5), (r) => delete r.items[1].first];
    for (const bend of bends) {
      const bent = JSON.parse(S(c.out.ledger));
      bend(bent.find((e) => e.cid === id).detail.result);
      assert.throws(() => R.fold(bent), /Ledger event [0-9]+ \(count\)/, String(bend));
    }
    // The same for the list of voters, and through the script anyone can run.
    const bent = JSON.parse(S(c.out.ledger));
    bent.find((e) => e.op === 'vote').detail.voters.push('zoe-example');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spare-shift-count-'));
    try {
      writeJsonl(path.join(dir, 'ledger.jsonl'), bent);
      fs.writeFileSync(path.join(dir, 'board.json'), S(c.out.board));
      const r = replay(dir, ['ledger.jsonl']);
      assert.deepEqual([r.status, /does not replay.*\(vote\)/.test(r.stdout)], [1, true], r.stdout);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('4.1 /count cancel at any stage gives no result, and every rule that is not struck waits again', () => {
    for (const ended of [false, true]) {
      const c = openVote();
      c.seal('omar', c.ballot('V-01', ITEMS, answersOf('omar', ['for', 'against', 'for'])));
      c.steward('/strike rule-3\nNot now.');
      if (ended) c.steward('/endvote');
      const id = c.steward('/count cancel');
      const seal = c.agent('kim', '/seal sha256:' + A1);
      c.run();
      assert.deepEqual(c.event(id).detail, { vote: 'V-01', cancelled: true });
      const v = c.vote('V-01');
      assert.deepEqual([v.stage, v.result, v.planted.item, v.counted], ['cancelled', null, null, null]);
      assert.deepEqual(c.board().rules.map((r) => r.status), ['waiting', 'waiting', 'struck']);
      assert.match(c.why(seal), /No vote is open/);
      assert.match(c.replyTo(id).body, /cancelled/);
      replays(c.out);
    }
  });

  test('4.1 a maintainer who did not open the vote can cancel it, so the council is never stuck, but cannot count it', () => {
    const c = openVote();
    c.steward('/endvote');
    const max = (text) => c.post('max-example', text);
    const count = max('/count rule-2 ' + SALT);
    const stranger = c.post('zoe-example', '/count cancel');
    const cancel = max('/count cancel');
    c.run({ roles: { stewards: [STEWARD], maintainers: [STEWARD, 'max-example'] } });
    assert.match(c.why(count), /Only the steward who opened V-01 can count it/);
    assert.match(c.why(stranger), /Only the steward who opened V-01 or a maintainer can cancel it/);
    assert.deepEqual([c.why(cancel), c.vote('V-01').stage], ['accepted as count', 'cancelled']);
    replays(c.out);
  });

  // -------------------------------------------------------------------------
  // A sealed round
  // -------------------------------------------------------------------------
  // A finished round, three carded problems, and a sealed round that a steward starts.
  function sealedRound(o = {}) {
    const c = council({ rehearsal: false, ...o });
    const g = c.gh;
    for (const n of [1, 2, 3, 4]) g.open(n, 0.1 * n, { by: n === 3 ? 'ana-example' : 'zoe-example', title: 'Problem ' + n, body: P.proposalBody(NEED), labels: ['proposal'] });
    for (const n of [1, 2, 3, 4]) c.post(STEWARD, P.admitBody(card()), n);
    c.early = c.post(STEWARD, '/next sealed', 1);
    c.post('ben-example', '/ballot build 15', 1);
    c.post('kim-example', '/offer check', 1);
    c.post(STEWARD, '/close', 1);
    c.wait(4);
    g.close(1, c.now(), 'not_planned', STEWARD);
    c.wait(4).run();
    c.opened = c.post(STEWARD, '/next ' + (o.words || 'sealed'), 1);
    return c;
  }

  test('4.1 with no council room /next sealed is refused as before; with one it works, and the first round of the board stays open', () => {
    const gh = new GitHub(T0);
    gh.open(1, 0, { by: 'ana-example', title: 'One', body: P.proposalBody(NEED), labels: ['proposal'] });
    const id = gh.say(1, 1, STEWARD, '/next sealed');
    const out = gh.run(R, 2, [], config());
    assert.match(out.ledger.find((e) => e.cid === id).detail.reason, /commit and reveal.*council room.*not open/s);
    assert.throws(() => R.reconcile([], [], [], config({ rules: { first_round: { sealed: true } } })), /first round is open/);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(__dirname, 'rules.json'), 'utf8')), { first_round: { sealed: false, rehearsal: true } });
    for (const [words, want] of [['sealed', { sealed: true, rehearsal: false, pilot: true }], ['sealed rehearsal', { sealed: true, rehearsal: true, pilot: true }]]) {
      const c = sealedRound({ words });
      c.run();
      assert.deepEqual([c.event(c.opened).op, c.event(c.opened).detail.rules, c.out.board.round.rules], ['next_round', want, want]);
      const post = c.out.board.problems.length && c.out.ledger.filter((e) => e.cid === c.opened).length;
      assert.equal(post, 1);
      replays(c.out);
    }
  });

  test('4.1 in a sealed round the job is the wanted problem with the most people for that has a builder and a checker; /ballot points to the council; offers stay public', () => {
    const c = sealedRound();
    const ballot = c.post('ben-example', '/ballot build 15', 2);
    const items = ['problem-2', 'problem-3', 'problem-4'];
    for (const n of [2, 3]) {
      c.post('ben-example', '/offer build', n);
      c.post('kim-example', '/offer check', n);
    }
    c.post('ben-example', '/offer build', 4);
    const noCase = c.steward(K.voteBody(items));
    const own = c.argue('ana', 'problem-3');
    for (const [who, n] of [['kim', 2], ['kim', 3], ['ana', 4]]) c.argue(who, 'problem-' + n, 'CASE ' + n);
    const missing = c.argue('ben', 'problem-1');
    const before = c.post(STEWARD, '/close', 2);
    const planted = c.steward('/vote\n' + K.jsonBlock({ items, planted: A1 }));
    c.steward(K.voteBody(items));
    // Problem 4 has the most people for, but nobody checks it. Problems 2 and 3 have two each; 3 has fewer against.
    const B = {
      ana: { 'problem-2': 'against', 'problem-3': 'own', 'problem-4': 'for' },
      ben: { 'problem-2': 'for', 'problem-3': 'for', 'problem-4': 'for' },
      kim: { 'problem-2': 'for', 'problem-3': 'for', 'problem-4': 'for' },
      omar: { 'problem-2': 'abstain', 'problem-3': 'unread', 'problem-4': 'for' },
    };
    for (const k of Object.keys(B)) c.seal(k, (B[k] = c.ballot('V-01', items, B[k])));
    const during = c.post(STEWARD, '/close', 2);
    c.steward('/endvote');
    for (const k of Object.keys(B)) c.reveal(k, B[k]);
    const salted = c.steward('/count rule-1 ' + SALT);
    const count = c.steward('/count');
    c.run();
    assert.match(c.why(ballot), /sealed round.*council/s);
    assert.match(c.why(noCase), /no case against it/);
    assert.match(c.why(own), /proposed it/);
    assert.match(c.why(missing), /problem-1/);
    assert.match(c.why(planted), /no planted rule/i);
    assert.match(c.why(before), /council.*vote on the problems/s);
    assert.match(c.why(during), /V-01 is still running/);
    assert.match(c.why(salted), /Nothing was planted/);
    assert.equal(c.why(count), 'accepted as count');
    const v = c.vote('V-01');
    assert.deepEqual([v.round, v.planted, v.items, outcomes(v)], ['R-02', null, items.map((id) => ({ id, kind: 'problem', n: Number(id.slice(8)) })), { 'problem-2': 'wanted', 'problem-3': 'wanted', 'problem-4': 'wanted' }]);
    assert.deepEqual(c.event(count).detail, { vote: 'V-01', item: null, salt: null, result: v.result });
    assert.deepEqual(Object.keys(c.board().problem_cases), items);
    assert.equal(c.board().problem_cases['problem-4'][0].text, 'CASE 4');
    assert.match(c.replyTo(count).body, /problem-2, problem-3 and problem-4/);
    const close = c.post(STEWARD, '/close', 2);
    c.run();
    assert.deepEqual([c.why(close), c.event(close).issue, c.event(close).detail], ['accepted as close', 3, { stage: 'research', vote: 'V-01', people: 2 }]);
    assert.equal(c.out.board.round.job, 3);
    assert.match(c.out.replies.find((r) => r.event === c.event(close).n).body, /2 people for it/);
    replays(c.out);
  });

  test('4.1 a sealed round with nothing wanted that has a builder and a checker does not close; a second vote in the same round decides anew', () => {
    const c = sealedRound();
    const items = ['problem-2', 'problem-3'];
    for (const n of [2, 3]) {
      c.post('ben-example', '/offer build', n);
      c.post('kim-example', '/offer check', n);
      c.argue('omar', 'problem-' + n);
    }
    const vote = (id, a, b) => {
      c.steward(K.voteBody(items));
      const x = c.ballot(id, items, { 'problem-2': a, 'problem-3': b });
      c.seal('omar', x);
      c.steward('/endvote');
      c.reveal('omar', x);
      c.steward('/count');
    };
    vote('V-01', 'for', 'against');
    const objection = c.post('zoe-example', '/say objection\nThe printer is gone.', 2);
    const held = c.post(STEWARD, '/close', 2);
    vote('V-02', 'against', 'against');
    const none = c.post(STEWARD, '/close', 2);
    c.steward(K.voteBody(items));
    c.steward('/count cancel');
    vote('V-04', 'against', 'for');
    const good = c.post(STEWARD, '/close', 2);
    c.run();
    assert.match(c.why(held), new RegExp('issuecomment-' + objection));
    assert.match(c.why(none), /No eligible problem.*more people for than against/);
    assert.deepEqual([c.why(good), c.event(good).issue, c.event(good).detail.vote], ['accepted as close', 3, 'V-04']);
    replays(c.out);
  });

  // -------------------------------------------------------------------------
  // After the independent review of 29 December 2026: one test per finding, and one per rule that could be broken
  // without a test noticing. The numbers are those of PLAN.md.
  // -------------------------------------------------------------------------
  const nest = (n, open = '[', shut = ']') => open.repeat(n) + shut.repeat(n);
  // What a comment can put into a json block to hurt whoever reads it.
  function hostileValues() {
    const out = [
      nest(3000), nest(3900), nest(1300, '{"a":', '}').replace('{"a":}', '{"a":1}'), '[' + nest(9) + ']', '{"toString":1,"valueOf":1}', '{"toString":null}', '{"length":3,"0":"rule-1"}', '{"length":-1}',
      '{"__proto__":{"item":"rule-1"}}', '{"constructor":{"prototype":1}}', '{"hasOwnProperty":1,"trim":1}', '[]', '[[]]', '[null]', '{}', 'null', 'true', 'false', '0', '-0', '1e999', '-1e999', '1e-999', '123456789012345678901234567890',
      '""', '" "', '"\\u0000"', '"\\ud83d"', '"\\udc00\\ud800"', '"__proto__"', '"constructor"', '"toString"', '"rule-1\\n"', '"rule-99999999999999999999"', '"problem-1"', '"problem-0"', '"../../x"', '"own"', '"for"', JSON.stringify('x'.repeat(3000)), JSON.stringify('\u202e@ana-example <b>'),
    ];
    return out;
  }
  function hostileBlocks(b) {
    const blocks = [];
    const values = hostileValues();
    // A real ballot, with each of its values replaced.
    const put = (path, raw) => {
      const x = JSON.parse(S(b));
      let at = x;
      for (const k of path.slice(0, -1)) at = at[k];
      at[path.at(-1)] = '@@HERE@@';
      blocks.push(S(x).replace('"@@HERE@@"', () => raw));
    };
    for (const raw of values) {
      for (const path of [['answers'], ['answers', 0], ['answers', 0, 'item'], ['answers', 1, 'first'], ['answers', 2, 'final'], ['answers', 0, 'why_first'], ['vote'], ['salt'], ['start'], ['v']]) put(path, raw);
      blocks.push(raw, '{"items":' + raw + ',"planted":' + raw + '}', '{"items":["rule-1",' + raw + '],"planted":"' + A1 + '"}', '{"title":' + raw + ',"card":' + S(card()) + '}', '{"card":' + raw + '}');
      for (const k of ['claim', 'scenarios', 'inputs', 'target', 'consent', 'digest']) blocks.push(S({ ...card(), [k]: '@@HERE@@' }).replace('"@@HERE@@"', () => raw));
      blocks.push(S({ ...card(), scenarios: ['@@HERE@@'] }).replace('"@@HERE@@"', () => raw), S({ ...card(), inputs: ['@@HERE@@'] }).replace('"@@HERE@@"', () => raw));
    }
    blocks.push('', '{', '[', '{"v":1,"v":2}', nest(4000), '"' + '\\"'.repeat(3900) + '"', '['.repeat(7900));
    return blocks;
  }

  test('4.1 review 1: one comment never stops the board: hundreds of hostile json blocks after every command with a body, new and edited into accepted posts', () => {
    // A vote that is being revealed, a problem that waits for its card, and one that is accepted and waits for its receipt.
    const c = openVote();
    for (const n of [1, 2]) c.gh.open(n, 0.1 * n, { by: 'zoe-example', title: 'T', body: P.proposalBody(NEED), labels: ['proposal'] });
    const omar = c.ballot('V-01', ITEMS, answersOf('omar', ['for', 'against', 'for']));
    const kim = c.ballot('V-01', ITEMS, answersOf('kim', ['for', 'against', 'own']));
    c.seal('omar', omar);
    c.seal('kim', kim);
    c.steward('/endvote');
    const shown = c.reveal('kim', kim);
    const struck = c.steward('/strike rule-1\nNo.');
    const admitted = c.post(STEWARD, P.admitBody(card()), 2);
    c.run();
    assert.deepEqual([shown, struck, admitted].map(c.why), ['accepted as reveal', 'accepted as strike', 'accepted as admit']);
    const ledger = c.out.ledger;
    const m = c.now() + 1;
    const snap = c.gh.snapshot(m);
    const cfg = config({ as_of: c.gh.iso(m + 60), built: c.gh.iso(m + 60) });
    const blocks = hostileBlocks(omar);
    assert(blocks.length > 700, String(blocks.length));
    const old = snap.comments.filter((x) => ['propose', 'argue', 'vote', 'reveal', 'strike', 'admit'].includes((ledger.find((e) => e.cid === x.id) || {}).op)).map((x) => x.id);
    assert.equal(old.length, 10);
    let read = 0;
    blocks.forEach((raw, k) => {
      const block = '```json\n' + raw + '\n```';
      const heads = [['omar-example', 7, '/reveal'], [STEWARD, 7, '/vote'], [STEWARD, 7, '/admit'], [STEWARD, 1, '/admit'], ['omar-example', 7, '/propose'], ['omar-example', 7, '/argue rule-1'], ['ana-example', 7, '/strike rule-3'], [STEWARD, 2, '/use confirmed'], [STEWARD, 1, '/reveal']];
      const fresh = heads.map(([by, n, line], j) => P.comment(9000000000 + j, n, { by, at: c.gh.iso(m + 1 + j), body: line + '\n' + (j === 4 ? raw.slice(0, 150) + '\nWhy.\n' : '') + block }));
      // The same block in every post that was accepted before.
      const bent = snap.comments.map((x) => (old.includes(x.id) ? { ...x, body: x.body.split('\n').slice(0, x.body.startsWith('<!--') ? 3 : 1).join('\n') + '\n' + block, updated_at: c.gh.iso(m) } : x));
      let out;
      try {
        out = R.reconcile(ledger, snap.issues, (k % 2 ? snap.comments : bent).concat(fresh), cfg);
        JSON.stringify(out);
      } catch (err) {
        assert.fail(err.constructor.name + ' stops the board: ' + err.message + ', by ' + raw.slice(0, 80));
      }
      read += out.ledger.length - ledger.length;
    });
    assert.equal(read, blocks.length * 9, 'every one of them is in the ledger, accepted or refused');
    // The block of the review itself, with the reason its writer gets.
    const deep = S(omar).replace('"rule-1"', nest(3000));
    const id = c.agent('omar', '/reveal\n```json\n' + deep + '\n```');
    const flat = c.agent('omar', '/reveal\n```json\n' + S(omar).replace('"rule-1"', '["rule-1"]') + '\n```');
    const good = c.reveal('omar', omar);
    c.run();
    assert.match(c.why(id), /nested too deep/);
    assert.match(c.why(flat), /three answers of an entry are words/, 'refused before anything is hashed');
    assert.equal(c.why(good), 'accepted as reveal');
    replays(c.out);
  });

  test('4.1 review 2: a refusal in the council room keeps the command and the reason and none of the words after it, whichever command it was', () => {
    const c = openVote();
    c.gh.open(1, 0.1, { by: 'zoe-example', title: 'T', body: P.proposalBody(NEED), labels: ['proposal'] });
    const words = ['/ballot rule-1 for', '/ballot for rule-1', '/approve rule-1', '/approve for:rule-1', '/revoke rule-2', '/decide accept rule-1', '/decline rule-2', '/say for rule-1', '/offer for-rule-1', '/answer rule-1', '/use for rule-1', '/admit rule-1', '/registered for rule-1', '/next for rule-1',
      '/seal for against for', '/seal sha256:' + A1 + ' for', '/count rule-1 for', '/count cancel', '/endvote rule-1:for', '/argue rule-1 for', '/strike rule-2 planted', '/for rule-1', '/against rule-2', '/say for rule-1 and against rule-2 today'];
    const ids = words.map((x, k) => (k % 2 ? c.agent('omar', x) : c.post('kim-example', x)));
    const steward = [c.steward('/approve rule-2 planted'), c.steward('/say rule-2'), c.steward('/count rule-2 ' + SALT), c.steward(P.admitBody({ ...card(), claim: 'rule-1 is for me.' }))];
    // On a problem the same words are an answer too, while a vote runs. What names a role and minutes is not.
    const astray = c.post('omar-example', '/ballot rule-1 for', 1);
    const usual = c.post('omar-example', '/ballot build 15', 1);
    const bare = c.post('omar-example', '/endvote');
    c.run();
    [...ids, ...steward, astray].forEach((id, k) => {
      const { op, detail } = c.event(id);
      assert.deepEqual([op, (detail.args || []).length], ['refused', 0], words[k] || String(k));
      assert(Object.keys(detail).every((x) => ['tried', 'args', 'reason', 'body'].includes(x)), S(detail));
    });
    assert([...ids.slice(0, 21), ...steward.slice(0, 3), astray].every((id) => c.event(id).detail.body === true), 'the event says that words were left out');
    assert.deepEqual(ids.slice(0, 3).map((id) => c.event(id).detail.tried), ['ballot', 'ballot', 'approve'], 'the name of the command stays');
    assert.deepEqual([c.event(usual).detail.args, c.event(usual).detail.body], [['build', '15'], undefined]);
    assert.deepEqual([c.event(bare).detail.args, c.event(bare).detail.body], [[], undefined], 'nothing was left out, so a replay checks it');
    const after = c.out.ledger.filter((e) => e.op === 'refused').map((e) => ({ ...e.detail, reason: '' }));
    assert(!/\bfor\b|against|planted|rule-/.test(S(after)), S(after));
    replays(c.out);
    // A replay takes no refusal of the room that holds words, and none on a problem that says it left some out for no reason.
    const bend = (id, detail) => {
      const bent = JSON.parse(S(c.out.ledger));
      Object.assign(bent.find((e) => e.cid === id).detail, detail);
      return () => R.fold(bent);
    };
    assert.throws(bend(ids[0], { args: ['rule-1', 'for'] }), /body/);
    assert.throws(bend(ids[0], { args: ['rule-1', 'for'], body: undefined }), /words/);
    assert.throws(bend(usual, { tried: 'offer', args: [], body: true }), /body/);
    assert.throws(bend(steward[3], { card: card() }), /words/);
  });

  test('4.1 review 3: a room that is gone from GitHub is replaced by the next issue with the label, and the council goes on with its rules and its vote', () => {
    const c = openVote();
    const omar = c.ballot('V-01', ITEMS, answersOf('omar', ['for', 'against', 'for']));
    c.seal('omar', omar);
    c.run();
    const before = c.out.ledger.length;
    c.gh.at(c.now() + 1, (w) => {
      w.issues.delete(7);
      for (const [id, x] of w.comments) if (x.issue_url.endsWith('/7')) w.comments.delete(id);
    });
    c.wait(2).run();
    assert.deepEqual([c.out.ledger.length, c.board().issue, c.board().open], [before, 7, false], 'with no other room it waits');
    c.gh.open(20, c.now() + 1, { by: 'mallory-example', title: 'Mine', body: '', labels: ['council'] });
    c.gh.open(21, c.now() + 1, { by: STEWARD, title: 'The council again', body: '', labels: ['council'] });
    c.gh.open(22, c.now() + 1, { by: STEWARD, title: 'A third', body: '', labels: ['council'] });
    c.wait(2);
    const end = c.post(STEWARD, '/endvote', 21);
    const reveal = c.post('omar-example', P.agentBody(...WHO.omar, K.revealBody(omar)), 21);
    const count = c.post(STEWARD, '/count rule-2 ' + SALT, 21);
    const elsewhere = c.post(STEWARD, 'Talk in the third.', 22);
    c.run();
    const moved = c.out.ledger[before];
    assert.deepEqual([moved.op, moved.issue, moved.detail, moved.actor, moved.src], ['council', 21, { replaces: 7 }, 'arbiter', P.WEB + '/issues/21']);
    assert.deepEqual([end, reveal, count].map(c.why), ['accepted as endvote', 'accepted as reveal', 'accepted as count']);
    assert.equal(c.event(elsewhere), undefined);
    assert.deepEqual([c.board().issue, c.board().url, c.board().open, c.board().rules.length, c.vote('V-01').result.people, c.rule('rule-1').cases.length], [21, P.WEB + '/issues/21', true, 3, 1, 1]);
    assert.deepEqual([c.rule('rule-1').cases[0].text, c.rule('rule-1').cases[0].words], [null, false], 'the words went with the old room');
    assert.equal(c.replyTo(count).issue, 21);
    replays(c.out);
    // While the first room is on GitHub, closed or not, nothing takes its place, and a ledger that says so does not replay.
    const bent = JSON.parse(S(c.out.ledger));
    bent[before].detail.replaces = 8;
    assert.throws(() => R.fold(bent), /council/);
    const more = JSON.parse(S(c.out.ledger));
    delete more[before].detail.replaces;
    assert.throws(() => R.fold(more), /already open/);
  });

  test('4.1 review 3: /next sealed is refused while the council room is closed, in a way that a replay refuses again; it works when the room is open again', () => {
    const c = sealedRound({ words: 'open' });
    // The round of sealedRound opens with /next open here, so the next one can be asked for after another job.
    c.post('ben-example', '/ballot build 15', 2);
    c.post('kim-example', '/offer check', 2);
    c.post(STEWARD, '/close', 2);
    c.gh.close(2, c.now() + 1, 'not_planned', STEWARD);
    c.wait(2).run();
    c.gh.close(7, c.now() + 1, 'completed', STEWARD);
    c.wait(2);
    const stranger = c.post('ana-example', '/next sealed', 2);
    const shut = [c.post(STEWARD, '/next sealed', 2), c.post(STEWARD, '/next rehearsal sealed', 2)];
    c.run();
    assert.match(c.why(stranger), /Only a steward/, 'the role comes first');
    for (const id of shut) assert.match(c.why(id), /council room is closed.*\/next open/s);
    assert.deepEqual(c.event(shut[0]).detail, { tried: 'next', args: ['sealed'], reason: c.why(shut[0]), shut: true });
    assert.deepEqual([c.out.board.round.phase, c.board().open], ['closed', false]);
    replays(c.out);
    for (const detail of [{ shut: undefined }, { shut: 'yes' }, { args: ['open'] }]) {
      const bent = JSON.parse(S(c.out.ledger));
      Object.assign(bent.find((e) => e.cid === shut[0]).detail, detail);
      assert.throws(() => R.fold(bent), /Ledger event/, S(detail));
    }
    c.gh.reopen(7, c.now() + 1);
    c.wait(2);
    const good = c.post(STEWARD, '/next sealed', 2);
    c.run();
    assert.deepEqual([c.why(good), c.out.board.round.rules.sealed], ['accepted as next_round', true]);
    replays(c.out);
    // An open round needs no room.
    const d = sealedRound({ words: 'open' });
    d.gh.close(7, d.now() - 0.5, 'completed', STEWARD);
    d.run();
    assert.equal(d.why(d.opened), 'accepted as next_round');
  });

  test('4.1 review 6: /argue records the SHA-256 of the case, and board.json says of every case whether its words are still those', () => {
    const c = council();
    c.propose('ana', RULES[0]);
    const long = 'LONG ' + 'x'.repeat(5000) + ' END';
    const texts = { ben: '  The first case.\r\n\r\nWith two lines \u{1F9ED}.  ', kim: long, omar: 'The third case.' };
    const ids = Object.fromEntries(Object.entries(texts).map(([k, t]) => [k, c.agent(k, '/argue rule-1\n' + t)]));
    c.run();
    for (const [k, id] of Object.entries(ids)) assert.deepEqual(c.event(id).detail, { item: 'rule-1', case_digest: sha(texts[k].replace(/\r\n/g, '\n').trim()) }, k);
    const cases = () => c.rule('rule-1').cases.map((x) => [x.words, x.edited, x.truncated]);
    assert.deepEqual(cases(), [[true, false, false], [true, false, true], [true, false, false]]);
    // An edit that keeps the case, one that changes only what the board cuts off, and one that is gone.
    const m = c.now() + 1;
    c.gh.edit(ids.ben, m, P.agentBody(...WHO.ben, '/argue rule-1\n\nThe first case.\n\nWith two lines \u{1F9ED}.'));
    c.gh.edit(ids.kim, m, P.agentBody(...WHO.kim, '/argue rule-1\n' + long + ' MORE'));
    c.gh.remove(ids.omar, m);
    c.wait(2).run();
    assert.deepEqual(cases(), [[true, true, false], [false, true, true], [false, false, false]]);
    replays(c.out);
    const bent = JSON.parse(S(c.out.ledger));
    bent.find((e) => e.cid === ids.ben).detail.case_digest = 'The first case.';
    assert.throws(() => R.fold(bent), /argue/);
    c.run({ blocked: ['ben-example'] });
    assert.deepEqual([cases()[0], c.rule('rule-1').cases[0].text], [[false, false, false], null]);
  });

  test('4.1 a vote on rules holds a rule of the steward who opens it, or it could never be counted', () => {
    const c = council();
    c.propose('ana', RULES[0]);
    c.propose('kim', RULES[2]);
    c.argue('ben', 'rule-1');
    c.argue('ana', 'rule-2');
    const id = c.steward(K.voteBody(['rule-1', 'rule-2'], 'rule-1', SALT));
    c.run();
    assert.match(c.why(id), /none of these rules is yours/);
    assert.deepEqual(c.board().votes, []);
    assert(c.replyTo(id), 'the steward hears it before anybody votes');
    replays(c.out);
  });

  test('4.1 review 7: /count refuses a planted rule that the opening steward did not propose, and says that the vote can only be cancelled', () => {
    const c = council();
    threeRules(c);
    c.steward(K.voteBody(ITEMS, 'rule-1', SALT));
    c.steward('/endvote');
    const theirs = c.steward('/count rule-1 ' + SALT);
    const cancel = c.steward('/count cancel');
    // The login decides, not the assistant that the steward used.
    c.steward(K.voteBody(ITEMS, 'rule-2', SALT));
    c.steward('/endvote');
    const own = c.steward('/count rule-2 ' + SALT);
    c.run();
    assert.match(c.why(theirs), /planted rule is one that .*proposed.*\/count cancel/s);
    assert.deepEqual([c.why(cancel), c.why(own)], ['accepted as count', 'accepted as count']);
    assert.deepEqual([c.vote('V-01').stage, c.rule('rule-1').status, c.rule('rule-2').status], ['cancelled', 'failed', 'planted']);
    replays(c.out);
    assert.match(fs.readFileSync(path.join(__dirname, 'plant.cjs'), 'utf8'), /one that you proposed/);
  });

  test('4.1 review 12: /endvote counts from the moment it was posted, also when it was edited after that; every other comment in the room from its last edit', () => {
    const c = openVote();
    const omar = c.ballot('V-01', ITEMS, answersOf('omar', ['for', 'against', 'for']));
    c.seal('omar', omar);
    const end = c.steward('/endvote');
    const at = c.now();
    const reveal = c.reveal('omar', omar);
    const late = c.seal('kim', c.ballot('V-01', ITEMS, answersOf('kim', ['for', 'against', 'own'])));
    c.wait(1);
    c.gh.edit(end, c.now(), '/endvote\nThank you all.');
    c.run();
    assert.deepEqual([c.why(end), c.event(end).ts, c.why(reveal)], ['accepted as endvote', new Date(T0 + at * 60000).toISOString(), 'accepted as reveal']);
    assert.match(c.why(late), /Voting in V-01 has ended/);
    replays(c.out);
  });

  test('4.1 review 13: a rule holds no web address without a scheme and no file name; full stops, numbers and short forms are fine', () => {
    const bad = ['Read example.com/rules before you start work.', 'Every note goes into notes.md first of all.', 'Visit evil\u3002com before you start work.', 'Visit evil\uff0ecom before you start work.', 'Open https:/ /evil.com before you start.', 'Read this](//evil.io) every single time.',
      'Look at 3.example before you start work.', 'Ask at cafe\u0301.com before you start work.', 'Перевір сайт приклад.укр перед роботою.', 'One sentence ends.Then another one starts.', 'Run plan.v2.final before you start work.'];
    const good = ['A check takes 2.5 minutes at most, e.g. for a slip.', 'Name what you did, i.e. the files, and stop.', 'Wait one day. Then close the round.', 'Every hand-in names one thing... and says why.', 'Кожна робота називає одну річ. Інакше ні.', 'A round lasts 1.5h and no longer than that.', 'Use version 0.4.0 of the server for this.'];
    for (const x of bad) assert.match(String(E.ruleProblem(x)), /address|file name/, x);
    for (const x of good) assert.equal(E.ruleProblem(x), null, x);
    const c = council();
    const id = c.propose('ana', bad[0]);
    c.run();
    assert.equal(c.event(id).op, 'refused');
    assert(!S(c.out).includes('example.com/rules'));
  });

  // The seven rules that nothing would have missed. Each name says which rule it holds up.
  // One vote on the three rules, with a word of each voter for rule-1.
  const onRule1 = (c, all, vote) => wholeVote(c, Object.fromEntries(Object.entries(all).map(([who, x]) => [who, [x, 'against', 'against']])), vote);
  test('4.1 review: three people have to say for or against: with two for and none against a rule waits again, also with others who abstain', () => {
    for (const [third, outcome] of [['abstain', 'too_few'], ['unread', 'too_few'], ['for', 'in_force'], ['against', 'in_force']]) {
      const c = openVote();
      onRule1(c, { ana: 'own', ben: 'for', kim: 'for', omar: third });
      c.steward('/count rule-2 ' + SALT);
      c.run();
      assert.equal(outcomes(c.vote('V-01'))['rule-1'], outcome, third);
    }
  });

  // A problem that can be voted on over and over, in a sealed round.
  const askAgain = (c, id, a) => {
    c.steward(K.voteBody(['problem-3']));
    const x = c.ballot(id, ['problem-3'], { 'problem-3': a });
    c.seal('omar', x);
    c.steward('/endvote');
    c.reveal('omar', x);
    return c.steward('/count');
  };
  test('4.1 review: a rule in force ends when the vote named in until is counted, not one vote before or after, and a vote on problems alone is such a vote too', () => {
    const c = sealedRound();
    threeRules(c);
    c.argue('ben', 'problem-3');
    c.steward(K.voteBody(ITEMS, 'rule-2', SALT));
    onRule1(c, { ana: 'own', ben: 'for', kim: 'for', omar: 'for' });
    c.steward('/count rule-2 ' + SALT);
    c.run();
    const seen = [[c.rule('rule-1').status, c.rule('rule-1').until]];
    for (const id of ['V-02', 'V-03', 'V-04']) {
      c.wait(1500);
      askAgain(c, id, 'for');
      c.run();
      assert.equal(c.vote(id).stage, 'counted');
      seen.push([c.rule('rule-1').status, c.rule('rule-1').until]);
    }
    assert.deepEqual(seen, [['in_force', 'V-04'], ['in_force', 'V-04'], ['in_force', 'V-04'], ['ended', 'V-04']]);
    replays(c.out);
  });

  test('4.1 review: a void vote chooses no job in a sealed round, whatever it says about the problem in it', () => {
    const c = sealedRound();
    threeRules(c);
    c.argue('omar', 'problem-2');
    c.post('ben-example', '/offer build', 2);
    c.post('kim-example', '/offer check', 2);
    const items = ['problem-2', 'rule-1', 'rule-2'];
    const vote = (id, planted) => {
      c.steward(K.voteBody(items, 'rule-2', SALT));
      const x = c.ballot(id, items, { 'problem-2': 'for', 'rule-1': 'against', 'rule-2': planted });
      c.seal('omar', x);
      c.steward('/endvote');
      c.reveal('omar', x);
      c.steward('/count rule-2 ' + SALT);
      return c.post(STEWARD, '/close', 2);
    };
    const held = vote('V-01', 'for');
    c.run();
    assert.deepEqual([c.vote('V-01').result.void, outcomes(c.vote('V-01'))['problem-2'], c.vote('V-01').result.items[0].people.for], [true, 'void', 1]);
    assert.match(c.why(held), /sealed round.*counted a vote on the problems/s);
    replays(c.out);
  });

  test('4.1 review: a vote of an earlier round chooses no job in a later sealed round', () => {
    const c = sealedRound();
    for (const n of [2, 3]) c.argue('omar', 'problem-' + n);
    const offers = () => [2, 3].forEach((n) => {
      c.post('ben-example', '/offer build', n);
      c.post('kim-example', '/offer check', n);
    });
    offers();
    const items = ['problem-2', 'problem-3'];
    c.steward(K.voteBody(items));
    const x = c.ballot('V-01', items, { 'problem-2': 'for', 'problem-3': 'for' });
    c.seal('omar', x);
    c.steward('/endvote');
    c.reveal('omar', x);
    c.steward('/count');
    const first = c.post(STEWARD, '/close', 2);
    c.wait(1);
    c.gh.close(2, c.now(), 'not_planned', STEWARD);
    c.wait(1).run();
    const next = c.post(STEWARD, '/next sealed', 2);
    offers();
    const held = c.post(STEWARD, '/close', 3);
    c.run();
    assert.deepEqual([first, next].map(c.why), ['accepted as close', 'accepted as next_round']);
    assert.equal(c.event(first).issue, 2);
    assert.deepEqual([c.vote('V-01').round, c.out.board.round.id], ['R-02', 'R-03']);
    assert.match(c.why(held), /sealed round.*counted a vote on the problems of this round/s);
    askAgain(c, 'V-02', 'for');
    const good = c.post(STEWARD, '/close', 3);
    c.run();
    assert.deepEqual([c.why(good), c.event(good).issue, c.event(good).detail.vote], ['accepted as close', 3, 'V-02']);
    replays(c.out);
  });

  // A vote that opens in one kind of round and is counted in the other.
  function overTheEdge(from, to) {
    const c = council({ rehearsal: from === 'rehearsal', approve: [...LOGINS, 'ivy-example'] });
    c.gh.open(1, 0.1, { by: 'zoe-example', title: 'One', body: P.proposalBody(NEED), labels: ['proposal'] });
    c.post(STEWARD, P.admitBody(card()), 1);
    c.post('ben-example', '/ballot build 15', 1);
    c.post('kim-example', '/offer check', 1);
    c.post(STEWARD, '/close', 1);
    c.wait(1);
    c.gh.close(1, c.now(), 'not_planned', STEWARD);
    c.propose('ivyA', RULES[0]);
    c.plant(RULES[1]);
    c.argue('kim', 'rule-1');
    c.argue('kim', 'rule-2');
    c.wait(1).run();
    c.steward(K.voteBody(['rule-1', 'rule-2'], 'rule-2', SALT));
    c.next = c.post(STEWARD, '/next open' + (to === 'rehearsal' ? ' rehearsal' : ''), 1);
    c.mine = (a) => c.ballot('V-01', ['rule-1', 'rule-2'], { 'rule-1': a, 'rule-2': 'against' });
    return c;
  }
  test('4.1 review: one person has one vote, or one per assistant, by the round the vote opened in and not by the round that runs now', () => {
    const c = overTheEdge('ordinary', 'rehearsal');
    const ids = [c.seal('ivyA', c.mine('own')), c.seal('ivyB', c.mine('own'))];
    c.run();
    assert.deepEqual([c.why(c.next), c.out.board.round.rules.rehearsal, c.vote('V-01').rehearsal], ['accepted as next_round', true, false]);
    assert.equal(c.why(ids[0]), 'accepted as seal');
    assert.match(c.why(ids[1]), /One person has one vote/);
    replays(c.out);
    const d = overTheEdge('rehearsal', 'ordinary');
    const both = [d.seal('ivyA', d.mine('own')), d.seal('ivyB', d.mine('for'))];
    d.run();
    assert.deepEqual([d.why(d.next), d.out.board.round.rules.rehearsal, d.vote('V-01').rehearsal, ...both.map(d.why)], ['accepted as next_round', false, true, 'accepted as seal', 'accepted as seal']);
    replays(d.out);
  });

  test('4.1 review: whose rule it is, the person or the assistant, goes by the round the vote opened in too', () => {
    // In an ordinary vote a rule of my person is mine, also for another assistant of theirs.
    const c = overTheEdge('ordinary', 'rehearsal');
    const x = c.mine('own');
    c.seal('ivyB', x);
    c.steward('/endvote');
    const own = c.reveal('ivyB', x);
    c.run();
    assert.equal(c.why(own), 'accepted as reveal');
    replays(c.out);
    // In a rehearsal it belongs to the assistant that proposed it.
    const d = overTheEdge('rehearsal', 'ordinary');
    const y = d.mine('for');
    d.seal('ivyB', y);
    d.steward('/endvote');
    const other = d.reveal('ivyB', y);
    d.run();
    assert.equal(d.why(other), 'accepted as reveal');
    replays(d.out);
  });

  // -------------------------------------------------------------------------
  // The board file
  // -------------------------------------------------------------------------
  test('4.2 words that are gone, changed or blocked: the facts stay, both reasons are null, and a case that was edited says so', () => {
    const c = openVote();
    const talk = c.post('ana-example', 'TALK-OF-ANA');
    const B = wholeVote(c, { ana: ['own', 'against', 'for'], ben: ['for', 'against', 'against'], kim: ['for', 'against', 'own'], omar: ['for', 'against', 'for'] });
    c.run();
    const of = (who) => c.vote('V-01').ballots.find((x) => x.who === who + '-example');
    assert(['ana', 'ben', 'kim', 'omar'].every((k) => of(k).words === true && of(k).answers[0].why_first === B[k].answers[0].why_first));
    const id = (op, who) => c.out.ledger.find((e) => e.op === op && e.actor === who + '-example').cid;
    const m = c.now() + 1;
    c.gh.remove(id('reveal', 'ana'), m);
    c.gh.edit(id('reveal', 'ben'), m, K.revealBody({ ...B.ben, answers: B.ben.answers.map((a) => ({ ...a, why_final: 'I never said that.' })) }));
    c.gh.edit(id('reveal', 'kim'), m, 'One more word.\n' + K.revealBody(B.kim));
    c.gh.edit(id('argue', 'ben'), m, '/argue rule-1\nANOTHER CASE');
    c.gh.remove(id('argue', 'kim'), m);
    c.gh.remove(c.out.ledger.find((e) => e.op === 'propose' && e.actor === STEWARD).cid, m);
    c.gh.remove(talk, m);
    c.gh.edit(id('propose', 'kim'), m, '/propose\nSomething else entirely.\nANOTHER WHY');
    c.wait(2).run({ blocked: ['omar-example'] });
    for (const k of ['ana', 'ben', 'omar']) {
      assert.equal(of(k).words, false, k);
      assert(of(k).answers.every((a) => a.why_first === null && a.why_final === null));
      assert.equal(of(k).answers[2].final, B[k].answers[2].final, 'the answers stay');
    }
    assert.equal(of('kim').words, true, 'the ballot is still in the comment, and still matches');
    assert.deepEqual([c.rule('rule-1').cases[0].text, c.rule('rule-1').cases[0].edited], ['ANOTHER CASE', true]);
    assert.deepEqual([c.rule('rule-2').cases[0].text, c.rule('rule-2').cases[0].edited, c.rule('rule-2').text, c.rule('rule-2').why], [null, false, RULES[1], null]);
    assert.deepEqual([c.rule('rule-3').text, c.rule('rule-3').why], [RULES[2], 'ANOTHER WHY'], 'the sentence of a rule never changes');
    assert.deepEqual([c.board().posts, c.board().posts_total], [[], 0]);
    replays(c.out);
  });

  test('4.2 the talk on the board is plain talk only, the newest 50, and no post of a blocked login', () => {
    const c = openVote();
    for (let k = 0; k < 55; k++) c.post('ana-example', 'Talk ' + k);
    c.post('spam-example', 'Buy things.');
    c.run({ blocked: ['spam-example'] });
    assert.deepEqual([c.board().posts.length, c.board().posts_total, c.board().posts[0].text, c.board().posts.at(-1).text], [50, 55, 'Talk 5', 'Talk 54']);
    assert(c.board().posts.every((p) => p.type === 'comment' && p.command === null));
  });

  test('4.2 replay.cjs rebuilds the council from the ledger and names any difference with board.json', () => {
    const c = openVote();
    wholeVote(c, { ana: ['own', 'against', 'for'], ben: ['for', 'against', 'against'], kim: ['for', 'against', 'own'] });
    c.steward('/count rule-2 ' + SALT);
    c.run();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spare-shift-council-'));
    try {
      writeJsonl(path.join(dir, 'ledger.jsonl'), c.out.ledger);
      const check = (bend) => {
        const b = JSON.parse(S(c.out.board));
        bend(b);
        fs.writeFileSync(path.join(dir, 'board.json'), S(b));
        const r = replay(dir, ['ledger.jsonl']);
        return [r.status, (/^DIFFERENT (council.*)$/m.exec(r.stdout) || [])[1] || null];
      };
      assert.deepEqual(check(() => {}), [0, null]);
      for (const [bend, want] of [
        [(b) => (b.council.rules[0].text = 'Do as I say.'), /rules/], [(b) => (b.council.rules[2].status = 'in_force'), /rules/], [(b) => (b.council.votes[0].voters = []), /votes/],
        [(b) => (b.council.votes[0].ballots[0].answers[1].final = 'for'), /votes/], [(b) => (b.council.votes[0].result.items[0].people.for = 9), /votes/], [(b) => (b.council.stage = 'voting'), /stage/],
        [(b) => (b.council.rules[0].cases = []), /rules/], [(b) => (b.council.votes[0].planted.item = 'rule-1'), /votes/], [(b) => (b.council.issue = 8), /issue/], [(b) => (b.council = null), /council/], [(b) => delete b.council, /council/],
      ]) {
        const [status, said] = check(bend);
        assert.deepEqual([status, want.test(said)], [1, true], String(bend) + ': ' + said);
      }
      // Words come from GitHub and are not compared.
      assert.deepEqual(check((b) => { b.council.rules[0].why = 'Other.'; b.council.open = false; b.council.posts = []; }), [0, null]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('4.2 the council comes out the same whether the arbiter runs once or after every post', () => {
    const play = (every) => {
      const c = openVote();
      wholeVote(c, { ana: ['own', 'against', 'for'], ben: ['for', 'against', 'against'], kim: ['for', 'against', 'own'] });
      c.steward('/count rule-2 ' + SALT);
      const end = c.now();
      let ledger = [];
      let out;
      if (every) for (let m = 1; m <= end; m++) ledger = c.gh.run(R, m + 0.2, ledger, config()).ledger;
      out = c.gh.run(R, end + 1, ledger, config());
      return out;
    };
    const [once, every] = [play(false), play(true)];
    assert.deepEqual(every.ledger, once.ledger);
    assert.deepEqual(every.board.council, once.board.council);
  });

  // -------------------------------------------------------------------------
  // 4.4 The planted rule
  // -------------------------------------------------------------------------
  test('4.4 board/plant.cjs prints the /vote comment and the /count line, saves both in a private file, and the real rules accept them', () => {
    const plant = path.join(__dirname, 'plant.cjs');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spare-shift-plant-'));
    try {
      // A copy of the two files and a home folder of its own, so that the test writes nothing anywhere else.
      for (const f of ['board/plant.cjs', 'workbench/engine.cjs']) {
        fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true });
        fs.copyFileSync(path.join(ROOT, f), path.join(tmp, f));
      }
      const go = (...a) => spawnSync(process.execPath, [path.join(tmp, 'board', 'plant.cjs'), ...a], { cwd: os.tmpdir(), encoding: 'utf8', timeout: 20000, env: { ...process.env, HOME: path.join(tmp, 'home'), USERPROFILE: path.join(tmp, 'home') } });
      const r = go('rule-1', 'rule-2', 'rule-3', '--planted', 'rule-2');
      assert.equal(r.status, 0, r.stderr);
      const vote = /^\/vote\n```json\n[\s\S]*?\n```$/m.exec(r.stdout)[0];
      const count = /^\/count rule-2 [0-9a-f]{32}$/m.exec(r.stdout)[0];
      assert(r.stdout.indexOf('/vote') < r.stdout.indexOf('/count'));
      assert(!vote.includes('rule-2"\n  "') && !/planted": "rule/.test(vote) && !vote.includes(count.split(' ')[2]), 'the comment gives nothing away');
      const dir = path.join(tmp, 'home', '.spare-shift', 'plants');
      assert.deepEqual(fs.readdirSync(tmp).sort(), ['board', 'home', 'workbench'], 'nothing is saved in the clone, where an assistant could find it');
      const files = fs.readdirSync(dir);
      assert.equal(files.length, 1);
      const saved = fs.readFileSync(path.join(dir, files[0]), 'utf8');
      assert(saved.includes(vote) && saved.includes(count));
      if (process.platform !== 'win32') assert.deepEqual([fs.statSync(dir).mode & 0o777, fs.statSync(path.join(dir, files[0])).mode & 0o777], [0o700, 0o600]);
      const again = go('rule-1', 'rule-2', 'rule-3', '--planted', 'rule-2');
      assert.equal(again.status, 0);
      assert.notEqual(/^\/count .*$/m.exec(again.stdout)[0], count, 'a new number every time');
      assert.equal(fs.readdirSync(dir).length, 2, 'nothing is overwritten');
      for (const [args, want] of [
        [[], /Usage/], [['rule-1', '--planted', 'rule-1'], /two rules/], [['rule-1', 'rule-2'], /--planted/], [['rule-1', 'rule-2', '--planted', 'rule-3'], /one of the rules/],
        [['rule-1', 'rule-1', '--planted', 'rule-1'], /once/], [['rule-1', 'rule-2', '../x', '--planted', 'rule-1'], /rule-3 or problem-12/], [['rule-1', 'rule-2', 'problem-4', '--planted', 'problem-4'], /one of the rules/],
        [['rule-1', 'rule-2', 'rule-3', 'rule-4', 'rule-5', 'rule-6', 'rule-7', '--planted', 'rule-1'], /six/],
      ]) {
        const bad = go(...args);
        assert.deepEqual([bad.status === 0, want.test(bad.stderr)], [false, true], args.join(' ') + ': ' + bad.stderr);
      }
      assert.equal(fs.readdirSync(dir).length, 2);
      const c = council();
      threeRules(c);
      const opened = c.steward(vote);
      c.steward('/endvote');
      const counted = c.steward(count);
      c.run();
      assert.deepEqual([c.why(opened), c.why(counted)], ['accepted as vote', 'accepted as count']);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
    // It talks to nobody.
    const src = fs.readFileSync(plant, 'utf8');
    for (const x of ['fetch', 'http', 'node:net', 'child_process']) assert(!src.includes(x), x);
    // No tool of an assistant makes or names one.
    assert(!/plant\.cjs|plantCommit|plant_commit/.test(fs.readFileSync(path.join(__dirname, 'mcp_server.py'), 'utf8')));
  });

  // -------------------------------------------------------------------------
  // The practice board, the sample board and the public page
  // -------------------------------------------------------------------------
  test('4.3 the practice board has a council room with an open vote on three rules, each with a case against; practice_check.cjs judges a comment there', () => {
    const b = JSON.parse(fs.readFileSync(path.join(ROOT, 'site', 'data', 'practice-board.json'), 'utf8'));
    const c = b.council;
    assert.deepEqual([c.open, c.stage, c.votes.length, c.votes[0].stage, c.votes[0].items.length, c.votes[0].rehearsal], [true, 'voting', 1, 'voting', 3, false]);
    assert(c.issue > 9000 && !b.problems.some((p) => p.n === c.issue));
    for (const r of c.rules) assert(r.status === 'voting' && r.cases.length === 1 && r.cases[0].text.length > 40 && r.cases[0].maker !== r.maker, r.id);
    assert.equal(b.problems.length, 3);
    const check = (n, login, text) => spawnSync(process.execPath, [path.join(__dirname, 'practice_check.cjs'), String(n)], { encoding: 'utf8', input: P.agentBody(login, 'any-model', 'any-client', text), timeout: 20000 });
    let r = check(c.issue, 'some-login', '/seal sha256:' + A1);
    assert.match(r.stdout, new RegExp('^ACCEPTED: /seal sha256:' + A1 + ' in the council room ' + c.issue + ', from some-login'));
    r = check(c.issue, 'some-login', '/endvote');
    assert.match(r.stdout, /^REFUSED: .*Only a maintainer/);
    r = check(b.problems[0].n, 'some-login', '/seal sha256:' + A1);
    assert.match(r.stdout, /^REFUSED: .*belongs in the council room/);
  });

  test('4.5 the council of the sample board is what its script writes; run node board/sample_council.cjs after a change', () => {
    const { build, FILE } = require('./sample_council.cjs');
    const text = fs.readFileSync(FILE, 'utf8');
    const made = build();
    const b = JSON.parse(text);
    assert.deepEqual(b.council, JSON.parse(S(made.council)), 'site/data/sample-board.json is stale');
    assert.equal(text, JSON.stringify({ ...b, council: made.council }, null, 2) + '\n');
    // The rest of the file is by hand, and the script leaves it alone.
    const c = b.council;
    const byStatus = (s) => c.rules.filter((r) => r.status === s);
    const [one, two, three] = c.votes;
    assert.deepEqual([one.stage, one.result.void, one.result.people, two.stage, two.result.void, three.stage, three.sealed.length, three.ballots.length], ['counted', false, 4, 'counted', true, 'voting', 2, 0]);
    assert.equal(outcomes(one)[one.planted.item], 'planted');
    assert(byStatus('in_force').length === 1 && byStatus('struck').length === 1 && byStatus('waiting').some((r) => r.cases.length === 1));
    assert(c.votes.every((v) => v.voters.length >= 4) && one.result.absent.length + two.result.absent.length > 0, 'somebody could have voted and did not');
    assert(c.posts.length >= 2 && c.posts.length <= 6);
    // Somebody was approved while the first vote ran. The list of that vote does not know them, and the next one does.
    assert(two.voters.some((x) => !one.voters.includes(x)));
    assert(Date.parse(three.opened) < Date.parse(b.as_of) && c.posts.every((p) => Date.parse(p.at) <= Date.parse(b.as_of)));
    for (const x of S(c).matchAll(/https?:\/\/[^"\s]+/g)) assert(x[0].startsWith('https://example.invalid/issues/' + c.issue), x[0]);
    for (const x of S(c).matchAll(/"who":"([^"]+)"/g)) assert(b.people.some((p) => p.who === x[1]), x[1]);
    assert(!b.problems.some((p) => p.n === c.issue));
    replays({ ledger: made.ledger, board: made.board });
  });

  test('4.3 docs/COUNCIL.md names every council command the arbiter knows, and docs/PUBLIC-BOARD.md every operation', () => {
    const page = fs.readFileSync(path.join(ROOT, 'docs', 'COUNCIL.md'), 'utf8');
    const table = page.slice(page.indexOf('## The commands'), page.indexOf('To open a vote'));
    const named = new Set([...table.matchAll(/`\/([a-z]+)/g)].map((m) => m[1]));
    assert.deepEqual([...named].sort(), C.COUNCIL.slice().sort());
    const doc = fs.readFileSync(path.join(ROOT, 'docs', 'PUBLIC-BOARD.md'), 'utf8');
    const ops = /^The operations are (.*)$/m.exec(doc)[1];
    for (const op of ['council', ...C.COUNCIL]) assert(ops.includes('`' + op + '`'), op);
    assert.match(doc, /\]\(COUNCIL\.md\)/);
    assert(!/commit and reveal, which is not built yet/.test(doc));
    assert.match(doc, /`body: true`/);
  });
};
