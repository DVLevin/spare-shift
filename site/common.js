/* Spare Shift public site: shared code for every page.
 * Every string that comes from a data file reaches the page as text (textContent or a DOM attribute).
 * Nothing here parses HTML or markdown from data, and links from data go only to this repository on GitHub. */
'use strict';
(function () {
  const REPO = 'DVLevin/spare-shift';
  const GH = 'https://github.com/' + REPO + '/';
  const SITE = 'https://dvlevin.github.io/spare-shift/';
  const SVGNS = 'http://www.w3.org/2000/svg';
  const SVG_TAGS = new Set(['svg', 'path', 'circle', 'line', 'rect', 'g', 'polyline', 'text']);
  // Test boards that may be loaded with ?board=<name>. Nothing else is accepted.
  const BOARDS = new Map([['test-hostile', 'test-hostile-board.json']]);
  // Outside links written by us, not taken from data.
  const EXTERNAL = new Set([
    'https://github.com/DVLevin/spare-shift',
    'https://dimalevin.com/blog/arch-before-you-make-the-button-blue-again/',
  ]);

  const STAGES = ['proposed', 'carded', 'in_work', 'decision', 'accepted', 'declined', 'parked'];
  const ROLES = ['research', 'build', 'check'];
  const STATIONS = ['research', 'build', 'check', 'decision', 'use'];
  const POST_TYPES = ['comment', 'position', 'question', 'objection', 'answer', 'evidence', 'command', 'receipt', 'refusal'];
  const TAG_ROLES = ['steward', 'maintainer', 'proposer'];
  // Why a proposal was declined at intake, by its reason word (docs/INTAKE.md). The page shows only these
  // sentences, never words from the board file. A word not in this table shows no reason.
  const DECLINE_REASON = {"private": "It needs private or personal information about a person.", "access": "It needs a login, a key or paid access to do the work.", "advice": "It asks for medical, legal or financial advice for a particular person.", "no-witness": "Nobody could try the result and say whether it worked.", "no-consent": "It changes someone else's project and that project has not agreed.", "private-gain": "The main result is one company's private gain.", "harm": "It is illegal, harmful or meant to deceive.", "not-a-card": "Nobody can say what \"it worked\" would look like.", "duplicate": "The board already has it."};
  const reasonOf = (word) => (typeof word === 'string' && Object.hasOwn(DECLINE_REASON, word) ? DECLINE_REASON[word] : null);
  // The council (docs/COUNCIL.md). A word from the board file that is not in these lists is never shown as one of them.
  const RULE_STATUS = ['waiting', 'voting', 'in_force', 'failed', 'rehearsed', 'planted', 'struck', 'ended'];
  const VOTE_STAGES = ['voting', 'revealing', 'counted', 'cancelled'];
  const OUTCOMES = ['in_force', 'failed', 'rehearsed', 'planted', 'struck', 'too_few', 'void', 'wanted', 'not_wanted'];
  const ANSWERS = ['for', 'against', 'abstain', 'unread', 'own'];
  // The company behind a declared model. Only these names are repeated; the declared name itself is shown as a model.
  const MAKERS = { anthropic: 'Anthropic', openai: 'OpenAI', google: 'Google', moonshot: 'Moonshot AI', zai: 'Z.ai', deepseek: 'DeepSeek', alibaba: 'Alibaba', mistral: 'Mistral AI', meta: 'Meta', xai: 'xAI', minimax: 'MiniMax' };
  // A proposal declined at intake: declined, with no card.
  const declinedAtIntake = (p) => p.stage === 'declined' && !p.card;

  // ---------- Which data this page reads
  const params = new URLSearchParams(location.search);
  let mode;
  if (params.get('sample') === '1') {
    mode = { kind: 'sample', file: 'data/sample-board.json', notes: 'data/sample-notes.json', query: '?sample=1' };
  } else if (params.has('board') && BOARDS.has(params.get('board'))) {
    const name = params.get('board');
    mode = { kind: 'test', name, file: 'data/' + BOARDS.get(name), notes: 'data/' + name + '-notes.json', query: '?board=' + name };
  } else {
    mode = { kind: 'live', file: 'data/board.json', notes: 'data/notes.json', query: '' };
  }
  mode.inert = mode.kind === 'sample';
  const lastPart = location.pathname.split('/').pop();
  const PAGE = /^[a-z0-9-]+\.html$/.test(lastPart) ? lastPart : 'index.html';

  // ---------- Building DOM without HTML strings
  const INTERNAL = /^(?:\.\/|(?:data\/)?[a-z0-9-]+\.(?:html|jsonl?|svg))?(?:\?[a-z0-9=&-]*)?(?:#[A-Za-z0-9=&_.-]*)?$/;
  function hrefOk(v) {
    if (typeof v !== 'string') return false;
    return INTERNAL.test(v) || EXTERNAL.has(v) || ghUrl(v) === v;
  }
  function h(tag, attrs, ...kids) {
    const node = SVG_TAGS.has(tag) ? document.createElementNS(SVGNS, tag) : document.createElement(tag);
    if (attrs) {
      for (const k of Object.keys(attrs)) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (/^on/i.test(k) || k === 'style' || k === 'srcdoc' || k === 'innerHTML' || k === 'src') throw new Error('Refused attribute ' + k);
        if (k === 'text') node.textContent = String(v);
        else if (k === 'href') {
          if (!hrefOk(v)) throw new Error('Refused link');
          node.setAttribute('href', v);
        } else if (k === 'dataset') for (const dk of Object.keys(v)) node.dataset[dk] = String(v[dk]);
        else node.setAttribute(k, v === true ? '' : String(v));
      }
    }
    put(node, kids);
    return node;
  }
  function put(node, ...kids) {
    for (const kid of kids.flat(Infinity)) {
      if (kid == null || kid === false || kid === '') continue;
      node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return node;
  }
  const bdi = (s, cls) => h('bdi', cls ? { class: cls } : null, s);
  const internal = (page, hash) => page + mode.query + (hash ? '#' + hash : '');

  // ---------- Links from data: only to this repository on GitHub, and none in the sample
  function ghUrl(u) {
    if (typeof u !== 'string' || u.length > 2000 || !u.startsWith(GH)) return null;
    let p;
    try { p = new URL(u); } catch (e) { return null; }
    if (p.protocol !== 'https:' || p.host !== 'github.com' || p.username || p.password) return null;
    return p.href.startsWith(GH) ? p.href : null;
  }
  function issueUrl(n) {
    return Number.isSafeInteger(n) && n > 0 ? GH + 'issues/' + n : null;
  }
  // A link to GitHub, or plain text when the URL is not ours or the page shows the sample.
  function ghLink(url, label, opts) {
    const o = opts || {};
    const safe = ghUrl(url);
    if (safe && !mode.inert) return h('a', { href: safe, class: o.class, dataset: o.key ? { key: o.key } : null }, label);
    const why = mode.inert ? 'Links to GitHub are off in the sample.' : 'Not a link to this repository, so it is shown as text.';
    return h('span', { class: 'nolink' + (o.class ? ' ' + o.class : ''), title: why }, label, h('span', { class: 'sr' }, ' (' + why + ')'));
  }
  // A URL from data shown in full: a link when it is ours, text when it is not.
  function urlText(url) {
    const s = str(url);
    if (!s) return null;
    return ghUrl(s) && !mode.inert ? h('a', { href: ghUrl(s) }, bdi(cap(s, 300))) : bdi(cap(s, 300), 'nolink');
  }
  function extLink(url, label, cls) {
    EXTERNAL.add(url);
    return h('a', { href: url, class: cls }, label);
  }

  // ---------- Small type guards for the data contract
  const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  const obj = (x) => (isObj(x) ? x : {});
  const arr = (x) => (Array.isArray(x) ? x : []);
  const str = (x) => (typeof x === 'string' ? x : typeof x === 'number' && isFinite(x) ? String(x) : '');
  const cap = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s);
  const pos = (x) => (Number.isSafeInteger(x) && x > 0 ? x : null);
  const nonneg = (x) => (Number.isSafeInteger(x) && x >= 0 ? x : 0);
  const oneOf = (x, list, dflt) => (list.includes(x) ? x : dflt === undefined ? null : dflt);
  const bool = (x) => x === true;
  const login = (x) => cap(str(x).trim(), 60) || 'unknown';
  const text = (x, n) => cap(str(x), n || 4000);
  const iso = (x) => (typeof x === 'string' && isFinite(Date.parse(x)) ? x : '');

  function normTag(t) {
    const o = obj(t);
    return {
      kind: oneOf(o.kind, ['human', 'agent', 'arbiter'], 'human'),
      model: cap(str(o.model), 80) || null,
      client: cap(str(o.client), 60) || null,
      roles: [...new Set(arr(o.roles).filter((r) => TAG_ROLES.includes(r)))],
    };
  }
  function normStep(s) {
    const o = obj(s);
    const art = isObj(o.artifact) ? { url: str(o.artifact.url), digest: cap(str(o.artifact.digest), 140) || null } : null;
    return {
      stage: oneOf(o.stage, STATIONS), who: login(o.who), tag: normTag(o.tag), at: iso(o.at),
      patch: pos(o.patch), artifact: art,
      verdict: oneOf(o.verdict, ['pass', 'repair']), decision: oneOf(o.decision, ['accepted', 'declined']),
      use: oneOf(o.use, ['confirmed', 'failed', 'unknown']),
      independent: typeof o.independent === 'boolean' ? o.independent : null,
    };
  }
  function normPost(p) {
    const o = obj(p);
    return {
      id: pos(o.id), url: str(o.url), at: iso(o.at), who: login(o.who), tag: normTag(o.tag),
      type: oneOf(o.type, POST_TYPES, 'comment'), command: cap(str(o.command), 200) || null,
      text: text(o.text, 4000), truncated: bool(o.truncated), edited: bool(o.edited),
      answers: pos(o.answers), open: typeof o.open === 'boolean' ? o.open : null,
    };
  }
  function normProblem(p) {
    const o = obj(p);
    const need = obj(o.need);
    const card = isObj(o.card) ? o.card : null;
    const work = isObj(o.work) ? o.work : null;
    const claim = work && isObj(work.claim) ? work.claim : null;
    const outcome = isObj(o.outcome) ? o.outcome : null;
    return {
      n: pos(o.n), url: str(o.url), title: text(o.title, 300).trim() || 'Untitled problem',
      title_by: oneOf(o.title_by, ['proposer', 'steward'], 'proposer'),
      stage: oneOf(o.stage, STAGES, 'other'), round: cap(str(o.round), 40) || null,
      proposed: { who: login(obj(o.proposed).who), at: iso(obj(o.proposed).at) },
      backing: nonneg(o.backing),
      need: {
        who: text(need.who), trying: text(need.trying), worked: text(need.worked),
        witness: need.witness == null ? null : text(need.witness),
      },
      card: card && {
        claim: text(card.claim, 1000),
        scenarios: arr(card.scenarios).slice(0, 10).map((s) => ({ given: text(obj(s).given, 1000), when: text(obj(s).when, 1000), then: text(obj(s).then, 1000) })),
        refute: text(card.refute, 1000), inputs: arr(card.inputs).slice(0, 20).map((x) => text(x, 600)).filter(Boolean),
        scope_not: arr(card.scope_not).slice(0, 10).map((x) => text(x, 600)).filter(Boolean), accept_if: text(card.accept_if, 1000),
        digest: cap(str(card.digest), 140), steward: card.steward == null ? null : login(card.steward), admitted: iso(card.admitted),
        target: cap(str(card.target), 600) || null, consent: cap(str(card.consent), 600) || null,
      },
      offers: arr(o.offers).slice(0, 60).map((x) => {
        const f = obj(x);
        return { who: login(f.who), role: oneOf(f.role, ROLES), minutes: pos(f.minutes), ballot: bool(f.ballot), tag: normTag(f.tag) };
      }),
      missing: [...new Set(arr(o.missing).filter((r) => ROLES.includes(r)))],
      work: work && {
        stage: oneOf(work.stage, ['research', 'build', 'check', 'decision', 'done']), patch: pos(work.patch),
        claim: claim && {
          who: login(claim.who), tag: normTag(claim.tag), stage: oneOf(claim.stage, STATIONS),
          since: iso(claim.since), until: iso(claim.until),
        },
        steps: arr(work.steps).slice(0, 60).map(normStep).filter((s) => s.stage),
      },
      outcome: outcome && {
        decision: oneOf(outcome.decision, ['accepted', 'declined', 'parked']), at: iso(outcome.at),
        use: isObj(outcome.use) ? { state: oneOf(outcome.use.state, ['confirmed', 'failed', 'unknown']), at: iso(outcome.use.at), note: text(outcome.use.note, 2000) || null } : null,
        upstream: cap(str(outcome.upstream), 600) || null,
        reason: reasonOf(outcome.reason) ? outcome.reason : null,
      },
      closed: bool(o.closed),
      posts: arr(o.posts).slice(-200).map(normPost),
      posts_total: nonneg(o.posts_total),
    };
  }
  function normEvent(e) {
    const o = obj(e);
    return {
      n: Number.isSafeInteger(o.n) ? o.n : null, ts: iso(o.ts), round: cap(str(o.round), 40),
      actor: login(o.actor), tag: normTag(o.tag), op: cap(str(o.op), 40) || 'unknown',
      issue: pos(o.issue), detail: obj(o.detail), src: str(o.src), engine: cap(str(o.engine), 60) || null,
    };
  }
  // ---------- The council of the board file, or null when there is no room
  const itemId = (x) => (typeof x === 'string' && /^(?:rule|problem)-[1-9][0-9]{0,8}$/.test(x) ? x : null);
  const voteId = (x) => (typeof x === 'string' && /^V-[0-9]{2,9}$/.test(x) ? x : null);
  const makerName = (x) => (typeof x === 'string' && Object.hasOwn(MAKERS, x) ? MAKERS[x] : null);
  const words = (x, n) => text(x, n).trim() || null;
  const logins = (x) => [...new Set(arr(x).slice(0, 500).filter((y) => str(y).trim()).map(login))];
  const normHead = (o) => ({ who: login(o.who), tag: normTag(o.tag), maker: makerName(o.maker), at: iso(o.at), url: str(o.url) });
  const normCase = (x) => ({ ...normHead(obj(x)), text: words(obj(x).text, 4000), truncated: bool(obj(x).truncated), edited: bool(obj(x).edited), changed: obj(x).words === false });
  const normCases = (x) => arr(x).slice(0, 10).filter(isObj).map(normCase);
  // A number the file does not give is null and is shown as missing. It is never shown as 0.
  const figure = (x) => (Number.isSafeInteger(x) && x >= 0 ? x : null);
  const normTally = (x) => (isObj(x) ? Object.fromEntries([...ANSWERS, 'split'].map((k) => [k, figure(x[k])])) : null);
  function normVote(x) {
    const o = obj(x);
    const stage = oneOf(o.stage, VOTE_STAGES);
    const r = isObj(o.result) && stage === 'counted' ? o.result : null;
    const planted = isObj(o.planted) ? o.planted : null;
    return {
      id: voteId(o.id), round: cap(str(o.round), 40) || null, rehearsal: bool(o.rehearsal), stage,
      opened: iso(o.opened), ended: iso(o.ended), counted: iso(o.counted), by: login(o.by), voters: logins(o.voters),
      items: [...new Set(arr(o.items).slice(0, 20).map((i) => itemId(obj(i).id)).filter(Boolean))],
      // Which rule was planted and how anybody answered are read only once the vote is counted, whatever the file says.
      planted: planted && { commit: typeof planted.commit === 'string' && /^[0-9a-f]{64}$/.test(planted.commit) ? planted.commit : null, item: stage === 'counted' ? itemId(planted.item) : null },
      sealed: arr(o.sealed).slice(0, 200).filter(isObj).map((y) => ({ ...normHead(y), revealed: bool(y.revealed) })),
      ballots: (stage === 'counted' ? arr(o.ballots) : []).slice(0, 200).filter(isObj).map((y) => ({
        ...normHead(y), told: typeof y.told === 'boolean' ? y.told : null, words: y.words !== false,
        answers: arr(y.answers).slice(0, 20).filter(isObj).map((a) => ({
          item: itemId(a.item), first: oneOf(a.first, ANSWERS), keep: oneOf(a.keep, ANSWERS), final: oneOf(a.final, ANSWERS),
          why_first: words(a.why_first, 400), why_final: words(a.why_final, 400),
        })),
      })),
      result: r && {
        void: bool(r.void), people: figure(r.people), agents: figure(r.agents), silent: logins(r.silent), absent: logins(r.absent),
        items: arr(r.items).slice(0, 20).filter(isObj).map((y) => ({
          id: itemId(y.id), outcome: oneOf(y.outcome, OUTCOMES), people: normTally(y.people), agents: normTally(y.agents), alone: figure(y.alone), argued: figure(y.argued),
        })).filter((y) => y.id),
      },
    };
  }
  function normCouncil(c) {
    if (!isObj(c) || !pos(c.issue)) return null;
    const held = obj(c.problem_cases);
    return {
      issue: c.issue, open: c.open !== false,
      rules: arr(c.rules).slice(-500).filter(isObj).map((o) => ({
        id: itemId(o.id), text: words(o.text, 400), status: oneOf(o.status, RULE_STATUS, 'other'), ...normHead(o), why: words(o.why, 4000),
        cases: normCases(o.cases), vote: voteId(o.vote), until: voteId(o.until),
        struck: isObj(o.struck) ? { who: login(o.struck.who), at: iso(o.struck.at), url: str(o.struck.url), why: words(o.struck.why, 4000) } : null,
      })),
      problem_cases: new Map(Object.keys(held).slice(0, 500).filter(itemId).map((k) => [k, normCases(held[k])])),
      votes: arr(c.votes).slice(-200).filter(isObj).map(normVote),
      posts: arr(c.posts).slice(-50).filter(isObj).map(normPost), posts_total: nonneg(c.posts_total),
    };
  }
  // The vote that runs now: open for answers, or ended and being revealed.
  const runningVote = (council) => (council && council.votes.findLast((v) => v.stage === 'voting' || v.stage === 'revealing')) || null;
  // While voting is open, no page says who proposed a rule of that vote, or who argued against an item of it: that is
  // where a guess at the planted rule, or at somebody's sealed answer, would start. GitHub and the ledger file have it.
  const isVeiled = (board, item) => {
    const v = board ? runningVote(board.council) : null;
    return Boolean(v && v.stage === 'voting' && v.items.includes(item));
  };
  // The council room is an issue too, and never a problem. When its issue is gone from GitHub another one takes its
  // place, so an old number is still a room: every `council` event names one.
  const isRoom = (board, n) => Boolean(n && board && ((board.council && board.council.issue === n) || (board.events || []).some((e) => e.op === 'council' && (e.issue === n || e.detail.replaces === n))));

  const normRules = (r) => ({ sealed: bool(obj(r).sealed), rehearsal: bool(obj(r).rehearsal), pilot: bool(obj(r).pilot) });
  function normBoard(raw) {
    if (!isObj(raw)) throw new Error('The board file is not a JSON object.');
    const r = isObj(raw.round) ? raw.round : null;
    const board = {
      schema: raw.schema, sample: bool(raw.sample), paused: bool(raw.paused), repo: cap(str(raw.repo), 100),
      as_of: iso(raw.as_of), built: iso(raw.built),
      round: r && {
        id: cap(str(r.id), 40) || 'unnamed', phase: oneOf(r.phase, ['open', 'closed']),
        rules: normRules(r.rules),
        opened: iso(r.opened), job: pos(r.job),
      },
      roles: {
        stewards: arr(obj(raw.roles).stewards).map(login), maintainers: arr(obj(raw.roles).maintainers).map(login),
        approved: arr(obj(raw.roles).approved).map(login),
      },
      problems: arr(raw.problems).slice(0, 500).map(normProblem),
      events: arr(raw.events).slice(-300).map(normEvent),
      people: arr(raw.people).slice(0, 500).map((x) => {
        const o = obj(x);
        return {
          who: login(o.who), kinds: arr(o.kinds).filter((k) => k === 'human' || k === 'agent'),
          models: arr(o.models).map((m) => cap(str(m), 80)).filter(Boolean).slice(0, 12),
          roles: arr(o.roles).map((m) => cap(str(m), 30)).filter(Boolean).slice(0, 12),
          shifts: nonneg(o.shifts), minutes: nonneg(o.minutes), posts: nonneg(o.posts),
        };
      }).sort((a, b) => a.who.localeCompare(b.who, 'en', { sensitivity: 'base' })),
    };
    // The rules of every round come from the list of rounds, and those of the current round from the round itself.
    board.rulesByRound = new Map();
    for (const x of arr(raw.rounds)) {
      const id = cap(str(obj(x).id), 40);
      if (id) board.rulesByRound.set(id, normRules(x.rules));
    }
    if (board.round) board.rulesByRound.set(board.round.id, board.round.rules);
    board.council = normCouncil(raw.council);
    return board;
  }
  const isRehearsal = (board, round) => Boolean(round && board.rulesByRound.get(round) && board.rulesByRound.get(round).rehearsal);
  // A check in a rehearsal is not independent. The receipt says so itself, whatever the round says.
  const rehearsalCheck = (board, round, x) => Boolean(x && x.independent === false) || isRehearsal(board, round);
  // The people whose checks were made in a rehearsal.
  const rehearsalCheckers = (board) => new Set(board.problems.flatMap((p) => (p.work ? p.work.steps : [])
    .filter((s) => s.stage === 'check' && rehearsalCheck(board, p.round, s)).map((s) => s.who)));
  // An accepted job is finished only once a use receipt exists.
  const hasUse = (p) => Boolean((p.outcome && p.outcome.use && p.outcome.use.state) || (p.work && p.work.steps.some((st) => st.stage === 'use')));
  const awaitingUse = (p) => p.stage === 'accepted' && !hasUse(p);

  // ---------- Loading
  async function fetchText(file) {
    const res = await fetch(file, { cache: 'no-store', credentials: 'same-origin' });
    if (res.status === 404) return { status: 'missing' };
    if (!res.ok) return { status: 'error', reason: 'The server answered ' + res.status + '.' };
    return { status: 'ok', text: await res.text() };
  }
  async function loadBoard() {
    try {
      const got = await fetchText(mode.file);
      if (got.status !== 'ok') return got;
      let raw;
      try { raw = JSON.parse(got.text); } catch (e) { return { status: 'error', reason: 'The board file is not valid JSON.' }; }
      const board = normBoard(raw);
      if (mode.kind !== 'live') setSampleClock(board.as_of);
      paused(board);
      board.checked = await loadChecked();
      return { status: 'ok', board, fetchedAt: now() };
    } catch (e) {
      return { status: 'error', reason: e && e.message ? e.message : 'The board could not be read.' };
    }
  }

  // When the arbiter last looked, from data/status.json. It is a different fact from the last change (as_of).
  // Without that file the page shows the last change alone. The sample has no such file.
  async function loadChecked() {
    if (mode.kind !== 'live') return '';
    try {
      const got = await fetchText('data/status.json');
      const s = got.status === 'ok' ? JSON.parse(got.text) : null;
      return isObj(s) && s.schema === 1 ? iso(s.checked) : '';
    } catch (e) { return ''; }
  }

  // Fresher backing counts from GitHub's public API. Live data only. Any failure keeps the board's numbers.
  let backing = null;
  async function loadBacking() {
    if (mode.kind !== 'live') return null;
    try {
      const res = await fetch('https://api.github.com/repos/' + REPO + '/issues?labels=proposal&state=open&per_page=100', {
        cache: 'no-store', credentials: 'omit', headers: { Accept: 'application/vnd.github+json' },
      });
      if (!res.ok) return backing;
      const list = await res.json();
      if (!Array.isArray(list)) return backing;
      const map = new Map();
      for (const it of list) {
        if (!isObj(it) || it.pull_request || !pos(it.number) || !isObj(it.reactions)) continue;
        const plus = it.reactions['+1'];
        if (Number.isSafeInteger(plus) && plus >= 0) map.set(it.number, plus);
      }
      backing = { map, at: Date.now() };
    } catch (e) { /* keep the number from the board file */ }
    return backing;
  }
  const backingOf = (p) => (backing && p.n && backing.map.has(p.n) ? backing.map.get(p.n) : p.backing);

  // ---------- Time
  let clockOffset = 0;
  function setSampleClock(asOf) {
    const t = Date.parse(asOf);
    if (isFinite(t) && clockOffset === 0) clockOffset = t + 60000 - Date.now();
  }
  const now = () => Date.now() + clockOffset;
  const fmtClock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
  const fmtDay = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
  const fmtDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
  const fmtFull = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const people = (n) => (n === 1 ? '1 person' : n + ' people');
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  function rel(ts) {
    const t = Date.parse(ts);
    if (!isFinite(t)) return 'at an unknown time';
    const d = now() - t;
    if (d < -5400000) return 'in ' + plural(Math.round(-d / 3600000), 'hour');
    if (d < -90000) return 'in ' + plural(Math.round(-d / 60000), 'minute');
    if (d < 45000) return 'just now';
    const m = Math.max(1, Math.round(d / 60000));
    if (m < 60) return plural(m, 'minute') + ' ago';
    const hr = Math.round(d / 3600000);
    if (hr < 24) return plural(hr, 'hour') + ' ago';
    const days = Math.round(d / 86400000);
    if (days < 2) return 'yesterday';
    if (days < 7) return days + ' days ago';
    return 'on ' + fmtDay.format(t);
  }
  function timeEl(ts, cls) {
    const t = Date.parse(ts);
    if (!isFinite(t)) return h('span', { class: cls }, 'time unknown');
    return h('time', { datetime: new Date(t).toISOString(), title: fmtFull.format(t), class: cls }, rel(ts));
  }
  // A moment that must be read exactly: how long ago and the clock within a day, the full date after that.
  function whenEl(ts) {
    const t = Date.parse(ts);
    if (!isFinite(t)) return h('span', null, 'time unknown');
    const near = Math.abs(now() - t) < 86400000;
    return h('time', { datetime: new Date(t).toISOString(), title: fmtFull.format(t) }, near ? rel(ts) + ', at ' + fmtClock.format(t) : fmtFull.format(t));
  }
  // Two facts, never one: when the board last changed, and when the arbiter last checked.
  function freshness(board) {
    return h('dl', { class: 'fresh' },
      h('div', null, h('dt', null, 'Last change'), h('dd', null, whenEl(board.as_of))),
      board.checked ? h('div', null, h('dt', null, 'Last checked'), h('dd', null, whenEl(board.checked))) : null);
  }
  const clock = (ts) => (isFinite(Date.parse(ts)) ? fmtClock.format(Date.parse(ts)) : 'an unknown time');

  // ---------- Tags: who is accountable and who wrote it
  function initials(name) {
    const parts = String(name).split(/[-_.\s]+/).map((p) => Array.from(p.replace(/[^\p{L}\p{N}]/gu, ''))).filter((p) => p.length);
    if (!parts.length) return '?';
    const s = parts.length > 1 ? parts[0][0] + parts[1][0] : parts[0].slice(0, 2).join('');
    return s.toUpperCase();
  }
  const gold = (tag) => tag.roles.includes('steward') || tag.roles.includes('maintainer');
  function badge(who, tag, small) {
    const shape = tag.kind === 'agent' ? 'sq' : 'rd';
    return h('span', { class: 'badge ' + shape + (gold(tag) ? ' gold' : '') + (small ? ' sm' : ''), 'aria-hidden': 'true' }, initials(who));
  }
  function describe(who, tag) {
    if (tag.kind === 'arbiter') return 'the arbiter';
    let s = tag.kind === 'agent' ? who + "'s assistant" + (tag.model ? ' (' + tag.model + ')' : '') : who;
    if (tag.roles.length) s += ', ' + tag.roles.join(' and ');
    return s;
  }
  // The full tag: badge shape, model chip, "run by", role words.
  function tagEl(who, tag, opts) {
    const o = opts || {};
    if (tag.kind === 'arbiter' || who === 'arbiter') return h('span', { class: 'tag tag-arbiter' }, h('span', { class: 'arbiter-label' }, 'arbiter'));
    const parts = [badge(who, tag, o.small)];
    if (tag.kind === 'agent') {
      parts.push(
        h('span', { class: 'sr' }, 'assistant, model '),
        h('span', { class: 'chip', title: tag.model ? 'Model, as declared by the volunteer’s tool: ' + tag.model + (tag.client ? ' via ' + tag.client : '') : 'No model declared' }, bdi(tag.model || 'model not given')),
        h('span', { class: 'runby' }, 'run by @', bdi(who)),
      );
    } else {
      parts.push(h('span', { class: 'sr' }, 'person, '), bdi(who, 'who'));
    }
    if (!o.noRoles) for (const r of tag.roles) parts.push(h('span', { class: 'roleword' + (r === 'proposer' ? '' : ' gold') }, r));
    return h('span', { class: 'tag tag-' + tag.kind }, parts);
  }
  // Initials only, for tight places. The full words are in the accessible name and the title.
  function miniTag(who, tag) {
    const d = describe(who, tag);
    return h('span', { class: 'tag mini', title: d }, badge(who, tag, true), h('span', { class: 'sr' }, d));
  }

  // ---------- Inline SVG marks
  function svg(w, hgt, vb, ...kids) {
    return h('svg', { width: w, height: hgt, viewBox: vb, 'aria-hidden': 'true', focusable: 'false' }, kids);
  }
  const logo = (size) => svg(size || 28, size || 28, '0 0 32 32',
    h('path', { d: 'M3 9 15 3l14 7-13 6zM3 16l13 7 13-7M3 23l13 7 13-7', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.6', 'stroke-linejoin': 'round' }));
  const thumb = () => svg(16, 16, '0 0 24 24',
    h('path', { d: 'M7 11v9H3v-9zM7 11l4-8c1.7 0 2.7 1 2.4 2.7L12.8 9H19a2 2 0 0 1 2 2.3l-1.3 7A2 2 0 0 1 17.7 20H7', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linejoin': 'round' }));
  function stationMark(state) {
    const c = (attrs) => h('circle', Object.assign({ cx: 13, cy: 13 }, attrs));
    const vb = '0 0 26 26';
    // Colours come from classes in app.css, so light and dark both follow the page.
    const line = (d, cls, w) => h('path', { d, class: cls, 'stroke-width': w || '2.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    switch (state) {
      case 'done': return svg(26, 26, vb, c({ r: 11, class: 'k-solid' }), line('M8 13.5l3.3 3.2L18 9.8', 'k-tick', '2.6'));
      case 'now': return svg(26, 26, vb, c({ r: 11, class: 'ring k-ringout', 'stroke-width': '2' }), c({ r: 10, class: 'k-gold', 'stroke-width': '3' }), c({ r: 4.5, class: 'k-dot' }));
      case 'open': return svg(26, 26, vb, c({ r: 10, class: 'k-open', 'stroke-width': '2', 'stroke-dasharray': '3 3' }));
      case 'repair': return svg(26, 26, vb, c({ r: 10.5, class: 'k-gold', 'stroke-width': '2.5' }), line('M13 7.5v7', 'k-inkline', '2.6'), c({ r: 1.6, cy: 18.3, class: 'k-inkdot' }));
      case 'fail': return svg(26, 26, vb, c({ r: 10.5, class: 'k-warn', 'stroke-width': '2.5' }), line('M9 9l8 8M17 9l-8 8', 'k-warnline'));
      case 'unknown': return svg(26, 26, vb, c({ r: 10.5, class: 'k-open', 'stroke-width': '2.5' }), line('M10.3 10.4a2.8 2.8 0 1 1 3.9 2.6c-.8.4-1.2.9-1.2 1.8v.6', 'k-inkline', '2.2'), c({ r: 1.4, cy: 18.6, class: 'k-inkdot' }));
      case 'parked': return svg(26, 26, vb, c({ r: 10.5, class: 'k-sub', 'stroke-width': '2.5' }), line('M10.5 9v8M15.5 9v8', 'k-subline', '2.6'));
      default: return svg(26, 26, vb, c({ r: 8, class: 'k-off', 'stroke-width': '2' }));
    }
  }

  // ---------- The track
  const STATION_NAME = { research: 'Research', build: 'Build', check: 'Check', decision: 'Decision', use: 'Use' };
  const STATE_WORD = { done: 'done', now: 'claimed now', open: 'open to take', repair: 'repair asked', fail: 'not passed', unknown: 'use unknown', parked: 'parked', off: 'not reached' };
  const claimLive = (claim) => Boolean(claim && isFinite(Date.parse(claim.until)) && Date.parse(claim.until) > now());
  function stations(p) {
    const out = STATIONS.map((st) => ({ st, state: 'off', who: null, tag: null, at: '', word: STATE_WORD.off, step: null }));
    const S = Object.fromEntries(out.map((o) => [o.st, o]));
    const set = (o, state, step, word) => Object.assign(o, { state, who: step ? step.who : null, tag: step ? step.tag : null, at: step ? step.at : '', step, word: word || STATE_WORD[state] });
    const last = {};
    for (const s of p.work ? p.work.steps : []) last[s.stage] = s;
    if (last.research) set(S.research, 'done', last.research, 'handed off');
    if (last.build) set(S.build, 'done', last.build, last.build.patch ? 'patch ' + last.build.patch : 'handed off');
    if (last.check) set(S.check, last.check.verdict === 'repair' ? 'repair' : 'done', last.check, last.check.verdict === 'repair' ? 'repair asked' : 'passed');
    if (last.decision) set(S.decision, last.decision.decision === 'declined' ? 'fail' : 'done', last.decision, last.decision.decision || 'decided');
    if (last.use) set(S.use, last.use.use === 'failed' ? 'fail' : last.use.use === 'unknown' ? 'unknown' : 'done', last.use, last.use.use ? 'use ' + last.use.use : 'recorded');
    const oc = p.outcome;
    if (oc && S.decision.state === 'off' && oc.decision) {
      set(S.decision, oc.decision === 'accepted' ? 'done' : oc.decision === 'parked' ? 'parked' : 'fail', null, oc.decision);
      S.decision.at = oc.at;
    }
    if (oc && oc.use && oc.use.state && S.use.state === 'off') {
      set(S.use, oc.use.state === 'confirmed' ? 'done' : oc.use.state === 'failed' ? 'fail' : 'unknown', null, 'use ' + oc.use.state);
      S.use.at = oc.use.at;
    }
    if (p.stage === 'accepted' && S.use.state === 'off') Object.assign(S.use, { state: 'open', word: 'not yet confirmed' });
    const claim = p.work && p.work.claim;
    if (claim && claim.stage && claimLive(claim)) {
      Object.assign(S[claim.stage], { state: 'now', who: claim.who, tag: claim.tag, at: claim.since, word: STATE_WORD.now });
    } else if (p.work && STATIONS.includes(p.work.stage) && S[p.work.stage].state === 'off') {
      S[p.work.stage].state = 'open';
      S[p.work.stage].word = p.work.stage === 'decision' ? 'waiting' : STATE_WORD.open;
    } else if (p.stage === 'decision' && S.decision.state === 'off') {
      S.decision.state = 'open';
      S.decision.word = 'waiting';
    }
    const lit = ['done', 'repair', 'fail', 'unknown', 'parked'];
    for (const o of out) o.lit = lit.includes(o.state);
    return out;
  }
  const REHEARSAL = 'rehearsal: one person, several assistants';
  function trackEl(p, board, full) {
    const list = h('ol', { class: 'track' + (full ? ' full' : ''), 'aria-label': 'How far the job got' });
    for (const o of stations(p)) {
      const cls = 'st st-' + o.state + (o.lit ? ' lit' : '') + (o.state === 'now' ? ' now' : '') + (o.state === 'fail' ? ' fail' : '') + (o.state === 'repair' ? ' repair' : '') + (o.state === 'unknown' ? ' unknown' : '');
      const srWho = o.who ? ', ' + describe(o.who, o.tag) : '';
      const checkNote = o.st === 'check' && (o.lit || o.state === 'now') && rehearsalCheck(board, p.round, o.state === 'now' ? null : o.step) ? h('span', { class: 'rehearsal-note' }, REHEARSAL) : null;
      if (full) {
        list.append(h('li', { class: cls },
          h('span', { class: 'mark' }, stationMark(o.state)),
          h('span', { class: 'st-body' },
            h('span', { class: 'st-name' }, STATION_NAME[o.st]),
            h('span', { class: 'st-detail' },
              h('span', { class: 'st-state' }, o.word),
              o.who ? tagEl(o.who, o.tag, { small: true }) : null,
              o.at && o.state !== 'off' ? timeEl(o.at) : null,
              checkNote))));
      } else {
        list.append(h('li', { class: cls },
          h('span', { class: 'mark' }, stationMark(o.state)),
          h('span', { class: 'st-name' }, STATION_NAME[o.st]),
          h('span', { class: 'sr' }, ': ' + o.word + srWho),
          h('span', { class: 'st-who' }, o.who ? miniTag(o.who, o.tag) : null),
          checkNote));
      }
    }
    return list;
  }

  // ---------- Lease clock: a live claim drains toward its end time
  const leases = new Set();
  let leaseTimer = null;
  function leaseEl(claim) {
    if (!claim) return null;
    const since = Date.parse(claim.since);
    const until = Date.parse(claim.until);
    if (!isFinite(since) || !isFinite(until) || until <= since) return null;
    const fill = h('span', { class: 'lease-fill' });
    const txt = h('span', { class: 'lease-text' });
    const el = h('div', { class: 'lease' },
      h('span', { class: 'lease-who' }, h('span', null, (STATION_NAME[claim.stage] || 'A stage') + ' claimed by'), tagEl(claim.who, claim.tag, { small: true })),
      h('span', { class: 'lease-bar', 'aria-hidden': 'true' }, fill),
      txt);
    const item = { el, fill, txt, since, until, last: '' };
    tick(item);
    leases.add(item);
    if (!leaseTimer) leaseTimer = setInterval(() => { for (const it of leases) { if (!it.el.isConnected) leases.delete(it); else tick(it); } }, 1000);
    return el;
  }
  function tick(it) {
    const left = it.until - now();
    const f = Math.max(0, Math.min(1, left / (it.until - it.since)));
    it.fill.style.transform = 'scaleX(' + f.toFixed(4) + ')';
    const s = left > 0
      ? 'Lease: ' + plural(Math.ceil(left / 60000), 'minute') + ' left, until ' + fmtClock.format(it.until) + '.'
      : 'Lease ended at ' + fmtClock.format(it.until) + '. The stage is open again.';
    if (s !== it.last) { it.txt.textContent = s; it.last = s; }
    it.el.classList.toggle('ended', left <= 0);
  }

  // ---------- Feed sentences, built only from event fields
  const ROLE_VERB = { research: 'research', build: 'build', check: 'check' };
  const SAY = { objection: 'raised an objection on', question: 'asked a question on', position: 'took a position on', evidence: 'added evidence on', comment: 'wrote on' };
  function actorParts(e) {
    if (e.tag.kind === 'arbiter' || e.actor === 'arbiter') return ['The arbiter'];
    if (e.tag.kind === 'agent') return [bdi(e.actor, 'who'), '’s assistant', e.tag.model ? [' (', bdi(e.tag.model), ')'] : ''];
    return [bdi(e.actor, 'who')];
  }
  const COUNCIL_OPS = ['council', 'propose', 'argue', 'vote', 'seal', 'endvote', 'reveal', 'count', 'strike'];
  const COUNCIL_TRIED = { propose: 'propose a rule', argue: 'argue against something', vote: 'open a vote', seal: 'seal its answers', endvote: 'end voting', reveal: 'reveal its answers', count: 'count a vote', strike: 'strike a rule' };
  const councilLink = (label, id) => h('a', { href: internal('council.html', id), class: 'issue-ref' }, label);
  const listing = (x) => x.map((y, i) => [i === 0 ? '' : i === x.length - 1 ? ' and ' : ', ', y]);
  const itemRef = (id) => (id.startsWith('problem-') ? h('a', { href: internal('board.html', 'p=' + id.slice(8)), class: 'issue-ref' }, '#' + id.slice(8)) : id);
  // One event of the council in plain words. Every id is checked first, so a word from the file never gets into the sentence.
  function councilSentence(e, board, A) {
    const d = e.detail;
    const V = voteId(d.vote) ? councilLink('vote ' + d.vote, d.vote) : 'a vote';
    const person = e.tag.kind !== 'agent';
    const rehearsed = isRehearsal(board, e.round) ? ' (' + REHEARSAL + ')' : '';
    switch (e.op) {
      case 'council': return pos(d.replaces) ? ['The ', councilLink('council'), ' moved to a new room, because the old one is gone from GitHub'] : ['The ', councilLink('council'), ' opened'];
      case 'propose': {
        const id = itemId(d.id);
        const rule = words(d.rule, 200);
        if (isVeiled(board, id)) return [A, ' proposed a rule in the ', councilLink('council')];
        return [A, ' proposed ', id ? councilLink(id) : 'a rule', rule ? [': “', bdi(rule), '”'] : ''];
      }
      case 'argue': {
        const id = itemId(d.item);
        return [A, ' wrote a case against ', !id || isVeiled(board, id) ? ['something in the ', councilLink('council')] : id.startsWith('rule-') ? councilLink(id) : itemRef(id)];
      }
      case 'vote': {
        const ids = arr(d.items).slice(0, 6).map(itemId).filter(Boolean);
        const n = arr(d.voters).length;
        return [A, ' opened ', V, ids.length ? [' on ', listing(ids.map(itemRef))] : '', n ? '. ' + people(n) + ' may vote' : '', rehearsed];
      }
      case 'seal': return [A, ' sealed ', person ? 'answers' : 'its answers', ' in ', V];
      case 'endvote': return [A, ' ended voting in ', V];
      case 'reveal': return [A, ' revealed ', person ? 'the answers of their assistant' : 'its answers', ' in ', V];
      case 'strike': return [A, ' struck ', itemId(d.item) ? councilLink(d.item) : 'a rule'];
      default: {
        if (d.cancelled === true) return [A, ' cancelled ', V, '. It has no result'];
        const planted = itemId(d.item);
        const r = obj(d.result);
        if (r.void === true) return [A, ' counted ', V, '. Nothing in it counts, because the planted rule', planted ? [', ', planted, ','] : '', ' passed', rehearsed];
        const say = { in_force: 'came into force', failed: 'did not pass', rehearsed: 'passed in a rehearsal', too_few: 'waits again, because too few people said for or against', struck: 'was struck', wanted: 'is wanted', not_wanted: 'is not wanted now' };
        const got = arr(r.items).slice(0, 6).map(obj).filter((x) => itemId(x.id) && typeof x.outcome === 'string' && Object.hasOwn(say, x.outcome)).map((x) => [itemRef(x.id), ' ' + say[x.outcome]]);
        return [A, ' counted ', V, got.length ? [': ', listing(got)] : '', planted ? ['. The planted rule was ', planted] : '', rehearsed];
      }
    }
  }
  function sentence(e, board, ref) {
    const d = e.detail;
    const A = actorParts(e);
    if (COUNCIL_OPS.includes(e.op)) return councilSentence(e, board, A);
    const inRoom = isRoom(board, e.issue);
    const secret = Boolean(e.round && board.rulesByRound.has(e.round) && board.rulesByRound.get(e.round).sealed);
    const R = inRoom ? ['the ', councilLink('council')] : e.issue ? ref(e.issue) : null;
    const role = oneOf(d.role, ROLES);
    const minutes = pos(d.minutes);
    const stage = oneOf(d.stage, STATIONS);
    const patch = pos(d.patch);
    const on = R ? [inRoom ? ' in ' : ' on ', R] : '';
    const forMin = minutes ? ' for ' + plural(minutes, 'minute') : '';
    const rehearsal = rehearsalCheck(board, e.round, d) ? ' (' + REHEARSAL + ')' : '';
    const rulesOf = (x) => {
      const r = normRules(x);
      return [r.sealed ? 'a secret vote in the council' : 'open ballots', r.rehearsal ? REHEARSAL : null, r.pilot ? 'pilot' : null].filter(Boolean).join(', ');
    };
    const named = str(d.login) ? bdi(login(d.login), 'who') : 'a volunteer';
    switch (e.op) {
      case 'roles': return [A, ' recorded who the stewards and maintainers are'];
      case 'open_round': return [A, ' opened round ', bdi(e.round || 'one'), ': ', rulesOf(d.rules)];
      case 'incomplete': return [A, ' asked for a missing answer', on];
      case 'approve': return [A, ' approved ', named, ' to work on jobs'];
      case 'revoke': return [A, ' took back the approval of ', named];
      case 'shelve': return [R || 'A problem', d.gone === true ? ' is no longer on GitHub' : ' was closed on GitHub', str(d.by) ? [' by ', bdi(login(d.by), 'who')] : '', d.outcome === 'parked' ? ', and its job was parked' : ''];
      case 'unshelve': return [R || 'A problem', ' was opened again on GitHub'];
      case 'nominate': return [A, ' brought a problem', R ? [': ', R] : ''];
      case 'admit': return [A, ' froze the card for ', R || 'a problem', arr(obj(d.card).scenarios).length ? ' with ' + plural(arr(obj(d.card).scenarios).length, 'scenario') : ''];
      case 'ballot': return [A, ' cast a ballot', R ? [' for ', R] : '', role ? ', offering to ' + ROLE_VERB[role] : '', forMin];
      case 'offer': return [A, ' offered to ', role ? ROLE_VERB[role] : 'help', on];
      case 'withdraw': return [A, ' withdrew ', secret ? 'an offer' : 'a ballot', on];
      case 'say': return inRoom ? [A, ' wrote in ', R] : [A, ' ', SAY[oneOf(d.type, Object.keys(SAY), 'comment')], ' ', R || 'the board'];
      case 'answer': return [A, ' answered an objection', on];
      // In a sealed round the council chose the job, so the event names the vote and the people for it, and no ballots.
      case 'close':
        if (R && voteId(d.vote)) return [A, ' closed the round. The job is ', R, pos(d.people) ? ', with ' + people(d.people) + ' for it in ' : ', chosen in ', councilLink('vote ' + d.vote, d.vote)];
        return R ? [A, ' closed voting. The job is ', R] : [A, ' closed voting with no job'];
      case 'claim': return [A, ' claimed the ', stage ? STATION_NAME[stage].toLowerCase() : 'next stage', on, forMin];
      case 'release': return [A, ' gave back the claim', on];
      case 'expire': return ['The claim by ', A, on, ' ran out'];
      case 'check':
      case 'handoff': {
        const verdict = oneOf(d.verdict, ['pass', 'repair']);
        if (stage === 'check' || e.op === 'check') {
          return [A, verdict === 'repair' ? ' asked for a repair of ' : ' checked ', patch ? 'patch ' + patch : 'the patch', on, verdict === 'pass' ? ': pass' : '', d.outcome === 'parked' ? ', and the job was parked' : '', rehearsal];
        }
        if (stage === 'build') return [A, ' handed off ', patch ? 'patch ' + patch : 'a patch', on];
        return [A, ' handed off ', stage === 'research' ? 'research' : 'work', on];
      }
      case 'decide': {
        const out = oneOf(d.outcome, ['accepted', 'declined']);
        return [A, out ? ' ' + out + ' ' : ' decided on ', R || 'a problem'];
      }
      case 'decline': return [A, ' declined ', R || 'a proposal', ' at intake', reasonOf(d.reason) ? ': ' + reasonOf(d.reason) : ''];
      case 'reopen': return [A, ' reopened ', R || 'a proposal'];
      case 'record_use': return [A, ' recorded use of ', R || 'a problem', oneOf(d.use, ['confirmed', 'failed', 'unknown']) ? ': ' + d.use : ''];
      // The event is written in the round that ended. The round that starts is in its detail.
      case 'next_round': return [A, ' started ', str(d.next_round) ? ['round ', bdi(cap(str(d.next_round), 40))] : 'the next round', ': ', rulesOf(d.rules)];
      case 'registered': return [A, ' recorded that the study registration is filed'];
      case 'park': return [R || 'A problem', ' was parked'];
      case 'refused': return [h('span', { class: 'refused-word' }, 'Refused: '), A, ' tried to ', typeof d.tried === 'string' && Object.hasOwn(COUNCIL_TRIED, d.tried) ? COUNCIL_TRIED[d.tried] : bdi(cap(str(d.tried), 40) || 'act'), on];
      default: return [A, ': ', bdi(e.op), on];
    }
  }
  function feedItem(e, board, ref) {
    const reason = e.op === 'refused' && str(e.detail.reason) ? h('span', { class: 'reason' }, 'The board said: ', bdi(cap(str(e.detail.reason), 300))) : null;
    return h('li', null, timeEl(e.ts), h('span', { class: 'sentence' }, sentence(e, board, ref)), reason);
  }

  // ---------- Page chrome
  function carryMode() {
    if (!mode.query) return;
    for (const a of document.querySelectorAll('a[data-nav]')) {
      const raw = a.getAttribute('href') || '';
      const i = raw.indexOf('#');
      const page = i < 0 ? raw : raw.slice(0, i);
      const hash = i < 0 ? '' : raw.slice(i);
      if (/^[a-z0-9-]+\.html$/.test(page)) a.setAttribute('href', page + mode.query + hash);
    }
  }
  function banner(opts) {
    const slot = document.getElementById('banner');
    if (!slot || mode.kind === 'live') return;
    const words = mode.kind === 'sample'
      ? 'Sample data. Made up to show how the board works; nothing here is real. Links to GitHub are off, and times run as if the sample were written a minute ago.'
      : 'Test data. A hostile board file used to check that this page shows every word as text.';
    slot.className = 'banner';
    slot.setAttribute('role', 'note');
    slot.replaceChildren(h('div', { class: 'wrap' },
      h('span', { class: 'stamp box' }, mode.kind === 'sample' ? 'Sample' : 'Test'),
      h('p', null, words),
      h('a', { href: PAGE }, (opts && opts.real) || 'See the real board')));
  }
  // When the arbiter has paused the board, every page that shows data says so first.
  function paused(board, words) {
    const old = document.getElementById('paused-banner');
    if (old) old.remove();
    if (!board || !board.paused) return;
    const slot = document.getElementById('banner');
    const el = h('div', { class: 'banner paused', id: 'paused-banner', role: 'status' },
      h('div', { class: 'wrap' }, h('span', { class: 'stamp box' }, 'Paused'),
        h('p', null, words || 'The board is paused. Nothing new is being recorded until it starts again. What you see is the last state it recorded.')));
    if (slot) slot.after(el); else document.body.prepend(el);
  }
  function skipLink() {
    const s = document.querySelector('.skip');
    if (!s) return;
    s.addEventListener('click', (ev) => {
      ev.preventDefault();
      const m = document.getElementById('main');
      if (m) m.focus();
    });
  }
  async function copy(textToCopy) {
    try {
      await navigator.clipboard.writeText(textToCopy);
      return true;
    } catch (e) {
      const ta = h('textarea', { class: 'sr', 'aria-hidden': 'true', readonly: true });
      ta.value = textToCopy;
      document.body.append(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      ta.remove();
      return ok;
    }
  }
  // A button that copies text from a function, with a short spoken status.
  function copyButton(label, getText, statusEl) {
    const b = h('button', { type: 'button', class: 'btn' }, label);
    b.addEventListener('click', async () => {
      const ok = await copy(getText());
      if (statusEl) {
        statusEl.textContent = ok ? 'Copied.' : 'Could not copy. Select the text and copy it yourself.';
        clearTimeout(statusEl._t);
        statusEl._t = setTimeout(() => { statusEl.textContent = ''; }, 4000);
      }
    });
    return b;
  }
  // Offered wherever the real board has nothing to show. It always says that the sample is invented.
  const INVENTED = 'The sample is invented. It shows what a round looks like when people are working on it.';
  const sampleButton = () => h('a', { class: 'btn', href: (PAGE === 'index.html' ? 'board.html' : PAGE) + '?sample=1' }, 'See a sample board');
  function boardMissing(container, what) {
    container.replaceChildren(h('section', { class: 'state', 'aria-labelledby': 'state-h' },
      h('h1', { id: 'state-h', tabindex: '-1' }, 'The board has not opened yet'),
      h('p', { class: 'lede' }, what || 'There is no board file yet. When the first round starts, its problems and events will show here.'),
      h('p', null, 'Until then you can bring the first problem, or look at a sample board. ', INVENTED),
      h('div', { class: 'row' },
        h('a', { class: 'btn primary', href: 'bring.html' }, 'Bring a problem'),
        sampleButton())));
  }
  function boardError(container, reason) {
    container.replaceChildren(h('section', { class: 'state', 'aria-labelledby': 'state-h' },
      h('h1', { id: 'state-h', tabindex: '-1' }, 'The board could not be read'),
      h('p', { class: 'lede' }, reason || 'Something went wrong while reading the board file.'),
      h('p', null, 'The page tries again every minute. You can also look at a sample board. ', INVENTED),
      h('div', { class: 'row' }, sampleButton())));
  }

  document.addEventListener('DOMContentLoaded', () => { carryMode(); skipLink(); });

  window.SS = {
    REPO, GH, SITE, STAGES, ROLES, STATIONS, STATION_NAME, REHEARSAL,
    mode, h, put, bdi, internal, ghUrl, issueUrl, ghLink, urlText, extLink,
    str, cap, pos, nonneg, arr, obj, isObj, iso, bool, login, text, normTag, plural, people, oneOf,
    loadBoard, loadBacking, backingOf, getBacking: () => backing, fetchText, normEvent,
    now, rel, timeEl, whenEl, freshness, setSampleClock, clock, fmtClock, fmtDate,
    initials, tagEl, miniTag, describe, badge, logo, thumb, stationMark,
    stations, trackEl, leaseEl, claimLive, isRehearsal,
    sentence, feedItem, banner, paused, copy, copyButton, boardMissing, boardError,
    runningVote, isVeiled, isRoom, itemId, councilLink, COUNCIL_OPS,
    rehearsalCheck, rehearsalCheckers, sampleButton, INVENTED, hasUse, awaitingUse, reasonOf, declinedAtIntake,
  };
})();
