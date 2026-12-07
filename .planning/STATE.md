# State

7 December 2026, after Phase 1 (the public board) was built and before its first push to GitHub.

**Exists:** the local reference board of Phase 0, unchanged for the demo. The public board on top of the same engine: commands read from GitHub comments (`board/commands.cjs`), a pure reconciler (`board/reconcile.cjs`), a thin runner that is the board's only network code (`board/arbiter.cjs`), the shell steps of the workflow (`board/steps.sh`), one workflow with two jobs, arbiter and deploy (`.github/workflows/arbiter.yml`), a replay tool (`board/replay.cjs`), safety switches in `board/config.json` and `board/blocked.json`, and a local MCP server for a volunteer's own assistant (`board/mcp_server.py`). The site (card 1.10) is built by a separate session on its own branch. Docs: `docs/PUBLIC-BOARD.md`, `docs/PARTICIPANTS.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`.

**Verified on 7 December 2026, on Node 26 and Python 3.14:**

- `npm test` passes: the 37 tests of Phase 0, unchanged, and 47 public board tests, one or more per scenario of cards 1.1 to 1.8 and 1.12 to 1.14.
- `python board/test_mcp_server.py` passes, 40 tests, and `python workbench/test_mcp.py` passes, both with `mcp==2.0.0`. The MCP test uses a fake `gh` and reaches no network.
- The arbiter ran on synthesized payloads from an empty board through a whole round and into the next, and `replay.cjs` agreed with it (`1.4 a whole round`).
- The runner was tested against a fake GitHub API: every page read, writes only on change, replies and labels applied after the ledger, and a copy of the repository refused (`1.8 the runner reads every page`).
- `steps.sh` created the `board` branch in a local bare repository, added to it on the next run, and assembled the Pages folder (`1.8 when the board branch does not exist`).
- The workflow file was checked by test: no expression in a run line, `main` only, least permissions per job, one run at a time, only `actions/*` actions.

**NOT VERIFIED (needs the first push):**

- The workflow running on GitHub at all, and the action versions it names resolving.
- Pages set to deploy from GitHub Actions, and the `github-pages` environment.
- The `board` branch created on GitHub by the first run.
- Labels created, and replies posted, on real issues.
- The 15 minute schedule firing.
- The arbiter and GitHub's rate limits under load.
- `board/mcp_server.py --post` against a real `gh`.
- The site live at the address in `board/config.json`, reading the real `board.json`.
- Private vulnerability reporting turned on for the address in `SECURITY.md`.

**Not verified or not built:**

- Test payloads are synthesized in the shape of the GitHub REST API, not recorded from GitHub.
- No real round, no beneficiaries recruited, no maintainer has agreed to a pilot. No free-compute or impact claims.
- One person can hold several GitHub accounts, and the board cannot tell. In a counted round the steward's approval is the only check on who works.
- Sealed rounds on GitHub are not built; `/next sealed` is refused.
- Fixed on 7 December 2026: a filed proposal that later leaves the issue list (the issue is deleted, or loses its label and has no marker) gets a `shelve` event and leaves `board.json`; replay agrees. Tested in `board/test_board.cjs`.
- A reply that fails to post, or one over the limit of 20 a run, is lost and not retried.
- The local demo: operators are not authenticated, the reset replaces the board without a ledger event, and a store from the old schema is replaced by a fresh seed.
- `check_browser.cjs` is not part of `npm test`; it needs an installed Playwright.

Next: the first push, then check every item above. Then roadmap step 2, round zero, a rehearsal in public. See BOARD.md.
