# State

7 December 2026, after Phase 2 (first light) was built locally and before it is pushed. The tag `v0.2.0` does not exist yet; the maintainer creates it when he pushes.

**Exists:** the local reference board of Phase 0, unchanged for the demo. The public board of Phase 1, live on GitHub since the push of `a34757d`. Phase 2 on top: the public MCP server as the package `spare-shift-mcp` (`pyproject.toml`), started in one `uvx` command from a release tag, with the clone path as the second way; `/decline <reason>` and `/reopen` at intake, with the nine reasons in `docs/INTAKE.md` and on the Bring a problem page; rules version 2; one roadmap in `.planning/ROADMAP.md`; round zero prepared in `docs/ROUND-ZERO.md` and not run.

**Verified on GitHub on 7 December 2026,** by the session that pushed `a34757d`: the `Arbiter` workflow ran on the push and passed; the `board` branch was created; Pages deployed from the workflow; the live site at https://dvlevin.github.io/spare-shift/ opened clean in a headless browser on eight views; the published board is empty, round R-01, open, rehearsal, pilot.

**Verified locally for Phase 2, on 7 December 2026:**

- `npm test` passes: 37 rule tests of Phase 0, unchanged, and 55 public board tests, one named test per scenario of cards 2.1 and 2.2 among them, and one that admits the first card of round zero as written.
- `python board/test_mcp_server.py` passes, 40 tests, by path and against the installed `spare-shift-mcp` script (`--server-cmd`). `python workbench/test_mcp.py` passes.
- `site/check_site.cjs` passes, 14 groups, including the one command, the clone path and a problem declined at intake.
- `uvx --from . spare-shift-mcp --help` works on an empty uv cache. The wheel holds one module, `spare_shift_mcp.py`; its only declared dependency is `mcp==2.0.0`.

**Never yet run on GitHub:** a real proposal, a command, a reply, a label other than `proposal`, the 15 minute schedule under load, `--post` with a real `gh`, `/decline` and `/reopen`, and the `uvx` command from the tag `v0.2.0` (the tag does not exist until the push).

**Still not verified after the first push:**

- The arbiter and GitHub's rate limits under load.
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

Next: the maintainer reruns every Phase 2 scenario, pushes, and creates the tag `v0.2.0`. Then roadmap step 3, round zero, which he starts himself. Then step 4: stop and find a steward. See BOARD.md and `.planning/ROADMAP.md`.
