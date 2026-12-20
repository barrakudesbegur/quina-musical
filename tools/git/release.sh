#!/bin/sh
# Shared by linked worktrees. Only Codex production actions need a reservation.
set -eu

action=${1:-status}
if [ "${0##*/}" = pre-push ]; then
  [ -n "${CODEX_THREAD_ID:-}" ] || exit 0
  action=skip
  while read -r local_ref local_sha remote_ref remote_sha; do
    case "$remote_ref" in refs/heads/main|refs/tags/mac-v*) action=check ;; esac
  done
  [ "$action" = check ] || exit 0
fi
if [ "$action" = check ] && [ -z "${CODEX_THREAD_ID:-}" ]; then exit 0; fi

common=$(git rev-parse --path-format=absolute --git-common-dir)
lock=$common/quina-release
owner=${CODEX_THREAD_ID:-}
die() { echo "$*" >&2; exit 1; }
valid() {
  case "$1" in ''|*[!a-zA-Z0-9-]*) die 'A valid Codex thread ID is required.' ;; esac
}
status() {
  if [ ! -d "$lock" ]; then echo 'No local release owner.'; return; fi
  for entry in "$lock"/*; do
    if [ -d "$entry" ]; then echo "Release owned by Codex thread ${entry##*/}."; return; fi
  done
  echo 'Release ownership is changing. Check again.'
}
check() {
  valid "$owner"
  if [ ! -d "$lock/$owner" ]; then
    status >&2
    die 'Wait for the owner to finish, then run sh tools/git/release.sh claim before publishing.'
  fi
}
case "$action" in
  status) status ;;
  claim)
    valid "$owner"
    # Create the pre-push hook atomically. Never overwrite another hook or change Git configuration.
    if git config --get core.hooksPath >/dev/null; then die 'Custom hooksPath in use. Integrate the release guard with the existing hooks first.'; fi
    hook=$common/hooks/pre-push
    mkdir -p "$common/hooks"
    if [ ! -e "$hook" ]; then
      tmp=$(mktemp "$common/hooks/quina-pre-push.XXXXXX")
      trap 'rm -f "$tmp"' EXIT
      cp "$0" "$tmp"
      chmod 755 "$tmp"
      ln "$tmp" "$hook" 2>/dev/null || true
    fi
    [ -x "$hook" ] && cmp -s "$0" "$hook" || die 'Existing pre-push hook differs. Left it intact.'
    if mkdir "$lock" 2>/dev/null; then
      mkdir "$lock/$owner"
    fi
    check
    status ;;
  check) check ;;
  recover-empty)
    # Safe even if an interrupted owner has since completed its claim.
    rmdir "$lock" ;;
  finish|recover)
    if [ "$action" = recover ]; then owner=${2:-}; fi
    check
    # Removing the named entry first prevents stale owners from releasing a successor's lock.
    rmdir "$lock/$owner"
    rmdir "$lock" ;;
  *) die 'Usage: sh tools/git/release.sh status|claim|check|finish|recover-empty|recover <previous-thread-id>' ;;
esac
