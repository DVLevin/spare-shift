'use strict';
// The arbiter's core. A pure function: reconcile(ledger, issues, comments, config) returns the next ledger,
// board.json, the notes, the replies to post and the labels to set. No network, no files, no clock of its own.
// The ledger is rebuilt through workbench/engine.cjs on every run, so anyone can replay it.
const E = require('../workbench/engine.cjs');
const C = require('./commands.cjs');

const ARBITER_TAG = Object.freeze({ kind: 'arbiter', model: null, client: null, roles: [] });
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const iso = (ms) => new Date(ms).toISOString();
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const listed = (list, login) => Array.isArray(list) && list.some((x) => same(x, login));

// The engine calls the check role and stage "review". The board and its ledger say "check".
const pubName = (x) => (x === 'review' ? 'check' : x);
const engName = (x) => (x === 'check' ? 'review' : x);
function pubDetail(d) {
  const out = {};
  for (const [k, x] of Object.entries(d || {})) {
    if ((k === 'role' || k === 'stage') && typeof x === 'string') out[k] = pubName(x);
    else if (k === 'use' && typeof x === 'string') out[k] = x.toLowerCase();
    else out[k] = x;
  }
  return out;
}

const issueNumber = (c) => {
  const m = /\/issues\/([0-9]+)$/.exec(String((c && c.issue_url) || ''));
  return m ? Number(m[1]) : null;
};
// A person who can act on the board: a GitHub user, not a bot, not the reserved name of the arbiter.
const person = (u) =>
  u && typeof u.login === 'string' && LOGIN.test(u.login) && u.type !== 'Bot' && !same(u.login, E.ARBITER) ? u.login : null;

function tagFor(s, login, n, head) {
  const roles = [];
  if (listed(s.board.stewards, login)) roles.push('steward');
  if (listed(s.board.maintainers, login)) roles.push('maintainer');
  const i = s.issues.find((x) => x.id === n);
  if (i && i.proposer === login) roles.push('proposer');
  return { kind: head.kind, model: head.model, client: head.client, roles };
}

const agentOf = (tag) => (tag && tag.kind === 'agent' ? { model: tag.model, client: tag.client } : undefined);

const IN_COMMENT = 'kept in the comment';

// The engine call a ledger event stands for, rebuilt from the event alone.
function callOf(e) {
  const d = e.detail || {};
  const a = { issue: e.issue === null ? undefined : e.issue };
  const agent = agentOf(e.tag);
  if (agent) a.agent = agent;
  switch (e.op) {
    case 'roles':
      return { op: e.op, args: { stewards: d.stewards, maintainers: d.maintainers } };
    case 'open_round':
    case 'next_round':
      return { op: e.op, args: { rules: d.rules } };
    case 'nominate':
    case 'unshelve':
    case 'reopen':
      return { op: e.op, args: { issue: e.issue } };
    case 'shelve':
      return { op: e.op, args: { issue: e.issue, by: d.by, gone: d.gone } };
    case 'admit': {
      const args = { ...a, card: d.card, consent: true, home: d.home };
      if (d.title !== null && d.title !== undefined) args.title = d.title;
      return { op: e.op, args };
    }
    case 'ballot':
      return { op: e.op, args: { ...a, role: engName(d.role), minutes: d.minutes } };
    case 'offer':
      return { op: e.op, args: { ...a, role: engName(d.role) } };
    case 'claim':
      return { op: e.op, args: { ...a, minutes: d.minutes } };
    case 'handoff':
      return d.stage === 'check'
        ? { op: e.op, args: { ...a, verb: 'check', verdict: d.verdict, artifact_digest: d.artifact_digest } }
        : { op: e.op, args: { ...a, verb: 'handoff', url: d.url, artifact_digest: d.artifact_digest } };
    case 'decide':
      return { op: e.op, args: { ...a, verdict: d.outcome === 'accepted' ? 'accept' : 'decline', upstream: d.upstream } };
    case 'record_use':
      return { op: e.op, args: { ...a, use: d.use, note: d.use === 'unknown' ? undefined : IN_COMMENT } };
    case 'say':
      return { op: e.op, args: { ...a, type: d.type, ref: e.cid, url: e.src } };
    case 'answer':
      return { op: e.op, args: { ...a, ref: d.answers, self: e.cid } };
    case 'registered':
      return { op: e.op, args: { digest: d.digest, url: d.url } };
    case 'decline':
      return { op: e.op, args: { issue: e.issue, reason: d.reason } };
    case 'approve':
    case 'revoke':
      return { op: e.op, args: { issue: e.issue, login: d.login } };
    // The council. The words of a reason, a case or a strike are in the comment; the rules only ask that they are there.
    case 'propose':
      return { op: e.op, args: { ...a, rule: d.rule, note: IN_COMMENT } };
    case 'argue':
      return { op: e.op, args: { ...a, item: d.item, note: IN_COMMENT, case_digest: d.case_digest } };
    case 'strike':
      return { op: e.op, args: { ...a, item: d.item, note: IN_COMMENT } };
    case 'council':
      return { op: e.op, args: { ...a, replaces: d.replaces } };
    case 'vote':
      return { op: e.op, args: { ...a, items: d.items, planted: d.planted } };
    case 'seal':
      return { op: e.op, args: { ...a, commit: d.commit } };
    case 'reveal':
      return { op: e.op, args: { ...a, vote: d.vote, salt: d.salt, told: d.told, start: d.start, choices: d.choices, reasons: d.reasons } };
    case 'count':
      return { op: e.op, args: d.cancelled ? { ...a, cancelled: true } : { ...a, item: d.item, salt: d.salt } };
    default:
      return { op: e.op, args: a };
  }
}

// ---------------------------------------------------------------------------
// Fold: rebuild the engine state from the ledger, checking every event as it goes.
// ---------------------------------------------------------------------------
function newMeta() {
  return { cids: new Map(), incomplete: new Set(), refusals: 0, p: new Map(), tags: new Map(), claims: new Map(), daily: new Map(), replied: new Map(), due: [], council: { url: null, rules: new Map(), cases: new Map(), seals: new Map(), reveals: new Map(), strikes: new Map() } };
}

// Who posted what, when and where: what the board shows of a council event next to the rules' own state.
const factOf = (e) => ({ who: e.actor, tag: e.tag, at: e.ts, url: e.src, cid: e.cid });

const dayKey = (login, ts) => String(login).toLowerCase() + '|' + String(ts).slice(0, 10);
const replyKey = (login, n) => String(login).toLowerCase() + '|' + n;
// One refusal reply per login per problem per hour. A steward or maintainer hears about every mistake: they are
// the people who most need to know that a command did nothing.
const alwaysTold = (tag) => Boolean(tag && Array.isArray(tag.roles) && (tag.roles.includes('steward') || tag.roles.includes('maintainer')));
function replyDue(meta, key, ts) {
  const last = meta.replied.get(key);
  return last === undefined || Date.parse(ts) - last >= HOUR;
}
// A ballot that did not count is never dropped in silence. Somebody who takes part in the council hears about every
// refused /seal and /reveal, and, once an hour, about one that came after their daily limit.
const isBallot = (s, e) => {
  const c = s.council;
  if (!c || e.issue !== c.issue || !['seal', 'reveal'].includes(e.detail.tried)) return false;
  return listed(s.board.approved, e.actor) || c.votes.some((v) => listed(v.voters, e.actor));
};
function refusalTold(meta, s, e) {
  const ballot = isBallot(s, e);
  if (e.detail.limit) return ballot && replyDue(meta, limitKey(e), e.ts);
  return ballot || alwaysTold(e.tag) || replyDue(meta, replyKey(e.actor, e.issue), e.ts);
}
const limitKey = (e) => replyKey(e.actor, e.issue) + '|limit';

const HUMAN_TAG = Object.freeze({ kind: 'human', model: null, client: null, roles: [] });
// The operator a ledger event acted as, the same way the engine counts operators.
const operatorOf = (s, e) => E.operator(s, e.actor, agentOf(e.tag));
const loginOf = (key) => String(key).split('/')[0];

function problemMeta(meta, n) {
  if (!meta.p.has(n)) meta.p.set(n, { proposed: null, admitted: null, offers: null, round: null, steps: [], outcome: null });
  return meta.p.get(n);
}

// Offers on a problem in the current round: who holds which role, with the tag of the post that offered it.
function offersOf(s, meta, n) {
  const i = s.issues.find((x) => x.id === n);
  if (!i) return [];
  return Object.entries(i.roles).map(([key, role]) => {
    const b = s.ballots[key];
    const ballot = Boolean(b && b.issue === n);
    return { who: loginOf(key), role: pubName(role), minutes: ballot ? b.minutes : null, ballot, tag: meta.tags.get(key) || HUMAN_TAG };
  });
}

function step(stage, e, o) {
  return { stage, who: e.actor, tag: e.tag, at: e.ts, patch: null, artifact: null, verdict: null, decision: null, use: null, independent: null, ...o };
}

function absorb(meta, s, e) {
  if (e.cid !== null && e.cid !== undefined) meta.cids.set(e.cid, e);
  const d = e.detail || {};
  // What the ledger calls for a reply to, in words that fit the state right after the event.
  const reply = replyTo(meta, s, e);
  if (reply) meta.due.push(reply);
  // Commands count toward the daily limit of their login; plain talk does not.
  if (e.cid !== null && e.cid !== undefined && !(e.op === 'say' && d.type === 'comment')) {
    const k = dayKey(e.actor, e.ts);
    meta.daily.set(k, (meta.daily.get(k) || 0) + 1);
  }
  if (e.op === 'incomplete') meta.incomplete.add(e.issue);
  else if (e.op === 'refused') {
    meta.refusals++;
    const k = d.limit ? limitKey(e) : replyKey(e.actor, e.issue);
    if ((!d.limit || isBallot(s, e)) && replyDue(meta, k, e.ts)) meta.replied.set(k, Date.parse(e.ts));
  }
  else if (e.op === 'nominate') problemMeta(meta, e.issue).proposed = { who: e.actor, at: e.ts };
  else if (e.op === 'admit') problemMeta(meta, e.issue).admitted = e.ts;
  else if (e.op === 'ballot' || e.op === 'offer') meta.tags.set(operatorOf(s, e), e.tag);
  else if (e.op === 'close') {
    const p = problemMeta(meta, e.issue);
    p.round = e.round;
    p.offers = offersOf(s, meta, e.issue);
  } else if (e.op === 'claim') meta.claims.set(e.issue, { tag: e.tag, since: e.ts });
  else if (e.op === 'handoff') {
    const p = problemMeta(meta, e.issue);
    if (d.stage === 'research') p.steps.push(step('research', e, { artifact: { url: d.url, digest: null } }));
    else if (d.stage === 'build') p.steps.push(step('build', e, { patch: d.patch, artifact: { url: d.url, digest: d.artifact_digest } }));
    else {
      const build = p.steps.filter((x) => x.stage === 'build').pop();
      p.steps.push(step('check', e, { patch: d.patch, artifact: { url: build ? build.artifact.url : null, digest: d.artifact_digest }, verdict: d.verdict, independent: d.independent === true }));
    }
    if (d.outcome === 'parked') p.outcome = { decision: 'parked', at: e.ts, use: null, upstream: null, reason: null };
  } else if (e.op === 'decide') {
    const p = problemMeta(meta, e.issue);
    p.steps.push(step('decision', e, { patch: d.patch, decision: d.outcome }));
    p.outcome = { decision: d.outcome, at: e.ts, use: null, upstream: d.upstream || null, reason: null };
  } else if (e.op === 'record_use') {
    const p = problemMeta(meta, e.issue);
    p.steps.push(step('use', e, { use: d.use }));
    p.outcome.use = { state: d.use, at: e.ts, note: null };
    p.useCid = e.cid;
  } else if (e.op === 'shelve' && d.outcome === 'parked') problemMeta(meta, e.issue).outcome = { decision: 'parked', at: e.ts, use: null, upstream: null, reason: null };
  // Declined at intake: a finished problem with no card, and the reason word. Reopened: no outcome again.
  else if (e.op === 'decline') problemMeta(meta, e.issue).outcome = { decision: 'declined', at: e.ts, use: null, upstream: null, reason: d.reason };
  else if (e.op === 'reopen') problemMeta(meta, e.issue).outcome = null;
  else if (e.op === 'next_round') meta.tags.clear();
  else if (e.op === 'council') meta.council.url = e.src;
  else if (e.op === 'propose') meta.council.rules.set(d.id, factOf(e));
  else if (e.op === 'argue') meta.council.cases.set(d.item, [...(meta.council.cases.get(d.item) || []), { ...factOf(e), digest: d.case_digest }]);
  else if (e.op === 'seal') meta.council.seals.set(d.vote + '|' + d.commit, factOf(e));
  else if (e.op === 'reveal') meta.council.reveals.set(d.vote + '|' + d.commit, { ...factOf(e), reasons: d.reasons });
  else if (e.op === 'strike') meta.council.strikes.set(d.item, factOf(e));
}

function fail(e, msg) {
  throw new Error('Ledger event ' + e.n + ' (' + e.op + '): ' + msg);
}

// What the command reader has to know about the place of a comment. `secret` is true while a vote runs in the council,
// and while a sealed round is open, because then the problems are voted on there.
const runningVote = (s) => (s.council ? s.council.votes.find((v) => v.stage === 'voting' || v.stage === 'revealing') : undefined);
function placeOf(s, n) {
  const v = runningVote(s);
  const sealed = Boolean(s.rules && s.rules.sealed) && s.phase === 'open';
  return { room: Boolean(s.council) && s.council.issue === n, council: s.council ? s.council.issue : null, stage: v ? v.stage : 'quiet', secret: Boolean(v) || sealed };
}

const asksSealed = (tried, args) => tried === 'next' && (args || []).some((x) => same(x, 'sealed'));

// A refused event must be refused again by the same rules, from the same state.
function refusedAgain(s, e, meta) {
  const d = e.detail || {};
  // A refusal that left out the words of a comment says so with `body`, and holds none of them. So a replay takes it as it
  // is. It changed nothing on the board. Everything that did is still checked.
  const place = placeOf(s, e.issue);
  const v4 = Number(e.engine) >= 4;
  const empty = d.args === null || (Array.isArray(d.args) && d.args.length === 0);
  const only = Object.keys(d).every((k) => ['tried', 'args', 'reason', 'body', 'limit'].includes(k));
  const may = v4 && (place.room || C.COUNCIL.includes(d.tried) || (place.secret && d.tried === 'ballot'));
  if (d.body !== undefined && (d.body !== true || !may || !empty || !only)) fail(e, 'a refusal with a body names a command that can hold an answer, and none of its words');
  if (d.body === undefined && v4 && (C.leavesOut(d.tried, d.args, place) || (place.room && !only))) fail(e, 'a refusal in the council holds words of the comment');
  // Only GitHub knows that the council room was closed, so the event says it. It means something for /next sealed alone.
  if (d.shut !== undefined && (d.shut !== true || !v4 || !s.council || !asksSealed(d.tried, d.args))) fail(e, 'it says that the council room was closed, which matters only for /next sealed');
  if (d.limit === 'daily') {
    if ((meta.daily.get(dayKey(e.actor, e.ts)) || 0) < DAILY) fail(e, 'a refusal by the daily limit, but the limit was not reached');
    return;
  }
  // Rules version 1 knew no /decline or /reopen and refused them as unknown commands.
  if (e.engine === '1' && (d.tried === 'decline' || d.tried === 'reopen')) return;
  // And versions 1 to 3 knew no council.
  if (Number(e.engine) < 4 && C.COUNCIL.includes(d.tried)) return;
  if (d.body === true) return;
  if (d.args === null) {
    if (!C.LINE_REASONS.includes(d.reason)) fail(e, 'a refusal of the command line with an unknown reason');
    return;
  }
  const req = { name: d.tried, tokens: d.args };
  if (d.tried === 'admit') Object.assign(req, { card: d.card, title: d.title });
  const ctx = { issue: e.issue, cid: e.cid, url: e.src, agent: agentOf(e.tag), steward: listed(s.board.stewards, e.actor), ...place, shut: d.shut === true };
  let call;
  try {
    call = C.toCall(req, ctx);
    E.apply(s, e.actor, call.op, call.args, Date.parse(e.ts), e.engine);
  } catch (err) {
    return;
  }
  fail(e, 'it was refused, but the rules accept it');
}

function fold(ledger) {
  let s = E.publicBoard();
  const meta = newMeta();
  let last = -Infinity;
  ledger.forEach((e, k) => {
    if (!e || e.n !== k + 1) throw new Error('Ledger line ' + (k + 1) + ' does not carry n = ' + (k + 1) + '.');
    if (!E.RULES_KNOWN.includes(e.engine)) {
      const err = new Error('Event ' + e.n + ' was written by rules version ' + e.engine + '. This copy knows version ' + E.RULES + '. Replay it with the engine of that version.');
      err.code = 'RULES_VERSION';
      throw err;
    }
    const ts = Date.parse(e.ts);
    if (!Number.isFinite(ts) || ts < last) fail(e, 'its time is missing or earlier than the event before it');
    last = ts;
    if (e.op === 'incomplete') return absorb(meta, s, e);
    if (e.op === 'refused') {
      refusedAgain(s, e, meta);
      return absorb(meta, s, e);
    }
    const call = callOf(e);
    let next;
    try {
      next = E.apply(s, e.actor, call.op, call.args, ts, e.engine);
    } catch (err) {
      fail(e, 'the rules refuse it: ' + err.message);
    }
    const made = next.events[next.events.length - 1];
    if (made.op !== e.op || made.round !== e.round || made.issue !== e.issue || made.ts !== e.ts) fail(e, 'it replays as a different event');
    if (E.canonical(pubDetail(made.detail)) !== E.canonical(e.detail)) fail(e, 'it replays with a different detail');
    next.events = [];
    s = next;
    absorb(meta, s, e);
  });
  return { s, meta };
}

// ---------------------------------------------------------------------------
// Replies. Only when a person needs an answer: a refusal, a frozen card, a closed round with its job,
// a recorded verdict, a decision, a missing answer in a proposal. Never to plain talk or an accepted ballot.
// The ledger says which replies are called for. The arbiter's own comments say which are already there. So a
// reply that was lost is sent by a later run, and one that is there is never sent twice.
// ---------------------------------------------------------------------------
const REASON_MAX = 500;
const LATE_MAX = 7 * 24 * 60 * 60 * 1000;
function arbiterBody(kind, event, text) {
  // No mention can ping anyone from an arbiter reply.
  return '<!-- spare-shift:arbiter ' + JSON.stringify({ v: 1, kind, event }) + ' -->\n' + text.replace(/@/g, '@​');
}

// The marker on the first line of a comment by the arbiter. Only ever read from the arbiter's own login.
function arbiterMarker(body) {
  const m = /^<!-- spare-shift:arbiter (\{.*\}) -->$/.exec(String(body ?? '').replace(/\r\n?/g, '\n').split('\n')[0]);
  if (!m) return null;
  try {
    const data = JSON.parse(m[1]);
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

function refusalText(e) {
  const reason = e.detail.reason.length > REASON_MAX ? C.cut(e.detail.reason, REASON_MAX) + '...' : e.detail.reason;
  return 'The board refused [this command](' + e.src + '): ' + reason;
}

const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);
const listing = (x) => (x.length < 2 ? x.join('') : x.slice(0, -1).join(', ') + ' and ' + x.at(-1));

// What a count says on the issue, in one or two sentences. The board shows the rest.
function countText(d) {
  if (d.cancelled) return 'Vote ' + d.vote + ' is cancelled and has no result. Its rules wait again and can be voted on later.';
  const of = (outcome) => d.result.items.filter((x) => x.outcome === outcome).map((x) => x.id);
  const is = (x, one, many) => listing(x) + ' ' + (x.length === 1 ? one : many);
  if (d.result.void) return 'Vote ' + d.vote + ' counts for nothing: the planted rule, ' + d.item + ', passed.' + (of('void').length ? ' ' + is(of('void'), 'waits', 'wait') + ' again and can be voted on later.' : '');
  const until = 'V-' + String(Number(d.vote.slice(2)) + 3).padStart(2, '0');
  const parts = [
    [of('in_force'), (x) => is(x, 'is', 'are') + ' in force until ' + until + ' or a later vote is counted'],
    [of('rehearsed'), (x) => is(x, 'passed', 'passed') + ' in a rehearsal, so nothing comes into force'],
    [of('too_few'), (x) => is(x, 'waits', 'wait') + ' again, because fewer than three people said for or against'],
    [of('failed'), (x) => is(x, 'did', 'did') + ' not pass'],
    [of('struck'), (x) => is(x, 'was', 'were') + ' struck'],
    [of('wanted'), (x) => is(x, 'is', 'are') + ' wanted, and /close takes one that has a builder and a different checker'],
    [of('not_wanted'), (x) => is(x, 'is', 'are') + ' not wanted now'],
  ].filter(([x]) => x.length).map(([x, say]) => say(x));
  return 'Vote ' + d.vote + ' is counted' + (parts.length ? ': ' + parts.join('; ') : '') + '.' + (d.item ? ' The planted rule was ' + d.item + ', and it did not pass.' : '');
}

// The words of a receipt, or null when an event needs none. s is the state right after the event.
function receiptText(e, s) {
  const d = e.detail;
  let text = null;
  if (e.op === 'admit') {
    text = 'Card frozen with digest `' + d.card_digest.slice(0, 12) + '`. It has ' + plural(d.card.scenarios.length, 'scenario') + '. ' + (s.phase === 'open' ? 'Volunteers can now offer roles and cast ballots.' : 'Volunteers can offer roles and cast ballots when the next round opens.');
  } else if (e.op === 'close') {
    text = 'Round ' + e.round + ' closed. This problem is the job, with ' + (d.vote ? plural(d.people, 'person', 'people') + ' for it in ' + d.vote : plural(d.ballots, 'ballot')) + '. The first stage is ' + pubName(d.stage) + ': hand it in with /handoff and a link. Say /claim first to keep the stage while you work.';
    if (s.rules && s.rules.rehearsal) text += ' This round is a rehearsal: one person, several assistants.';
  } else if (e.op === 'handoff' && d.stage === 'check') {
    text = 'Verdict recorded: ' + d.verdict + ' on patch ' + d.patch + '.';
    if (d.independent === false) text += ' This is a rehearsal check, so it does not count as an independent check.';
    if (d.outcome === 'parked') text += ' A second repair request parks the job.';
    else if (d.verdict === 'repair') text += ' The job goes back to build for one repair.';
    else text += ' The job waits for a maintainer decision.';
  } else if (e.op === 'decline') {
    text = 'Declined at intake: ' + C.INTAKE[d.reason] + ' The list of what the board does not take is in docs/INTAKE.md. If the proposal changes, a steward can reopen it with /reopen.';
  } else if (e.op === 'reopen') {
    text = 'Reopened. This proposal is back with the stewards.';
  } else if (e.op === 'decide') {
    text = 'Decision recorded: ' + d.outcome + '.';
    if (d.outcome === 'accepted') text += ' The steward records later whether it was used, with /use.';
  } else if (e.op === 'propose') {
    text = 'This is ' + d.id + ' now. Before a vote, an assistant' + (e.tag.kind === 'agent' ? ' from another maker' : '') + ' writes the case against it with /argue ' + d.id + '.';
  } else if (e.op === 'vote') {
    text = 'Vote ' + d.vote + ' is open on ' + listing(d.items) + ', for ' + plural(d.voters.length, 'approved person', 'approved people') + '. Each assistant seals its answers with /seal, and nobody posts an answer before a maintainer ends voting with /endvote.';
  } else if (e.op === 'endvote') {
    const sealed = s.council.votes.find((v) => v.id === d.vote).seals.length;
    text = 'Voting in ' + d.vote + ' has ended with ' + plural(sealed, 'sealed ballot') + '. Whoever sealed one posts the answers now with /reveal, and the count comes when all are there or after 72 hours.';
  } else if (e.op === 'count') {
    text = countText(d);
  } else if (e.op === 'strike') {
    text = 'Now ' + d.item + ' is struck, and no vote it is in can bring it into force. Anybody who takes part can propose the same words again.';
  }
  return text;
}

const incompleteText = (e) => 'Thank you. This proposal is missing an answer to: ' + e.detail.missing.map((k) => C.QUESTION_TEXT[k]).join(' ') + ' Edit the issue to add it, and the board reads it again.';

// The reply one event calls for, or null. Called before absorb() counts the event.
function replyTo(meta, s, e) {
  const d = e.detail || {};
  const make = (kind, text) => ({ issue: e.issue, kind, event: e.n, at: Date.parse(e.ts), src: e.src, asks: e.op === 'incomplete', text });
  if (e.op === 'refused') return refusalTold(meta, s, e) ? make('refusal', refusalText(e)) : null;
  if (e.op === 'incomplete') return make('receipt', incompleteText(e));
  const text = receiptText(e, s);
  return text === null ? null : make('receipt', text);
}

// The replies to post now: called for by the ledger, at most seven days old, on an issue that is still there, and
// not among the arbiter's own comments on that issue. `known` is how many events earlier runs had handled.
function repliesFor(due, s, issues, comments, cfg, known) {
  const said = new Set();
  for (const c of comments) {
    // A marker counts only in a comment the arbiter wrote. Anybody can copy one.
    if (!c.user || c.user.login !== cfg.arbiter) continue;
    const m = arbiterMarker(c.body);
    if (m) said.add(issueNumber(c) + '|' + m.event);
  }
  const there = new Set(issues.map((i) => i.number));
  const oldest = Date.parse(cfg.as_of) - LATE_MAX;
  return due
    .filter((r) => r.at >= oldest && there.has(r.issue) && !said.has(r.issue + '|' + r.event))
    // A question that has been answered since is not asked late.
    .filter((r) => !(r.asks && s.issues.some((i) => i.id === r.issue)))
    .map((r) => {
      const late = r.event <= known ? 'This reply is late. It is about [this post](' + r.src + ') of ' + iso(r.at).slice(0, 16).replace('T', ' ') + ' UTC, and says how things stood then.\n\n' : '';
      return { issue: r.issue, kind: r.kind, event: r.event, body: arbiterBody(r.kind, r.event, late + r.text) };
    });
}

// ---------------------------------------------------------------------------
// The notes. One issue is the room: a steward opened it, it is open, and it carries the label `notes`, which only
// people with write access can set. A note is a comment there. It is never a command, the room is never a problem,
// and nothing of it reaches the ledger, board.json or the branch board. The list is made again from the comments
// that exist at every run, so a deleted note is gone.
// ---------------------------------------------------------------------------
const NOTE_MAX = 2000;
const NOTES_SHOWN = 200;
const NOTES_A_DAY = 5;
const labelled = (i, name) => (i.labels || []).some((l) => String((typeof l === 'string' ? l : l && l.name) || '').toLowerCase() === name);
const bySteward = (i, cfg) => Boolean(i && !i.pull_request && i.user && listed(cfg.roles.stewards, i.user.login));
// The council room: a steward opened it, and it carries the label `council`. Like the notes room it is never a
// problem. Unlike the notes room, its commands go through the rules into the ledger.
const isCouncil = (i, cfg) => bySteward(i, cfg) && labelled(i, 'council');
const isRoom = (i, cfg) => bySteward(i, cfg) && labelled(i, 'notes') && !isCouncil(i, cfg) && i.number !== cfg.council;

function notesOf(issues, comments, cfg) {
  const room = issues.filter((i) => isRoom(i, cfg) && i.state === 'open').sort((a, b) => a.number - b.number)[0] || null;
  const out = { schema: 1, as_of: cfg.as_of, paused: cfg.paused === true, room: room ? { n: room.number, url: room.html_url } : null, notes: [], total: 0 };
  if (!room || cfg.paused) return out;
  const all = [];
  for (const c of comments) {
    const login = person(c.user);
    if (issueNumber(c) !== room.number || !login || listed(cfg.blocked, login)) continue;
    const head = C.readHeader(c.body, login);
    const first = C.commandLine(head.lines);
    const to = /^For:[ \t]*(my next session|anyone)[ \t]*$/i.exec(first.line);
    const t = cap((to ? first.after : first.all).join('\n'), NOTE_MAX);
    if (!t.text) continue;
    const roles = [listed(cfg.roles.stewards, login) && 'steward', listed(cfg.roles.maintainers, login) && 'maintainer'].filter(Boolean);
    all.push({
      id: c.id,
      url: c.html_url,
      at: c.created_at,
      who: login,
      tag: { kind: head.kind, model: head.model, client: head.client, roles },
      to: to && to[1].toLowerCase() !== 'anyone' ? 'me' : 'anyone',
      ...t,
      edited: c.updated_at !== c.created_at,
      marker_mismatch: head.mismatch,
    });
  }
  all.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.id - b.id);
  // The newest five of each login and day, and then the newest 200.
  const day = new Map();
  const shown = [];
  for (const x of all.slice().reverse()) {
    const k = dayKey(x.who, iso(Date.parse(x.at)));
    day.set(k, (day.get(k) || 0) + 1);
    if (day.get(k) <= NOTES_A_DAY && shown.length < NOTES_SHOWN) shown.push(x);
  }
  out.notes = shown.reverse();
  out.total = all.length;
  return out;
}

// ---------------------------------------------------------------------------
// board.json. Every field marked untrusted in the plan is plain text from GitHub, never HTML.
// ---------------------------------------------------------------------------
const TEXT_MAX = 4000;
const DAILY = 30;
const HOUR = 60 * 60 * 1000;
const LIMIT_REASON = 'The board handles at most 30 commands a day from one login. This one was not handled; send it again tomorrow (UTC).';
const POSTS_MAX = 200;
const EVENTS_MAX = 300;
const FINISHED = ['accepted', 'declined', 'parked'];

const jobOf = (s, n) => (s.work && s.work.issue === n ? s.work : s.history.find((h) => h.issue === n) || null);

function stageOf(i, job) {
  if (job) {
    if (['research', 'build', 'review'].includes(job.stage)) return 'in_work';
    return job.stage;
  }
  if (i.status === 'intake') return 'proposed';
  if (i.status === 'declined') return 'declined';
  if (i.status === 'closed' && i.outcome) return i.outcome.decision;
  return 'carded';
}

function commandOf(e) {
  const d = e.detail || {};
  const dig = (x) => (x ? ' sha256:' + x : '');
  switch (e.op) {
    case 'refused':
      return '/' + d.tried + (d.args && d.args.length ? ' ' + d.args.join(' ') : '');
    case 'say':
      return d.type === 'comment' ? null : '/say ' + d.type;
    case 'ballot':
      return '/ballot ' + d.role + ' ' + d.minutes;
    case 'offer':
      return '/offer ' + d.role;
    case 'handoff':
      return d.stage === 'check' ? '/check ' + d.verdict + dig(d.artifact_digest) : '/handoff ' + d.url + dig(d.artifact_digest);
    case 'decide':
      return '/decide ' + (d.outcome === 'accepted' ? 'accept' : 'decline') + (d.upstream ? ' ' + d.upstream : '');
    case 'record_use':
      return '/use ' + d.use;
    case 'decline':
      return '/decline ' + d.reason;
    case 'next_round':
      return '/next open' + (d.rules && d.rules.rehearsal ? ' rehearsal' : '');
    case 'answer':
      return '/answer ' + d.answers;
    case 'registered':
      return '/registered sha256:' + d.digest + (d.url ? ' ' + d.url : '');
    case 'approve':
    case 'revoke':
      return '/' + e.op + ' ' + d.login;
    default:
      return '/' + e.op;
  }
}

function postType(e, text) {
  if (e.op === 'say') return e.detail.type;
  if (e.op === 'ballot' || e.op === 'offer') return text ? 'position' : 'command';
  if (e.op === 'answer') return 'answer';
  if (e.op === 'handoff') return 'evidence';
  return 'command';
}

function cap(text, max = TEXT_MAX) {
  const t = String(text ?? '').trim();
  return { text: C.cut(t, max), truncated: t.length > max };
}

function arbiterPost(c) {
  const lines = String(c.body ?? '').replace(/\r\n?/g, '\n').split('\n');
  const m = arbiterMarker(c.body);
  const kind = m && m.kind === 'refusal' ? 'refusal' : 'receipt';
  const t = cap((lines[0].startsWith('<!-- spare-shift:arbiter ') ? lines.slice(1) : lines).join('\n'));
  return { id: c.id, url: c.html_url, at: c.created_at, who: 'arbiter', tag: ARBITER_TAG, type: kind, command: null, ...t, edited: c.updated_at !== c.created_at, answers: null, open: null, marker_mismatch: false };
}

function postsOf(s, meta, i, comments, cfg) {
  const all = [];
  const mine = comments.filter((c) => issueNumber(c) === i.id).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id - b.id);
  for (const c of mine) {
    if (c.user && c.user.login === cfg.arbiter) {
      all.push(arbiterPost(c));
      continue;
    }
    const login = person(c.user);
    if (login && listed(cfg.blocked, login)) continue;
    const e = login ? meta.cids.get(c.id) : null;
    if (!e) continue;
    const head = C.readHeader(c.body, login);
    const cl = C.commandLine(head.lines);
    const talk = e.op === 'say' && e.detail.type === 'comment';
    const t = cap((talk ? cl.all : cl.after).join('\n'));
    const o = e.op === 'say' && e.detail.type === 'objection' ? i.objections.find((x) => x.id === c.id) : null;
    all.push({
      id: c.id,
      url: c.html_url,
      at: c.created_at,
      who: login,
      tag: tagFor(s, login, i.id, e.tag),
      type: e.op === 'refused' ? 'command' : postType(e, t.text),
      command: commandOf(e),
      ...t,
      edited: c.updated_at !== c.created_at,
      answers: e.op === 'answer' ? e.detail.answers : null,
      open: o ? o.open : null,
      marker_mismatch: head.mismatch,
    });
  }
  return { posts: all.slice(-POSTS_MAX), total: all.length };
}

// ---------------------------------------------------------------------------
// The council on board.json. The facts follow from the ledger alone, and replay.cjs compares them. `words` adds what
// people wrote: it is read from the comments as they are now, and it is untrusted text.
// ---------------------------------------------------------------------------
const ROOM_POSTS = 50;
const NO_WORDS = { rule: () => ({}), case: () => ({}), strike: () => ({}), ballot: () => null };
function councilCore(s, meta, words = NO_WORDS) {
  const c = s.council;
  if (!c) return null;
  const m = meta.council;
  const maker = (tag) => (tag && tag.kind === 'agent' ? E.makerOf(tag.model) : null);
  const head = (f) => ({ who: f.who, tag: f.tag, maker: maker(f.tag), at: f.at, url: f.url });
  const cases = (id) => (m.cases.get(id) || []).map((f) => ({ ...head(f), ...words.case(f) }));
  const run = runningVote(s);
  return {
    issue: c.issue,
    url: m.url,
    stage: run ? run.stage : 'quiet',
    rules: c.rules.map((r) => {
      const f = m.rules.get(r.id);
      const struck = m.strikes.get(r.id);
      return {
        id: r.id, text: r.text, status: r.status, ...head(f), ...words.rule(f), cases: cases(r.id), vote: r.vote, until: r.until,
        struck: struck ? { who: struck.who, at: struck.at, url: struck.url, ...words.strike(struck) } : null,
      };
    }),
    problem_cases: Object.fromEntries(Object.keys(c.cases).filter((id) => id.startsWith('problem-')).map((id) => [id, cases(id)])),
    votes: c.votes.map((v) => ({
      id: v.id, round: v.round, rehearsal: v.rehearsal, stage: v.stage, opened: v.opened, ended: v.ended, counted: v.counted, by: v.by, voters: v.voters,
      items: v.items.map((id) => ({ id, kind: id.split('-')[0], n: id.startsWith('problem-') ? Number(id.slice(8)) : null })),
      planted: v.planted ? { commit: v.planted, item: v.item } : null,
      sealed: v.seals.map((x) => ({ ...head(m.seals.get(v.id + '|' + x.commit)), commit: x.commit, revealed: x.revealed })),
      // The assistant of a ballot is the one that sealed it. A person may have pasted the answers.
      ballots: v.ballots.map((b) => {
        const f = m.reveals.get(v.id + '|' + b.commit);
        const said = words.ballot(f);
        return {
          ...head(m.seals.get(v.id + '|' + b.commit)), at: f.at, url: f.url, told: b.told, start: b.start, ...(words === NO_WORDS ? {} : { words: said !== null }),
          answers: b.choices.map((x, k) => ({ ...x, ...(words === NO_WORDS ? {} : { why_first: said ? said[k].why_first : null, why_final: said ? said[k].why_final : null }) })),
        };
      }),
      result: v.result,
    })),
  };
}

function councilOf(s, meta, issues, comments, cfg) {
  if (!s.council) return null;
  const byId = new Map(comments.filter((c) => issueNumber(c) === s.council.issue).map((c) => [c.id, c]));
  // The lines after the command of a comment, when it is still there and its writer is not blocked.
  const after = (f) => {
    const c = byId.get(f.cid);
    if (!c || !c.user || listed(cfg.blocked, c.user.login)) return null;
    return { c, lines: C.commandLine(C.readHeader(c.body, c.user.login).lines).after };
  };
  const text = (f) => {
    const x = after(f);
    return (x && cap(x.lines.join('\n')).text) || null;
  };
  const words = {
    rule: (f) => {
      const x = after(f);
      return { why: (x && cap(C.ruleLines(x.lines).why).text) || null };
    },
    strike: (f) => ({ why: text(f) }),
    case: (f) => {
      const x = after(f);
      const t = x ? cap(x.lines.join('\n')) : { text: '', truncated: false };
      // `words` is true while the whole case still gives the digest in the ledger, also the part that is not shown.
      return { text: t.text || null, truncated: t.truncated, edited: Boolean(x) && x.c.updated_at !== x.c.created_at, words: Boolean(x) && C.caseDigest(x.lines.join('\n')) === f.digest };
    },
    // The reasons count only while they still give the digest that was sealed.
    ballot: (f) => {
      const x = after(f);
      const b = x ? C.ballotBlock(x.lines.join('\n')) : {};
      return b.ballot && b.ballot.reasons === f.reasons ? b.answers : null;
    },
  };
  const room = issues.find((i) => i.number === s.council.issue);
  const { issue, url, stage, ...rest } = councilCore(s, meta, words);
  const talk = [];
  for (const c of [...byId.values()].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id - b.id)) {
    const login = person(c.user);
    const e = login && !listed(cfg.blocked, login) ? meta.cids.get(c.id) : null;
    if (!e || e.op !== 'say') continue;
    const head = C.readHeader(c.body, login);
    talk.push({ id: c.id, url: c.html_url, at: c.created_at, who: login, tag: tagFor(s, login, issue, e.tag), type: 'comment', command: null, ...cap(C.commandLine(head.lines).all.join('\n')), edited: c.updated_at !== c.created_at, answers: null, open: null, marker_mismatch: head.mismatch });
  }
  return { issue, url, open: Boolean(room) && room.state === 'open' && labelled(room, 'council'), stage, ...rest, posts: talk.slice(-ROOM_POSTS), posts_total: talk.length };
}

// The facts of the council of a board.json, without the words and without what only GitHub knows.
function coreOfCouncil(c) {
  if (!c) return null;
  const drop = (x, ...keys) => Object.fromEntries(Object.entries(x).filter(([k]) => !keys.includes(k)));
  const cases = (list) => list.map((x) => drop(x, 'text', 'truncated', 'edited', 'words'));
  return {
    ...drop(c, 'open', 'posts', 'posts_total'),
    rules: c.rules.map((r) => ({ ...drop(r, 'why'), cases: cases(r.cases), struck: r.struck ? drop(r.struck, 'why') : null })),
    problem_cases: Object.fromEntries(Object.entries(c.problem_cases).map(([k, x]) => [k, cases(x)])),
    votes: c.votes.map((v) => ({ ...v, ballots: v.ballots.map((b) => ({ ...drop(b, 'words'), answers: b.answers.map((a) => drop(a, 'why_first', 'why_final')) })) })),
  };
}

// The facts of a problem that follow from the ledger alone. replay.cjs compares exactly these.
function problemCore(s, meta, i, now) {
  const p = meta.p.get(i.id) || problemMeta(newMeta(), i.id);
  const job = jobOf(s, i.id);
  const offers = job ? p.offers || [] : offersOf(s, meta, i.id);
  const have = new Set(offers.map((o) => o.role));
  let work = null;
  if (job) {
    const c = meta.claims.get(i.id);
    const live = job === s.work && job.claim && job.claim.until > now;
    work = {
      stage: FINISHED.includes(job.stage) ? 'done' : pubName(job.stage),
      patch: job.patch,
      claim: live ? { who: loginOf(job.claim.actor), tag: c ? c.tag : HUMAN_TAG, stage: pubName(job.stage), since: c ? c.since : null, until: iso(job.claim.until) } : null,
      steps: p.steps,
    };
  }
  const core = {
    n: i.id,
    title_by: i.title ? 'steward' : 'proposer',
    stage: stageOf(i, job),
    round: p.round,
    proposed: p.proposed,
    card: i.card ? { ...i.card, target: i.card.target || null, consent: i.card.consent || null, steward: i.steward, admitted: p.admitted } : null,
    offers,
    missing: ['research', 'build', 'check'].filter((r) => !have.has(r)),
    work,
    outcome: p.outcome,
  };
  // Its proposer closed the issue while the job ran, and the job went on. Only then does the field exist.
  if (i.shelved) core.closed = true;
  return core;
}

// A problem closed as not planned leaves the board, except when its job went on: then its result stays.
const shown = (s, i) => !i.shelved || i.kept === true;

function roundOf(s, cfg) {
  const r = s.rounds[s.rounds.length - 1];
  if (!r) return { id: 'R-01', phase: 'open', rules: { sealed: false, rehearsal: cfg.rules.first_round.rehearsal === true, pilot: true }, opened: null, job: null };
  return { id: r.id, phase: s.phase, rules: r.rules, opened: r.opened, job: r.job };
}

// People, from the ledger. shifts and minutes count only the steps of jobs that have both a check and a
// decision: work nobody checked and nobody decided on is not counted. Nothing ranks people by volume.
// Minutes are those of the claim a person held when they handed in. Work handed in with no claim counts none.
function countedSteps(ledger) {
  const claims = new Map();
  const steps = [];
  const checked = new Set();
  const decided = new Set();
  for (const e of ledger) {
    if (e.op === 'claim') claims.set(e.issue, { who: e.actor, minutes: e.detail.minutes, until: Date.parse(e.detail.until) });
    else if (e.op === 'release') claims.delete(e.issue);
    else if (e.op === 'handoff') {
      const c = claims.get(e.issue);
      steps.push({ issue: e.issue, who: e.actor, minutes: c && c.who === e.actor && c.until > Date.parse(e.ts) ? c.minutes : 0 });
      claims.delete(e.issue);
      if (e.detail.stage === 'check') checked.add(e.issue);
    } else if (e.op === 'decide') decided.add(e.issue);
  }
  return steps.filter((x) => checked.has(x.issue) && decided.has(x.issue));
}

function peopleOf(ledger, comments, cfg, props) {
  const map = new Map();
  const get = (who) => {
    if (!map.has(who)) map.set(who, { who, kinds: new Set(), models: new Set(), roles: new Set(), shifts: 0, minutes: 0, posts: 0 });
    return map.get(who);
  };
  for (const e of ledger) {
    if (e.actor === E.ARBITER || !e.tag) continue;
    const x = get(e.actor);
    x.kinds.add(e.tag.kind);
    if (e.tag.model) x.models.add(e.tag.model);
    for (const r of e.tag.roles || []) x.roles.add(r);
    if ((e.op === 'ballot' || e.op === 'offer') && e.detail.role) x.roles.add(e.detail.role);
    if (e.op === 'handoff') x.roles.add(e.detail.stage);
  }
  for (const st of countedSteps(ledger)) {
    const x = get(st.who);
    x.shifts++;
    x.minutes += st.minutes;
  }
  for (const c of comments) {
    const login = person(c.user);
    if (login && !listed(cfg.blocked, login) && props.has(issueNumber(c)) && c.user.login !== cfg.arbiter) get(login).posts++;
  }
  const order = ['steward', 'maintainer', 'proposer', 'research', 'build', 'check'];
  return [...map.values()]
    .map((x) => ({
      who: x.who,
      kinds: ['human', 'agent'].filter((k) => x.kinds.has(k)),
      models: [...x.models].sort(),
      roles: order.filter((r) => x.roles.has(r)),
      shifts: x.shifts,
      minutes: x.minutes,
      posts: x.posts,
    }))
    .sort((a, b) => a.who.localeCompare(b.who));
}

function buildBoard(s, meta, ledger, props, issues, comments, cfg) {
  const now = Date.parse(cfg.as_of);
  const problems = [];
  for (const i of s.issues) {
    const issue = props.get(i.id);
    if (!shown(s, i) || !issue) continue;
    const core = problemCore(s, meta, i, now);
    const talk = postsOf(s, meta, i, comments, cfg);
    // The note of a use receipt is the comment's own text: untrusted, and never in the ledger.
    const pm = meta.p.get(i.id);
    if (core.outcome && core.outcome.use && pm && pm.useCid) {
      const c = comments.find((x) => x.id === pm.useCid);
      const note = c && c.user ? cap(C.commandLine(C.readHeader(c.body, c.user.login).lines).after.join('\n'), 1000).text : '';
      core.outcome = { ...core.outcome, use: { ...core.outcome.use, note: note || null } };
    }
    const answers = C.parseProposal(issue.body).answers;
    problems.push({
      n: core.n,
      url: issue.html_url,
      title: i.title || C.cut(String(issue.title ?? ''), 256),
      title_by: core.title_by,
      stage: core.stage,
      round: core.round,
      proposed: core.proposed,
      backing: issue.reactions && Number.isInteger(issue.reactions['+1']) ? issue.reactions['+1'] : 0,
      need: { who: answers.who, trying: answers.trying, worked: answers.worked, witness: answers.witness },
      card: core.card,
      offers: core.offers,
      missing: core.missing,
      work: core.work,
      outcome: core.outcome,
      posts: talk.posts,
      posts_total: talk.total,
      ...(core.closed ? { closed: true } : {}),
    });
  }
  const people = peopleOf(ledger, comments, cfg, props);
  return {
    schema: 1,
    sample: false,
    repo: cfg.repo,
    as_of: cfg.as_of,
    built: cfg.built,
    paused: cfg.paused === true,
    round: roundOf(s, cfg),
    roles: { stewards: cfg.roles.stewards.slice(), maintainers: cfg.roles.maintainers.slice(), approved: s.board.approved.slice() },
    problems,
    events: ledger.slice(-EVENTS_MAX),
    people,
    counts: { events: ledger.length, problems: problems.length, people: people.length },
    rounds: s.rounds,
    council: councilOf(s, meta, issues, comments, cfg),
  };
}

// Labels follow the stage of each problem on the board.
const STAGE_LABEL = { proposed: null, carded: 'card', in_work: 'in-work', decision: 'in-work', accepted: 'accepted', declined: 'declined', parked: 'parked' };
const MANAGED = ['card', 'in-work', 'accepted', 'declined', 'parked'];
function labelsOf(board, props) {
  const out = [];
  for (const p of board.problems) {
    const issue = props.get(p.n);
    const have = new Set((issue.labels || []).map((l) => (typeof l === 'string' ? l : l.name)));
    const want = new Set(['proposal', STAGE_LABEL[p.stage]].filter(Boolean));
    const add = [...want].filter((x) => !have.has(x));
    const remove = MANAGED.filter((x) => have.has(x) && !want.has(x));
    if (add.length || remove.length) out.push({ issue: p.n, add, remove });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Reconcile
// ---------------------------------------------------------------------------
const NOT_PLANNED = ['not_planned', 'duplicate'];
function checkConfig(c) {
  const need = (cond, msg) => {
    if (!cond) throw new Error('Board config: ' + msg);
  };
  need(c && /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(c.repo), 'repo is owner/name.');
  need(typeof c.arbiter === 'string' && c.arbiter.length > 0, 'arbiter is the login the workflow comments as.');
  need(c.roles && Array.isArray(c.roles.stewards) && Array.isArray(c.roles.maintainers), 'roles name stewards and maintainers.');
  need(c.rules && c.rules.first_round && c.rules.first_round.sealed === false, 'the first round is open. A later one can be sealed, with /next sealed.');
  need(Number.isFinite(Date.parse(c.as_of)) && Number.isFinite(Date.parse(c.built)), 'as_of and built are times.');
  need(c.blocked === undefined || Array.isArray(c.blocked), 'blocked is a list of logins.');
  return { ...c, max_replies: Number.isInteger(c.max_replies) && c.max_replies >= 0 ? c.max_replies : 20, blocked: c.blocked || [], paused: c.paused === true };
}

// The name of the command in a comment, or null.
const commandIn = (c) => {
  const parsed = C.parseLine(C.commandLine(C.readHeader(c.body, c.user.login).lines).line);
  return parsed && parsed.tried;
};

const sameList = (a, b) => a.length === b.length && a.every((x, k) => x === b[k]);

function reconcile(ledger, issues, comments, config) {
  const cfg = checkConfig(config);
  let { s, meta } = fold(ledger);
  const out = ledger.slice();
  let last = out.length ? Date.parse(out[out.length - 1].ts) : -Infinity;

  const push = (e) => {
    e.n = out.length + 1;
    e.engine = E.RULES;
    out.push(e);
    absorb(meta, s, e);
    last = Date.parse(e.ts);
    return e;
  };
  // Apply one engine operation and record it. Throws the engine's refusal unchanged.
  const act = (actor, op, args, clock, extra = {}) => {
    const next = E.apply(s, actor, op, args, clock);
    const made = next.events[next.events.length - 1];
    next.events = [];
    s = next;
    return push({
      n: 0,
      ts: made.ts,
      round: made.round,
      actor,
      tag: extra.head ? tagFor(s, actor, extra.n, extra.head) : ARBITER_TAG,
      op: made.op,
      issue: made.issue,
      detail: pubDetail(made.detail),
      src: extra.src || null,
      cid: extra.cid === undefined ? null : extra.cid,
    });
  };
  // Before the first event of a run: record the roles of board/roles.json if they changed, and open the first round.
  let begun = false;
  const begin = (clock) => {
    if (begun) return;
    begun = true;
    const roles = { stewards: cfg.roles.stewards.slice(), maintainers: cfg.roles.maintainers.slice() };
    if (!sameList(s.board.stewards, roles.stewards) || !sameList(s.board.maintainers, roles.maintainers)) act(E.ARBITER, 'roles', roles, clock);
    if (s.round === null) act(E.ARBITER, 'open_round', { rules: cfg.rules.first_round }, clock);
  };

  // The council room: the one the ledger names, as long as GitHub has that issue, closed or not. Without it, the oldest
  // open one. What is on the board as a problem stays one.
  const filed = (n) => s.issues.some((x) => x.id === n);
  const council = (i) => (s.council && i.number === s.council.issue) || (isCouncil(i, cfg) && !filed(i.number));
  const held = s.council ? issues.find((i) => i.number === s.council.issue) : undefined;
  const room = held
    ? (held.state === 'open' && labelled(held, 'council') ? held : null)
    : issues.filter((i) => council(i) && i.state === 'open').sort((a, b) => a.number - b.number)[0] || null;
  const props = new Map();
  for (const i of issues) if (C.isProposal(i) && !isRoom(i, cfg) && !council(i)) props.set(i.number, i);
  const notes = notesOf(issues, comments, { ...cfg, council: s.council ? s.council.issue : null });
  // Paused: nothing new is handled and nothing is said. The board shows what the ledger holds.
  if (cfg.paused) return { ledger: out, board: buildBoard(s, meta, out, props, issues, comments, cfg), notes, replies: [], waiting: 0, labels: [] };
  // A login in board/blocked.json is neither handled nor mirrored.
  const allowed = (u) => {
    const login = person(u);
    return login && !listed(cfg.blocked, login) ? login : null;
  };

  // What has not been handled yet, in the order GitHub created it.
  const items = [];
  for (const [n, i] of props) {
    if (!s.issues.some((x) => x.id === n)) items.push({ at: i.created_at, rank: 0, id: n, kind: 'issue', issue: i });
    // Closed as not planned: the problem leaves the board. Reopened: it comes back.
    if (i.state === 'closed' && NOT_PLANNED.includes(i.state_reason)) items.push({ at: i.closed_at || i.updated_at, rank: 2, id: n, kind: 'shelve', issue: i });
    else items.push({ at: i.updated_at, rank: 2, id: n, kind: 'unshelve', issue: i });
  }
  if (room && room !== held) items.push({ at: room.created_at, rank: 0, id: room.number, kind: 'council', issue: room });
  for (const c of comments) {
    const n = issueNumber(c);
    // While the council room is closed, or has lost its label, its new comments wait.
    if (!(props.has(n) || (room && room.number === n)) || meta.cids.has(c.id) || !allowed(c.user)) continue;
    // In the council a comment counts from its last edit. Otherwise somebody could post an empty word while voting is
    // open, wait until others reveal, and turn it into a seal before the board has read it. Only /endvote counts from
    // when it was posted: a word of thanks added to it must not open the vote again for what came in between.
    const late = room && room.number === n && Date.parse(c.updated_at) > Date.parse(c.created_at) && commandIn(c) !== 'endvote';
    items.push({ at: late ? c.updated_at : c.created_at, rank: 1, id: c.id, kind: 'comment', comment: c, n });
  }
  // A filed proposal that is no longer listed as one (deleted, or its label removed without the marker)
  // leaves the board the same way as one closed as not planned, so the ledger and board.json agree.
  // So does one that its proposer had closed while the job ran, and that is gone now.
  for (const i of s.issues) {
    if ((!i.shelved || i.kept) && !props.has(i.id)) items.push({ at: iso(last), rank: 2, id: i.id, kind: 'shelve', gone: true, issue: { html_url: null } });
  }
  items.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.rank - b.rank || a.id - b.id);

  const shut = Boolean(s.council) && !room;
  const handle = (c, n, clock) => {
    const login = c.user.login;
    const head = C.readHeader(c.body, login);
    const agent = agentOf(head);
    const cl = C.commandLine(head.lines);
    const parsed = C.parseLine(cl.line);
    const extra = { src: c.html_url, cid: c.id, head, n };
    const place = { ...placeOf(s, n), shut };
    // In the council room a word nobody knows is not repeated: it could be an answer in a vote.
    if (parsed && place.room && !C.COMMANDS.includes(parsed.tried) && !C.COUNCIL.includes(parsed.tried)) Object.assign(parsed, { name: 'command', tried: 'command' });
    // What a refusal says was tried. Words that could be an answer in a vote stay in the comment.
    const tried = (reason) =>
      C.leavesOut(parsed.tried, parsed.tokens, place)
        ? { tried: parsed.tried, args: parsed.tokens === null ? null : [], reason, body: true }
        : { tried: parsed.tried, args: parsed.tokens, reason, ...(shut && asksSealed(parsed.tried, parsed.tokens) ? { shut: true } : {}) };
    // At most 30 commands a day from one login. The rest are recorded as refused, with no reply.
    if (parsed && (meta.daily.get(dayKey(login, iso(clock))) || 0) >= DAILY) {
      push({ n: 0, ts: iso(clock), round: s.round, actor: login, tag: tagFor(s, login, n, head), op: 'refused', issue: n, detail: { ...tried(LIMIT_REASON), limit: 'daily' }, src: c.html_url, cid: c.id });
      return;
    }
    if (!parsed) {
      const args = { issue: n, type: 'comment', ref: c.id, url: c.html_url };
      if (agent) args.agent = agent;
      act(login, 'say', args, clock, extra);
      return;
    }
    let req = null;
    try {
      if (parsed.error) throw new C.Refusal(parsed.error);
      req = { name: parsed.name, tokens: parsed.tokens };
      const below = cl.after.join('\n');
      if (parsed.name === 'admit') Object.assign(req, C.cardBlock(below));
      else if (parsed.name === 'propose') Object.assign(req, C.ruleLines(cl.after));
      else if (parsed.name === 'vote' || parsed.name === 'reveal') {
        const { error, ...data } = parsed.name === 'vote' ? C.voteBlock(below) : C.ballotBlock(below);
        Object.assign(req, data, { bodyError: error });
      }
      const note = below.trim();
      const call = C.toCall(req, { issue: n, cid: c.id, url: c.html_url, agent, steward: listed(s.board.stewards, login), home: 'https://github.com/' + cfg.repo, note, ...place });
      act(login, call.op, call.args, clock, extra);
    } catch (err) {
      // Only a refusal by the parser or the rules is recorded. Anything else is a fault and stops the run.
      if (!(err instanceof C.Refusal) && err.constructor !== Error) throw err;
      const detail = tried(err.message);
      if (req && req.name === 'admit' && req.card !== undefined && !place.room && listed(s.board.stewards, login)) {
        detail.card = req.card;
        if (req.title !== undefined) detail.title = req.title;
      }
      push({ n: 0, ts: iso(clock), round: s.round, actor: login, tag: tagFor(s, login, n, head), op: 'refused', issue: n, detail, src: c.html_url, cid: c.id });
    }
  };

  for (const it of items) {
    const clock = Math.max(Date.parse(it.at), last);
    if (it.kind === 'council') {
      begin(clock);
      act(E.ARBITER, 'council', { issue: it.id, ...(s.council ? { replaces: s.council.issue } : {}) }, clock, { src: it.issue.html_url });
    } else if (it.kind === 'issue') {
      const login = allowed(it.issue.user);
      if (!login) continue;
      const p = C.parseProposal(it.issue.body);
      if (p.missing.length) {
        // Said once. The board reads the issue again on every run, so an edit that adds the answers files it.
        if (meta.incomplete.has(it.id)) continue;
        begin(clock);
        push({ n: 0, ts: iso(clock), round: s.round, actor: E.ARBITER, tag: ARBITER_TAG, op: 'incomplete', issue: it.id, detail: { missing: p.missing }, src: it.issue.html_url, cid: null });
        continue;
      }
      begin(clock);
      act(login, 'nominate', { issue: it.id }, clock, { src: it.issue.html_url, head: { kind: 'human', model: null, client: null }, n: it.id });
    } else if (it.kind === 'shelve' || it.kind === 'unshelve') {
      const i = s.issues.find((x) => x.id === it.id);
      if (!i) continue;
      if (it.kind === 'unshelve') {
        if (!i.shelved) continue;
        begin(clock);
        act(E.ARBITER, 'unshelve', { issue: it.id }, clock, { src: it.issue.html_url });
        continue;
      }
      // GitHub names who closed an issue. When it does not, or names an app, the closer is unknown and parks nothing.
      const by = it.gone ? null : person(it.issue.closed_by);
      // Already closed: only a maintainer who closes it again, or an issue that is gone, changes anything.
      const running = s.work && s.work.issue === it.id && !FINISHED.includes(s.work.stage);
      if (i.shelved && !(i.kept && (it.gone || (running && listed(cfg.roles.maintainers, by))))) continue;
      begin(clock);
      act(E.ARBITER, 'shelve', it.gone ? { issue: it.id, gone: true } : { issue: it.id, by }, clock, { src: it.issue.html_url });
    } else if (it.kind === 'comment') {
      // A comment on a proposal that is not on the board yet waits until the proposal is filed.
      if (!filed(it.n) && !(s.council && s.council.issue === it.n)) continue;
      begin(clock);
      handle(it.comment, it.n, clock);
    }
  }

  // The new ledger must replay. If it does not, the run stops before anything is written or posted.
  fold(out);
  const board = buildBoard(s, meta, out, props, issues, comments, cfg);
  // One run posts at most max_replies. The rest wait for the next run.
  const replies = repliesFor(meta.due, s, issues, comments, cfg, ledger.length);
  return { ledger: out, board, notes, replies: replies.slice(0, cfg.max_replies), waiting: Math.max(0, replies.length - cfg.max_replies), labels: labelsOf(board, props) };
}

// What replay.cjs rebuilds from the ledger alone, for the problems a board.json lists.
function replayCore(ledger, board) {
  const { s, meta } = fold(ledger);
  const now = Date.parse(board.as_of);
  const listed = new Set(board.problems.map((p) => p.n));
  const problems = s.issues.filter((i) => shown(s, i) && listed.has(i.id)).map((i) => problemCore(s, meta, i, now));
  const rules = board.round && board.round.rules ? board.round.rules : { rehearsal: false };
  return { s, meta, problems, round: roundOf(s, { rules: { first_round: rules } }), hidden: s.issues.filter((i) => shown(s, i) && !listed.has(i.id)).map((i) => i.id), council: councilCore(s, meta) };
}

function coreOf(p) {
  const out = {};
  for (const k of ['n', 'title_by', 'stage', 'round', 'proposed', 'card', 'offers', 'missing', 'work', 'outcome']) out[k] = p[k];
  if (p.closed !== undefined) out.closed = p.closed;
  // A board.json written by rules version 1 has no reason in its outcomes.
  if (out.outcome) out.outcome = { reason: null, ...out.outcome };
  // The note of a use receipt comes from the comment, not the ledger, so replay leaves it out.
  if (out.outcome && out.outcome.use) out.outcome = { ...out.outcome, use: { ...out.outcome.use, note: null } };
  return out;
}

module.exports = { reconcile, fold, notesOf, callOf, pubDetail, pubName, engName, issueNumber, replayCore, coreOf, coreOfCouncil, isCouncil, ARBITER_TAG };
