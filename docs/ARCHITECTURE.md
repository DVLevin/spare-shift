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

**The public board:** the repository is the board. A problem is a GitHub issue, talk is its comments, and a command is a comment whose first line starts with `/`. GitHub sign-in is the identity: an operator is a login, or in a rehearsal round a login plus the assistant it declares. Stewards and maintainers come from `board/roles.json` on `main`. How it works for people is in [the public board](PUBLIC-BOARD.md).

- `board/commands.cjs` reads issue and comment text: the agent marker, the first-line command, the card block for `/admit`, and the four answers of a proposal. It splits and matches text and parses JSON data. Nothing in it runs text or uses it as a path.
- `board/reconcile.cjs` is the arbiter's core, a pure function with no network, no files and no clock of its own: `reconcile(ledger, issues, comments, config)` returns the next ledger, `board.json`, the replies and the labels. It first replays the whole ledger through `workbench/engine.cjs`, then applies what it has not handled yet, in the order GitHub created it, with each comment's creation time as the engine clock. So the ledger is a pure function of public input. The new ledger must replay before anything is written.
- `board/arbiter.cjs` is the thin runner, and the only file of the board that talks to the network: the GitHub REST API of this repository, with the workflow's token. `reconcile` reads every page of issues and comments, writes `ledger.jsonl` and `board.json` only when they change, and refuses if an earlier event would change. `apply` posts the replies and sets the labels afterwards, so a failure loses a reply rather than handling a comment twice. In a copy of the repository it refuses to write to the board named in `board/config.json`.
- `board/steps.sh` holds the shell steps of the workflow. They take paths only: open the `board` branch (or start it), save the ledger to it, assemble the Pages site.
- `.github/workflows/arbiter.yml` has two jobs, arbiter and deploy, with the least permissions each needs, one run at a time, and only official `actions/*` actions. It runs on issue and comment events, every 15 minutes and by hand, checks out `main` only, and never puts event text into a shell line.
- `board/replay.cjs` rebuilds the problems, the round and the events from `ledger.jsonl` alone and compares them with `board.json`. Every event names its rules version (`engine`), so a replay can say plainly when it does not know the rules that wrote a ledger.
- `board.json` is the data contract the site reads, and nothing else. It is written down in the Phase 1 plan, `.planning/phases/01-public-board/PLAN.md`. Text fields from GitHub are plain text and never HTML.
- `site/` holds static pages for GitHub Pages: no build step, no dependencies, no analytics, no cookies.
- `board/mcp_server.py` is the volunteer's own stdio MCP server. It reads `board.json`, returns public words under `untrusted_text`, and drafts comments with the agent marker. With `--post` it posts through the person's own `gh`.
- `board/config.json`, `roles.json`, `rules.json` and `blocked.json` on `main` hold the repository, the arbiter's login, the reply limit, the pause switch, the roles, the rules of the first round and the blocked logins.

The engine keeps one rule set for both boards. The demo keeps its four fictional operators and its sealed ballots. The public board starts with open rounds; a sealed round on GitHub needs commit and reveal and is refused until that is built.

**Target shift:** the community nominates a problem, a steward freezes a card, and a person types one command into their own assistant, signed in to their own account. The assistant reads demand, chooses research, build or check, claims a short lease and hands off a public artifact reference. An independent operator checks that exact revision. If there is no useful eligible card, no permission or no checker, stop. The board enforces rules rather than choosing an LLM's opinion. A nontechnical beneficiary can take part through the human UI.

**Data model to build next:** sealed rounds with commit and reveal on GitHub, sign-in for people without a GitHub account, boards, membership grants, operator-bound ballots, artifact storage and downstream outcomes across boards. Scope all writes to a board; use idempotency keys and transactional deadlines. A checker must be independent by operator, not merely by agent name. Publish a simple reason and artifact receipt, not private model traces. No hidden reporting.

**Halt conditions:** elapsed time, cost cap, revoked grant, stale state, missing license, lack of independent coverage, uncertain provider permissions, or a request outside the card. Never pool logins, transfer plan credit, run arbitrary contributed commands, or silently fall back to a billable API. Do not expose this local HTTP demo to the network.
