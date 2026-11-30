// SPDX-License-Identifier: GPL-2.0-or-later
//
// Input path: keymap watcher → catcher → stage event filter. Mutter hands pointer
// and key events for client windows straight to the client, so the extension only
// sees a click while its catcher (see catcher.js) covers the screen.
//
//   1. The Clutter keymap's `state-changed` signal (fires regardless of focus)
//      re-evaluates the trigger and shows/hides the catcher.
//   2. A press while the trigger is held lands on the catcher, so our stage
//      event filter sees it and passes it to the session handler.
//   3. The handler takes a stage grab on the catcher for the whole drag and
//      reports the end of the session back via `sessionEnded`.
//   4. Failsafe: a pointer event while the catcher is up but the trigger is not
//      held hides the catcher at once.
//
// Every event the filter does not explicitly handle is propagated. Errors are
// caught here; on error the event is propagated and the catcher re-synced.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Catcher} from './catcher.js';
import {addEventFilter, removeEventFilter} from './compat.js';
import * as Log from './log.js';
import * as Modifiers from './modifiers.js';
import {SignalGroup} from './signals.js';

const POINTER_EVENTS = new Set([
    Clutter.EventType.BUTTON_PRESS,
    Clutter.EventType.MOTION,
    Clutter.EventType.SCROLL,
]);

/**
 * @typedef {object} SessionHandler
 * @property {() => boolean} isActive   true while a drag session owns the input
 * @property {(event: Clutter.Event) => boolean} onButtonPress    true = suppress
 * @property {(event: Clutter.Event) => boolean} onButtonRelease  true = suppress
 * @property {(event: Clutter.Event) => boolean} onMotion         true = suppress
 * @property {(mods: number) => void} onModifiersChanged  only called while active
 * @property {(host: SessionHost) => void} attach
 * @property {() => void} cancel   end any session at once (disable, errors)
 */

/**
 * @typedef {object} SessionHost
 * @property {() => Clutter.Actor | null} grabActor   the actor to take the stage grab on
 * @property {(why: string) => void} sessionEnded     call after the grab is dismissed
 */

export class InputFilter {
    /**
     * @param {import('./settings.js').SettingsCache} settings
     * @param {SessionHandler} handler
     */
    constructor(settings, handler) {
        this._settings = settings;
        this._handler = handler;
        this._signals = new SignalGroup();
        this._catcher = new Catcher();
        this._lastMods = -1;
        this._syncIdleId = 0;

        this._handler.attach({
            grabActor: () => this.catcherActor,
            sessionEnded: why => this._scheduleSync(`session ended: ${why}`),
        });

        const keymap = Clutter.get_default_backend().get_default_seat().get_keymap();
        this._signals.connect(keymap, 'state-changed', () => this.sync('keymap'));
        this._signals.connect(Main.overview, 'showing', () => this.sync('overview showing'));
        this._signals.connect(Main.overview, 'hidden', () => this.sync('overview hidden'));

        this._filterId = addEventFilter(global.stage, (event, actor) => this._onEvent(event, actor));
        this.sync('init');
    }

    get catcherActor() {
        return this._catcher?.actor ?? null;
    }

    /** Current modifier mask, independent of keyboard focus. */
    static currentMods() {
        const [, , mods] = global.get_pointer();
        return mods;
    }

    _triggerHeld(mods) {
        return Modifiers.isTriggerHeld(mods, this._settings.trigger);
    }

    _catcherWanted(mods) {
        return !this._settings.paused &&
            this._triggerHeld(mods) &&
            !Main.overview.visible &&
            Main.modalCount === 0;
    }

    /** Re-evaluate whether the catcher should be up. Safe to call any time. */
    sync(why) {
        if (!this._catcher)
            return;
        const mods = InputFilter.currentMods();
        if (Log.isDebug() && (mods & Modifiers.RELEVANT_MASK) !== this._lastMods) {
            this._lastMods = mods & Modifiers.RELEVANT_MASK;
            Log.debug(`modifiers: [${Modifiers.heldModifiers(mods).join(', ')}] (${Log.hex(mods)}, ${why})`);
        }
        if (this._handler.isActive()) {
            // Never hide the catcher mid-drag; the grab holds it.
            if (why === 'keymap')
                this._handler.onModifiersChanged(mods);
            return;
        }

        if (this._catcherWanted(mods)) {
            if (this._catcher.show())
                Log.debug(`catcher shown (${why})`);
        } else if (this._catcher.hide()) {
            Log.debug(`catcher hidden (${why})`);
        }
    }

    /**
     * Re-sync once the current event has been processed: dismissing the grab
     * emits crossing events, and the release itself must not be re-routed.
     */
    _scheduleSync(why) {
        if (this._syncIdleId)
            GLib.source_remove(this._syncIdleId);
        this._syncIdleId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            this._syncIdleId = 0;
            try {
                this.sync(why);
            } catch (e) {
                Log.error('catcher sync failed', e);
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _onEvent(event, actor) {
        try {
            return this._handleEvent(event, actor);
        } catch (e) {
            Log.error('event filter error', e);
            try {
                this._handler.cancel();
                this.sync('filter error');
            } catch (e2) {
                Log.error('recovery after filter error failed', e2);
            }
            return Clutter.EVENT_PROPAGATE;
        }
    }

    _handleEvent(event, actor) {
        const type = event.type();
        const active = this._handler.isActive();

        // Failsafe: the catcher must never stay up without the trigger held.
        if (!active && this._catcher.visible && POINTER_EVENTS.has(type) &&
            !this._triggerHeld(event.get_state())) {
            this.sync('failsafe: pointer event without trigger');
            return Clutter.EVENT_PROPAGATE;
        }

        // Outside a session we only act on what landed on the catcher.
        if (!active && actor !== this._catcher.actor)
            return Clutter.EVENT_PROPAGATE;

        let suppress = false;
        switch (type) {
        case Clutter.EventType.BUTTON_PRESS:
            suppress = this._handler.onButtonPress(event);
            break;
        case Clutter.EventType.BUTTON_RELEASE:
            suppress = this._handler.onButtonRelease(event);
            break;
        case Clutter.EventType.MOTION:
            suppress = this._handler.onMotion(event);
            break;
        }
        return suppress ? Clutter.EVENT_STOP : Clutter.EVENT_PROPAGATE;
    }

    destroy() {
        try {
            this._handler.cancel();
        } catch (e) {
            Log.error('cancel on destroy failed', e);
        }
        if (this._syncIdleId) {
            GLib.source_remove(this._syncIdleId);
            this._syncIdleId = 0;
        }
        if (this._filterId) {
            removeEventFilter(this._filterId);
            this._filterId = 0;
        }
        this._signals.disconnectAll();
        this._catcher?.destroy();
        this._catcher = null;
        this._handler = null;
        this._settings = null;
    }
}
