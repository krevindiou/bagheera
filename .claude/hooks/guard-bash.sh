#!/usr/bin/env bash
# PreToolUse(Bash) guard: turns two CLAUDE.md rules into real controls.
# deny = exit 2 + stderr (shown to the model); ask = JSON permissionDecision.

cmd=$(jq -r '.tool_input.command // ""')

# A command starts the string or follows a shell separator, optionally behind
# the rtk proxy, so `make exec-api CMD="pnpm test"` and `docker ... exec` pass.
start='(^|[;&|][[:space:]]*)(rtk[[:space:]]+)?'

local_runtime="${start}(pnpm|npx|drizzle-kit|vitest)([[:space:]]|$)"

# Wider than `start`, as a push must not slip through: also after a newline,
# behind `VAR=value` or `rtk proxy`, and with any option before `push`.
line_start=$'(^|[;&|\n][[:space:]]*)'
assignments="([A-Za-z_][A-Za-z0-9_]*=(\"[^\"]*\"|'[^']*'|[^[:space:]]*)[[:space:]]+)*"
git_options='((-C|-c)[[:space:]]+[^[:space:]]+[[:space:]]+|-[^[:space:]]+[[:space:]]+)*'
git_push="${line_start}${assignments}(rtk[[:space:]]+(proxy[[:space:]]+)?)?git[[:space:]]+${git_options}push([[:space:];&|)]|$)"

if [[ $cmd =~ $local_runtime ]]; then
  echo 'Docker only: run it via `make exec-api CMD="..."` or `make exec-web CMD="..."` (CLAUDE.md).' >&2
  exit 2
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
