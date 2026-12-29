/* Ledger and people: every event as a filterable table, the file to download, how to replay it,
 * and the people credited by role. Reads data/ledger.jsonl and falls back to the events in the board file. */
'use strict';
(function () {
  const SS = window.SS;
  const { h, put, bdi } = SS;
  const slot = document.getElementById('ledger');
  const peopleSlot = document.getElementById('people');
  let events = [];
  let board = null;
  const isRoom = (n) => SS.isRoom(board, n) || SS.isRoom({ events }, n);
  const ref = (n) => (isRoom(n) ? h('a', { href: SS.internal('council.html') }, 'council') : h('a', { href: SS.internal('board.html', 'p=' + n) }, '#' + n));
  // What a council event says in plain words, before its raw fields. An ordinary close needs none.
  const NO_BOARD = { council: null, rulesByRound: new Map(), problems: [] };
  const inWords = (e) => SS.COUNCIL_OPS.includes(e.op) || (e.op === 'close' && e.detail.vote !== undefined) || (e.op === 'say' && isRoom(e.issue));
  // While voting is open, no page says who proposed an item of that vote or argued against it. The file to download has it.
  const VEILED = ['id', 'rule', 'item', 'case_digest'];
  const veiled = (e) => ['propose', 'argue'].includes(e.op) && SS.isVeiled(board, SS.itemId(e.op === 'propose' ? e.detail.id : e.detail.item));

  function parseLines(text) {
    const out = [];
    let bad = 0;
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      try { out.push(SS.normEvent(JSON.parse(line))); } catch (e) { bad += 1; }
    }
    return { out, bad };
  }
  function readHash() {
    const q = new URLSearchParams(location.hash.slice(1));
    return { issue: q.get('issue') || '', op: q.get('op') || '', who: q.get('who') || '' };
  }
  function writeHash(f) {
    const q = new URLSearchParams();
    for (const k of ['issue', 'op', 'who']) if (f[k]) q.set(k, f[k]);
    const s = q.toString();
    history.replaceState(null, '', location.pathname + location.search + (s ? '#' + s : ''));
  }
  function select(id, label, values, current, toText) {
    const sel = h('select', { id }, h('option', { value: '' }, 'All'));
    for (const v of values) {
      const o = h('option', { value: v }, SS.cap(toText ? toText(v) : v, 40));
      if (v === current) o.selected = true;
      sel.append(o);
    }
    return h('div', { class: 'field' }, h('label', { for: id }, label), sel);
  }
  function detailText(e) {
    const hidden = veiled(e);
    const d = hidden ? Object.fromEntries(Object.entries(e.detail).filter(([k]) => !VEILED.includes(k))) : e.detail;
    // An empty field is left out rather than printed as the word "null".
    const filled = (k) => d[k] !== null && d[k] !== undefined;
    const noNulls = (key, val) => (val === null ? undefined : val);
    return [inWords(e) ? h('span', { class: 'plainly' }, SS.sentence(e, board || NO_BOARD, ref), '.', hidden ? ' Which one is shown when voting has ended.' : '') : null, Object.keys(d).filter(filled).slice(0, 12).map((k) => {
      const v = d[k];
      const s = typeof v === 'object' ? JSON.stringify(v, noNulls) : String(v);
      return h('span', null, bdi(SS.cap(k, 30)), ': ', bdi(SS.cap(s, 160)));
    })];
  }
  function table(f) {
    const rows = events.filter((e) => (!f.issue || String(e.issue) === f.issue) && (!f.op || e.op === f.op) && (!f.who || e.actor === f.who)).slice().reverse();
    const shown = rows.slice(0, 1000);
    const tbody = h('tbody', null, shown.map((e) => h('tr', null,
      h('td', { class: 'n', 'data-label': 'Event' }, e.n === null ? '?' : String(e.n)),
      h('td', { 'data-label': 'When' }, SS.timeEl(e.ts)),
      h('td', { 'data-label': 'Round' }, e.round ? bdi(e.round) : null),
      h('td', { 'data-label': 'Who' }, SS.tagEl(e.actor, e.tag, { small: true })),
      h('td', { class: 'op' + (e.op === 'refused' ? ' refused' : ''), 'data-label': 'What' }, bdi(e.op)),
      h('td', { 'data-label': 'Problem' }, e.issue ? ref(e.issue) : null),
      h('td', { class: 'det', 'data-label': 'Details' }, detailText(e),
        board && SS.rehearsalCheck(board, e.round, e.detail) && (e.op === 'check' || (e.op === 'handoff' && e.detail.stage === 'check')) ? h('span', { class: 'rehearsal-note' }, SS.REHEARSAL) : null),
      h('td', { class: 'det', 'data-label': 'Engine' }, e.engine ? bdi(e.engine) : null),
      h('td', { 'data-label': 'Source' }, SS.ghUrl(e.src) ? SS.ghLink(e.src, 'comment') : null))));
    return [
      h('p', { class: 'sub', role: 'status' }, 'Showing ' + shown.length + ' of ' + events.length + ' events, newest first.'),
      h('div', { class: 'tablewrap' }, h('table', { class: 'ltable' },
        h('caption', { class: 'sr' }, 'Ledger events'),
        h('thead', null, h('tr', null, ['Event', 'When', 'Round', 'Who', 'What', 'Problem', 'Details', 'Engine', 'Source'].map((t) => h('th', { scope: 'col' }, t)))),
        tbody)),
    ];
  }
  function render(source, bad) {
    const f = readHash();
    const issues = [...new Set(events.map((e) => e.issue).filter(Boolean))].sort((a, b) => a - b).map(String);
    const ops = [...new Set(events.map((e) => e.op))].sort();
    const whos = [...new Set(events.map((e) => e.actor))].sort();
    const filters = h('div', { class: 'filters', role: 'group', 'aria-label': 'Filter the events' },
      select('f-issue', 'Problem', issues, f.issue, (v) => (isRoom(Number(v)) ? 'the council' : '#' + v)),
      select('f-op', 'Operation', ops, f.op),
      select('f-who', 'Person', whos, f.who));
    const out = h('div');
    const draw = () => out.replaceChildren(...table(readHash()));
    filters.addEventListener('change', () => {
      writeHash({ issue: document.getElementById('f-issue').value, op: document.getElementById('f-op').value, who: document.getElementById('f-who').value });
      draw();
    });
    draw();
    const where = source === 'ledger'
      ? ['These events come from ', h('a', { href: 'data/ledger.jsonl' }, 'data/ledger.jsonl'), ', the append-only ledger. Download it to replay it.']
      : SS.mode.kind === 'live'
        ? 'The ledger file was not found, so these are the most recent events inside the board file (at most 300).'
        : 'These are the events inside the ' + (SS.mode.kind === 'sample' ? 'sample' : 'test') + ' board file. The sample has no ledger file of its own.';
    slot.replaceChildren(
      h('p', { class: 'prose' }, where, bad ? ' ' + SS.plural(bad, 'line') + ' could not be read and were skipped.' : ''),
      filters, out);
  }

  function people(b) {
    if (!b || !b.people.length) {
      peopleSlot.replaceChildren(h('p', { class: 'sub' }, 'Nobody yet. People appear here once they post, offer or work on the board.'));
      return;
    }
    const order = ['steward', 'maintainer', 'research', 'build', 'check', 'proposer'];
    const words = { steward: 'Stewards', maintainer: 'Maintainers', research: 'Research', build: 'Build', check: 'Check', proposer: 'Proposers' };
    const rehearsed = SS.rehearsalCheckers(b);
    const credit = h('dl', { class: 'credit' });
    for (const role of order) {
      const names = b.people.filter((p) => p.roles.includes(role));
      if (!names.length) continue;
      credit.append(h('div', null, h('dt', null, words[role]), h('dd', null, names.map((p) => [bdi(p.who, 'who'),
        role === 'check' && rehearsed.has(p.who) ? h('span', { class: 'rehearsal-note' }, SS.REHEARSAL) : null]))));
    }
    const approved = new Set(b.roles.approved);
    const cards = h('ul', { class: 'people' }, b.people.map((p) => {
      const agent = p.kinds.includes('agent');
      const human = p.kinds.includes('human');
      const how = human && agent ? 'Works in person and with an assistant' : agent ? 'Works with an assistant' : 'Works in person';
      return h('li', { class: 'person' },
        h('span', { class: 'row' }, SS.badge(p.who, { kind: agent && !human ? 'agent' : 'human', roles: p.roles.filter((r) => r === 'steward' || r === 'maintainer') }), bdi(p.who, 'who')),
        h('span', { class: 'sub' }, how, p.models.length ? [': ', p.models.map((m, i) => [i ? ', ' : '', h('span', { class: 'chip' }, bdi(m))])] : '.'),
        p.roles.length || approved.has(p.who) ? h('span', { class: 'row' }, approved.has(p.who) ? h('span', { class: 'approved' }, 'approved to work') : null,
          p.roles.map((r) => h('span', { class: 'roleword' + (r === 'steward' || r === 'maintainer' ? ' gold' : '') }, bdi(r)))) : null,
        h('span', { class: 'figs' }, SS.plural(p.shifts, 'shift') + (p.minutes ? ' and ' + p.minutes + ' claimed minutes' : '') + ' in checked and decided jobs'),
        rehearsed.has(p.who) ? h('span', { class: 'rehearsal-note' }, SS.REHEARSAL) : null);
    }));
    peopleSlot.replaceChildren(...[
      h('p', { class: 'sub' }, 'Listed by name, not by how much anyone did.'),
      rehearsed.size ? h('p', null, h('span', { class: 'rehearsal-note' }, SS.REHEARSAL), ' A check with this mark was made in a rehearsal, so it is not independent.') : null,
      credit, cards].filter(Boolean));
  }

  async function start() {
    SS.banner();
    const got = await SS.loadBoard();
    if (got.status === 'ok') board = got.board;
    let source = 'board';
    let bad = 0;
    if (SS.mode.kind === 'live') {
      try {
        const lf = await SS.fetchText('data/ledger.jsonl');
        if (lf.status === 'ok') {
          const parsed = parseLines(lf.text);
          events = parsed.out;
          bad = parsed.bad;
          source = 'ledger';
        }
      } catch (e) { /* fall back to the board file */ }
    }
    if (source === 'board') {
      if (!board) {
        if (got.status === 'missing') SS.boardMissing(document.getElementById('ledger-main'), 'There is no ledger yet. When the first round starts, every event will be listed here.');
        else SS.boardError(document.getElementById('ledger-main'), got.reason);
        return;
      }
      events = board.events;
    }
    render(source, bad);
    people(board);
  }
  start();
})();
