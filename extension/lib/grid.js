// SPDX-License-Identifier: GPL-2.0-or-later
//
// Grid size per monitor. Linux counterpart of the grid parts of
// GridWell.macOS/Gridwell/GridConfigStore.swift: screen key, defaults, and the
// `grid-config` setting (JSON object: screen key → {columns, rows}).
//
// Used by the shell (drag start) and by the preferences window. This module must
// stay free of gi:// and shell imports so it can be unit-tested with plain
// `gjs -m tests/grid.test.js`.

/** Allowed ranges, as in the macOS preferences sliders. */
export const COLUMNS_RANGE = Object.freeze({min: 1, max: 12});
export const ROWS_RANGE = Object.freeze({min: 1, max: 8});

/**
 * Default column count for a monitor of `width` logical pixels (macOS: points).
 *
 * @param {number} width
 * @returns {number}
 */
export function defaultColumns(width) {
    if (width >= 2560)
        return 6;
    if (width >= 1920)
        return 4;
    if (width >= 1280)
        return 3;
    return 2;
}

/** Default row count: full-height columns. */
export function defaultRows() {
    return 1;
}

/**
 * Stable identifier of a monitor: its logical size ("2560x1440"), with the origin
 * appended ("2560x1440@0,0") when another monitor has the same size.
 * Same rule as macOS `screenKey(for:among:)`.
 *
 * @param {{x:number,y:number,width:number,height:number}} rect  monitor geometry
 * @param {Array<{x:number,y:number,width:number,height:number}>} allRects  every monitor
 * @returns {string}
 */
export function screenKey(rect, allRects) {
    const w = Math.trunc(rect.width);
    const h = Math.trunc(rect.height);
    const size = `${w}x${h}`;
    const sameSize = allRects.filter(r => Math.trunc(r.width) === w && Math.trunc(r.height) === h);
    return sameSize.length > 1 ? `${size}@${Math.trunc(rect.x)},${Math.trunc(rect.y)}` : size;
}

function clampInt(v, range) {
    if (!Number.isInteger(v))
        return undefined;
    return Math.min(Math.max(v, range.min), range.max);
}

/**
 * Parse the `grid-config` setting. Invalid input yields an empty config and an
 * error message for the log. Entries that are not objects are dropped. A field that
 * is not an integer is left out (it falls back to the default), an integer out of
 * range is clamped.
 *
 * @param {string} json
 * @returns {{config: Object<string, {columns?: number, rows?: number}>, error: string|null}}
 */
export function parseGridConfig(json) {
    let raw;
    try {
        raw = JSON.parse(json);
    } catch (e) {
        return {config: {}, error: `invalid JSON: ${e.message}`};
    }
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw))
        return {config: {}, error: 'not an object'};

    const config = {};
    for (const [key, entry] of Object.entries(raw)) {
        if (entry === null || typeof entry !== 'object' || Array.isArray(entry))
            continue;
        const out = {};
        const columns = clampInt(entry.columns, COLUMNS_RANGE);
        const rows = clampInt(entry.rows, ROWS_RANGE);
        if (columns !== undefined)
            out.columns = columns;
        if (rows !== undefined)
            out.rows = rows;
        if (Object.keys(out).length > 0)
            config[key] = out;
    }
    return {config, error: null};
}

/** Serialize a config for `grid-config`, with sorted keys for stable output. */
export function serializeGridConfig(config) {
    const sorted = {};
    for (const key of Object.keys(config).sort())
        sorted[key] = config[key];
    return JSON.stringify(sorted);
}

/**
 * The grid for a monitor: its `grid-config` entry, field by field, else the default
 * from its full width (not the work area, as on macOS).
 *
 * @param {{x:number,y:number,width:number,height:number}} rect  monitor geometry
 * @param {Array<{x:number,y:number,width:number,height:number}>} allRects  every monitor
 * @param {Object<string, {columns?: number, rows?: number}>} [config]
 * @returns {{columns:number, rows:number}}
 */
export function gridFor(rect, allRects, config = {}) {
    const entry = config[screenKey(rect, allRects)] ?? {};
    return {
        columns: entry.columns ?? defaultColumns(rect.width),
        rows: entry.rows ?? defaultRows(),
    };
}

/**
 * A new config with the grid for `key` set. Both fields are stored, as on macOS.
 *
 * @returns {Object<string, {columns: number, rows: number}>}
 */
export function withGrid(config, key, columns, rows) {
    return {
        ...config,
        [key]: {columns: clampInt(columns, COLUMNS_RANGE), rows: clampInt(rows, ROWS_RANGE)},
    };
}

/** A new config without an entry for `key` (back to the default). */
export function withoutGrid(config, key) {
    const copy = {...config};
    delete copy[key];
    return copy;
}

// MARK: - detected-monitors

/**
 * @typedef {object} DetectedMonitor
 * @property {number} index    Mutter monitor index (informational)
 * @property {string} key      screen key (see screenKey)
 * @property {string} name     display name, e.g. "Dell 27\"", or "Monitor 1"
 * @property {string} connector e.g. "DP-1", or ''
 * @property {{x:number,y:number,width:number,height:number}} rect      logical geometry
 * @property {{x:number,y:number,width:number,height:number}} workArea  logical work area
 * @property {number} scale
 * @property {boolean} primary
 */

/**
 * Parse the `detected-monitors` setting (written by the shell). Malformed entries
 * are dropped; invalid JSON yields an empty list.
 *
 * @param {string} json
 * @returns {DetectedMonitor[]}
 */
export function parseDetectedMonitors(json) {
    let raw;
    try {
        raw = JSON.parse(json);
    } catch {
        return [];
    }
    if (!Array.isArray(raw))
        return [];
    const isRect = r => r && ['x', 'y', 'width', 'height'].every(k => Number.isFinite(r[k])) &&
        r.width > 0 && r.height > 0;
    return raw.filter(m => m && typeof m.key === 'string' && isRect(m.rect)).map((m, i) => ({
        index: Number.isInteger(m.index) ? m.index : i,
        key: m.key,
        name: typeof m.name === 'string' && m.name ? m.name : `Monitor ${i + 1}`,
        connector: typeof m.connector === 'string' ? m.connector : '',
        rect: m.rect,
        workArea: isRect(m.workArea) ? m.workArea : m.rect,
        scale: Number.isFinite(m.scale) && m.scale > 0 ? m.scale : 1,
        primary: m.primary === true,
    }));
}
