#!/usr/bin/env bash
# A directory name as the suffix of a Compose project name: lower case, [a-z0-9_-] only.
# The one rule behind a worktree's stack: the Makefile names it with this, worktree-clean.sh drops it by it.
printf %s "$1" | tr '[:upper:]' '[:lower:]' | tr -c 'a-z0-9_-' '-'
