// SPDX-License-Identifier: GPL-2.0-or-later
//
// GridWell preferences. Runs in a separate GTK4/libadwaita process: no Meta,
// Main, St or Clutter here. Talks to the shell only through GSettings.
//
// Pages: Grid (Stage 4), Behaviour (Stage 7), Keys (Stage 6).

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {BehaviourPage} from './lib/prefs/behaviourPage.js';
import {GridPage} from './lib/prefs/gridPage.js';
import {KeysPage} from './lib/prefs/keysPage.js';

export default class GridWellPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        // Keep the settings object alive as long as the window.
        const settings = this.getSettings();
        window._settings = settings;
        window.set_default_size(640, 720);

        const grid = new GridPage(settings);
        window.add(grid.page);
        const behaviour = new BehaviourPage(settings);
        window.add(behaviour.page);
        const keys = new KeysPage(settings);
        window.add(keys.page);

        window.connect('close-request', () => {
            grid.destroy();
            behaviour.destroy();
            keys.destroy();
            return false;
        });
    }
}
