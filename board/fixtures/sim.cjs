'use strict';
// A tiny stand-in for GitHub in tests: timed changes to issues and comments, a snapshot of what the
// REST API would list at a given minute, and the arbiter's own replies fed back as bot comments.
const P = require('./payloads.cjs');

class GitHub {
  constructor(t0) {
    this.t0 = t0;
    this.ops = [];
    this.seq = 0;
  }
  iso(m) {
    return new Date(this.t0 + m * 60000).toISOString().replace('.000Z', 'Z');
  }
  // Comment ids grow with time, as on GitHub.
  id(m) {
    return 4000000000 + Math.round(m * 1000) * 100 + (this.seq++ % 100);
  }
  at(m, fn) {
    this.ops.push({ m, k: this.ops.length, fn });
  }
  open(n, m, o) {
    this.at(m, (w) => w.issues.set(n, P.issue(n, { ...o, at: this.iso(m) })));
  }
  editIssue(n, m, body) {
    this.at(m, (w) => Object.assign(w.issues.get(n), { body, updated_at: this.iso(m) }));
  }
  // Closed by its own author unless the test says who. GitHub names the closer in closed_by.
  close(n, m, reason = 'completed', by = null) {
    this.at(m, (w) => {
      const i = w.issues.get(n);
      Object.assign(i, { state: 'closed', state_reason: reason, closed_by: P.user(by || i.user.login), closed_at: this.iso(m), updated_at: this.iso(m) });
    });
  }
  reopen(n, m) {
    this.at(m, (w) => Object.assign(w.issues.get(n), { state: 'open', state_reason: 'reopened', closed_by: null, closed_at: null, updated_at: this.iso(m) }));
  }
  react(n, m, plus1) {
    this.at(m, (w) => {
      const r = w.issues.get(n).reactions;
      r['+1'] = plus1;
      r.total_count = plus1;
    });
  }
  say(n, m, by, body) {
    const id = this.id(m);
    this.at(m, (w) => {
      w.comments.set(id, P.comment(id, n, { by, at: this.iso(m), body }));
      const i = w.issues.get(n);
      if (i) Object.assign(i, { comments: i.comments + 1, updated_at: this.iso(m) });
    });
    return id;
  }
  edit(id, m, body) {
    this.at(m, (w) => Object.assign(w.comments.get(id), { body, updated_at: this.iso(m) }));
  }
  remove(id, m) {
    this.at(m, (w) => w.comments.delete(id));
  }
  snapshot(m) {
    const w = { issues: new Map(), comments: new Map() };
    for (const op of this.ops.slice().sort((a, b) => a.m - b.m || a.k - b.k)) if (op.m <= m) op.fn(w);
    const clone = (x) => JSON.parse(JSON.stringify(x));
    return {
      issues: clone([...w.issues.values()].sort((a, b) => b.number - a.number)),
      comments: clone([...w.comments.values()].sort((a, b) => a.id - b.id)),
    };
  }
  // Run the arbiter at minute m. Its replies appear on GitHub at that minute.
  run(R, m, ledger, config) {
    const snap = this.snapshot(m);
    const out = R.reconcile(ledger, snap.issues, snap.comments, { ...config, as_of: this.iso(m), built: this.iso(m) });
    out.replies.forEach((r) => this.say(r.issue, m + 0.01, P.ARBITER_LOGIN, r.body));
    return out;
  }
}

module.exports = { GitHub };
