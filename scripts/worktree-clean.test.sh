#!/usr/bin/env bash
# Must-refuse / must-remove cases for scripts/worktree-clean.sh, run in throwaway repositories
# with a fake `gh` and `docker` first on PATH. Run: scripts/worktree-clean.test.sh
set -u

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
script=$here/worktree-clean.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null
mkdir "$tmp/bin"
# gh prints $GH_OUT (the `state headRefOid` answer), or fails when it is FAIL; docker logs its arguments
# and exits with $DOCKER_RC.
cat >"$tmp/bin/gh" <<'EOF'
#!/bin/sh
[ "$GH_OUT" = FAIL ] && exit 1
echo "$GH_OUT"
EOF
cat >"$tmp/bin/docker" <<EOF
#!/bin/sh
echo "\$*" >>"$tmp/docker.log"
exit \${DOCKER_RC:-0}
EOF
chmod +x "$tmp/bin/gh" "$tmp/bin/docker"
export PATH=$tmp/bin:$PATH

fail=0
report() { # want got label
  if [[ $1 == "$2" ]]; then echo "ok   $1  $3"; else echo "FAIL want=$1 got=$2  $3"; fail=1; fi
}

git init -q -b main "$tmp/origin.git" --bare
git init -q -b main "$tmp/main"
git -C "$tmp/main" remote add origin "$tmp/origin.git"
git -C "$tmp/main" commit -q --allow-empty -m init
git -C "$tmp/main" push -q origin main

new_worktree() { # parent name branch: a worktree with one commit that no remote has
  mkdir -p "$tmp/$1"
  git -C "$tmp/main" worktree add -q -b "$3" "$tmp/$1/$2"
  git -C "$tmp/$1/$2" commit -q --allow-empty -m "work $3"
}

run_case() { # refuse|remove label name [force] [dir to run from]
  local want=$1 label=$2 name=$3 force=${4:-} from=${5:-$tmp/main} got=refuse
  : >"$tmp/docker.log"
  (cd "$from" && "$script" "$name" "$force") >/dev/null 2>&1 && got=remove
  report "$want" "$got" "$label"
}

new_worktree w1 Feat.A feat/a
sha=$(git -C "$tmp/w1/Feat.A" rev-parse HEAD)

GH_OUT=FAIL
export GH_OUT
run_case refuse 'unpushed commits, no PR' Feat.A
GH_OUT="OPEN $sha" run_case refuse 'unpushed commits, PR open' Feat.A
GH_OUT="MERGED deadbeef" run_case refuse 'PR merged at another commit (reused branch name)' Feat.A
run_case refuse 'unknown name' nope
run_case refuse 'no name' ''
GH_OUT="MERGED $sha" run_case refuse 'run from the worktree itself (nothing else to refuse)' Feat.A '' "$tmp/w1/Feat.A"
echo dirty >"$tmp/w1/Feat.A/file"
GH_OUT="MERGED $sha" run_case refuse 'uncommitted changes, PR merged' Feat.A
rm "$tmp/w1/Feat.A/file"
report '' "$(cat "$tmp/docker.log")" 'refused cases touched no stack'

new_worktree w2 Feat.A feat/b
GH_OUT="MERGED $sha" run_case refuse 'two worktrees with one name (nothing else to refuse)' Feat.A
git -C "$tmp/main" worktree remove --force "$tmp/w2/Feat.A"
new_worktree w5 feat-a feat/e
GH_OUT="MERGED $sha" run_case refuse 'names that differ but share one Compose project' Feat.A
GH_OUT="MERGED $sha" run_case refuse 'same, asked by the other name' feat-a
git -C "$tmp/main" worktree remove --force "$tmp/w5/feat-a"

GH_OUT="MERGED $sha" run_case remove 'PR merged at this HEAD' Feat.A
if [[ -d $tmp/w1/Feat.A ]]; then report gone present 'worktree removed'; else report gone gone 'worktree removed'; fi
if git -C "$tmp/main" rev-parse -q --verify refs/heads/feat/a >/dev/null; then report gone present 'branch deleted'; else report gone gone 'branch deleted'; fi
report 'compose -p bagheera-wt-feat-a stop compose -p bagheera-e2e-feat-a stop compose -p bagheera-wt-feat-a down -v --remove-orphans compose -p bagheera-e2e-feat-a down -v --remove-orphans' \
  "$(tr '\n' ' ' <"$tmp/docker.log" | sed 's/ $//')" 'stack and e2e project dropped under the slug'

new_worktree w3 pushed feat/c
git -C "$tmp/w3/pushed" push -q origin feat/c
GH_OUT="OPEN x" run_case remove 'pushed commits, PR open' pushed
if git -C "$tmp/main" rev-parse -q --verify refs/heads/feat/c >/dev/null; then report kept kept 'branch kept'; else report kept gone 'branch kept'; fi

new_worktree w10 locked feat/l
git -C "$tmp/main" worktree lock "$tmp/w10/locked"
sha10=$(git -C "$tmp/w10/locked" rev-parse HEAD)
GH_OUT="MERGED $sha10" run_case refuse 'a refused removal (locked worktree)' locked
if [[ -d $tmp/w10/locked ]]; then report kept kept 'the refused worktree is still there'; else report kept gone 'the refused worktree is still there'; fi
report 'compose -p bagheera-wt-locked stop compose -p bagheera-e2e-locked stop' "$(tr '\n' ' ' <"$tmp/docker.log" | sed 's/ $//')" 'only stopped, not removed, when the removal is refused'
git -C "$tmp/main" worktree unlock "$tmp/w10/locked"
git -C "$tmp/main" worktree remove --force "$tmp/w10/locked"

new_worktree w6 dockerfail feat/f
sha6=$(git -C "$tmp/w6/dockerfail" rev-parse HEAD)
DOCKER_RC=1 GH_OUT="MERGED $sha6" run_case refuse 'a failing docker is reported' dockerfail
if [[ -d $tmp/w6/dockerfail ]]; then report gone present 'worktree removed despite docker failing'; else report gone gone 'worktree removed despite docker failing'; fi
if git -C "$tmp/main" rev-parse -q --verify refs/heads/feat/f >/dev/null; then report gone present 'branch still deleted'; else report gone gone 'branch still deleted'; fi

new_worktree w9 stale feat/i
rm -rf "$tmp/w9/stale"
new_worktree w8 gone feat/h
rm -rf "$tmp/w8/gone"
run_case remove 'folder deleted by hand' gone
report 'compose -p bagheera-wt-gone stop compose -p bagheera-e2e-gone stop compose -p bagheera-wt-gone down -v --remove-orphans compose -p bagheera-e2e-gone down -v --remove-orphans' \
  "$(tr '\n' ' ' <"$tmp/docker.log" | sed 's/ $//')" 'its stack is still dropped'
if git -C "$tmp/main" worktree list | grep -q gone; then report removed listed 'its worktree entry is removed'; else report removed removed 'its worktree entry is removed'; fi

if git -C "$tmp/main" worktree list | grep -q stale; then report kept kept 'another stale entry is left alone'; else report kept pruned 'another stale entry is left alone'; fi

new_worktree w7 zero feat/g
GH_OUT=FAIL run_case refuse 'FORCE=0 is not force' zero 0
new_worktree w4 force feat/d
echo dirty >"$tmp/w4/force/file"
GH_OUT=FAIL run_case remove 'FORCE discards uncommitted and unpushed work' force 1

exit $fail
