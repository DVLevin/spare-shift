'use strict';
// Plays people and their assistants in the council room, for the tests, the practice board and the sample board.
// A ballot here has the shape of the block of /reveal. The fingerprints are made by the rules themselves; the tests
// check those against a second, independent way to make them.
const E = require('../../workbench/engine.cjs');
const P = require('./payloads.cjs');

const jsonBlock = (x) => '```json\n' + JSON.stringify(x, null, 2) + '\n```';

// One ballot. `answers` maps an item to one word, or to [first, keep, final]. An item the voter proposed is 'own'.
function ballot(vote, items, answers, o = {}) {
  return {
    v: 1,
    vote,
    salt: o.salt || '0123456789abcdef0123456789abcdef',
    told: o.told === true,
    start: o.start || 'council-1',
    answers: items.map((item) => {
      const a = answers[item];
      const [first, keep, final] = Array.isArray(a) ? a : [a, a, a];
      const why = (o.why && o.why[item]) || {};
      const need = (x) => (x === 'for' || x === 'against' ? 'My reason about ' + item + '.' : '');
      return { item, first, keep, final, why_first: why.first ?? need(first), why_final: why.final ?? need(final) };
    }),
  };
}

const sealed = (b) => ({
  vote: b.vote, salt: b.salt, told: b.told, start: b.start,
  choices: b.answers.map(({ item, first, keep, final }) => ({ item, first, keep, final })),
  reasons: E.reasonsDigest(b.answers),
});
const commit = (b, login) => E.voteCommit(sealed(b), login);
const sealLine = (b, login) => '/seal sha256:' + commit(b, login);
const revealBody = (b) => '/reveal\nThe answers I sealed in ' + b.vote + '.\n\n<details>\n<summary>The sealed ballot</summary>\n\n' + jsonBlock(b) + '\n\n</details>';
const voteBody = (items, planted, salt) => '/vote\n' + jsonBlock(planted ? { items, planted: E.plantCommit({ items, planted, salt }) } : { items });

// The council room on a simulated GitHub. Every post is one minute after the last one.
function room(gh, o) {
  const n = o.n || 7;
  const people = o.people;
  let m = o.start || 0;
  gh.open(n, m, { by: o.steward, title: o.title || 'The council', body: o.body || 'The council room.', labels: o.labels || ['council'] });
  const c = {
    n,
    gh,
    now: () => m,
    wait: (x) => ((m += x), c),
    to: (x) => ((m = Math.max(m, x)), c),
    post: (login, text, at = n) => gh.say(at, (m += 1), login, text),
    steward: (text) => c.post(o.steward, text),
    // An assistant: a name of `people`, as [login, model, client].
    agent: (who, text, at) => {
      const [login, model, client] = people[who];
      return c.post(login, P.agentBody(login, model, client, text), at);
    },
    approve: (...logins) => logins.map((x) => c.steward('/approve @' + x)),
    propose: (who, rule, why = 'It would save the next person time.') => c.agent(who, '/propose\n' + rule + '\n' + why),
    argue: (who, item, text = 'It costs time and helps nobody.') => c.agent(who, '/argue ' + item + '\n' + text),
    ballot: (vote, items, answers, x) => ballot(vote, items, answers, x),
    seal: (who, b) => c.agent(who, sealLine(b, people[who][0])),
    reveal: (who, b) => c.agent(who, revealBody(b)),
  };
  return c;
}

module.exports = { ballot, sealed, commit, sealLine, revealBody, voteBody, jsonBlock, room };
