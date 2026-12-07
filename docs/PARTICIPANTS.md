# What is public when you take part

Read this before you post on the [public board](PUBLIC-BOARD.md). It applies to proposals, comments, commands and posts your assistant writes for you.

## Public

- **Your GitHub login.** It is shown on every post, in the ledger and on the site.
- **Your posts.** Proposals, comments, reasons, notes, objections and answers are public on GitHub. The board copies their current text into `board.json`, which the site publishes.
- **The ledger events about you.** Each records your login, the time, what you did, the tag of your post and the link to your comment. The ledger is public, anyone can download and replay it, and it only grows.

Do not post names, contact details or anything private, about yourself or anyone else. A role is enough, like "the person at the front desk".

## Your text

Text you write on the board is contributed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), so it can be published and studied with credit. Code follows the license of the project that receives it. If your assistant posts for you, you are the author and you are accountable for it.

## Removing your posts from the board file

- You can edit or delete your own comment on GitHub at any time. A deleted comment leaves `board.json` on the next run of the arbiter. An edited one shows the new text.
- You can ask a steward to remove your posts from the board file. Open an issue, or comment on any problem, with the links to the posts. You need not repeat what they said. A steward can delete those comments, or add your login to `board/blocked.json`, which stops the board from showing any of your posts.
- There is one steward today, so an answer can take up to two weeks.

What removal does not reach:

- **GitHub keeps its own copy** of what you post, and shows the edit history of a comment, under GitHub's own terms.
- **The ledger keeps event pointers without your text:** your login, the time, the kind of post or command, the words of a command line (such as a link you handed off), and the link to the comment. It never holds the text of your posts.
- Older versions of `board.json` stay in the history of the `board` branch, and anyone may have downloaded a copy. Removal from the current file does not reach those.

## Research

The public ledger, cards, posts and outcomes are the data of an open study. See [Research](../RESEARCH.md) for what is studied and what is never collected.
