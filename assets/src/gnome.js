// SPDX-License-Identifier: GPL-2.0-or-later
//
// Drawing helpers for the README/EGO artwork: a GNOME top bar, libadwaita header
// bar decorations, windows and the GridWell pixel pointer. Cairo + Pango + Rsvg
// from GJS, no other tools. `s` is the scale from logical GNOME pixels to image
// pixels everywhere.

import Cairo from 'cairo';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';
import Rsvg from 'gi://Rsvg?version=2.0';

const ICONS = '/usr/share/icons/Adwaita/symbolic';
export const ROOT = `${GLib.path_get_dirname(GLib.path_get_dirname(GLib.path_get_dirname(
    GLib.filename_from_uri(import.meta.url)[0])))}/`;

export const UI_FONT = 'Red Hat Text';
export const ACCENT = [0x35 / 255, 0x84 / 255, 0xe4 / 255];

/** A symbolic SVG, recoloured to rgba, with its top-left at (x, y). */
export function icon(cr, file, x, y, size, rgba) {
    const path = file.startsWith('/') ? file : `${ICONS}/${file}`;
    const handle = Rsvg.Handle.new_from_file(path);
    cr.pushGroup();
    const rect = new Rsvg.Rectangle({x, y, width: size, height: size});
    handle.render_document(cr, rect);
    const mask = cr.popGroup();
    cr.setSourceRGBA(...rgba);
    cr.mask(mask);
}

/** Text with Pango. align: 0 left, 0.5 centre, 1 right of x; y is the vertical centre. */
export function text(cr, str, x, y, {size, weight = 400, rgba, align = 0, family = UI_FONT}) {
    const layout = PangoCairo.create_layout(cr);
    const desc = Pango.FontDescription.from_string(family);
    desc.set_absolute_size(size * Pango.SCALE);
    desc.set_weight(weight);
    layout.set_font_description(desc);
    layout.set_text(str, -1);
    const [, logical] = layout.get_pixel_extents();
    cr.setSourceRGBA(...rgba);
    cr.moveTo(x - logical.width * align, y - logical.height / 2);
    PangoCairo.show_layout(cr, layout);
    return logical.width;
}

export function roundedRect(cr, x, y, w, h, r, {top = true, bottom = true} = {}) {
    const rt = top ? r : 0, rb = bottom ? r : 0;
    cr.newSubPath();
    cr.arc(x + w - rt, y + rt, rt, -Math.PI / 2, 0);
    cr.arc(x + w - rb, y + h - rb, rb, 0, Math.PI / 2);
    cr.arc(x + rb, y + h - rb, rb, Math.PI / 2, Math.PI);
    cr.arc(x + rt, y + rt, rt, Math.PI, 1.5 * Math.PI);
    cr.closePath();
}

/** GNOME top bar across the full width (32 logical px high). Returns its height. */
export function topBar(cr, width, s, {clock = 'Mon 30 Nov  09:41'} = {}) {
    const h = Math.round(32 * s);
    cr.setSourceRGB(0, 0, 0);
    cr.rectangle(0, 0, width, h);
    cr.fill();
    const cy = h / 2;
    const white = [1, 1, 1, 1];

    // Activities: workspace indicator (active pill, then dots)
    let x = 14 * s;
    cr.setSourceRGBA(1, 1, 1, 1);
    roundedRect(cr, x, cy - 3.5 * s, 30 * s, 7 * s, 3.5 * s);
    cr.fill();
    x += 30 * s + 6 * s;
    for (let i = 0; i < 2; i++) {
        cr.setSourceRGBA(1, 1, 1, 0.55);
        cr.arc(x + 3.5 * s, cy, 3.5 * s, 0, 2 * Math.PI);
        cr.fill();
        x += 13 * s;
    }

    text(cr, clock, width / 2, cy, {size: 14.5 * s, weight: 700, rgba: white, align: 0.5});

    // Right: GridWell indicator, then the quick settings pill.
    const is = 16 * s;
    let rx = width - 14 * s;
    const status = ['system-shutdown-symbolic.svg', 'battery-level-80-symbolic.svg',
        'audio-volume-high-symbolic.svg', 'network-wireless-signal-excellent-symbolic.svg'];
    const dirs = {
        'system-shutdown-symbolic.svg': 'actions',
    };
    for (const f of status) {
        rx -= is;
        icon(cr, `${dirs[f] ?? 'status'}/${f}`, rx, cy - is / 2, is, white);
        rx -= 9 * s;
    }
    rx -= 14 * s;
    rx -= is;
    icon(cr, `${ROOT}extension/icons/gridwell-symbolic.svg`, rx, cy - is / 2, is, white);
    return h;
}

/** Soft drop shadow behind a window rect. */
export function shadow(cr, x, y, w, h, r, s, alpha = 0.35) {
    const steps = Math.round(14 * s);
    for (let i = steps; i > 0; i--) {
        cr.setSourceRGBA(0, 0, 0, alpha / steps * 0.6);
        roundedRect(cr, x - i * 0.5, y - i * 0.2 + 3 * s, w + i, h + i, r + i * 0.5);
        cr.fill();
    }
}

/**
 * A libadwaita window: rounded corners, header bar (47 logical px), body colour.
 * Returns the content rect.
 */
export function window(cr, x, y, w, h, s, {title, active = false, menu = false, body = null}) {
    const r = 12 * s, hb = Math.round(47 * s);
    shadow(cr, x, y, w, h, r, s, active ? 0.45 : 0.3);
    cr.save();
    roundedRect(cr, x, y, w, h, r);
    cr.clip();
    cr.setSourceRGB(...(body ?? (active ? [1, 1, 1] : [0.98, 0.98, 0.98])));
    cr.paint();
    cr.setSourceRGB(...(active ? [0.922, 0.922, 0.929] : [0.965, 0.965, 0.969]));
    cr.rectangle(x, y, w, hb);
    cr.fill();
    cr.setSourceRGBA(0, 0, 0, 0.08);
    cr.rectangle(x, y + hb - Math.max(1, s), w, Math.max(1, s));
    cr.fill();
    cr.restore();
    // hairline border
    cr.setSourceRGBA(0, 0, 0, 0.12);
    cr.setLineWidth(Math.max(1, s * 0.75));
    roundedRect(cr, x + 0.5, y + 0.5, w - 1, h - 1, r);
    cr.stroke();
    headerDecor(cr, x, x + w, y, hb, s, {title, active, menu});
    return {x, y: y + hb, w, h: h - hb};
}

/** Title, close button and optional menu button on an existing header bar. */
export function headerDecor(cr, x0, x1, top, h, s, {title, active = false, menu = false}) {
    const cy = top + h / 2;
    const fg = [0.13, 0.13, 0.15, active ? 0.92 : 0.45];
    if (title)
        text(cr, title, (x0 + x1) / 2, cy, {size: 14.5 * s, weight: 700, rgba: fg, align: 0.5});

    // Close: 24 px circle with a faint fill, 16 px symbolic ×.
    const cx = x1 - 6 * s - 12 * s - 6 * s;
    cr.setSourceRGBA(0, 0, 0, active ? 0.1 : 0.06);
    cr.arc(cx, cy, 12 * s, 0, 2 * Math.PI);
    cr.fill();
    const a = 4 * s;
    cr.setSourceRGBA(...fg);
    cr.setLineWidth(1.6 * s);
    cr.setLineCap(Cairo.LineCap.ROUND);
    cr.moveTo(cx - a, cy - a); cr.lineTo(cx + a, cy + a);
    cr.moveTo(cx + a, cy - a); cr.lineTo(cx - a, cy + a);
    cr.stroke();

    if (menu) {
        const is = 16 * s;
        icon(cr, 'actions/open-menu-symbolic.svg', cx - 12 * s - 20 * s - is, cy - is / 2, is, fg);
    }
}

// The GridWell pixel pointer (classic arrow, 1 = black, 2 = white outline).
const ARROW = [
    '2',
    '22',
    '212',
    '2112',
    '21112',
    '211112',
    '2111112',
    '21111112',
    '211111112',
    '2111111112',
    '21111122222',
    '2112112',
    '212 2112',
    '22  2112',
    '2    2112',
    '     2112',
    '      22',
];

/** Pixel pointer with its hot spot at (x, y); `cell` is one pointer pixel. */
export function pixelPointer(cr, x, y, cell) {
    const pad = cell * 0.6;
    ARROW.forEach((row, j) => [...row].forEach((c, i) => {
        if (c === ' ')
            return;
        // white outline drawn a bit larger so the outline reads at any size
        cr.setSourceRGB(1, 1, 1);
        cr.rectangle(x + i * cell - pad / 2, y + j * cell - pad / 2, cell + pad, cell + pad);
        cr.fill();
    }));
    ARROW.forEach((row, j) => [...row].forEach((c, i) => {
        if (c !== '1')
            return;
        cr.setSourceRGB(0, 0, 0);
        cr.rectangle(x + i * cell, y + j * cell, cell, cell);
        cr.fill();
    }));
}
