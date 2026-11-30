// SPDX-License-Identifier: GPL-2.0-or-later
//
// assets/screenshot.png: illustration for extensions.gnome.org. A GNOME desktop
// with a 4 × 2 GridWell grid, windows snapped to it, and one window being resized
// at its bottom edge.
//
//   gjs -m assets/src/screenshot.js

import Cairo from 'cairo';
import * as G from './gnome.js';

const OUT = `${G.ROOT}assets/screenshot.png`;
const W = 1920, H = 1080, S = 1.25;
const COLS = 4, ROWS = 2;

const img = new Cairo.ImageSurface(Cairo.Format.RGB24, W, H);
const cr = new Cairo.Context(img);

// Wallpaper: the GridWell blue
const bg = new Cairo.LinearGradient(0, 0, 0, H);
bg.addColorStopRGB(0, 0.255, 0.447, 0.596);
bg.addColorStopRGB(1, 0.231, 0.408, 0.549);
cr.setSource(bg);
cr.paint();

const top = Math.round(32 * S);
const area = {x: 0, y: top, w: W, h: H - top};
const cw = area.w / COLS, rh = area.h / ROWS;

// Fine lines (texture, as in the hero image), then the GridWell grid in yellow
cr.setSourceRGBA(0.1, 0.2, 0.3, 0.55);
cr.setLineWidth(1.5);
for (let i = 1; i < COLS * 2; i++) {
    cr.moveTo(Math.round(i * cw / 2) + 0.5, top);
    cr.lineTo(Math.round(i * cw / 2) + 0.5, H);
}
for (let j = 1; j < ROWS * 3; j++) {
    cr.moveTo(0, Math.round(top + j * rh / 3) + 0.5);
    cr.lineTo(W, Math.round(top + j * rh / 3) + 0.5);
}
cr.stroke();
cr.setSourceRGB(0.83, 0.71, 0.36);
cr.setLineWidth(4);
for (let i = 1; i < COLS; i++) {
    cr.moveTo(i * cw, top);
    cr.lineTo(i * cw, H);
}
for (let j = 1; j < ROWS; j++) {
    cr.moveTo(0, top + j * rh);
    cr.lineTo(W, top + j * rh);
}
cr.stroke();

const gap = 6; // small gap so the snapped windows stay readable as separate windows
const cell = (c, r, nc, nr) => [c * cw + gap, top + r * rh + gap, nc * cw - 2 * gap, nr * rh - 2 * gap];

G.window(cr, ...cell(0, 0, 1, 2), S, {title: 'Home'});
G.window(cr, ...cell(3, 0, 1, 1), S, {title: 'Calendar'});
G.window(cr, ...cell(3, 1, 1, 1), S, {title: 'Terminal'});

// The window being resized, already snapped to cells 2–3 of the top row
const [fx, fy, fw, fh] = cell(1, 0, 2, 1);
const content = G.window(cr, fx, fy, fw, fh, S,
    {title: 'Untitled Document 1', active: true, menu: true});
const lines = [
    ['Super + drag in the middle', 'move'],
    ['Super + drag near an edge', 'resize'],
    ['', ''],
    ['while dragging, hold', ''],
    ['  Ctrl', 'snap to the grid'],
    ['  Shift', 'snap to other windows'],
    ['  Alt', 'snap to the same app'],
];
const mono = {size: 22, family: 'Red Hat Mono', rgba: [0.2, 0.2, 0.24, 1]};
lines.forEach(([a, b], i) => {
    const y = content.y + 40 + i * 36;
    G.text(cr, a, content.x + 36, y, mono);
    G.text(cr, b, content.x + 36 + 400, y, {...mono, weight: 700});
});

// The pointer near the bottom edge, and an arrow for the drag downwards
const hot = [Math.round(fx + fw * 0.7), Math.round(fy + fh - 52)];
const ax = hot[0] + 18, ay = fy + fh + 18, len = 70;
cr.save();
cr.setLineCap(Cairo.LineCap.ROUND);
cr.setLineJoin(Cairo.LineJoin.ROUND);
for (const [rgba, lw] of [[[0, 0, 0, 0.35], 13], [[0.96, 0.75, 0.13, 1], 7]]) {
    cr.setSourceRGBA(...rgba);
    cr.setLineWidth(lw);
    cr.moveTo(ax, ay);
    cr.lineTo(ax, ay + len);
    cr.moveTo(ax - 20, ay + len - 20);
    cr.lineTo(ax, ay + len);
    cr.lineTo(ax + 20, ay + len - 20);
    cr.stroke();
}
cr.restore();

G.pixelPointer(cr, ...hot, 4);

// Caption in the empty grid cells
const capX = 1 * cw + cw, capY = top + rh + rh * 0.62;
cr.setSourceRGBA(0.05, 0.1, 0.16, 0.55);
G.roundedRect(cr, capX - 440, capY - 92, 880, 184, 26);
cr.fill();
G.text(cr, 'Resize from anywhere near an edge', capX, capY - 34,
    {size: 44, weight: 800, family: 'Red Hat Display', rgba: [1, 1, 1, 1], align: 0.5});
G.text(cr, 'Hold Super and drag. Snap to your grid or to other windows.', capX, capY + 30,
    {size: 24, weight: 500, family: 'Red Hat Display', rgba: [1, 1, 1, 0.85], align: 0.5});

G.topBar(cr, W, S);

cr.$dispose();
img.writeToPNG(OUT);
print(`wrote ${OUT}`);
