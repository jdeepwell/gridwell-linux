// SPDX-License-Identifier: GPL-2.0-or-later
//
// Cached GSettings values for the shell side. The input path reads only from this
// cache (plain JS properties), never from GSettings directly. Values are refreshed
// on the `changed` signal.
//
// No gi:// imports: the Gio.Settings object is passed in, so this module can be
// tested with a fake settings object.

import * as Grid from './grid.js';
import * as Log from './log.js';
import * as Modifiers from './modifiers.js';

/** key → [getter on Gio.Settings, property name, optional parser] */
export const KEYS = {
    'grid-config': ['get_string', 'gridConfig', parseGridConfig],
    'paused': ['get_boolean', 'paused'],
    'debug-logging': ['get_boolean', 'debugLogging'],
    'raise-window-on-drag': ['get_boolean', 'raiseWindowOnDrag'],
    'min-window-width': ['get_int', 'minWindowWidth'],
    'min-window-height': ['get_int', 'minWindowHeight'],
    'resize-border-percent': ['get_double', 'resizeBorderPercent'],
    'resize-border-min-pixels': ['get_int', 'resizeBorderMinPixels'],
    'edge-zone-percent': ['get_double', 'edgeZonePercent'],
    'edge-shrink-min-width': ['get_int', 'edgeShrinkMinWidth'],
    'bottom-zone-height': ['get_int', 'bottomZoneHeight'],
    'trigger-shortcut': ['get_string', 'trigger', parseTrigger],
    'window-snap-modifiers': ['get_strv', 'windowSnapModifiers', Modifiers.normalize],
    'app-window-snap-modifiers': ['get_strv', 'appWindowSnapModifiers', Modifiers.normalize],
    'grid-snap-modifiers': ['get_strv', 'gridSnapModifiers', Modifiers.normalize],
    'edge-shrink-modifiers': ['get_strv', 'edgeShrinkModifiers', Modifiers.normalize],
    'zone-preview-active': ['get_boolean', 'zonePreviewActive'],
};

function parseGridConfig(json) {
    const {config, error} = Grid.parseGridConfig(json);
    if (error)
        Log.warn(`grid-config ${error}; using the default grid on every monitor`);
    return config;
}

function parseTrigger(json) {
    const {trigger, error} = Modifiers.parseTriggerShortcut(json);
    if (error)
        Log.warn(`trigger-shortcut ${error}; using ${Modifiers.triggerDisplayString(trigger)}`);
    return trigger;
}

export class SettingsCache {
    /**
     * @param {object} gioSettings  a Gio.Settings for org.gnome.shell.extensions.gridwell
     * @param {(key: string) => void} [onChanged]  called after a cached value changed
     */
    constructor(gioSettings, onChanged = () => {}) {
        this._settings = gioSettings;
        this._onChanged = onChanged;

        for (const key of Object.keys(KEYS))
            this._load(key);

        this._changedId = gioSettings.connect('changed', (_s, key) => {
            try {
                if (!(key in KEYS))
                    return;
                this._load(key);
                this._onChanged(key);
            } catch (e) {
                Log.error(`settings '${key}' change handler failed`, e);
            }
        });
    }

    _load(key) {
        const [getter, prop, parse] = KEYS[key];
        const raw = this._settings[getter](key);
        this[prop] = parse ? parse(raw) : raw;
    }

    destroy() {
        if (this._changedId) {
            this._settings.disconnect(this._changedId);
            this._changedId = 0;
        }
        this._settings = null;
        this._onChanged = null;
    }
}
