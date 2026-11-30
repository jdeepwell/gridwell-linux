// SPDX-License-Identifier: GPL-2.0-or-later
//
// Edge zone strips. Linux counterpart of GridWell.macOS/Gridwell/EdgeZoneOverlay.swift:
//   - EdgeZoneOverlay: one translucent, accent-tinted strip with a symbol. Used for
//     the bottom minimize zone while a dragged window is in it.
//   - ZonePreview: the side and bottom zones of every monitor while the zone
//     settings are being changed in the preferences (`zone-preview-active`).
//
// The strips are plain St actors in Main.layoutManager.uiGroup: not reactive
// (click-through), not Meta.Windows (never in the window list).

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import * as Geometry from './geometry.js';
import * as Log from './log.js';
import * as Monitors from './monitors.js';

const FADE_MS = 150;
const FALLBACK_ACCENT = [53, 132, 228]; // Adwaita blue

/** The shell hides the preview on its own after this long without a settings change. */
const PREVIEW_SAFETY_MS = 10 * 1000;

/** Strip edges: which corners are rounded (those facing the monitor centre) and the symbol. */
const EDGES = {
    bottom: {radius: '10px 10px 0 0', icon: 'window-minimize-symbolic'},
    left: {radius: '0 10px 10px 0', icon: 'zoom-out-symbolic'},
    right: {radius: '10px 0 0 10px', icon: 'zoom-out-symbolic'},
};

function accentRgb() {
    try {
        const [accent] = St.ThemeContext.get_for_stage(global.stage).get_accent_color();
        return [accent.red, accent.green, accent.blue];
    } catch {
        return FALLBACK_ACCENT;
    }
}

export class EdgeZoneOverlay {
    /** @param {'bottom'|'left'|'right'} edge */
    constructor(edge = 'bottom') {
        this._edge = EDGES[edge];
        this._actor = null;
        this._shown = false;
    }

    /** Show the strip over `rect` (stage coordinates), fading in if it was hidden. */
    show(rect) {
        if (!this._actor) {
            this._actor = new St.Bin({
                reactive: false,
                visible: false,
                child: new St.Icon({
                    icon_name: this._edge.icon,
                    icon_size: 18,
                    style: 'color: white;',
                    x_align: Clutter.ActorAlign.CENTER,
                    y_align: Clutter.ActorAlign.CENTER,
                }),
            });
            Main.layoutManager.uiGroup.add_child(this._actor);
        }
        const a = this._actor;
        a.set_position(Math.round(rect.x), Math.round(rect.y));
        a.set_size(Math.round(rect.width), Math.round(rect.height));
        if (this._shown)
            return;
        this._shown = true;

        const [r, g, b] = accentRgb();
        a.style = `background-color: rgba(${r}, ${g}, ${b}, 0.35); ` +
            `border: 2px solid rgba(${r}, ${g}, ${b}, 0.9); border-radius: ${this._edge.radius};`;
        a.remove_all_transitions();
        a.get_parent()?.set_child_above_sibling(a, null);
        a.opacity = 0;
        a.show();
        a.ease({opacity: 255, duration: FADE_MS, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
    }

    /** Fade the strip out. */
    hide() {
        if (!this._shown || !this._actor)
            return;
        this._shown = false;
        this._actor.ease({
            opacity: 0,
            duration: FADE_MS,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => {
                // A show() during the fade-out takes precedence.
                if (!this._shown)
                    this._actor?.hide();
            },
        });
    }

    destroy() {
        this._shown = false;
        this._actor?.destroy();
        this._actor = null;
    }
}

/**
 * The zones of all monitors while `zone-preview-active` is set by the preferences.
 * `sync()` is called whenever that flag or a zone size changes.
 */
export class ZonePreview {
    /** @param {import('./settings.js').SettingsCache} settings */
    constructor(settings) {
        this._settings = settings;
        this._overlays = [];
        this._timeoutId = 0;
    }

    sync() {
        const cfg = this._settings;
        if (!cfg?.zonePreviewActive) {
            this._hideAll();
            return;
        }

        const rects = [];
        for (const m of Monitors.monitorInfos(cfg.gridConfig)) {
            const z = Geometry.edgeZoneRects(m.workArea, cfg.edgeZonePercent, cfg.bottomZoneHeight);
            rects.push(['left', z.left], ['right', z.right], ['bottom', z.bottom]);
        }
        // One overlay per rect; rebuild only when the monitor count changed.
        if (this._overlays.length !== rects.length) {
            this._destroyOverlays();
            this._overlays = rects.map(([edge]) => new EdgeZoneOverlay(edge));
        }
        rects.forEach(([, rect], i) => this._overlays[i].show(rect));

        // Safety: a preferences window that died with the flag set must not leave
        // the zones on screen.
        this._clearTimeout();
        this._timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, PREVIEW_SAFETY_MS, () => {
            this._timeoutId = 0;
            Log.debug('zone preview: hidden by the safety timeout');
            this._hideAll();
            return GLib.SOURCE_REMOVE;
        });
    }

    _hideAll() {
        this._clearTimeout();
        for (const o of this._overlays)
            o.hide();
    }

    _clearTimeout() {
        if (this._timeoutId) {
            GLib.source_remove(this._timeoutId);
            this._timeoutId = 0;
        }
    }

    _destroyOverlays() {
        for (const o of this._overlays)
            o.destroy();
        this._overlays = [];
    }

    destroy() {
        this._clearTimeout();
        this._destroyOverlays();
        this._settings = null;
    }
}
