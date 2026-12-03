#!/usr/bin/env bash
# PreToolUse(Edit|Write) guard: no edits to the project while it is on main.
# deny = exit 2 + stderr (shown to the model).
# shortcut: writes made through Bash are not covered; parse them in guard-bash.sh if they slip through.

file=$(jq -r '.tool_input.file_path // ""')
[[ -n $file ]] || exit 0

root=$(realpath -m -- "${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel)}")
file=$(realpath -m -- "$file")
[[ $file == "$root"/* ]] || exit 0

# A new file's folder may not exist yet. A worktree under the project answers for its own branch.
dir=${file%/*}
while [[ ! -d $dir ]]; do dir=${dir%/*}; done

[[ $(git -C "$dir" branch --show-current) == main ]] || exit 0
# Ignored files (.env) never reach a branch.
git -C "$dir" check-ignore -q -- "$file" && exit 0

echo 'On main: create a branch first (`git fetch origin && git switch -c <type>/<slug> --no-track origin/main`), then retry (CLAUDE.md).' >&2
exit 2
