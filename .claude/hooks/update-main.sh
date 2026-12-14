#!/usr/bin/env bash
# SessionStart: fast-forwards `main` in the main checkout, whose CLAUDE.md and hooks the
# sessions started there read. Stdout goes to the session's context. A failure is only
# reported: it never blocks a session.

project=${CLAUDE_PROJECT_DIR:-.}
# The first entry is the main checkout, even when asked from a linked worktree.
main=$(git -C "$project" worktree list --porcelain | sed -n '1s/^worktree //p')
[[ -n $main ]] || exit 0

branch=$(git -C "$main" branch --show-current)
if [[ $branch != main ]]; then
  echo "main not updated: the main checkout ($main) is on '$branch', not on main."
  exit 0
fi

# No prompt for a password or passphrase: nobody could answer it.
export GIT_TERMINAL_PROMPT=0 GIT_SSH_COMMAND="${GIT_SSH_COMMAND:-ssh -o BatchMode=yes}"
before=$(git -C "$main" rev-parse HEAD)
if ! error=$({ timeout 10 git -C "$main" fetch -q origin main && git -C "$main" merge -q --ff-only origin/main; } 2>&1); then
  echo "main not updated, it may be behind origin/main: ${error:-fetch timed out}"
  exit 0
fi
[[ $(git -C "$main" rev-parse HEAD) == "$before" ]] && exit 0

echo "main updated in $main."
# Claude Code may have loaded the old file already.
if [[ $(git -C "$project" rev-parse --show-toplevel) == "$main" ]] &&
  ! git -C "$main" diff --quiet "$before" HEAD -- CLAUDE.md; then
  echo "CLAUDE.md changed: read $main/CLAUDE.md again."
fi
