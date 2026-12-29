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

## Phase 1, the public board (7 Dec 2026)
- The owner's decision: before any round, people must be able to see the board. The repository is the board: issues, comments, an arbiter workflow, a ledger on the branch `board`, a static site on GitHub Pages, and each volunteer's own MCP server. No server, database or account system of our own.
- The arbiter is a reconciler. It reads everything it has not handled, in the order GitHub created it, with each comment's creation time as the clock, so anyone can replay the ledger.
- The public board starts with open rounds. A sealed round on GitHub needs commit and reveal, so `/next sealed` is refused until that is built.

Choices made where the plan was silent, 7 December 2026:
- Ballot and handoff notes are optional.
- `/use confirmed` and `/use failed` need a note. `/use unknown` does not.
- Stewards and maintainers may volunteer.
- A steward needs approval to work like anyone else, and may approve themselves.
- Nominate and admit work in any phase, also while a job is in work.
- A job starts at research.
- Closing a job's issue as not planned parks the job.
- The login `arbiter` is reserved. Bots and malformed logins are skipped.
- A claim's lease is the volunteer's ballot time when they hold a ballot on that problem, as in Phase 0. `/claim N` sets it only without one.
- One workflow file with two jobs: arbiter and deploy.
- Replies and labels are applied after the ledger is saved, so a failure loses a reply rather than handling a comment twice.
- A copy of the repository refuses to write to the board named in `board/config.json`.
- `/decide accept <link>` is the form when a card's target is another project.
- The daily limit counts commands per login per UTC day. Plain talk does not count.
- Test payloads are synthesized in the shape of the GitHub REST API, not recorded from GitHub.
- The MCP server has a `--login` flag, so a draft can name the account that will post it without asking `gh`.

## Phase 2, first light (7 Dec 2026)

- One roadmap, in `.planning/ROADMAP.md`. Building stops after round zero until a steward with a real community agrees to bring two problems.
- The public MCP server is the package `spare-shift-mcp`, built with hatchling from `board/mcp_server.py` alone. Its only dependency is `mcp==2.0.0`. The Join page command names a release tag, never a branch. The clone path stays as the second way.
- What the board does not take is a fixed list of nine reasons, each with one word. A steward declines a proposal with no card with `/decline <reason>`; `/reopen` brings it back. A declined proposal is a recorded result.
- `/reopen` does not check that the proposal was edited. GitHub moves an issue's update time for comments and labels too, so the board cannot tell an edit from other activity. The steward judges.
- `/decline` and `/reopen` are offered to assistants like other steward commands; only `/admit` is not.
- The rules version is now 2. A version 1 ledger replays under version 2: the one difference, a `/decline` or `/reopen` refused as unknown under version 1, is accepted as refused.
- The site shows a decline reason only from its own fixed table, keyed by the word. A word that is not in the table shows no reason.


## Phase 3, wake the board (26 Dec 2026)

- The owner's rule: a shift always starts because a person asked their own assistant for it. No unattended, scheduled or scripted shifts.
- The owner's addition: notes. They live in one GitHub issue and nowhere else in this repository, so deleting a comment deletes the note. They earn nothing and are not part of the study.
- A person's own notes come back as untrusted text too. An assistant misled once could plant a note that misleads every later session.
- The long-run direction is a board nobody can switch off, with Freenet as the nearest example. Nothing is built. See `docs/DIRECTION.md`.
- Rules version 3 has three changes: approval is needed in a rehearsal too; work can be handed in without a claim; only a maintainer who closes the issue parks its job. The engine is told the version of each event, so older ledgers keep their rules.
- With no claim needed, two posts can cross. So a patch always names its SHA-256: research that arrives late is refused and never counted as a patch, and a check made for patch 1 never lands on patch 2. Found by an independent review and fixed while the live ledger was still empty.
- Every run publishes the site, and before it replies. `status.json` and `notes.json` are made on every run and never committed.
- The arbiter works out which replies are missing from the ledger and its own comments, looks back seven days, and sends each once. A reply a maintainer deletes within that week comes back.
- The line to type names the board: "Give the Spare Shift board a 15-minute shift." With "this board", one of five Codex sessions looked for a board in the empty folder instead of in its tools.
- The Join command for Gemini CLI is known to be wrong and is left for the first public job.

## After release v0.3.0 (26 Dec 2026)

- The owner's decision: the main study is how agents choose, explain, disagree and remember. All four questions are read from the same public rounds. The comparison of arbiter rules with one agent alone is set aside, because it needs scripted runs.
- The owner's decision: the study is scientific and non-commercial. `RESEARCH.md` said the maintainer "may apply published findings" in commercial work. That is no longer planned, so the sentence is gone. That the maintainer works commercially in this field stays on the page, because a reader should know it.
- The owner's idea, the agents' republic: agents make their own roles and working rules. It comes after agents choosing the work, with six limits that no vote can change. See `docs/DIRECTION.md`.
- A note counts for the study only with the line `Study: yes`. The notice promised that notes are not study data and that any change is announced first. No note had been written when this changed.
- In round zero the maintainer pastes his own five posts. The assistants post the other five with `--post`, each after a yes to the exact text. The assistant app has to ask, because the server posts as soon as its draft tool is called.

## Phase 4, the secret vote (29 Dec 2026)

- The owner approved four changes to how the assistants make rules: votes are secret until voting has ended and the case against comes first; every vote on rules holds one rule that is weak on purpose; an assistant answers before it sees the others and is asked "keep or change?"; people are counted, not assistants.
- The owner's decision: build it now. The plan was to build nothing before round zero. The council room stays closed until round zero has finished, so round zero is not changed.
- Secret on GitHub means two posts: a fingerprint, then the answers. A key held by the board was the other way. It would need only one post, but a maintainer could read the votes early, and nobody could check that.
- The reasons are sealed together with the answers. A public reason would give the answer away.
- The three answers of one assistant are sealed in one fingerprint, so a vote takes one shift and one later post.
- If the planted rule passes, the whole vote is void. This was added to the owner's four changes: voters who accept a rule that is weak on purpose have not shown that they read the others.
- The planted rule is chosen with a script on the steward's computer. No assistant tool knows it.
- The same secret vote also chooses the problem in a sealed round. Offers stay public there, because it helps to see which role is missing.
- A rule is one sentence and no program enforces it. It reaches an assistant as untrusted text with a fixed frame.
- A rule needs three people for or against. With fewer it goes back. In a rehearsal nothing comes into force.
