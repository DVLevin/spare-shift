'use strict';
// The arbiter's core. A pure function: reconcile(ledger, issues, comments, config) returns the next ledger,
// board.json, the replies to post and the labels to set. No network, no files, no clock of its own.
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
    case 'shelve':
    case 'unshelve':
      return { op: e.op, args: { issue: e.issue } };
    case 'admit': {
      const args = { ...a, card: d.card, consent: true };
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
      return { op: e.op, args: { ...a, verdict: d.outcome === 'accepted' ? 'accept' : 'decline' } };
    case 'record_use':
      return { op: e.op, args: { ...a, use: d.use } };
    case 'say':
      return { op: e.op, args: { ...a, type: d.type, ref: e.cid, url: e.src } };
    case 'answer':
      return { op: e.op, args: { ...a, ref: d.answers, self: e.cid } };
    case 'registered':
      return { op: e.op, args: { digest: d.digest, url: d.url } };
    default:
      return { op: e.op, args: a };
  }
}

// ---------------------------------------------------------------------------
// Fold: rebuild the engine state from the ledger, checking every event as it goes.
// ---------------------------------------------------------------------------
function newMeta() {
  return { cids: new Map(), incomplete: new Set(), refusals: 0 };
}

function absorb(meta, s, e) {
  if (e.cid !== null && e.cid !== undefined) meta.cids.set(e.cid, e);
  if (e.op === 'incomplete') meta.incomplete.add(e.issue);
  if (e.op === 'refused') meta.refusals++;
}

function fail(e, msg) {
  throw new Error('Ledger event ' + e.n + ' (' + e.op + '): ' + msg);
}

// A refused event must be refused again by the same rules, from the same state.
function refusedAgain(s, e) {
  const d = e.detail || {};
  if (d.args === null) {
    if (!C.LINE_REASONS.includes(d.reason)) fail(e, 'a refusal of the command line with an unknown reason');
    return;
  }
  const req = { name: d.tried, tokens: d.args };
  if (d.tried === 'admit') Object.assign(req, { card: d.card, title: d.title });
  const ctx = { issue: e.issue, cid: e.cid, url: e.src, agent: agentOf(e.tag), steward: listed(s.board.stewards, e.actor) };
  let call;
  try {
    call = C.toCall(req, ctx);
    E.apply(s, e.actor, call.op, call.args, Date.parse(e.ts));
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
    const ts = Date.parse(e.ts);
    if (!Number.isFinite(ts) || ts < last) fail(e, 'its time is missing or earlier than the event before it');
    last = ts;
    if (e.op === 'incomplete') return absorb(meta, s, e);
    if (e.op === 'refused') {
      refusedAgain(s, e);
      return absorb(meta, s, e);
    }
    const call = callOf(e);
    let next;
    try {
      next = E.apply(s, e.actor, call.op, call.args, ts);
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
// ---------------------------------------------------------------------------
const REASON_MAX = 500;
function arbiterBody(kind, event, text) {
  // No mention can ping anyone from an arbiter reply.
  return '<!-- spare-shift:arbiter ' + JSON.stringify({ v: 1, kind, event }) + ' -->\n' + text.replace(/@/g, '@​');
}

function refusalReply(e) {
  const reason = e.detail.reason.length > REASON_MAX ? e.detail.reason.slice(0, REASON_MAX) + '...' : e.detail.reason;
  return { issue: e.issue, kind: 'refusal', event: e.n, body: arbiterBody('refusal', e.n, 'The board refused [this command](' + e.src + '): ' + reason) };
}

const plural = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');

function receipt(e, s) {
  const d = e.detail;
  let text = null;
  if (e.op === 'admit') {
    text = 'Card frozen with digest `' + d.card_digest.slice(0, 12) + '`. It has ' + plural(d.card.scenarios.length, 'scenario') + '. Volunteers can now offer roles and cast ballots.';
  } else if (e.op === 'close') {
    text = 'Round ' + e.round + ' closed. This problem is the job, with ' + plural(d.ballots, 'ballot') + '. The first stage is ' + pubName(d.stage) + ': claim it with /claim.';
    if (s.rules && s.rules.rehearsal) text += ' This round is a rehearsal: one person, several assistants.';
  } else if (e.op === 'handoff' && d.stage === 'check') {
    text = 'Verdict recorded: ' + d.verdict + ' on patch ' + d.patch + '.';
    if (d.independent === false) text += ' This is a rehearsal check, so it does not count as an independent check.';
    if (d.outcome === 'parked') text += ' A second repair request parks the job.';
    else if (d.verdict === 'repair') text += ' The job goes back to build for one repair.';
    else text += ' The job waits for a maintainer decision.';
  } else if (e.op === 'decide') {
    text = 'Decision recorded: ' + d.outcome + '.';
    if (d.outcome === 'accepted') text += ' The steward records later whether it was used, with /use.';
  }
  return text === null ? null : { issue: e.issue, kind: 'receipt', event: e.n, body: arbiterBody('receipt', e.n, text) };
}

// ---------------------------------------------------------------------------
// Reconcile
// ---------------------------------------------------------------------------
function checkConfig(c) {
  const need = (cond, msg) => {
    if (!cond) throw new Error('Board config: ' + msg);
  };
  need(c && /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(c.repo), 'repo is owner/name.');
  need(typeof c.arbiter === 'string' && c.arbiter.length > 0, 'arbiter is the login the workflow comments as.');
  need(c.roles && Array.isArray(c.roles.stewards) && Array.isArray(c.roles.maintainers), 'roles name stewards and maintainers.');
  need(c.rules && c.rules.first_round && c.rules.first_round.sealed === false, 'the first round is open; a sealed round is not built yet.');
  need(Number.isFinite(Date.parse(c.as_of)) && Number.isFinite(Date.parse(c.built)), 'as_of and built are times.');
  return { ...c, max_replies: Number.isInteger(c.max_replies) && c.max_replies >= 0 ? c.max_replies : 20 };
}

const sameList = (a, b) => a.length === b.length && a.every((x, k) => x === b[k]);

function reconcile(ledger, issues, comments, config) {
  const cfg = checkConfig(config);
  let { s, meta } = fold(ledger);
  const out = ledger.slice();
  const replies = [];
  let last = out.length ? Date.parse(out[out.length - 1].ts) : -Infinity;

  const push = (e) => {
    e.n = out.length + 1;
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

  const props = new Map();
  for (const i of issues) if (C.isProposal(i)) props.set(i.number, i);

  // What has not been handled yet, in the order GitHub created it.
  const items = [];
  for (const [n, i] of props) {
    if (!s.issues.some((x) => x.id === n)) items.push({ at: i.created_at, rank: 0, id: n, kind: 'issue', issue: i });
  }
  for (const c of comments) {
    const n = issueNumber(c);
    if (!props.has(n) || meta.cids.has(c.id) || !person(c.user)) continue;
    items.push({ at: c.created_at, rank: 1, id: c.id, kind: 'comment', comment: c, n });
  }
  items.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.rank - b.rank || a.id - b.id);

  const handle = (c, n, clock) => {
    const login = c.user.login;
    const head = C.readHeader(c.body, login);
    const agent = agentOf(head);
    const cl = C.commandLine(head.lines);
    const parsed = C.parseLine(cl.line);
    const extra = { src: c.html_url, cid: c.id, head, n };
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
      if (parsed.name === 'admit') Object.assign(req, C.cardBlock(cl.after.join('\n')));
      const call = C.toCall(req, { issue: n, cid: c.id, url: c.html_url, agent, steward: listed(s.board.stewards, login) });
      const e = act(login, call.op, call.args, clock, extra);
      const r = receipt(e, s);
      if (r) replies.push(r);
    } catch (err) {
      // Only a refusal by the parser or the rules is recorded. Anything else is a fault and stops the run.
      if (!(err instanceof C.Refusal) && err.constructor !== Error) throw err;
      const detail = { tried: parsed.tried, args: parsed.tokens, reason: err.message };
      if (req && req.name === 'admit' && req.card !== undefined && listed(s.board.stewards, login)) {
        detail.card = req.card;
        if (req.title !== undefined) detail.title = req.title;
      }
      const e = push({ n: 0, ts: iso(clock), round: s.round, actor: login, tag: tagFor(s, login, n, head), op: 'refused', issue: n, detail, src: c.html_url, cid: c.id });
      replies.push(refusalReply(e));
    }
  };

  for (const it of items) {
    const clock = Math.max(Date.parse(it.at), last);
    if (it.kind === 'issue') {
      const login = person(it.issue.user);
      if (!login) continue;
      const p = C.parseProposal(it.issue.body);
      if (p.missing.length) continue;
      begin(clock);
      act(login, 'nominate', { issue: it.id }, clock, { src: it.issue.html_url, head: { kind: 'human', model: null, client: null }, n: it.id });
    } else if (it.kind === 'comment') {
      // A comment on a proposal that is not on the board yet waits until the proposal is filed.
      if (!s.issues.some((x) => x.id === it.n)) continue;
      begin(clock);
      handle(it.comment, it.n, clock);
    }
  }

  // The new ledger must replay. If it does not, the run stops before anything is written or posted.
  fold(out);
  return { ledger: out, board: null, replies: replies.slice(0, cfg.max_replies), dropped: Math.max(0, replies.length - cfg.max_replies), labels: [] };
}

module.exports = { reconcile, fold, callOf, pubDetail, pubName, engName, issueNumber, ARBITER_TAG };
