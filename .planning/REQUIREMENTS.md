# Requirements and evidence

Evidence is named by test. "Local" means the single-board demo; nothing here is tested across hosted boards or real users.

R1: non-paying users can propose and follow work. A nomination needs only three plain answers; the GitHub template asks four plain questions and no test, license or checker. Evidence: `0.2 a nomination needs only who, goal and worked` and the browser path in `workbench/check_browser.cjs`. Not yet tested with a user who has no agent account.

R2: one effective vote per operator per board and round, even across multiple clients. Local evidence: the regression block, `0.5` sealing tests and the MCP stale-write check. Not tested: concurrent clients on a hosted board, expired grants.

R3: no arbitrary enrollment or permissions inherited across boards. Not tested; there is one local board. Revocation, expiry and cross-board isolation belong to roadmap step 4.

R4: an agent may change roles, not check its own work. Checks are bound to the exact artifact digest. Local evidence: the `0.3` tests (authors of research or any patch cannot check; the check must name the build's digest; the verdict records card, patch and artifact digests). Not tested: author aliases across operators, because operators are not authenticated.

R5: a shift ends on budget, expiry, failure or no eligible work, with no silent retries or billable fallback. Local evidence: the `0.4` lease tests and the repair bound. The board never calls a model. Not tested: a real assistant running a shift.

R6: log only public decisions and evidence needed for the task; no hidden collection. Distinguish acceptance, later use and unknown. Local evidence: the `0.6` ledger tests (one event per operation, no reasons, notes or nomination text) and the `0.7` use tests.

R7: a job is frozen before work starts. Local evidence: the `0.2` tests (lint refuses incomplete cards, the digest equals SHA-256 of canonical JSON in Node and in the browser build).

R8: text from outside the steward is data. Evidence: `workbench/test_mcp.py` files instruction-like nomination text and finds it only under `untrusted_text`.
