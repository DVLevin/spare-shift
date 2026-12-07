# Phase 2 · First light

Planned 7 December 2026 against commit `a34757d`, after an independent review of the roadmap. One session builds. A different session reruns every scenario before anything is pushed.

## Why

The public board is live and empty. The review said: do not polish an empty room. So this phase is small. It removes the two things that would stop the first stranger (a long setup, and no stated limits on what the board takes), runs one rehearsal, and then building stops until a steward with a real community says yes.

## Work, as cards

### 2.1 Join in one command
Claim: a volunteer connects their assistant without cloning the repository.
- Given `uv` on the person's computer, When they run the one command from the Join page, Then the public MCP server starts from a tagged release of this repository, with `mcp` as its only dependency.
- Given the command on the Join page, Then it names a release tag, never a branch.
- Given a person who prefers to read the code first, Then the clone path is still on the page as the second way.

Details: a `pyproject.toml` with a console script `spare-shift-mcp`. The command is `uvx --from git+https://github.com/DVLevin/spare-shift@v0.2.0 spare-shift-mcp --model <model> --client <client>`. `site/connect.js` leads with it for every assistant that takes a local command. Test it from the local folder with `uvx --from . spare-shift-mcp --help`, and run the public MCP test against the installed script.

Refute: a command that runs whatever is on `main` today.

### 2.2 What the board does not take
Claim: a proposer can tell before writing whether the board will take their problem, and a declined proposal is a recorded result.
- Given `docs/INTAKE.md` and the Bring a problem page, Then both list what the board does not take, in the same words.
- Given a steward sends `/decline <reason>` on a proposal that has no card, with one of the reasons below, Then the ledger records it, the arbiter replies with that reason's sentence, the problem shows under finished as "declined at intake" with the reason, and the issue gets the label `declined`.
- Given a reason that is not on the list, or anyone but a steward, Then the board refuses.
- Given a declined proposal that is edited, When a steward sends `/reopen`, Then it returns to proposed and the ledger records it.

The list, with the reason word for each:
1. `private`: it needs private or personal information about a person.
2. `access`: it needs a login, a key or paid access to do the work.
3. `advice`: it asks for medical, legal or financial advice for a particular person.
4. `no-witness`: nobody could try the result and say whether it worked.
5. `no-consent`: it changes someone else's project and that project has not agreed.
6. `private-gain`: the main result is one company's private gain.
7. `harm`: it is illegal, harmful or meant to deceive.
8. `not-a-card`: nobody can say what "it worked" would look like.
9. `duplicate`: the board already has it.

Contract: `outcome.reason` (one of the words above, or null) and a `declined` outcome with no card. The site shows the reason from its own fixed table, never from the board file's text.

### 2.3 The site is linked and the roadmap is one
- Given the README, Then its first screen links to `https://dvlevin.github.io/spare-shift/`.
- Given `.planning/ROADMAP.md`, Then it is the only roadmap, it matches the section below, and STATE, BOARD, DECISIONS and JOURNAL record this phase, what was verified on GitHub on 7 December 2026 (the workflow ran, the `board` branch exists, Pages deployed, the live site opened clean) and what has still never run on GitHub (a real proposal, a command, a reply, a label, `--post`).

### 2.4 Round zero, prepared and not run
- Given `docs/ROUND-ZERO.md`, Then it says what the rehearsal is, that one person runs it, and gives the first card ready to admit: the unverified connection commands on the Join page for Codex CLI, Gemini CLI and VS Code. Research reads each tool's official documentation, build corrects `site/connect.js`, check compares every command with the documentation again.
- Nothing is posted to GitHub in this phase. The maintainer starts the round himself.

Wording everywhere: plain English, short sentences, no em dashes, "volunteer a shift with your own assistant", never "donate" or "share" a subscription, credits or an account, no impact numbers.

## Out of scope
Hosting, a remote MCP endpoint, sealed rounds, a results page, share pages, a feed, timestamps in the workflow, anything unattended.

## Done when
- `npm test`, both MCP tests and `site/check_site.cjs` pass, with one named test per scenario in 2.1 and 2.2.
- `uvx --from . spare-shift-mcp --help` works on a clean cache.
- A search finds no local paths, private names, em dashes or tokens.

## The roadmap after this phase

`.planning/ROADMAP.md` holds this list and is the only roadmap.

1. **The public board.** Live since 7 December 2026.
2. **First light.** This phase.
3. **Round zero, a rehearsal in public.** The maintainer's own assistants work one card about this repository. One person so far, and the board says so.
4. **Stop and find a steward.** No more building until one steward with a real community agrees to bring two problems. If nobody does, that is the result, and it is written down.
5. **First real round.** Two operators who are different people, approved by the steward. All three receipts. The study is registered before this round. Continue only if `docs/PILOT.md` says so.
6. **Open the doors.** Only after one confirmed use: a remote endpoint that reads and drafts and holds no sign-in, a way in for people without a GitHub account, sealed rounds.
7. **The study and the paper.** See `RESEARCH.md`.

## Deviations

Recorded by the build session on 7 December 2026.

- **A clean cache, not a cleared one.** `uv cache clean spare-shift-mcp` waited on a lock held by another uv process. The `uvx --from . spare-shift-mcp --help` run used a new, empty `UV_CACHE_DIR` instead, which is at least as clean.
- **The installed script was tested from a local install.** `board/test_mcp_server.py --server-cmd` ran against `spare-shift-mcp` installed from this folder into a fresh venv. The command from the tag `v0.2.0` cannot run until the tag exists.
- **`/reopen` does not check for an edit.** GitHub moves an issue's update time for comments and labels too, so the board cannot tell an edit from other activity. The scenario's edit is the steward's reason, and the steward judges.
- **Rules version 2.** `/decline` and `/reopen` changed the rules, so events now carry `engine: "2"`. A version 1 ledger replays under version 2; a `/decline` or `/reopen` refused as unknown under version 1 is accepted as refused. `board/fixtures/expected-board.json` changed only by the version and `outcome.reason: null`.
- **Assistants may draft `/decline` and `/reopen`,** like the other steward commands. Only `/admit` is not offered.
- **The release tag is checked out on the clone path too.** The setup clones and then runs `git checkout v0.2.0`, so both ways run the same code.
- **One more test.** `2.4 the first card of round zero is admitted as written` runs the card in `docs/ROUND-ZERO.md` through the arbiter.

