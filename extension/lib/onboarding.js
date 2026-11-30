// SPDX-License-Identifier: GPL-2.0-or-later
//
// One-time notification after the first enable: where GridWell lives and how to
// use it. Linux stand-in for the macOS onboarding ("where is GridWell" window and
// the Accessibility prompt, which have no counterpart here).
//
// Shown a few seconds after enable, so it does not get lost in the login rush.
// `onboarding-shown` (hidden setting) is set when it is shown. disable() removes
// the pending timeout and the notification source.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';

import * as Log from './log.js';

const DELAY_MS = 3000;

export class Onboarding {
    /**
     * @param {object} extension     the Extension (for its path and name)
     * @param {Gio.Settings} gioSettings
     * @param {() => void} openSettings
     */
    constructor(extension, gioSettings, openSettings) {
        this._extension = extension;
        this._settings = gioSettings;
        this._openSettings = openSettings;
        this._source = null;
        this._timeoutId = 0;

        if (gioSettings.get_boolean('onboarding-shown'))
            return;
        this._timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, DELAY_MS, () => {
            this._timeoutId = 0;
            try {
                this._show();
            } catch (e) {
                Log.error('onboarding notification failed', e);
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _show() {
        const icon = Gio.icon_new_for_string(`${this._extension.path}/icons/gridwell-symbolic.svg`);
        this._source = new MessageTray.Source({title: this._extension.metadata.name, icon});
        this._source.connect('destroy', () => {
            this._source = null;
        });
        Main.messageTray.add(this._source);

        const notification = new MessageTray.Notification({
            source: this._source,
            title: 'GridWell is running',
            body: 'Hold Super and drag anywhere in a window to move it, or near an edge to ' +
                'resize it. Settings and Pause are in the GridWell menu in the top bar.',
        });
        notification.addAction('Settings', () => this._openSettings());
        this._source.addNotification(notification);
        this._settings.set_boolean('onboarding-shown', true);
    }

    destroy() {
        if (this._timeoutId) {
            GLib.source_remove(this._timeoutId);
            this._timeoutId = 0;
        }
        this._source?.destroy();
        this._source = null;
        this._openSettings = null;
        this._settings = null;
        this._extension = null;
    }
}
