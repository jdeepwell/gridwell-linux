# Changelog

All notable changes to GridWell for Linux (GNOME Shell extension). The macOS app has its own changelog.

## [1.0.1] - 2026-11-30

First version submitted to extensions.gnome.org. No change in behaviour.

### Changed
- Code comments describe the code itself, without references to development notes or the macOS sources.
- Removed two unused helper functions and the fallbacks for GNOME versions before 49 (only GNOME 49 is supported).

## [1.0.0] - 2026-11-30

First release of GridWell for GNOME Shell 49 (Wayland).

### Added
- **Resize from anywhere near an edge** — hold **Super** and left-drag near any edge of a window (its outer quarter, at least 40 px) to resize it; corners resize two edges at once. The same drag in the middle of a window moves it. You can release Super once the drag has started.
- **Snap to grid** — while dragging, hold **Ctrl** to snap the window to a grid cell. Moving makes the window one column wide and one or two rows high, depending on where the pointer sits in its row. Resizing snaps the dragged edges to the grid lines.
- **Snap to windows** — hold **Shift** to line the window up with the edges of the other windows and of the screen. Hold **Alt** to snap only to windows of the same app.
- **Exact modifier combinations** — each feature is active only while exactly its combination is held, and reacts at once when a combination is pressed or released during a drag. All combinations can be changed or disabled in the settings.
- **Edge shrink and bottom minimize** — assign a combination to *Edge shrink* in the settings (off by default). With it held, a window dragged into the left or right edge zone shrinks the deeper it goes, and its original size is remembered for the next drag. Releasing a window in the bottom zone minimizes it.
- **Per-monitor grids** — columns and rows for each monitor, with a live preview. The grid covers the usable area below the top bar.
- **Settings** — Grid, Behaviour (raise on drag, minimum window size, resize border, screen edge zones with an on-screen preview) and Keys pages, opened from the GridWell menu in the top bar. The menu also pauses GridWell.
- **First-run notification** — shown once, explaining how to use GridWell and where to find it.

### Differences from the macOS app
- The drag trigger is always **Super**. A trigger with a regular key and the mouse button trigger are not available: GNOME does not let extensions see clicks or keys meant for app windows unless the trigger is held.
- Window snapping never pushes a window off the outer screen edges.
