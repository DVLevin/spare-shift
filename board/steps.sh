#!/usr/bin/env bash
# The shell steps of the arbiter workflow. They take paths only; no issue or comment text reaches them.
#   steps.sh open  <dir>            check out the board branch into <dir>, or start it if it does not exist
#   steps.sh save  <dir>            commit ledger.jsonl and board.json in <dir> and push them to board
#   steps.sh pages <dir> <out>      assemble the Pages site in <out> from site/, the board and Workbench.html
set -euo pipefail

bot_name='github-actions[bot]'
bot_email='41898282+github-actions[bot]@users.noreply.github.com'

case "${1:-}" in
  open)
    dir="$2"
    if git ls-remote --exit-code --heads origin board >/dev/null 2>&1; then
      git fetch --quiet --depth=1 origin board
      git worktree add --quiet --detach "$dir" FETCH_HEAD
    else
      echo "The board branch does not exist yet; this run starts it."
      git worktree add --quiet --detach "$dir" HEAD
      git -C "$dir" checkout --quiet --orphan board
      git -C "$dir" rm -rf --quiet .
    fi
    ;;
  save)
    dir="$2"
    for f in ledger.jsonl board.json; do
      if [ -f "$dir/$f" ]; then git -C "$dir" add -- "$f"; fi
    done
    if git -C "$dir" rev-parse --verify --quiet HEAD >/dev/null && git -C "$dir" diff --cached --quiet; then
      echo "No change to the board."
      exit 0
    fi
    git -C "$dir" -c user.name="$bot_name" -c user.email="$bot_email" commit --quiet -m "Board: reconcile"
    git -C "$dir" push --quiet origin HEAD:refs/heads/board
    ;;
  pages)
    board="$2"
    out="$3"
    rm -rf "$out"
    mkdir -p "$out"
    cp -R site/. "$out/"
    # Test files stay in the repository; they are not published.
    rm -f "$out/check_site.cjs" "$out/data/test-hostile-board.json"
    mkdir -p "$out/data"
    cp "$board/board.json" "$out/data/board.json"
    cp "$board/ledger.jsonl" "$out/data/ledger.jsonl"
    cp Workbench.html "$out/workbench.html"
    ;;
  *)
    echo "Usage: steps.sh open <dir> | save <dir> | pages <dir> <out>" >&2
    exit 2
    ;;
esac
