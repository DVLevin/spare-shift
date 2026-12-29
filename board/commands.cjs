'use strict';
// Reads GitHub issue and comment text for the arbiter. Everything here is untrusted input:
// it is split, matched and parsed as JSON data, never run, never used as a path, never sent anywhere.
const E = require('../workbench/engine.cjs');

const ROLES = { research: 'research', build: 'build', check: 'review' };
const SAY = ['position', 'question', 'objection', 'evidence'];
const COMMANDS = ['admit', 'ballot', 'offer', 'withdraw', 'close', 'claim', 'release', 'handoff', 'check', 'decide', 'use', 'next', 'say', 'answer', 'registered', 'approve', 'revoke', 'decline', 'reopen'];
// The commands of the council room, and the two that work both there and on a problem.
const COUNCIL = E.COUNCIL_OPS;
const BOTH = ['approve', 'revoke'];
// Council commands whose words are on the lines after them. A refusal of one is recorded without its words.
const BODY = ['propose', 'argue', 'vote', 'reveal', 'strike'];
const AGENT_KEYS = ['by', 'client', 'model', 'v'];
const AGENT_WORD = /^[A-Za-z0-9 ._-]{1,60}$/;
const LINE_MAX = 300;
const CARD_MAX = 8000;

// Reasons that come from the command line itself. Replay checks them without the line.
const LINE_TOO_LONG = 'The command line is longer than ' + LINE_MAX + ' characters.';
const TOO_MANY = 'A command line holds a command and at most four words.';
const LINE_REASONS = [LINE_TOO_LONG, TOO_MANY];

// What the board does not take: the reason word of /decline and the sentence the arbiter replies with.
// The same sentences are in docs/INTAKE.md, on the Bring a problem page and in the site's own table.
const INTAKE = {
  private: 'It needs private or personal information about a person.',
  access: 'It needs a login, a key or paid access to do the work.',
  advice: 'It asks for medical, legal or financial advice for a particular person.',
  'no-witness': 'Nobody could try the result and say whether it worked.',
  'no-consent': "It changes someone else's project and that project has not agreed.",
  'private-gain': "The main result is one company's private gain.",
  harm: 'It is illegal, harmful or meant to deceive.',
  'not-a-card': 'Nobody can say what "it worked" would look like.',
  duplicate: 'The board already has it.',
};

class Refusal extends Error {}
const refuse = (msg) => {
  throw new Refusal(msg);
};

// The first n characters of a text, never half of a character that takes two, like most emoji.
function cut(text, n) {
  if (text.length <= n) return text;
  const last = text.charCodeAt(n - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? n - 1 : n);
}

const split = (body) => String(body ?? '').replace(/\r\n?/g, '\n').split('\n');

const visibleLine = (model, client, login) => '> Agent post · ' + model + ' via ' + client + ' · run by @' + login;
const markerLine = (model, client) => '<!-- spare-shift:post ' + JSON.stringify({ v: 1, by: 'agent', model, client }) + ' -->';

// The marker is valid only on the first line, as JSON of at most 300 characters with known keys only,
// followed by the visible line that names the comment's own author.
function validMarker(first, visible, author) {
  const m = /^<!-- spare-shift:post (\{.*\}) -->$/.exec(first.trimEnd());
  if (!m || m[1].length > 300) return null;
  let data;
  try {
    data = JSON.parse(m[1]);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const keys = Object.keys(data).sort();
  if (keys.join(',') !== AGENT_KEYS.join(',')) return null;
  if (data.v !== 1 || data.by !== 'agent') return null;
  for (const k of ['by', 'model', 'client']) if (typeof data[k] !== 'string' || !AGENT_WORD.test(data[k])) return null;
  if (visible === null || visible.trimEnd() !== visibleLine(data.model, data.client, author)) return null;
  return { model: data.model, client: data.client };
}

// Who wrote a comment. No marker: a human. A valid marker: an agent run by the author.
// A marker that is not valid, or names someone else: a human, flagged marker_mismatch.
function readHeader(body, author) {
  const all = split(body);
  if (!all[0].startsWith('<!-- spare-shift:post')) return { kind: 'human', model: null, client: null, mismatch: false, lines: all };
  const visible = all.length > 1 && all[1].startsWith('> Agent post') ? all[1] : null;
  const lines = all.slice(visible === null ? 1 : 2);
  const agent = validMarker(all[0], visible, author);
  if (!agent) return { kind: 'human', model: null, client: null, mismatch: true, lines };
  return { kind: 'agent', model: agent.model, client: agent.client, mismatch: false, lines };
}

// The first line that is not blank. It counts as a command only if it starts with "/" in the first column,
// so a quote, an inline code span, a fenced or an indented code block never does.
function commandLine(lines) {
  let k = 0;
  while (k < lines.length && lines[k].trim() === '') k++;
  return { line: k < lines.length ? lines[k].trimEnd() : '', after: lines.slice(k + 1), all: lines.slice(k) };
}

function parseLine(line) {
  if (!line.startsWith('/')) return null;
  const words = line.slice(1).split(/\s+/).filter(Boolean);
  const name = (words[0] || '').toLowerCase();
  const tried = /^[a-z]{1,20}$/.test(name) ? name : 'command';
  if (line.length > LINE_MAX) return { name: tried, tried, tokens: null, error: LINE_TOO_LONG };
  if (words.length > 5) return { name: tried, tried, tokens: null, error: TOO_MANY };
  return { name: tried, tried, tokens: COMMANDS.includes(tried) || COUNCIL.includes(tried) ? words.slice(1) : [], error: null };
}

// True when a refusal leaves out words that stood after the name of the command. Somebody may write an answer there while
// a vote is open, and a comment can be deleted while the ledger cannot. So nothing is kept of any command in the council
// room, or of a council command anywhere. And while there is something to vote on in secret, nothing of a /ballot on a
// problem either, unless it is a role and minutes. place: { room, secret }, as reconcile.cjs works it out.
function leavesOut(name, tokens, place) {
  const words = tokens === null || tokens.length > 0 || BODY.includes(name);
  if (place.room || COUNCIL.includes(name)) return words;
  const usual = tokens !== null && tokens.length === 2 && Object.hasOwn(ROLES, tokens[0].toLowerCase()) && /^[0-9]{1,3}$/.test(tokens[1]);
  return Boolean(place.secret) && name === 'ballot' && words && !usual;
}

// How deep the lists and objects of a json text go. A card needs four and a ballot three. Text inside quotes is left out.
const DEEP = 8;
function tooDeep(json) {
  let depth = 0;
  for (const c of json.replace(/"(?:[^"\\]|\\.)*"/g, '')) {
    if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') depth--;
    if (depth > DEEP) return true;
  }
  return false;
}

// The first fenced json block of a text, as data. `what` names it in the reasons, and `where` says where it goes.
function jsonBlock(text, what, where) {
  const m = /^```json[ \t]*\n([\s\S]*?)\n```[ \t]*$/m.exec(text);
  if (!m) return { data: undefined, error: 'Put the ' + what + ' in a json code block after the ' + where + ' line.' };
  if (m[1].length > CARD_MAX) return { data: undefined, error: 'The ' + what + ' block is longer than ' + CARD_MAX + ' characters.' };
  // Whatever reads the data later may walk through it step by step, and thousands of steps down it would fall over.
  if (tooDeep(m[1])) return { data: undefined, error: 'The ' + what + ' block is nested too deep.' };
  try {
    return { data: JSON.parse(m[1]), error: undefined };
  } catch {
    return { data: undefined, error: 'The ' + what + ' block is not valid JSON.' };
  }
}

const holds = (x, keys) => Boolean(x) && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).sort().join() === keys.slice().sort().join();

// The block of /vote: { items } or { items, planted }. The rules check what is in it.
function voteBlock(text) {
  const b = jsonBlock(text, 'vote', '/vote');
  if (b.error) return { error: b.error };
  if (!holds(b.data, ['items']) && !holds(b.data, ['items', 'planted'])) return { error: 'The vote block holds only items and planted.' };
  return { items: b.data.items, planted: b.data.planted };
}

// The block of /reveal, as the rules want it: the answers as choices, and the reasons as one digest. The words of the
// reasons stay in the comment. Returns { ballot, answers } or { error }.
const REASON = 240;
const BALLOT_KEYS = ['v', 'vote', 'salt', 'told', 'start', 'answers'];
const ANSWER_KEYS = ['item', 'first', 'keep', 'final', 'why_first', 'why_final'];
function ballotBlock(text) {
  const b = jsonBlock(text, 'ballot', '/reveal');
  if (b.error) return { error: b.error };
  const d = b.data;
  if (!holds(d, BALLOT_KEYS)) return { error: 'The ballot block holds only ' + BALLOT_KEYS.join(', ') + '.' };
  if (d.v !== 1) return { error: 'This board reads ballots of version 1.' };
  if (!Array.isArray(d.answers) || !d.answers.every((a) => holds(a, ANSWER_KEYS))) return { error: 'An answer holds only ' + ANSWER_KEYS.join(', ') + '.' };
  for (const a of d.answers) {
    // Checked before anything is hashed. The rules check which words they are.
    if (![a.item, a.first, a.keep, a.final].every((x) => typeof x === 'string')) return { error: 'The item and the three answers of an entry are words.' };
    for (const [said, why] of [[a.first, a.why_first], [a.final, a.why_final]]) {
      if (typeof why !== 'string' || [...why].length > REASON) return { error: 'A reason is text of at most ' + REASON + ' characters.' };
      if ((said === 'for' || said === 'against') && [...why.trim()].length < 4) return { error: 'An answer for or against has a reason of at least 4 characters.' };
    }
  }
  return {
    ballot: { vote: d.vote, salt: d.salt, told: d.told, start: d.start, choices: d.answers.map(({ item, first, keep, final }) => ({ item, first, keep, final })), reasons: E.reasonsDigest(d.answers) },
    answers: d.answers,
  };
}

// The SHA-256 of a case against, over its words without the white space around them.
const caseDigest = (text) => E.sha256(String(text ?? '').trim());

// The rule and the reason of /propose: the first line that is not blank after the command, and everything after it.
function ruleLines(lines) {
  let k = 0;
  while (k < lines.length && lines[k].trim() === '') k++;
  return { rule: k < lines.length ? lines[k].trim() : undefined, why: lines.slice(k + 1).join('\n').trim() };
}

// The card for /admit: the first fenced json block after the command line. Either a card, or { title, card }.
function cardBlock(text) {
  const { data, error } = jsonBlock(text, 'card', '/admit');
  if (error) return { card: undefined, title: undefined, cardError: error };
  if (data && typeof data === 'object' && !Array.isArray(data) && Object.hasOwn(data, 'card')) {
    const extra = Object.keys(data).filter((k) => k !== 'card' && k !== 'title');
    if (extra.length) return { card: undefined, title: undefined, cardError: 'Around a card, the block holds only card and title.' };
    if (data.title !== undefined && typeof data.title !== 'string') return { card: undefined, title: undefined, cardError: 'The title is text.' };
    return { card: data.card, title: data.title, cardError: undefined };
  }
  return { card: data, title: undefined, cardError: undefined };
}

const usage = (text) => refuse('Use ' + text + '.');
const arity = (t, min, max, text) => {
  if (t.length < min || t.length > max) usage(text);
};
function role(x) {
  const r = ROLES[String(x).toLowerCase()];
  if (!r) refuse('Roles are research, build and check.');
  return r;
}
function minutes(x) {
  if (!/^[0-9]{1,3}$/.test(x)) refuse('Minutes are a whole number from 5 to 60.');
  return Number(x);
}
function sha(x) {
  const m = /^sha256:([0-9a-fA-F]{64})$/.exec(x);
  if (!m) refuse('A digest is sha256: followed by 64 hex characters.');
  return m[1].toLowerCase();
}
function oneOf(x, options, what) {
  const v = String(x).toLowerCase();
  if (!options.includes(v)) refuse(what + ' is ' + options.slice(0, -1).join(', ') + ' or ' + options.at(-1) + '.');
  return v;
}

const slashed = (list) => list.slice(0, -1).map((c) => '/' + c).join(', ') + ' and /' + list.at(-1);

// From a parsed command line to one engine call. ctx: { issue, cid, url, agent, steward, home, note, room, council, stage, shut }.
// room is true for a comment in the council room, council is the number of that room or null, stage is where its vote is,
// and shut is true when the room is closed on GitHub.
function toCall(req, ctx) {
  const t = req.tokens || [];
  const a = { issue: ctx.issue };
  if (ctx.agent) a.agent = ctx.agent;
  if (ctx.room && req.name === 'say') refuse('In the council room, write plainly, with no command.');
  if (ctx.room && !COUNCIL.includes(req.name) && !BOTH.includes(req.name)) refuse((COMMANDS.includes(req.name) ? '/' + req.name + ' is for a problem.' : 'Unknown command.') + ' In the council room these work: ' + slashed([...COUNCIL, ...BOTH]) + '.');
  if (!ctx.room && COUNCIL.includes(req.name)) refuse('/' + req.name + ' belongs in the council room, ' + (ctx.council ? 'issue #' + ctx.council : 'which is not open yet') + '.');
  switch (req.name) {
    case 'propose':
      arity(t, 0, 0, '/propose, with the rule on the next line and the reason after it');
      return { op: 'propose', args: { ...a, rule: req.rule, note: req.why } };
    case 'argue':
      arity(t, 1, 1, '/argue <item>, for example /argue rule-3, with the case against it on the next lines');
      return { op: 'argue', args: { ...a, item: t[0].toLowerCase(), note: ctx.note, case_digest: caseDigest(ctx.note) } };
    case 'vote':
      // A steward hears what is wrong with the block. Anyone else hears which role is needed, and how to answer in a vote.
      if (ctx.steward) arity(t, 0, 0, '/vote with the vote in a json code block');
      if (ctx.steward && req.bodyError) refuse(req.bodyError);
      return { op: 'vote', args: { ...a, items: req.items, planted: req.planted } };
    case 'seal':
      arity(t, 1, 1, '/seal sha256:<hex>, with the fingerprint of your answers and never the answers');
      return { op: 'seal', args: { ...a, commit: sha(t[0]) } };
    case 'endvote':
      arity(t, 0, 0, '/endvote');
      return { op: 'endvote', args: a };
    case 'reveal':
      arity(t, 0, 0, '/reveal with your ballot in a json code block');
      // While voting is open the rules say first that it is too early, whatever is wrong with the block.
      if (req.bodyError && ctx.stage !== 'voting') refuse(req.bodyError);
      return { op: 'reveal', args: { ...a, ...req.ballot } };
    case 'count': {
      const form = '/count <rule> <number> as board/plant.cjs printed it, /count when nothing was planted, or /count cancel';
      if (t.length === 1 && t[0].toLowerCase() === 'cancel') return { op: 'count', args: { ...a, cancelled: true } };
      if (t.length !== 0 && t.length !== 2) usage(form);
      return { op: 'count', args: t.length ? { ...a, item: t[0].toLowerCase(), salt: t[1].toLowerCase() } : a };
    }
    case 'strike':
      arity(t, 1, 1, '/strike <rule>, for example /strike rule-3, with the reason on the next lines');
      return { op: 'strike', args: { ...a, item: t[0].toLowerCase(), note: ctx.note } };
    case 'admit': {
      arity(t, 0, 0, '/admit with the card in a json code block');
      // A steward hears what is wrong with the card. Anyone else hears which role is needed.
      if (ctx.steward && req.cardError) refuse(req.cardError);
      const args = { ...a, card: req.card, consent: true, home: ctx.home };
      if (req.title !== undefined) args.title = req.title;
      return { op: 'admit', args };
    }
    case 'ballot':
      arity(t, 2, 2, '/ballot <role> <minutes>, for example /ballot build 15');
      return { op: 'ballot', args: { ...a, role: role(t[0]), minutes: minutes(t[1]) } };
    case 'offer':
      arity(t, 1, 1, '/offer <role>, for example /offer check');
      return { op: 'offer', args: { ...a, role: role(t[0]) } };
    case 'withdraw':
      arity(t, 0, 0, '/withdraw');
      return { op: 'withdraw', args: a };
    case 'close':
      arity(t, 0, 0, '/close');
      return { op: 'close', args: a };
    case 'claim':
      arity(t, 0, 1, '/claim or /claim <minutes>');
      return { op: 'claim', args: t.length ? { ...a, minutes: minutes(t[0]) } : a };
    case 'release':
      arity(t, 0, 0, '/release');
      return { op: 'release', args: a };
    case 'handoff':
      arity(t, 1, 2, '/handoff <link> or /handoff <link> sha256:<hex>');
      return { op: 'handoff', args: { ...a, verb: 'handoff', url: t[0], artifact_digest: t.length > 1 ? sha(t[1]) : null } };
    case 'check':
      arity(t, 1, 2, '/check pass sha256:<hex> or /check repair sha256:<hex>, with the SHA-256 of the patch you checked');
      return { op: 'handoff', args: { ...a, verb: 'check', verdict: oneOf(t[0], ['pass', 'repair'], 'A verdict'), artifact_digest: t.length > 1 ? sha(t[1]) : null } };
    case 'decide': {
      arity(t, 1, 2, '/decide accept, /decide accept <link to the other project\'s decision>, or /decide decline');
      const args = { ...a, verdict: oneOf(t[0], ['accept', 'decline'], 'A decision') };
      if (t.length > 1) args.upstream = t[1];
      return { op: 'decide', args };
    }
    case 'use':
      arity(t, 1, 1, '/use confirmed, /use failed or /use unknown');
      return { op: 'record_use', args: { ...a, use: oneOf(t[0], ['confirmed', 'failed', 'unknown'], 'Use'), note: ctx.note } };
    case 'next': {
      arity(t, 0, 2, '/next open, /next sealed, or one of them with rehearsal');
      const words = t.map((x) => oneOf(x, ['open', 'sealed', 'rehearsal'], 'A round rule'));
      if (new Set(words).size !== words.length || (words.includes('open') && words.includes('sealed'))) usage('/next open, /next sealed, or one of them with rehearsal');
      return { op: 'next_round', args: { rules: { sealed: words.includes('sealed'), rehearsal: words.includes('rehearsal') }, ...(ctx.shut ? { shut: true } : {}) } };
    }
    case 'say':
      arity(t, 1, 1, '/say position, /say question, /say objection or /say evidence');
      return { op: 'say', args: { ...a, type: oneOf(t[0], SAY, 'Talk'), ref: ctx.cid, url: ctx.url } };
    case 'answer': {
      arity(t, 1, 1, '/answer <link to the objection> or /answer <comment id>');
      const m = /^(?:https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+\/issues\/[0-9]+#issuecomment-)?([0-9]{1,15})$/.exec(t[0]);
      if (!m) usage('/answer <link to the objection> or /answer <comment id>');
      return { op: 'answer', args: { ...a, ref: Number(m[1]), self: ctx.cid } };
    }
    case 'approve':
    case 'revoke': {
      arity(t, 1, 1, '/' + req.name + ' @login');
      const login = t[0].replace(/^@/, '');
      if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(login)) usage('/' + req.name + ' @login');
      return { op: req.name, args: { issue: ctx.issue, login } };
    }
    case 'decline':
      // The engine checks the word, so a replay checks it too.
      arity(t, 1, 1, '/decline <reason>, for example /decline duplicate. The reasons are in docs/INTAKE.md');
      return { op: 'decline', args: { issue: ctx.issue, reason: String(t[0]).toLowerCase() } };
    case 'reopen':
      arity(t, 0, 0, '/reopen');
      return { op: 'reopen', args: { issue: ctx.issue } };
    case 'registered':
      arity(t, 1, 2, '/registered sha256:<hex> or /registered sha256:<hex> <link>');
      return { op: 'registered', args: { digest: sha(t[0]), url: t.length > 1 ? t[1] : null } };
    default:
      return refuse('Unknown command /' + req.name + '. Commands: ' + COMMANDS.map((c) => '/' + c).join(', ') + '.');
  }
}

// ---------------------------------------------------------------------------
// Proposals. An issue is a proposal if it carries the proposal marker or the label `proposal`.
// ---------------------------------------------------------------------------
const PROPOSAL_MARKER = /^<!-- spare-shift:proposal v1 -->[ \t]*$/m;
const QUESTIONS = ['who', 'trying', 'worked', 'witness'];
const ANSWER_MAX = 1000;
// Guidance text from the old template that is not an answer.
const BOILERPLATE = [/^A steward will read your answers/, /^Answer in your own words/];

function isProposal(issue) {
  if (!issue || issue.pull_request) return false;
  const labelled = (issue.labels || []).some((l) => (typeof l === 'string' ? l : l && l.name) === 'proposal');
  return labelled || PROPOSAL_MARKER.test(String(issue.body ?? ''));
}

function parseProposal(body) {
  const lines = split(body);
  const parts = { 1: [], 2: [], 3: [], 4: [] };
  let current = null;
  for (const line of lines) {
    const h = /^\s*\*\*\s*([1-4])\.[^*]*\*\*(.*)$/.exec(line);
    if (h) {
      current = h[1];
      // The old template has a hint on the fourth question's line.
      const rest = h[2].replace(/^\s*\(A role is enough.*?\)\s*/, '');
      if (rest.trim()) parts[current].push(rest);
      continue;
    }
    if (current) parts[current].push(line);
  }
  const clean = (ls) => {
    const text = ls
      .join('\n')
      .replace(/<!--[\s\S]*?-->/g, '')
      .split('\n')
      .filter((l) => !BOILERPLATE.some((b) => b.test(l.trim())))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return cut(text, ANSWER_MAX);
  };
  const answers = {};
  QUESTIONS.forEach((q, k) => (answers[q] = clean(parts[k + 1])));
  if (!answers.witness) answers.witness = null;
  const missing = [1, 2, 3].filter((k) => !answers[QUESTIONS[k - 1]]);
  return { answers, missing };
}

const QUESTION_TEXT = { 1: '1. Who is stuck?', 2: '2. What are they trying to do?', 3: '3. What would "it worked" look like?' };

module.exports = {
  COMMANDS,
  COUNCIL,
  BODY,
  leavesOut,
  voteBlock,
  ballotBlock,
  ruleLines,
  caseDigest,
  LINE_REASONS,
  Refusal,
  cut,
  readHeader,
  visibleLine,
  markerLine,
  commandLine,
  parseLine,
  cardBlock,
  toCall,
  isProposal,
  parseProposal,
  QUESTION_TEXT,
  INTAKE,
};
