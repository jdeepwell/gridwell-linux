// SPDX-License-Identifier: GPL-2.0-or-later
//
// Unit tests for extension/lib/grid.js. Run: gjs -m tests/grid.test.js

import {test, eq, ok, run} from './harness.js';
import * as Grid from '../extension/lib/grid.js';

const R = (x, y, width, height) => ({x, y, width, height});
const BIG = R(0, 0, 5120, 2160);
const FHD_LEFT = R(0, 0, 1920, 1080);
const FHD_RIGHT = R(1920, 0, 1920, 1080);

// ---------------------------------------------------------------- defaults

test('defaultColumns: macOS thresholds (2560 / 1920 / 1280)', () => {
    eq(Grid.defaultColumns(5120), 6);
    eq(Grid.defaultColumns(2560), 6);
    eq(Grid.defaultColumns(2559), 4);
    eq(Grid.defaultColumns(1920), 4);
    eq(Grid.defaultColumns(1919), 3);
    eq(Grid.defaultColumns(1280), 3);
    eq(Grid.defaultColumns(1279), 2);
    eq(Grid.defaultColumns(800), 2);
});

// ---------------------------------------------------------------- screen key

test('screenKey: size only when unique', () => {
    eq(Grid.screenKey(BIG, [BIG, FHD_RIGHT]), '5120x2160');
    eq(Grid.screenKey(FHD_RIGHT, [BIG, FHD_RIGHT]), '1920x1080');
});

test('screenKey: origin appended when two monitors share a size', () => {
    eq(Grid.screenKey(FHD_LEFT, [FHD_LEFT, FHD_RIGHT]), '1920x1080@0,0');
    eq(Grid.screenKey(FHD_RIGHT, [FHD_LEFT, FHD_RIGHT]), '1920x1080@1920,0');
});

test('screenKey: negative origins (monitor left of or above the primary)', () => {
    const a = R(-1920, -200, 1920, 1080);
    eq(Grid.screenKey(a, [a, FHD_LEFT]), '1920x1080@-1920,-200');
});

// ---------------------------------------------------------------- grid-config

test('parseGridConfig: valid config', () => {
    const {config, error} = Grid.parseGridConfig('{"5120x2160":{"columns":8,"rows":2}}');
    eq(error, null);
    eq(config, {'5120x2160': {columns: 8, rows: 2}});
});

test('parseGridConfig: invalid JSON and non-objects give an empty config with an error', () => {
    for (const bad of ['{', '[]', 'null', '42', '"x"']) {
        const {config, error} = Grid.parseGridConfig(bad);
        eq(config, {}, bad);
        ok(error !== null, `error for ${bad}`);
    }
});

test('parseGridConfig: clamps ranges, drops non-integers and broken entries', () => {
    const {config} = Grid.parseGridConfig(JSON.stringify({
        a: {columns: 40, rows: 0},
        b: {columns: 2.5, rows: 3},
        c: {columns: 'x'},
        d: 7,
        e: null,
        f: [],
    }));
    eq(config, {a: {columns: 12, rows: 1}, b: {rows: 3}});
});

test('gridFor: entry wins, field by field; otherwise the default', () => {
    const rects = [BIG, FHD_RIGHT];
    eq(Grid.gridFor(BIG, rects, {}), {columns: 6, rows: 1});
    eq(Grid.gridFor(BIG, rects, {'5120x2160': {columns: 8, rows: 3}}), {columns: 8, rows: 3});
    eq(Grid.gridFor(BIG, rects, {'5120x2160': {rows: 3}}), {columns: 6, rows: 3});
    eq(Grid.gridFor(FHD_RIGHT, rects, {'5120x2160': {columns: 8, rows: 3}}), {columns: 4, rows: 1});
});

test('gridFor: two same-size monitors are configured separately', () => {
    const rects = [FHD_LEFT, FHD_RIGHT];
    const config = {'1920x1080@1920,0': {columns: 2, rows: 2}};
    eq(Grid.gridFor(FHD_LEFT, rects, config), {columns: 4, rows: 1});
    eq(Grid.gridFor(FHD_RIGHT, rects, config), {columns: 2, rows: 2});
});

test('withGrid / withoutGrid: do not modify the input; values are clamped', () => {
    const base = {a: {columns: 3, rows: 1}};
    const set = Grid.withGrid(base, 'b', 20, 2);
    eq(set, {a: {columns: 3, rows: 1}, b: {columns: 12, rows: 2}});
    eq(base, {a: {columns: 3, rows: 1}}, 'input unchanged');
    const removed = Grid.withoutGrid(set, 'a');
    eq(removed, {b: {columns: 12, rows: 2}});
    ok('a' in set, 'input unchanged');
});

test('serializeGridConfig: sorted keys, round trip', () => {
    const json = Grid.serializeGridConfig({z: {columns: 2, rows: 1}, a: {columns: 3, rows: 2}});
    eq(json, '{"a":{"columns":3,"rows":2},"z":{"columns":2,"rows":1}}');
    eq(Grid.parseGridConfig(json).config, {a: {columns: 3, rows: 2}, z: {columns: 2, rows: 1}});
});

// ---------------------------------------------------------------- detected-monitors

test('parseDetectedMonitors: valid entry with defaults for missing fields', () => {
    const list = Grid.parseDetectedMonitors(JSON.stringify([
        {index: 0, key: '5120x2160', name: 'Dell U4021QW', connector: 'DP-1', rect: BIG,
            workArea: R(0, 32, 5120, 2128), scale: 1, primary: true},
        {key: '1920x1080', rect: FHD_RIGHT},
    ]));
    eq(list.length, 2);
    eq(list[0].name, 'Dell U4021QW');
    eq(list[0].workArea, R(0, 32, 5120, 2128));
    eq(list[1], {index: 1, key: '1920x1080', name: 'Monitor 2', connector: '', rect: FHD_RIGHT,
        workArea: FHD_RIGHT, scale: 1, primary: false});
});

test('parseDetectedMonitors: garbage gives an empty list or drops entries', () => {
    eq(Grid.parseDetectedMonitors('{'), []);
    eq(Grid.parseDetectedMonitors('{}'), []);
    eq(Grid.parseDetectedMonitors(JSON.stringify([
        null, {key: 'x'}, {key: 'y', rect: R(0, 0, 0, 10)}, {rect: BIG},
    ])), []);
});

run('grid');
