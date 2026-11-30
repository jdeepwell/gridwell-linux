// SPDX-License-Identifier: GPL-2.0-or-later
//
// Records a modifier-only combination from key presses and releases.
// Counterpart of macOS `ModifierRecorderState` (PreferencesView.swift):
//   - only modifier keys count; other keys are ignored,
//   - Escape cancels,
//   - the combination held at the last *press* is committed once every key is
//     released (releasing keys one by one must not shrink the result).
//
// Pure state machine: no gi:// imports, so it can be unit-tested. The GTK layer
// feeds it keyvals and hardware keycodes. Held keys are tracked by keycode,
// because the keyval of a release can differ from its press (Shift+Alt reports
// Meta_L on press; Alt released after Shift reports Alt_L).

const KEYVAL_TO_MODIFIER = new Map([
    [0xffe1, 'Shift'], [0xffe2, 'Shift'],     // Shift_L, Shift_R
    [0xffe3, 'Control'], [0xffe4, 'Control'], // Control_L, Control_R
    [0xffe9, 'Alt'], [0xffea, 'Alt'],         // Alt_L, Alt_R
    [0xffe7, 'Alt'], [0xffe8, 'Alt'],         // Meta_L, Meta_R (Alt pressed with Shift)
    [0xffeb, 'Super'], [0xffec, 'Super'],     // Super_L, Super_R
]);

const ORDER = ['Shift', 'Control', 'Alt', 'Super'];

export const KEYVAL_ESCAPE = 0xff1b;

/** Recording states returned by press() / release(). */
export const State = Object.freeze({
    RECORDING: 'recording',
    COMMITTED: 'committed',
    CANCELLED: 'cancelled',
});

/** The modifier name for a keyval, or null for any other key. */
export function modifierForKeyval(keyval) {
    return KEYVAL_TO_MODIFIER.get(keyval) ?? null;
}

export class ModifierRecorder {
    constructor() {
        /** keycode → modifier name */
        this._held = new Map();
        this._lastPressed = null;
        this.state = State.RECORDING;
        /** The committed combination (canonical order), set when state is COMMITTED. */
        this.result = null;
    }

    /** Modifiers held right now, canonical order (for the live label). */
    get live() {
        const names = new Set(this._held.values());
        return ORDER.filter(name => names.has(name));
    }

    /** @returns {string} the new state */
    press(keyval, keycode) {
        if (this.state !== State.RECORDING)
            return this.state;
        if (keyval === KEYVAL_ESCAPE) {
            this.state = State.CANCELLED;
            return this.state;
        }
        const name = modifierForKeyval(keyval);
        if (name) {
            this._held.set(keycode, name);
            this._lastPressed = this.live;
        }
        return this.state;
    }

    /** @returns {string} the new state */
    release(keyval, keycode) {
        if (this.state !== State.RECORDING)
            return this.state;
        if (!this._held.delete(keycode))
            return this.state;
        if (this._held.size === 0 && this._lastPressed?.length) {
            this.result = this._lastPressed;
            this.state = State.COMMITTED;
        }
        return this.state;
    }

    cancel() {
        if (this.state === State.RECORDING)
            this.state = State.CANCELLED;
    }
}
