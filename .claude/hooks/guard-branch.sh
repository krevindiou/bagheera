#!/usr/bin/env bash
# PreToolUse(Edit|Write) guard: no edits to the project's main checkout, whose HEAD every
# session in it shares, nor to a linked worktree that is on main or that belongs to
# another running session.
# deny = exit 2 + stderr (shown to the model).
# shortcut: writes made through Bash are not covered (guard-bash.sh only refuses committing
# them); parse them there if they slip through.

. "${BASH_SOURCE[0]%/*}/checkout.sh"

input=$(cat)
file=$(jq -r '.tool_input.file_path // ""' <<<"$input")
[[ -n $file ]] || exit 0
file=$(realpath -m -- "$file")
dir=$(folder_of "$file")

case $(checkout_of "$dir") in
  main) ;;
  linked)
    if [[ $(git -C "$dir" branch --show-current) != main ]]; then
      git -C "$dir" check-ignore -q -- "$file" && exit 0
      # guard-generated runs beside this hook: an edit it refuses must not take the worktree.
      "${BASH_SOURCE[0]%/*}/guard-generated.sh" <<<"$input" 2>/dev/null || exit 0
      claim_worktree "$dir" || exit 2
      exit 0
    fi
    ;;
  *) exit 0 ;;
esac
# Ignored files (.env) never reach a branch.
git -C "$dir" check-ignore -q -- "$file" && exit 0

echo 'No edits in the main checkout nor on `main`: work in a worktree (`git fetch origin && git worktree add .claude/worktrees/<slug> -b <type>/<slug> --no-track origin/main`) and edit its files there (CLAUDE.md, "Branches").' >&2
exit 2
