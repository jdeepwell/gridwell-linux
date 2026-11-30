// SPDX-License-Identifier: GPL-2.0-or-later
//
// Unit tests for extension/lib/prefs/modifierRecorder.js.
// Run: gjs -m tests/modifierRecorder.test.js

import {test, eq, run} from './harness.js';
import {ModifierRecorder, State, KEYVAL_ESCAPE, modifierForKeyval} from '../extension/lib/prefs/modifierRecorder.js';

// keyvals
const SHIFT_L = 0xffe1;
const CONTROL_L = 0xffe3;
const CONTROL_R = 0xffe4;
const ALT_L = 0xffe9;
const META_L = 0xffe7;
const SUPER_L = 0xffeb;
const KEY_A = 0x61;
const RETURN = 0xff0d;
// hardware keycodes (evdev + 8)
const KC = {shiftL: 50, ctrlL: 37, ctrlR: 105, altL: 64, superL: 133, a: 38, ret: 36, esc: 9};

test('modifierForKeyval: left/right, Meta as Alt, others null', () => {
    eq(modifierForKeyval(CONTROL_R), 'Control');
    eq(modifierForKeyval(META_L), 'Alt');
    eq(modifierForKeyval(SUPER_L), 'Super');
    eq(modifierForKeyval(KEY_A), null);
});

test('single modifier: press and release commits it', () => {
    const r = new ModifierRecorder();
    eq(r.press(CONTROL_L, KC.ctrlL), State.RECORDING);
    eq(r.live, ['Control']);
    eq(r.release(CONTROL_L, KC.ctrlL), State.COMMITTED);
    eq(r.result, ['Control']);
});

test('the peak at the last press is committed, not what is left while releasing', () => {
    const r = new ModifierRecorder();
    r.press(CONTROL_L, KC.ctrlL);
    r.press(ALT_L, KC.altL);
    eq(r.live, ['Control', 'Alt']);
    eq(r.release(ALT_L, KC.altL), State.RECORDING);
    eq(r.live, ['Control']);
    eq(r.release(CONTROL_L, KC.ctrlL), State.COMMITTED);
    eq(r.result, ['Control', 'Alt']);
});

test('Shift then Alt reports Meta_L on press and Alt_L on release (tracked by keycode)', () => {
    const r = new ModifierRecorder();
    r.press(SHIFT_L, KC.shiftL);
    r.press(META_L, KC.altL);
    r.release(SHIFT_L, KC.shiftL);
    eq(r.release(ALT_L, KC.altL), State.COMMITTED);
    eq(r.result, ['Shift', 'Alt']);
});

test('both Control keys count once; release of one keeps recording', () => {
    const r = new ModifierRecorder();
    r.press(CONTROL_L, KC.ctrlL);
    r.press(CONTROL_R, KC.ctrlR);
    eq(r.live, ['Control']);
    eq(r.release(CONTROL_L, KC.ctrlL), State.RECORDING);
    eq(r.release(CONTROL_R, KC.ctrlR), State.COMMITTED);
    eq(r.result, ['Control']);
});

test('non-modifier keys are ignored, also with a modifier held', () => {
    const r = new ModifierRecorder();
    r.press(CONTROL_L, KC.ctrlL);
    r.press(KEY_A, KC.a);
    r.release(KEY_A, KC.a);
    eq(r.live, ['Control']);
    eq(r.release(CONTROL_L, KC.ctrlL), State.COMMITTED);
    eq(r.result, ['Control']);
});

test('the release of the key that started recording (Return on the button) is ignored', () => {
    const r = new ModifierRecorder();
    eq(r.release(RETURN, KC.ret), State.RECORDING);
    r.press(SUPER_L, KC.superL);
    eq(r.release(SUPER_L, KC.superL), State.COMMITTED);
    eq(r.result, ['Super']);
});

test('Escape cancels; later events change nothing', () => {
    const r = new ModifierRecorder();
    r.press(CONTROL_L, KC.ctrlL);
    eq(r.press(KEYVAL_ESCAPE, KC.esc), State.CANCELLED);
    eq(r.release(CONTROL_L, KC.ctrlL), State.CANCELLED);
    eq(r.result, null);
});

test('cancel() while recording', () => {
    const r = new ModifierRecorder();
    r.press(ALT_L, KC.altL);
    r.cancel();
    eq(r.state, State.CANCELLED);
    eq(r.release(ALT_L, KC.altL), State.CANCELLED);
});

run('modifierRecorder');
