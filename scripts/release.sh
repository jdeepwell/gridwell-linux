#!/bin/sh
# Release GridWell for Linux.
#
#   scripts/release.sh 1.2.3            check, bump version-name, commit, tag, build the zip
#   scripts/release.sh 1.2.3 --github   the same, then push main + tag and create the GitHub
#                                       release with the zip (needs `gh`, logged in)
#
# Without --github nothing leaves this machine. The upload to extensions.gnome.org
# is always manual (the script prints the steps at the end).
#
# Refuses to run unless:
#   - the version looks like X.Y.Z and its tag (vX.Y.Z) does not exist yet,
#   - the branch is main and the working tree is clean,
#   - CHANGELOG.md has a "## [X.Y.Z] - YYYY-MM-DD" section,
#   - metadata.json has a project url,
#   - the unit tests pass (the schema is checked by the build).
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
UUID=gridwell@jdeepwell.github.io
META=extension/metadata.json

die() {
    echo "release: $*" >&2
    exit 1
}

VERSION="${1:-}"
GITHUB=0
[ "${2:-}" = "--github" ] && GITHUB=1
[ $# -le 2 ] || die "usage: scripts/release.sh X.Y.Z [--github]"
echo "$VERSION" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$' || die "usage: scripts/release.sh X.Y.Z [--github]"
TAG="v$VERSION"

# --- Checks -------------------------------------------------------------------
[ "$(git rev-parse --abbrev-ref HEAD)" = main ] || die "not on branch main"
[ -z "$(git status --porcelain)" ] || die "working tree is not clean"
git rev-parse -q --verify "refs/tags/$TAG" >/dev/null && die "tag $TAG already exists"

grep -Eq "^## \[$VERSION\] - [0-9]{4}-[0-9]{2}-[0-9]{2}" CHANGELOG.md ||
    die "CHANGELOG.md has no '## [$VERSION] - YYYY-MM-DD' section. Update it first."

mkdir -p dist
NOTES="dist/release-notes-$VERSION.md"
awk -v v="## [$VERSION]" '
    index($0, v) == 1 { on = 1; next }
    on && /^## \[/ { exit }
    on { print }
' CHANGELOG.md > "$NOTES"
[ -s "$NOTES" ] || die "the CHANGELOG.md section for $VERSION is empty"

gjs -c "
const {GLib} = imports.gi;
const m = JSON.parse(new TextDecoder().decode(GLib.file_get_contents('$META')[1]));
if (!/^https:\/\//.test(m.url ?? ''))
    throw new Error('metadata.json has no https url');
" || die "metadata.json needs a project url"

echo "== Unit tests"
tests/run.sh >/dev/null || die "unit tests failed (run tests/run.sh)"

if [ "$GITHUB" = 1 ]; then
    command -v gh >/dev/null || die "--github needs the GitHub CLI (gh)"
    git remote get-url origin >/dev/null 2>&1 || die "--github needs a remote 'origin'"
fi

# --- Version bump ---------------------------------------------------------------
gjs -c "
const {GLib} = imports.gi;
const m = JSON.parse(new TextDecoder().decode(GLib.file_get_contents('$META')[1]));
m['version-name'] = '$VERSION';
GLib.file_set_contents('$META', JSON.stringify(m, null, 2) + '\n');
"
if [ -n "$(git status --porcelain)" ]; then
    git add "$META"
    git commit -q -m "Release $VERSION"
    echo "== Committed version-name $VERSION"
else
    echo "== version-name is already $VERSION"
fi

# --- Build and tag ---------------------------------------------------------------
echo "== Build"
scripts/build.sh >/dev/null
ZIP="dist/$UUID.shell-extension.zip"
cp "$ZIP" "dist/gridwell-$VERSION.shell-extension.zip"
git tag -a "$TAG" -m "GridWell $VERSION"
echo "== Tagged $TAG"

if [ "$GITHUB" = 1 ]; then
    echo "== Push and GitHub release"
    git push origin main
    git push origin "$TAG"
    gh release create "$TAG" "dist/gridwell-$VERSION.shell-extension.zip" \
        --title "GridWell $VERSION" --notes-file "$NOTES"
fi

cat <<EOF

Release $VERSION is ready:
  zip:   dist/gridwell-$VERSION.shell-extension.zip
  notes: $NOTES
EOF
if [ "$GITHUB" = 0 ]; then
    cat <<EOF

Next steps (manual):
  1. Push:            git push origin main && git push origin $TAG
  2. GitHub release:  scripts/release.sh was run without --github; create it on github.com
                      with the zip and the notes above, or install gh and use --github next time.
EOF
fi
cat <<EOF
  3. extensions.gnome.org: log in, open https://extensions.gnome.org/upload/ and upload
     dist/gridwell-$VERSION.shell-extension.zip. Review takes a few days.
EOF
