#!/bin/sh
# Development install of GridWell into the current user's GNOME Shell.
# Run on the host, in a normal terminal. Idempotent.
#
#   scripts/install.sh          symlink extension/ into ~/.local/share/gnome-shell/extensions
#                               and compile its schema in place
#   scripts/install.sh --zip    build the zip and install that instead (a copy, like a user would get)
#
# Then it adds the UUID to org.gnome.shell enabled-extensions. GNOME on Wayland only
# picks up a newly installed extension at the next login (or in a fresh nested shell),
# so log out and back in afterwards. `gnome-extensions enable` cannot do this for a new
# extension: it asks the running shell, which does not know it yet.
set -eu
UUID=gridwell@jdeepwell.github.io
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$HOME/.local/share/gnome-shell/extensions/$UUID"

if [ "${1:-}" = "--zip" ]; then
    "$ROOT/scripts/build.sh"
    [ -L "$DEST" ] && rm "$DEST"
    gnome-extensions install --force "$ROOT/dist/$UUID.shell-extension.zip"
    echo "Installed zip to $DEST"
else
    glib-compile-schemas --strict "$ROOT/extension/schemas"
    mkdir -p "$(dirname "$DEST")"
    if [ -e "$DEST" ] && [ ! -L "$DEST" ]; then
        echo "$DEST exists and is not a symlink (zip install?). Remove it first." >&2
        exit 1
    fi
    ln -sfn "$ROOT/extension" "$DEST"
    echo "Linked $DEST -> $ROOT/extension"
fi

gjs -c "
const {Gio} = imports.gi;
const s = new Gio.Settings({schema_id: 'org.gnome.shell'});
const uuid = '$UUID';
const on = s.get_strv('enabled-extensions');
if (!on.includes(uuid))
    s.set_strv('enabled-extensions', [...on, uuid]);
const off = s.get_strv('disabled-extensions');
if (off.includes(uuid))
    s.set_strv('disabled-extensions', off.filter(u => u !== uuid));
print('enabled-extensions: ' + s.get_strv('enabled-extensions').join(', '));
"
echo "Done. Log out and back in to load the new version (Wayland cannot restart the shell in place)."
