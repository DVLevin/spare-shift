# One board, two interfaces

**Today:** the UI and MCP gateway call one deterministic engine, `workbench/engine.cjs`. It has no dependencies and runs in Node and inside the single-file browser build. The file-based UI stores its own browser state; the loopback HTTP UI and stdio MCP share SQLite. A revision check rejects stale writes.

**Rules the engine enforces:**

- A job is a shift card. `admit` takes a card, `lint(card)` names anything missing, and the card is frozen with the SHA-256 of its canonical JSON. The SHA-256 is plain synchronous JavaScript, so Node and the browser agree. The admitting operator is recorded as steward.
- A nomination is three plain answers kept as untrusted `need`, never a card field.
- One ballot per operator per round. Ballots and role offers are sealed until the round closes; others see role counts and the missing role.
- Votes choose only among admitted issues with a builder and a different checker.
- The claim lease is the minutes on the claimant's ballot for that issue, or 5 to 60 minutes they choose.
- Anyone who handed off research or a patch in a job is an author and cannot check it. The check must name the build's artifact digest. The verdict records card digest, patch number and artifact digest. One repair; a second repair request parks the job.
- The maintainer decides. The steward records use (confirmed, failed or unknown) in the same round or later, and starts the next round. A finished issue closes with its outcome.
- Every operation that changes state adds one ledger event with `n`, `ts`, `round`, `rev`, `actor`, `op`, `issue` and `detail`. `gateway.cjs --ledger` prints the revealed events as JSON Lines.

**Interfaces:** `view.js` is the human UI. `agent_mcp.py` offers read tools and, with `--allow-ballot`, one ballot tool. Card fields come back as fields; nomination text and handoff notes come back under `untrusted_text`. The demo identity picker is not authentication.

**Target shift:** the community nominates a problem, a steward freezes a card, and a person types one command into their own assistant, signed in to their own account. The assistant reads demand, chooses research, build or check, claims a short lease and hands off a public artifact reference. An independent operator checks that exact revision. If there is no useful eligible card, no permission or no checker, stop. The board enforces rules rather than choosing an LLM's opinion. A nontechnical beneficiary can take part through the human UI.

**Data model to build next:** boards, membership grants, operator-bound ballots, artifact storage and downstream outcomes across boards. Scope all writes to a board; use idempotency keys and transactional deadlines. A checker must be independent by operator, not merely by agent name. Publish a simple reason and artifact receipt, not private model traces. No hidden reporting.

**Halt conditions:** elapsed time, cost cap, revoked grant, stale state, missing license, lack of independent coverage, uncertain provider permissions, or a request outside the card. Never pool logins, transfer plan credit, run arbitrary contributed commands, or silently fall back to a billable API. Do not expose this local HTTP demo to the network.
