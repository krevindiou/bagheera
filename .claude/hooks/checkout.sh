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
