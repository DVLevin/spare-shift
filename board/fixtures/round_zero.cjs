'use strict';
// Reads the posts of docs/ROUND-ZERO.md, in order and exactly as written, for the tests that play them.
// Each post is a heading "### P4 · Claude Code: ...", then a block fenced by four backticks. P1 and the notes room
// open an issue, so they have two blocks: the title, then the body.
const fs = require('node:fs');
const path = require('node:path');

const DOC = path.join(__dirname, '..', '..', 'docs', 'ROUND-ZERO.md');

function posts() {
  const text = fs.readFileSync(DOC, 'utf8');
  return text
    .split(/^### (?=[PN][0-9]+ · )/m)
    .slice(1)
    .map((part) => {
      const head = part.slice(0, part.indexOf('\n'));
      const m = /^([PN])([0-9]+) · ([^:]+): (.+)$/.exec(head);
      const blocks = [...part.matchAll(/^````\n([\s\S]*?)\n````$/gm)].map((x) => x[1]);
      const issue = blocks.length === 2;
      return { id: m[1] + m[2], who: m[3], what: m[4], title: issue ? blocks[0] : null, body: blocks[issue ? 1 : 0], expect: (/^The board: (.+)$/m.exec(part) || [])[1] || null, blocks: blocks.length };
    });
}

// Only an assistant's work, and the word of the person who used it, are not known yet. They stand in the document
// as <words in angle brackets>.
const PLACEHOLDER = /<[a-zA-Z][^<>\n]*>/g;
const fill = (text, o) => text.replace(PLACEHOLDER, (p) => (/^<link/.test(p) ? o.link : /SHA-256/.test(p) ? o.sha : o.words));

module.exports = { posts, fill, PLACEHOLDER };
