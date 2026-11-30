# AGENTS.md — GridWell for Linux

Read `Description.md` first (platform decision, architecture, behaviour, deviations from macOS, stages), then `Status.md` (what is in progress and what is next). Continue from there.

When prompted with **"update status"**: update `Status.md` (move items, note where work stopped and the next step) and `Description.md` where the project changed (stages, decisions, answered questions). Keep both compact: record decisions, not work logs. Also update `Status.md` on your own before ending a session with significant work.

Do not commit unless explicitly asked to.

## The macOS reference project

- `GridWell.macOS/` is the shipping macOS app (Swift/SwiftUI): the **reference for behaviour**, not code to translate line by line. It is not part of this repository.
- **Never modify anything inside `GridWell.macOS/`.** Its own `AGENTS.md`, release scripts and Sparkle/DMG/notarization docs do not apply here. Do not run them.
- When Linux behaviour is unclear, read the Swift file from the mapping table in `Description.md`. Key files: `Gridwell/GridSnapper.swift` (geometry, ported to `lib/geometry.js`), `Gridwell/MouseInteractionHandler.swift` (drag session), `Gridwell/GridConfigStore.swift` and `Gridwell/ModifierKey.swift` (settings, modifiers), `Edge Shrink Feature.md`, `README.md`, `CHANGELOG.md`.
- `AX API Issues.md` and `WindowManipulator.swift` are macOS Accessibility workarounds that do not apply inside Mutter.
- Record intentional differences in the "Deliberate deviations" table in `Description.md`.

## Technology rules

- A **GNOME Shell extension** in GJS with ES modules (`gi://…`, `resource:///org/gnome/shell/…`). No transpile or bundling step.
- Code runs **inside the compositor**: no synchronous I/O in event handlers (cache settings, update on `changed`); catch and log errors at the boundaries (event filter, signal handlers); pass through every unhandled event (`Clutter.EVENT_PROPAGATE`).
- `enable()` creates everything, `disable()` destroys **everything** (filter, signals, timeouts, overlays, indicator, notification source, settings, any active drag). Nothing at import time or in the constructor. EGO reviews check this.
- Logic modules (`geometry.js`, `grid.js`, `modifiers.js`, `prefs/modifierRecorder.js`) stay **free of `gi://` and shell imports** so they are testable with plain `gjs -m`.
- GNOME-version differences go into `lib/compat.js` only.
- `prefs.js` runs in a separate GTK4/libadwaita process: no `Meta`, `Main`, `St`, `Clutter`. Shell ↔ prefs only through GSettings.
- Never change the user's GNOME settings persistently.
- Code comments must stand on their own for EGO reviewers: describe what the code does and why. No references to `GridWell.macOS/` files, `Description.md`, stages or other development notes, and no unused code (EGO rejects code that looks AI-generated or unnecessary).
- Log with `console.*` and a `[GridWell]` prefix. Without `debug-logging` only warnings and errors.

## Testing

**Never run GUI tests**, drive the desktop, take screenshots, or start/stop/reload GNOME Shell. Do not install or enable extensions in the user's session. For visual or interactive checks, ask the human and say exactly what to try and what to expect.

Before every release, run the Shexli static analyzer on the built zip (`pip install shexli` in a virtualenv, then `shexli dist/<zip>`) and fix what it reports.

You may run: `tests/run.sh` (or `gjs -m tests/<file>.js`), `glib-compile-schemas --strict --dry-run extension/schemas/`, `scripts/build.sh`, and read-only commands (versions, `gsettings get`, the journal). Keep the macOS geometry edge cases covered in `tests/geometry.test.js`.

Commands for the human:
- Development install: `scripts/install.sh`, then log out and back in (Wayland cannot restart the shell in place).
- Nested test shell: `scripts/nested.sh [--size WxH] [--monitors N] [--scale S] [--fresh]`. Own settings database, only GridWell enabled, trigger Ctrl+Alt, debug logging on. Close and rerun to test changes.
- Logs: `journalctl -f -o cat /usr/bin/gnome-shell`; prefs: `journalctl -f -o cat /usr/bin/gjs`.

Test target: GNOME 49 on Wayland. Before a release, test every `shell-version` in `metadata.json`.

## Artwork

`assets/hero.png` and `assets/screenshot.png` are generated: `gjs -m assets/src/hero.js` (needs the macOS hero image) and `gjs -m assets/src/screenshot.js`. Change the scripts, not the PNGs.

## Releasing

- `scripts/release.sh X.Y.Z [--github]`. Read it first.
- **Update `CHANGELOG.md` before every release.**
- Never push, upload to extensions.gnome.org or create GitHub releases unless explicitly asked.
