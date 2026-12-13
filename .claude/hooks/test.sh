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

generated_case() { # deny|allow path
  local rc got=allow
  jq -n --arg f "$root/$2" '{tool_input:{file_path:$f}}' | "$here/guard-generated.sh" >/dev/null 2>&1; rc=$?
  [[ $rc -eq 2 ]] && got=deny
  report "$1" "$got" "$2"
}

remind_case() { # none|<substring> session path
  local out rc got
  out=$(jq -n --arg f "$root/$3" --arg s "$2" '{session_id:$s,tool_input:{file_path:$f}}' | "$here/remind-regenerate.sh"); rc=$?
  if [[ $rc -ne 0 ]]; then got="exit-$rc"
  elif [[ -z $out ]]; then got=none
  elif [[ $1 != none && $out == *"$1"* ]]; then got=$1
  else got="unexpected: $out"; fi
  report "$1" "$got" "$3 [$2]"
}

repo=$tmp/repo
git init -q "$repo"
echo .env >"$repo/.env.ignore"
git -C "$repo" config core.excludesFile "$repo/.env.ignore"

branch_case() { # deny|allow branch path
  local rc got=allow
  git -C "$repo" symbolic-ref HEAD "refs/heads/$2"
  jq -n --arg f "$3" '{tool_input:{file_path:$f}}' | CLAUDE_PROJECT_DIR=$repo "$here/guard-branch.sh" >/dev/null 2>&1; rc=$?
  [[ $rc -eq 2 ]] && got=deny
  report "$1" "$got" "${3#"$tmp"/} on $2"
}

echo '# guard-branch'
branch_case deny  main     "$repo/a.ts"
branch_case deny  main     "$repo/new/dir/a.ts"
branch_case allow feat/x   "$repo/a.ts"
branch_case allow main     "$repo/.env"
branch_case allow main     "$tmp/outside.ts"
branch_case allow main     "$repo/../outside.ts"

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

other=$tmp/other
git init -q "$other"
git -C "$other" symbolic-ref HEAD refs/heads/feat/y

on_branch_case() { # deny|allow branch-of-$repo command [cwd]
  local rc got=allow
  git -C "$repo" symbolic-ref HEAD "refs/heads/$2"
  jq -n --arg c "$3" --arg d "${4:-$repo}" '{cwd:$d,tool_input:{command:$c}}' | "$here/guard-bash.sh" >/dev/null 2>&1; rc=$?
  [[ $rc -eq 2 ]] && got=deny
  report "$1" "$got" "${3//"$tmp"\//} on $2"
}

on_branch_case deny  main   'git commit -m x'
on_branch_case deny  main   'git add . && git commit -m x'
on_branch_case deny  main   'if git commit -m x; then :; fi'
on_branch_case deny  main   "cd $repo && git commit -m x" "$tmp"
on_branch_case deny  main   "git -C $repo commit -m x" "$tmp"
on_branch_case deny  main   "git -C \"$repo\" commit -m x" "$other"
on_branch_case allow feat/x 'git commit -m x'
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

exit $fail
