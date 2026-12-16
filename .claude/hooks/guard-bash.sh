#!/usr/bin/env bash
# PreToolUse(Bash) guard: turns CLAUDE.md rules into real controls.
# deny = exit 2 + stderr (shown to the model).

. "${BASH_SOURCE[0]%/*}/checkout.sh"

input=$(cat)
cmd=$(jq -r '.tool_input.command // ""' <<<"$input")

bs_newline=$'\\\n'
cmd=${cmd//"$bs_newline"/ }

# A command starts the string, a line, a subshell or group, or follows a shell
# separator or keyword, optionally behind assignments and wrappers (rtk, env...).
# shortcut: `bash -c`, scripts and aliases are not seen; only a permission rule
# or a server-side protection would catch those.
word="(\"[^\"]*\"|'[^']*'|[^[:space:]\"';&|])+"
separator=$'[;&|(){`\n]'
start="(^|${separator}|(^|[[:space:];])(if|elif|then|do|else|while|until|!)[[:space:]])[[:space:]]*"
wrapper="[A-Za-z_][A-Za-z0-9_]*=(${word})?|env|command|time|nohup|sudo|rtk|proxy|timeout([[:space:]]+-[^[:space:]]+)*[[:space:]]+[0-9]+[smhd]?"
prefix="((${wrapper})[[:space:]]+)*"
end=$'([[:space:];&|(){}<>`]|$)'

local_runtime="${start}${prefix}(pnpm|npx|drizzle-kit|vitest)${end}"
git_option="((-C|-c|--git-dir|--work-tree|--namespace)[[:space:]]+${word}|-${word})[[:space:]]+"
git="${start}${prefix}([^[:space:];&|]*/)?git[[:space:]]+(${git_option})*"
git_commit="${git}commit${end}"
git_push="${git}push([[:blank:]][^;&|()<>\`"$'\n'"]*)?${end}"

# Every guard denies, so it ignores text: heredoc bodies, then quoted strings.
code=$(awk '
  word != "" { line = $0; sub(/^\t+/, "", line); if (line == word) word = ""; next }
  match($0, /(^|[^<])<<-?[ \t]*["\047]?[A-Za-z_][A-Za-z0-9_]*/) {
    word = substr($0, RSTART, RLENGTH); sub(/.*<<-?[ \t]*["\047]?/, "", word)
  }
  { print }
' <<<"$cmd")
quoted=$'\'[^\']*\'|"([^"\\\\]|\\\\.)*"'
while [[ $code =~ $quoted ]]; do code=${code/"${BASH_REMATCH[0]}"/Q}; done

if [[ $code =~ $local_runtime ]]; then
  echo 'Docker only: run it via `make exec-api CMD="..."` or `make exec-web CMD="..."` (CLAUDE.md).' >&2
  exit 2
fi

# The folder the `git $1` in the command runs in.
# shortcut: it is read before the command runs, and only a leading `cd`
# and `git -C` are followed; so switch branches in a command of its own.
target_dir() {
  local dir target path
  dir=$(jq -r '.cwd // "."' <<<"$input")
  for target in "^[[:space:]]*cd[[:space:]]+(${word})" "git[[:space:]]+-C[[:space:]]+(${word})[[:space:]]+$1"; do
    if [[ $cmd =~ $target ]]; then
      path=${BASH_REMATCH[1]//[\"\']/}
      path=${path/#\~/$HOME}
      [[ $path == /* ]] && dir=$path || dir=$dir/$path
    fi
  done
  printf '%s\n' "$dir"
}

# The branch it runs on.
branch() {
  git -C "$(target_dir "$1")" symbolic-ref --quiet --short HEAD 2>/dev/null
}

# True when `git push <args>` forces or writes `main`.
# shortcut: quotes and expansions ("main", $b, $(...)) hide a refspec and a
# push.default other than simple or current is not modelled; the ruleset on
# GitHub's `main` (no direct push, no force-push, no deletion) stays the backstop.
unsafe_push() {
  local arg dst remote='' refs='' skip=''
  for arg in "$@"; do
    [[ -n $skip ]] && { skip=; continue; }
    case $arg in
      # git takes an unambiguous prefix: --mir is --mirror, --al --all, --b --branches.
      --force* | --m* | --al* | --b* | +*) return 0 ;;
      --*=*) ;;
      # Options whose value is the next word (--push-option, --receive-pack,
      # --recurse-submodules, --exec, or -o ending a cluster like -uo).
      --pu* | --rec* | --ex*) skip=1 ;;
      --*) ;;
      -*f*) return 0 ;;
      -*o) skip=1 ;;
      -*) ;;
      *)
        [[ -z $remote ]] && { remote=$arg; continue; }
        refs=1
        dst=${arg##*:}
        # A pattern (refs/heads/*) or the matching refspec (:) writes main too.
        [[ $dst == *'*'* || $arg == : ]] && return 0
        dst=${dst#refs/}
        [[ ${dst#heads/} == main ]] && return 0
        [[ $arg == HEAD || $arg == @ ]] && [[ $(branch push) == main ]] && return 0
        ;;
    esac
  done
  [[ -z $refs && $(branch push) == main ]]
}

if [[ $code =~ $git_commit ]] &&
  { [[ $(checkout_of "$(target_dir commit)") == main ]] || [[ $(branch commit) == main ]]; }; then
  echo 'Never commit on `main` nor in the main checkout: work in a worktree (`git fetch origin && git worktree add .claude/worktrees/<slug> -b <type>/<slug> --no-track origin/main`) and commit there (CLAUDE.md, "Branches").' >&2
  exit 2
fi

# Redirections (2>&1, >log, &>/dev/null, >|log) are not push arguments.
redirect='&?[0-9]*[<>]+[&|]?[[:blank:]]*[^[:space:];&|()<>]*'
rest=$code
while [[ $rest =~ $redirect ]]; do rest=${rest/"${BASH_REMATCH[0]}"/ }; done
while [[ $rest =~ $git_push ]]; do
  read -ra args <<<"${BASH_REMATCH[${#BASH_REMATCH[@]} - 2]}"
  rest=${rest#*"${BASH_REMATCH[0]}"}
  if unsafe_push "${args[@]}"; then
    echo 'Never push to `main` nor force-push (CLAUDE.md, "Before pushing"): push a feature branch and open a PR.' >&2
    exit 2
  fi
done

# True when the command makes one commit, in the folder target_dir reads for certain: a
# worktree is claimed, or refused, only then.
certain_commit() {
  local rest=$code leading_cd="^[[:space:]]*cd[[:space:]]+${word}[[:space:]]*(&&|;)"
  [[ $rest =~ $leading_cd ]] && rest=${rest#"${BASH_REMATCH[0]}"}
  [[ $rest =~ ${start}${prefix}(cd|pushd)${end} || $rest =~ GIT_(DIR|WORK_TREE)= ]] && return 1
  [[ $rest =~ $git_commit ]] || return 1
  local found=${BASH_REMATCH[0]} plain="git[[:space:]]+(-C[[:space:]]+${word}[[:space:]]+)?commit"
  [[ $found =~ $plain ]] || return 1
  rest=${rest#*"$found"}
  [[ ! $rest =~ $git_commit ]]
}

# Last: a command refused above must not take the worktree.
if certain_commit; then
  dir=$(target_dir commit)
  [[ $(checkout_of "$dir") != linked ]] || claim_worktree "$dir" || exit 2
fi

exit 0
