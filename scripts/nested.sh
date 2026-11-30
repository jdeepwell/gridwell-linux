#!/bin/sh
# Run GridWell in a nested GNOME Shell (a window on the desktop), without logging out.
# Run on the host, in a normal terminal. Close the window to stop it.
#
#   scripts/nested.sh                     one 1920x1080 monitor
#   scripts/nested.sh --size 2560x1440    monitor size (applies to every dummy monitor)
#   scripts/nested.sh --monitors 2        two dummy monitors side by side (multi-monitor tests)
#   scripts/nested.sh --scale 1.5         dummy monitor scale (fractional scaling tests)
#   scripts/nested.sh --fresh             wipe the nested settings first
#
# The nested shell gets its OWN settings database (separate XDG_CONFIG_HOME under
# ~/.cache/gridwell-nested), so nothing here changes the real session: not the
# enabled extensions, not GridWell's settings. In it:
#   - only GridWell is enabled,
#   - the trigger is Ctrl+Alt, because the host desktop keeps Super for itself,
#   - debug logging is on.
# Apps started inside the nested shell also use that separate config directory.
# There is no secret service (keyring) in the nested shell: apps cannot store
# passwords there. Without this, xdg-desktop-portal waits 25 s for the keyring at
# startup, and every app launched in that time hangs until it gives up.
#
# Code changes: close the window and run this script again. Needs the symlink
# install (scripts/install.sh) once, so the shell finds the extension.
#
# Log: shown in this terminal and saved to ~/.cache/gridwell-nested/nested.log.
#   grep -E 'GridWell|JS ERROR' ~/.cache/gridwell-nested/nested.log
set -eu
UUID=gridwell@jdeepwell.github.io
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STATE="$HOME/.cache/gridwell-nested"
LINK="$HOME/.local/share/gnome-shell/extensions/$UUID"

MONITORS=1
SIZE=1920x1080
SCALE=
FRESH=0
while [ $# -gt 0 ]; do
    case "$1" in
    --monitors) MONITORS="$2"; shift 2 ;;
    --scale) SCALE="$2"; shift 2 ;;
    --fresh) FRESH=1; shift ;;
    --size) SIZE="$2"; shift 2 ;;
    -h|--help) sed -n '2,26p' "$0"; exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
    esac
done

case "$SIZE" in
*[!0-9x]*|x*|*x|*x*x*|"") echo "--size must look like 1920x1080, not '$SIZE'" >&2; exit 2 ;;
*x*) ;;
*) echo "--size must look like 1920x1080, not '$SIZE'" >&2; exit 2 ;;
esac

if [ ! -e "$LINK" ]; then
    echo "$LINK is missing. Run scripts/install.sh once first." >&2
    exit 1
fi

[ "$FRESH" = 1 ] && rm -rf "$STATE"
mkdir -p "$STATE/config" "$STATE/data/dbus-1/services"

# A secret service that fails at once. gnome-keyring's own service file finds the
# real session's keyring daemon and never registers on the private bus, so the
# portal's request would time out after 25 s. Service directories earlier in
# XDG_DATA_DIRS take precedence, so this file wins. XDG_DATA_HOME stays as it is:
# the shell finds the extension in ~/.local/share.
cat > "$STATE/data/dbus-1/services/org.freedesktop.secrets.service" <<'SERVICE'
[D-BUS Service]
Name=org.freedesktop.secrets
Exec=/bin/false
SERVICE
glib-compile-schemas --strict "$ROOT/extension/schemas"

export XDG_CONFIG_HOME="$STATE/config"
export XDG_DATA_DIRS="$STATE/data:${XDG_DATA_DIRS:-/usr/local/share:/usr/share}"
export MUTTER_DEBUG_NUM_DUMMY_MONITORS="$MONITORS"
export MUTTER_DEBUG_DUMMY_MODE_SPECS="$SIZE"
if [ -n "$SCALE" ]; then
    scales="$SCALE"
    i=1
    while [ "$i" -lt "$MONITORS" ]; do scales="$scales,$SCALE"; i=$((i + 1)); done
    export MUTTER_DEBUG_DUMMY_MONITOR_SCALES="$scales"
fi

echo "Nested shell: $MONITORS monitor(s) of $SIZE${SCALE:+, scale $SCALE}, trigger Ctrl+Alt, log $STATE/nested.log"

# dbus-run-session starts a private session bus, so dconf (and its settings
# database under XDG_CONFIG_HOME) is private to the nested shell, too.
dbus-run-session -- sh -c '
    set -e
    SCHEMAS="$1/extension/schemas"
    gsettings set org.gnome.shell enabled-extensions "[\"$2\"]"
    gsettings set org.gnome.shell disable-user-extensions false
    gsettings set org.gnome.shell welcome-dialog-last-shown-version "999"
    gsettings --schemadir "$SCHEMAS" set org.gnome.shell.extensions.gridwell trigger-shortcut \
        "{\"modifiers\":[\"Control\",\"Alt\"]}"
    gsettings --schemadir "$SCHEMAS" set org.gnome.shell.extensions.gridwell debug-logging true
    exec gnome-shell --nested --wayland
' nested "$ROOT" "$UUID" 2>&1 | tee "$STATE/nested.log"
