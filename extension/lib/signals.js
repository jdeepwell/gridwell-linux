// SPDX-License-Identifier: GPL-2.0-or-later
//
// Signal connections with an error boundary. Every handler runs inside
// try/catch, because an uncaught exception in a shell signal handler can leave
// the desktop in a broken state. `disconnectAll()` is called from disable().
//
// No gi:// imports: works with any object that has connect()/disconnect().

import * as Log from './log.js';

export class SignalGroup {
    constructor() {
        /** @type {Array<[object, number]>} */
        this._connections = [];
    }

    /**
     * @param {object} obj   GObject (or anything with connect/disconnect)
     * @param {string} signal
     * @param {Function} handler  called with the signal arguments
     */
    connect(obj, signal, handler) {
        const id = obj.connect(signal, (...args) => {
            try {
                return handler(...args);
            } catch (e) {
                Log.error(`error in '${signal}' handler`, e);
                return undefined;
            }
        });
        this._connections.push([obj, id]);
        return id;
    }

    disconnectAll() {
        for (const [obj, id] of this._connections) {
            try {
                obj.disconnect(id);
            } catch (e) {
                Log.warn('disconnect failed', e);
            }
        }
        this._connections = [];
    }
}
