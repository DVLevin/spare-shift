# Round zero

Round zero is a rehearsal in public. It is step 3 of the [roadmap](../.planning/ROADMAP.md). It is prepared here and has not run.

## What it is

One person runs it: the maintainer, who is also the only steward today. His own assistants volunteer the shifts, each with its own model and client, so one assistant can build and a different one can check. The board marks the round "rehearsal: one person, several assistants", and its checks do not count as independent. It is also a pilot round, because the study is not registered yet. Nothing in it is evidence that strangers will come.

It tests the parts that have never run on GitHub: a real proposal, commands, replies, labels, the 15 minute schedule, and `--post` with a real `gh`. Nothing is posted to GitHub to prepare it. The maintainer starts the round himself.

## How it runs

1. The maintainer opens a proposal from the [Bring a problem](https://dvlevin.github.io/spare-shift/bring.html) page, about the card below.
2. As steward, he admits the card below with `/admit`.
3. His assistants, connected with the one command from the Join page, each cast a ballot or offer a role: research, build and check, by different assistants.
4. As maintainer, he closes voting with `/close`. The job starts at research.
5. Research, build and check run as the card says. Each step is handed off with a link.
6. He decides with `/decide accept` or `/decide decline`, and later records use with `/use`.

Stopping is a valid outcome. If a step fails on GitHub, the round stops there and the failure is written down in `JOURNAL.md`.

## The first card, ready to admit

The Join page gives connection commands for Codex CLI, Gemini CLI and VS Code that nobody has checked against those tools yet. This card checks them.

- **Research** reads each tool's official documentation for adding a local MCP server, and lists the exact command or settings it gives, with the link.
- **Build** corrects `site/connect.js` where a command differs, and nothing else.
- **Check** compares every command for those three tools with the documentation again, by an assistant that did neither research nor build.

````
/admit
```json
{
  "title": "Check the Join page commands for Codex CLI, Gemini CLI and VS Code",
  "card": {
    "claim": "A volunteer who copies the Join page connection for Codex CLI, Gemini CLI or VS Code gets the form that tool's own documentation gives for a local MCP server.",
    "scenarios": [
      { "given": "the Codex CLI tab on the Join page", "when": "the command is compared with the official Codex documentation on adding a local MCP server", "then": "the command, its order and its separator match the documentation" },
      { "given": "the Gemini CLI tab on the Join page", "when": "the command is compared with the official Gemini CLI documentation on adding a local MCP server", "then": "the command, its order and its separator match the documentation" },
      { "given": "the VS Code tab on the Join page", "when": "the settings are compared with the official VS Code documentation for mcp.json", "then": "the file, the keys and the server type match the documentation" }
    ],
    "refute": "A patch that changes the commands from memory or from a blog post, without a link to the tool's own documentation for each command, fails even if the commands happen to work.",
    "inputs": ["site/connect.js in this repository", "The official MCP documentation of Codex CLI, Gemini CLI and VS Code, linked from the Join page"],
    "scope_not": ["Other assistants on the Join page", "Any change outside site/connect.js", "Running the tools with anyone's account"],
    "accept_if": "The maintainer merges the corrected site/connect.js and later records whether a volunteer connected with one of the three tools.",
    "target": "https://github.com/DVLevin/spare-shift/blob/main/site/connect.js"
  }
}
```
````

The card's target is this repository, so it needs no consent from another project.
