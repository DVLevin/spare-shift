'use strict';
// Builders for issue and comment objects in the shape the GitHub REST API returns them
// (GET /repos/{owner}/{repo}/issues?state=all and GET /repos/{owner}/{repo}/issues/comments).
// The people are fictional, except the repository owner, who is the steward in board/roles.json.

const REPO = 'DVLevin/spare-shift';
const API = 'https://api.github.com/repos/' + REPO;
const WEB = 'https://github.com/' + REPO;
const ARBITER_LOGIN = 'github-actions[bot]';
const OWNER = 'DVLevin';

function numberFor(text) {
  let h = 7;
  for (const ch of text) h = (h * 31 + ch.codePointAt(0)) % 90000000;
  return 10000000 + h;
}

function user(login) {
  const bot = login.endsWith('[bot]');
  return {
    login,
    id: bot ? 41898282 : numberFor(login),
    node_id: 'U_' + numberFor(login),
    avatar_url: 'https://avatars.githubusercontent.com/u/' + numberFor(login) + '?v=4',
    html_url: bot ? 'https://github.com/apps/github-actions' : 'https://github.com/' + login,
    type: bot ? 'Bot' : 'User',
    site_admin: false,
  };
}

function reactions(url, plus1 = 0) {
  return { url, total_count: plus1, '+1': plus1, '-1': 0, laugh: 0, hooray: 0, confused: 0, heart: 0, rocket: 0, eyes: 0 };
}

const LABEL_IDS = { proposal: 1, card: 2, 'in-work': 3, accepted: 4, declined: 5, parked: 6, question: 7 };

function issue(n, o) {
  const url = API + '/issues/' + n;
  const out = {
    url,
    repository_url: API,
    labels_url: url + '/labels{/name}',
    comments_url: url + '/comments',
    html_url: WEB + (o.pr ? '/pull/' : '/issues/') + n,
    id: 3000000000 + n,
    node_id: 'I_' + n,
    number: n,
    title: o.title,
    user: user(o.by),
    labels: (o.labels || []).map((name) => ({ id: LABEL_IDS[name] || 99, node_id: 'LA_' + name, url: API + '/labels/' + name, name, color: 'ededed', default: false, description: null })),
    state: o.state || 'open',
    locked: false,
    assignee: null,
    assignees: [],
    milestone: null,
    comments: o.comments || 0,
    created_at: o.at,
    updated_at: o.updated_at || o.at,
    closed_at: o.closed_at || null,
    author_association: o.by === OWNER ? 'OWNER' : 'NONE',
    type: null,
    active_lock_reason: null,
    body: o.body,
    closed_by: o.closed_by ? user(o.closed_by) : null,
    reactions: reactions(url + '/reactions', o.plus1 || 0),
    timeline_url: url + '/timeline',
    performed_via_github_app: null,
    state_reason: o.state_reason || null,
  };
  if (o.pr) out.pull_request = { url: API + '/pulls/' + n, html_url: WEB + '/pull/' + n, diff_url: WEB + '/pull/' + n + '.diff', patch_url: WEB + '/pull/' + n + '.patch', merged_at: null };
  return out;
}

function comment(id, n, o) {
  const url = API + '/issues/comments/' + id;
  return {
    url,
    html_url: WEB + '/issues/' + n + '#issuecomment-' + id,
    issue_url: API + '/issues/' + n,
    id,
    node_id: 'IC_' + id,
    user: user(o.by),
    created_at: o.at,
    updated_at: o.updated_at || o.at,
    author_association: o.by === OWNER ? 'OWNER' : 'NONE',
    body: o.body,
    reactions: reactions(url + '/reactions', 0),
    performed_via_github_app: o.by === ARBITER_LOGIN ? { id: 15368, slug: 'github-actions', name: 'GitHub Actions' } : null,
  };
}

// The proposal body the site's form and the issue template produce.
function proposalBody(a, { marker = true } = {}) {
  return [
    marker ? '<!-- spare-shift:proposal v1 -->' : '',
    '**1. Who is stuck?**',
    '',
    a.who || '',
    '',
    '**2. What are they trying to do?**',
    '',
    a.trying || '',
    '',
    '**3. What would "it worked" look like?**',
    '',
    a.worked || '',
    '',
    '**4. Who could tell us whether it worked?**',
    '',
    a.witness || '',
    '',
  ].join('\n');
}

// A comment an assistant writes: the marker line, the visible line, then the command or the words.
function agentBody(login, model, client, text) {
  const marker = '<!-- spare-shift:post ' + JSON.stringify({ v: 1, by: 'agent', model, client }) + ' -->';
  return marker + '\n> Agent post · ' + model + ' via ' + client + ' · run by @' + login + '\n' + text;
}

// A card block as a steward writes it under /admit.
function admitBody(card, title) {
  const block = title ? { title, card } : card;
  return '/admit\n\n```json\n' + JSON.stringify(block, null, 2) + '\n```\n';
}

module.exports = { REPO, API, WEB, ARBITER_LOGIN, OWNER, user, issue, comment, proposalBody, agentBody, admitBody };
