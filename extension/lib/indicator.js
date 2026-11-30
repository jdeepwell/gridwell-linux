// SPDX-License-Identifier: GPL-2.0-or-later
//
// Top bar indicator.
// Menu: Settings…, Pause GridWell, About GridWell (+ a debug-only log action).
// There is no Quit: users disable the extension instead.

import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as Dialog from 'resource:///org/gnome/shell/ui/dialog.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import * as Log from './log.js';

const PAUSED_OPACITY = 110;

/** Wayland app ID of GNOME's extension preferences service, which hosts prefs windows. */
const PREFS_APP_ID = 'org.gnome.Shell.Extensions';

export const Indicator = GObject.registerClass(
class GridWellIndicator extends PanelMenu.Button {
    /**
     * @param {import('resource:///org/gnome/shell/extensions/extension.js').Extension} extension
     * @param {Gio.Settings} gioSettings  for writing `paused`
     * @param {{onLogWindows: () => void}} actions
     */
    _init(extension, gioSettings, actions) {
        super._init(0.0, 'GridWell');
        this._extension = extension;
        this._gioSettings = gioSettings;

        this._icon = new St.Icon({
            gicon: Gio.icon_new_for_string(`${extension.path}/icons/gridwell-symbolic.svg`),
            style_class: 'system-status-icon',
        });
        this.add_child(this._icon);

        const settingsItem = this.menu.addAction('Settings…', () => this.openSettings());
        settingsItem.accessible_name = 'GridWell Settings';

        this._pauseItem = new PopupMenu.PopupSwitchMenuItem('Pause GridWell', false);
        this._pauseItem.connect('toggled', (_item, state) => {
            try {
                // setToggleState() from update() also emits 'toggled'; don't write back.
                if (this._gioSettings.get_boolean('paused') !== state)
                    this._gioSettings.set_boolean('paused', state);
            } catch (e) {
                Log.error('could not write paused', e);
            }
        });
        this.menu.addMenuItem(this._pauseItem);

        this._debugSeparator = new PopupMenu.PopupSeparatorMenuItem();
        this.menu.addMenuItem(this._debugSeparator);
        this._logItem = this.menu.addAction('Log windows and monitors', () => actions.onLogWindows());

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this.menu.addAction('About GridWell', () => this._showAbout());
    }

    /**
     * Bring an open settings window to the front, or open one. GNOME's prefs service
     * shows only one prefs window and rejects a second request without raising the
     * first ("Already showing a prefs dialog"; the shell logs that as an unhandled
     * promise rejection). So the menu looks for GridWell's own settings window (by
     * the prefs app ID and the window title) and only activates it. No other
     * extension or the extension system itself is touched.
     */
    openSettings() {
        try {
            const title = this._extension.metadata.name;
            const open = global.display.list_all_windows().find(w =>
                (w.get_wm_class() === PREFS_APP_ID || w.get_gtk_application_id() === PREFS_APP_ID) &&
                w.get_title() === title);
            if (open) {
                Main.activateWindow(open);
                return;
            }
            this._extension.openPreferences();
        } catch (e) {
            Log.error('could not open the settings', e);
        }
    }

    /** Reflect the cached settings (paused state, debug items). */
    update(settings) {
        this._pauseItem.setToggleState(settings.paused);
        this._icon.opacity = settings.paused ? PAUSED_OPACITY : 255;
        this._debugSeparator.visible = settings.debugLogging;
        this._logItem.visible = settings.debugLogging;
    }

    _showAbout() {
        if (this._aboutDialog)
            return;
        const meta = this._extension.metadata;
        const dialog = new ModalDialog.ModalDialog({destroyOnClose: true});
        dialog.connect('destroy', () => {
            if (this._aboutDialog === dialog)
                this._aboutDialog = null;
        });
        this._aboutDialog = dialog;
        dialog.contentLayout.add_child(new Dialog.MessageDialogContent({
            title: 'GridWell',
            description: `Version ${meta['version-name'] ?? meta.version ?? '?'}\n\n` +
                `${meta.description}\n\n` +
                'License: GPL-2.0-or-later',
        }));
        dialog.addButton({
            label: 'Close',
            action: () => dialog.close(),
            default: true,
        });
        dialog.open();
    }

    destroy() {
        // close() pops the modal grab properly; destroyOnClose then destroys it.
        this._aboutDialog?.close();
        this._aboutDialog = null;
        this._extension = null;
        this._gioSettings = null;
        super.destroy();
    }
});
