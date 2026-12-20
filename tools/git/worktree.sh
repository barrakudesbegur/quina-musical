#!/bin/sh
# One worktree, one install. On APFS, clone prepared assets on write without
# sharing the laptop's journal, credentials, personal settings or relay token.
set -eu
cd "$(git rev-parse --show-toplevel)"
for dir in node_modules apps/*/node_modules packages/*/node_modules tools/e2e/node_modules data temp apps/cloud/.dev.vars; do
  if [ -L "$dir" ]; then echo "Use a fresh worktree. Refusing shared $dir." >&2; exit 1; fi
done
npm ci --prefer-offline --no-audit --no-fund
if [ ! -e apps/cloud/.dev.vars ]; then cp -n apps/cloud/.dev.vars.example apps/cloud/.dev.vars; fi
common=$(git rev-parse --path-format=absolute --git-common-dir)
source_root=$(dirname "$common")
[ "$(pwd -P)" != "$source_root" ] || exit 0
[ "$(uname)" = Darwin ] || exit 0
# A fresh checkout without a prepared pool still supports demo scenes.
for item in out/analysis out/hold out/interval out/hooks out/keys out/signatures out/repertoires \
  cache/repertoires cache/interval cache/voice cache/hold 'cache/[0-9]*' \
  media/2026/cards media/2026/output media/song media/covers media/stingers media/interval media/voice media/hold media/celebration; do
  for source in "$source_root/data/"$item; do
    [ -d "$source" ] && [ ! -L "$source" ] || continue
    dest="data/${source#"$source_root/data/"}"
    [ ! -e "$dest" ] && [ ! -L "$dest" ] || continue
    # Never follow a worktree's symlink into another checkout.
    mkdir -p "$(dirname "$dest")"
    [ "$(cd "$(dirname "$dest")" && pwd -P)" = "$(pwd -P)/$(dirname "$dest")" ] || exit 1
    cp -Rc "$source" "$dest"
  done
done
