// SPDX-License-Identifier: GPL-2.0-or-later
//
// assets/hero.png: the macOS hero image (GridWell.macOS/Assets/hero image.png, read
// only) turned GNOME: traffic lights removed, libadwaita header bar decorations,
// a GNOME top bar.
//
//   gjs -m assets/src/hero.js

import Cairo from 'cairo';
import * as G from './gnome.js';

const SRC = `${G.ROOT}GridWell.macOS/Assets/hero image.png`;
const OUT = `${G.ROOT}assets/hero.png`;
const S = 1.34; // the windows in the source are drawn at about 1.34× GNOME size

const img = Cairo.ImageSurface.createFromPNG(SRC);
const cr = new Cairo.Context(img);

// x0/x1: window edges, top/bot: header bar rows (measured in the source image)
const windows = [
    {x0: 122, x1: 1016, top: 179, bot: 242, title: 'Home'},
    {x0: 648, x1: 2039, top: 357, bot: 420, title: 'Untitled Document 1', active: true, menu: true},
    {x0: 1901, x1: 2632, top: 95, bot: 158, title: 'Calendar'},
];

// Draw back to front: left, right, then the front window (it overlaps both).
for (const w of [windows[0], windows[2], windows[1]]) {
    // Cover the traffic lights with a clean piece of the same header bar.
    const dx = w.x0 + 16, width = 200, from = w.x0 + 360, h = w.bot - w.top - 4;
    const patch = new Cairo.ImageSurface(Cairo.Format.ARGB32, width, h);
    const pc = new Cairo.Context(patch);
    pc.setSourceSurface(img, -from, -(w.top + 2));
    pc.paint();
    pc.$dispose();
    cr.setSourceSurface(patch, dx, w.top + 2);
    cr.rectangle(dx, w.top + 2, width, h);
    cr.fill();

    G.headerDecor(cr, w.x0, w.x1, w.top, w.bot - w.top, S, w);
}

G.topBar(cr, img.getWidth(), S);

cr.$dispose();
img.writeToPNG(OUT);
print(`wrote ${OUT}`);
