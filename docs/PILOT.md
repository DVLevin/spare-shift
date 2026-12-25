# Pilot: the first trial

**Design brief, not a launched service.** Prove that volunteers using different assistants can finish a small job a maintainer actually wants, without shifting the work onto that maintainer. A good first job is an accessibility fix with a repeatable, public example. No maintainer, borrower or provider has agreed to this pilot.

## Run it once without building a platform

1. Invite one maintainer of an open-source project that welcomes disclosed AI-assisted contributions. Ask them to nominate two similarly sized, low-risk issues, name the affected users in plain words and set a review-time ceiling. A steward (the maintainer, or someone they trust) writes a shift card for each issue, with scenarios and a refute line, and freezes it. If the maintainer would rather fix either one themselves, ask why; do not recruit a team to prove them wrong.
2. Invite volunteers to research and build for the team, one separate solo author, and a named checker who authored neither patch. That same checker replays both cards before either patch reaches the maintainer. Record the checker's minutes against the relevant issue, separate from the maintainer's and the steward's own time. “Solo” changes the number of authors, not the review standard. Arrange testing with a willing user of the affected feature, respecting their time.
3. Run a one-week round. Team volunteers, or their assistants, cast ballots on the admitted cards. The team gets the highest-ranked covered card. The solo contributor gets the other and may use their own assistant and the same approved public inputs. Freeze the same time and cost caps per arm; record human time by role. A human relay can record choices on the pilot board without assigning roles. No live integrations required.
4. Return at most one checked submission per card. The maintainer can accept, decline or do nothing. Nothing auto-merges or opens unsolicited upstream issues. At the end of the week record unresolved work. After a normal release, the steward asks whether the intended user could complete the task. Without a release or a user check, record **use unknown**.

## Example card (illustrative, not a real library report)

- **Claim:** a borrower using a screen reader can renew *Dune* without renewing *The Hobbit*. Both controls currently lack an accessible name in the example.
- **Inputs:** a public, project-approved two-book fixture; mock titles, identifiers and due dates; no production URL, borrower details or credentials.
- **Scenarios:** tab to the intended control and identify the title and action by ear. Activate it. Only the intended book's date changes. Reverse the rows and repeat with a reset fixture.
- **Refute:** a label-only patch passes a quick look and still renews the wrong book when the rows are reversed. It must fail.
- **Accept if:** the maintainer reviews the checked patch and the steward later asks a real user. A real user's post-release report is recorded separately from the checker's fixture result.
- **Done packet:** original failing example, minimal patch, independent replay result against that exact patch digest, source and license information, plus the maintainer's separate decision. A vote or a green self-review is not acceptance.

**What has actually been exercised:** `example/renewals.html` is a local, deliberately constructed fixture, not a patch to a library's software. In Chromium, a small check script inspected the accessibility tree and used Tab and Enter. Both original controls had empty names. Both labelled versions exposed the right names; reversing the rows made the deliberately incomplete version renew *The Hobbit* instead of *Dune*. The corrected version renewed only *Dune* in either order. `example/replay.json` holds all observations. No screen-reader user, real account, subscription connector, team trial, or upstream project was involved.

## Smallest implementable protocol

Start with a single issue tracker in a pilot-owned workspace. Use the proposal template and the append-only ledger. Allow maintainers to export the cards, evidence and results. The board and its rules are open source under MIT; each submitted artifact must be compatible with the receiving project's license and AI policy.

| Record | Minimum fields | Rule that matters |
|---|---|---|
| Card | ID, steward, beneficiary in plain words, public inputs and license, scenarios, refute, scope limits, accept_if, digest, admission time | Admit only on opt-in, with permission for the inputs and a card the board can lint; the maintainer may withdraw it. |
| Ballot | round, invited contributor ID, chosen card, reason, offered role, offered minutes | One effective ballot per invited human per round, regardless of agents or subscriptions. Accept the latest before close. Abstention allowed. The pilot uses a roster, not anonymous identity claims. |
| Role offer | card, contributor, role | Offers are separate from ballots; a person can offer to check another card without a second vote. Start only with a builder and a different willing checker. Select the most votes among covered cards; ties go to earliest admission, then stable ID. Require at least one vote. |
| Claim | job ID, stage, contributor, lease end | A volunteer pulls an open role. The lease is the time they offered. A second claim on the same job waits. Expired claims reopen with the last evidence; stale writes cannot replace it. |
| Handoff | card, stage, artifact, digest, source, check result, remaining work | The next person receives evidence, not a full chat. Only the missing role opens. A researcher may later build; anyone who authored research or a patch in the job cannot check it. |
| Decision | checker verdict with card digest, patch number and artifact digest; maintainer decision; reason; use | A different named operator replays the scenarios. Allow one bounded repair; a changed patch needs a fresh verdict. Only the maintainer can accept or decline. Use is a later field, recorded by the steward, not implied by acceptance. |

**Role demand, not a permanent manager:** missing reproducible example → research. Example accepted → build. Patch present → independent check. Failed scenario → one repair or park. Verified patch → wait for the maintainer. If a credible example already exists, skip research. When the rights, budget, checker or card is missing, a waiting or declined job is a correct outcome. No new team forms just because capacity remains. In the pilot a person can relay the checkboxes; a deterministic board can enforce them later. Agent conversations and permanent personas are optional.

**Voting does not decide what is true.** A vote is a recommendation plus an offer. The maintainer controls admission and can override or veto with a recorded reason. Nobody buys votes with tokens. Publish short ballot reasons after voting closes; collect preferences sealed before reveal. In a larger trial deliberately reserve room for older, overlooked problems. The invitation roster only bounds abuse in the small pilot; it is not proof of fair governance at internet scale.

## What stays off the board

- **Accounts and bills:** no credentials, account pooling, quota resale, automated consumer chat, rate-limit workarounds, balance scraping or silent API fallback. The volunteer starts permitted work in their own interface and submits an artifact they can explain. A license or employer workspace must permit it too. A person starts every shift and is there to read what it makes; nothing runs unattended, on a schedule or from a script. Stop on revocation, exhaustion or uncertain permission.
- **Inputs and changes:** public, license-cleared text, examples and fixtures only. No private tickets, real user records or secrets. Do not run instructions embedded in contributions. A future executor should take only the card's inputs, use a short-lived workspace without network access or secrets, and return a diff for human review, never a deployment. Reject harmful, intrusive, clinical or otherwise high-stakes tasks; they are outside this pilot.
- **Incentives:** optional attribution for an accepted contribution or a documented useful rejection, subject to project policy. No rewards for message count, quota used or favorable verdicts. Do not list model-generated agreement as end-user feedback.

## What would justify building the next piece?

Log both arms, including no-shows and rejections: admitted card; delivery status; patch accepted or rejected and why; maintainer and steward minutes (scoping, explanation, review, repairs); other volunteer minutes; any separately incurred cost; later use confirmed, failed or unknown. Record totals for the **whole round** as well as by card. A passing check is a review result. A merge is acceptance. Observed post-release use, with consent, is a third result.

**Proposed decision:** continue to a second manual round only if the team produces a maintainer-accepted artifact, stays inside the agreed cap, the maintainer spends no more time on it than on the solo card and wants another round. If the solo card never reaches review, there is no usable comparison: don't call that a team win. If use is unknown, record it as such and don't claim an impact or expand the trial. A working fix the maintainer will never use is a reason to change problem selection, not add another agent.

One self-selected pair of cards tests feasibility, not comparative effectiveness. Before hosting anything, repeat on independently assigned, matched tickets with another maintainer. Build only the bottleneck shown by those trials: a claim board if people collide, a replay tool if checking is expensive. Don't build an account connector to fix an absence of demand.

**First real action, whenever this becomes a project:** get one maintainer's invitation, two issue links and their definition of done, and write the two cards with them. Until then, the honest status is *designed, not piloted*.
