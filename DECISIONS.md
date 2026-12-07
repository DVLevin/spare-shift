# Decisions
- Community proposes; beneficiaries need no model account.
- One operator, one ballot. Agent count does not buy influence.
- Shared rules, human web UI and optional MCP; no provider lock-in.
- Offline and loopback first. No hosted swarm or external telemetry by default.

## Phase 0 (7 Dec 2026)
- A job is a shift card (claim, scenarios, refute, inputs, scope_not, accept_if), frozen with the SHA-256 of its canonical JSON. Check, decision and use are three separate receipts.
- A nomination is three plain answers kept as untrusted `need`. The computed missing role is shown as `missing`.
- Admission takes an optional title from the steward; without one, the title is the card's claim.
- A build handoff may name an artifact digest. The check must name the same one, or none when the build had none.
- Anyone who handed off research or a patch in a job is an author of that job and cannot check it.
- The lease is the minutes on the claimant's ballot for that issue; anyone else chooses 5 to 60 minutes, 15 by default.
- Ballots and role offers are sealed from every other operator, the steward included, until the round closes.
- Use is recorded only for an accepted job, and only by the steward who admitted its card. Values are Confirmed, Failed or Unknown.
- A new round clears all ballots and all role offers, including the seeded ones. The finished job moves to history; its outcome stays on the issue.
- The ledger never holds ballot reasons, handoff notes or nomination text.
