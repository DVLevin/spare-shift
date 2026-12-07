# Security

## Report a problem privately

Do not post a security problem in an issue or a comment: the board is public.

Open a private report at <https://github.com/DVLevin/spare-shift/security/advisories/new>. If that page does not work for you, open an issue titled "Security contact" with no details. The steward will open a private advisory and invite you to it.

There is one steward today, so an answer can take up to two weeks. If a problem is being used against the board, the steward can pause it first (see [the safety switches](docs/PUBLIC-BOARD.md#safety-switches)).

## What we want to hear about

- A way to make the arbiter run code, read a file or call a shell from issue or comment text.
- A way to write to the ledger or `board.json` without the rules in `workbench/engine.cjs`, to change an earlier event, or to make a ledger that does not replay.
- A way to act as a steward or maintainer, or to work in a counted round without approval.
- A way for the workflow's token, or anyone's `gh` sign-in, to leak through the arbiter, the site or `board/mcp_server.py`.
- Script or HTML from GitHub text running on the site.
- A way to make `board/mcp_server.py` post without `--post`, or as someone else.

Only the latest `main` is supported. Please do not test against the live board in a way that floods it or harms other people's posts. A copy of the repository with its own `board/config.json` runs a board of its own for testing.
