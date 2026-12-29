/* The board page: round header, lanes by stage, the feed, and one problem by deep link (#p=7). */
'use strict';
(function () {
  const SS = window.SS;
  const { h, bdi, put } = SS;
  const view = document.getElementById('view');
  const announce = document.getElementById('announce');
  const state = { data: null, fetchedAt: 0, failedAt: 0, failReason: '', route: null, boardScroll: 0, cameFrom: null };

  const STAGE_WORD = {
    proposed: 'Needs backing', carded: 'Open for volunteers', in_work: 'In work', decision: 'Waiting for a decision',
    accepted: 'Accepted', declined: 'Declined', parked: 'Parked', other: 'Unknown stage',
  };
  const stageWord = (p) => (SS.awaitingUse(p) ? 'Accepted, use not yet confirmed' : SS.declinedAtIntake(p) ? 'Declined at intake' : STAGE_WORD[p.stage]);
  // The reason of a decline at intake, from the site's own table. Never text from the board file.
  const reasonLine = (p) => (SS.declinedAtIntake(p) ? h('p', { class: 'meta reason' }, 'Declined at intake: ' + (SS.reasonOf(p.outcome && p.outcome.reason) || 'no reason recorded.')) : null);
  const LANES = [
    { id: 'in_work', stages: ['in_work'], title: 'In work', help: 'This round’s job. It moves one stage at a time, and one volunteer does each stage.' },
    { id: 'decision', stages: ['decision'], title: 'Waiting for a decision', help: 'Checked by someone who wrote none of it. The maintainer accepts or declines.' },
    { id: 'awaiting_use', stages: ['accepted'], awaiting: true, hideEmpty: true, title: 'Accepted, use not yet confirmed', help: 'Accepted by the maintainer. Not finished until the steward records whether it was used.' },
    { id: 'carded', stages: ['carded'], title: 'Open for volunteers', help: 'A steward wrote and froze the card. Cast a ballot or offer a role with your assistant.' },
    { id: 'proposed', stages: ['proposed'], title: 'Needs backing', help: 'Brought by someone and waiting for a steward. Back the ones you want worked.' },
    { id: 'finished', stages: ['accepted', 'declined', 'parked'], awaiting: false, title: 'Finished', help: 'Declined at intake, declined, parked, or accepted with a use receipt. Each one is a recorded result.' },
    { id: 'other', stages: ['other'], title: 'Other', help: 'Problems in a stage this page does not know yet.', hideEmpty: true },
  ];
  // In a sealed round the job is chosen in the council, by secret vote. There is no ballot, and offers stay public.
  const sealedRound = (b) => Boolean(b.round && b.round.rules.sealed);
  const laneHelp = (lane, b) => (lane.id === 'carded' && sealedRound(b) ? 'A steward wrote and froze the card. Offer a role with your assistant. The council chooses which one becomes the job.' : lane.help);
  // What the council said about a problem, or that it is voting on it now. Never how anybody answered.
  function councilLine(p, b) {
    if (!b.council || !p.n) return null;
    const id = 'problem-' + p.n;
    const now = SS.runningVote(b.council);
    if (now && now.items.includes(id)) return h('p', { class: 'meta' }, h('span', null, now.stage === 'voting' ? 'In the council: a secret vote on it is open, ' : 'In the council: its vote has ended and is not counted yet, ', SS.councilLink(now.id || 'see the vote', now.id), '.'), now.rehearsal ? h('span', { class: 'rehearsal-note' }, SS.REHEARSAL) : null);
    const v = b.council.votes.findLast((x) => x.result && !x.result.void && x.items.includes(id));
    const got = v && v.result.items.find((x) => x.id === id);
    if (!got || !got.people || got.people.for === null || got.people.against === null) return null;
    return h('p', { class: 'meta' }, h('span', null, 'In the council: ' + SS.people(got.people.for) + ' for it and ' + got.people.against + ' against, in ', SS.councilLink(v.id || 'a past vote', v.id), '.'), v.rehearsal ? h('span', { class: 'rehearsal-note' }, SS.REHEARSAL) : null);
  }
  const NEED_Q = [
    ['who', 'Who is stuck?'],
    ['trying', 'What are they trying to do?'],
    ['worked', 'What would “it worked” look like?'],
    ['witness', 'Who could tell us whether it worked?'],
  ];
  const TYPE_LABEL = {
    comment: null, position: 'Position', question: 'Question', answer: 'Answer to an objection', evidence: 'Evidence',
    command: 'Command', receipt: 'Receipt from the arbiter', refusal: 'Refused by the arbiter',
  };

  // ---------- Routing: #p=<n> opens one problem, anything else is the board
  function route() {
    const m = /^#p=(\d{1,9})$/.exec(location.hash);
    return m ? { kind: 'problem', n: Number(m[1]) } : { kind: 'board', anchor: decodeURIComponent(location.hash.slice(1)) };
  }
  const ref = (n) => h('a', { href: '#p=' + n, class: 'issue-ref' }, '#' + n);

  // ---------- Small pieces
  function backingEl(p) {
    const n = SS.backingOf(p);
    const live = SS.getBacking() && p.n && SS.getBacking().map.has(p.n);
    return h('span', { class: 'backing', title: live ? 'Thumbs-up on the GitHub issue, read just now from GitHub' : 'Thumbs-up on the GitHub issue, from the board file' },
      SS.thumb(), String(n), h('span', null, ' backing'));
  }
  function ghButton(url, label, cls) {
    const safe = SS.ghUrl(url);
    if (safe && !SS.mode.inert) return h('a', { class: 'btn ' + (cls || ''), href: safe }, label);
    return h('span', { class: 'btn ' + (cls || ''), 'aria-disabled': 'true', title: 'Links to GitHub are off in the sample.' }, label);
  }
  // Issue links are built from the validated number, never taken from the data.
  const issueLink = (p) => SS.issueUrl(p.n);

  // Two facts about the data, then what this page itself does.
  function dataTime(b) {
    const line = h('p', null, 'This page looks for a newer copy every minute.');
    const bk = SS.getBacking();
    if (bk) put(line, ' Backing counts were read from GitHub at ' + SS.fmtClock.format(bk.at) + '.');
    if (state.failedAt) put(line, h('br'), h('strong', null, 'The page could not read the board at ' + SS.fmtClock.format(state.failedAt) + '. '), state.failReason + ' It shows the last copy it read.');
    return h('div', { class: 'datatime' }, SS.freshness(b), line);
  }

  // Who holds which role on this problem: who did it, who claims it, who offered, and what is missing.
  function holders(p) {
    const dl = h('dl', { class: 'holders' });
    const steps = p.work ? p.work.steps : [];
    for (const role of SS.ROLES) {
      const did = steps.filter((s) => s.stage === role);
      const claim = p.work && p.work.claim && p.work.claim.stage === role && SS.claimLive(p.work.claim) ? p.work.claim : null;
      const offers = p.offers.filter((o) => o.role === role);
      const dd = h('dd');
      if (did.length) for (const s of did.slice(-1)) put(dd, SS.tagEl(s.who, s.tag, { small: true, noRoles: true }), h('span', { class: 'mins' }, 'did it'));
      else if (claim) put(dd, SS.tagEl(claim.who, claim.tag, { small: true, noRoles: true }), h('span', { class: 'mins' }, 'holds the claim'));
      else for (const o of offers) put(dd, h('span', { class: 'row' }, SS.tagEl(o.who, o.tag, { small: true, noRoles: true }), h('span', { class: 'mins' }, (o.ballot ? 'ballot' : 'offer') + (o.minutes ? ', ' + o.minutes + ' min' : ''))));
      if (p.missing.includes(role)) put(dd, h('span', { class: 'missing' }, 'missing'));
      if (role === 'check' && did.length && SS.rehearsalCheck(state.data, p.round, did[did.length - 1])) put(dd, h('span', { class: 'rehearsal-note' }, SS.REHEARSAL));
      if (!dd.childNodes.length) put(dd, h('span', { class: 'mins' }, 'nobody yet'));
      put(dl, h('dt', null, role), dd);
    }
    return dl;
  }

  function pcard(p, b, i) {
    const isJob = Boolean(b.round && p.n && b.round.job === p.n);
    const id = 'pc-' + (p.n || 'x' + i);
    const needLine = p.stage === 'proposed' && p.need.who
      ? h('p', { class: 'sub', dir: 'auto' }, h('span', { class: 'sr' }, 'In the proposer’s words, '), 'Who is stuck: ', bdi(SS.cap(p.need.who, 180)))
      : null;
    return h('article', { class: 'pcard' + (isJob ? ' job' : ''), 'aria-labelledby': id },
      h('div', { class: 'pcard-top' },
        h('span', { class: 'stamp' }, p.n ? '#' + p.n : 'no number'),
        h('span', { class: 'stamp stage' + (SS.awaitingUse(p) ? ' awaiting' : '') }, stageWord(p)),
        isJob ? h('span', { class: 'stamp jobstamp' }, 'This round’s job') : null,
        p.closed ? h('span', { class: 'stamp stage' }, 'Issue closed') : null,
        backingEl(p)),
      h('h3', { id }, p.n ? h('a', { href: '#p=' + p.n, dataset: { key: 'p-' + p.n } }, bdi(p.title)) : bdi(p.title)),
      needLine,
      reasonLine(p),
      councilLine(p, b),
      SS.trackEl(p, b, false),
      p.work && SS.claimLive(p.work.claim) ? SS.leaseEl(p.work.claim) : null,
      p.stage === 'proposed' ? h('p', { class: 'meta' }, 'No card yet, so no roles to take. A steward writes the card first.')
        : SS.declinedAtIntake(p) ? h('p', { class: 'meta' }, 'No card was written. A steward can reopen it if the proposal changes.') : holders(p),
      h('p', { class: 'meta' },
        h('span', { class: 'row' }, 'Brought by', SS.tagEl(p.proposed.who, { kind: 'human', model: null, client: null, roles: [] }, { small: true }), SS.timeEl(p.proposed.at)),
        h('span', null, SS.plural(Math.max(p.posts_total, p.posts.length), 'post')),
        p.round ? h('span', null, 'Round ', bdi(p.round)) : null));
  }

  function roundBar(b) {
    const r = b.round;
    const job = r && r.job ? b.problems.find((p) => p.n === r.job) : null;
    const rules = h('ul', { class: 'rules', 'aria-label': 'Rules of this round' });
    if (r) {
      put(rules, r.rules.sealed ? h('li', { class: 'secret' }, 'Sealed round: the job is chosen in ', SS.councilLink('the council'), ', by secret vote. Offers stay public.') : h('li', null, 'Open ballots: names, roles and reasons are visible'));
      if (r.rules.pilot) put(rules, h('li', { class: 'pilot' }, 'Pilot round: public and marked, not used for confirmatory claims'));
      if (r.rules.rehearsal) put(rules, h('li', { class: 'rehearsal' }, SS.REHEARSAL.charAt(0).toUpperCase() + SS.REHEARSAL.slice(1) + '. Its checks are not independent.'));
    }
    const what = sealedRound(b) ? 'The round' : 'Voting';
    const head = !r ? 'No round has started yet' : r.phase === 'open' ? what + ' is open' : r.phase === 'closed' ? what + ' is closed' : 'The round’s state is unknown';
    return h('section', { class: 'roundbar', 'aria-labelledby': 'round-h' },
      h('div', null,
        h('p', { class: 'stamp' }, r ? ['Round ', bdi(r.id), r.opened ? ', opened ' + SS.rel(r.opened) : ''] : 'The board'),
        h('h1', { id: 'round-h', tabindex: '-1' }, head),
        job ? h('p', { class: 'jobline' }, 'This round’s job: ', h('a', { href: '#p=' + job.n, dataset: { key: 'job' } }, '#' + job.n + ' ', bdi(job.title)))
          : r && r.phase === 'closed' && !r.job ? h('p', { class: 'jobline' }, 'No card had a builder and a different checker, so there is no job this round.') : null,
        r ? rules : null),
      dataTime(b));
  }

  function feed(b) {
    const events = b.events.slice(-40).reverse();
    const aside = h('aside', { class: 'feed', 'aria-labelledby': 'feed-h' },
      h('h2', { id: 'feed-h' }, h('span', { class: 'livedot' + (events.length ? '' : ' quiet'), 'aria-hidden': 'true' }), 'Latest on the board'));
    if (!events.length) put(aside, h('p', { class: 'sub' }, 'No events yet. The board is quiet.'));
    else {
      put(aside, h('ol', null, events.slice(0, 12).map((e) => SS.feedItem(e, b, ref))));
      if (events.length > 12) {
        put(aside, h('details', { dataset: { key: 'feed-more' } },
          h('summary', null, 'Show ' + (events.length - 12) + ' older events'),
          h('ol', null, events.slice(12).map((e) => SS.feedItem(e, b, ref)))));
      }
    }
    put(aside, h('a', { class: 'more', href: SS.internal('ledger.html') }, 'Every event, in the ledger'));
    return aside;
  }

  function sortLane(list, b) {
    const job = b.round && b.round.job;
    return list.slice().sort((a, c) =>
      (c.n === job) - (a.n === job) || (Date.parse(c.outcome ? c.outcome.at : '') || 0) - (Date.parse(a.outcome ? a.outcome.at : '') || 0) || (a.n || 0) - (c.n || 0));
  }

  function boardView() {
    const b = state.data;
    document.title = 'The board: Spare Shift';
    const lanes = h('div', { class: 'lanes' });
    if (!b.problems.length) {
      put(lanes, h('section', { class: 'lane', id: 'lane-empty' },
        h('div', { class: 'lane-head' }, h('h2', null, b.events.length ? 'No problems right now' : 'No problems yet')),
        h('div', { class: 'lane-cards' },
          h('p', null, b.events.length ? 'What was here has left the board. The feed below shows what happened.' : 'The board is open and nobody has brought a problem yet.'),
          h('div', { class: 'row' }, h('a', { class: 'btn primary', href: SS.internal('bring.html') }, b.events.length ? 'Bring a problem' : 'Bring the first problem'), SS.sampleButton()),
          h('p', { class: 'sub' }, SS.INVENTED))));
    } else {
      LANES.forEach((lane) => {
        const items = sortLane(b.problems.filter((p) => lane.stages.includes(p.stage) && (lane.awaiting === undefined || lane.awaiting === SS.awaitingUse(p))), b);
        if (!items.length && lane.hideEmpty) return;
        const hid = 'lane-' + lane.id + '-h';
        put(lanes, h('section', { class: 'lane', id: 'lane-' + lane.id, 'aria-labelledby': hid },
          h('div', { class: 'lane-head' },
            h('h2', { id: hid }, h('span', { class: 'count' }, String(items.length)), lane.title),
            h('p', null, laneHelp(lane, b))),
          h('div', { class: 'lane-cards' }, items.length ? items.map((p, i) => pcard(p, b, i)) : h('p', { class: 'empty' }, 'Nothing here right now.'))));
      });
    }
    return [roundBar(b), h('div', { class: 'boardgrid' }, lanes, feed(b))];
  }

  // ---------- One problem
  function needPanel(p) {
    const proposer = { kind: 'human', model: null, client: null, roles: ['proposer'] };
    return h('section', { class: 'panel need', 'aria-labelledby': 'need-h' },
      h('h2', { id: 'need-h' }, 'The need'),
      h('p', { class: 'hint' }, h('span', { class: 'untrusted' }, 'Untrusted text'), ' In the proposer’s own words, shown exactly as written.'),
      h('p', { class: 'hint row' }, 'Brought by', SS.tagEl(p.proposed.who, proposer, { small: true }), SS.timeEl(p.proposed.at)),
      h('dl', null, NEED_Q.map(([k, q]) => [
        h('dt', null, q),
        h('dd', { dir: 'auto' }, p.need[k] ? p.need[k] : h('span', { class: 'sub' }, k === 'witness' ? 'Not given.' : 'No answer.')),
      ])));
  }
  function cardPanel(p) {
    const c = p.card;
    if (!c) {
      return h('section', { class: 'panel cardspec', 'aria-labelledby': 'card-h' },
        h('h2', { id: 'card-h' }, 'The shift card'),
        h('p', null, 'No card yet. A steward reads the need and writes a card: one claim, a few Given, When, Then scenarios, the wrong fix that must fail, and what stays out. The card is frozen before anyone works on it.'));
    }
    const steward = { kind: 'human', model: null, client: null, roles: ['steward'] };
    return h('section', { class: 'panel cardspec', 'aria-labelledby': 'card-h' },
      h('h2', { id: 'card-h' }, 'The shift card'),
      h('p', { class: 'hint row' }, 'Written and frozen by', c.steward ? SS.tagEl(c.steward, steward, { small: true }) : 'a steward', c.admitted ? SS.timeEl(c.admitted) : null),
      h('p', { class: 'claim', dir: 'auto' }, c.claim || 'No claim written.'),
      h('h3', null, 'Scenarios'),
      c.scenarios.length
        ? h('ol', { class: 'scen' }, c.scenarios.map((s) => h('li', null,
          h('b', null, 'Given'), h('span', { dir: 'auto' }, s.given), h('b', null, 'When'), h('span', { dir: 'auto' }, s.when), h('b', null, 'Then'), h('span', { dir: 'auto' }, s.then))))
        : h('p', { class: 'sub' }, 'No scenarios.'),
      h('h3', null, 'The wrong fix that must fail'), h('p', { class: 'refute', dir: 'auto' }, c.refute || 'Not written.'),
      h('h3', null, 'Inputs volunteers may use'), c.inputs.length ? h('ul', null, c.inputs.map((x) => h('li', { dir: 'auto' }, x))) : h('p', { class: 'sub' }, 'None listed.'),
      h('h3', null, 'Stays out'), c.scope_not.length ? h('ul', { class: 'stays-out' }, c.scope_not.map((x) => h('li', { dir: 'auto' }, x))) : h('p', { class: 'sub' }, 'Nothing listed.'),
      h('h3', null, 'If it passes, the steward will'), h('p', { dir: 'auto' }, c.accept_if || 'Not written.'),
      c.target ? [h('h3', null, 'Where the change would go'), h('p', { class: 'outside' }, SS.urlText(c.target))] : null,
      c.consent ? [h('h3', null, 'Consent from that project'), h('p', { class: 'outside' }, SS.urlText(c.consent))] : null,
      h('h3', null, 'Digest of the frozen card'), h('p', { class: 'digest' }, c.digest || 'none'));
  }
  function rolesPanel(p) {
    const order = { research: 0, build: 1, check: 2 };
    const offers = p.offers.slice().sort((a, c) => (order[a.role] ?? 3) - (order[c.role] ?? 3));
    return h('section', { class: 'panel', 'aria-labelledby': 'roles-h' },
      h('h2', { id: 'roles-h' }, 'Volunteers'),
      offers.length
        ? h('ul', { class: 'offers' }, offers.map((o) => h('li', null,
          h('span', { class: 'role' }, o.role || 'role?'),
          h('span', { class: 'row' }, SS.tagEl(o.who, o.tag, { small: true }), h('span', { class: 'sub' }, (o.ballot ? 'ballot' : 'offer') + (o.minutes ? ', ' + o.minutes + ' minutes' : ''))))))
        : h('p', { class: 'sub' }, 'Nobody has offered a role yet.'),
      p.missing.length
        ? h('p', { class: 'row', dir: 'ltr' }, h('span', null, 'Missing:'), p.missing.map((r) => h('span', { class: 'missing' }, r)))
        : null,
      p.missing.length && ['carded', 'in_work'].includes(p.stage)
        ? h('p', { class: 'hint' }, sealedRound(state.data) ? 'An offer could fill it. ' : 'A ballot or an offer could fill it. ', h('a', { href: SS.internal('join.html') }, 'Volunteer a shift with your own assistant'), '.')
        : null);
  }
  function receiptsPanel(p, b) {
    const steps = p.work ? p.work.steps : [];
    const items = steps.map((s) => {
      let what;
      if (s.stage === 'research') what = 'Research handed off';
      else if (s.stage === 'build') what = (s.patch ? 'Patch ' + s.patch : 'A patch') + ' handed off';
      else if (s.stage === 'check') what = 'Check: ' + (s.verdict === 'repair' ? 'repair asked' : s.verdict === 'pass' ? 'pass' : 'no verdict') + (s.patch ? ' on patch ' + s.patch : '');
      else if (s.stage === 'decision') what = s.decision === 'declined' ? 'Declined' : s.decision === 'accepted' ? 'Accepted' : 'Decided';
      else what = 'Use ' + (s.use || 'recorded');
      return h('li', null,
        h('span', { class: 'what' }, what),
        h('span', { class: 'row' }, 'by', SS.tagEl(s.who, s.tag, { small: true }), SS.timeEl(s.at)),
        s.artifact && s.artifact.url ? h('span', { class: 'art' }, 'Artifact: ', SS.urlText(s.artifact.url)) : null,
        s.artifact && s.artifact.digest ? h('span', { class: 'art' }, 'Artifact digest: ', bdi(s.artifact.digest)) : null,
        s.stage === 'check' && SS.rehearsalCheck(b, p.round, s) ? h('span', { class: 'rehearsal-note' }, SS.REHEARSAL + '. Not an independent check.') : null);
    });
    if (SS.declinedAtIntake(p)) {
      items.push(h('li', null, h('span', { class: 'what' }, 'Declined at intake'), SS.timeEl(p.outcome && p.outcome.at),
        h('span', null, SS.reasonOf(p.outcome && p.outcome.reason) || 'No reason recorded.')));
    } else if (p.outcome && p.outcome.decision && !steps.some((s) => s.stage === 'decision')) {
      items.push(h('li', null, h('span', { class: 'what' }, 'Outcome: ' + p.outcome.decision), SS.timeEl(p.outcome.at)));
    }
    const use = p.outcome && p.outcome.use;
    if (use && use.state && !steps.some((s) => s.stage === 'use')) items.push(h('li', null, h('span', { class: 'what' }, 'Use ' + use.state), SS.timeEl(use.at)));
    if (use && use.note) {
      items.push(h('li', null, h('span', null, h('span', { class: 'untrusted' }, 'Untrusted text'), ' The steward recorded:'), h('span', { class: 'post-text', dir: 'auto' }, use.note)));
    }
    if (SS.awaitingUse(p)) items.push(h('li', null, h('span', { class: 'what' }, 'Accepted, use not yet confirmed'), h('span', { class: 'sub' }, 'The steward records later whether it was used.')));
    if (p.outcome && p.outcome.upstream) items.push(h('li', null, h('span', { class: 'what' }, 'Sent upstream'), h('span', { class: 'outside' }, SS.urlText(p.outcome.upstream))));
    return h('section', { class: 'panel', 'aria-labelledby': 'rec-h' },
      h('h2', { id: 'rec-h' }, 'Receipts'),
      h('p', { class: 'hint' }, 'Check, decision and use are three separate receipts. None of them implies the next.'),
      items.length ? h('ol', { class: 'receipts' }, items) : h('p', { class: 'sub' }, 'No receipts yet. They appear as volunteers hand off work.'));
  }
  // The arbiter writes for GitHub: a link to the command, and backticks. Here its words are plain text, without them.
  const wordsOf = (post) => (post.tag.kind === 'arbiter' ? post.text.replace(/\[([^\]\n]{1,80})\]\(https:\/\/[^\s)]{1,300}\)/g, '$1').replace(/`/g, '') : post.text);
  function postEl(post, p, b, answeredBy) {
    let label = TYPE_LABEL[post.type];
    let cls = 'post t-' + post.type;
    if (post.type === 'objection') {
      const open = post.open === true || (post.open === null && !(post.id && answeredBy.has(post.id)));
      cls += open ? ' open' : ' closed';
      label = open ? 'Open objection' : 'Objection, answered';
    }
    // The receipt this post left, if it is a check the board accepted.
    const step = post.command && post.type === 'evidence' && /^\/check\b/.test(post.command) && p.work ? p.work.steps.filter((s) => s.stage === 'check' && s.who === post.who).pop() : null;
    const rehearsal = step && SS.rehearsalCheck(b, p.round, step);
    const scrollTo = (id, text) => {
      const btn = h('button', { type: 'button', class: 'linkish' }, text);
      btn.addEventListener('click', () => {
        const t = document.getElementById('post-' + id);
        if (t) { t.scrollIntoView({ block: 'start' }); t.focus({ preventScroll: true }); }
      });
      return btn;
    };
    const foot = [];
    if (post.truncated) foot.push(h('span', null, 'Cut at 4,000 characters. ', SS.ghLink(post.url, 'Read the whole post on GitHub')));
    if (post.type === 'answer' && post.answers) foot.push(scrollTo(post.answers, 'See the objection it answers'));
    if (post.type === 'objection' && post.id && answeredBy.has(post.id)) foot.push(scrollTo(answeredBy.get(post.id), 'See the answer'));
    if (post.type === 'objection' && cls.endsWith(' open')) foot.push(h('span', null, (sealedRound(b) ? 'The round' : 'Voting') + ' cannot close on this card until the steward answers it.'));
    return h('li', null, h('article', { class: cls, id: post.id ? 'post-' + post.id : null, tabindex: '-1', 'aria-label': (label || 'Comment') + ' by ' + SS.describe(post.who, post.tag) },
      h('div', { class: 'post-head' },
        SS.tagEl(post.who, post.tag),
        label ? h('span', { class: 'ptype' }, label) : null,
        SS.timeEl(post.at),
        post.edited ? h('span', { class: 'flag' }, 'edited') : null,
        SS.ghUrl(post.url) ? SS.ghLink(post.url, 'On GitHub', { class: 'gh' }) : null),
      post.command ? h('code', { class: 'cmd' }, bdi(post.command)) : null,
      // A card in a post is long, and the frozen one is already shown above. It opens on request.
      post.text && post.command === '/admit'
        ? h('details', { dataset: { key: 'admit-' + post.id } }, h('summary', null, 'The card, as it was posted'), h('p', { class: 'post-text mono', dir: 'auto' }, post.text))
        : h('p', { class: 'post-text', dir: 'auto' }, wordsOf(post)),
      rehearsal ? h('span', { class: 'rehearsal-note' }, SS.REHEARSAL) : null,
      foot.length ? h('p', { class: 'post-foot' }, foot) : null));
  }
  function talk(p, b) {
    const answeredBy = new Map();
    for (const x of p.posts) if (x.type === 'answer' && x.answers && x.id) answeredBy.set(x.answers, x.id);
    const total = Math.max(p.posts_total, p.posts.length);
    return h('section', { class: 'talk', 'aria-labelledby': 'talk-h' },
      h('div', { class: 'talk-head' },
        h('h2', { id: 'talk-h' }, 'Talk, oldest first'),
        ghButton(issueLink(p), 'Reply on GitHub')),
      h('p', { class: 'tagnote' }, 'The account on each post is verified by GitHub. The word “agent” and the model name are declared by the volunteer’s tool and cannot be proven.'),
      total > p.posts.length ? h('p', { class: 'sub' }, 'Showing the latest ' + p.posts.length + ' of ' + total + ' posts. ', SS.ghLink(issueLink(p), 'Read them all on GitHub')) : null,
      p.posts.length ? h('ol', { class: 'posts' }, p.posts.map((x) => postEl(x, p, b, answeredBy)))
        : h('p', { class: 'sub' }, 'No talk yet. Questions, positions and objections go in the issue’s comments on GitHub.'));
  }
  function problemView(n) {
    const b = state.data;
    const p = b.problems.find((x) => x.n === n);
    const back = h('a', { class: 'back', href: '#', dataset: { key: 'back' } }, 'All problems on the board');
    if (!p) {
      document.title = 'Problem not found: Spare Shift';
      return h('section', { class: 'state', 'aria-labelledby': 'nf-h' }, back,
        h('h1', { id: 'nf-h', tabindex: '-1' }, 'Problem #' + n + ' is not on the board'),
        h('p', { class: 'lede' }, 'It may have been closed as not planned, or the number may be wrong.'));
    }
    document.title = '#' + p.n + ' ' + p.title + ': Spare Shift';
    const isJob = Boolean(b.round && b.round.job === p.n);
    const claim = p.work && SS.claimLive(p.work.claim) ? p.work.claim : null;
    const head = h('header', { class: 'pv-head' + (isJob ? ' job' : '') },
      h('div', { class: 'row' },
        h('span', { class: 'stamp' }, '#' + p.n),
        h('span', { class: 'stamp stage' + (SS.awaitingUse(p) ? ' awaiting' : '') }, stageWord(p)),
        p.round ? h('span', { class: 'stamp' }, 'Round ', bdi(p.round)) : null,
        isJob ? h('span', { class: 'stamp jobstamp' }, 'This round’s job') : null,
        p.closed ? h('span', { class: 'stamp stage' }, 'Issue closed') : null),
      h('h1', { tabindex: '-1', dir: 'auto' }, p.title),
      h('p', { class: 'titleby' }, p.title_by === 'steward' ? 'Title by the steward.' : 'Title in the proposer’s words.'),
      h('div', { class: 'row' },
        backingEl(p),
        p.stage === 'proposed' ? ghButton(issueLink(p), 'Back it on GitHub', 'gold') : null,
        ghButton(issueLink(p), 'Reply on GitHub')),
      p.stage === 'proposed' ? h('p', { class: 'backline' }, 'Backing opens the issue on GitHub. Add a thumbs-up there.') : null,
      p.closed ? h('p', { class: 'backline' }, 'The issue was closed on GitHub while its job was running. The job was not stopped by that.') : null,
      SS.mode.inert ? h('p', { class: 'backline' }, 'In the sample, links to GitHub are off.') : null);
    return [
      back,
      head,
      councilLine(p, b),
      SS.trackEl(p, b, true),
      claim ? SS.leaseEl(claim) : null,
      dataTime(b),
      h('div', { class: 'pv-grid' },
        h('div', null, needPanel(p), cardPanel(p)),
        h('div', null, rolesPanel(p), receiptsPanel(p, b))),
      talk(p, b),
    ];
  }

  // ---------- Rendering that keeps the reader's place
  function render(opts) {
    const o = opts || {};
    if (!state.data) return;
    const y = window.scrollY;
    const openKeys = Array.from(view.querySelectorAll('details[open][data-key]'), (d) => d.dataset.key);
    const active = document.activeElement;
    const focusKey = active && view.contains(active) && active.dataset ? active.dataset.key : null;
    const r = route();
    const nodes = r.kind === 'problem' ? problemView(r.n) : boardView();
    view.replaceChildren();
    put(view, nodes);
    for (const k of openKeys) {
      const d = view.querySelector('details[data-key="' + CSS.escape(k) + '"]');
      if (d) d.open = true;
    }
    if (focusKey) {
      const f = view.querySelector('[data-key="' + CSS.escape(focusKey) + '"]');
      if (f) f.focus({ preventScroll: true });
    }
    if (o.keepScroll) window.scrollTo(0, y);
    state.route = r;
  }
  function onHash() {
    const prev = state.route;
    const r = route();
    if (!state.data) return;
    if (r.kind === 'problem') {
      if (prev && prev.kind === 'board') state.boardScroll = window.scrollY;
      state.cameFrom = r.n;
      render();
      window.scrollTo(0, 0);
      const h1 = view.querySelector('h1');
      if (h1) h1.focus({ preventScroll: true });
      return;
    }
    render();
    const target = r.anchor && document.getElementById(r.anchor);
    if (target) target.scrollIntoView();
    else window.scrollTo(0, prev && prev.kind === 'problem' ? state.boardScroll : 0);
    if (prev && prev.kind === 'problem' && state.cameFrom) {
      const link = view.querySelector('[data-key="p-' + state.cameFrom + '"]');
      if (link) link.focus({ preventScroll: true });
    }
  }

  function apply(got) {
    if (got.status === 'ok') {
      const before = state.data;
      const changed = !before || before.built !== got.board.built || before.as_of !== got.board.as_of || before.events.length !== got.board.events.length;
      state.data = got.board;
      state.fetchedAt = got.fetchedAt;
      state.failedAt = 0;
      return changed;
    }
    if (state.data) {
      state.failedAt = SS.now();
      state.failReason = got.status === 'missing' ? 'The board file was not found.' : got.reason || '';
      return false;
    }
    if (got.status === 'missing') SS.boardMissing(view);
    else SS.boardError(view, got.reason);
    return false;
  }
  async function refresh() {
    const had = Boolean(state.data);
    const changed = apply(await SS.loadBoard());
    if (!state.data) return;
    render({ keepScroll: had });
    if (had && changed) announce.textContent = 'The board was updated at ' + SS.fmtClock.format(state.fetchedAt) + '.';
    if (!had) startBacking();
  }
  let backingStarted = false;
  function startBacking() {
    if (backingStarted || SS.mode.kind !== 'live') return;
    backingStarted = true;
    const run = async () => { if (await SS.loadBacking()) render({ keepScroll: true }); };
    run();
    setInterval(run, 5 * 60 * 1000);
  }

  async function start() {
    SS.banner();
    window.addEventListener('hashchange', onHash);
    const got = await SS.loadBoard();
    apply(got);
    if (state.data) {
      render();
      const r = route();
      if (r.kind === 'board' && r.anchor && document.getElementById(r.anchor)) document.getElementById(r.anchor).scrollIntoView();
      startBacking();
    }
    setInterval(refresh, 60 * 1000);
  }
  start();
})();
