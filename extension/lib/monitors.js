// SPDX-License-Identifier: GPL-2.0-or-later
//
// Monitors as seen by the geometry code (geometry.js → MonitorInfo), and the
// `detected-monitors` setting for the preferences window (which cannot ask Mutter
// itself). Shell layer.

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import * as Grid from './grid.js';
import * as Log from './log.js';
import {SignalGroup} from './signals.js';

function plainRect(r) {
    return {x: r.x, y: r.y, width: r.width, height: r.height};
}

function monitorRects() {
    const display = global.display;
    const rects = [];
    for (let i = 0; i < display.get_n_monitors(); i++)
        rects.push(plainRect(display.get_monitor_geometry(i)));
    return rects;
}

/**
 * One MonitorInfo per monitor, in Mutter's monitor order.
 * Called once per drag start, never per event.
 *
 * @param {object} gridConfig  parsed `grid-config` (SettingsCache.gridConfig)
 * @returns {import('./geometry.js').MonitorInfo[]}
 */
export function monitorInfos(gridConfig) {
    const workspace = global.workspace_manager.get_active_workspace();
    const rects = monitorRects();
    return rects.map((rect, i) => {
        const {columns, rows} = Grid.gridFor(rect, rects, gridConfig);
        return {
            index: i,
            rect,
            workArea: plainRect(workspace.get_work_area_for_monitor(i)),
            columns,
            rows,
        };
    });
}

/** Display names and connectors by monitor index. Best effort: {} on any error. */
function monitorNames() {
    const names = {};
    try {
        const manager = global.backend.get_monitor_manager();
        for (const logical of manager.get_logical_monitors()) {
            const outputs = logical.get_monitors();
            names[logical.get_number()] = {
                name: outputs.map(m => m.get_display_name()).filter(Boolean).join(' + '),
                connector: outputs.map(m => m.get_connector()).filter(Boolean).join(' + '),
            };
        }
    } catch (e) {
        Log.warn('could not read monitor names', e);
    }
    return names;
}

/** @returns {import('./grid.js').DetectedMonitor[]} */
export function detectedMonitors() {
    const display = global.display;
    const workspace = global.workspace_manager.get_active_workspace();
    const primary = display.get_primary_monitor();
    const rects = monitorRects();
    const names = monitorNames();
    return rects.map((rect, i) => ({
        index: i,
        key: Grid.screenKey(rect, rects),
        name: names[i]?.name || `Monitor ${i + 1}`,
        connector: names[i]?.connector ?? '',
        rect,
        workArea: plainRect(workspace.get_work_area_for_monitor(i)),
        scale: display.get_monitor_scale(i),
        primary: i === primary,
    }));
}

/**
 * Keeps `detected-monitors` current: written at enable and whenever the monitors
 * or work areas change, and only when the value differs (no needless dconf writes).
 */
export class MonitorPublisher {
    /** @param {object} gioSettings  Gio.Settings of the extension */
    constructor(gioSettings) {
        this._settings = gioSettings;
        this._signals = new SignalGroup();
        this._signals.connect(Main.layoutManager, 'monitors-changed', () => this.publish('monitors-changed'));
        this._signals.connect(global.display, 'workareas-changed', () => this.publish('workareas-changed'));
        this.publish('enable');
    }

    publish(why) {
        if (!this._settings)
            return;
        try {
            const json = JSON.stringify(detectedMonitors());
            if (json === this._settings.get_string('detected-monitors'))
                return;
            this._settings.set_string('detected-monitors', json);
            Log.debug(`detected-monitors updated (${why}): ${json}`);
        } catch (e) {
            Log.error('publishing detected-monitors failed', e);
        }
    }

    destroy() {
        this._signals.disconnectAll();
        this._settings = null;
    }
}
