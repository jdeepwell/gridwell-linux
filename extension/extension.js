// SPDX-License-Identifier: GPL-2.0-or-later
//
// GridWell for GNOME Shell. Entry point.
//
// enable() creates everything, disable() destroys everything. Nothing happens at
// import time or in the constructor (extensions.gnome.org review rule).

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {DragController} from './lib/dragController.js';
import {ZonePreview} from './lib/edgeZoneOverlay.js';
import {Indicator} from './lib/indicator.js';
import {InputFilter} from './lib/inputFilter.js';
import * as Log from './lib/log.js';
import * as Modifiers from './lib/modifiers.js';
import {MonitorPublisher} from './lib/monitors.js';
import {Onboarding} from './lib/onboarding.js';
import {SettingsCache} from './lib/settings.js';
import * as WindowList from './lib/windowList.js';

export default class GridWellExtension extends Extension {
    enable() {
        this._gioSettings = this.getSettings();
        this._settings = new SettingsCache(this._gioSettings, key => this._onSettingChanged(key));
        Log.setDebug(this._settings.debugLogging);

        this._drag = new DragController(this._settings);
        this._input = new InputFilter(this._settings, this._drag);
        this._monitors = new MonitorPublisher(this._gioSettings);
        this._zonePreview = new ZonePreview(this._settings);
        // A preferences window that crashed may have left the transient flag set.
        if (this._settings.zonePreviewActive)
            this._gioSettings.set_boolean('zone-preview-active', false);

        this._indicator = new Indicator(this, this._gioSettings, {
            onLogWindows: () => WindowList.describeAll(this._settings).forEach(l => Log.log(l)),
        });
        this._indicator.update(this._settings);
        Main.panel.addToStatusArea(this.uuid, this._indicator);
        this._onboarding = new Onboarding(this, this._gioSettings, () => this._indicator?.openSettings());

        Log.debug(`enabled ${this.metadata['version-name'] ?? ''} ` +
            `(trigger ${Modifiers.triggerDisplayString(this._settings.trigger)}` +
            `${this._settings.paused ? ', paused' : ''})`);
    }

    disable() {
        // Order: stop input first (ends any drag, removes filter and catcher),
        // then UI, then settings.
        this._onboarding?.destroy();
        this._onboarding = null;
        this._input?.destroy();
        this._input = null;
        this._drag?.destroy();
        this._drag = null;
        this._zonePreview?.destroy();
        this._zonePreview = null;
        this._monitors?.destroy();
        this._monitors = null;
        this._indicator?.destroy();
        this._indicator = null;
        this._settings?.destroy();
        this._settings = null;
        this._gioSettings = null;
        Log.debug('disabled');
        Log.setDebug(false);
    }

    _onSettingChanged(key) {
        switch (key) {
        case 'debug-logging':
            Log.setDebug(this._settings.debugLogging);
            this._indicator?.update(this._settings);
            break;
        case 'paused':
            Log.debug(this._settings.paused ? 'paused' : 'resumed');
            this._indicator?.update(this._settings);
            this._input?.sync('paused changed');
            break;
        case 'zone-preview-active':
        case 'edge-zone-percent':
        case 'bottom-zone-height':
            this._zonePreview?.sync();
            break;
        case 'trigger-shortcut':
            Log.debug(`trigger is now ${Modifiers.triggerDisplayString(this._settings.trigger)}`);
            this._input?.sync('trigger changed');
            break;
        }
    }
}
