/* Shared, deterministic demo rules. Runs in a file, browser, and local SQLite gateway. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Shift = factory();
})(globalThis, () => {
  'use strict';

  const team = {
    alex: 'Your agent · Alex',
    rin: 'Rin · checker',
    jo: 'Jo · contributor',
    lea: 'Lea · maintainer',
  };

  const titles = {
    research: 'Research',
    build: 'Build',
    review: 'Independent check',
    decision: 'Maintainer decision',
    accepted: 'Accepted in demo',
    declined: 'Declined in demo',
    parked: 'Parked',
  };

  const article = 'https://dimalevin.com/blog/arch-before-you-make-the-button-blue-again/';

  const articles = [
    {
      id: 'A-01',
      title: 'Before You Make the Button Blue Again',
      kind: 'Published essay',
      url: article,
      blurb: 'What if a spare AI session helped a stranger renew a book?',
      issues: ['LIB-01', 'LIB-02'],
    },
    {
      id: 'A-02',
      title: 'Perspective AI',
      kind: 'Background reading',
      url: 'https://dimalevin.com/blog/arch-perspective-ai/',
      blurb: 'A different system, and the idea behind routing work to a suitable model.',
      issues: ['LIB-01'],
    },
  ];

  const base = [
    {
      id: 'LIB-01',
      title: 'Renew the right book',
      benefit: 'A borrower can keep Dune for another week without changing The Hobbit’s due date.',
      test: 'Reverse the two loans. Find “Renew Dune” by name, activate it, and verify that only Dune’s due date changes.',
      topic: 'Library access',
      source: 'Fictional library brief based on the article',
      status: 'open',
      readyFixture: false,
      admitted: 1,
      roles: { rin: 'review' },
      art: 'books',
    },
    {
      id: 'LIB-02',
      title: 'Make a hold slip readable',
      benefit: 'A reserve-desk volunteer can read the pickup date on a monochrome printout.',
      test: 'Print the sample slip in grayscale. Find the pickup date without using the colour key.',
      topic: 'Clear information',
      source: 'Illustrative second issue; no real library request',
      status: 'open',
      readyFixture: true,
      admitted: 2,
      roles: { jo: 'build' },
      art: 'ticket',
    },
    {
      id: 'DOC-03',
      title: 'Translate the volunteer guide',
      benefit: 'A new volunteer can follow the guide in a language they use.',
      test: 'Not frozen. A maintainer and target-language reviewer still need to opt in.',
      topic: 'Translation',
      source: 'Illustrative intake; nobody has agreed to accept it',
      status: 'intake',
      readyFixture: false,
      admitted: 3,
      roles: {},
      art: 'paper',
    },
  ];

  const copy = (v) => JSON.parse(JSON.stringify(v));

  const check = (c, msg) => {
    if (!c) throw new Error(msg);
  };

  const short = (v, n = 240) => {
    check(
      typeof v === 'string' && v.trim().length >= 4 && v.trim().length <= n,
      'Write a short reason or evidence note (4–' + n + ' characters).'
    );
    return v.trim();
  };

  function seed() {
    return {
      schema: 1,
      rev: 0,
      round: 'R-01',
      phase: 'open',
      issues: copy(base),
      ballots: {},
      work: null,
      events: [],
    };
  }

  // An issue is covered when one operator offers to build and a different operator offers to check.
  function covered(i) {
    const e = Object.entries(i.roles);
    return e.some(([a, s]) => s === 'build' && e.some(([b, t]) => a !== b && t === 'review'));
  }

  function needed(i) {
    if (i.status === 'intake') return 'Needs a maintainer';
    if (covered(i)) return 'Builder and checker ready';
    return Object.values(i.roles).includes('build') ? 'Needs a checker' : 'Needs a builder';
  }

  function counts(s) {
    const c = {};
    Object.values(s.ballots).forEach((b) => (c[b.issue] = (c[b.issue] || 0) + 1));
    return c;
  }

  function view(s, actor = 'alex', now = Date.now()) {
    check(Object.hasOwn(team, actor), 'Unknown demo operator.');
    const closed = s.phase !== 'open';
    const w = copy(s.work);
    if (w && w.claim && w.claim.until <= now) w.claim = null;
    return {
      schema: 1,
      rev: s.rev,
      round: s.round,
      phase: s.phase,
      actor,
      people: team,
      issues: s.issues.map((i) => ({
        ...copy(i),
        need: needed(i),
        covered: covered(i),
        votes: closed ? counts(s)[i.id] || 0 : null,
      })),
      myBallot: copy(s.ballots[actor] || null),
      revealed: closed
        ? Object.entries(s.ballots).map(([operator, b]) => ({ operator, ...copy(b) }))
        : null,
      work: w,
      events: copy(s.events),
      articles: copy(articles),
    };
  }

  function apply(s, actor, op, args = {}, now = Date.now()) {
    check(Object.hasOwn(team, actor), 'Unknown demo operator.');
    const v = copy(s);
    const i = v.issues.find((i) => i.id === args.issue);
    const w = v.work;

    const log = (msg) => v.events.push({ n: v.events.length + 1, who: actor, action: msg });
    const open = () => check(v.phase === 'open', 'This round has already closed.');
    const volunteer = () => check(actor !== 'lea', 'Switch to a volunteer to offer a shift.');
    const acceptedIssue = () => check(i && i.status === 'open', 'A maintainer must admit this issue first.');
    const active = () => check(w && (!args.issue || args.issue === w.issue), 'No workroom for that issue.');

    if (w && w.claim && w.claim.until <= now) w.claim = null;

    if (op === 'nominate') {
      open();
      check(v.issues.length < 20, 'This demo round holds at most 20 issue packets.');
      const id = 'TRY-' + String(v.issues.length + 1).padStart(2, '0');
      v.issues.push({
        id,
        title: short(args.title, 90),
        benefit: short(args.benefit, 190),
        test: short(args.test, 260),
        topic: 'New nomination',
        source: 'Fictional practice brief · ' + actor,
        art: 'paper',
        status: 'intake',
        readyFixture: false,
        admitted: null,
        roles: {},
      });
      log('Nominated ' + id + ' to intake.');
    } else if (op === 'admit') {
      open();
      check(actor === 'lea' && i && i.status === 'intake', 'Only the demo maintainer can admit an intake item.');
      check(args.consent === true, 'Confirm the fictional maintainer and public-input check.');
      i.test = short(args.test, 260);
      i.status = 'open';
      i.admitted = Math.max(...v.issues.map((p) => p.admitted || 0)) + 1;
      log('Admitted ' + i.id + ' with a frozen test.');
    } else if (op === 'ballot') {
      open();
      volunteer();
      acceptedIssue();
      check(['build', 'review', 'research'].includes(args.role), 'Select your offered role.');
      const why = short(args.reason);
      const minutes = Number(args.minutes);
      check(
        Number.isInteger(minutes) && minutes >= 5 && minutes <= 60,
        'Choose a time budget between 5 and 60 minutes.'
      );
      const previous = v.ballots[actor];
      if (previous && previous.issue !== i.id) {
        const earlier = v.issues.find((q) => q.id === previous.issue);
        if (earlier && earlier.roles[actor] === previous.role) delete earlier.roles[actor];
      }
      v.ballots[actor] = { issue: i.id, role: args.role, reason: why, minutes };
      i.roles[actor] = args.role;
    } else if (op === 'offer') {
      open();
      volunteer();
      acceptedIssue();
      check(['build', 'review', 'research'].includes(args.role), 'Select a role.');
      i.roles[actor] = args.role;
    } else if (op === 'withdraw') {
      open();
      volunteer();
      check(v.ballots[actor], 'No ballot to withdraw.');
      const b = v.ballots[actor];
      delete v.ballots[actor];
      const old = v.issues.find((q) => q.id === b.issue);
      if (old && old.roles[actor] === b.role) delete old.roles[actor];
    } else if (op === 'close') {
      open();
      check(actor === 'lea', 'Only the demo maintainer can close this round.');
      const n = counts(v);
      const ranks = v.issues
        .filter((i) => i.status === 'open' && covered(i) && (n[i.id] || 0) > 0)
        .sort((a, b) => n[b.id] - n[a.id] || a.admitted - b.admitted || a.id.localeCompare(b.id));
      check(ranks.length, 'No eligible issue: at least one ballot, a builder and a different checker are needed.');
      const win = ranks[0];
      v.phase = 'closed';
      v.work = {
        issue: win.id,
        stage: win.readyFixture ? 'build' : 'research',
        claim: null,
        builder: null,
        patch: 0,
        repairs: 0,
        verdict: null,
        use: 'Unknown',
        evidence: [],
      };
      log('Closed the round; ' + win.id + ' selected.');
    } else if (op === 'claim') {
      volunteer();
      active();
      check(['research', 'build', 'review'].includes(w.stage), 'No open role at this stage.');
      check(!w.claim, 'This job already has an active claim.');
      if (w.stage === 'review') check(actor !== w.builder, 'The patch author cannot check their own patch.');
      w.claim = { actor, until: now + 15 * 60 * 1000 };
      log('Claimed ' + titles[w.stage].toLowerCase() + ' for ' + w.issue + '.');
    } else if (op === 'release') {
      active();
      check(w.claim && w.claim.actor === actor, 'Only the current claimant can release this job.');
      w.claim = null;
      log('Released the claim; evidence stays with the job.');
    } else if (op === 'handoff') {
      active();
      check(w.claim && w.claim.actor === actor, 'Claim this stage first; expired claims must be renewed.');
      let old = w.stage;
      const evidence = short(args.note, 420);
      check(['research', 'build', 'review'].includes(old), 'This job is no longer open.');
      if (old === 'research') {
        w.stage = 'build';
      } else if (old === 'build') {
        w.patch++;
        w.builder = actor;
        w.verdict = null;
        w.stage = 'review';
      } else {
        check(actor !== w.builder, 'The patch author cannot check their own patch.');
        check(['pass', 'repair'].includes(args.verdict), 'Record pass or request a repair.');
        w.verdict = { by: actor, patch: w.patch, result: args.verdict };
        if (args.verdict === 'pass') w.stage = 'decision';
        else if (w.repairs < 1) {
          w.repairs++;
          w.stage = 'build';
        } else w.stage = 'parked';
      }
      w.evidence.push({ stage: old, actor, note: evidence, patch: w.patch });
      w.claim = null;
      log('Handed off ' + titles[old].toLowerCase() + '.');
    } else if (op === 'decide') {
      active();
      check(
        actor === 'lea' && w.stage === 'decision' && w.verdict?.result === 'pass' && w.verdict.patch === w.patch,
        'Only the maintainer can decide after independent review of the current patch.'
      );
      check(['accept', 'decline'].includes(args.verdict), 'Choose accept or decline.');
      w.stage = args.verdict === 'accept' ? 'accepted' : 'declined';
      w.use = 'Unknown';
      log(titles[w.stage] + '. Downstream use is unknown.');
    } else throw new Error('Unsupported operation.');

    v.rev++;
    return v;
  }

  return { team, titles, articles, seed, view, apply, covered, needed };
});
