# GridWell for GNOME

A GNOME Shell extension for **resizing windows from anywhere near an edge** — no more aiming for a border that is a few pixels thin — and for snapping windows to your own grid or to the edges of other windows while you drag.

---
![GridWell Illustration](assets/hero.png)

---

GNOME already moves a window when you hold **Super** and drag it. GridWell turns the same gesture into a full window tool: grab a window **near any edge or corner** and the drag **resizes** it; grab it in the middle and it moves, as before. While you drag, a modifier key snaps the window to a grid or to other windows.

GridWell started as a macOS app. This is its Linux version for GNOME Shell. It works the same way, except where GNOME needs it to be different (see [Differences from the macOS app](#differences-from-the-macos-app)).

## Features

- **Resize from anywhere near an edge** — hold **Super** and left-drag anywhere in the outer quarter of a window (at least 40 px deep) to resize it from that edge. Corners resize both edges at once. No hunting for the thin border or the one corner pixel, and it works the same on every app.
- **Move from anywhere** — the same gesture in the middle of a window moves it, like GNOME's own Super+drag, but with snapping.
- **Snap to grid** — hold the grid snap combination (default: Ctrl) while dragging. Resizing snaps the dragged edges to the grid lines; moving makes the window fill the grid cell under the pointer.
- **Snap to windows** — hold the window snap combination (default: Shift) to line the window's edges up with the edges of other windows and of the screen. Great for resizing two windows so they meet exactly.
- **Per-app window snapping** — hold a dedicated combination (default: Alt) to snap only to windows of the same app.
- **Exact modifier combinations** — every feature is activated by its own modifier combination (e.g. Ctrl+Alt), and only when exactly that combination is held. Combinations can be pressed, changed or released at any point during a drag, and the window responds immediately. You can release Super once the drag has started.
- **Edge shrink** — hold the edge shrink combination while dragging a window towards the left or right screen edge, and it shrinks the deeper it goes into the edge zone. Its original size is remembered for the next time you pick it up. Inspired by [Scott Jenson](https://jenson.org/) — see his talk at https://youtu.be/V7AfAcQwLW0?t=1819
- **Bottom minimize** — with the same combination held, release a window in the bottom zone of the screen to minimize it.
- **Per-monitor grids** — configure a different column and row count for each monitor.
- **Configurable combinations** — the modifier combinations for snap-to-windows, snap-to-same-app-windows, snap-to-grid and edge shrink are set in the settings.
- **Works on any window** — including windows with client-side decorations or no title bar.
- **Configurable resize border** — how deep the edge zone is that resizes rather than moves: a percentage of the window size (default 25 %) with a minimum in pixels (default 40 px).
- **Minimum window size filter** — small windows below a configurable size are left alone.
- **Raise on drag** — optionally bring the window to the front when you start dragging (on by default).

## How it works

### Resizing a window

Hold **Super** and left-click within the **outer 25 %** of any edge (left, right, top or bottom; at least 40 px). Drag to resize. Corners resize both adjacent edges at once. The opposite edge stays where it is, also when an app refuses to get any smaller.

Once the drag has started, release Super and hold Ctrl to put the dragged edges on grid lines, or Shift to make them meet the edges of other windows (see [Snapping](#snapping)).

### Moving a window

Hold **Super** and left-click in the middle of any window. Drag to move it. Release the mouse button to finish.

A short tap of Super still opens the Activities overview as usual. Super+drag is handled by GridWell instead of GNOME's own Super+drag move.

### Snapping

While dragging, hold a modifier combination:

| Combination (default) | Effect |
|--------------------|--------|
| **Ctrl** | Snap to grid — the window jumps to a grid cell (see below) |
| **Shift** | Snap to windows — window edges align with the edges of all other windows and of the screen |
| **Alt** | Snap to same-app windows — like Shift, but limited to windows of the same app |
| *(none)* | Free movement, no snapping |

A feature is active only while **exactly** its combination is held — with grid snap on Ctrl, holding Ctrl+Alt does not snap to the grid. Super counts as a held key too: think of it as a key that only starts the drag. So start the drag, **release Super**, then hold the snap combination. Keeping just Super held gives a plain drag.

Combinations can be pressed, changed or released at any point during a drag, and the window responds immediately. Snapping to windows never pushes a window off the screen.

#### Grid snap — height behaviour

When moving a window with grid snap, it becomes one column wide, and its height depends on where the pointer sits within its row:

- **Top half of a row** — one row high.
- **Bottom half of a row** — two rows high (this row and the one below), if there is a row below.
- **Very near the bottom of the screen** (grids with more than 2 rows only) — full height.

The grid covers the usable area of each monitor: the top bar and docks are left out.

### Edge shrink and bottom minimize

Assign a combination to **Edge shrink** on the Keys page of the settings (off by default). While moving a window, hold that combination:

- **Side zones** — move towards the left or right screen edge. Inside the side zone the window shrinks the deeper you go, down to the minimum shrink width. The spot you grabbed stays under the pointer, and the window never leaves the screen sideways. Release the mouse to leave the window shrunk; its original size is remembered and restored the next time you pick it up with the combination held.
- **Bottom zone** — move into the bottom zone between the side zones. A highlighted strip appears; release the mouse to minimize the window. It is moved back to where the drag started first, so it reappears there when you bring it back (from the Activities overview or with Alt+Tab). Release the combination before the mouse to cancel.
- **Screen lock** — while the combination is held, the window stays on its current monitor, and edges shared with another monitor behave like outer screen edges. Release the combination to return the window to its original size and move it freely to another monitor; press it again to shrink there.

## Settings

Open the settings from the **GridWell menu in the top bar** (*Settings…*), or with `gnome-extensions prefs gridwell@jdeepwell.github.io`. The same menu pauses GridWell.

### Grid

Columns (1–12) and rows (1–8) for each connected monitor. A live preview shows the grid on the monitor, with the top bar area drawn darker.

### Behaviour

Raise on drag, the minimum window size (windows smaller than this are ignored), and the resize border (a percentage of the window size plus a minimum in pixels; together they decide how deep the edge zone is that resizes rather than moves).

**Screen Edges** sets the edge shrink zones: the side zone width (a percentage of each monitor's width, default 5 %), the bottom zone height (default 40 px) and the minimum shrink width (default 400 px). When you change a zone size, the zones are shown on all monitors. A window is never shrunk below the minimum window size, so it can always be picked up again.

### Keys

The combinations for snap-to-all-windows, snap-to-same-app-windows, snap-to-grid and edge shrink. Click a combination, hold the modifier keys, then release them. **Disable** turns a feature off, **Enable** records a combination again. A combination can only be used by one feature.

---

## Requirements

- GNOME Shell 49 on Wayland (tested on Rocky Linux 10.3). Older GNOME versions and X11 sessions are not supported yet.

## Installation

### From extensions.gnome.org

Search for **GridWell** on [extensions.gnome.org](https://extensions.gnome.org) or in the *Extension Manager* app, and switch it on.

### From a release zip

Download `gridwell-<version>.shell-extension.zip` from the [releases](https://github.com/jdeepwell/gridwell-linux/releases), then:

```sh
gnome-extensions install --force gridwell-<version>.shell-extension.zip
```

Log out and back in (on Wayland, GNOME Shell only picks up newly installed extensions at login), then enable it:

```sh
gnome-extensions enable gridwell@jdeepwell.github.io
```

## Differences from the macOS app

- The drag trigger is always **Super**. The macOS app also allows a trigger with a regular key and a mouse button trigger; GNOME does not let extensions see clicks or keys meant for app windows unless the trigger is held, so these are not available.
- The grid, snapping and the edge zones use the usable area of each monitor (below the top bar).
- Snapping to windows never pushes a window off the outer screen edges.

## Development

GridWell is plain GJS (ES modules); there is no build step beyond packing the zip.

```sh
git clone https://github.com/jdeepwell/gridwell-linux.git
cd gridwell-linux
scripts/install.sh        # symlinks extension/ into ~/.local/share/gnome-shell/extensions and enables it
```

Then log out and back in. Other useful commands:

- `tests/run.sh` — unit tests for the pure modules (geometry, grid, modifiers, settings), with plain `gjs`.
- `scripts/nested.sh` — a nested GNOME Shell in a window, with its own settings, only GridWell enabled and Ctrl+Alt as the trigger (your desktop keeps Super). Options: `--size WxH`, `--monitors N`, `--scale S`, `--fresh`.
- `scripts/build.sh` — builds the zip into `dist/`.
- `scripts/release.sh X.Y.Z [--github]` — checks, version bump, tag and zip for a release.
- Logs: `journalctl -f -o cat /usr/bin/gnome-shell` (turn on `debug-logging` in the extension's GSettings for per-event details).

## License

GPL-2.0-or-later. See [LICENSE](LICENSE).
