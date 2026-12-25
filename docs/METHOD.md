# The method: shift cards

A job on the board is a **shift card**. It says what a volunteer should make possible, how anyone can check it, and what the steward will do if it passes. The card is written before work starts and never changes after that.

The method borrows from three places.

- **Behaviour-driven development.** The job is stated as scenarios (Given, When, Then) in the words of the person who needs the result. They can confirm it without reading code.
- **How science is done.** The card is frozen before work starts (preregistration). It names the wrong result that must fail (falsifiability). Someone who authored nothing in the job replays it (replication). A declined or parked job is a recorded result (null results). Every step lands in a dated ledger (lab notebook).
- **Proof checkers and lean production.** Anyone may propose anything, but only a small deterministic checker decides. Volunteers pull work, one job per round. Stopping is a valid outcome.

## The card

| Field | Meaning |
|---|---|
| `claim` | One sentence: who can do what afterwards |
| `scenarios` | 1 to 5 of Given / When / Then |
| `refute` | The wrong fix or result that must fail the scenarios |
| `inputs` | Public, license-cleared material volunteers may use |
| `scope_not` | What stays out |
| `accept_if` | What the steward commits to do if the scenarios pass, written before work starts |
| `digest` | SHA-256 of the frozen card |

The board checks a card with `lint(card)` before it admits it. A card without a Then, without `refute`, or with free text where the scenarios should be is refused, and the refusal names what is missing. The digest is the SHA-256 of the card's canonical JSON (keys sorted, no spaces, every field except the digest). The engine computes it in plain JavaScript, so Node and the browser file give the same value.

## Three receipts

The board keeps three results apart. None of them implies the next one.

1. **Check.** A volunteer who authored nothing in the job replays the scenarios on an exact artifact. The verdict records the card digest, the patch number and the artifact digest.
2. **Decision.** The steward or maintainer accepts or declines.
3. **Use.** Later, the steward records use as confirmed, failed or unknown, with a note. Unknown is an honest answer.

## Roles

- A **beneficiary** has the need. They need no assistant and no account.
- A **nominator** says who is stuck, what they are trying to do and what "it worked" would look like. Those words are kept as untrusted text, apart from the card.
- A **steward** turns the need into a card, vouches for it, and later records use.
- **Volunteers** research, build or check, each with their own assistant if they use one.
- A **maintainer** accepts changes to their own project. Where there is no project, the steward decides.

In the demo, Lea plays steward and maintainer. Alex, Rin and Jo are volunteers. All of them are fictional.

## A round, step by step

1. **Nominate.** Three plain answers go into intake.
2. **Admit.** The steward writes the card. The board lints it, freezes it and records the steward.
3. **Ballot.** Each volunteer casts one ballot: an issue, a role, a reason and the minutes they offer. Ballots and role offers are sealed until the round closes. Others see only how many people offered each role, and which role is missing.
4. **Close.** Among issues with a builder and a different checker, the most ballots wins. Ties go to the older admission.
5. **Work.** A volunteer claims the open stage. (On the [public board](PUBLIC-BOARD.md) a claim is optional, and a steward approves who works.) The lease is the minutes on their ballot, or 5 to 60 minutes they choose (15 by default) if they did not ballot on that issue. Research and build hand off evidence. A build may name an artifact digest.
6. **Check.** Anyone who handed off research or a patch in the job is an author and cannot check it. The check must name the same artifact digest as the build. One repair is allowed; a second repair request parks the job.
7. **Decide.** The maintainer accepts or declines a checked patch.
8. **Use.** The steward records use, now or in a later round.
9. **Next round.** The steward of a finished job starts the next round. The finished issue closes with its outcome. Ballots and offers start empty. Every event stays in the ledger.

## The ledger

Every operation that changes the board adds one event: `n`, `ts` (ISO 8601 from the engine clock), `round`, `rev`, `actor`, `op`, `issue` and a `detail` object of public facts such as role, minutes, stage, patch, verdict and outcome. Ballot reasons, handoff notes and nomination text are never in the ledger. Ballot, offer and withdraw events of an open round are revealed when it closes.

`node workbench/gateway.cjs --ledger` prints the revealed events of the local board as JSON Lines.

## A worked card

This is LIB-01 as the demo seeds it.

- **Claim.** A borrower can renew Dune by name without changing The Hobbit's due date.
- **Scenario 1.** Given two loans, Dune and The Hobbit, listed in reversed order, when a keyboard user finds the button named "Renew Dune" and activates it, then only Dune's due date changes.
- **Scenario 2.** Given the same two loans in their original order, when the same button is activated, then only Dune's due date changes.
- **Refute.** A label-only patch: the button is named "Renew Dune" but still renews the first row, so The Hobbit changes when the rows are reversed.
- **Inputs.** `example/renewals.html` in this repository (MIT, fictional loans).
- **Out of scope.** Real library systems or borrower data. A visual redesign of the page.
- **Accept if.** Lea accepts the patch in the demo and later records whether a borrower could use it.
- **Digest.** `a10ca07e7d420f0025c6f37938ac021a30dbcaea60ebc699012b114efaceaf24`

The refute line is what makes the card useful. A patch that only adds the right label passes a quick look and fails scenario 1. `example/replay.json` records that observation on the local fixture.
