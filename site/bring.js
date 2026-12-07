/* Bring a problem: five plain fields become a prefilled GitHub issue. The page itself sends nothing. */
'use strict';
(function () {
  const SS = window.SS;
  const NEW_ISSUE = 'https://github.com/' + SS.REPO + '/issues/new';
  // The arbiter parses this body. Keep the marker, the headings and the blank lines exactly as they are.
  const QUESTIONS = [
    ['who', '**1. Who is stuck?**', true],
    ['trying', '**2. What are they trying to do?**', true],
    ['worked', '**3. What would "it worked" look like?**', true],
    ['witness', '**4. Who could tell us whether it worked?**', false],
  ];
  const form = document.getElementById('proposal');
  const field = (name) => document.getElementById('f-' + name);
  const status = document.getElementById('form-status');
  const preview = document.getElementById('preview-text');
  const clean = (s) => String(s).replace(/\r\n?/g, '\n').trim();

  function body() {
    const parts = ['<!-- spare-shift:proposal v1 -->'];
    for (const [name, heading] of QUESTIONS) parts.push(heading, '', clean(field(name).value), '');
    return parts.join('\n').replace(/\n+$/, '');
  }
  function url() {
    const q = 'template=proposal.md&title=' + encodeURIComponent(clean(field('title').value)) + '&body=' + encodeURIComponent(body());
    return NEW_ISSUE + '?' + q;
  }
  function check() {
    const errors = [];
    const need = [['title', 'Give the problem a short name.']].concat(QUESTIONS.filter((q) => q[2]).map((q) => [q[0], 'Answer this one, even in a few words.']));
    for (const [name, msg] of need) {
      const el = field(name);
      const empty = !clean(el.value);
      el.setAttribute('aria-invalid', empty ? 'true' : 'false');
      document.getElementById('f-' + name + '-err').textContent = empty ? msg : '';
      if (empty) errors.push(el);
    }
    return errors;
  }
  function update() {
    preview.textContent = 'Title: ' + clean(field('title').value) + '\n\n' + body();
  }
  // For someone without a GitHub account: copy the answers to send to a person who can file them.
  document.getElementById('go').after(SS.copyButton('Copy my answers', () => preview.textContent, status));
  form.addEventListener('input', (ev) => {
    update();
    if (ev.target.getAttribute('aria-invalid') === 'true' && clean(ev.target.value)) {
      ev.target.setAttribute('aria-invalid', 'false');
      const err = document.getElementById(ev.target.id + '-err');
      if (err) err.textContent = '';
    }
  });
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const errors = check();
    if (errors.length) {
      status.textContent = errors.length === 1 ? 'One field needs an answer.' : errors.length + ' fields need an answer.';
      errors[0].focus();
      return;
    }
    const target = url();
    if (target.length > 7500) {
      status.textContent = 'The answers are too long for one GitHub link. Please shorten them a little.';
      return;
    }
    status.textContent = 'Opening GitHub…';
    window.location.assign(target);
  });
  update();
})();
