// SPDX-License-Identifier: GPL-2.0-or-later
//
// GridWell modifier model: modifier names, Clutter mask matching, trigger shortcut.
// Linux counterpart of GridWell.macOS/Gridwell/ModifierKey.swift and the matching
// rules of ModifierKeyMonitor.swift.
//
// This module must stay free of gi:// and shell imports so it can be unit-tested
// with plain `gjs -m tests/modifiers.test.js`. The Clutter.ModifierType bit values
// are therefore copied here (from Clutter-17.gir, stable across Clutter versions).
//
// Modifiers are stored in GSettings as string arrays of the names below, e.g.
// ['Control', 'Alt']. An empty array means "disabled" for a feature combination.

const CLUTTER_SHIFT_MASK = 1 << 0;
const CLUTTER_CONTROL_MASK = 1 << 2;
const CLUTTER_MOD1_MASK = 1 << 3;   // Alt
const CLUTTER_MOD4_MASK = 1 << 6;   // Super, as delivered by the Wayland keymap
const CLUTTER_SUPER_MASK = 1 << 26; // virtual Super bit; also accepted

/** Modifier names, as stored in GSettings. */
export const Modifier = Object.freeze({
    SHIFT: 'Shift',
    CONTROL: 'Control',
    ALT: 'Alt',
    SUPER: 'Super',
});

/** Display / canonical order (GTK accelerator label order). */
const ORDER = [Modifier.SHIFT, Modifier.CONTROL, Modifier.ALT, Modifier.SUPER];

const BITS = Object.freeze({
    [Modifier.SHIFT]: CLUTTER_SHIFT_MASK,
    [Modifier.CONTROL]: CLUTTER_CONTROL_MASK,
    [Modifier.ALT]: CLUTTER_MOD1_MASK,
    [Modifier.SUPER]: CLUTTER_MOD4_MASK | CLUTTER_SUPER_MASK,
});

const LABELS = Object.freeze({
    [Modifier.SHIFT]: 'Shift',
    [Modifier.CONTROL]: 'Ctrl',
    [Modifier.ALT]: 'Alt',
    [Modifier.SUPER]: 'Super',
});

/**
 * All mask bits GridWell looks at. Everything else (Lock, NumLock = MOD2, mouse
 * buttons, Hyper, Meta, AltGr = MOD5) is ignored.
 */
export const RELEVANT_MASK = ORDER.reduce((m, name) => m | BITS[name], 0);

/**
 * Canonical form of a list of modifier names: known names only, no duplicates,
 * in display order. Unknown entries (e.g. from a hand-edited setting) are dropped.
 *
 * @param {unknown} names
 * @returns {string[]}
 */
export function normalize(names) {
    if (!Array.isArray(names))
        return [];
    return ORDER.filter(name => names.includes(name));
}

/**
 * The modifiers held in a Clutter modifier mask, in canonical order.
 *
 * @param {number} mask  Clutter.ModifierType bits, e.g. from global.get_pointer()[2]
 * @returns {string[]}
 */
export function heldModifiers(mask) {
    return ORDER.filter(name => (mask & BITS[name]) !== 0);
}

/**
 * True if every modifier in `names` is held. Extra held modifiers are allowed.
 * This is how the trigger matches (ModifierKeyMonitor: `contains`).
 * An empty `names` list is trivially contained; callers must reject it where
 * that would make no sense.
 */
export function containsAll(mask, names) {
    return normalize(names).every(name => (mask & BITS[name]) !== 0);
}

/**
 * True if the combination is enabled (non-empty) and the held modifiers equal it
 * exactly. This is how feature combinations match (ModifierCombination.isActive).
 */
export function isExactMatch(mask, names) {
    const wanted = normalize(names);
    if (wanted.length === 0)
        return false;
    const held = heldModifiers(mask);
    return held.length === wanted.length && held.every((name, i) => name === wanted[i]);
}

// MARK: - Snap feature selection

/** Snap features, as selected by `activeSnapFeature`. */
export const SnapFeature = Object.freeze({
    APP_WINDOWS: 'appWindows',
    WINDOWS: 'windows',
    GRID: 'grid',
});

/**
 * The snap feature whose combination is held exactly, or null.
 * Priority (MouseInteractionHandler.swift): same-app windows → all windows → grid.
 * The trigger's modifiers count as held, as on macOS: with trigger Super and grid
 * snap Control, Super+Control is not a grid snap.
 *
 * @param {number} mask  Clutter modifier mask
 * @param {{appWindowSnapModifiers: string[], windowSnapModifiers: string[],
 *          gridSnapModifiers: string[]}} combos  e.g. the SettingsCache
 * @returns {string|null}  one of SnapFeature
 */
export function activeSnapFeature(mask, combos) {
    if (isExactMatch(mask, combos.appWindowSnapModifiers))
        return SnapFeature.APP_WINDOWS;
    if (isExactMatch(mask, combos.windowSnapModifiers))
        return SnapFeature.WINDOWS;
    if (isExactMatch(mask, combos.gridSnapModifiers))
        return SnapFeature.GRID;
    return null;
}

// MARK: - Feature combinations (preferences)

/**
 * The drag features with a modifier combination, in display order.
 * Counterpart of macOS `ModifierFeature`. `key` is the GSettings key.
 */
export const FEATURES = Object.freeze([
    Object.freeze({id: 'windowSnap', key: 'window-snap-modifiers', name: 'All windows',
        detail: 'Snap to other windows and screen edges'}),
    Object.freeze({id: 'appWindowSnap', key: 'app-window-snap-modifiers', name: 'Same app',
        detail: 'Snap only to windows of the same app'}),
    Object.freeze({id: 'gridSnap', key: 'grid-snap-modifiers', name: 'Grid',
        detail: 'Snap to the grid of the monitor'}),
    Object.freeze({id: 'edgeShrink', key: 'edge-shrink-modifiers', name: 'Edge shrink',
        detail: 'Shrink at side edges, minimize at bottom'}),
]);

/** True if two combinations are the same set of modifiers. */
export function sameCombination(a, b) {
    const na = normalize(a);
    const nb = normalize(b);
    return na.length === nb.length && na.every((name, i) => name === nb[i]);
}

/**
 * The feature that already uses `names`, other than the one at `featureKey`, or
 * null. An empty combination (disabled) never conflicts. Overlap with the drag
 * trigger is allowed. Same rule as macOS `conflictingFeature(for:excluding:)`.
 *
 * @param {Object<string, string[]>} combos  GSettings key → current combination
 * @param {string} featureKey  the GSettings key being set
 * @param {string[]} names     the new combination
 * @returns {object|null}  an entry of FEATURES
 */
export function conflictingFeature(combos, featureKey, names) {
    if (normalize(names).length === 0)
        return null;
    return FEATURES.find(f => f.key !== featureKey && sameCombination(combos[f.key] ?? [], names)) ?? null;
}

/** "Ctrl+Alt"; '' for an empty combination (the caller shows "Disabled"). */
export function displayString(names) {
    return normalize(names).map(name => LABELS[name]).join('+');
}

// MARK: - Trigger

/**
 * The drag trigger: modifiers that must all be held (extra modifiers allowed).
 * On Linux it is fixed to Super. The `trigger-shortcut` setting is a hidden
 * developer override, used by the nested test shell (Ctrl+Alt), and is not shown
 * in the preferences. A regular key in the trigger (macOS: e.g. ⌃F) is not
 * supported: see "Deliberate deviations" in Description.md.
 *
 * @typedef {object} TriggerShortcut
 * @property {string[]} modifiers   required modifiers (canonical, at least one)
 */

/** The Linux trigger: Super (macOS: fn). */
export const DEFAULT_TRIGGER = Object.freeze({
    modifiers: Object.freeze([Modifier.SUPER]),
});

/**
 * Parse the `trigger-shortcut` setting (JSON `{modifiers}`). Invalid input yields
 * the default trigger and an error message for the log. At least one modifier is
 * required; otherwise the trigger would always be active and the catcher would
 * cover the screen permanently. Other fields (e.g. a `keyval` from an earlier
 * format) are ignored.
 *
 * @param {string} json
 * @returns {{trigger: TriggerShortcut, error: string|null}}
 */
export function parseTriggerShortcut(json) {
    let raw;
    try {
        raw = JSON.parse(json);
    } catch (e) {
        return {trigger: DEFAULT_TRIGGER, error: `invalid JSON: ${e.message}`};
    }
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw))
        return {trigger: DEFAULT_TRIGGER, error: 'not an object'};

    const modifiers = normalize(raw.modifiers);
    if (modifiers.length === 0)
        return {trigger: DEFAULT_TRIGGER, error: 'no modifiers'};
    return {trigger: {modifiers}, error: null};
}

/** @param {TriggerShortcut} trigger */
export function serializeTriggerShortcut(trigger) {
    return JSON.stringify({modifiers: normalize(trigger.modifiers)});
}

/**
 * True if all of the trigger's modifiers are held.
 *
 * @param {number} mask
 * @param {TriggerShortcut} trigger
 */
export function isTriggerHeld(mask, trigger) {
    if (trigger.modifiers.length === 0)
        return false;
    return containsAll(mask, trigger.modifiers);
}

/** "Super", "Ctrl+Alt" */
export function triggerDisplayString(trigger) {
    return displayString(trigger.modifiers);
}
