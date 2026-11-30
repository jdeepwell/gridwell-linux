// SPDX-License-Identifier: GPL-2.0-or-later
//
// Grabbable windows on the active workspace, in stacking order, and hit-testing.
// A window is grabbable when it is a normal window or dialog, not minimized, on the
// active workspace, not fullscreen, and at least the configured minimum size.

import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import {isMaximized, isMaximizedAny} from './compat.js';
import {rectStr} from './log.js';

const GRABBABLE_TYPES = new Set([
    Meta.WindowType.NORMAL,
    Meta.WindowType.DIALOG,
    Meta.WindowType.MODAL_DIALOG,
]);

/**
 * @param {object} limits  {minWindowWidth, minWindowHeight} (0 = no limit)
 */
export function isGrabbable(win, workspace, limits) {
    if (!win || win.minimized || win.is_override_redirect())
        return false;
    if (!GRABBABLE_TYPES.has(win.get_window_type()))
        return false;
    if (win.is_fullscreen())
        return false;
    if (!win.located_on_workspace(workspace))
        return false;
    const r = win.get_frame_rect();
    if (r.width <= 0 || r.height <= 0)
        return false;
    return r.width >= limits.minWindowWidth && r.height >= limits.minWindowHeight;
}

/**
 * Grabbable windows on the active workspace, **top first**.
 *
 * @returns {Meta.Window[]}
 */
export function grabbableWindows(limits) {
    const workspace = global.workspace_manager.get_active_workspace();
    const result = [];
    const actors = global.get_window_actors(); // bottom → top
    for (let i = actors.length - 1; i >= 0; i--) {
        const actor = actors[i];
        const win = actor.meta_window;
        if (actor.visible && isGrabbable(win, workspace, limits))
            result.push(win);
    }
    return result;
}

/** The topmost grabbable window containing the stage point, or null. */
export function windowAt(x, y, limits) {
    for (const win of grabbableWindows(limits)) {
        const r = win.get_frame_rect();
        if (x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height)
            return win;
    }
    return null;
}

/** Desktop app ID of a window, or its WM_CLASS, or ''. */
export function appId(win) {
    const app = Shell.WindowTracker.get_default().get_window_app(win);
    return app?.get_id() ?? win.get_wm_class() ?? '';
}

export function describeWindow(win) {
    const client = win.get_client_type() === Meta.WindowClientType.WAYLAND ? 'wayland' : 'x11';
    return `"${win.get_title()}" app=${appId(win) || '-'} client=${client} ` +
        `type=${win.get_window_type()} frame=${rectStr(win.get_frame_rect())}` +
        `${isMaximized(win) ? ' maximized' : isMaximizedAny(win) ? ' tiled' : ''}`;
}

/** Monitors and grabbable windows, for the debug log: one entry per journal line. */
export function describeAll(limits) {
    const display = global.display;
    const workspace = global.workspace_manager.get_active_workspace();
    const lines = [`monitors (primary=${display.get_primary_monitor()}):`];
    for (let i = 0; i < display.get_n_monitors(); i++) {
        lines.push(`  ${i}: geometry=${rectStr(display.get_monitor_geometry(i))} ` +
            `scale=${display.get_monitor_scale(i)} ` +
            `workArea=${rectStr(workspace.get_work_area_for_monitor(i))}`);
    }
    const windows = grabbableWindows(limits);
    lines.push(`grabbable windows, top first (${windows.length}):`);
    for (const win of windows)
        lines.push(`  ${describeWindow(win)}`);
    return lines;
}
