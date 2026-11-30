// SPDX-License-Identifier: GPL-2.0-or-later
//
// Logging with the [GridWell] prefix. Everything lands in the system journal, so
// per-event output goes through `debug()`, which is off unless the
// `debug-logging` setting is true.
//
// No gi:// imports: usable from pure modules and tests.

const PREFIX = '[GridWell]';

let debugEnabled = false;

export function setDebug(enabled) {
    debugEnabled = !!enabled;
}

export function isDebug() {
    return debugEnabled;
}

export function log(...args) {
    console.log(PREFIX, ...args);
}

export function warn(...args) {
    console.warn(PREFIX, ...args);
}

export function error(...args) {
    console.error(PREFIX, ...args);
}

export function debug(...args) {
    if (debugEnabled)
        console.log(PREFIX, ...args);
}

/** `0x50` */
export function hex(n) {
    return `0x${(n >>> 0).toString(16)}`;
}

/** `x,y wxh` for anything with x/y/width/height (plain objects or Mtk.Rectangle). */
export function rectStr(r) {
    return `${r.x},${r.y} ${r.width}x${r.height}`;
}
