// SPDX-License-Identifier: GPL-2.0-or-later
//
// Unit tests for extension/lib/modifiers.js. Run: gjs -m tests/modifiers.test.js

import {test, eq, ok, run} from './harness.js';
import * as M from '../extension/lib/modifiers.js';

// Clutter.ModifierType bits (Clutter-17.gir)
const SHIFT = 0x1;
const LOCK = 0x2;
const CONTROL = 0x4;
const MOD1 = 0x8;    // Alt
const MOD2 = 0x10;   // NumLock
const MOD4 = 0x40;   // Super on Wayland
const MOD5 = 0x80;   // AltGr
const BUTTON1 = 0x100;
const SUPER = 1 << 26;
const HYPER = 1 << 27;
const META = 1 << 28;

// ---------------------------------------------------------------- held modifiers

test('heldModifiers: masks seen in the Stage 0 log', () => {
    eq(M.heldModifiers(0x50), ['Super'], 'Super + NumLock');
    eq(M.heldModifiers(0x52), ['Super'], 'Super + NumLock + CapsLock');
    eq(M.heldModifiers(0x1c), ['Control', 'Alt'], 'Ctrl+Alt + NumLock');
    eq(M.heldModifiers(0x10), [], 'NumLock only');
});

test('heldModifiers: virtual SUPER bit counts as Super', () => {
    eq(M.heldModifiers(SUPER), ['Super']);
    eq(M.heldModifiers(SUPER | MOD4), ['Super']);
});

test('heldModifiers: ignores lock, AltGr, Hyper, Meta and buttons', () => {
    eq(M.heldModifiers(LOCK | MOD2 | MOD5 | HYPER | META | BUTTON1), []);
});

test('heldModifiers: canonical order Shift, Control, Alt, Super', () => {
    eq(M.heldModifiers(MOD4 | MOD1 | CONTROL | SHIFT), ['Shift', 'Control', 'Alt', 'Super']);
});

// ---------------------------------------------------------------- normalize

test('normalize: drops unknown and duplicate names, sorts', () => {
    eq(M.normalize(['Super', 'Bogus', 'Control', 'Super']), ['Control', 'Super']);
    eq(M.normalize([]), []);
    eq(M.normalize(null), []);
    eq(M.normalize('Super'), [], 'not an array');
});

// ---------------------------------------------------------------- matching

test('containsAll: extra modifiers allowed (trigger semantics)', () => {
    ok(M.containsAll(MOD4 | MOD2, ['Super']));
    ok(M.containsAll(MOD4 | SHIFT, ['Super']), 'Super+Shift still contains Super');
    ok(!M.containsAll(SHIFT, ['Super']));
    ok(M.containsAll(CONTROL | MOD1, ['Alt', 'Control']));
    ok(!M.containsAll(CONTROL, ['Control', 'Alt']));
});

test('isExactMatch: exact set only (feature semantics)', () => {
    ok(M.isExactMatch(SHIFT | MOD2, ['Shift']), 'NumLock is ignored');
    ok(!M.isExactMatch(SHIFT | CONTROL, ['Shift']), 'extra Control breaks the match');
    ok(M.isExactMatch(CONTROL | MOD1, ['Alt', 'Control']), 'order does not matter');
    ok(!M.isExactMatch(CONTROL, ['Control', 'Alt']));
});

test('isExactMatch: empty combination is disabled', () => {
    ok(!M.isExactMatch(0, []));
    ok(!M.isExactMatch(SHIFT, []));
});

test('displayString: Linux convention', () => {
    eq(M.displayString(['Alt', 'Control']), 'Ctrl+Alt');
    eq(M.displayString(['Super']), 'Super');
    eq(M.displayString(['Super', 'Shift', 'Alt', 'Control']), 'Shift+Ctrl+Alt+Super');
    eq(M.displayString([]), '');
});

// ---------------------------------------------------------------- trigger shortcut

test('parseTriggerShortcut: schema default is Super', () => {
    const {trigger, error} = M.parseTriggerShortcut('{"modifiers":["Super"]}');
    eq(error, null);
    eq(trigger, {modifiers: ['Super']});
});

test('parseTriggerShortcut: developer override Ctrl+Alt (nested shell)', () => {
    const {trigger, error} = M.parseTriggerShortcut('{"modifiers":["Alt","Control"]}');
    eq(error, null);
    eq(trigger, {modifiers: ['Control', 'Alt']});
    eq(M.triggerDisplayString(trigger), 'Ctrl+Alt');
});

test('parseTriggerShortcut: invalid input falls back to the default', () => {
    for (const json of ['', 'nonsense', '[]', 'null', '42', '{}', '{"modifiers":[]}',
        '{"modifiers":["Bogus"]}', '{"keyval":102}']) {
        const {trigger, error} = M.parseTriggerShortcut(json);
        ok(error !== null, `error expected for ${JSON.stringify(json)}`);
        eq(trigger, M.DEFAULT_TRIGGER, json);
    }
});

test('parseTriggerShortcut: an old keyval field is ignored', () => {
    const {trigger, error} = M.parseTriggerShortcut('{"modifiers":["Super"],"keyval":102,"keyLabel":"F"}');
    eq(error, null);
    eq(trigger, {modifiers: ['Super']});
});

test('serializeTriggerShortcut round-trips', () => {
    for (const t of [{modifiers: ['Super']}, {modifiers: ['Control', 'Alt']}]) {
        const json = M.serializeTriggerShortcut(t);
        eq(M.parseTriggerShortcut(json).trigger, t, json);
    }
    eq(M.serializeTriggerShortcut(M.DEFAULT_TRIGGER), '{"modifiers":["Super"]}');
});

test('isTriggerHeld: Super trigger with NumLock and extra Shift', () => {
    ok(M.isTriggerHeld(MOD4 | MOD2, M.DEFAULT_TRIGGER));
    ok(M.isTriggerHeld(MOD4 | SHIFT, M.DEFAULT_TRIGGER));
    ok(!M.isTriggerHeld(MOD2, M.DEFAULT_TRIGGER));
    ok(!M.isTriggerHeld(CONTROL | MOD1, M.DEFAULT_TRIGGER));
});

test('isTriggerHeld: an empty trigger is never held', () => {
    ok(!M.isTriggerHeld(MOD4, {modifiers: []}));
});

// ---------------------------------------------------------------- feature conflicts

const STORED = {
    'window-snap-modifiers': ['Shift'],
    'app-window-snap-modifiers': ['Alt'],
    'grid-snap-modifiers': ['Control'],
    'edge-shrink-modifiers': [],
};

test('conflictingFeature: same combination on another feature', () => {
    eq(M.conflictingFeature(STORED, 'grid-snap-modifiers', ['Shift'])?.id, 'windowSnap');
    eq(M.conflictingFeature(STORED, 'edge-shrink-modifiers', ['Control'])?.id, 'gridSnap');
});

test('conflictingFeature: own combination, new combinations, empty and order', () => {
    eq(M.conflictingFeature(STORED, 'grid-snap-modifiers', ['Control']), null, 'own value');
    eq(M.conflictingFeature(STORED, 'grid-snap-modifiers', ['Control', 'Alt']), null, 'superset is fine');
    eq(M.conflictingFeature(STORED, 'grid-snap-modifiers', []), null, 'disabled never conflicts');
    eq(M.conflictingFeature({...STORED, 'edge-shrink-modifiers': ['Alt', 'Shift']},
        'grid-snap-modifiers', ['Shift', 'Alt'])?.id, 'edgeShrink', 'order does not matter');
});

test('conflictingFeature: overlap with the trigger is allowed', () => {
    eq(M.conflictingFeature(STORED, 'grid-snap-modifiers', ['Super']), null);
});

test('FEATURES: every key exists in the settings cache', () => {
    eq(M.FEATURES.map(f => f.key),
        ['window-snap-modifiers', 'app-window-snap-modifiers', 'grid-snap-modifiers', 'edge-shrink-modifiers']);
});

// ---------------------------------------------------------------- snap feature

const DEFAULT_COMBOS = {
    appWindowSnapModifiers: ['Alt'],
    windowSnapModifiers: ['Shift'],
    gridSnapModifiers: ['Control'],
};

test('activeSnapFeature: defaults, exact match only', () => {
    eq(M.activeSnapFeature(CONTROL | MOD2, DEFAULT_COMBOS), M.SnapFeature.GRID);
    eq(M.activeSnapFeature(SHIFT, DEFAULT_COMBOS), M.SnapFeature.WINDOWS);
    eq(M.activeSnapFeature(MOD1, DEFAULT_COMBOS), M.SnapFeature.APP_WINDOWS);
    eq(M.activeSnapFeature(0, DEFAULT_COMBOS), null, 'nothing held');
    eq(M.activeSnapFeature(CONTROL | SHIFT, DEFAULT_COMBOS), null, 'two features held: none');
});

test('activeSnapFeature: the held trigger counts (Super+Control is not grid)', () => {
    eq(M.activeSnapFeature(MOD4 | CONTROL, DEFAULT_COMBOS), null);
    eq(M.activeSnapFeature(MOD4, DEFAULT_COMBOS), null, 'trigger only: plain drag');
});

test('activeSnapFeature: priority same-app → all windows → grid', () => {
    const same = {appWindowSnapModifiers: ['Control'], windowSnapModifiers: ['Control'],
        gridSnapModifiers: ['Control']};
    eq(M.activeSnapFeature(CONTROL, same), M.SnapFeature.APP_WINDOWS);
    eq(M.activeSnapFeature(CONTROL, {...same, appWindowSnapModifiers: []}), M.SnapFeature.WINDOWS);
    eq(M.activeSnapFeature(CONTROL, {...same, appWindowSnapModifiers: [], windowSnapModifiers: []}),
        M.SnapFeature.GRID);
});

test('activeSnapFeature: empty combinations are disabled', () => {
    const off = {appWindowSnapModifiers: [], windowSnapModifiers: [], gridSnapModifiers: []};
    eq(M.activeSnapFeature(0, off), null);
    eq(M.activeSnapFeature(CONTROL, off), null);
});

run('modifiers');
