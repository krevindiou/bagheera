#!/usr/bin/env bash
# PreToolUse(Bash) guard: turns three CLAUDE.md rules into real controls.
# deny = exit 2 + stderr (shown to the model); ask = JSON permissionDecision.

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
start="(^|${separator}|(^|[[:space:];])(then|do|else|!)[[:space:]])[[:space:]]*"
wrapper="[A-Za-z_][A-Za-z0-9_]*=(${word})?|env|command|time|nohup|sudo|rtk|proxy|timeout([[:space:]]+-[^[:space:]]+)*[[:space:]]+[0-9]+[smhd]?"
prefix="((${wrapper})[[:space:]]+)*"
end=$'([[:space:];&|(){}<>`]|$)'

local_runtime="${start}${prefix}(pnpm|npx|drizzle-kit|vitest)${end}"
git_option="((-C|-c|--git-dir|--work-tree|--namespace)[[:space:]]+${word}|-${word})[[:space:]]+"
git="${start}${prefix}([^[:space:];&|]*/)?git[[:space:]]+(${git_option})*"
git_commit="${git}commit${end}"
git_push="${git}push${end}"

# The runtime and commit guards deny, so they ignore text: heredoc bodies, then
# quoted strings. The push guard only asks, so it reads the raw command.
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

if [[ $code =~ $git_commit ]]; then
  # shortcut: the branch is read before the command runs, and only a leading `cd`
  # and `git -C` are followed; so switch branches in a command of its own.
  dir=$(jq -r '.cwd // "."' <<<"$input")
  for target in "^[[:space:]]*cd[[:space:]]+(${word})" "git[[:space:]]+-C[[:space:]]+(${word})[[:space:]]+commit"; do
    if [[ $cmd =~ $target ]]; then
      path=${BASH_REMATCH[1]//[\"\']/}
      [[ $path == /* ]] && dir=$path || dir=$dir/$path
    fi
  done
  if [[ $(git -C "$dir" symbolic-ref --quiet --short HEAD 2>/dev/null) == main ]]; then
    echo 'Never commit on `main`: create a branch first (CLAUDE.md, "Branches").' >&2
    exit 2
  fi
fi

if [[ $cmd =~ $git_push ]]; then
  reason=$'CLAUDE.md: never push unless the user explicitly asks\nBefore pushing: tests in sync, make prepush, security-review skill.'
  jq -n --arg r "$reason" '{hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "ask",
    permissionDecisionReason: $r
  }}'
fi

exit 0
