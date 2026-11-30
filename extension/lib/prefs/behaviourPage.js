// SPDX-License-Identifier: GPL-2.0-or-later
//
// Preferences → Behaviour page. Counterpart of BehaviourTab in
// GridWell.macOS/Gridwell/PreferencesView.swift. Number fields instead of sliders,
// as on the Grid page.
//
// Changing a zone size shows the zones on all monitors (`zone-preview-active`)
// until PREVIEW_LINGER_MS after the last change. The shell hides them on its own
// after a longer safety timeout, in case this process dies with the flag set.
//
// Runs in the preferences process (GTK4/libadwaita): no Meta, Main, St or Clutter.

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const PREVIEW_LINGER_MS = 2000;

export class BehaviourPage {
    /** @param {Gio.Settings} settings */
    constructor(settings) {
        this._settings = settings;
        this._settingsIds = [];
        this._previewTimeoutId = 0;

        this.page = new Adw.PreferencesPage({
            title: 'Behaviour',
            icon_name: 'preferences-system-symbolic',
        });

        // Dragging
        const dragging = new Adw.PreferencesGroup({title: 'Dragging'});
        const raise = new Adw.SwitchRow({
            title: 'Raise window to front when dragging',
            subtitle: 'Bring the window forward when a drag starts',
        });
        settings.bind('raise-window-on-drag', raise, 'active', Gio.SettingsBindFlags.DEFAULT);
        dragging.add(raise);
        this.page.add(dragging);

        // Minimum window size
        const minSize = new Adw.PreferencesGroup({
            title: 'Minimum Window Size',
            description: 'Windows smaller than this are ignored. Set to 0 to turn the check off.',
        });
        minSize.add(this._spinRow('min-window-width', 'Width', 0, 500, 10, 'px'));
        minSize.add(this._spinRow('min-window-height', 'Height', 0, 500, 10, 'px'));
        this.page.add(minSize);

        // Resize border
        const border = new Adw.PreferencesGroup({
            title: 'Resize Border',
            description: 'Grabbing a window this close to an edge resizes it: the larger of the ' +
                'percentage of the window size and the minimum, at most 40 % of the window size.',
        });
        border.add(this._spinRow('resize-border-percent', 'Percentage', 1, 50, 1, '%'));
        border.add(this._spinRow('resize-border-min-pixels', 'Minimum', 0, 300, 5, 'px'));
        this.page.add(border);

        // Screen edges
        const edges = new Adw.PreferencesGroup({
            title: 'Screen Edges',
            description: 'While the edge shrink combination is held, a window dragged into a side ' +
                'zone shrinks down to the minimum width, and releasing it in the bottom zone ' +
                'minimizes it. The side zone width is a percentage of each monitor’s width. ' +
                'Enable it by assigning a combination on the Keys page. Changing a zone size ' +
                'shows the zones on all monitors.',
        });
        edges.add(this._spinRow('edge-zone-percent', 'Side zone width', 1, 25, 1, '%', true));
        edges.add(this._spinRow('bottom-zone-height', 'Bottom zone height', 10, 200, 5, 'px', true));
        edges.add(this._spinRow('edge-shrink-min-width', 'Minimum shrink width', 100, 1500, 50, 'px'));
        this.page.add(edges);
    }

    destroy() {
        for (const [obj, id] of this._settingsIds)
            obj.disconnect(id);
        this._settingsIds = [];
        if (this._previewTimeoutId) {
            GLib.source_remove(this._previewTimeoutId);
            this._previewTimeoutId = 0;
        }
        if (this._settings.get_boolean('zone-preview-active'))
            this._settings.set_boolean('zone-preview-active', false);
        this._settings = null;
    }

    /**
     * A spin row bound to an integer or double key in both directions. The unit is
     * shown as the subtitle. `preview`: a user change shows the zone preview.
     */
    _spinRow(key, title, min, max, step, unit, preview = false) {
        const settings = this._settings;
        const isDouble = settings.get_value(key).get_type_string() === 'd';
        const read = () => isDouble ? settings.get_double(key) : settings.get_int(key);

        const row = Adw.SpinRow.new_with_range(min, max, step);
        row.set_title(title);
        row.set_subtitle(unit);
        row.set_value(read());

        let updating = false;
        this._settingsIds.push([row, row.connect('notify::value', () => {
            if (updating)
                return;
            const v = Math.round(row.get_value());
            if (v === read())
                return;
            if (isDouble)
                settings.set_double(key, v);
            else
                settings.set_int(key, v);
            if (preview)
                this._showPreview();
        })]);
        this._settingsIds.push([settings, settings.connect(`changed::${key}`, () => {
            updating = true;
            try {
                row.set_value(read());
            } finally {
                updating = false;
            }
        })]);
        return row;
    }

    _showPreview() {
        if (!this._settings.get_boolean('zone-preview-active'))
            this._settings.set_boolean('zone-preview-active', true);
        if (this._previewTimeoutId)
            GLib.source_remove(this._previewTimeoutId);
        this._previewTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, PREVIEW_LINGER_MS, () => {
            this._previewTimeoutId = 0;
            this._settings?.set_boolean('zone-preview-active', false);
            return GLib.SOURCE_REMOVE;
        });
    }
}
