#!/usr/bin/env bash
# Prints a version's section of a changelog, the lines under its
# "## <version>" heading up to the next one, or fails if it has none.
#
#   .github/release-notes.sh <CHANGELOG.md> <version>
set -euo pipefail

changelog=${1:?usage: release-notes.sh <CHANGELOG.md> <version>}
version=${2:?usage: release-notes.sh <CHANGELOG.md> <version>}

notes=$(awk -v heading="## $version" '
    /^```/ { fenced = !fenced }
    !fenced && $0 == heading { on = 1; next }
    !fenced && on && /^## / { exit }
    on
' "$changelog")
if [[ -z "${notes//[[:space:]]/}" ]]; then
    echo "$changelog has no \"## $version\" section. Move Unreleased under it before releasing." >&2
    exit 1
fi
printf '%s\n' "$notes"
