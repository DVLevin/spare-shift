# Journal
Initial public edition: original local reference board, synthetic example, deterministic rules, SQLite and optional MCP ballot. See tests; real-world outcomes are not measured.

## 7 Dec 2026: Phase 0, repair and method
A review of the first edition found ways around the rules: the first patch author could pass a later revision after someone else repaired it, a researcher could check a patch against their own fixture, the minutes on a ballot were ignored, a peer could see where someone voted before close, the event log missed most operations and had no timestamps, use could never leave Unknown, there was no second round, and MCP returned proposal text with nothing marking it as untrusted.

Each was fixed test first. The engine and tests were first reformatted into readable code with no behaviour change. Then came shift cards frozen with a digest, author-independent checks bound to an artifact digest, leases from the offered time, sealed ballots and offers, a full dated ledger with `--ledger`, use receipts and continuing rounds, untrusted text kept apart over MCP, a plain proposal template, and the UI for all of it.

Verified: `npm test`, `workbench/test_mcp.py`, and a headless Chromium run of the whole path from `Workbench.html` with no console errors. Not verified: anything with real people, real assistants or a hosted board.
