# shellcheck shell=bash
# Sourced by the other hooks.

# Prints the closest existing folder of file $1: a new file's folder may not exist yet.
folder_of() {
  local dir=${1%/*}
  while [[ ! -d ${dir:=/} ]]; do dir=${dir%/*}; done
  printf '%s\n' "$dir"
}

# Prints "main" when folder $1 is in the project's main checkout, "linked" when it is in
# one of its linked worktrees (whose git dir differs from the common one), and nothing
# outside the project's repository.
checkout_of() {
  local project dirs
  project=$(git -C "${CLAUDE_PROJECT_DIR:-.}" rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || return 0
  dirs=$(git -C "$1" rev-parse --path-format=absolute --git-dir --git-common-dir 2>/dev/null) || return 0
  [[ ${dirs#*$'\n'} == "$project" ]] || return 0
  if [[ ${dirs%$'\n'*} == "$project" ]]; then echo main; else echo linked; fi
}

# Prints the root of the project's checkout holding file $1 (absolute, normalized), and
# nothing outside the project. It is not always the session's: a session in one checkout
# edits the files of others.
root_of() {
  local dir
  dir=$(folder_of "$1")
  [[ -n $(checkout_of "$dir") ]] || return 0
  git -C "$dir" rev-parse --show-toplevel 2>/dev/null
}

# Prints "<pid> <start time>" of process $1: a pid alone can be reused.
# shortcut: /proc and a process named `claude`; elsewhere worktrees are never claimed.
process_of() {
  local stat fields
  read -r stat 2>/dev/null <"/proc/$1/stat" || return 1
  read -ra fields <<<"${stat##*) }"
  echo "$1 ${fields[19]}"
}

# The Claude Code process this hook runs under. It outlives /clear, unlike the session id.
session_process() {
  local pid=$PPID comm stat fields
  while ((pid > 1)); do
    read -r comm 2>/dev/null <"/proc/$pid/comm" || return 1
    if [[ $comm == claude ]]; then
      process_of "$pid"
      return
    fi
    read -r stat 2>/dev/null <"/proc/$pid/stat" || return 1
    read -ra fields <<<"${stat##*) }"
    pid=${fields[1]}
  done
  return 1
}

# A linked worktree belongs to the first session that edits or commits in it, until that
# session's process exits. Claims the worktree of folder $1 when it is free; fails, with
# the reason on stderr, when another running session holds it.
claim_worktree() {
  local me file owner
  me=$(session_process) || return 0
  file=$(git -C "$1" rev-parse --absolute-git-dir)/claude-owner
  echo "$me" >"$file.$$"
  # A hard link is created whole or not at all: of two sessions claiming at once, one wins.
  if ln "$file.$$" "$file" 2>/dev/null; then
    rm -f "$file.$$"
    return 0
  fi
  read -r owner 2>/dev/null <"$file"
  if [[ $owner != "$me" && -n $owner && $(process_of "${owner%% *}") == "$owner" ]]; then
    rm -f "$file.$$"
    echo "This worktree belongs to another Claude session that is still running (pid ${owner%% *}): create your own worktree, under another name (CLAUDE.md, \"Branches\"). If the user wants this session to take it over, they close that session, or have you delete $file." >&2
    return 1
  fi
  mv -f "$file.$$" "$file"
}
