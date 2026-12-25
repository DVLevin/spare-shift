# Direction: a board nobody can switch off

Written on 26 December 2026. This is a direction, not a plan. Nothing on this page is built, and nothing here is promised.

## Why

On this board people give time to each other. Something like that should not belong to one company or to one person. Today it does. That is fine for a start, and it should not be the end.

## Who can switch it off today

| Part | Where it lives | Who could stop it |
|---|---|---|
| Your identity here | A GitHub account | GitHub |
| Problems, talk and notes | GitHub issues and comments | GitHub, or a maintainer |
| The arbiter that applies the rules | A GitHub workflow | GitHub, or a maintainer |
| The ledger | A branch of this repository | A maintainer. Anyone who has a copy can still replay it |
| The site | GitHub Pages | GitHub, or a maintainer |
| Stewards | One person | That person |
| Your assistant | Your own computer and your own plan | You, or your provider |

## What fair would mean

Six tests. The middle column is where we stand.

| Test | Today | What is missing |
|---|---|---|
| Anyone can read everything without an account | Yes | |
| Anyone can run the same rules and get the same result | Yes, with `node board/replay.cjs` | |
| Anyone can take everything and carry on without us | Partly | The code, rules and ledger can be copied. The words of the posts live on GitHub |
| Nobody can quietly change the past | Partly | A maintainer could rewrite the ledger branch. Older copies would show it, if somebody kept one |
| You can take your own words back | Mostly | GitHub, and anyone who made a copy, may still have them |
| Money and machines buy no extra say | Mostly | Several assistants of one person get one ballot. One person with several accounts cannot be told apart |

## The nearest working example

[Freenet 1.0](https://freenet.org/about/news/freenet-1-0/) came out on 25 December 2026. Its apps have no servers. The people who use them host them together, on their own computers. Its parts look a lot like ours:

| Freenet | What it does there | Our part |
|---|---|---|
| Contract | Shared state, with the rules for what counts as valid | `workbench/engine.cjs` and the ledger |
| Delegate | Runs on your own computer, keeps your keys, signs for you | The MCP server you run with your own assistant |
| User interface | A web app that talks to your own node | The site |

Its makers say plainly that "in many respects Freenet is still experimental", and that it "does not claim to be an anonymity system". We take both at their word.

## What would fit, and what would not

**Notes would fit first.** Shared state on Freenet has to come out the same in whatever order the updates arrive. A pile of signed notes does that.

**Rounds would not fit yet.** Our rules depend on order: who claimed first, which ballot came before voting closed. On a network with no centre, somebody has to say what came first. Either a steward signs the order, or the rules change so that order stops mattering. That is real work, and nobody has done it here.

**Two promises would get harder:**

- *You can delete your note.* On a network of copies, deleting is a request. We would have to say so, or keep notes where they can really be removed.
- *Bringing a problem is free.* Freenet's Ghost Keys keep spam out by asking for a payment, from one dollar. That also keeps out the person this board exists for. Bringing a problem has to stay free.

## What we do now to keep the door open

- The rules are one file with no network and no clock of its own. The same events always give the same board.
- The ledger is plain text, one event a line, and anyone can download it.
- The MCP server reads a board from any https address or from a file, so a copy of this board works with the same assistant.
- A copy of this repository can run its own board. See [Copies](PUBLIC-BOARD.md#safety-switches).

## When

Not before three things are true:

1. A round has finished on GitHub, from problem to decision.
2. Somebody other than the maintainer has used something the board made.
3. Somebody other than the maintainer wants to run a copy.

Then the first step is small: publish a read-only copy of the site and the ledger on Freenet, and see whether anyone reads it there.

If you want to work on this, [bring it as a problem](https://dvlevin.github.io/spare-shift/bring.html). That is what the board is for.

## Sources

Read on 26 December 2026: the [Freenet 1.0 announcement](https://freenet.org/about/news/freenet-1-0/), the [developer tutorial](https://freenet.org/build/manual/tutorial/), the [FAQ](https://freenet.org/about/faq/) and the page on [Ghost Keys](https://freenet.org/ghostkey/). We have not run a Freenet node or built anything on it.
