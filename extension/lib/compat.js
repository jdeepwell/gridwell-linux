// SPDX-License-Identifier: GPL-2.0-or-later
//
// GNOME Shell / Mutter version differences, in one place.
// Currently only GNOME 49 is supported (Description.md → Target matrix). When
// older versions come back, their branches go here, not into the callers.

import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';

/** GNOME 49: Meta.Window.is_maximized(). Before: get_maximized() !== 0. */
export function isMaximized(win) {
    if (typeof win.is_maximized === 'function')
        return win.is_maximized();
    return win.get_maximized() !== 0;
}

/** GNOME 49: unmaximize() takes no flags. Before: unmaximize(Meta.MaximizeFlags.BOTH). */
export function unmaximize(win) {
    win.unmaximize();
}

/** Clutter.Event.add_filter (GNOME 46+), Clutter.event_add_filter before. */
export function addEventFilter(stage, fn) {
    const add = Clutter.Event?.add_filter ?? Clutter.event_add_filter;
    return add(stage, fn);
}

export function removeEventFilter(id) {
    const remove = Clutter.Event?.remove_filter ?? Clutter.event_remove_filter;
    remove(id);
}

/**
 * Maximized in any direction. Covers fully maximized windows and GNOME's
 * half-screen tiles (which are vertically maximized).
 */
export function isMaximizedAny(win) {
    return win.get_maximize_flags() !== 0;
}

/** Runs `fn` once before the next redraw. GNOME 44+: compositor laters. */
export function addBeforeRedraw(fn) {
    return global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, fn);
}

export function removeLater(id) {
    global.compositor.get_laters().remove(id);
}
