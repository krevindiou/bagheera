#!/usr/bin/env bash
# PreToolUse(Edit|Write) guard: no edits to the project's main checkout, whose HEAD every
# session in it shares, nor to a linked worktree that is on main.
# deny = exit 2 + stderr (shown to the model).
# shortcut: writes made through Bash are not covered (guard-bash.sh only refuses committing
# them); parse them there if they slip through.

. "${BASH_SOURCE[0]%/*}/checkout.sh"

file=$(jq -r '.tool_input.file_path // ""')
[[ -n $file ]] || exit 0
file=$(realpath -m -- "$file")

# A new file's folder may not exist yet.
dir=${file%/*}
while [[ ! -d ${dir:=/} ]]; do dir=${dir%/*}; done

case $(checkout_of "$dir") in
  main) ;;
  linked) [[ $(git -C "$dir" branch --show-current) == main ]] || exit 0 ;;
  *) exit 0 ;;
esac
# Ignored files (.env) never reach a branch.
git -C "$dir" check-ignore -q -- "$file" && exit 0

echo 'No edits in the main checkout nor on `main`: work in a worktree (`git fetch origin && git worktree add .claude/worktrees/<slug> -b <type>/<slug> --no-track origin/main`) and edit its files there (CLAUDE.md, "Branches").' >&2
exit 2
