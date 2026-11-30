// SPDX-License-Identifier: GPL-2.0-or-later
//
// Preferences → Grid page. Counterpart of GridPreferencesTab / ScreenGridRow /
// GridPreviewShape in GridWell.macOS/Gridwell/PreferencesView.swift.
//
// Runs in the preferences process (GTK4/libadwaita): no Meta, Main, St or Clutter.
// The monitors come from `detected-monitors`, which the shell writes. Changes go to
// `grid-config`; the shell reads it at the next drag start.

import Adw from 'gi://Adw';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import * as Grid from '../grid.js';

// Preview colours, from the macOS GridPreviewShape. The column lines use the
// system accent colour.
const BACKGROUND = [0.10, 0.12, 0.14, 1];
const ALTERNATE = [0.13, 0.16, 0.19, 1];
const OUTSIDE_WORK_AREA = [0.05, 0.06, 0.07, 1];
const ROW_LINE = [0.80, 0.88, 0.92, 0.42];
const BORDER = [1, 1, 1, 0.28];
const FALLBACK_ACCENT = [0.24, 0.58, 0.98];

const PREVIEW_HEIGHT = 180;

export class GridPage {
    /** @param {import('gi://Gio').Settings} settings */
    constructor(settings) {
        this._settings = settings;
        this._monitorGroups = [];
        this._settingsIds = [];

        this.page = new Adw.PreferencesPage({
            title: 'Grid',
            icon_name: 'view-grid-symbolic',
            description: 'Hold the grid snap combination while dragging to snap a window to these ' +
                'columns and rows. The grid covers the usable area of each monitor; the top bar ' +
                'and docks are left out.',
        });

        this._settingsIds.push(
            settings.connect('changed::detected-monitors', () => this._rebuild()),
            settings.connect('changed::grid-config', () => this._refreshValues()));
        this._rebuild();
    }

    destroy() {
        for (const id of this._settingsIds)
            this._settings.disconnect(id);
        this._settingsIds = [];
        this._settings = null;
    }

    // --- Settings -----------------------------------------------------------

    _config() {
        return Grid.parseGridConfig(this._settings.get_string('grid-config')).config;
    }

    _writeConfig(config) {
        const json = Grid.serializeGridConfig(config);
        if (json !== this._settings.get_string('grid-config'))
            this._settings.set_string('grid-config', json);
    }

    // --- Building -----------------------------------------------------------

    _rebuild() {
        for (const g of this._monitorGroups)
            this.page.remove(g.group);
        this._monitorGroups = [];

        const monitors = Grid.parseDetectedMonitors(this._settings.get_string('detected-monitors'));
        if (monitors.length === 0) {
            const group = new Adw.PreferencesGroup({
                title: 'No monitors detected',
                description: 'GridWell lists your monitors here while it is enabled. ' +
                    'Enable the extension and open this window again.',
            });
            this.page.add(group);
            this._monitorGroups.push({group});
            return;
        }

        const rects = monitors.map(m => m.rect);
        for (const monitor of monitors) {
            const g = this._buildMonitorGroup(monitor, rects);
            this.page.add(g.group);
            this._monitorGroups.push(g);
        }
        this._refreshValues();
    }

    _buildMonitorGroup(monitor, rects) {
        const g = {monitor, rects, updating: false};

        g.group = new Adw.PreferencesGroup({
            title: GLib.markup_escape_text(monitor.name, -1),
            description: GLib.markup_escape_text(describeMonitor(monitor), -1),
        });

        g.preview = new Gtk.DrawingArea({
            content_height: PREVIEW_HEIGHT,
            hexpand: true,
        });
        g.preview.set_draw_func((_area, cr, width, height) => {
            try {
                drawPreview(cr, width, height, monitor, g.columns.get_value(), g.rows.get_value());
            } finally {
                cr.$dispose();
            }
        });
        const frame = new Gtk.AspectFrame({
            ratio: monitor.rect.width / monitor.rect.height,
            obey_child: false,
            margin_bottom: 12,
            child: g.preview,
        });
        g.group.add(frame);

        g.columns = Adw.SpinRow.new_with_range(Grid.COLUMNS_RANGE.min, Grid.COLUMNS_RANGE.max, 1);
        g.columns.set_title('Columns');
        g.columns.set_subtitle(`Default: ${Grid.defaultColumns(monitor.rect.width)}`);
        g.rows = Adw.SpinRow.new_with_range(Grid.ROWS_RANGE.min, Grid.ROWS_RANGE.max, 1);
        g.rows.set_title('Rows');
        g.rows.set_subtitle(`Default: ${Grid.defaultRows()}`);
        for (const row of [g.columns, g.rows]) {
            row.connect('notify::value', () => this._onSpinChanged(g));
            g.group.add(row);
        }
        return g;
    }

    _onSpinChanged(g) {
        g.preview.queue_draw();
        if (g.updating)
            return;
        this._writeConfig(Grid.withGrid(this._config(), g.monitor.key,
            g.columns.get_value(), g.rows.get_value()));
    }

    /** Show the stored values (also after another process changed them). */
    _refreshValues() {
        const config = this._config();
        for (const g of this._monitorGroups) {
            if (!g.monitor)
                continue;
            const {columns, rows} = Grid.gridFor(g.monitor.rect, g.rects, config);
            g.updating = true;
            try {
                g.columns.set_value(columns);
                g.rows.set_value(rows);
            } finally {
                g.updating = false;
            }
            g.preview.queue_draw();
        }
    }
}

/** "3840 × 2160 · 150 % · DP-1 · Primary" (physical pixels, as on macOS). */
function describeMonitor(m) {
    const parts = [`${Math.round(m.rect.width * m.scale)} × ${Math.round(m.rect.height * m.scale)}`];
    if (m.scale !== 1)
        parts.push(`${Math.round(m.scale * 100)} %`);
    if (m.connector)
        parts.push(m.connector);
    if (m.primary)
        parts.push('Primary');
    return parts.join(' · ');
}

function accentRgb() {
    try {
        const c = Adw.StyleManager.get_default().get_accent_color_rgba();
        return [c.red, c.green, c.blue];
    } catch {
        return FALLBACK_ACCENT;
    }
}

/**
 * The monitor scaled into the drawing area. The part outside the work area (top
 * bar, docks) is drawn darker; the grid covers the work area only.
 */
function drawPreview(cr, width, height, monitor, columns, rows) {
    const sx = width / monitor.rect.width;
    const sy = height / monitor.rect.height;
    const wa = {
        x: (monitor.workArea.x - monitor.rect.x) * sx,
        y: (monitor.workArea.y - monitor.rect.y) * sy,
        width: monitor.workArea.width * sx,
        height: monitor.workArea.height * sy,
    };

    cr.setSourceRGBA(...OUTSIDE_WORK_AREA);
    cr.rectangle(0, 0, width, height);
    cr.fill();

    cr.setSourceRGBA(...BACKGROUND);
    cr.rectangle(wa.x, wa.y, wa.width, wa.height);
    cr.fill();

    const colW = wa.width / columns;
    const rowH = wa.height / rows;
    cr.setSourceRGBA(...ALTERNATE);
    for (let c = 0; c < columns; c++) {
        for (let r = 0; r < rows; r++) {
            if ((c + r) % 2 === 0)
                cr.rectangle(wa.x + c * colW, wa.y + r * rowH, colW, rowH);
        }
    }
    cr.fill();

    cr.setSourceRGBA(...accentRgb(), 0.82);
    cr.setLineWidth(1.2);
    for (let c = 1; c < columns; c++) {
        cr.moveTo(wa.x + c * colW, wa.y);
        cr.lineTo(wa.x + c * colW, wa.y + wa.height);
    }
    cr.stroke();

    cr.setSourceRGBA(...ROW_LINE);
    cr.setLineWidth(1);
    for (let r = 1; r < rows; r++) {
        cr.moveTo(wa.x, wa.y + r * rowH);
        cr.lineTo(wa.x + wa.width, wa.y + r * rowH);
    }
    cr.stroke();

    cr.setSourceRGBA(...BORDER);
    cr.rectangle(0.5, 0.5, width - 1, height - 1);
    cr.stroke();
}
