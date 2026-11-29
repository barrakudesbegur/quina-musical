#!/bin/bash
# Notarizes one file with Apple's notary service, for the release workflow (D379, .github/workflows/mac-release.yml):
#   apps/mac/tools/notarize.sh <file: a zip of the app, or the signed dmg>
# The credentials are the profile `quina-notary` the workflow stored in its temporary keychain ($KEYCHAIN), never a
# file. Waits for Apple's answer and prints its log (warnings included); anything but Accepted fails the step.
set -euo pipefail
file="$1"
profile=(--keychain-profile quina-notary --keychain "$KEYCHAIN")
out=$(xcrun notarytool submit "$file" "${profile[@]}" --wait --timeout 45m --output-format json)
echo "$out"
id=$(node -p 'JSON.parse(process.argv[1]).id' "$out")
status=$(node -p 'JSON.parse(process.argv[1]).status' "$out")
xcrun notarytool log "$id" "${profile[@]}" || true
if [ "$status" != "Accepted" ]; then
  echo "::error::notarization of $(basename "$file"): $status (the log above says why)"
  exit 1
fi
