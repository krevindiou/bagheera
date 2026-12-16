#!/usr/bin/env bash
# Must-block / must-allow cases for the hooks next to this file. One-sided tests drift
# toward over-blocking, so every guard has both. Run: .claude/hooks/test.sh
set -u

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
root=$(cd "$here/../.." && pwd)
export CLAUDE_PROJECT_DIR=$root
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export TMPDIR=$tmp

fail=0
report() { # want got label
  if [[ $1 == "$2" ]]; then echo "ok   $1  $3"; else echo "FAIL want=$1 got=$2  $3"; fail=1; fi
}

bash_case() { # deny|ask|allow command
  local out rc got=allow
  # A cwd outside any repository: the result must not depend on the current branch.
  out=$(jq -n --arg c "$2" --arg d "$tmp" '{cwd:$d,tool_input:{command:$c}}' | "$here/guard-bash.sh" 2>/dev/null); rc=$?
  if [[ $rc -eq 2 ]]; then got=deny; elif [[ $out == *'"ask"'* ]]; then got=ask; fi
  report "$1" "$got" "$2"
}

generated_case() { # deny|allow path [checkout] [project]
  local rc got=allow
  jq -n --arg f "${3:-$root}/$2" '{tool_input:{file_path:$f}}' |
    CLAUDE_PROJECT_DIR=${4:-$root} "$here/guard-generated.sh" >/dev/null 2>&1; rc=$?
  [[ $rc -eq 2 ]] && got=deny
  report "$1" "$got" "$2${3:+ in ${3#"$tmp"/}, session in ${4#"$tmp"/}}"
}

remind_case() { # none|<substring> session path [checkout] [project]
  local out rc got
  out=$(jq -n --arg f "${4:-$root}/$3" --arg s "$2" '{session_id:$s,tool_input:{file_path:$f}}' |
    CLAUDE_PROJECT_DIR=${5:-$root} "$here/remind-regenerate.sh"); rc=$?
  if [[ $rc -ne 0 ]]; then got="exit-$rc"
  elif [[ -z $out ]]; then got=none
  elif [[ $1 != none && $out == *"$1"* ]]; then got=$1
  else got="unexpected: $out"; fi
  report "$1" "$got" "$3 [$2]${4:+ in ${4#"$tmp"/}, session in ${5#"$tmp"/}}"
}

# A project of our own: its main checkout, a linked worktree under it as in real life,
# and an unrelated repository.
repo=$tmp/repo
wt=$repo/.claude/worktrees/wt
other=$tmp/other
git init -q "$repo"
printf '.env\n.claude/worktrees/\n' >"$repo/.git/info/exclude"
commit() { # checkout args...
  git -C "$1" -c user.name=t -c user.email=t@t -c commit.gpgsign=false -c core.hooksPath=/dev/null commit -q "${@:2}"
}
commit "$repo" --allow-empty -m init
git -C "$repo" worktree add -q -b feat/wt "$wt"
git init -q "$other"

branch_case() { # deny|allow checkout branch path [project]
  local rc got=allow
  git -C "$2" symbolic-ref HEAD "refs/heads/$3"
  jq -n --arg f "$4" '{tool_input:{file_path:$f}}' | CLAUDE_PROJECT_DIR=${5:-$repo} "$here/guard-branch.sh" >/dev/null 2>&1; rc=$?
  [[ $rc -eq 2 ]] && got=deny
  report "$1" "$got" "${4#"$tmp"/} on $3${5:+, session in ${5#"$tmp"/}}"
}

echo '# guard-branch'
branch_case deny  "$repo"  main   "$repo/a.ts"
branch_case deny  "$repo"  main   "$repo/new/dir/a.ts"
branch_case deny  "$repo"  feat/x "$repo/a.ts"
branch_case deny  "$repo"  feat/x "$repo/a.ts" "$wt"
branch_case allow "$wt"    feat/x "$wt/a.ts"
branch_case allow "$wt"    feat/x "$wt/new/dir/a.ts"
branch_case allow "$wt"    feat/x "$wt/a.ts" "$wt"
branch_case deny  "$wt"    main   "$wt/a.ts"
branch_case deny  "$wt"    main   "$wt/a.ts" "$wt"
branch_case allow "$repo"  main   "$repo/.env"
branch_case allow "$repo"  feat/x "$repo/.env"
branch_case allow "$repo"  main   "$tmp/outside.ts"
branch_case allow "$repo"  main   "$repo/../outside.ts"
branch_case allow "$other" main   "$other/a.ts"
branch_case allow "$repo"  main   /no-such-folder/a.ts

echo '# guard-bash'
bash_case deny  'pnpm test'
bash_case deny  'rtk pnpm install'
bash_case deny  'cd apps/api && pnpm db:generate --name x'
bash_case deny  'npx vitest run'
bash_case deny  'drizzle-kit generate'
bash_case deny  'echo hi; vitest'
bash_case allow 'make exec-api CMD="pnpm test:cov"'
bash_case allow 'make exec-web CMD="pnpm generate:api-client"'
bash_case allow 'docker compose exec api pnpm test'
bash_case allow 'rtk git status'
bash_case allow 'git log --grep commit'
bash_case allow 'git diff | grep push'
bash_case allow 'echo pnpm'
bash_case allow 'git commit -m x'
bash_case allow 'git add . && git commit -m z'
bash_case allow 'git --no-pager log --grep push'
bash_case allow 'git push'
bash_case deny  'rtk git push origin main'
bash_case allow 'rtk proxy git push'
bash_case allow 'git -C /tmp/x push'
bash_case allow 'git --no-pager push'
bash_case allow 'git commit -m x && git push'
bash_case allow 'git push; echo done'
bash_case allow $'cd x\ngit push'
bash_case allow $'cd x\n  git push'
bash_case allow 'GIT_TRACE=1 git push'
bash_case allow 'GIT_SSH_COMMAND="ssh -i k" git push'
bash_case allow '  git push'
bash_case allow '(git push)'
bash_case allow '{ git push; }'
bash_case allow 'if true; then git push; fi'
bash_case allow 'for r in a; do git push; done'
bash_case allow '$(git push 2>&1)'
bash_case allow 'git push>log'
bash_case allow 'git -C "/a b" push'
bash_case allow 'git --git-dir /x push'
bash_case allow 'env A=1 git push'
bash_case allow 'timeout 60 git push'
bash_case allow '/usr/bin/git push'
bash_case allow $'git \\\npush'
bash_case deny  $'cd apps/api\npnpm test'
bash_case deny  'CI=1 pnpm install'
bash_case deny  '  pnpm test'
bash_case deny  '(pnpm test)'
bash_case deny  $'cat <<<x\npnpm test'
bash_case deny  $'cat <<EOF\nx\nEOF\npnpm test'
bash_case allow 'git commit -m "chore(pnpm): bump"'
bash_case allow $'git commit -m "docs: x\n\npnpm runs in Docker"'
bash_case allow $'git commit -F - <<\'EOF\'\ndocs: x\n\npnpm isn\'t local\nEOF'
bash_case allow 'grep -E "(pnpm|npm)" README.md'
bash_case allow 'command -v pnpm'
bash_case deny  'git push origin main'
bash_case deny  'git push origin HEAD:main'
bash_case deny  'git push origin feat/x:refs/heads/main'
bash_case deny  'git push origin :main'
bash_case deny  'git push origin feat/x:heads/main'
bash_case deny  'git push origin refs/heads/*'
bash_case deny  'git push origin :'
bash_case deny  'git push origin feat/x@{0}:main'
bash_case deny  'git push origin -- :'
bash_case deny  'git push origin refs/heads/feat/*:refs/heads/*'
bash_case deny  'git push --delete origin main'
bash_case deny  'git push -f'
bash_case deny  'git push --force origin feat/x'
bash_case deny  'git push --force-with-lease origin feat/x'
bash_case deny  'git push -uf origin feat/x'
bash_case deny  'git push origin +feat/x'
bash_case deny  'git push --mirror'
bash_case deny  'git push --all origin'
bash_case deny  'git push --branches origin'
bash_case deny  'git push --mir origin'
bash_case deny  'git push --al origin'
bash_case deny  'git push --bra origin'
bash_case deny  'if git push -f origin feat/x; then echo ok; fi'
bash_case deny  'until git push --force origin feat/x; do sleep 5; done'
bash_case deny  'while git push origin main; do :; done'
bash_case allow 'if git push origin feat/x; then echo ok; fi'
bash_case deny  'if pnpm test; then :; fi'
bash_case deny  'git push --push-option=ci.skip origin main'
bash_case deny  'git push --recurse-submodules=check origin main'
bash_case deny  'git push &>/dev/null origin main'
bash_case deny  'git push &>>log origin main'
bash_case deny  'git push >|log origin main'
bash_case allow 'git push origin feat/x &>/dev/null && echo ok'
bash_case deny  'git push 2>/dev/null origin main'
bash_case deny  'git push >log origin main'
bash_case deny  'git push origin main 2>&1 | tail -5'
bash_case deny  'git push origin feat/x && git push origin main'
bash_case deny  'git push origin feat/x; rtk git push -f'
bash_case deny  $'git push\ngit push origin main'
bash_case deny  $'git push\ngit push -f'
bash_case allow 'git push -u origin HEAD'
bash_case allow 'git push origin main:feat/x'
bash_case allow 'git push origin feat/main-menu'
bash_case allow 'git push -o ci.skip origin feat/x'
bash_case allow 'git commit -m "git push -f origin main"'
bash_case allow 'echo git push -f'

git -C "$other" symbolic-ref HEAD refs/heads/feat/y
git -C "$wt" symbolic-ref HEAD refs/heads/feat/wt

on_branch_case() { # deny|allow branch-of-$repo command [cwd]
  local rc got=allow
  git -C "$repo" symbolic-ref HEAD "refs/heads/$2"
  jq -n --arg c "$3" --arg d "${4:-$repo}" '{cwd:$d,tool_input:{command:$c}}' | CLAUDE_PROJECT_DIR=${project:-$repo} "$here/guard-bash.sh" >/dev/null 2>&1; rc=$?
  [[ $rc -eq 2 ]] && got=deny
  report "$1" "$got" "${3//"$tmp"\//} on $2"
}

on_branch_case deny  main   'git commit -m x'
on_branch_case deny  main   'git add . && git commit -m x'
on_branch_case deny  main   'if git commit -m x; then :; fi'
on_branch_case deny  main   "cd $repo && git commit -m x" "$tmp"
on_branch_case deny  main   "git -C $repo commit -m x" "$tmp"
on_branch_case deny  main   "git -C \"$repo\" commit -m x" "$other"
on_branch_case deny  feat/x 'git commit -m x'
on_branch_case deny  feat/x "git -C $repo commit -m x" "$wt"
on_branch_case deny  feat/x "cd $repo && git commit -m x" "$wt"
project=$wt on_branch_case deny feat/x 'git commit -m x'
on_branch_case allow main   'git commit -m x' "$wt"
on_branch_case allow feat/x 'git commit -m x' "$wt"
on_branch_case allow feat/x "cd $wt && git commit -m x"
on_branch_case allow feat/x "git -C $wt commit -m x"
project=$wt on_branch_case allow feat/x 'git commit -m x' "$wt"
git -C "$wt" symbolic-ref HEAD refs/heads/main
on_branch_case deny  feat/x 'git commit -m x' "$wt"
git -C "$wt" symbolic-ref HEAD refs/heads/feat/wt
on_branch_case allow main   "cd $other && git commit -m x"
on_branch_case allow main   "git -C $other commit -m x"
on_branch_case allow main   'git log --grep commit'
on_branch_case allow main   'echo "then git commit"'
on_branch_case allow main   'git commit-tree HEAD'
on_branch_case deny  main   'git push'
on_branch_case deny  main   'git push origin'
on_branch_case deny  main   'git push -u origin HEAD'
on_branch_case deny  main   'git push origin 2>&1'
on_branch_case deny  main   'git push -u origin 2>&1 | tail -5'
on_branch_case deny  main   'git push -uo ci.skip origin'
on_branch_case deny  main   'git push --push ci.skip origin'
on_branch_case deny  main   'git push --recurse-submodules check origin'
on_branch_case allow feat/x 'git push -uo ci.skip origin'
on_branch_case deny  main   "cd $repo && git push" "$tmp"
on_branch_case deny  main   "git -C $repo push" "$tmp"
HOME=$tmp on_branch_case deny main 'cd ~/repo && git push' "$other"
on_branch_case allow main   'git push origin feat/x'
on_branch_case allow main   "git -C $other push"
on_branch_case allow feat/x 'git push'
on_branch_case allow feat/x 'git push -u origin HEAD'
on_branch_case allow feat/x 'git push origin 2>&1'
on_branch_case allow feat/x 'git push -u origin HEAD 2>&1 | tail -5'

echo '# worktree owner'
# The hooks know their session by its `claude` ancestor process: a bash of that name stands for it.
mkdir "$tmp/bin"
cp "$BASH" "$tmp/bin/claude"
sleep 600 &
running=$!
trap 'kill "$running"; rm -rf "$tmp"' EXIT
started() { # pid
  local stat fields
  read -r stat <"/proc/$1/stat"
  read -ra fields <<<"${stat##*) }"
  echo "$1 ${fields[19]}"
}
bash -c 'exit' &
gone=$!
wait "$gone"
owner_file=$(git -C "$wt" rev-parse --absolute-git-dir)/claude-owner

owner_case() { # deny|allow owner(none|self|<pid start>) edit|bash path-or-command label
  local rc got=allow hook=guard-branch.sh input
  rm -f "$owner_file"
  [[ $2 == none || $2 == self ]] || echo "$2" >"$owner_file"
  if [[ $3 == edit ]]; then
    input=$(jq -n --arg f "$4" '{tool_input:{file_path:$f}}')
  else
    hook=guard-bash.sh
    input=$(jq -n --arg c "$4" --arg d "$wt" '{cwd:$d,tool_input:{command:$c}}')
  fi
  # shellcheck disable=SC2016 # expanded by the fake session
  CLAUDE_PROJECT_DIR=$repo "$tmp/bin/claude" -c '
    if [[ $1 == self ]]; then
      read -r stat </proc/$$/stat; read -ra fields <<<"${stat##*) }"
      echo "$$ ${fields[19]}" >"$2"
    fi
    "$3" <<<"$4" >/dev/null 2>&1; rc=$?
    exit "$rc"' _ "$2" "$owner_file" "$here/$hook" "$input"; rc=$?
  [[ $rc -eq 2 ]] && got=deny
  report "$1" "$got" "$5"
}

other_session=$(started "$running")
owner_case allow none             edit "$wt/a.ts"        'edit, unclaimed worktree'
report yes "$([[ -s $owner_file ]] && echo yes || echo no)" 'the first edit claims the worktree'
owner_case allow self             edit "$wt/a.ts"        'edit, own worktree'
owner_case deny  "$other_session" edit "$wt/a.ts"        'edit, worktree of another running session'
owner_case deny  "$other_session" edit "$wt/new/dir/a.ts" 'new file, worktree of another running session'
owner_case allow "$other_session" edit "$wt/.env"        'ignored file, worktree of another running session'
owner_case allow "$gone 1"        edit "$wt/a.ts"        'edit, owner has exited'
owner_case allow "$running 1"     edit "$wt/a.ts"        'edit, owner pid reused by another process'
owner_case allow none             bash 'git commit -m x' 'commit, unclaimed worktree'
report yes "$([[ -s $owner_file ]] && echo yes || echo no)" 'the first commit claims the worktree'
owner_case allow self             bash 'git commit -m x' 'commit, own worktree'
owner_case deny  "$other_session" bash 'git commit -m x' 'commit, worktree of another running session'
owner_case allow "$other_session" bash 'git log'         'read-only git, worktree of another running session'
owner_case allow "$gone 1"        bash 'git commit -m x' 'commit, owner has exited'

claims_case() { # yes|no edit|bash path-or-command label [cwd]
  local hook=guard-branch.sh input
  rm -f "$owner_file"
  if [[ $2 == edit ]]; then
    input=$(jq -n --arg f "$3" '{tool_input:{file_path:$f}}')
  else
    hook=guard-bash.sh
    input=$(jq -n --arg c "$3" --arg d "${5:-$wt}" '{cwd:$d,tool_input:{command:$c}}')
  fi
  # shellcheck disable=SC2016 # expanded by the fake session
  CLAUDE_PROJECT_DIR=$repo "$tmp/bin/claude" -c '"$1" <<<"$2" >/dev/null 2>&1; exit 0' _ "$here/$hook" "$input"
  report "$1" "$([[ -s $owner_file ]] && echo yes || echo no)" "$4"
}

# Only a commit whose folder is certain takes or checks the lock.
claims_case yes bash "cd $wt && git commit -m x"            'commit after a leading cd claims' "$tmp"
claims_case yes bash "git -C $wt commit -m x"               'commit with -C claims' "$tmp"
claims_case no  bash 'git add -A && cd ../c && git commit -m x' 'commit after a later cd claims nothing'
claims_case no  bash '(cd ../c && git commit -m x)'         'commit in a subshell cd claims nothing'
claims_case no  bash 'git -C ../c -c user.name=x commit -m x' 'commit with options after -C claims nothing'
claims_case no  bash "git -C $wt commit -m x && git commit -m y" 'two commits claim nothing'
claims_case no  bash 'GIT_DIR=../c/.git git commit -m x'    'commit with GIT_DIR claims nothing'
owner_case allow "$other_session" bash 'git add -A && cd ../c && git commit -m x' 'commit elsewhere is not refused by the owner of the cwd'

# A call that another check refuses must not take the worktree.
claims_case no edit "$wt/pnpm-lock.yaml"                    'a refused edit claims nothing'
claims_case no bash 'git commit -m x && git push origin main' 'a refused command claims nothing'

nested_case() { # parent-owns|child-owns label
  local rc got=allow input
  rm -f "$owner_file"
  input=$(jq -n --arg f "$wt/a.ts" '{tool_input:{file_path:$f}}')
  # shellcheck disable=SC2016 # expanded by the fake sessions
  CLAUDE_PROJECT_DIR=$repo "$tmp/bin/claude" -c '
    started() {
      local stat fields
      read -r stat <"/proc/$1/stat"; read -ra fields <<<"${stat##*) }"
      echo "$1 ${fields[19]}"
    }
    if [[ $1 == parent-owns ]]; then
      started $$ >"$2"
      "$5" -c '\''"$1" <<<"$2" >/dev/null 2>&1; exit $?'\'' _ "$3" "$4"; rc=$?
    else
      "$5" -c "read -r -t 30 <> <(:)" & child=$!
      until [[ $(cat "/proc/$child/comm") == claude ]]; do sleep 0.1; done
      started "$child" >"$2"
      "$3" <<<"$4" >/dev/null 2>&1; rc=$?
      kill "$child"
    fi
    exit "$rc"' _ "$1" "$owner_file" "$here/guard-branch.sh" "$input" "$tmp/bin/claude"; rc=$?
  [[ $rc -eq 2 ]] && got=deny
  report allow "$got" "$2"
}
nested_case parent-owns 'edit by a claude started by the owning session'
nested_case child-owns  'edit by the session whose own child claude holds the worktree'

# A takeover waits for one already under way, then sees its result.
echo "$gone 1" >"$owner_file"
exec 9>"$owner_file.lock"
flock 9
# shellcheck disable=SC2016 # expanded by the fake session
jq -n --arg f "$wt/a.ts" '{tool_input:{file_path:$f}}' |
  CLAUDE_PROJECT_DIR=$repo "$tmp/bin/claude" -c '"$1" >/dev/null 2>&1; exit $?' _ "$here/guard-branch.sh" 9>&- &
racer=$!
sleep 1
echo "$other_session" >"$owner_file"
exec 9>&-
wait "$racer"; rc=$?
report deny "$([[ $rc -eq 2 ]] && echo deny || echo allow)" 'edit racing another session takeover'

echo "$other_session" >"$owner_file"
# shellcheck disable=SC2016 # expanded by the fake session
out=$(jq -n --arg f "$wt/a.ts" '{tool_input:{file_path:$f}}' |
  CLAUDE_PROJECT_DIR=$repo "$tmp/bin/claude" -c '"$1"; exit $?' _ "$here/guard-branch.sh" 2>&1)
report yes "$([[ $out == *'To continue this branch'* && $out == *'For unrelated work'* ]] && echo yes || echo no)" 'the refusal tells continuing a branch from unrelated work'
rm -f "$owner_file"

echo '# guard-generated'
generated_case deny  apps/web/src/api/schema.d.ts
generated_case deny  pnpm-lock.yaml
generated_case deny  apps/api/drizzle/meta/_journal.json
generated_case deny  apps/api/drizzle/meta/9999_snapshot.json
generated_case deny  apps/api/drizzle/0000_initial_schema.sql
generated_case deny  apps/api/drizzle/../drizzle/0000_initial_schema.sql
generated_case allow apps/api/drizzle/9999_brand_new.sql
generated_case allow apps/api/src/db/schema/member.ts
generated_case allow apps/web/src/api/client.ts
generated_case allow apps/web/src/api/schema.d.ts.md
generated_case allow package.json
generated_case allow .claude/settings.json
# A worktree's files, from a session started elsewhere; the migration is committed there only.
mkdir -p "$wt/apps/api/drizzle"
touch "$wt/apps/api/drizzle/0000_a.sql"
git -C "$wt" add apps
commit "$wt" -m migration
generated_case deny  pnpm-lock.yaml                   "$wt"    "$repo"
generated_case deny  apps/web/src/api/schema.d.ts     "$wt"    "$repo"
generated_case deny  apps/api/drizzle/0000_a.sql      "$wt"    "$repo"
generated_case allow apps/api/drizzle/0001_new.sql    "$wt"    "$repo"
generated_case allow package.json                     "$wt"    "$repo"
generated_case deny  pnpm-lock.yaml                   "$repo"  "$wt"
generated_case allow pnpm-lock.yaml                   "$other" "$repo"

echo '# remind-regenerate'
remind_case db:generate            s1 apps/api/src/db/schema/member.ts
remind_case none                   s1 apps/api/src/db/schema/account.ts
remind_case db:generate            s2 apps/api/src/db/schema/account.ts
remind_case generate:api-client    s1 apps/api/src/accounts/account.controller.ts
remind_case none                   s1 apps/api/src/accounts/dto/create-account.dto.ts
remind_case @bagheera/money        s1 packages/money/src/index.ts
remind_case @bagheera/reference-data s1 packages/reference-data/src/seed.ts
remind_case none                   s3 apps/api/src/db/schema/member.integration-spec.ts
remind_case none                   s3 apps/api/src/accounts/account.controller.spec.ts
remind_case none                   s3 apps/api/src/accounts/account.service.ts
remind_case none                   s3 apps/web/src/pages/x.vue
remind_case none                   s3 packages/money/package.json
remind_case db:generate            s4 apps/api/src/db/schema/member.ts           "$wt"    "$repo"
remind_case generate:api-client    s4 apps/api/src/accounts/account.controller.ts "$wt"    "$repo"
remind_case @bagheera/money        s4 packages/money/src/index.ts                "$repo"  "$wt"
remind_case none                   s5 apps/api/src/db/schema/member.ts           "$other" "$repo"

# A remote, and a clone of it that falls behind.
origin=$tmp/origin
clone=$tmp/clone
git init -q -b main "$origin"
commit "$origin" --allow-empty -m init
git clone -q "$origin" "$clone"
git -C "$clone" worktree add -q -b feat/wt "$tmp/clone-wt"

advance() { # file
  echo x >>"$origin/$1"
  git -C "$origin" add "$1"
  commit "$origin" -m "$1"
}

update_case() { # none|<substring> <yes if main must reach origin's> label [project]
  local out rc got synced=no
  out=$(CLAUDE_PROJECT_DIR=${4:-$clone} "$here/update-main.sh" </dev/null); rc=$?
  [[ $(git -C "$clone" rev-parse main) == $(git -C "$origin" rev-parse main) ]] && synced=yes
  if [[ $rc -ne 0 ]]; then got="exit-$rc"
  elif [[ -z $out ]]; then got=none
  elif [[ $1 != none && $out == *"$1"* ]]; then got=$1
  else got="unexpected: $out"; fi
  report "$1 $2" "$got $synced" "$3"
}

echo '# update-main'
update_case none          yes 'already up to date'
advance a
update_case 'main updated' yes 'behind'
advance CLAUDE.md
update_case 'read'        yes 'CLAUDE.md changed'
advance a
update_case 'main updated' yes 'from a linked worktree' "$tmp/clone-wt"
advance a
git -C "$clone" switch -q -c feat/x
update_case 'not updated' no  'main checkout on another branch'
git -C "$clone" switch -q main
commit "$clone" --allow-empty -m local
update_case 'not updated' no  'main diverged'

exit $fail
