# What the board does not take

Read this before you write a proposal. A steward reads every proposal. If it is one of the kinds below, the steward declines it at intake with the reason word, and the board records that as a result. A declined proposal is not a judgement of the person who brought it.

The board does not take a problem when:

1. `private`: It needs private or personal information about a person.
2. `access`: It needs a login, a key or paid access to do the work.
3. `advice`: It asks for medical, legal or financial advice for a particular person.
4. `no-witness`: Nobody could try the result and say whether it worked.
5. `no-consent`: It changes someone else's project and that project has not agreed.
6. `private-gain`: The main result is one company's private gain.
7. `harm`: It is illegal, harmful or meant to deceive.
8. `not-a-card`: Nobody can say what "it worked" would look like.
9. `duplicate`: The board already has it.

The same list is on the [Bring a problem](https://dvlevin.github.io/spare-shift/bring.html) page, in the same words.

## How a steward declines

A steward sends `/decline <reason>` on the issue of a proposal that has no card yet, with one of the nine words above, for example `/decline duplicate`. A note on the lines after is optional. It stays on GitHub and is never in the ledger.

- The ledger records a `decline` event with the reason word.
- The arbiter replies with that reason's sentence from the list above.
- The problem shows under finished as "declined at intake", with the reason.
- The issue gets the label `declined`.

A reason that is not on the list is refused. Only a steward can decline. A problem that already has a card cannot be declined at intake; a maintainer decides on checked work with `/decide`.

## Reopening

If the proposer edits the proposal, for example to say what "it worked" would look like, a steward sends `/reopen` on the issue. The problem returns to proposed, the label `declined` comes off, and the ledger records a `reopen` event. A reopened proposal can then get a card like any other.
