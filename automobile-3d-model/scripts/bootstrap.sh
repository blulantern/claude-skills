#!/usr/bin/env bash
# Install the automobile-3d-model toolkit into a project directory.
# Usage: bootstrap.sh <project-dir>
# Copies tools/, viewer/, tests/, package.json, README.md and the project agent; never overwrites
# existing files (prints what it skipped); then runs npm install.
set -euo pipefail
SKILL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="$SKILL_DIR/assets/toolkit"
DEST="${1:?usage: bootstrap.sh <project-dir>}"
mkdir -p "$DEST"
# resolve to an absolute path BEFORE cd-ing into the toolkit: a relative "." used to install into the skill itself
DEST="$(cd "$DEST" && pwd)"
case "$DEST" in "$SKILL_DIR"*) echo "bootstrap: refusing to install into the skill directory ($DEST)" >&2; exit 1;; esac
cd "$SRC"
skipped=0
while IFS= read -r -d '' f; do
  rel="${f#./}"
  if [ -e "$DEST/$rel" ]; then echo "skip (exists): $rel"; skipped=$((skipped+1)); continue; fi
  mkdir -p "$DEST/$(dirname "$rel")"
  cp "$f" "$DEST/$rel"
done < <(find . -type f -print0)
mkdir -p "$DEST/models"
[ -e "$DEST/models/registry.json" ] || echo '{ "models": [] }' > "$DEST/models/registry.json"
echo "toolkit copied to $DEST ($skipped existing files kept)"
cd "$DEST"
npm install --no-fund --no-audit
node tools/cli.mjs doctor || true
