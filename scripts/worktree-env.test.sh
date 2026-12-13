#!/usr/bin/env bash
# What the Makefile does in the main checkout and in a linked git worktree (Compose project, ports,
# .env source, e2e project, SLOT), read from `make` without starting anything, in a throwaway
# repository that holds a copy of the Makefile. Run: scripts/worktree-env.test.sh
set -u

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
root=$(cd "$here/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null

fail=0
report() { # want got label
  if [[ $1 == "$2" ]]; then echo "ok   $1  $3"; else echo "FAIL want=$1 got=$2  $3"; fail=1; fi
}

main=$tmp/main
mkdir -p "$main/scripts" "$main/apps/web" "$main/apps/api"
echo EXAMPLE >"$main/apps/api/.env.example"
cp "$root/Makefile" "$main/"
cp "$root/scripts/worktree-slug.sh" "$main/scripts/"
echo '{}' >"$main/apps/web/package.json"
git init -q -b main "$main"
git -C "$main" add -A
git -C "$main" commit -q -m init
echo MAIN >"$main/apps/api/.env" # gitignored in the real repository: not committed, not in a worktree
git -C "$main" worktree add -q -b feat/a "$tmp/wt/Feat.A"
git -C "$main" worktree add -q -b feat/b "$tmp/wt/e2e-auth"
git -C "$main" worktree add -q -b feat/c "$tmp/wt/auth"

# make [args] in a checkout, errors dropped (the docker.sock stat fails where there is no Docker)
mk() { local dir=$1; shift; (cd "$dir" && make -s "$@" 2>/dev/null); }
var() { # dir name: an exported variable, as make sees it
  (cd "$1" && make -pn 2>/dev/null) | sed -n "s/^$2 := //p" | head -n 1
}
slot=$(printf %s feat-a | cksum | awk '{print $1 % 90 + 1}')

report '' "$(var "$main" COMPOSE_PROJECT_NAME)" 'main checkout: default Compose project'
report 'Web      http://localhost:5173' "$(mk "$main" urls | head -n 1)" 'main checkout: default ports'
report 'docker compose -p bagheera-e2e -f docker/compose.yml -f docker/compose.e2e.yml up -d' \
  "$(mk "$main" -n test-e2e | grep -o 'docker compose -p bagheera-e2e .* up -d' | sed 's/ --build.*//; s/ -f docker\/compose.worktree.yml//')" 'main checkout: one e2e project'

report bagheera-wt-feat-a "$(var "$tmp/wt/Feat.A" COMPOSE_PROJECT_NAME)" 'worktree: own Compose project, folded name'
report "Web      http://localhost:$((5173 + slot))" "$(mk "$tmp/wt/Feat.A" urls | head -n 1)" 'worktree: ports shifted by the slot'
report 'Web      http://localhost:5180' "$(mk "$tmp/wt/Feat.A" urls SLOT=7 | head -n 1)" 'worktree: SLOT overrides'
report "$tmp/main/.git" "$(var "$tmp/wt/Feat.A" WORKTREE_GIT_COMMON_DIR)" 'worktree: main .git handed to the check service'
for bad in 0 91 x ''; do
  (cd "$tmp/wt/Feat.A" && make -s urls SLOT="$bad" >/dev/null 2>&1) && got=accepted || got=refused
  report refused "$got" "worktree: SLOT='$bad' refused"
done

report 'docker compose -p bagheera-e2e-feat-a' "$(mk "$tmp/wt/Feat.A" -n test-e2e | grep -o 'docker compose -p bagheera-e2e-[a-z0-9_-]*' | head -n 1)" 'worktree: its own e2e project'
# Any target creates the worktree's apps/api/.env (compose reads it for every command): from the main
# checkout's, else from the example.
rm -f "$tmp/wt/Feat.A/apps/api/.env"
mk "$tmp/wt/Feat.A" -n ps >/dev/null
report MAIN "$(cat "$tmp/wt/Feat.A/apps/api/.env" 2>/dev/null)" 'worktree: .env copied from the main checkout by any target'
rm "$main/apps/api/.env"
mk "$tmp/wt/e2e-auth" -n ps >/dev/null
report EXAMPLE "$(cat "$tmp/wt/e2e-auth/apps/api/.env" 2>/dev/null)" 'worktree: .env falls back to the example'
mk "$main" -n ps >/dev/null
if [[ -e $main/apps/api/.env ]]; then report none created 'main checkout: no .env created'; else report none none 'main checkout: no .env created'; fi
if mk "$tmp/wt/Feat.A" -n deploy | grep -q 'env -u COMPOSE_PROJECT_NAME'; then report unset unset 'worktree: deploy leaves the project name out'; else report unset kept 'worktree: deploy leaves the project name out'; fi

# The api's cookie names follow the web port (the app reads COOKIE_NAME_SUFFIX): the override must say so.
suffix_line="      COOKIE_NAME_SUFFIX: \${WEB_PORT:?}"
if grep -qxF "$suffix_line" "$root/docker/compose.worktree.yml"; then report set set 'worktree override: COOKIE_NAME_SUFFIX is the web port'; else report set missing 'worktree override: COOKIE_NAME_SUFFIX is the web port'; fi

# `e2e-auth`'s dev project must not be `auth`'s e2e project
report 'bagheera-wt-e2e-auth' "$(var "$tmp/wt/e2e-auth" COMPOSE_PROJECT_NAME)" 'worktree e2e-auth: dev project'
report 'docker compose -p bagheera-e2e-auth' "$(mk "$tmp/wt/auth" -n test-e2e | grep -o 'docker compose -p bagheera-e2e-[a-z0-9_-]*' | head -n 1)" 'worktree auth: e2e project'

exit $fail
