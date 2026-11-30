// SPDX-License-Identifier: GPL-2.0-or-later
//
// Drag session state machine. Linux counterpart of
// GridWell.macOS/Gridwell/MouseInteractionHandler.swift.
//
// A trigger press starts a session on the window under the pointer (or on
// nothing) and takes a stage grab so that all motion and the release reach our
// filter. Press, motion and release are suppressed.
//
// Stage 3: the window moves or resizes live, depending on where it was grabbed
// (geometry.dragZone). At drag start it is raised (raise-window-on-drag) and
// unmaximized/untiled in place. Frame updates are coalesced to one per redraw.
//
// Stage 5: every motion and every modifier change recomputes the frame:
// candidate (start frame + pointer delta) → snap (mode from the exact modifier
// match) → round → apply. Monitors and the other windows are snapshotted at drag
// start, as on macOS. Releasing the snap combination returns the window to the
// unsnapped candidate.
//
// Stage 7, edge shrink (move drags only, while the edge shrink combination is held
// exactly; see Description.md → "Edge shrink and bottom minimize"): the monitor
// under the pointer is locked, the window shrinks in the side zones of its work
// area, and a release in the bottom zone restores the drag-start frame and
// minimizes the window. Full sizes of windows left shrunk are remembered.
//
// Anchoring: when an app refuses a size (its own minimum size, or size
// increments in terminals), Mutter keeps the requested top-left corner, so a
// left/top resize would push the opposite edge outwards. Mutter does not expose
// the minimum size, so for left/top resizes we watch the window's size and
// position and move it back so the edges that are not being dragged stay put.
// This runs before the next redraw and continues for a short while after the
// release, because the app answers the last request later.
//
// The same watcher (on every manipulated drag) handles monitor changes: Mutter
// tells Wayland clients the largest sensible size (xdg_toplevel configure_bounds)
// from the work area of the monitor the window is on *now*, and GTK clamps to it.
// A request that moves a window to another monitor and grows it there therefore
// ends up clamped to the old monitor's work area (seen in the nested shell: 1080
// requested, 1048 kept). When the window has arrived on a different monitor with
// a size other than requested, the request is sent once more.
//
// A session ends on:
//   - release of the button that started it (the normal case),
//   - the button-mask failsafe: a motion event without that button's mask after
//     we have seen it set, i.e. the release was missed,
//   - the grab being revoked (another shell grab took over),
//   - cancel() (disable, filter error).
// The window closing mid-drag does not end the session: the release must still
// be swallowed, otherwise the app underneath receives an unpaired release.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {addBeforeRedraw, isMaximizedAny, removeLater, unmaximize} from './compat.js';
import {EdgeZoneOverlay} from './edgeZoneOverlay.js';
import * as Geometry from './geometry.js';
import * as Log from './log.js';
import * as Modifiers from './modifiers.js';
import * as Monitors from './monitors.js';
import * as WindowList from './windowList.js';

const BUTTON_MASKS = {
    [Clutter.BUTTON_PRIMARY]: Clutter.ModifierType.BUTTON1_MASK,
    [Clutter.BUTTON_MIDDLE]: Clutter.ModifierType.BUTTON2_MASK,
    [Clutter.BUTTON_SECONDARY]: Clutter.ModifierType.BUTTON3_MASK,
};

/** How long anchoring stays active after the release (the app's last answer). */
const ANCHOR_LINGER_MS = 500;

/** Debug motion logging: at most one line per this many microseconds. */
const MOTION_LOG_INTERVAL_US = 100 * 1000;

export class DragController {
    /**
     * @param {import('./settings.js').SettingsCache} settings
     */
    constructor(settings) {
        this._settings = settings;
        this._host = null;
        this._session = null;
        this._settleId = 0;
        this._anchor = null;
        this._minimizeStrip = new EdgeZoneOverlay('bottom');
        /** Meta.Window stable sequence → full size of a window left shrunk. */
        this._shrunkSizes = new Map();
    }

    /**
     * Called by the InputFilter.
     *
     * @param {{grabActor: () => Clutter.Actor | null, sessionEnded: (why: string) => void}} host
     */
    attach(host) {
        this._host = host;
    }

    /** True while a drag session owns the input. */
    isActive() {
        return this._session !== null;
    }

    onButtonPress(event) {
        const button = event.get_button();
        if (this._session)
            return true; // other buttons are swallowed during a drag (as on macOS)
        if (button !== Clutter.BUTTON_PRIMARY)
            return false;

        const [x, y] = event.get_coords();
        this._start(button, x, y, event.get_state());
        return true;
    }

    onButtonRelease(event) {
        const s = this._session;
        if (!s)
            return false;
        if (event.get_button() === s.button) {
            const [x, y] = event.get_coords();
            s.lastX = x;
            s.lastY = y;
            this._end('button release');
        }
        return true;
    }

    onMotion(event) {
        const s = this._session;
        if (!s)
            return false;

        if (event.get_state() & s.buttonMask) {
            s.sawMask = true;
        } else if (s.sawMask) {
            this._end('failsafe: motion without button mask (missed release)');
            return false;
        }

        const [x, y] = event.get_coords();
        s.lastX = x;
        s.lastY = y;
        s.mods = event.get_state();
        s.motions++;
        this._update(s);

        if (Log.isDebug()) {
            const now = GLib.get_monotonic_time();
            if (now - s.lastLogUs >= MOTION_LOG_INTERVAL_US) {
                s.lastLogUs = now;
                Log.debug(`drag motion ${fmtPoint(x, y)} delta=${fmtDelta(s)}`);
            }
        }
        return true;
    }

    /** Modifier state changed while a session is active: re-snap at once, without waiting for motion. */
    onModifiersChanged(mods) {
        const s = this._session;
        if (!s)
            return;
        s.mods = mods;
        Log.debug(`drag modifiers: [${Modifiers.heldModifiers(mods).join(', ')}] ` +
            `at ${fmtPoint(s.lastX, s.lastY)}`);
        this._update(s);
    }

    /** End any session at once. Safe to call any time. */
    cancel() {
        if (this._session)
            this._end('cancelled');
    }

    destroy() {
        this.cancel();
        this._clearSettleCheck();
        this._stopAnchor();
        this._minimizeStrip?.destroy();
        this._minimizeStrip = null;
        this._shrunkSizes.clear();
        this._host = null;
        this._settings = null;
    }

    // --- Session ----------------------------------------------------------------

    _start(button, x, y, mods) {
        this._stopAnchor(); // a lingering anchor from the previous drag must not fight this one
        const win = WindowList.windowAt(x, y, this._settings);
        const s = {
            button,
            buttonMask: BUTTON_MASKS[button] ?? 0,
            win,
            startFrame: win ? plainRect(win.get_frame_rect()) : null,
            zone: Geometry.MOVE,
            manipulate: false,
            resizable: false,
            wasMaximized: false,
            pending: null,
            laterId: 0,
            lastReq: null,
            applies: 0,
            anchor: null,
            mods,
            snapFeature: null,
            monitors: [],
            others: [],     // {frame, appId} of the other grabbable windows
            appId: '',
            grabFraction: {x: 0.5, y: 0.5},
            fullSize: null,
            shrinkUsed: false,  // edge shrink was active at some point in this drag
            locked: null,       // MonitorInfo locked while edge shrink is active
            lastShrinkSize: null,
            inMinimize: false,
            startX: x,
            startY: y,
            lastX: x,
            lastY: y,
            motions: 0,
            sawMask: false,
            t0: GLib.get_monotonic_time(),
            lastLogUs: 0,
            grab: null,
            revokedId: 0,
            unmanagedId: 0,
        };
        this._session = s;

        if (win) {
            s.unmanagedId = win.connect('unmanaged', () => {
                try {
                    this._onWindowGone(s);
                } catch (e) {
                    Log.error('unmanaged handler failed', e);
                }
            });
        }

        if (win)
            this._prepareWindow(s, x, y);

        // Keep all pointer events in Clutter (and thus in our filter) until the release.
        // Taken also for a press on nothing, so the release is still ours.
        const actor = this._host?.grabActor();
        if (actor) {
            s.grab = global.stage.grab(actor);
            // `revoked` is a property: true while another grab sits on top of ours.
            s.revokedId = s.grab.connect('notify::revoked', () => {
                try {
                    if (this._session === s && s.grab.is_revoked())
                        this._end('grab revoked');
                } catch (e) {
                    Log.error('revoked handler failed', e);
                }
            });
        } else {
            Log.warn('drag started without a grab actor');
        }

        Log.debug(`drag start at ${fmtPoint(x, y)} button=${button} ` +
            `grab=${s.grab ? `seat state ${s.grab.get_seat_state()}` : 'none'} -> ` +
            `${win ? WindowList.describeWindow(win) : 'no grabbable window'}` +
            `${win ? ` ${zoneLabel(s.zone)}${s.manipulate ? '' : ' (not movable)'}` +
                `${s.wasMaximized ? ' (unmaximized)' : ''}` : ''}`);
    }

    _prepareWindow(s, x, y) {
        const win = s.win;
        const cfg = this._settings;

        s.zone = Geometry.dragZone({x, y}, s.startFrame,
            cfg.resizeBorderPercent / 100, cfg.resizeBorderMinPixels);
        s.resizable = win.allows_resize();
        if (s.zone !== Geometry.MOVE && !s.resizable)
            s.zone = Geometry.MOVE;
        s.manipulate = s.zone === Geometry.MOVE ? win.allows_move() : true;

        if (s.manipulate)
            this._startAnchor(s);

        if (s.manipulate)
            this._snapshot(s);

        const f = s.startFrame;
        s.grabFraction = {
            x: f.width > 0 ? (x - f.x) / f.width : 0.5,
            y: f.height > 0 ? (y - f.y) / f.height : 0.5,
        };
        s.fullSize = this._shrunkSizes.get(win.get_stable_sequence()) ??
            {width: f.width, height: f.height};

        if (cfg.raiseWindowOnDrag)
            Main.activateWindow(win);

        if (s.manipulate && isMaximizedAny(win)) {
            // Unmaximize/untile in place: keep the frame it had instead of jumping
            // to the remembered restored size.
            s.wasMaximized = true;
            unmaximize(win);
            this._apply(s, s.startFrame);
        }
    }

    /** Monitors and other windows for snapping. Taken once per drag (macOS does the same). */
    _snapshot(s) {
        s.monitors = Monitors.monitorInfos(this._settings.gridConfig);
        s.appId = WindowList.appId(s.win);
        for (const w of WindowList.grabbableWindows(this._settings)) {
            if (w !== s.win)
                s.others.push({frame: plainRect(w.get_frame_rect()), appId: WindowList.appId(w)});
        }
    }

    /** Recompute the target frame from the current pointer and modifiers, and schedule it. */
    _update(s) {
        if (!s.win || !s.manipulate)
            return;
        const pointer = {x: s.lastX, y: s.lastY};

        // Edge shrink comes first (macOS order); exact match, so never together with a snap.
        const shrink = s.zone === Geometry.MOVE &&
            Modifiers.isExactMatch(s.mods, this._settings.edgeShrinkModifiers);
        const feature = shrink ? 'edgeShrink' : Modifiers.activeSnapFeature(s.mods, this._settings);
        if (feature !== s.snapFeature) {
            s.snapFeature = feature;
            Log.debug(`feature: ${feature ?? 'off'}`);
        }
        if (shrink) {
            this._updateEdgeShrink(s, pointer);
            return;
        }
        if (s.locked) {
            s.locked = null;
            Log.debug('edge shrink: monitor unlocked');
        }
        this._setMinimizeZone(s, null);

        // After edge shrink was released: full size at the real pointer (macOS).
        const delta = {x: pointer.x - s.startX, y: pointer.y - s.startY};
        const candidate = s.shrinkUsed
            ? Geometry.frameAnchoredAt(s.fullSize, pointer, s.grabFraction)
            : Geometry.candidateFrame(s.startFrame, delta, s.zone);

        let snapMode = Geometry.SnapMode.NONE;
        let otherWindows = [];
        if (feature === Modifiers.SnapFeature.GRID) {
            snapMode = Geometry.SnapMode.GRID;
        } else if (feature === Modifiers.SnapFeature.WINDOWS) {
            snapMode = Geometry.SnapMode.WINDOWS;
            otherWindows = s.others.map(o => o.frame);
        } else if (feature === Modifiers.SnapFeature.APP_WINDOWS) {
            snapMode = Geometry.SnapMode.WINDOWS;
            otherWindows = s.appId
                ? s.others.filter(o => o.appId === s.appId).map(o => o.frame)
                : [];
        }

        let frame = Geometry.snap({
            candidate,
            otherWindows,
            zone: s.zone,
            monitors: s.monitors,
            snapMode,
            pointer,
        });
        if (!s.resizable) // a grid move on a fixed-size window: cell origin, own size
            frame = {...frame, width: s.startFrame.width, height: s.startFrame.height};
        this._request(s, Geometry.roundEdges(frame));
    }

    _updateEdgeShrink(s, pointer) {
        const cfg = this._settings;
        if (!s.locked) {
            s.locked = Geometry.containingMonitor(s.monitors, pointer);
            if (!s.locked)
                return;
            s.shrinkUsed = true;
            Log.debug(`edge shrink: monitor ${s.locked.index} locked, full size ` +
                `${s.fullSize.width}x${s.fullSize.height}`);
        }
        const step = Geometry.edgeShrinkStep({
            pointer,
            area: s.locked.workArea,
            fullSize: s.fullSize,
            grabFraction: s.grabFraction,
            zonePercent: cfg.edgeZonePercent,
            bottomHeight: cfg.bottomZoneHeight,
            minWidth: cfg.edgeShrinkMinWidth,
            floorSize: {width: cfg.minWindowWidth, height: cfg.minWindowHeight},
            canResize: s.resizable,
            canMinimize: s.win.can_minimize(),
        });
        s.lastShrinkSize = step.size;
        this._setMinimizeZone(s, step.minimizeRect);
        this._request(s, Geometry.roundEdges(step.frame));
    }

    /** Show the minimize strip over `rect`, or hide it (null). */
    _setMinimizeZone(s, rect) {
        if (!rect && !s.inMinimize)
            return;
        s.inMinimize = !!rect;
        if (rect)
            this._minimizeStrip?.show(rect);
        else
            this._minimizeStrip?.hide();
    }

    /** Coalesce: at most one apply per redraw, always with the latest frame. */
    _request(s, frame) {
        s.pending = frame;
        if (s.laterId)
            return;
        s.laterId = addBeforeRedraw(() => {
            s.laterId = 0;
            try {
                if (this._session === s)
                    this._flush(s);
            } catch (e) {
                Log.error('frame apply failed', e);
                this.cancel();
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _flush(s) {
        const frame = s.pending;
        s.pending = null;
        if (frame)
            this._apply(s, frame);
    }

    _apply(s, r) {
        const win = s.win;
        if (!win || !win.get_compositor_private())
            return;
        if (s.lastReq && rectEq(s.lastReq, r))
            return;
        // A plain move only moves. A grid move changes the size, and so does
        // leaving it again, so any size change needs a resize.
        const prev = s.lastReq ?? s.startFrame;
        const sizeChanged = r.width !== prev.width || r.height !== prev.height;
        if (s.zone === Geometry.MOVE && !s.wasMaximized && !sizeChanged)
            win.move_frame(true, r.x, r.y);
        else
            win.move_resize_frame(true, r.x, r.y, r.width, r.height);
        s.lastReq = r;
        s.applies++;
        if (s.anchor) {
            s.anchor.target = r;
            s.anchor.targetMonitor = win.get_monitor();
        }
    }

    // --- Anchoring (see the header comment) ------------------------------------

    _startAnchor(s) {
        this._stopAnchor();
        const a = {
            win: s.win,
            zone: s.zone,
            target: null,
            targetMonitor: -1,
            retriedFor: null,
            retries: 0,
            ids: [],
            laterId: 0,
            timeoutId: 0,
            fixes: 0,
        };
        const schedule = () => {
            if (a.laterId || this._anchor !== a)
                return;
            a.laterId = addBeforeRedraw(() => {
                a.laterId = 0;
                try {
                    this._fixAnchor(a);
                } catch (e) {
                    Log.error('anchor fix failed', e);
                    this._stopAnchor();
                }
                return GLib.SOURCE_REMOVE;
            });
        };
        a.ids.push(
            s.win.connect('size-changed', schedule),
            s.win.connect('position-changed', schedule),
            s.win.connect('unmanaged', () => this._stopAnchor()));
        this._anchor = a;
        s.anchor = a;
    }

    _fixAnchor(a) {
        const t = a.target;
        if (!t || !a.win.get_compositor_private())
            return;
        const f = a.win.get_frame_rect();

        // Clamped by the old monitor's bounds: ask again now that it is elsewhere.
        const monitor = a.win.get_monitor();
        if ((f.width !== t.width || f.height !== t.height) &&
            monitor !== a.targetMonitor && a.retriedFor !== t) {
            a.retriedFor = t;
            a.targetMonitor = monitor;
            a.retries++;
            Log.debug(`monitor changed to ${monitor} with ${f.width}x${f.height} instead of ` +
                `${t.width}x${t.height}: requesting again`);
            a.win.move_resize_frame(true, t.x, t.y, t.width, t.height);
            return;
        }

        if (!(a.zone & (Geometry.Edges.LEFT | Geometry.Edges.TOP)))
            return;
        let x = f.x;
        let y = f.y;
        if (a.zone & Geometry.Edges.LEFT)
            x = t.x + t.width - f.width;    // keep the right edge
        if (a.zone & Geometry.Edges.TOP)
            y = t.y + t.height - f.height;  // keep the bottom edge
        if (x === f.x && y === f.y)
            return;
        a.fixes++;
        a.win.move_frame(true, x, y);
    }

    /** Keep anchoring for a moment after the release, then stop. */
    _lingerAnchor(a) {
        if (this._anchor !== a)
            return;
        a.timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ANCHOR_LINGER_MS, () => {
            a.timeoutId = 0;
            if (this._anchor === a)
                this._stopAnchor();
            return GLib.SOURCE_REMOVE;
        });
    }

    _stopAnchor() {
        const a = this._anchor;
        if (!a)
            return;
        this._anchor = null;
        if (a.laterId)
            removeLater(a.laterId);
        if (a.timeoutId)
            GLib.source_remove(a.timeoutId);
        for (const id of a.ids)
            a.win.disconnect(id);
        if (a.fixes)
            Log.debug(`anchor: ${a.fixes} position fixes (app kept a different size)`);
        if (a.retries)
            Log.debug(`anchor: ${a.retries} re-requests after a monitor change`);
    }

    _cancelPending(s) {
        if (s.laterId) {
            removeLater(s.laterId);
            s.laterId = 0;
        }
        s.pending = null;
    }

    _onWindowGone(s) {
        if (this._session !== s || !s.win)
            return;
        Log.debug('drag window unmanaged; session continues until release');
        this._cancelPending(s);
        if (s.anchor)
            this._stopAnchor();
        s.anchor = null;
        s.win.disconnect(s.unmanagedId);
        s.unmanagedId = 0;
        s.win = null;
    }

    _end(why) {
        const s = this._session;
        if (!s)
            return;
        this._session = null;

        // A normal release applies the last frame (or minimizes); a failsafe or
        // cancel keeps whatever was applied so far and never minimizes.
        const release = why === 'button release';
        if (release)
            this._update(s);
        const minimize = release && s.inMinimize && s.win !== null;
        if (release && !minimize)
            this._flush(s);
        this._cancelPending(s);
        this._setMinimizeZone(s, null);
        this._rememberShrunkSize(s, minimize);

        if (s.anchor) {
            if (release && !minimize)
                this._lingerAnchor(s.anchor);
            else
                this._stopAnchor();
        }
        if (minimize) {
            // Back to where the drag started, so it reappears there when restored.
            const f = s.startFrame;
            s.win.move_resize_frame(true, f.x, f.y, f.width, f.height);
            s.win.minimize();
            Log.debug('edge shrink: minimized');
        }

        if (s.unmanagedId && s.win)
            s.win.disconnect(s.unmanagedId);
        if (s.grab) {
            if (s.revokedId)
                s.grab.disconnect(s.revokedId);
            s.grab.dismiss();
        }

        const ms = (GLib.get_monotonic_time() - s.t0) / 1000;
        Log.debug(`drag end (${why}) at ${fmtPoint(s.lastX, s.lastY)} delta=${fmtDelta(s)} ` +
            `${ms.toFixed(0)} ms, ${s.motions} motions, ${s.applies} applies` +
            `${s.lastReq ? `, final ${Log.rectStr(s.lastReq)}` : ''}` +
            `${s.buttonMask && !s.sawMask && s.motions ? ', button mask never seen' : ''}`);

        if (Log.isDebug() && s.win && s.lastReq)
            this._scheduleSettleCheck(s.win, s.lastReq);

        this._host?.sessionEnded(why);
    }

    /**
     * Remember the full size of a window left shrunk; forget it once it is dropped
     * at full size with shrinking active. A minimized window keeps its entry.
     */
    _rememberShrunkSize(s, minimized) {
        if (!s.win || !s.shrinkUsed || minimized)
            return;
        const id = s.win.get_stable_sequence();
        const shrunk = s.locked && s.lastShrinkSize &&
            (s.lastShrinkSize.width !== s.fullSize.width || s.lastShrinkSize.height !== s.fullSize.height);
        if (shrunk) {
            this._shrunkSizes.set(id, {...s.fullSize});
            Log.debug(`edge shrink: remembered full size ${s.fullSize.width}x${s.fullSize.height}`);
        } else {
            this._shrunkSizes.delete(id);
        }
    }

    /** Debug: did the client end up at the requested frame (size hints)? */
    _scheduleSettleCheck(win, req) {
        this._clearSettleCheck();
        this._settleId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 300, () => {
            this._settleId = 0;
            try {
                if (win.get_compositor_private()) {
                    const f = win.get_frame_rect();
                    Log.debug(`settled: requested ${Log.rectStr(req)} actual ${Log.rectStr(f)} ` +
                        `${rectEq(plainRect(f), req) ? 'OK' : 'DIFFERENT (size hints?)'}`);
                }
            } catch (e) {
                Log.error('settle check failed', e);
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _clearSettleCheck() {
        if (this._settleId) {
            GLib.source_remove(this._settleId);
            this._settleId = 0;
        }
    }
}

function plainRect(r) {
    return {x: r.x, y: r.y, width: r.width, height: r.height};
}

function rectEq(a, b) {
    return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

function zoneLabel(zone) {
    if (zone === Geometry.MOVE)
        return 'move';
    const names = [];
    for (const [name, bit] of Object.entries(Geometry.Edges)) {
        if (zone & bit)
            names.push(name.toLowerCase());
    }
    return `resize ${names.join('+')}`;
}

function fmtPoint(x, y) {
    return `${Math.round(x)},${Math.round(y)}`;
}

function fmtDelta(s) {
    const dx = Math.round(s.lastX - s.startX);
    const dy = Math.round(s.lastY - s.startY);
    return `${dx >= 0 ? '+' : ''}${dx},${dy >= 0 ? '+' : ''}${dy}`;
}
