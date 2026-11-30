// SPDX-License-Identifier: GPL-2.0-or-later
//
// GNOME Shell / Mutter version differences, in one place.
// Currently only GNOME 49 is supported. Support for other versions belongs here,
// not in the callers.

import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';

/** Fully maximized (GNOME 49: is_maximized() replaced get_maximized()). */
export function isMaximized(win) {
    return win.is_maximized();
}

/** GNOME 49: unmaximize() takes no flags. */
export function unmaximize(win) {
    win.unmaximize();
}

/** Stage event filter (GNOME 46+: Clutter.Event.add_filter). */
export function addEventFilter(stage, fn) {
    return Clutter.Event.add_filter(stage, fn);
}

export function removeEventFilter(id) {
    Clutter.Event.remove_filter(id);
}

/**
 * Maximized in any direction. Covers fully maximized windows and GNOME's
 * half-screen tiles (which are vertically maximized).
 */
export function isMaximizedAny(win) {
    return win.get_maximize_flags() !== 0;
}

/** Runs `fn` once before the next redraw. */
export function addBeforeRedraw(fn) {
    return global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, fn);
}

export function removeLater(id) {
    global.compositor.get_laters().remove(id);
}
