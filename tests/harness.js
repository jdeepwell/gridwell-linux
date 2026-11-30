// SPDX-License-Identifier: GPL-2.0-or-later
//
// Minimal test harness for plain `gjs -m`. No dependencies.

import System from 'system';

const tests = [];

export function test(name, fn) {
    tests.push({name, fn});
}

export class AssertionError extends Error {}

function fmt(v) {
    return JSON.stringify(v);
}

function deepEqual(a, b, eps) {
    if (typeof a === 'number' && typeof b === 'number')
        return a === b || Math.abs(a - b) <= eps;
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object')
        return a === b;
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.length !== kb.length)
        return false;
    return ka.every(k => deepEqual(a[k], b[k], eps));
}

/** Deep equality; numbers compare with tolerance `eps` (default 1e-9). */
export function eq(actual, expected, msg = '', eps = 1e-9) {
    if (!deepEqual(actual, expected, eps))
        throw new AssertionError(`${msg ? `${msg}: ` : ''}expected ${fmt(expected)}, got ${fmt(actual)}`);
}

export function ok(cond, msg = 'expected true') {
    if (!cond)
        throw new AssertionError(msg);
}

/** Runs all registered tests, prints a summary and exits non-zero on failure. */
export function run(suiteName) {
    let failed = 0;
    for (const {name, fn} of tests) {
        try {
            fn();
            print(`  ok   ${name}`);
        } catch (e) {
            failed++;
            print(`  FAIL ${name}\n       ${e.message}`);
            if (!(e instanceof AssertionError))
                print(e.stack);
        }
    }
    print(`${suiteName}: ${tests.length - failed}/${tests.length} passed`);
    if (failed > 0)
        System.exit(1);
}
