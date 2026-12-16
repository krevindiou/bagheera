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

# True when process $1 is $2 or one of its ancestors.
runs_under() {
  local pid=$2 stat fields
  while ((pid > 1)); do
    [[ $pid == "$1" ]] && return 0
    read -r stat 2>/dev/null <"/proc/$pid/stat" || return 1
    read -ra fields <<<"${stat##*) }"
    pid=${fields[1]}
  done
  return 1
}

# A linked worktree belongs to the first session that edits or commits in it, until that
# session's process exits; a Claude process that session starts, or that started it, is
# the same session. Claims the worktree of folder $1 when it is free; fails, with the
# reason on stderr, when another running session holds it.
claim_worktree() {
  local me file
  me=$(session_process) || return 0
  file=$(git -C "$1" rev-parse --absolute-git-dir)/claude-owner
  (
    # Reading the owner and replacing it are one step, or two sessions could both take over.
    # No -w: BusyBox's flock has none. The hook's own timeout bounds the wait.
    flock 9
    read -r owner 2>/dev/null <"$file"
    if [[ -n $owner && $(process_of "${owner%% *}") == "$owner" ]]; then
      runs_under "${owner%% *}" "${me%% *}" || runs_under "${me%% *}" "${owner%% *}" && exit 0
      echo "This worktree belongs to another Claude session that is still running (pid ${owner%% *}). For unrelated work, create your own worktree under another name (CLAUDE.md, \"Branches\"). To continue this branch or its PR, which git won't check out in a second worktree, ask the user to close that session, or to tell you to delete $file." >&2
      exit 1
    fi
    echo "$me" >"$file"
  ) 9>"$file.lock"
}
