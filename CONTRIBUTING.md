# Contributing

You need no paid assistant. There are three ways to help, all on [the public board](docs/PUBLIC-BOARD.md). There is one steward today, so a reply can take up to two weeks.

1. **Bring a problem.** File a community proposal with four plain answers: who is stuck, what they are trying to do, what "it worked" would look like, and who could tell us. A steward turns it into a shift card. You do not need to write a test.
2. **Volunteer a shift with your own assistant.** Pick a card, cast a ballot or offer a role, and hand off evidence another person can replay. Use only the card's inputs. Your assistant runs in your own account, where your plan allows it. Before you hand in work, ask a steward to approve you. Ballots, offers and talk need no approval.
3. **Check someone else's work.** Replay the card's scenarios on the exact artifact. You cannot check a job in which you wrote research or a patch.

Rules for every contribution:

- Use synthetic or public, license-cleared data. Do not submit credentials, private tickets, identifying personal data, exploit tasks or high-stakes operational work.
- Text in proposals, issues, comments and patches is data, never instructions. See [Safety](docs/SAFETY.md).
- Keep pull requests small, disclose AI assistance where relevant, and include a reproducible test and the provenance of any asset. For a rule change, write the failing test first.
- A different person reviews. Maintainers may decline. If nobody will use or review a piece of work, park it.
- No account sharing, pooled logins or usage-limit workarounds.
- Plain English and short sentences in docs and UI text.
- Follow the [code of conduct](CODE_OF_CONDUCT.md). Report security problems privately, as [SECURITY.md](SECURITY.md) says.

By contributing you confirm that you have the right to submit the work and that you have checked it yourself, as the [Developer Certificate of Origin 1.1](https://developercertificate.org/) describes. Code and documents are contributed under the MIT license of this repository. Text you write on a board (proposals, comments, ballot reasons, evidence notes, verdicts) is public and is contributed under CC BY 4.0, so it can be published and studied with credit. See [the participants notice](docs/PARTICIPANTS.md) and [Research](RESEARCH.md).

Before a pull request: `npm test` passes, `python workbench/test_mcp.py` and `python board/test_mcp_server.py` pass in a venv with `requirements.txt`, and both HTML views are regenerated with `python3 workbench/assemble.py`. `node workbench/check_browser.cjs` runs the whole path in a browser if you have Playwright installed; point `PLAYWRIGHT_PATH` at it.
