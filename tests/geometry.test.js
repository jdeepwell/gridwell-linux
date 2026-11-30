// SPDX-License-Identifier: GPL-2.0-or-later
//
// Unit tests for extension/lib/geometry.js. Run: gjs -m tests/geometry.test.js

import {test, eq, ok, run} from './harness.js';
import * as G from '../extension/lib/geometry.js';

const {Edges, MOVE, SnapMode, EdgeZoneKind} = G;
const R = (x, y, width, height) => ({x, y, width, height});
const P = (x, y) => ({x, y});

// ---------------------------------------------------------------- round

test('round: half away from zero like Swift .rounded()', () => {
    eq(G.round(0.5), 1);
    eq(G.round(-0.5), -1);
    eq(G.round(2.5), 3);
    eq(G.round(-2.5), -3);
    eq(G.round(1.4), 1);
    eq(G.round(-1.6), -2);
});

// ---------------------------------------------------------------- dragZone

const win = R(100, 100, 1000, 800);

test('dragZone: centre is move', () => {
    eq(G.dragZone(P(600, 500), win, 0.25, 40), MOVE);
});

test('dragZone: 25 % border on a large window', () => {
    // hBorder = 250, vBorder = 200
    eq(G.dragZone(P(100 + 249, 500), win, 0.25, 40), Edges.LEFT);
    eq(G.dragZone(P(100 + 250, 500), win, 0.25, 40), MOVE, 'exactly at border is move');
    eq(G.dragZone(P(1100 - 249, 500), win, 0.25, 40), Edges.RIGHT);
    eq(G.dragZone(P(600, 100 + 199), win, 0.25, 40), Edges.TOP);
    eq(G.dragZone(P(600, 900 - 199), win, 0.25, 40), Edges.BOTTOM);
});

test('dragZone: corners resize both edges', () => {
    eq(G.dragZone(P(105, 105), win, 0.25, 40), Edges.LEFT | Edges.TOP);
    eq(G.dragZone(P(1095, 895), win, 0.25, 40), Edges.RIGHT | Edges.BOTTOM);
    eq(G.dragZone(P(1095, 105), win, 0.25, 40), Edges.RIGHT | Edges.TOP);
    eq(G.dragZone(P(105, 895), win, 0.25, 40), Edges.LEFT | Edges.BOTTOM);
});

test('dragZone: min pixels win over percentage on small windows', () => {
    const small = R(0, 0, 120, 1000); // 25 % = 30 < 40 → 40; 40 % = 48 ≥ 40
    eq(G.dragZone(P(39, 500), small, 0.25, 40), Edges.LEFT);
    eq(G.dragZone(P(40, 500), small, 0.25, 40), MOVE);
});

test('dragZone: border clamped to 40 % so a move zone always remains', () => {
    const tiny = R(0, 0, 100, 100); // min px 300 → clamped to 40
    eq(G.dragZone(P(39, 50), tiny, 0.25, 300), Edges.LEFT);
    eq(G.dragZone(P(50, 50), tiny, 0.25, 300), MOVE, 'centre stays move');
    eq(G.dragZone(P(40, 40), tiny, 0.5, 300), MOVE, '50 % is clamped as well');
    eq(G.dragZone(P(61, 50), tiny, 0.25, 300), Edges.RIGHT);
});

// ---------------------------------------------------------------- candidateFrame

const start = R(200, 200, 600, 400);

test('candidateFrame: move offsets the frame', () => {
    eq(G.candidateFrame(start, P(-50, 30), MOVE), R(150, 230, 600, 400));
});

test('candidateFrame: right/bottom resize', () => {
    eq(G.candidateFrame(start, P(100, 50), Edges.RIGHT | Edges.BOTTOM), R(200, 200, 700, 450));
});

test('candidateFrame: right/bottom resize floors at 100', () => {
    eq(G.candidateFrame(start, P(-1000, -1000), Edges.RIGHT | Edges.BOTTOM), R(200, 200, 100, 100));
});

test('candidateFrame: left/top resize keeps the opposite edge', () => {
    eq(G.candidateFrame(start, P(-100, -50), Edges.LEFT | Edges.TOP), R(100, 150, 700, 450));
    eq(G.candidateFrame(start, P(100, 50), Edges.LEFT | Edges.TOP), R(300, 250, 500, 350));
});

test('candidateFrame: left/top resize at minimum pins the opposite edge', () => {
    // right edge 800, bottom edge 600 stay fixed
    eq(G.candidateFrame(start, P(550, 350), Edges.LEFT | Edges.TOP), R(700, 500, 100, 100));
    eq(G.candidateFrame(start, P(500, 300), Edges.LEFT | Edges.TOP), R(700, 500, 100, 100),
        'exactly 100 wide/high');
});

test('candidateFrame: does not mutate the start frame', () => {
    const s = R(1, 2, 300, 400);
    G.candidateFrame(s, P(10, 10), Edges.LEFT);
    eq(s, R(1, 2, 300, 400));
});

// ---------------------------------------------------------------- nearest

test('nearest: empty → null, ties go to the first candidate', () => {
    eq(G.nearest(5, []), null);
    eq(G.nearest(5, [0, 10]), {value: 0, dist: 5});
    eq(G.nearest(5, [10, 0]), {value: 10, dist: 5});
    eq(G.nearest(7, [0, 10, 6]), {value: 6, dist: 1});
});

// ---------------------------------------------------------------- grid cell

// Work area below a 32 px top bar on a 1920×1080 monitor: 1920×1048.
const wa3 = R(0, 0, 1800, 900); // 3×3 grid → 600×300 cells

test('grid cell: top half of a row → one row', () => {
    eq(G.snapToGridCell(wa3, 3, 3, P(700, 100)), R(600, 0, 600, 300));
});

test('grid cell: bottom half with a row below → two rows', () => {
    eq(G.snapToGridCell(wa3, 3, 3, P(700, 150)), R(600, 0, 600, 600), 'exactly half');
    eq(G.snapToGridCell(wa3, 3, 3, P(700, 450)), R(600, 300, 600, 600));
});

test('grid cell: last row bottom half has no row below → one row', () => {
    const wa2 = R(0, 0, 1800, 900); // 2 rows of 450
    eq(G.snapToGridCell(wa2, 3, 2, P(100, 800)), R(0, 450, 600, 450));
});

test('grid cell: full height near the bottom with more than 2 rows', () => {
    // bottom 25 % of a 300 px row = 75 px → y > 825
    eq(G.snapToGridCell(wa3, 3, 3, P(1300, 826)), R(1200, 0, 600, 900));
    eq(G.snapToGridCell(wa3, 3, 3, P(1300, 825)), R(1200, 600, 600, 300), 'distance 75 is not < 75');
});

test('grid cell: no full height with 2 rows', () => {
    const wa2 = R(0, 0, 1800, 900);
    eq(G.snapToGridCell(wa2, 3, 2, P(100, 899)), R(0, 450, 600, 450));
});

test('grid cell: single row is always full height', () => {
    eq(G.snapToGridCell(R(0, 32, 1920, 1048), 4, 1, P(500, 1000)), R(480, 32, 480, 1048));
});

test('grid cell: pointer outside the work area is clamped (top bar)', () => {
    const wa = R(0, 32, 1800, 900);
    eq(G.snapToGridCell(wa, 3, 3, P(100, 10)), R(0, 32, 600, 300));
    eq(G.snapToGridCell(wa, 3, 3, P(5000, 100)), R(1200, 32, 600, 300), 'beyond right edge');
});

test('grid cell: offset monitor', () => {
    const wa = R(1920, 0, 2560, 1440); // 4×2 → 640×720
    eq(G.snapToGridCell(wa, 4, 2, P(1920 + 700, 100)), R(2560, 0, 640, 720));
});

// ---------------------------------------------------------------- snap

const mon1 = {rect: R(0, 0, 1920, 1080), workArea: R(0, 32, 1920, 1048), columns: 4, rows: 2};
const mon2 = {rect: R(1920, 0, 2560, 1440), workArea: R(1920, 32, 2560, 1408), columns: 6, rows: 1};
const monitors = [mon1, mon2];

test('snap: NONE returns the candidate', () => {
    const c = R(13, 17, 500, 400);
    eq(G.snap({candidate: c, zone: MOVE, monitors, snapMode: SnapMode.NONE, pointer: P(100, 100)}), c);
});

test('snap: pointer outside all monitors returns the candidate', () => {
    const c = R(13, 17, 500, 400);
    eq(G.snap({candidate: c, zone: MOVE, monitors, snapMode: SnapMode.GRID, pointer: P(-5, -5)}), c);
});

test('snap: GRID move uses the monitor under the pointer, not the window', () => {
    // Candidate mostly on monitor 1, pointer on monitor 2.
    const c = R(1000, 100, 1000, 500);
    const r = G.snap({candidate: c, zone: MOVE, monitors, snapMode: SnapMode.GRID, pointer: P(1930, 300)});
    eq(r, R(1920, 32, 2560 / 6, 1408));
});

test('snap: GRID resize snaps only the dragged edges to grid lines', () => {
    // mon1 grid: x lines 0,480,960,1440,1920; y lines 32,556,1080
    const c = R(100, 100, 900, 500); // right = 1000 → 960; bottom = 600 → 556
    eq(G.snap({candidate: c, zone: Edges.RIGHT | Edges.BOTTOM, monitors,
        snapMode: SnapMode.GRID, pointer: P(1000, 600)}), R(100, 100, 860, 456));
    eq(G.snap({candidate: c, zone: Edges.LEFT, monitors,
        snapMode: SnapMode.GRID, pointer: P(100, 300)}), R(0, 100, 1000, 500));
});

test('snap: resize never snaps below the minimum size', () => {
    // left edge 900 would snap to 960 → width 40 < 100 → unchanged
    const c = R(900, 100, 140, 500);
    eq(G.snap({candidate: c, zone: Edges.LEFT, monitors,
        snapMode: SnapMode.GRID, pointer: P(900, 300)}), c);
});

test('snap: WINDOWS move snaps the nearer edge, keeps the size', () => {
    const other = R(500, 200, 400, 300); // x 500/900, y 200/500
    // x lines 500, 900, 0, 1920, 1920, 4480: left 905 → 900 (5) beats right 1205 → 900 (305).
    // y lines 200, 500, 32, 1080, 32, 1440: top 503 → 500 (3) beats bottom 703 → 500 (203).
    const c = R(905, 503, 300, 200);
    const r = G.snap({candidate: c, otherWindows: [other], zone: MOVE, monitors,
        snapMode: SnapMode.WINDOWS, pointer: P(1000, 600)});
    eq(r, R(900, 500, 300, 200));
});

test('snap: WINDOWS move snaps the right edge when it is nearer', () => {
    const other = R(500, 200, 400, 300);
    const c = R(197, 600, 300, 200); // left 197 (dist 197 to 0), right 497 (dist 3 to 500)
    const r = G.snap({candidate: c, otherWindows: [other], zone: MOVE, monitors,
        snapMode: SnapMode.WINDOWS, pointer: P(300, 700)});
    eq(r.x, 200);
    eq(r.width, 300);
});

test('snap: WINDOWS move tie goes to left/top', () => {
    // xs: 0, 1000, 1920, 1920, 4480. left 10 → 0 (10), right 990 → 1000 (10): tie → left.
    const other = R(1000, 2000, 10, 10); // y lines far away
    const c = R(10, 300, 980, 200);
    const r = G.snap({candidate: c, otherWindows: [other], zone: MOVE, monitors,
        snapMode: SnapMode.WINDOWS, pointer: P(500, 400)});
    eq(r.x, 0);
    // ys: 2000, 2010, 32, 1080, 32, 1440. top 300 → 32 (268); bottom 500 → 32 (468) → top
    eq(r.y, 32);
});

test('snap: WINDOWS uses the work area edges of every monitor', () => {
    const c = R(1500, 40, 300, 200); // top 40 → 32 (work area top, not 0)
    const r = G.snap({candidate: c, zone: MOVE, monitors,
        snapMode: SnapMode.WINDOWS, pointer: P(1600, 100)});
    eq(r.y, 32);
    eq(r.x, 1620, 'right edge 1800 → 1920');
});

test('snap: WINDOWS resize snaps only the dragged edges', () => {
    const other = R(500, 200, 400, 300);
    const c = R(100, 100, 395, 395); // right 495 → 500, bottom 495 → 500
    eq(G.snap({candidate: c, otherWindows: [other], zone: Edges.RIGHT, monitors,
        snapMode: SnapMode.WINDOWS, pointer: P(495, 300)}), R(100, 100, 400, 395));
    eq(G.snap({candidate: c, otherWindows: [other], zone: Edges.BOTTOM, monitors,
        snapMode: SnapMode.WINDOWS, pointer: P(300, 495)}), R(100, 100, 395, 400));
});

// ---------------------------------------------------------------- edge shrink

const area = R(0, 0, 2000, 1000);

test('edgeZoneWidth rounds', () => {
    eq(G.edgeZoneWidth(area, 5), 100);
    eq(G.edgeZoneWidth(R(0, 0, 1366, 768), 5), 68); // 68.3
    eq(G.edgeZoneWidth(R(0, 0, 1370, 768), 5), 69); // 68.5 → 69
});

test('clampPoint uses maxX − 1 / maxY − 1', () => {
    eq(G.clampPoint(P(5000, 5000), area), P(1999, 999));
    eq(G.clampPoint(P(-10, -10), R(100, 50, 10, 10)), P(100, 50));
    eq(G.clampPoint(P(500, 500), area), P(500, 500));
});

test('edgeZone: depth runs 0 → 1 to the screen edge', () => {
    eq(G.edgeZone(P(1999, 500), area, 100, 40), {kind: EdgeZoneKind.SHRINK, depth: 1});
    eq(G.edgeZone(P(0, 500), area, 100, 40), {kind: EdgeZoneKind.SHRINK, depth: 1});
    eq(G.edgeZone(P(50, 500), area, 100, 40), {kind: EdgeZoneKind.SHRINK, depth: 0.5});
    eq(G.edgeZone(P(99, 500), area, 100, 40), {kind: EdgeZoneKind.SHRINK, depth: 0.01});
    eq(G.edgeZone(P(100, 500), area, 100, 40), {kind: EdgeZoneKind.NONE});
    eq(G.edgeZone(P(1999 - 25, 500), area, 100, 40), {kind: EdgeZoneKind.SHRINK, depth: 0.75});
});

test('edgeZone: bottom band, corners belong to the side zones', () => {
    eq(G.edgeZone(P(1000, 999), area, 100, 40), {kind: EdgeZoneKind.MINIMIZE});
    eq(G.edgeZone(P(1000, 999 - 39), area, 100, 40), {kind: EdgeZoneKind.MINIMIZE});
    eq(G.edgeZone(P(1000, 999 - 40), area, 100, 40), {kind: EdgeZoneKind.NONE});
    eq(G.edgeZone(P(10, 999), area, 100, 40).kind, EdgeZoneKind.SHRINK);
});

test('edgeZone: zero sizes disable the zones', () => {
    eq(G.edgeZone(P(0, 999), area, 0, 0), {kind: EdgeZoneKind.NONE});
    eq(G.edgeZone(P(0, 999), area, 0, 40), {kind: EdgeZoneKind.MINIMIZE});
});

test('minimizeZoneRect lies between the side zones', () => {
    eq(G.minimizeZoneRect(R(100, 32, 2000, 1000), 100, 40), R(200, 992, 1800, 40));
    eq(G.minimizeZoneRect(R(0, 0, 150, 100), 100, 40), R(100, 60, 0, 40), 'width floors at 0');
});

test('shrunkSize: t = 0 is full size, t = 1 is the minimum width', () => {
    const full = {width: 1600, height: 1000};
    const floor = {width: 100, height: 100};
    eq(G.shrunkSize(full, 0, 400, floor), full);
    eq(G.shrunkSize(full, 1, 400, floor), {width: 400, height: 250});
    eq(G.shrunkSize(full, 0.5, 400, floor), {width: 1000, height: 625});
    eq(G.shrunkSize(full, 7, 400, floor), {width: 400, height: 250}, 't clamped to 1');
    eq(G.shrunkSize(full, -1, 400, floor), full, 't clamped to 0');
});

test('shrunkSize: floor raises the minimum when the height would drop below it', () => {
    // wide, short window: 400 / 2000 = 0.2 → height 60 < 100 → scale = 100/300
    const r = G.shrunkSize({width: 2000, height: 300}, 1, 400, {width: 100, height: 100});
    eq(r, {width: G.round(2000 / 3), height: 100});
});

test('shrunkSize: never grows a window smaller than the minimum', () => {
    eq(G.shrunkSize({width: 300, height: 200}, 1, 400, {width: 100, height: 100}),
        {width: 300, height: 200});
});

test('shrunkSize: empty size is returned unchanged', () => {
    eq(G.shrunkSize({width: 0, height: 100}, 1, 400, {width: 100, height: 100}), {width: 0, height: 100});
});

test('keepHorizontallyInside', () => {
    eq(G.keepHorizontallyInside(R(1900, 10, 300, 200), area), R(1700, 10, 300, 200));
    eq(G.keepHorizontallyInside(R(-50, 10, 300, 200), area), R(0, 10, 300, 200));
    eq(G.keepHorizontallyInside(R(-50, 10, 3000, 200), area), R(0, 10, 3000, 200), 'wider → left aligned');
    eq(G.keepHorizontallyInside(R(500, 10, 300, 200), area), R(500, 10, 300, 200));
});

test('frameAnchoredAt keeps the grab point under the pointer', () => {
    eq(G.frameAnchoredAt({width: 400, height: 300}, P(1000, 500), P(0.25, 0.5)), R(900, 350, 400, 300));
    eq(G.frameAnchoredAt({width: 401, height: 301}, P(1000, 500), P(0.5, 0.5)), R(800, 350, 401, 301),
        '799.5 → 800, 349.5 → 350');
});

test('containsPoint: max edges exclusive', () => {
    ok(G.containsPoint(R(0, 0, 10, 10), P(0, 0)));
    ok(G.containsPoint(R(0, 0, 10, 10), P(9.9, 9.9)));
    ok(!G.containsPoint(R(0, 0, 10, 10), P(10, 5)));
    eq(G.containingMonitor(monitors, P(1920, 10)), mon2, 'shared edge belongs to the right monitor');
});

// ---------------------------------------------------------------- outer bounds (window snap)

// Two 1920x1080 monitors side by side; the top bar only on the left one.
const LEFT_MON = {rect: R(0, 0, 1920, 1080), workArea: R(0, 32, 1920, 1048), columns: 4, rows: 1};
const RIGHT_MON = {rect: R(1920, 0, 1920, 1080), workArea: R(1920, 0, 1920, 1080), columns: 4, rows: 1};
const TWO = [LEFT_MON, RIGHT_MON];

test('outerBounds: one monitor is its work area', () => {
    eq(G.outerBounds([LEFT_MON], LEFT_MON), {minX: 0, maxX: 1920, minY: 32, maxY: 1080});
});

test('outerBounds: a shared monitor border is not a bound', () => {
    eq(G.outerBounds(TWO, LEFT_MON), {minX: 0, maxX: 3840, minY: 32, maxY: 1080});
    eq(G.outerBounds(TWO, RIGHT_MON), {minX: 0, maxX: 3840, minY: 0, maxY: 1080});
});

test('outerBounds: a monitor that only touches at a corner is not a neighbour', () => {
    const diag = {rect: R(1920, 1080, 1920, 1080), workArea: R(1920, 1080, 1920, 1080), columns: 4, rows: 1};
    eq(G.outerBounds([LEFT_MON, diag], LEFT_MON), {minX: 0, maxX: 1920, minY: 32, maxY: 1080});
});

test('window snap move: right edge does not snap to a window edge that pushes it off the left screen edge', () => {
    // Window B at x=600; a 800 px window dragged to x=-250 (right edge 550, 50 px from 600).
    // Unbounded, the right edge would snap to 600 (x=-200). Bounded, the left edge snaps to 0.
    const r = G.snap({candidate: R(-250, 300, 800, 500), otherWindows: [R(600, 100, 400, 400)],
        zone: MOVE, monitors: [LEFT_MON], snapMode: SnapMode.WINDOWS, pointer: P(100, 400)});
    eq(r.x, 0);
});

test('window snap move: never off the right or bottom outer edge', () => {
    const r = G.snap({candidate: R(1700, 900, 800, 500), otherWindows: [R(2100, 1200, 100, 100)],
        zone: MOVE, monitors: [LEFT_MON], snapMode: SnapMode.WINDOWS, pointer: P(1900, 1000)});
    eq(r, R(1120, 580, 800, 500));
});

test('window snap move: may straddle the border between two monitors', () => {
    const r = G.snap({candidate: R(1700, 300, 400, 300), otherWindows: [],
        zone: MOVE, monitors: TWO, snapMode: SnapMode.WINDOWS, pointer: P(1900, 400)});
    eq(r.x, 1520, 'right edge snaps to the shared border (nearest line, inside bounds)');
    const s = G.snap({candidate: R(1800, 300, 400, 300), otherWindows: [],
        zone: MOVE, monitors: TWO, snapMode: SnapMode.WINDOWS, pointer: P(1900, 400)});
    eq(s.x, 1920, 'left edge snaps to the shared border');
});

test('window snap resize: a dragged edge does not snap past the outer edge', () => {
    const r = G.snap({candidate: R(1000, 300, 900, 400), otherWindows: [R(1950, 0, 100, 100)],
        zone: Edges.RIGHT, monitors: [LEFT_MON], snapMode: SnapMode.WINDOWS, pointer: P(1890, 400)});
    eq(r.width, 920, 'right edge to the screen edge (1920), not to 1950');
});

test('window snap move: a frame larger than the bounds stays unsnapped on that axis', () => {
    const r = G.snap({candidate: R(-100, 300, 2500, 400), otherWindows: [],
        zone: MOVE, monitors: [LEFT_MON], snapMode: SnapMode.WINDOWS, pointer: P(500, 400)});
    eq(r.x, -100);
    eq(r.y, 32, 'the other axis still snaps');
});

// ---------------------------------------------------------------- edge shrink step

const WA = R(0, 32, 1920, 1048);   // work area under a 32 px top bar
const SHRINK_ARGS = {
    area: WA, fullSize: {width: 1000, height: 600}, grabFraction: P(0.5, 0.1),
    zonePercent: 5, bottomHeight: 40, minWidth: 400, floorSize: {width: 100, height: 100},
};

test('edgeZoneRects: side zones full height, bottom zone between them', () => {
    const z = G.edgeZoneRects(WA, 5, 40);
    eq(z.left, R(0, 32, 96, 1048));
    eq(z.right, R(1824, 32, 96, 1048));
    eq(z.bottom, R(96, 1040, 1728, 40));
});

test('edgeShrinkStep: outside the zones the window keeps its full size at the grab point', () => {
    const r = G.edgeShrinkStep({...SHRINK_ARGS, pointer: P(960, 500)});
    eq(r.size, {width: 1000, height: 600});
    eq(r.frame, R(460, 440, 1000, 600));
    eq(r.minimizeRect, null);
});

test('edgeShrinkStep: at the screen edge the window is at the minimum width, kept inside', () => {
    const r = G.edgeShrinkStep({...SHRINK_ARGS, pointer: P(-50, 500)});   // pointer beyond the edge
    eq(r.size, {width: 400, height: 240});
    eq(r.frame.x, 0, 'left edge kept inside the area');
    eq(r.frame.width, 400);
});

test('edgeShrinkStep: halfway into the zone is halfway between full and minimum', () => {
    const r = G.edgeShrinkStep({...SHRINK_ARGS, pointer: P(1920 - 1 - 48, 500)});
    eq(r.size, {width: 700, height: 420});
});

test('edgeShrinkStep: the pointer on the next monitor counts as the locked edge', () => {
    const r = G.edgeShrinkStep({...SHRINK_ARGS, pointer: P(2500, 500)});
    eq(r.size.width, 400);
    eq(r.frame.x + r.frame.width, 1920);
});

test('edgeShrinkStep: bottom zone shows the strip and keeps the size', () => {
    const r = G.edgeShrinkStep({...SHRINK_ARGS, pointer: P(960, 1075)});
    eq(r.size, {width: 1000, height: 600});
    eq(r.minimizeRect, R(96, 1040, 1728, 40));
});

test('edgeShrinkStep: bottom corner belongs to the side zone (shrink, no strip)', () => {
    const r = G.edgeShrinkStep({...SHRINK_ARGS, pointer: P(10, 1075)});
    eq(r.minimizeRect, null);
    ok(r.size.width < 1000);
});

test('edgeShrinkStep: fixed-size and non-minimizable windows', () => {
    eq(G.edgeShrinkStep({...SHRINK_ARGS, pointer: P(0, 500), canResize: false}).size,
        {width: 1000, height: 600});
    eq(G.edgeShrinkStep({...SHRINK_ARGS, pointer: P(960, 1075), canMinimize: false}).minimizeRect, null);
});

// ---------------------------------------------------------------- roundEdges

test('roundEdges: adjacent fractional grid cells share edges (no gap, no overlap)', () => {
    const area = R(0, 32, 2560, 1408);
    const cells = [0, 1, 2].map(c => G.roundEdges(G.snapToGridCell(area, 3, 1, P(c * 853.34 + 10, 500))));
    eq(cells[0].x + cells[0].width, cells[1].x, 'cell 0 → 1');
    eq(cells[1].x + cells[1].width, cells[2].x, 'cell 1 → 2');
    eq(cells[2].x + cells[2].width, 2560, 'last cell ends at the area edge');
});

test('roundEdges: an integer size is kept for fractional and negative origins', () => {
    for (const x of [10.5, -0.5, -10.5, -1920.5, 3.2, -3.7])
        eq(G.roundEdges(R(x, x, 800, 600)).width, 800, `x=${x}`);
    eq(G.roundEdges(R(-0.5, -0.5, 800, 600)).height, 600);
});

test('roundEdges: integers pass unchanged', () => {
    eq(G.roundEdges(R(-1920, 0, 1920, 1080)), R(-1920, 0, 1920, 1080));
});

run('geometry');
