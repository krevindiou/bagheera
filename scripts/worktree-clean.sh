#!/usr/bin/env bash
# Removes a git worktree together with its dev stack: its Compose project, e2e project, volumes,
# and (when its PR is merged) its branch. Run it from another checkout; `make worktree-clean
# WORKTREE=<directory name> [FORCE=1]` calls it. Tested by scripts/worktree-clean.test.sh.
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
name=${1:-}
# Only FORCE=1 forces: FORCE=0 or FORCE=no must never discard work.
force=
[[ ${2:-} == 1 ]] && force=1
[[ -n $name ]] || { echo 'Usage: make worktree-clean WORKTREE=<directory name> [FORCE=1]' >&2; exit 1; }

# Worktrees whose names fold to one slug share one Compose project, so they count as one name.
slug=$("$here/worktree-slug.sh" "$name")
matches=()
while IFS= read -r path; do
  if [[ $("$here/worktree-slug.sh" "${path##*/}") == "$slug" ]]; then matches+=("$path"); fi
done < <(git worktree list --porcelain | sed -n 's/^worktree //p')
[[ ${#matches[@]} -gt 0 ]] || { echo "No worktree named $name. If you deleted its folder and pruned it, drop its stack with: docker compose -p bagheera-wt-$slug down -v --remove-orphans" >&2; exit 1; }
[[ ${#matches[@]} -eq 1 ]] || { printf 'Several worktrees share the Compose project bagheera-wt-%s:\n' "$slug" >&2; printf '  %s\n' "${matches[@]}" >&2; exit 1; }
dir=${matches[0]}
[[ ! $dir -ef $(git rev-parse --show-toplevel) ]] || { echo 'Run it from another checkout.' >&2; exit 1; }

branch=
merged=
if [[ -d $dir ]]; then
  branch=$(git -C "$dir" branch --show-current)
  head=$(git -C "$dir" rev-parse HEAD)
  # Merged means the PR was merged at this very HEAD: a reused branch name must not pass for it.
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
else
  # The folder was deleted by hand: git still lists it. Its branch is left alone, as nothing says it is merged.
  echo "$dir is already gone: dropping its entry and its stack."
fi
# Stopped first, not removed: a container with a restart policy would otherwise make Docker recreate its
# bind-mount sources, as root, in the folder removed below. Nothing is lost if that removal is refused.
for project in "bagheera-wt-$slug" "bagheera-e2e-$slug"; do
  docker compose -p "$project" stop || true
done
# The worktree goes before `down -v`: a refused removal leaves the stack and its database intact. A stack that
# then fails to go is reported with its command, since this script cannot find the worktree again.
# `remove`, not `prune`: prune would forget every stale entry, such as one on an unplugged drive.
git worktree remove ${force:+--force} "$dir" || {
  echo "Removal refused: the stacks of $slug were stopped, not removed. Restart them with make up from that worktree." >&2
  exit 1
}

status=0
for project in "bagheera-wt-$slug" "bagheera-e2e-$slug"; do
  docker compose -p "$project" down -v --remove-orphans || { echo "Stack left behind: run  docker compose -p $project down -v --remove-orphans" >&2; status=1; }
done
if [[ -n $merged ]]; then
  git branch -D "$branch"
elif [[ -n $branch ]]; then
  echo "Branch $branch kept: its PR is not merged."
fi
exit $status
