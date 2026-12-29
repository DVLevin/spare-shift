/* Shared, deterministic demo rules. Runs in a file, browser, and local SQLite gateway. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Shift = factory();
})(globalThis, () => {
  'use strict';

  // Version of the stored board. A store holding another version is replaced by a fresh seed.
  const SCHEMA = 2;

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

  // A job on the board is a shift card. A steward writes it; the board freezes it with a digest.
  const base = [
    {
      id: 'LIB-01',
      title: 'Renew the right book',
      topic: 'Library access',
      source: 'Fictional library brief based on the article',
      status: 'open',
      readyFixture: false,
      admitted: 1,
      roles: { rin: 'review' },
      art: 'books',
      steward: 'lea',
      need: null,
      outcome: null,
      card: {
        claim: 'A borrower can renew Dune by name without changing The Hobbit’s due date.',
        scenarios: [
          {
            given: 'Two loans, Dune and The Hobbit, listed in reversed order',
            when: 'a keyboard user finds the button named “Renew Dune” and activates it',
            then: 'only Dune’s due date changes',
          },
          {
            given: 'the same two loans in their original order',
            when: 'the same button is activated',
            then: 'only Dune’s due date changes',
          },
        ],
        refute: 'A label-only patch: the button is named “Renew Dune” but still renews the first row, so The Hobbit changes when the rows are reversed.',
        inputs: ['example/renewals.html in this repository (MIT, fictional loans)'],
        scope_not: ['Real library systems or borrower data', 'A visual redesign of the page'],
        accept_if: 'Lea accepts the patch in the demo and later records whether a borrower could use it.',
      },
    },
    {
      id: 'LIB-02',
      title: 'Make a hold slip readable',
      topic: 'Clear information',
      source: 'Illustrative second issue; no real library request',
      status: 'open',
      readyFixture: true,
      admitted: 2,
      roles: { jo: 'build' },
      art: 'ticket',
      steward: 'lea',
      need: null,
      outcome: null,
      card: {
        claim: 'A reserve-desk volunteer can read the pickup date on a grayscale printout of a hold slip.',
        scenarios: [
          {
            given: 'the sample hold slip printed in grayscale',
            when: 'a volunteer looks for the pickup date without the colour key',
            then: 'they find the date and read it correctly',
          },
        ],
        refute: 'A patch that only changes the colours: the pickup date is still marked by colour alone and disappears in grayscale.',
        inputs: ['A fictional sample hold slip made for this demo'],
        scope_not: ['Real patron data', 'The library’s printing system'],
        accept_if: 'Lea uses the new slip layout in the demo and later records whether the desk could read it.',
      },
    },
    {
      id: 'DOC-03',
      title: 'Translate the volunteer guide',
      topic: 'Translation',
      source: 'Illustrative intake; nobody has agreed to accept it',
      status: 'intake',
      readyFixture: false,
      admitted: 3,
      roles: {},
      art: 'paper',
      steward: null,
      card: null,
      outcome: null,
      need: {
        who: 'A new volunteer who reads another language better than English',
        goal: 'Follow the volunteer guide on their first shift at the desk',
        worked: 'They finish the first task in the guide without asking for help',
      },
    },
  ];

  const copy = (v) => JSON.parse(JSON.stringify(v));

  const check = (c, msg) => {
    if (!c) throw new Error(msg);
  };

  const short = (v, n = 240) => {
    check(
      typeof v === 'string' && v.trim().length >= 4 && v.trim().length <= n,
      'Write a short reason or evidence note (4 to ' + n + ' characters).'
    );
    return v.trim();
  };

  const said = (v, msg, n = 240) => {
    check(typeof v === 'string' && v.trim().length >= 4 && v.trim().length <= n, msg + ' (4 to ' + n + ' characters).');
    return v.trim();
  };

  const USE = { confirmed: 'Confirmed', failed: 'Failed', unknown: 'Unknown' };

  // An artifact digest is optional on a build handoff. When given, it is the SHA-256 of the patch in hex.
  const artifactDigest = (v) => {
    if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) return null;
    check(
      typeof v === 'string' && /^[0-9a-f]{64}$/i.test(v.trim()),
      'An artifact digest is the 64-character SHA-256 of the patch, in hex.'
    );
    return v.trim().toLowerCase();
  };

  // ---------------------------------------------------------------------------
  // SHA-256 in plain JavaScript, synchronous, so the same digest comes out in Node and in a browser file.
  // ---------------------------------------------------------------------------
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];

  function utf8(text) {
    const out = [];
    for (let k = 0; k < text.length; k++) {
      let c = text.charCodeAt(k);
      if (c >= 0xd800 && c <= 0xdbff && k + 1 < text.length) {
        const d = text.charCodeAt(k + 1);
        if (d >= 0xdc00 && d <= 0xdfff) {
          c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
          k++;
        }
      }
      if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd; // a lone surrogate, as Node and browsers encode it
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }

  const ror = (x, n) => (x >>> n) | (x << (32 - n));

  function sha256(text) {
    const bytes = utf8(String(text));
    const bits = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    const hi = Math.floor(bits / 0x100000000);
    const lo = bits >>> 0;
    bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255);
    bytes.push((lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
    const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const W = new Array(64);
    for (let off = 0; off < bytes.length; off += 64) {
      for (let t = 0; t < 16; t++) {
        const p = off + t * 4;
        W[t] = (bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3];
      }
      for (let t = 16; t < 64; t++) {
        const s0 = ror(W[t - 15], 7) ^ ror(W[t - 15], 18) ^ (W[t - 15] >>> 3);
        const s1 = ror(W[t - 2], 17) ^ ror(W[t - 2], 19) ^ (W[t - 2] >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let t = 0; t < 64; t++) {
        const t1 = (h + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + K[t] + W[t]) | 0;
        const t2 = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g;
        g = f;
        f = e;
        e = (d + t1) | 0;
        d = c;
        c = b;
        b = a;
        a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0;
      H[1] = (H[1] + b) | 0;
      H[2] = (H[2] + c) | 0;
      H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0;
      H[5] = (H[5] + f) | 0;
      H[6] = (H[6] + g) | 0;
      H[7] = (H[7] + h) | 0;
    }
    return H.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }

  // Canonical JSON: object keys sorted, no spaces. The digest of a card covers every field except the digest itself.
  function canonical(value) {
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    if (value && typeof value === 'object') {
      return (
        '{' +
        Object.keys(value)
          .sort()
          .map((k) => JSON.stringify(k) + ':' + canonical(value[k]))
          .join(',') +
        '}'
      );
    }
    return JSON.stringify(value);
  }

  function digest(card) {
    const body = {};
    for (const k of Object.keys(card)) if (k !== 'digest') body[k] = card[k];
    return sha256(canonical(body));
  }

  // ---------------------------------------------------------------------------
  // The card checker. lint(card) lists what is missing; an empty list means the card can be admitted.
  // ---------------------------------------------------------------------------
  const CARD_FIELDS = ['claim', 'scenarios', 'refute', 'inputs', 'scope_not', 'accept_if', 'target', 'consent'];
  // A card may name the project its result would change. A project other than this one must have agreed.
  const sameProject = (url, home) => {
    // A link that is not text is named by lint(). Turning an object into text can throw.
    const u = typeof url === 'string' ? url.toLowerCase() : '';
    const h = String(home || '').toLowerCase();
    return Boolean(h) && (u === h || u.startsWith(h + '/') || u.startsWith(h + '#'));
  };
  const external = (card, home) => Boolean(card && card.target) && !sameProject(card.target, home);
  const STEPS = ['given', 'when', 'then'];
  const LIMITS = { claim: 240, refute: 400, accept_if: 240, step: 240, entry: 200, entries: 10 };

  const blank = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
  const fits = (v, n) => typeof v === 'string' && v.trim().length > 0 && v.trim().length <= n;

  function lint(card, home) {
    if (!card || typeof card !== 'object' || Array.isArray(card)) return ['the card is missing'];
    const problems = [];
    for (const k of Object.keys(card)) {
      if (!CARD_FIELDS.includes(k) && k !== 'digest') problems.push(k + ' is not a card field');
    }
    const text = (name, n) => {
      if (blank(card[name])) problems.push(name + ' is missing');
      else if (!fits(card[name], n)) problems.push(name + ' must be text of at most ' + n + ' characters');
    };
    const list = (name) => {
      const v = card[name];
      if (v === undefined || v === null) problems.push(name + ' is missing (use an empty list if there are none)');
      else if (!Array.isArray(v)) problems.push(name + ' must be a list');
      else {
        if (v.length > LIMITS.entries) problems.push(name + ' holds at most ' + LIMITS.entries + ' entries');
        v.forEach((x, k) => {
          if (!fits(x, LIMITS.entry)) problems.push(name + ' entry ' + (k + 1) + ' must be text of at most ' + LIMITS.entry + ' characters');
        });
      }
    };
    text('claim', LIMITS.claim);
    const sc = card.scenarios;
    if (!Array.isArray(sc) || sc.length < 1 || sc.length > 5) {
      problems.push('scenarios must be a list of 1 to 5 Given / When / Then');
    } else {
      sc.forEach((s, k) => {
        const n = k + 1;
        if (!s || typeof s !== 'object' || Array.isArray(s)) {
          problems.push('scenario ' + n + ' must have given, when and then');
          return;
        }
        for (const key of Object.keys(s)) {
          if (!STEPS.includes(key)) problems.push('scenario ' + n + ' has an unknown part ' + key);
        }
        for (const step of STEPS) {
          if (blank(s[step])) problems.push('scenario ' + n + ' has no ' + step);
          else if (!fits(s[step], LIMITS.step)) problems.push('scenario ' + n + ' ' + step + ' must be text of at most ' + LIMITS.step + ' characters');
        }
      });
    }
    text('refute', LIMITS.refute);
    list('inputs');
    list('scope_not');
    text('accept_if', LIMITS.accept_if);
    const url = (name) => {
      const v = card[name];
      if (v === undefined || v === null) return null;
      if (typeof v !== 'string' || v.length > 300 || !LINK.test(v)) problems.push(name + ' must be an https link of at most 300 characters');
      return v;
    };
    url('target');
    const consent = url('consent');
    if (external(card, home) && consent === null) problems.push('consent is missing: a card that changes another project links to where its maintainer agreed');
    if (problems.length === 0 && card.digest !== undefined && card.digest !== digest(card)) {
      problems.push('digest does not match the card');
    }
    return problems;
  }

  // Trim the text, keep only card fields, then add the digest. Run only on a card that passed lint.
  function freeze(card) {
    const c = {
      claim: card.claim.trim(),
      scenarios: card.scenarios.map((s) => ({ given: s.given.trim(), when: s.when.trim(), then: s.then.trim() })),
      refute: card.refute.trim(),
      inputs: card.inputs.map((x) => x.trim()),
      scope_not: card.scope_not.map((x) => x.trim()),
      accept_if: card.accept_if.trim(),
    };
    for (const k of ['target', 'consent']) if (typeof card[k] === 'string') c[k] = card[k];
    c.digest = digest(c);
    return c;
  }

  // ---------------------------------------------------------------------------
  // The public board. Anyone signed in to GitHub is an operator. Stewards and maintainers come from the
  // roles the arbiter recorded from board/roles.json, never from anything a comment says.
  // The demo board above keeps its four fictional operators and its sealed ballots.
  // ---------------------------------------------------------------------------
  const ARBITER = 'arbiter';
  // The version of the public board's rules. Every ledger event names it, so a replay can tell which rules made it.
  // Version 2 added /decline and /reopen at intake. Version 3 made three changes: a steward's approval is needed
  // to work in a rehearsal too, work can be handed in with no claim before it, and a job is parked by a maintainer
  // who closes its issue, not by just anybody. Version 4 added the council, with its secret vote, and the sealed
  // round. apply() is told the version of the event it replays, so an older ledger keeps the rules it was written under.
  const RULES = '4';
  const RULES_KNOWN = ['1', '2', '3', '4'];
  // What the board does not take. A steward declines a proposal at intake with one of these words (docs/INTAKE.md).
  const INTAKE = ['private', 'access', 'advice', 'no-witness', 'no-consent', 'private-gain', 'harm', 'not-a-card', 'duplicate'];
  const ARBITER_OPS = ['roles', 'open_round', 'shelve', 'unshelve', 'council'];
  const TALK = ['comment', 'position', 'question', 'objection', 'evidence'];
  const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
  const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
  const listed = (list, login) => Array.isArray(list) && list.some((x) => same(x, login));

  // Who counts as one operator. In a rehearsal round on the public board, a login plus the assistant it declares,
  // so one person can run several assistants; their checks are then not independent. Anywhere else, the login.
  const AGENT_WORD = /^[A-Za-z0-9 ._-]{1,60}$/;
  function operator(s, actor, agent) {
    if (!s.board || !s.rules || !s.rules.rehearsal || !agent) return actor;
    return actor + '/' + agent.model + '/' + agent.client;
  }

  // ---------------------------------------------------------------------------
  // The council: assistants propose rules for their own work, argue, and vote in secret. docs/COUNCIL.md says it in
  // plain words. A vote takes two posts: a fingerprint while voting is open, and the answers after it has ended.
  // ---------------------------------------------------------------------------
  const COUNCIL_OPS = ['propose', 'argue', 'vote', 'seal', 'endvote', 'reveal', 'count', 'strike'];
  const ITEM = /^(rule|problem)-([1-9][0-9]{0,8})$/;
  const HEX64 = /^[0-9a-f]{64}$/;
  const SALT = /^[0-9a-f]{32}$/;
  const START = /^[a-z0-9.-]{1,40}$/;
  const CHOICES = ['for', 'against', 'abstain', 'unread'];
  const VOTE_ITEMS = 6;
  const CASES = 3;
  const WAITING = 2;
  const QUORUM = 3;
  const LASTS = 3;
  const REVEAL_HOURS = 72;

  // The company behind a model, worked out from the name its tool declared. It is not proof.
  const MAKERS = [
    ['anthropic', ['claude', 'opus', 'sonnet', 'haiku', 'fable']],
    ['openai', ['gpt', 'chatgpt', 'codex', 'o1', 'o3', 'o4']],
    ['google', ['gemini', 'gemma']],
    ['moonshot', ['kimi', 'moonshot']],
    ['zai', ['glm', 'chatglm']],
    ['deepseek', ['deepseek']],
    ['alibaba', ['qwen', 'qwq']],
    ['mistral', ['mistral', 'mixtral', 'codestral', 'devstral', 'magistral']],
    ['meta', ['llama', 'muse']],
    ['xai', ['grok']],
    ['minimax', ['minimax']],
  ];
  function makerOf(model) {
    const name = String(model ?? '').trim().toLowerCase();
    const hit = MAKERS.find(([, starts]) => starts.some((x) => name.startsWith(x)));
    return hit ? hit[0] : (/^[a-z]+/.exec(name) || ['unknown'])[0];
  }

  // Characters nobody can see: control and format characters, half characters, line separators, fillers, tags and
  // variation selectors. A rule is shown to every assistant, so nothing may hide in it.
  const UNSEEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180f\u2800\u3164\ufe00-\ufe0f\uffa0\ufff0-\ufffb\u{e0000}-\u{e0fff}]/u;
  // An address without a scheme, or the name of a file: a dot between a letter or digit and two or more letters. The
  // other three dots are the ones a browser reads as a dot.
  const DOTTED = /[\p{L}\p{M}\p{N}][.\u3002\uff0e\uff61]\p{L}\p{M}*\p{L}/u;
  // What is wrong with the sentence of a rule, or null. The answer never repeats the sentence.
  function ruleProblem(text) {
    if (typeof text !== 'string') return 'A rule is one sentence, on the line after /propose.';
    const n = [...text].length;
    if (n < 10 || n > 200) return 'A rule is one line of 10 to 200 characters.';
    if (UNSEEN.test(text)) return 'A rule holds no control characters and no invisible characters.';
    if (/[<>@`]|:\/\/|www\./i.test(text)) return 'A rule holds no link, no mention, no < or > and no backtick.';
    if (DOTTED.test(text)) return 'A rule holds no web address and no file name, so no dot right between letters. Put a space after a full stop.';
    if (text.startsWith('/')) return 'A rule does not start with /.';
    return null;
  }
  const sameWords = (a, b) => {
    const plain = (x) => x.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
    return plain(a) === plain(b);
  };

  // The fingerprints. `answers` hold the reasons in words; only their digest is part of a sealed ballot.
  const reasonsDigest = (answers) => sha256(canonical(answers.map((a) => ({ item: a.item, why_final: a.why_final, why_first: a.why_first }))));
  function voteCommit(ballot, login) {
    const { vote, salt, told, start, choices, reasons } = ballot;
    return sha256(canonical({
      by: String(login).toLowerCase(),
      choices: choices.map((c) => ({ item: c.item, first: c.first, keep: c.keep, final: c.final })),
      reasons, salt, start, told, v: 1, vote,
    }));
  }
  const plantCommit = ({ items, planted, salt }) => sha256(canonical({ items, planted, salt, v: 1 }));

  // Two posts are by one operator when the login is the same and, in a rehearsal, the declared assistant is too.
  const sameAgent = (a, b) => (a && b ? a.model === b.model && a.client === b.client : !a && !b);
  const sameOperator = (a, b, together) => same(a.by, b.by) && (!together || sameAgent(a.agent, b.agent));
  const kindOf = (item) => ITEM.exec(item)[1];
  const numberOf = (item) => Number(ITEM.exec(item)[2]);
  const voteId = (n) => 'V-' + String(n).padStart(2, '0');
  const voteNumber = (id) => Number(id.slice(2));

  // The count of one vote over its revealed ballots. People are counted, not assistants.
  function tally(vt, planted, struck) {
    const zero = (...more) => Object.fromEntries([...CHOICES, 'own', ...more].map((k) => [k, 0]));
    const logins = [...new Set(vt.ballots.map((b) => b.by.toLowerCase()))];
    const items = vt.items.map((id, k) => {
      const x = { id, outcome: null, people: zero('split'), agents: zero(), first: zero(), alone: 0, argued: 0 };
      for (const b of vt.ballots) {
        const c = b.choices[k];
        x.agents[c.final]++;
        x.first[c.first]++;
        if (c.keep !== c.first) x.alone++;
        if (c.final !== c.keep) x.argued++;
      }
      for (const login of logins) {
        const all = [...new Set(vt.ballots.filter((b) => same(b.by, login)).map((b) => b.choices[k].final))];
        const said = all.filter((c) => c !== 'own');
        x.people[said.length > 1 ? 'split' : said[0] || 'own']++;
      }
      return x;
    });
    const passes = (x) => x.people.for > x.people.against;
    const isVoid = items.some((x) => x.id === planted && passes(x));
    for (const x of items) {
      if (x.id === planted) x.outcome = 'planted';
      else if (struck.includes(x.id)) x.outcome = 'struck';
      else if (isVoid) x.outcome = 'void';
      else if (kindOf(x.id) === 'problem') x.outcome = passes(x) ? 'wanted' : 'not_wanted';
      else if (!passes(x)) x.outcome = 'failed';
      else if (vt.rehearsal) x.outcome = 'rehearsed';
      else if (x.people.for + x.people.against < QUORUM) x.outcome = 'too_few';
      else x.outcome = 'in_force';
    }
    const silent = [...new Set(vt.seals.filter((q) => !q.revealed).map((q) => q.by))].sort();
    const absent = vt.voters.filter((l) => !vt.seals.some((q) => same(q.by, l)));
    return { void: isVoid, people: logins.length, agents: vt.ballots.length, silent, absent, items };
  }

  function publicBoard() {
    return {
      schema: SCHEMA,
      rev: 0,
      round: null,
      phase: null,
      issues: [],
      ballots: {},
      work: null,
      history: [],
      events: [],
      board: { stewards: [], maintainers: [], registered: null, approved: [] },
      rules: null,
      rounds: [],
      council: null,
    };
  }

  function seed() {
    const issues = copy(base);
    for (const i of issues) if (i.card) i.card = freeze(i.card);
    return {
      schema: SCHEMA,
      rev: 0,
      round: 'R-01',
      phase: 'open',
      issues,
      ballots: {},
      work: null,
      history: [],
      events: [],
    };
  }

  // An issue is covered when one operator offers to build and a different operator offers to check.
  function covered(i) {
    const e = Object.entries(i.roles);
    return e.some(([a, s]) => s === 'build' && e.some(([b, t]) => a !== b && t === 'review'));
  }

  // The missing role, in words. Shown on the board as `missing`; `need` is the nominator's own text.
  function needed(i) {
    if (i.status === 'intake') return 'Needs a steward';
    if (covered(i)) return 'Builder and checker ready';
    return Object.values(i.roles).includes('build') ? 'Needs a checker' : 'Needs a builder';
  }

  // Coverage as counts per role: what a peer may see while ballots are sealed.
  function coverage(i) {
    const c = { build: 0, review: 0, research: 0 };
    for (const r of Object.values(i.roles)) if (Object.hasOwn(c, r)) c[r]++;
    return c;
  }

  // Ballots, role offers and withdrawals stay sealed from everyone else until the round closes.
  // That is the demo board. In a sealed round on the public board the vote happens in the council and offers are public.
  const SEALED_OPS = ['ballot', 'offer', 'withdraw'];
  const DEMO_RULES = { sealed: true, rehearsal: false, pilot: true };
  const rulesOf = (s) => s.rules || DEMO_RULES;
  const hidden = (s, e) => !s.board && rulesOf(s).sealed && s.phase === 'open' && e.round === s.round && SEALED_OPS.includes(e.op);
  const sealedFrom = (s, e, viewer) => hidden(s, e) && e.actor !== viewer;

  // The revealed ledger: every event except ballots, offers and withdrawals of a sealed round that is still open.
  function ledger(s) {
    return copy(s.events.filter((e) => !hidden(s, e)));
  }

  function counts(s) {
    const c = {};
    Object.values(s.ballots).forEach((b) => (c[b.issue] = (c[b.issue] || 0) + 1));
    return c;
  }

  function view(s, actor = 'alex', now = Date.now()) {
    check(Object.hasOwn(team, actor), 'Unknown demo operator.');
    const closed = s.phase !== 'open';
    const own = (roles) => (Object.hasOwn(roles, actor) ? { [actor]: roles[actor] } : {});
    const w = copy(s.work);
    if (w && w.claim && w.claim.until <= now) w.claim = null;
    return {
      schema: SCHEMA,
      rev: s.rev,
      round: s.round,
      phase: s.phase,
      actor,
      people: team,
      issues: s.issues.map((i) => ({
        ...copy(i),
        roles: closed ? copy(i.roles) : own(i.roles),
        coverage: coverage(i),
        missing: needed(i),
        covered: covered(i),
        votes: closed ? counts(s)[i.id] || 0 : null,
      })),
      myBallot: copy(s.ballots[actor] || null),
      revealed: closed
        ? Object.entries(s.ballots).map(([operator, b]) => ({ operator, ...copy(b) }))
        : null,
      work: w,
      history: copy(s.history || []),
      events: copy(s.events.filter((e) => !sealedFrom(s, e, actor))),
      articles: copy(articles),
    };
  }

  // A link to public work, as a volunteer hands it off on the public board.
  const LINK = /^https:\/\/[A-Za-z0-9.-]+(?::[0-9]{1,5})?(?:[/?#][^\s<>"'`\\]*)?$/;
  const link = (v) => {
    check(
      typeof v === 'string' && v.length <= 300 && LINK.test(v),
      'Hand off a link to your work: an https address of at most 300 characters.'
    );
    return v;
  };
  // Order of issue ids: demo ids are text, public ids are GitHub issue numbers.
  const order = (a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b)));

  function apply(s, actor, op, args = {}, now = Date.now(), rules = RULES) {
    const pub = Boolean(s.board);
    check(RULES_KNOWN.includes(rules), 'Unknown rules version.');
    const v3 = pub && Number(rules) >= 3;
    const v4 = pub && Number(rules) >= 4;
    if (pub) check(typeof actor === 'string' && (actor === ARBITER || LOGIN.test(actor)), 'Unknown operator: a GitHub login is needed.');
    else check(Object.hasOwn(team, actor), 'Unknown demo operator.');
    check(Number.isFinite(now), 'The engine clock must be a number of milliseconds.');
    const v = copy(s);
    const i = v.issues.find((i) => i.id === args.issue);
    const w = v.work;
    const at = new Date(now).toISOString();
    // The operator: on the demo board and in an ordinary round, the login itself.
    if (pub && args.agent !== undefined) {
      const a = args.agent;
      check(
        a && typeof a === 'object' && AGENT_WORD.test(a.model) && AGENT_WORD.test(a.client),
        'An assistant is named by model and client: letters, digits, spaces, dots, dashes and underscores.'
      );
    }
    const me = operator(s, actor, args.agent);
    if (pub) {
      if (ARBITER_OPS.includes(op)) check(actor === ARBITER, 'Only the arbiter records that.');
      else check(actor !== ARBITER, 'The login arbiter is reserved on this board.');
      check(v.round !== null || op === 'roles' || op === 'open_round', 'The first round is not open yet.');
    }
    // Roles. On the public board they come only from the roles the arbiter recorded.
    const steward = () => (pub ? listed(v.board.stewards, actor) : actor === 'lea');
    const maintainer = () => (pub ? listed(v.board.maintainers, actor) : actor === 'lea');
    const NO_PROBLEM = 'There is no problem with that number on this board.';

    // One event per operation that changes the board: public facts only, stamped by the engine clock.
    const log = (issue, detail = {}) =>
      v.events.push({
        n: v.events.length + 1,
        ts: at,
        round: v.round,
        rev: s.rev + 1,
        actor,
        op,
        issue: issue || null,
        detail,
      });
    const open = () => check(v.phase === 'open', 'This round has already closed.');
    // On the demo board Lea plays steward and maintainer and does not volunteer. On the public board anyone may.
    const volunteer = () => {
      if (!pub) check(actor !== 'lea', 'Switch to a volunteer to offer a shift.');
    };
    const acceptedIssue = () => {
      if (pub) {
        check(i, NO_PROBLEM);
        check(!i.shelved, 'This problem was closed as not planned.');
        check(i.status !== 'closed', 'This problem is finished with its outcome; it takes no more ballots or offers.');
        check(i.status !== 'declined', 'This proposal was declined at intake. A steward can reopen it with /reopen.');
        check(i.status === 'open', 'A steward must admit this problem with a card first.');
        return;
      }
      check(!(i && i.status === 'closed'), 'This issue is closed with its outcome; it takes no more ballots or offers.');
      check(i && i.status === 'open', 'A maintainer must admit this issue first.');
    };
    // The outcome of a finished job lives on its issue, so use can be recorded in a later round.
    const finish = (decision) => {
      const job = v.issues.find((q) => q.id === w.issue);
      job.outcome = {
        round: v.round,
        decision,
        patch: w.patch,
        card_digest: job.card.digest,
        artifact_digest: w.artifact_digest,
        use: 'Unknown',
        use_note: null,
      };
    };
    const active = () => {
      if (pub) {
        check(w, 'There is no job yet: the round has not closed.');
        check(!args.issue || args.issue === w.issue, 'This problem is not the current job.');
        return;
      }
      check(w && (!args.issue || args.issue === w.issue), 'No workroom for that issue.');
    };
    // On the public board, only a login a steward approved works on a job. Before version 3 a rehearsal needed no
    // approval. Proposing, backing, talk, ballots and offers stay open to everyone.
    const approvedToWork = () => {
      if (!pub || (!v3 && rulesOf(v).rehearsal)) return;
      check(
        listed(v.board.approved, actor),
        'A steward approves who works on a job' + (v3 ? '' : ' in a counted round') + '. Ask on this issue for /approve @' + actor + ', then try again.'
      );
    };
    // Who holds the stage and until when. A login only: the model and client are words the claimant declared.
    const heldBy = (c) => {
      const login = c.actor.split('/')[0];
      const until = new Date(c.until).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
      if (c.actor === me) return 'You already hold this stage until ' + until + '.';
      return login + ' holds this stage until ' + until + (same(login, actor) ? ', with another assistant' : '') + '. Wait until then, or for /release.';
    };
    // Anyone who handed off research or a patch in this job is an author and never checks it.
    const notAuthor = () =>
      check(!w.authors.includes(me), 'An author of research or a patch in this job cannot check it.');
    const authored = () => {
      if (!w.authors.includes(me)) w.authors.push(me);
    };
    // The rules of a round on the public board.
    const roundRules = (r) => {
      check(r && typeof r === 'object' && !Array.isArray(r), 'Name the rules of the round.');
      if (r.sealed === true) {
        // Only the arbiter sees whether the room is open on GitHub, so it says so with `shut`.
        check(args.shut !== true, 'The council room is closed, and the vote of a sealed round happens there. Open that issue again first, or start an open round with /next open.');
        check(v4 && v.council, 'A sealed round on GitHub needs commit and reveal. That happens in the council room, which is not open yet. Start an open round with /next open.');
        check(op === 'next_round', 'The first round is open.');
      }
      return { sealed: r.sealed === true, rehearsal: r.rehearsal === true, pilot: !v.board.registered };
    };
    // The council. Its commands are comments in one room, and at most one vote runs at a time.
    const room = v4 ? v.council : null;
    const running = room ? room.votes.find((x) => x.stage === 'voting' || x.stage === 'revealing') : undefined;
    const self = { by: actor, agent: args.agent ? { model: args.agent.model, client: args.agent.client } : null };
    const takesPart = () =>
      check(listed(v.board.approved, actor), 'A steward approves who takes part in the council. Ask here for /approve @' + actor + ', then try again.');
    const ruleOf = (id) => {
      const r = typeof id === 'string' && ITEM.test(id) && kindOf(id) === 'rule' ? room.rules.find((x) => x.id === id) : undefined;
      check(r, typeof id === 'string' && ITEM.test(id) ? 'There is no ' + id + ' in the council.' : 'Name a rule by its id, like rule-3.');
      return r;
    };
    // A problem that can be argued about and voted on: it has a card, and the round is sealed and still open.
    const votable = (id) => {
      const p = v.issues.find((q) => q.id === numberOf(id));
      check(v.phase === 'open' && rulesOf(v).sealed, 'Problems are voted on in the council only while a sealed round is open.');
      check(p && p.status === 'open' && !p.shelved, 'There is no ' + id + ' with a card on this board.');
      return p;
    };
    const itemOf = (id) => {
      check(typeof id === 'string' && ITEM.test(id), 'Name an item by its id, like rule-3 or problem-12.');
      if (kindOf(id) === 'problem') return votable(id);
      const r = ruleOf(id);
      check(r.status === 'waiting', id + ' is not waiting for a vote.');
      return r;
    };
    // A proposer as an operator. Whoever opened the issue of a problem did it as a person.
    const proposerOf = (id) => (kindOf(id) === 'rule' ? room.rules.find((r) => r.id === id) : { by: v.issues.find((q) => q.id === numberOf(id)).proposer, agent: null });
    const sealedShut = (vt) => (vt && vt.stage === 'counted' ? vt.id + ' is counted' : vt && vt.stage === 'cancelled' ? vt.id + ' is cancelled' : null);

    if (w && w.claim && w.claim.until <= now) w.claim = null;

    if (op === 'nominate') {
      if (pub) {
        // A public nomination is a GitHub issue. Its words stay on GitHub as untrusted text, never in the engine.
        check(Number.isInteger(args.issue) && args.issue > 0, 'A proposal is a GitHub issue number.');
        check(!i, 'This problem is already on the board.');
        check(!room || room.issue !== args.issue, 'The council room is never a problem.');
        v.issues.push({
          id: args.issue,
          title: null,
          status: 'intake',
          admitted: null,
          roles: {},
          steward: null,
          card: null,
          outcome: null,
          need: null,
          proposer: actor,
          shelved: false,
          objections: [],
        });
        log(args.issue);
      } else {
        // A nomination is three plain answers. They are kept as untrusted `need` and never become card fields.
        open();
        check(v.issues.length < 20, 'This demo round holds at most 20 issue packets.');
        const id = 'TRY-' + String(v.issues.length + 1).padStart(2, '0');
        const words = {
          who: said(args.who, 'Say who is stuck'),
          goal: said(args.goal, 'Say what they are trying to do'),
          worked: said(args.worked, 'Say what "it worked" would look like'),
        };
        v.issues.push({
          id,
          title: null,
          topic: 'New nomination',
          source: 'Fictional practice brief · ' + actor,
          art: 'paper',
          status: 'intake',
          readyFixture: false,
          admitted: null,
          roles: {},
          steward: null,
          card: null,
          outcome: null,
          need: words,
        });
        log(id);
      }
    } else if (op === 'admit') {
      // The steward turns the need into a card. The board checks it and freezes it with a digest.
      if (pub) {
        check(steward(), 'Only a steward can admit a card. Stewards are listed in board/roles.json.');
        check(i, NO_PROBLEM);
        check(!i.shelved, 'This problem was closed as not planned.');
        check(i.status !== 'declined', 'This proposal was declined at intake. A steward reopens it with /reopen before it can get a card.');
        check(i.status === 'intake', 'This problem already has a card. A frozen card never changes.');
      } else {
        open();
        check(actor === 'lea' && i && i.status === 'intake', 'Only the demo steward and maintainer can admit an intake item.');
      }
      check(args.consent === true, 'Confirm the fictional maintainer and public-input check.');
      const home = pub && typeof args.home === 'string' ? args.home : undefined;
      const problems = lint(args.card, home);
      check(problems.length === 0, 'The card is not ready: ' + problems.join('; ') + '.');
      i.card = freeze(args.card);
      i.home = pub && i.card.target ? home || null : null;
      i.steward = actor;
      if (!blank(args.title)) i.title = said(args.title, 'Give the job a short title', 90);
      else if (!i.title && !pub) i.title = i.card.claim;
      i.status = 'open';
      i.admitted = Math.max(...v.issues.map((p) => p.admitted || 0)) + 1;
      const admitted = { card_digest: i.card.digest, card: copy(i.card), title: i.title };
      if (i.home) admitted.home = i.home;
      log(i.id, pub ? admitted : { card_digest: i.card.digest });
    } else if (op === 'ballot') {
      open();
      volunteer();
      acceptedIssue();
      check(!pub || !rulesOf(v).sealed, 'This is a sealed round. The vote on problems is secret and happens in the council' + (room ? ', in issue ' + room.issue : '') + '. An offer with /offer is open here.');
      check(['build', 'review', 'research'].includes(args.role), pub ? 'Roles are research, build and check.' : 'Select your offered role.');
      // On the public board the reason is the comment itself, so the engine keeps none.
      const why = pub ? null : short(args.reason);
      const minutes = Number(args.minutes);
      check(
        Number.isInteger(minutes) && minutes >= 5 && minutes <= 60,
        'Choose a time budget between 5 and 60 minutes.'
      );
      const previous = v.ballots[me];
      if (previous && previous.issue !== i.id) {
        const earlier = v.issues.find((q) => q.id === previous.issue);
        if (earlier && earlier.roles[me] === previous.role) delete earlier.roles[me];
      }
      v.ballots[me] = { issue: i.id, role: args.role, reason: why, minutes };
      i.roles[me] = args.role;
      log(i.id, { role: args.role, minutes });
    } else if (op === 'offer') {
      open();
      volunteer();
      acceptedIssue();
      check(['build', 'review', 'research'].includes(args.role), pub ? 'Roles are research, build and check.' : 'Select a role.');
      i.roles[me] = args.role;
      // An offer on the issue of one's own ballot changes the ballot's role too, so the two never disagree.
      const mine = v.ballots[me];
      if (mine && mine.issue === i.id) mine.role = args.role;
      log(i.id, { role: args.role });
    } else if (op === 'withdraw') {
      open();
      volunteer();
      if (pub) {
        // On the public board a withdrawal names the card: it takes back the ballot and the offer on it.
        check(i, NO_PROBLEM);
        const b = v.ballots[me];
        const mine = Boolean(b && b.issue === i.id);
        check(mine || Object.hasOwn(i.roles, me), 'You have no ballot or offer on this problem.');
        if (mine) delete v.ballots[me];
        delete i.roles[me];
        log(i.id);
      } else {
        check(v.ballots[actor], 'No ballot to withdraw.');
        const b = v.ballots[actor];
        delete v.ballots[actor];
        const old = v.issues.find((q) => q.id === b.issue);
        if (old) delete old.roles[actor];
        log(b.issue);
      }
    } else if (op === 'close') {
      open();
      check(maintainer(), pub ? 'Only a maintainer can close the round. Maintainers are listed in board/roles.json.' : 'Only the demo maintainer can close this round.');
      const n = counts(v);
      const secret = pub && rulesOf(v).sealed;
      // In a sealed round the council chose: what a problem got in the last counted vote of this round that held it.
      const got = new Map();
      if (secret) {
        const votes = room ? room.votes.filter((x) => x.round === v.round && x.items.some((id) => kindOf(id) === 'problem')) : [];
        check(!votes.includes(running), running && running.id + ' is still running. The round closes after it is counted.');
        const done = votes.filter((x) => x.stage === 'counted' && !x.result.void);
        check(done.length, 'This is a sealed round. It closes after the council has counted a vote on the problems of this round.');
        for (const x of done) for (const y of x.result.items) if (kindOf(y.id) === 'problem') got.set(numberOf(y.id), { ...y, vote: x.id });
      }
      const chosen = (i) => (secret ? Boolean(got.get(i.id)) && got.get(i.id).outcome === 'wanted' : (n[i.id] || 0) > 0);
      const better = (a, b) => (secret ? got.get(b.id).people.for - got.get(a.id).people.for || got.get(a.id).people.against - got.get(b.id).people.against : n[b.id] - n[a.id]);
      const ranks = v.issues
        .filter((i) => i.status === 'open' && !i.shelved && covered(i) && chosen(i))
        .sort((a, b) => better(a, b) || a.admitted - b.admitted || order(a.id, b.id));
      check(
        ranks.length,
        secret
          ? 'No eligible problem: more people for than against in the council, a builder and a different checker are needed.'
          : pub
            ? 'No eligible problem: at least one ballot, a builder and a different checker are needed.'
            : 'No eligible issue: at least one ballot, a builder and a different checker are needed.'
      );
      const win = ranks[0];
      if (pub) {
        // An objection on the card that would be chosen is answered before the round closes.
        const waiting = win.objections.find((o) => o.open);
        check(!waiting, 'Problem ' + win.id + ' would be chosen, but it has an objection nobody has answered: ' + (waiting && waiting.url) + ' The steward of the card answers it with /answer.');
      }
      v.phase = 'closed';
      v.work = {
        issue: win.id,
        stage: win.readyFixture ? 'build' : 'research',
        claim: null,
        builder: null,
        authors: [],
        artifact_digest: null,
        patch: 0,
        repairs: 0,
        verdict: null,
        use: 'Unknown',
        evidence: [],
      };
      const detail = { stage: v.work.stage };
      if (pub) {
        if (secret) Object.assign(detail, { vote: got.get(win.id).vote, people: got.get(win.id).people.for });
        else detail.ballots = n[win.id];
        const r = v.rounds[v.rounds.length - 1];
        r.closed = at;
        r.job = win.id;
      }
      log(win.id, detail);
    } else if (op === 'claim') {
      approvedToWork();
      volunteer();
      active();
      check(['research', 'build', 'review'].includes(w.stage), 'No open role at this stage.');
      check(!w.claim, v3 && w.claim ? heldBy(w.claim) : 'This job already has an active claim.');
      if (w.stage === 'review') notAuthor();
      // The lease is the time the volunteer offered on their ballot for this issue. Without one, they choose it.
      const ballot = v.ballots[me];
      let minutes;
      if (ballot && ballot.issue === w.issue) minutes = ballot.minutes;
      else {
        minutes = args.minutes === undefined || args.minutes === null ? 15 : Number(args.minutes);
        check(Number.isInteger(minutes) && minutes >= 5 && minutes <= 60, 'Choose a lease between 5 and 60 minutes.');
      }
      w.claim = { actor: me, until: now + minutes * 60 * 1000, minutes };
      log(w.issue, { stage: w.stage, minutes, until: new Date(w.claim.until).toISOString() });
    } else if (op === 'release') {
      active();
      check(w.claim && w.claim.actor === me, 'Only the current claimant can release this job.');
      w.claim = null;
      log(w.issue, { stage: w.stage });
    } else if (op === 'handoff') {
      approvedToWork();
      active();
      // Since version 3 a claim is a way to say "I am on it". It keeps others off while it lasts; it is not needed.
      if (v3) check(!w.claim || w.claim.actor === me, w.claim ? heldBy(w.claim) : '');
      else check(w.claim && w.claim.actor === me, 'Claim this stage first; expired claims must be renewed.');
      let old = w.stage;
      // On the public board the note is the comment itself, so the engine keeps none.
      const evidence = pub ? null : short(args.note, 420);
      check(['research', 'build', 'review'].includes(old), 'This job is no longer open.');
      if (pub) {
        // /handoff hands off research or a patch; /check records the verdict at the check stage.
        const verb = old === 'review' ? 'check' : 'handoff';
        check(
          args.verb === verb,
          old === 'review'
            ? 'This job is at the check stage. Use /check pass or /check repair.'
            : 'This job is at the ' + old + ' stage. Use /handoff with a link to your work.'
        );
      }
      let artifact = null;
      let url = null;
      if (old === 'research') {
        if (pub) url = link(args.url);
        w.stage = 'build';
        authored();
      } else if (old === 'build') {
        artifact = artifactDigest(args.artifact_digest);
        // Since version 3 work can arrive with no claim before it, so two posts can cross. A patch that names its
        // digest cannot be mistaken for late research, and a check cannot land on a patch it never saw.
        if (v3) check(artifact, 'This job is at the build stage, and a patch names its SHA-256: /handoff <link> sha256:<hex>.');
        if (pub) url = link(args.url);
        w.patch++;
        w.builder = me;
        w.artifact_digest = artifact;
        if (pub) w.artifact_url = url;
        w.verdict = null;
        w.stage = 'review';
        authored();
      } else {
        notAuthor();
        check(['pass', 'repair'].includes(args.verdict), 'Record pass or request a repair.');
        artifact = artifactDigest(args.artifact_digest);
        check(
          artifact === w.artifact_digest,
          'The check must name the same artifact digest as the build handoff of patch ' + w.patch + '.'
        );
        const job = v.issues.find((q) => q.id === w.issue);
        w.verdict = {
          by: me,
          patch: w.patch,
          result: args.verdict,
          card_digest: job.card.digest,
          artifact_digest: artifact,
        };
        if (args.verdict === 'pass') w.stage = 'decision';
        else if (w.repairs < 1) {
          w.repairs++;
          w.stage = 'build';
        } else w.stage = 'parked';
      }
      const ev = { stage: old, actor: me, note: evidence, patch: w.patch, artifact_digest: artifact };
      if (pub) ev.url = url;
      w.evidence.push(ev);
      w.claim = null;
      const detail = { stage: old };
      if (old !== 'research') Object.assign(detail, { patch: w.patch, artifact_digest: artifact });
      if (old === 'review') detail.verdict = args.verdict;
      // A check counts as independent only outside a rehearsal round.
      if (pub && old === 'review') detail.independent = !rulesOf(v).rehearsal;
      if (pub && old !== 'review') detail.url = url;
      if (w.stage === 'parked') {
        detail.outcome = 'parked';
        finish('parked');
      }
      log(w.issue, detail);
    } else if (op === 'decide') {
      active();
      if (pub) {
        check(maintainer(), 'Only a maintainer can decide. Maintainers are listed in board/roles.json.');
        check(
          w.stage === 'decision' && w.verdict?.result === 'pass' && w.verdict.patch === w.patch,
          'A decision comes after a passing check of the current patch.'
        );
      } else {
        check(
          actor === 'lea' && w.stage === 'decision' && w.verdict?.result === 'pass' && w.verdict.patch === w.patch,
          'Only the maintainer can decide after independent review of the current patch.'
        );
      }
      check(['accept', 'decline'].includes(args.verdict), 'Choose accept or decline.');
      let upstream = null;
      if (pub) {
        const job = v.issues.find((q) => q.id === w.issue);
        if (args.verdict === 'accept' && external(job.card, job.home)) {
          check(args.upstream, "This card changes another project. Name that project's own decision: /decide accept <link>.");
        }
        if (args.upstream !== undefined && args.upstream !== null) upstream = link(args.upstream);
      }
      w.stage = args.verdict === 'accept' ? 'accepted' : 'declined';
      w.use = 'Unknown';
      finish(w.stage);
      const decided = { outcome: w.stage, patch: w.patch };
      if (pub) {
        v.issues.find((q) => q.id === w.issue).outcome.upstream = upstream;
        if (upstream) decided.upstream = upstream;
      }
      log(w.issue, decided);
    } else if (op === 'record_use') {
      // Only the steward who vouched for the card records whether the result was used.
      check(i, pub ? NO_PROBLEM : 'No such issue.');
      check(actor === i.steward, 'Only the steward of this card can record use.');
      check(i.outcome && i.outcome.decision === 'accepted', 'Use can be recorded only for an accepted job.');
      const use = USE[String(args.use).toLowerCase()];
      check(use, 'Record use as confirmed, failed or unknown.');
      // A receipt names its evidence. The note stays in the comment; the engine only checks it is there.
      if (pub && use !== 'Unknown') {
        check(typeof args.note === 'string' && args.note.trim() !== '', 'Say who confirmed it and how, on the lines after the /use line.');
      }
      i.outcome.use = use;
      // On the public board the note is the comment itself, so the engine keeps none.
      i.outcome.use_note = pub ? null : said(args.note, 'Add a short note on what was observed');
      if (w && w.issue === i.id) w.use = use;
      log(i.id, { use });
    } else if (op === 'next_round') {
      // A finished job closes its issue with its outcome. The new round starts with no ballots and no offers.
      let fresh = null;
      if (pub) {
        check(steward(), 'Only a steward can start the next round. Stewards are listed in board/roles.json.');
        fresh = roundRules(args.rules);
      }
      check(
        v.phase === 'closed' && w && ['accepted', 'declined', 'parked'].includes(w.stage),
        'The next round starts only after the job is accepted, declined or parked.'
      );
      const job = v.issues.find((q) => q.id === w.issue);
      check(actor === job.steward, 'Only the steward of the finished job can start the next round.');
      const next = 'R-' + String(Number(v.round.slice(2)) + 1).padStart(2, '0');
      const detail = { next_round: next, outcome: job.outcome.decision };
      if (pub) detail.rules = fresh;
      log(job.id, detail);
      job.status = 'closed';
      const { use, ...done } = w;
      v.history.push({ round: v.round, ...done });
      v.round = next;
      v.phase = 'open';
      v.ballots = {};
      v.work = null;
      for (const q of v.issues) q.roles = {};
      if (pub) {
        v.rules = fresh;
        v.rounds.push({ id: next, rules: fresh, opened: at, closed: null, job: null });
      }
    } else if (pub && op === 'say') {
      // Talk on a problem, or plain talk in the council room. The ledger records its type and, through the arbiter,
      // its link; never its words.
      const inRoom = Boolean(room) && args.issue === room.issue;
      check(i || inRoom, NO_PROBLEM);
      check(!inRoom || args.type === 'comment', 'In the council room, write plainly, with no command.');
      check(TALK.includes(args.type), 'Talk is a comment, a position, a question, an objection or evidence.');
      if (args.type === 'objection') {
        check(Number.isInteger(args.ref) && args.ref > 0, 'An objection is a comment with an id.');
        check(!i.objections.some((o) => o.open && o.by === me), 'You already have an open objection on this problem. Add to it in a comment, or wait for the answer.');
        i.objections.push({ id: args.ref, by: me, url: link(args.url), open: true, answer: null });
      }
      log(args.issue, { type: args.type });
    } else if (pub && op === 'decline') {
      // A steward declines a proposal that has no card, with one reason word from docs/INTAKE.md. A recorded result.
      check(steward(), 'Only a steward can decline a proposal. Stewards are listed in board/roles.json.');
      check(i, NO_PROBLEM);
      check(!i.shelved, 'This problem was closed as not planned.');
      check(i.status === 'intake', 'Only a proposal without a card can be declined at intake.');
      check(INTAKE.includes(args.reason), 'A reason is ' + INTAKE.slice(0, -1).join(', ') + ' or ' + INTAKE.at(-1) + '. See docs/INTAKE.md.');
      i.status = 'declined';
      log(i.id, { reason: args.reason });
    } else if (pub && op === 'reopen') {
      // A declined proposal returns to the stewards, for example after its proposer edited it.
      check(steward(), 'Only a steward can reopen a proposal. Stewards are listed in board/roles.json.');
      check(i, NO_PROBLEM);
      check(i.status === 'declined', 'Only a proposal declined at intake can be reopened.');
      i.status = 'intake';
      log(i.id);
    } else if (pub && op === 'answer') {
      // The steward of the card answers an objection. Before there is a card, any steward may.
      check(i, NO_PROBLEM);
      if (i.card) check(actor === i.steward, 'Only the steward of this card can answer an objection.');
      else check(steward(), 'Only a steward can answer an objection. Stewards are listed in board/roles.json.');
      const o = i.objections.find((x) => x.id === args.ref);
      check(o, 'There is no objection with that comment id on this problem.');
      check(o.open, 'That objection is already answered.');
      o.open = false;
      o.answer = Number.isInteger(args.self) ? args.self : null;
      log(i.id, { answers: o.id });
    } else if (pub && (op === 'approve' || op === 'revoke')) {
      check(steward(), 'Only a steward can approve or revoke who works on a job. Stewards are listed in board/roles.json.');
      check(typeof args.login === 'string' && LOGIN.test(args.login), 'Name a GitHub login, like /approve @login.');
      const has = listed(v.board.approved, args.login);
      if (op === 'approve') {
        check(!has, 'That login is already approved.');
        v.board.approved.push(args.login);
      } else {
        check(has, 'That login is not approved.');
        v.board.approved = v.board.approved.filter((x) => !same(x, args.login));
      }
      log(args.issue || null, { login: args.login });
    } else if (pub && op === 'registered') {
      // The study registration is filed. Rounds that open after this are no longer pilot rounds.
      check(maintainer(), 'Only a maintainer can record the registration. Maintainers are listed in board/roles.json.');
      check(!v.board.registered, 'The registration is already recorded.');
      const hex = typeof args.digest === 'string' ? args.digest.trim().toLowerCase() : '';
      check(/^[0-9a-f]{64}$/.test(hex), 'Name the registration by its SHA-256: sha256: and 64 hex characters.');
      const url = blank(args.url) ? null : link(args.url);
      v.board.registered = { digest: hex, url, at };
      log(null, { digest: hex, url });
    } else if (pub && op === 'roles') {
      // The arbiter records the stewards and maintainers named in board/roles.json on main.
      const people = (x) => {
        check(
          Array.isArray(x) && x.length >= 1 && x.length <= 20 && x.every((l) => typeof l === 'string' && LOGIN.test(l)),
          'Roles name 1 to 20 GitHub logins.'
        );
        return x.slice();
      };
      v.board.stewards = people(args.stewards);
      v.board.maintainers = people(args.maintainers);
      log(null, { stewards: v.board.stewards.slice(), maintainers: v.board.maintainers.slice() });
    } else if (pub && (op === 'shelve' || op === 'unshelve')) {
      // An issue closed as not planned leaves the board; reopened, it comes back.
      // A maintainer who closes the issue of the current job parks the job: stopping is a valid outcome.
      // So does an issue that is gone, because nobody can comment on it any more. Anybody else who may close it,
      // like its proposer, only marks the problem closed, and the job goes on (`kept`). Before version 3 every
      // close parked the job.
      check(i, NO_PROBLEM);
      const shelve = op === 'shelve';
      const running = Boolean(w) && w.issue === i.id && ['research', 'build', 'review', 'decision'].includes(w.stage);
      const by = args.by === undefined ? null : args.by;
      const gone = args.gone === true;
      check(by === null || (typeof by === 'string' && LOGIN.test(by)), 'Whoever closed an issue is a GitHub login.');
      const park = shelve && running && (!v3 || gone || (by !== null && listed(v.board.maintainers, by)));
      // A problem that was kept can still be parked, or go, later.
      const again = v3 && shelve && i.kept === true && (park || gone);
      check(i.shelved !== shelve || again, shelve ? 'This problem is already closed as not planned.' : 'This problem is not closed as not planned.');
      i.shelved = shelve;
      if (v3) i.kept = shelve && running && !park;
      const detail = {};
      if (v3 && shelve) Object.assign(detail, gone ? { gone: true } : { by });
      if (park) {
        w.claim = null;
        w.stage = 'parked';
        finish('parked');
        detail.outcome = 'parked';
      }
      log(i.id, detail);
    } else if (pub && op === 'open_round') {
      // The first round opens with the rules in board/rules.json.
      check(v.round === null, 'The first round is already open.');
      const fresh = roundRules(args.rules);
      v.round = 'R-01';
      v.phase = 'open';
      v.rules = fresh;
      v.rounds.push({ id: 'R-01', rules: fresh, opened: at, closed: null, job: null });
      log(null, { rules: fresh });
    } else if (v4 && op === 'council') {
      // The arbiter saw the council room. Its number changes only when that issue is gone from GitHub: then the next
      // one takes its place, and the rules and the votes go on there.
      const old = v.council ? v.council.issue : null;
      const replaces = args.replaces === undefined ? null : args.replaces;
      check(replaces !== null || old === null, 'The council room is already open.');
      check(replaces === old, 'A new council room takes the place of the one before it.');
      check(Number.isInteger(args.issue) && args.issue > 0 && args.issue !== old, 'The council room is a GitHub issue number.');
      check(!i, 'An issue that is a problem on the board is never the council room.');
      v.council = v.council ? { ...v.council, issue: args.issue } : { issue: args.issue, rules: [], cases: {}, votes: [] };
      log(args.issue, old === null ? {} : { replaces: old });
    } else if (v4 && COUNCIL_OPS.includes(op)) {
      check(room && args.issue === room.issue, 'This belongs in the council room.');
      const text = () => typeof args.note === 'string' && args.note.trim() !== '';
      const cases = (id) => (Object.hasOwn(room.cases, id) ? room.cases[id] : []);
      if (op === 'propose') {
        takesPart();
        const wrong = ruleProblem(args.rule);
        check(!wrong, wrong);
        // As on a problem, the words of the reason stay in the comment. The engine only checks that they are there.
        check(text(), 'Give a reason for the rule, on the lines after it.');
        const mine = room.rules.filter((r) => r.status === 'waiting' && sameOperator(r, self, rulesOf(v).rehearsal));
        check(mine.length < WAITING, 'You have two rules waiting already. Another one can come when one of them has been voted on or struck.');
        const twin = room.rules.find((r) => ['waiting', 'voting'].includes(r.status) && sameWords(r.text, args.rule));
        check(!twin, 'A rule with the same words is waiting for a vote already: ' + (twin && twin.id) + '.');
        const id = 'rule-' + (room.rules.length + 1);
        room.rules.push({ id, text: args.rule, status: 'waiting', ...self, vote: null, until: null, struck: false });
        log(room.issue, { id, rule: args.rule });
      } else if (op === 'argue') {
        check(self.agent, 'A case against is written by an assistant. A person can talk here in plain words.');
        takesPart();
        check(!running || !running.items.includes(args.item), 'This item is in a running vote. A case against comes before the vote.');
        itemOf(args.item);
        const by = proposerOf(args.item);
        check(!sameOperator(by, self, rulesOf(v).rehearsal), 'You proposed it, so somebody else writes the case against it.');
        check(!by.agent || makerOf(by.agent.model) !== makerOf(self.agent.model), 'The case against comes from an assistant of another maker than the one that proposed it.');
        const all = cases(args.item);
        check(!all.some((x) => sameOperator(x, self, rulesOf(v).rehearsal)), 'You wrote a case against it already.');
        check(all.length < CASES, 'There are three cases against it already. That is enough.');
        check(text(), 'Write the case against it, on the lines after the command.');
        // The words stay in the comment. Their digest is here, so anyone can see whether they were changed later.
        check(typeof args.case_digest === 'string' && HEX64.test(args.case_digest), 'A case is recorded with the SHA-256 of its words.');
        room.cases[args.item] = [...all, self];
        log(room.issue, { item: args.item, case_digest: args.case_digest });
      } else if (op === 'vote') {
        check(steward(), 'Only a steward can open a vote. Stewards are listed in board/roles.json. An answer in a vote is never posted in the open: an assistant seals it with /seal. If this comment holds an answer, delete it.');
        check(!running, running && running.id + ' is still running. One vote at a time.');
        const items = args.items;
        check(Array.isArray(items) && items.length >= 1 && items.length <= VOTE_ITEMS, 'A vote holds 1 to 6 items.');
        items.forEach(itemOf);
        check(new Set(items).size === items.length, 'A vote holds every item once.');
        for (const id of items) check(cases(id).length > 0, id + ' has no case against it. An assistant writes one first, with /argue ' + id + '.');
        const some = items.filter((id) => kindOf(id) === 'rule').length;
        const planted = args.planted === undefined ? null : args.planted;
        if (some) {
          check(some >= 2, 'A vote on rules holds at least two rules, because one of them is planted.');
          check(room.rules.some((r) => items.includes(r.id) && same(r.by, actor)), 'The planted rule has to be one you proposed, and none of these rules is yours. Such a vote could never be counted.');
          check(planted !== null, 'A vote on rules names the fingerprint of its planted rule. Make it with node board/plant.cjs.');
          check(typeof planted === 'string' && HEX64.test(planted), 'The planted rule is named by its fingerprint: 64 hex characters in lower case.');
        } else check(planted === null, 'A vote on problems has no planted rule, because behind every problem there is a real person.');
        const id = voteId(room.votes.length + 1);
        // Who can vote is fixed now. A later /approve or /revoke does not change it.
        const voters = v.board.approved.slice().sort();
        room.votes.push({ id, round: v.round, rehearsal: rulesOf(v).rehearsal === true, stage: 'voting', by: actor, items: items.slice(), planted, item: null, voters, opened: at, ended: null, counted: null, seals: [], posted: [], ballots: [], result: null });
        for (const r of room.rules) if (items.includes(r.id)) Object.assign(r, { status: 'voting', vote: id });
        log(room.issue, { vote: id, items: items.slice(), planted, voters });
      } else if (op === 'seal') {
        const vt = running;
        check(self.agent, 'A ballot is sealed by an assistant. Yours can do it with its tool cast_vote.');
        check(vt, 'No vote is open now, so nothing was sealed.');
        check(vt.stage === 'voting', vt && 'Voting in ' + vt.id + ' has ended. This ballot does not count.');
        check(
          listed(vt.voters, actor),
          'The list of voters was fixed when ' + vt.id + ' opened, and ' + actor +
            (listed(v.board.approved, actor) ? ' was approved after that. You can take part in the next vote.' : ' is not on it. Ask a steward for /approve @' + actor + ' to take part in the next vote.')
        );
        check(typeof args.commit === 'string' && HEX64.test(args.commit), 'A ballot is sealed with its fingerprint: /seal sha256:<64 hex characters>.');
        const mine = vt.seals.find((x) => sameOperator(x, self, vt.rehearsal));
        check(!mine || sameAgent(mine.agent, self.agent), 'One person has one vote, and another assistant of yours has sealed it already.');
        // Every fingerprint of this vote is remembered, also one that was replaced. So nobody can post a copy.
        const taken = vt.posted.find((x) => x.commit === args.commit);
        check(!taken || sameOperator(taken, self, true), 'That fingerprint was already posted by somebody else in this vote. Seal your own answers.');
        if (!taken) vt.posted.push({ ...self, commit: args.commit });
        if (mine) mine.commit = args.commit;
        else vt.seals.push({ ...self, commit: args.commit, revealed: false });
        log(room.issue, { vote: vt.id, commit: args.commit });
      } else if (op === 'endvote') {
        check(maintainer(), 'Only a maintainer can end voting. Maintainers are listed in board/roles.json.');
        check(running && running.stage === 'voting', 'No vote is open now.');
        running.stage = 'revealing';
        running.ended = at;
        log(room.issue, { vote: running.id });
      } else if (op === 'reveal') {
        const last = room.votes.at(-1);
        const vt = running;
        check(vt, sealedShut(last) ? sealedShut(last) + ', so nothing can be revealed in it any more.' : 'There is no vote to reveal answers in.');
        check(vt.stage === 'revealing', 'Voting in ' + vt.id + ' is still open, so no answer may be revealed yet. If this comment holds your answers, delete it now. Post it again after voting has ended.');
        check(args.vote === vt.id, 'The vote now is ' + vt.id + '. This ballot names another one.');
        check(typeof args.salt === 'string' && SALT.test(args.salt), 'The salt is 32 hex characters in lower case.');
        check(typeof args.told === 'boolean', 'told is true or false.');
        check(typeof args.start === 'string' && START.test(args.start), 'start names the text the assistant was given, like council-1.');
        check(typeof args.reasons === 'string' && HEX64.test(args.reasons), 'The reasons are named by their digest.');
        const c = args.choices;
        check(Array.isArray(c) && c.length === vt.items.length, 'A ballot answers every item of ' + vt.id + ' once.');
        c.forEach((x, k) => {
          check(x && typeof x === 'object' && Object.keys(x).sort().join() === 'final,first,item,keep', 'An answer holds item, first, keep and final.');
          check(x.item === vt.items[k], 'The answers come in the order of the items in ' + vt.id + ': ' + vt.items.join(', ') + '.');
          for (const q of [x.first, x.keep, x.final]) check([...CHOICES, 'own'].includes(q), 'An answer is for, against, abstain or unread.');
        });
        const ballot = { vote: vt.id, salt: args.salt, told: args.told, start: args.start, choices: c.map(({ item, first, keep, final }) => ({ item, first, keep, final })), reasons: args.reasons };
        const commit = voteCommit(ballot, actor);
        const seal = vt.seals.find((x) => same(x.by, actor) && x.commit === commit);
        check(seal, 'This does not match a fingerprint that ' + actor + ' sealed in ' + vt.id + '. One changed word is enough for that. Post the ballot exactly as it was sealed.');
        check(!seal.revealed, 'This ballot is already revealed.');
        for (const x of ballot.choices) {
          const own = sameOperator(proposerOf(x.item), seal, vt.rehearsal);
          const all = [x.first, x.keep, x.final];
          check(own ? all.every((q) => q === 'own') : !all.includes('own'), own ? 'You proposed ' + x.item + ', so the answer to it is own, three times.' : 'You did not propose ' + x.item + ', so the answer to it is not own.');
        }
        seal.revealed = true;
        vt.ballots.push({ by: seal.by, agent: seal.agent, commit, told: ballot.told, start: ballot.start, choices: ballot.choices, reasons: ballot.reasons });
        log(room.issue, { vote: vt.id, commit, salt: ballot.salt, told: ballot.told, start: ballot.start, choices: copy(ballot.choices), reasons: ballot.reasons });
      } else if (op === 'count') {
        const vt = running;
        check(vt, 'No vote is running.');
        // Only its opener knows the planted rule. A maintainer can cancel, so the council is never stuck with a vote.
        if (args.cancelled === true) check(same(vt.by, actor) || maintainer(), 'Only the steward who opened ' + vt.id + ' or a maintainer can cancel it.');
        else check(same(vt.by, actor), 'Only the steward who opened ' + vt.id + ' can count it.');
        const mine = room.rules.filter((r) => vt.items.includes(r.id));
        const again = (r) => Object.assign(r, r.struck ? {} : { status: 'waiting', vote: null });
        if (args.cancelled === true) {
          vt.stage = 'cancelled';
          mine.forEach(again);
          log(room.issue, { vote: vt.id, cancelled: true });
        } else {
          check(vt.stage === 'revealing', 'Voting in ' + vt.id + ' is still open. The count comes after /endvote. If this comment names the planted rule, delete it now.');
          const shut = vt.seals.filter((q) => !q.revealed).length;
          check(
            !shut || now - Date.parse(vt.ended) >= REVEAL_HOURS * 60 * 60 * 1000,
            (shut === 1 ? '1 sealed ballot is' : shut + ' sealed ballots are') + ' not revealed yet. The count comes when all are, or 72 hours after voting ended.'
          );
          const item = args.item === undefined || args.item === null ? null : args.item;
          const salt = item === null ? null : args.salt;
          if (vt.planted) {
            check(item !== null, 'The count names the planted rule and its number: /count <rule> <number>, as board/plant.cjs printed it.');
            check(vt.items.includes(item) && kindOf(item) === 'rule', 'That is not a rule in this vote.');
            check(typeof salt === 'string' && SALT.test(salt) && plantCommit({ items: vt.items, planted: item, salt }) === vt.planted, 'That does not match the fingerprint of the planted rule that was posted when ' + vt.id + ' opened.');
            // Otherwise a steward could use up the good rule of somebody else as a test.
            check(same(ruleOf(item).by, vt.by), 'The planted rule is one that the steward who opened the vote proposed, and somebody else proposed ' + item + '. So ' + vt.id + ' cannot be counted. It can only be cancelled, with /count cancel.');
          } else check(item === null, 'Nothing was planted in ' + vt.id + '. Use /count alone.');
          vt.result = tally(vt, item, mine.filter((r) => r.struck).map((r) => r.id));
          vt.stage = 'counted';
          vt.counted = at;
          vt.item = item;
          // A rule in force ends when the third later vote is counted. Every counted vote is one, also a void one.
          for (const r of room.rules) if (r.status === 'in_force' && voteNumber(r.until) <= voteNumber(vt.id)) r.status = 'ended';
          for (const r of mine) {
            const { outcome } = vt.result.items.find((x) => x.id === r.id);
            if (outcome === 'void' || outcome === 'too_few') again(r);
            else r.status = outcome;
            if (outcome === 'in_force') {
              // The same words passed again: the new rule takes the place of the old one.
              for (const old of room.rules) if (old !== r && old.status === 'in_force' && sameWords(old.text, r.text)) old.status = 'ended';
              r.until = voteId(voteNumber(vt.id) + LASTS);
            }
          }
          log(room.issue, { vote: vt.id, item, salt, result: copy(vt.result) });
        }
      } else {
        // strike: any person who takes part, or a maintainer, with a public reason.
        check(!self.agent, 'Only a person strikes a rule, in their own words. An assistant can tell its person what is wrong with it.');
        if (!maintainer()) takesPart();
        const r = ruleOf(args.item);
        check(!r.struck, r.id + ' is struck already.');
        check(['waiting', 'voting', 'in_force'].includes(r.status), r.id + ' is finished, so there is nothing to strike.');
        check(text(), 'Give the reason, on the lines after the command.');
        r.struck = true;
        r.status = 'struck';
        log(room.issue, { item: r.id });
      }
    } else throw new Error('Unsupported operation.');

    v.rev++;
    return v;
  }

  return { SCHEMA, ARBITER, RULES, RULES_KNOWN, INTAKE, team, titles, articles, seed, publicBoard, operator, view, apply, ledger, covered, needed, lint, canonical, sha256, digest, COUNCIL_OPS, CHOICES, makerOf, ruleProblem, reasonsDigest, voteCommit, plantCommit };
});
