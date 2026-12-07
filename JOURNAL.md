# Journal
Initial public edition: original local reference board, synthetic example, deterministic rules, SQLite and optional MCP ballot. See tests; real-world outcomes are not measured.

## 7 Dec 2026: Phase 0, repair and method
A review of the first edition found ways around the rules: the first patch author could pass a later revision after someone else repaired it, a researcher could check a patch against their own fixture, the minutes on a ballot were ignored, a peer could see where someone voted before close, the event log missed most operations and had no timestamps, use could never leave Unknown, there was no second round, and MCP returned proposal text with nothing marking it as untrusted.

Each was fixed test first. The engine and tests were first reformatted into readable code with no behaviour change. Then came shift cards frozen with a digest, author-independent checks bound to an artifact digest, leases from the offered time, sealed ballots and offers, a full dated ledger with `--ledger`, use receipts and continuing rounds, untrusted text kept apart over MCP, a plain proposal template, and the UI for all of it.

Verified: `npm test`, `workbench/test_mcp.py`, and a headless Chromium run of the whole path from `Workbench.html` with no console errors. Not verified: anything with real people, real assistants or a hosted board.

## 7 Dec 2026: Phase 1, the public board
The owner decided that people must be able to see the board before any round. So the repository became the board. A proposal is an issue, talk is its comments, a command is a comment whose first line starts with `/`, and a workflow, the arbiter, reconciles them through the same engine into an append-only ledger on the branch `board`. Anyone can replay it with `node board/replay.cjs ledger.jsonl`.

Built test first, card by card: anyone signed in to GitHub is an operator, with roles only from `board/roles.json` (1.1); the rules of every round are recorded and every round before the registration is a pilot (1.2); commands for the whole loop, with one reply per refusal (1.3); a pure reconciler and a replay tool (1.4); tagged talk whose words stay out of the ledger (1.5); objections answered before a round closes (1.6); rehearsal rounds marked as one person with several assistants (1.7); the workflow (1.8); a local MCP server for a volunteer's own assistant that drafts by default (1.9). An independent review added cards 1.12 to 1.14: a steward's approval to work in a counted round, receipts that name their evidence, and safety switches. The site (1.10) is built by a separate session. The docs (1.11) came last: `docs/PUBLIC-BOARD.md`, a participants notice, a security policy and a code of conduct.

Verified: `npm test` (37 Phase 0 tests unchanged, 47 public board tests), `board/test_mcp_server.py` (40 tests) and `workbench/test_mcp.py`, on Node 26 and Python 3.14. A whole round on synthesized payloads replays to the same board. Not verified: anything on GitHub itself, since nothing is pushed yet. STATE lists every item. Found while writing the docs and fixed: a proposal that leaves the issue list now gets a `shelve` event, so replay agrees with the board.

## 7 Dec 2026: Phase 2, first light

The public board went live with the push of `a34757d`: the workflow ran, the `board` branch was created, Pages deployed, and the site opened clean on eight views. The board is empty. An independent review said not to polish an empty room, so this phase only removes what would stop the first stranger.

Built test first, card by card. 2.1: the public MCP server is a package, and the Join page leads with one `uvx` command from the tag `v0.2.0`; the clone path is the second way. 2.2: nine reasons the board does not take, in the same words in `docs/INTAKE.md`, on the Bring a problem page, in the arbiter's replies and in the site's table; `/decline <reason>` and `/reopen`, with replay. 2.3: the README links the live site, and `.planning/ROADMAP.md` is the only roadmap. 2.4: `docs/ROUND-ZERO.md` prepares the rehearsal and its first card. Nothing was posted to GitHub.

Verified: `npm test` (37 and 54 tests), `board/test_mcp_server.py` (40, by path and against the installed script), `workbench/test_mcp.py`, `site/check_site.cjs` (14 groups), and `uvx --from . spare-shift-mcp --help` on an empty uv cache. Not verified: the command from the tag on GitHub, and every command, reply and label on real issues.

