# Requirements and evidence

Evidence is named by test. "Local" means the single-board demo. "Public board" means the rules and the arbiter in `board/`, tested on payloads synthesized in the shape of the GitHub REST API; nothing here has yet run on GitHub or with real users.

R1: non-paying users can propose and follow work. A nomination needs only three plain answers; the GitHub template asks four plain questions and no test, license or checker. Evidence: `0.2 a nomination needs only who, goal and worked`, the browser path in `workbench/check_browser.cjs`, and on the public board `1.4 a proposal with the marker or the label and three answers is filed; a missing answer is named once and read again after an edit`. Not yet tested with a user who has no agent account.

R2: one effective vote per operator per board and round, even across multiple clients. Local evidence: the regression block, `0.5` sealing tests and the MCP stale-write check. Public board: `1.1 a login nobody has seen before casts a ballot and the board accepts it`, and the `1.7` tests (in a rehearsal an operator is the login plus the declared assistant; elsewhere the login alone). Not tested: one person with several GitHub accounts, which the board cannot detect.

R3: no arbitrary enrollment or permissions inherited across boards. Public board: roles come only from `board/roles.json` (`1.1 refute: a role comes only from the roles the arbiter recorded`), and work in a counted round needs a steward's approval (`1.12` tests, including the refute: two fresh accounts cannot build and check without approval). Not tested: more than one board.

R4: an agent may change roles, not check its own work. Checks are bound to the exact artifact digest. Local evidence: the `0.3` tests. Public board: `1.7 refute: a rehearsal check is never shown as an independent check` and `1.12 refute`. Not tested: one person behind two approved logins.

R5: a shift ends on budget, expiry, failure or no eligible work, with no silent retries or billable fallback. Local evidence: the `0.4` lease tests and the repair bound. Public board: the `1.14` tests (pause, 30 commands a day per login, blocked logins). The board never calls a model. Not tested: a real assistant running a shift, and the limits under load.

R6: log only public decisions and evidence needed for the task; no hidden collection. Distinguish acceptance, later use and unknown. Local evidence: the `0.6` ledger tests and the `0.7` use tests. Public board: `1.5 a plain comment is a post with its tag and type; the ledger gets one say event with the link`, and `1.13 /use confirmed or /use failed with no note is refused`; the note stays out of the ledger.

R7: a job is frozen before work starts. Local evidence: the `0.2` tests. Public board: `1.3 /admit with a card that fails lint gets a reply naming what is missing`, and `1.13` (a card that changes another project needs consent).

R8: text from outside the steward is data. Evidence: `workbench/test_mcp.py` and `board/test_mcp_server.py` plant instruction-like text and find it only under `untrusted_text`. Public board: `1.3 refute: no comment text reaches a shell`, `1.8 no workflow step puts an expression into a run line`, and `1.8 no code from a pull request or a fork is checked out or run`.

R9: anyone can replay the public board. Evidence: `1.4 the same issues and comments give the same ledger whether the arbiter runs once`, `1.4 replay.cjs rebuilds the problems`, `1.4 a whole round`, and `1.14 every ledger event names the rules version that made it`. Not tested: a ledger written on GitHub.
