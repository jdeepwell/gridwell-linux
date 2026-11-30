// SPDX-License-Identifier: GPL-2.0-or-later
//
// Unit tests for extension/lib/settings.js, with a fake Gio.Settings.
// Also checks that every cached key exists in the schema with a matching type.
// Run: gjs -m tests/settings.test.js

import GLib from 'gi://GLib';

import {test, eq, ok, run} from './harness.js';
import {SettingsCache, KEYS} from '../extension/lib/settings.js';
import {DEFAULT_TRIGGER} from '../extension/lib/modifiers.js';

const SCHEMA = GLib.build_filenamev([
    GLib.path_get_dirname(GLib.path_get_dirname(import.meta.url.replace('file://', ''))),
    'extension', 'schemas', 'org.gnome.shell.extensions.gridwell.gschema.xml',
]);

/** key → {type, default (GVariant text)} from the schema XML. */
function readSchema() {
    const [, bytes] = GLib.file_get_contents(SCHEMA);
    const xml = new TextDecoder().decode(bytes);
    const keys = {};
    for (const m of xml.matchAll(/<key name="([^"]+)" type="([^"]+)">[\s\S]*?<default>([\s\S]*?)<\/default>/g))
        keys[m[1]] = {type: m[2], def: m[3]};
    return keys;
}

const GETTER_TYPES = {get_boolean: 'b', get_int: 'i', get_double: 'd', get_string: 's', get_strv: 'as'};

/** Minimal Gio.Settings stand-in backed by the schema defaults. */
class FakeSettings {
    constructor(schemaKeys) {
        this.values = {};
        for (const [key, {type, def}] of Object.entries(schemaKeys))
            this.values[key] = GLib.Variant.parse(new GLib.VariantType(type), def, null, null).recursiveUnpack();
        this.handlers = new Map();
        this.nextId = 1;
    }

    get_boolean(k) { return this.values[k]; }
    get_int(k) { return this.values[k]; }
    get_double(k) { return this.values[k]; }
    get_string(k) { return this.values[k]; }
    get_strv(k) { return this.values[k]; }

    connect(_sig, fn) {
        const id = this.nextId++;
        this.handlers.set(id, fn);
        return id;
    }

    disconnect(id) {
        this.handlers.delete(id);
    }

    set(key, value) {
        this.values[key] = value;
        for (const fn of this.handlers.values())
            fn(this, key);
    }
}

const schemaKeys = readSchema();

test('every cached key exists in the schema with the getter type', () => {
    for (const [key, [getter]] of Object.entries(KEYS)) {
        ok(key in schemaKeys, `${key} missing from schema`);
        eq(schemaKeys[key].type, GETTER_TYPES[getter], `type of ${key}`);
    }
});

test('defaults are loaded and parsed', () => {
    const c = new SettingsCache(new FakeSettings(schemaKeys));
    eq(c.paused, false);
    eq(c.raiseWindowOnDrag, true);
    eq(c.minWindowWidth, 100);
    eq(c.resizeBorderPercent, 25);
    eq(c.trigger, {modifiers: ['Super']});
    eq(c.windowSnapModifiers, ['Shift']);
    eq(c.appWindowSnapModifiers, ['Alt']);
    eq(c.gridSnapModifiers, ['Control']);
    eq(c.edgeShrinkModifiers, []);
    c.destroy();
});

test('changes update the cache and notify', () => {
    const fake = new FakeSettings(schemaKeys);
    const seen = [];
    const c = new SettingsCache(fake, key => seen.push(key));
    fake.set('paused', true);
    fake.set('grid-snap-modifiers', ['Super', 'Control', 'Nope']);
    fake.set('settings-version', 2); // not cached: no notification
    eq(c.paused, true);
    eq(c.gridSnapModifiers, ['Control', 'Super']);
    eq(seen, ['paused', 'grid-snap-modifiers']);
    c.destroy();
    eq(fake.handlers.size, 0, 'destroy disconnects');
});

test('broken trigger-shortcut falls back to Super', () => {
    const fake = new FakeSettings(schemaKeys);
    const c = new SettingsCache(fake);
    fake.set('trigger-shortcut', '{"modifiers":["Control","Alt"]}');
    eq(c.trigger.modifiers, ['Control', 'Alt']);
    fake.set('trigger-shortcut', '{broken');
    eq(c.trigger, DEFAULT_TRIGGER);
    c.destroy();
});

run('settings');
