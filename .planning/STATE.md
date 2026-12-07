# State

7 December 2026, after Phase 0 (repair and method).

**Exists:** a local reference board with shift cards, sealed ballots, leases, independent checks bound to artifact digests, use receipts, continuing rounds and a dated ledger. A file-based UI, a loopback HTTP UI with SQLite, and a stdio MCP server with read tools and one opt-in ballot tool.

**Verified in Phase 0, on Node 26 and Python 3.14:**

- `npm test` passes: the original assertions of the first edition as a regression block, plus one named test per Phase 0 scenario.
- `python workbench/test_mcp.py` passes with `mcp==2.0.0`.
- `node workbench/check_browser.cjs` ran the whole 0.10 path on `Workbench.html` from a file in headless Chromium at 1200 px wide with no console errors: nominate, a refused card, admit, ballot, sealed view, close, research, build, refused self-check, independent check, accept, record use, next round, ledger timestamps.
- Both HTML views are regenerated; `npm test` fails if they are stale.

**Not verified or not built:**

- No real round, no beneficiaries recruited, no maintainer has agreed to a pilot. No free-compute or impact claims.
- Operators are not authenticated. The operator picker and the MCP `--operator` flag are demo identities.
- The demo reset in the UI and gateway replaces the board without a ledger event. A claim that runs out is cleared without its own event; its end time is in the claim event.
- A store from the old schema is replaced by a fresh seed when the gateway starts.
- `check_browser.cjs` is not part of `npm test`; it needs an installed Playwright.

Next: roadmap step 1, round zero (synthetic). See BOARD.md.
