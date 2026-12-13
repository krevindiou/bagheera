#!/usr/bin/env bash
# Removes a git worktree together with its dev stack: its Compose project, e2e project, volumes,
# and (when its PR is merged) its branch. Run it from another checkout; `make worktree-clean
# WORKTREE=<directory name> [FORCE=1]` calls it. Tested by scripts/worktree-clean.test.sh.
set -euo pipefail

name=${1:-}
force=${2:-}
[[ -n $name ]] || { echo 'Usage: make worktree-clean WORKTREE=<directory name> [FORCE=1]' >&2; exit 1; }

# The directory name as the Makefile's `slug` turns it into a Compose project name.
slug=$(printf %s "$name" | tr '[:upper:]' '[:lower:]' | tr -c 'a-z0-9_-' '-')

mapfile -t matches < <(git worktree list --porcelain | awk -v n="$name" '/^worktree /{p=substr($0,10); b=p; sub(".*/","",b); if (b==n) print p}')
[[ ${#matches[@]} -gt 0 ]] || { echo "No worktree named $name." >&2; exit 1; }
[[ ${#matches[@]} -eq 1 ]] || { printf 'Several worktrees are named %s (they would share one Compose project):\n' "$name" >&2; printf '  %s\n' "${matches[@]}" >&2; exit 1; }
dir=${matches[0]}
[[ ! $dir -ef $(git rev-parse --show-toplevel) ]] || { echo 'Run it from another checkout.' >&2; exit 1; }

branch=$(git -C "$dir" branch --show-current)
head=$(git -C "$dir" rev-parse HEAD)
# Merged means the PR was merged at this very HEAD: a reused branch name must not pass for it.
merged=
if [[ -n $branch && $(gh pr view "$branch" --json state,headRefOid -q '.state + " " + .headRefOid' 2>/dev/null || true) == "MERGED $head" ]]; then
  merged=1
fi

if [[ -z $force ]]; then
  [[ -z $(git -C "$dir" status --porcelain) ]] || { echo "Uncommitted changes in $dir (FORCE=1 discards them)." >&2; exit 1; }
  if [[ -z $merged && -n $(git -C "$dir" log --oneline HEAD --not --remotes | head -n 1) ]]; then
    echo "Commits of ${branch:-the detached HEAD} are not pushed and its PR is not merged (FORCE=1 discards them)." >&2
    exit 1
  fi
fi

# The worktree goes first: a refused removal leaves the stack and its database intact.
git worktree remove ${force:+--force} "$dir"
docker compose -p "bagheera-$slug" down -v --remove-orphans
docker compose -p "bagheera-e2e-$slug" down -v --remove-orphans
if [[ -n $merged ]]; then
  git branch -D "$branch"
elif [[ -n $branch ]]; then
  echo "Branch $branch kept: its PR is not merged."
fi
