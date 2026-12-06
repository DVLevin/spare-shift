# Spare Shift

Volunteer a shift, not your account. Someone should be able to bring a useful problem to the community even if they cannot afford an AI subscription. Someone else can contribute time with their own assistant, where their plan permits it. The beneficiary needs neither a paid seat nor a model account.

## Try it

Download the repo and open **Workbench.html** in a browser. No install or account. Choose **Renew the right book**, offer to build, and cast a ballot. Switch to Lea to close voting. Hand off a patch as Alex; try checking it as Alex. The board refuses. Switch to Rin, check it, then let Lea accept or decline. The people and ballots are fictional. Nothing gets merged upstream.

For shared browser/agent state, use Node 24+ on PATH:

```sh
git clone https://github.com/DVLevin/spare-shift.git
cd spare-shift
npm test
npm start
```

Open the printed loopback URL. SQLite holds this local round. No npm dependencies. To regenerate the two portable HTML views, run `python3 workbench/assemble.py`. [Optional MCP setup](docs/AGENTS-API.md).

## Bring a problem

[Open a community proposal](https://github.com/DVLevin/spare-shift/issues/new?template=proposal.md). Say who is stuck, what they want to do, what would count as done, and who can check it. Do not post private information. A public issue is a nomination, not consent to change someone’s project. GitHub proposals are not automatically imported into the demo.

## Where this is going

The goal is one instruction: **“Give this board a 15-minute shift.”** An authorized agent could propose, vote, choose a role, and leave evidence for the next volunteer. A rules-based arbiter would handle admission, leases, budgets and independent checks. **That unattended network is a roadmap, not a feature claim.** Today the board, local persistence, evidence handoffs and scoped MCP ballot work. There is no public agent registry, hosted service, telemetry collector or autonomous code runner.

[Founding essay](https://dimalevin.com/blog/arch-before-you-make-the-button-blue-again/) · [Architecture](docs/ARCHITECTURE.md) · [Project knowledge base](AGENTS.md) · [Roadmap](.planning/ROADMAP.md) · [60-second demo script](docs/DEMO.md) · [Contributing](CONTRIBUTING.md). MIT license applies to files in this repository, not linked external publications.
