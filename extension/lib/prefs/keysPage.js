// SPDX-License-Identifier: GPL-2.0-or-later
//
// Preferences → Keys page. Counterpart of KeysTab / ModifierCombinationRow in
// GridWell.macOS/Gridwell/PreferencesView.swift, reduced for Linux: the drag
// trigger is fixed (Super; see "Deliberate deviations" in Description.md) and
// there is no mouse button trigger. Only the feature combinations are recorded.
//
// Runs in the preferences process (GTK4/libadwaita): no Meta, Main, St or Clutter.

import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';

import * as Modifiers from '../modifiers.js';
import {ModifierRecorder, State} from './modifierRecorder.js';

const SHOWN_FEATURES = Modifiers.FEATURES;

export class KeysPage {
    /** @param {import('gi://Gio').Settings} settings */
    constructor(settings) {
        this._settings = settings;
        this._rows = new Map(); // settings key → row widgets
        this._recording = null;
        this._settingsIds = [];

        this.page = new Adw.PreferencesPage({
            title: 'Keys',
            icon_name: 'input-keyboard-symbolic',
        });

        const trigger = this._triggerLabel();
        this._triggerGroup = new Adw.PreferencesGroup({title: 'Drag Trigger'});
        this._triggerRow = new Adw.ActionRow({
            title: `${trigger} + left mouse button`,
            subtitle: 'Drag anywhere in a window: the middle moves it, near an edge resizes it.',
        });
        this._triggerGroup.add(this._triggerRow);
        this.page.add(this._triggerGroup);

        this._comboGroup = new Adw.PreferencesGroup({
            title: 'Modifier Combinations',
            description: 'While dragging, hold exactly one of these combinations to activate the ' +
                `feature. Release ${trigger} first unless it is part of the combination. ` +
                'Click a combination, hold the modifier keys, then release them.',
        });
        for (const feature of SHOWN_FEATURES)
            this._comboGroup.add(this._buildRow(feature));
        this.page.add(this._comboGroup);

        for (const f of Modifiers.FEATURES)
            this._settingsIds.push(settings.connect(`changed::${f.key}`, () => this._refresh(f.key)));
        this._settingsIds.push(settings.connect('changed::trigger-shortcut', () => this._refreshTrigger()));
        for (const f of SHOWN_FEATURES)
            this._refresh(f.key);
    }

    destroy() {
        this._stopRecording();
        for (const id of this._settingsIds)
            this._settings.disconnect(id);
        this._settingsIds = [];
        this._settings = null;
    }

    // --- Trigger (fixed; shown for information) -----------------------------

    /** "Super", or the hidden developer override (the nested test shell uses Ctrl+Alt). */
    _triggerLabel() {
        const {trigger} = Modifiers.parseTriggerShortcut(this._settings.get_string('trigger-shortcut'));
        return Modifiers.triggerDisplayString(trigger);
    }

    _refreshTrigger() {
        const trigger = this._triggerLabel();
        this._triggerRow.set_title(`${trigger} + left mouse button`);
        this._comboGroup.set_description('While dragging, hold exactly one of these combinations to ' +
            `activate the feature. Release ${trigger} first unless it is part of the combination. ` +
            'Click a combination, hold the modifier keys, then release them.');
    }

    // --- Rows ---------------------------------------------------------------

    _buildRow(feature) {
        const r = {feature};
        r.row = new Adw.ActionRow({title: feature.name, subtitle: feature.detail});

        r.badge = new Gtk.Button({valign: Gtk.Align.CENTER, width_request: 110});
        r.badge.connect('clicked', () => {
            if (this._recording?.r === r)
                this._stopRecording();
            else
                this._startRecording(r);
        });

        r.cancel = new Gtk.Button({label: 'Cancel', valign: Gtk.Align.CENTER, visible: false});
        r.cancel.connect('clicked', () => this._stopRecording());

        r.disable = new Gtk.Button({label: 'Disable', valign: Gtk.Align.CENTER});
        r.disable.connect('clicked', () => {
            this._clearConflict(r);
            this._settings.set_strv(feature.key, []);
        });

        r.row.add_suffix(r.badge);
        r.row.add_suffix(r.cancel);
        r.row.add_suffix(r.disable);
        r.row.set_activatable_widget(r.badge);
        this._rows.set(feature.key, r);
        return r.row;
    }

    _combination(key) {
        return Modifiers.normalize(this._settings.get_strv(key));
    }

    /** Show the stored combination (unless this row is recording). */
    _refresh(key) {
        const r = this._rows.get(key);
        if (!r || this._recording?.r === r)
            return;
        const combo = this._combination(key);
        // A disabled feature shows "Enable"; clicking it starts recording, like the badge.
        r.badge.set_label(combo.length ? Modifiers.displayString(combo) : 'Enable');
        setClass(r.badge, 'accent', false);
        r.cancel.set_visible(false);
        r.disable.set_visible(combo.length > 0);
    }

    _showConflict(r, combo, other) {
        r.row.set_subtitle(`${Modifiers.displayString(combo)} is already used by “${other.name}”.`);
        r.row.add_css_class('error');
    }

    _clearConflict(r) {
        r.row.set_subtitle(r.feature.detail);
        r.row.remove_css_class('error');
    }

    // --- Recording ----------------------------------------------------------

    _startRecording(r) {
        this._stopRecording();
        const window = r.row.get_root();
        if (!window)
            return;

        this._clearConflict(r);
        const recorder = new ModifierRecorder();
        const controller = new Gtk.EventControllerKey({propagation_phase: Gtk.PropagationPhase.CAPTURE});
        controller.connect('key-pressed', (_c, keyval, keycode) => {
            this._onRecorderState(recorder.press(keyval, keycode));
            return true; // consume every key while recording (Escape must not close the window)
        });
        controller.connect('key-released', (_c, keyval, keycode) => {
            this._onRecorderState(recorder.release(keyval, keycode));
        });
        window.add_controller(controller);
        this._recording = {r, recorder, controller, window};

        r.badge.set_label('Press modifiers…');
        setClass(r.badge, 'accent', true);
        r.cancel.set_visible(true);
        r.disable.set_visible(false);
    }

    _onRecorderState(state) {
        const rec = this._recording;
        if (!rec)
            return;
        if (state === State.RECORDING) {
            const live = rec.recorder.live;
            rec.r.badge.set_label(live.length ? Modifiers.displayString(live) : 'Press modifiers…');
            return;
        }
        const result = state === State.COMMITTED ? rec.recorder.result : null;
        this._stopRecording();
        if (result)
            this._commit(rec.r, result);
    }

    _commit(r, combo) {
        const combos = {};
        for (const f of Modifiers.FEATURES)
            combos[f.key] = this._combination(f.key);
        const other = Modifiers.conflictingFeature(combos, r.feature.key, combo);
        if (other) {
            this._showConflict(r, combo, other);
            return;
        }
        this._settings.set_strv(r.feature.key, combo);
    }

    _stopRecording() {
        const rec = this._recording;
        if (!rec)
            return;
        this._recording = null;
        rec.recorder.cancel();
        rec.window.remove_controller(rec.controller);
        this._refresh(rec.r.feature.key);
    }
}

function setClass(widget, name, on) {
    if (on)
        widget.add_css_class(name);
    else
        widget.remove_css_class(name);
}
