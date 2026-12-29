/* Home: the live strip shows the round and the newest events, or says plainly that the board is quiet. */
'use strict';
(function () {
  const SS = window.SS;
  const { h, put, bdi } = SS;
  const slot = document.getElementById('live');
  const ref = (n) => h('a', { href: SS.internal('board.html', 'p=' + n), class: 'issue-ref' }, '#' + n);

  function heading(live) {
    return h('h2', { id: 'live-h' }, h('span', { class: 'livedot' + (live ? '' : ' quiet'), 'aria-hidden': 'true' }), 'On the board now');
  }
  function show(got) {
    if (got.status === 'missing') {
      slot.replaceChildren(
        h('div', null, heading(false), h('p', { class: 'roundline' }, 'The board has not opened yet.')),
        h('p', null, 'Nothing is on it, so there is nothing to show. When the first round starts, its newest events will appear here.'),
        h('div', { class: 'strip-go' }, SS.sampleButton(), h('p', { class: 'sub' }, 'The sample is invented. It shows a round with people at work.')));
      return;
    }
    if (got.status !== 'ok') {
      slot.replaceChildren(
        h('div', null, heading(false), h('p', { class: 'roundline' }, 'The board could not be read just now.')),
        h('p', { class: 'sub' }, got.reason || ''),
        h('a', { class: 'btn', href: SS.internal('board.html') }, 'Open the board'));
      return;
    }
    const b = got.board;
    const r = b.round;
    const events = b.events.slice(-3).reverse();
    const roundLine = h('p', { class: 'roundline' });
    if (r) {
      put(roundLine, 'Round ', bdi(r.id), '. ', r.rules.sealed ? ['The round is ' + (r.phase === 'open' ? 'open' : 'closed') + '. The job is chosen in ', SS.councilLink('the council'), ', by secret vote.'] : r.phase === 'open' ? 'Voting is open.' : r.phase === 'closed' ? 'Voting is closed.' : '',
        r.job ? (b.problems.some((p) => p.n === r.job) ? [' The job is ', ref(r.job), '.'] : ' Its job has left the board.') : '', r.rules.pilot ? ' A pilot round.' : '', r.rules.rehearsal ? ' ' + SS.REHEARSAL.charAt(0).toUpperCase() + SS.REHEARSAL.slice(1) + '.' : '');
    } else {
      put(roundLine, 'No round has started yet.');
    }
    const none = !b.problems.length;
    const counts = h('p', { class: 'sub' }, SS.plural(b.problems.length, 'problem') + ' on the board.');
    slot.replaceChildren(
      h('div', null, heading(events.length > 0 && !none), roundLine, none ? null : [counts, SS.freshness(b)]),
      none ? h('div', null, h('p', null, b.events.length ? 'No problems on the board right now. You can bring one.' : 'No problems on it yet. Nobody has brought one, so yours can be the first.'), SS.freshness(b))
        : events.length ? h('ol', { 'aria-label': 'Newest events' }, events.map((e) => h('li', null, SS.timeEl(e.ts), h('span', { class: 'sentence' }, SS.sentence(e, b, ref)))))
        : h('p', null, 'The board is quiet. No events yet.'),
      h('div', { class: 'strip-go' }, h('a', { class: 'btn primary', href: SS.internal('board.html') }, 'Open the board'),
        none ? [SS.sampleButton(), h('p', { class: 'sub' }, 'The sample is invented. It shows a round with people at work.')] : null));
  }

  SS.banner();
  SS.loadBoard().then(show);
})();
