'use strict';
// Reads GitHub issue and comment text for the arbiter. Everything here is untrusted input:
// it is split, matched and parsed as JSON data, never run, never used as a path, never sent anywhere.

const ROLES = { research: 'research', build: 'build', check: 'review' };
const SAY = ['position', 'question', 'objection', 'evidence'];
const COMMANDS = ['admit', 'ballot', 'offer', 'withdraw', 'close', 'claim', 'release', 'handoff', 'check', 'decide', 'use', 'next', 'say', 'answer', 'registered', 'approve', 'revoke', 'decline', 'reopen'];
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
  return { name: tried, tried, tokens: COMMANDS.includes(tried) ? words.slice(1) : [], error: null };
}

// The card for /admit: the first fenced json block after the command line. Either a card, or { title, card }.
function cardBlock(text) {
  const m = /^```json[ \t]*\n([\s\S]*?)\n```[ \t]*$/m.exec(text);
  if (!m) return { card: undefined, title: undefined, cardError: 'Put the card in a json code block after the /admit line.' };
  if (m[1].length > CARD_MAX) return { card: undefined, title: undefined, cardError: 'The card block is longer than ' + CARD_MAX + ' characters.' };
  let data;
  try {
    data = JSON.parse(m[1]);
  } catch {
    return { card: undefined, title: undefined, cardError: 'The card block is not valid JSON.' };
  }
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

// From a parsed command line to one engine call. ctx: { issue, cid, url, agent, steward, repo }.
function toCall(req, ctx) {
  const t = req.tokens || [];
  const a = { issue: ctx.issue };
  if (ctx.agent) a.agent = ctx.agent;
  switch (req.name) {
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
      arity(t, 0, 2, '/next open, or /next open rehearsal');
      const words = t.map((x) => oneOf(x, ['open', 'sealed', 'rehearsal'], 'A round rule'));
      if (new Set(words).size !== words.length || (words.includes('open') && words.includes('sealed'))) usage('/next open, or /next open rehearsal');
      return { op: 'next_round', args: { rules: { sealed: words.includes('sealed'), rehearsal: words.includes('rehearsal') } } };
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
