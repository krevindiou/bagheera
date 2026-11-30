#!/usr/bin/env bash
# PreToolUse(Bash) guard: turns two CLAUDE.md rules into real controls.
# deny = exit 2 + stderr (shown to the model); ask = JSON permissionDecision.

cmd=$(jq -r '.tool_input.command // ""')

# A command starts the string or follows a shell separator, optionally behind
# the rtk proxy, so `make exec-api CMD="pnpm test"` and `docker ... exec` pass.
start='(^|[;&|][[:space:]]*)(rtk[[:space:]]+)?'

local_runtime="${start}(pnpm|npx|drizzle-kit|vitest)([[:space:]]|$)"
git="${start}git[[:space:]]+((-C|-c)[[:space:]]+[^[:space:]]+[[:space:]]+)*"
git_write="${git}(commit|push)([[:space:]]|$)"
# Matched on its own: `git commit && git push` must still show the reminder.
git_push="${git}push([[:space:]]|$)"

if [[ $cmd =~ $local_runtime ]]; then
  echo 'Docker only: run it via `make exec-api CMD="..."` or `make exec-web CMD="..."` (CLAUDE.md).' >&2
  exit 2
fi

if [[ $cmd =~ $git_write ]]; then
  reason='CLAUDE.md: never commit or push unless the user explicitly asks'
  if [[ $cmd =~ $git_push ]]; then
    reason+=$'\nBefore pushing: tests in sync, make prepush, security-review skill.'
  fi
  jq -n --arg r "$reason" '{hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "ask",
    permissionDecisionReason: $r
  }}'
fi

exit 0
