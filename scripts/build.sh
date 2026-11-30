#!/bin/sh
# Builds the extension zip into dist/.
#   scripts/build.sh
# Validates the schema strictly, then packs extension/ with gnome-extensions.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/extension"
OUT="$ROOT/dist"

glib-compile-schemas --strict --dry-run "$SRC/schemas"
mkdir -p "$OUT"
gnome-extensions pack "$SRC" \
    --force \
    --out-dir="$OUT" \
    --extra-source=lib \
    --extra-source=icons \
    --extra-source="$ROOT/LICENSE"
ls -l "$OUT"/*.shell-extension.zip
