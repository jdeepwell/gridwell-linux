// SPDX-License-Identifier: GPL-2.0-or-later
//
// GridWell geometry: drag zones, candidate frames, snapping and edge shrink.
// 1:1 port of GridWell.macOS/Gridwell/GridSnapper.swift.
//
// This module must stay free of gi:// and shell imports so it can be unit-tested
// with plain `gjs -m tests/geometry.test.js`.
//
// Conventions (same as CoreGraphics in the macOS app):
//   - Global logical stage coordinates, origin top-left, Y pointing down.
//   - Rect  = {x, y, width, height}   (same field names as Mtk.Rectangle)
//   - Point = {x, y}
//   - Size  = {width, height}
//   - Values are floats. Rounding to integer pixels for move_resize_frame is the
//     caller's job, except where the Swift code rounds itself (marked below).

// MARK: - Drag zone

/** Resize edge bits. A zone of 0 (no edges) means "move". */
export const Edges = Object.freeze({
    LEFT: 1 << 0,
    RIGHT: 1 << 1,
    TOP: 1 << 2,
    BOTTOM: 1 << 3,
});

/** The move zone. */
export const MOVE = 0;

/** Snap modes. Selected by the caller from the held modifiers. */
export const SnapMode = Object.freeze({
    NONE: 'none',
    WINDOWS: 'windows',
    GRID: 'grid',
});

/** Edge zone kinds returned by `edgeZone`. */
export const EdgeZoneKind = Object.freeze({
    NONE: 'none',
    SHRINK: 'shrink',
    MINIMIZE: 'minimize',
});

/** Minimum allowed window dimension after resize. */
export const MIN_WINDOW_SIZE = Object.freeze({width: 100, height: 100});

/** The move zone never shrinks below this fraction of a dimension on each side. */
const MAX_BORDER_FRACTION = 0.4;

// MARK: - Rect helpers

export function maxX(r) {
    return r.x + r.width;
}

export function maxY(r) {
    return r.y + r.height;
}

/** CGRect.contains semantics: min edges inclusive, max edges exclusive. */
export function containsPoint(r, p) {
    return p.x >= r.x && p.x < maxX(r) && p.y >= r.y && p.y < maxY(r);
}

/** Swift `CGFloat.rounded()`: half away from zero (Math.round rounds -0.5 up). */
export function round(v) {
    return v < 0 ? -Math.round(-v) : Math.round(v);
}

/**
 * Rounds a frame to integer pixels for Mutter (not in the Swift code: AppKit
 * accepts fractional frames). The edges are rounded, not the size, so adjacent
 * grid cells with a fractional width share an edge instead of leaving a 1 px gap
 * or overlap. Math.round (floor(v + 0.5)) keeps an integer width unchanged for any x.
 */
export function roundEdges(r) {
    const x = Math.round(r.x);
    const y = Math.round(r.y);
    return {
        x,
        y,
        width: Math.round(r.x + r.width) - x,
        height: Math.round(r.y + r.height) - y,
    };
}

function clampValue(v, lo, hi) {
    return Math.min(Math.max(v, lo), hi);
}

/**
 * Returns the drag zone for a click at `point` inside `windowFrame`:
 * `MOVE` (0) or a bitmask of `Edges`.
 *
 * The effective border per axis = max(dimension × borderFraction, borderMinPixels),
 * clamped to 40 % of the dimension so the move zone never disappears.
 *
 * @param {{x:number,y:number}} point
 * @param {{x:number,y:number,width:number,height:number}} windowFrame
 * @param {number} borderFraction  0…1 (the setting is a percentage: pass percent / 100)
 * @param {number} borderMinPixels
 * @returns {number}
 */
export function dragZone(point, windowFrame, borderFraction, borderMinPixels) {
    const hBorder = Math.min(
        Math.max(windowFrame.width * borderFraction, borderMinPixels),
        windowFrame.width * MAX_BORDER_FRACTION);
    const vBorder = Math.min(
        Math.max(windowFrame.height * borderFraction, borderMinPixels),
        windowFrame.height * MAX_BORDER_FRACTION);

    const distLeft = point.x - windowFrame.x;
    const distRight = maxX(windowFrame) - point.x;
    const distTop = point.y - windowFrame.y;
    const distBottom = maxY(windowFrame) - point.y;

    let edges = 0;
    if (distLeft < hBorder)
        edges |= Edges.LEFT;
    if (distRight < hBorder)
        edges |= Edges.RIGHT;
    if (distTop < vBorder)
        edges |= Edges.TOP;
    if (distBottom < vBorder)
        edges |= Edges.BOTTOM;
    return edges;
}

// MARK: - Candidate frame

/**
 * Computes the unsnapped candidate frame from the drag-start frame and the pointer delta.
 * Resizing enforces MIN_WINDOW_SIZE; the opposite edge stays fixed.
 */
export function candidateFrame(startFrame, delta, zone) {
    if (zone === MOVE) {
        return {
            x: startFrame.x + delta.x,
            y: startFrame.y + delta.y,
            width: startFrame.width,
            height: startFrame.height,
        };
    }

    const r = {...startFrame};

    if (zone & Edges.RIGHT)
        r.width = Math.max(startFrame.width + delta.x, MIN_WINDOW_SIZE.width);

    if (zone & Edges.LEFT) {
        const newMinX = startFrame.x + delta.x;
        const newWidth = maxX(startFrame) - newMinX;
        if (newWidth >= MIN_WINDOW_SIZE.width) {
            r.x = newMinX;
            r.width = newWidth;
        } else {
            r.x = maxX(startFrame) - MIN_WINDOW_SIZE.width;
            r.width = MIN_WINDOW_SIZE.width;
        }
    }

    if (zone & Edges.BOTTOM)
        r.height = Math.max(startFrame.height + delta.y, MIN_WINDOW_SIZE.height);

    if (zone & Edges.TOP) {
        const newMinY = startFrame.y + delta.y;
        const newHeight = maxY(startFrame) - newMinY;
        if (newHeight >= MIN_WINDOW_SIZE.height) {
            r.y = newMinY;
            r.height = newHeight;
        } else {
            r.y = maxY(startFrame) - MIN_WINDOW_SIZE.height;
            r.height = MIN_WINDOW_SIZE.height;
        }
    }

    return r;
}

// MARK: - Snapping

/**
 * A monitor as seen by the geometry code.
 *
 * @typedef {object} MonitorInfo
 * @property {{x:number,y:number,width:number,height:number}} rect      full monitor geometry
 *     (used to find the monitor under the pointer)
 * @property {{x:number,y:number,width:number,height:number}} workArea  work area (grid and
 *     screen-edge snap lines; see "Deliberate deviations" in Description.md)
 * @property {number} columns  grid columns (≥ 1)
 * @property {number} rows     grid rows (≥ 1)
 */

/**
 * Returns the monitor whose full rect contains `point`, or null.
 * The pointer decides, not the window: a tall candidate frame near a monitor edge could
 * otherwise overlap the neighbouring monitor more and snap to the wrong grid.
 *
 * @param {MonitorInfo[]} monitors
 * @param {{x:number,y:number}} point
 * @returns {MonitorInfo|null}
 */
export function containingMonitor(monitors, point) {
    return monitors.find(m => containsPoint(m.rect, point)) ?? null;
}

/**
 * Snaps `candidate` according to `snapMode`:
 *   - NONE    returns the candidate unchanged.
 *   - WINDOWS snaps to the edges of `otherWindows` and of every monitor's work area.
 *             The caller filters `otherWindows` (all windows, or same-app only).
 *   - GRID    resize: dragged edges snap to the grid lines of the monitor under the pointer.
 *             move: the window becomes the grid cell under the pointer (see snapToGridCell).
 * There is no threshold: the nearest line always wins.
 *
 * @param {object} args
 * @param {{x:number,y:number,width:number,height:number}} args.candidate
 * @param {Array<{x:number,y:number,width:number,height:number}>} args.otherWindows  frame rects
 * @param {number} args.zone  MOVE or an Edges bitmask
 * @param {MonitorInfo[]} args.monitors
 * @param {string} args.snapMode  one of SnapMode
 * @param {{x:number,y:number}} args.pointer
 * @returns {{x:number,y:number,width:number,height:number}}
 */
export function snap({candidate, otherWindows = [], zone, monitors, snapMode, pointer}) {
    if (snapMode === SnapMode.NONE)
        return candidate;
    const monitor = containingMonitor(monitors, pointer);
    if (!monitor)
        return candidate;

    if (snapMode === SnapMode.GRID) {
        if (zone === MOVE)
            return snapToGridCell(monitor.workArea, monitor.columns, monitor.rows, pointer);
        return applySnap(candidate,
            gridXLines(monitor.workArea, monitor.columns),
            gridYLines(monitor.workArea, monitor.rows),
            zone, Infinity);
    }

    if (snapMode === SnapMode.WINDOWS) {
        const xs = [];
        const ys = [];
        for (const w of otherWindows) {
            xs.push(w.x, maxX(w));
            ys.push(w.y, maxY(w));
        }
        for (const m of monitors) {
            xs.push(m.workArea.x, maxX(m.workArea));
            ys.push(m.workArea.y, maxY(m.workArea));
        }
        return applySnap(candidate, xs, ys, zone, Infinity, outerBounds(monitors, monitor));
    }

    return candidate;
}

/**
 * The outer screen edges around `monitor`, per axis (Linux addition, see
 * "Deliberate deviations" in Description.md). Starts with the monitor's work area
 * and extends across every edge that another monitor touches, so only the outside
 * of the whole desktop bounds a snap, not the border between two monitors.
 *
 * @param {MonitorInfo[]} monitors
 * @param {MonitorInfo} monitor
 * @returns {{minX:number, maxX:number, minY:number, maxY:number}}
 */
export function outerBounds(monitors, monitor) {
    const overlapsY = (a, b) => a.y < maxY(b) && maxY(a) > b.y;
    const overlapsX = (a, b) => a.x < maxX(b) && maxX(a) > b.x;
    const walk = (step, edge) => {
        let cur = monitor;
        const seen = new Set([cur]);
        for (;;) {
            const next = monitors.find(n => !seen.has(n) && step(n.rect, cur.rect));
            if (!next)
                return edge(cur.workArea);
            seen.add(next);
            cur = next;
        }
    };
    return {
        minX: walk((n, c) => maxX(n) === c.x && overlapsY(n, c), a => a.x),
        maxX: walk((n, c) => n.x === maxX(c) && overlapsY(n, c), a => maxX(a)),
        minY: walk((n, c) => maxY(n) === c.y && overlapsX(n, c), a => a.y),
        maxY: walk((n, c) => n.y === maxY(c) && overlapsX(n, c), a => maxY(a)),
    };
}

export function gridXLines(area, columns) {
    const cellW = area.width / columns;
    const lines = [];
    for (let i = 0; i <= columns; i++)
        lines.push(area.x + i * cellW);
    return lines;
}

export function gridYLines(area, rows) {
    const cellH = area.height / rows;
    const lines = [];
    for (let i = 0; i <= rows; i++)
        lines.push(area.y + i * cellH);
    return lines;
}

/**
 * Returns the nearest value in `candidates` to `value` with its distance, or null.
 * On equal distance the first candidate wins (strict `<`, as in Swift).
 */
export function nearest(value, candidates) {
    if (candidates.length === 0)
        return null;
    let best = candidates[0];
    let bestDist = Math.abs(candidates[0] - value);
    for (let i = 1; i < candidates.length; i++) {
        const d = Math.abs(candidates[i] - value);
        if (d < bestDist) {
            bestDist = d;
            best = candidates[i];
        }
    }
    return {value: best, dist: bestDist};
}

/**
 * Returns the grid cell rect for the pointer position. Width is always one column.
 * Height depends on where the pointer sits within its row:
 *   - top half of the row → 1 row
 *   - bottom half of the row and a row exists below → 2 rows
 *   - within 25 % of a row height from the area's bottom edge, and the grid has more
 *     than 2 rows → full height, y = area top
 */
export function snapToGridCell(area, columns, rows, pointer) {
    const cellW = area.width / columns;
    const cellH = area.height / rows;

    const col = Math.floor((pointer.x - area.x) / cellW);
    const row = Math.floor((pointer.y - area.y) / cellH);
    const clampedCol = clampValue(col, 0, columns - 1);
    const clampedRow = clampValue(row, 0, rows - 1);

    const windowX = area.x + clampedCol * cellW;
    const rowTop = area.y + clampedRow * cellH;

    if (rows > 2 && (maxY(area) - pointer.y) < cellH * 0.25)
        return {x: windowX, y: area.y, width: cellW, height: area.height};

    const posInRow = pointer.y - rowTop;
    const spanTwo = posInRow >= cellH * 0.5 && clampedRow < rows - 1;
    return {x: windowX, y: rowTop, width: cellW, height: spanTwo ? cellH * 2 : cellH};
}

/**
 * Snaps `frame` to the nearest candidate lines.
 *   - move: whichever of left/right (top/bottom) is nearer snaps; ties go to left/top;
 *     the size is kept.
 *   - resize: only the dragged edges snap, and never below MIN_WINDOW_SIZE.
 *   - `bounds` (optional, Linux addition): lines that would put any part of the
 *     snapped frame outside the bounds are skipped. When no line is left on an axis
 *     (a frame larger than the bounds), that axis stays unsnapped.
 */
export function applySnap(frame, xCandidates, yCandidates, zone, threshold = Infinity, bounds = null) {
    const r = {...frame};
    const w = frame.width;
    const h = frame.height;
    const b = bounds ?? {minX: -Infinity, maxX: Infinity, minY: -Infinity, maxY: Infinity};
    const within = (lines, min, max) => lines.filter(v => v >= min && v <= max);
    // Move: each edge gets the lines that keep the whole frame inside.
    // Resize: the dragged edge must stay inside.
    const move = zone === MOVE;
    const xLeft = within(xCandidates, b.minX, move ? b.maxX - w : b.maxX);
    const xRight = within(xCandidates, move ? b.minX + w : b.minX, b.maxX);
    const yTop = within(yCandidates, b.minY, move ? b.maxY - h : b.maxY);
    const yBottom = within(yCandidates, move ? b.minY + h : b.minY, b.maxY);

    // X axis
    if (zone === MOVE) {
        const snapLeft = nearest(frame.x, xLeft);
        const snapRight = nearest(maxX(frame), xRight);
        const leftDist = snapLeft?.dist ?? Infinity;
        const rightDist = snapRight?.dist ?? Infinity;
        if (leftDist <= rightDist && snapLeft && snapLeft.dist < threshold)
            r.x = snapLeft.value;
        else if (snapRight && snapRight.dist < threshold)
            r.x = snapRight.value - frame.width;
    } else {
        if (zone & Edges.LEFT) {
            const s = nearest(frame.x, xLeft);
            if (s && s.dist < threshold) {
                const newWidth = maxX(frame) - s.value;
                if (newWidth >= MIN_WINDOW_SIZE.width) {
                    r.x = s.value;
                    r.width = newWidth;
                }
            }
        }
        if (zone & Edges.RIGHT) {
            const s = nearest(maxX(frame), xRight);
            if (s && s.dist < threshold) {
                const newWidth = s.value - frame.x;
                if (newWidth >= MIN_WINDOW_SIZE.width)
                    r.width = newWidth;
            }
        }
    }

    // Y axis
    if (zone === MOVE) {
        const snapTop = nearest(frame.y, yTop);
        const snapBottom = nearest(maxY(frame), yBottom);
        const topDist = snapTop?.dist ?? Infinity;
        const bottomDist = snapBottom?.dist ?? Infinity;
        if (topDist <= bottomDist && snapTop && snapTop.dist < threshold)
            r.y = snapTop.value;
        else if (snapBottom && snapBottom.dist < threshold)
            r.y = snapBottom.value - frame.height;
    } else {
        if (zone & Edges.TOP) {
            const s = nearest(frame.y, yTop);
            if (s && s.dist < threshold) {
                const newHeight = maxY(frame) - s.value;
                if (newHeight >= MIN_WINDOW_SIZE.height) {
                    r.y = s.value;
                    r.height = newHeight;
                }
            }
        }
        if (zone & Edges.BOTTOM) {
            const s = nearest(maxY(frame), yBottom);
            if (s && s.dist < threshold) {
                const newHeight = s.value - frame.y;
                if (newHeight >= MIN_WINDOW_SIZE.height)
                    r.height = newHeight;
            }
        }
    }

    return r;
}

// MARK: - Edge shrink

/** Width of the left/right edge zones for a percentage of the area width (rounded). */
export function edgeZoneWidth(area, percent) {
    return round(area.width * percent / 100);
}

/**
 * Clamps `point` into `area`. The last addressable pixel is maxX − 1 / maxY − 1, so a
 * pointer pushed against the edge always reaches the full depth of a zone.
 */
export function clampPoint(point, area) {
    return {
        x: Math.min(Math.max(point.x, area.x), maxX(area) - 1),
        y: Math.min(Math.max(point.y, area.y), maxY(area) - 1),
    };
}

/**
 * Returns the edge zone for a `point` already clamped to `area`:
 *   {kind: SHRINK, depth}  depth 0 (outer border of the zone) … 1 (screen edge)
 *   {kind: MINIMIZE}       bottom band between the side zones
 *   {kind: NONE}
 * The side zones span the full height, so the bottom corners belong to them.
 */
export function edgeZone(point, area, zoneWidth, bottomHeight) {
    const distLeft = point.x - area.x;
    const distRight = maxX(area) - 1 - point.x;
    const distBottom = maxY(area) - 1 - point.y;

    if (zoneWidth > 0) {
        const dist = Math.min(distLeft, distRight);
        if (dist < zoneWidth)
            return {kind: EdgeZoneKind.SHRINK, depth: clampValue((zoneWidth - dist) / zoneWidth, 0, 1)};
    }
    if (bottomHeight > 0 && distBottom < bottomHeight)
        return {kind: EdgeZoneKind.MINIMIZE};
    return {kind: EdgeZoneKind.NONE};
}

/** The bottom minimize zone of `area`: the bottom band between the side zones. */
export function minimizeZoneRect(area, zoneWidth, bottomHeight) {
    return {
        x: area.x + zoneWidth,
        y: maxY(area) - bottomHeight,
        width: Math.max(area.width - 2 * zoneWidth, 0),
        height: bottomHeight,
    };
}

/**
 * Scales `fullSize` uniformly for shrink depth `t` (0 = full size, 1 = minimum).
 * The minimum is `minWidth`, raised where needed so that neither dimension drops below
 * `floorSize` (the window-grab size filter: a smaller window could not be picked up again).
 * The result is rounded.
 */
export function shrunkSize(fullSize, t, minWidth, floorSize) {
    if (!(fullSize.width > 0 && fullSize.height > 0))
        return fullSize;
    const minScale = Math.min(Math.max(
        minWidth / fullSize.width,
        floorSize.width / fullSize.width,
        floorSize.height / fullSize.height), 1);
    const scale = 1 - (1 - minScale) * clampValue(t, 0, 1);
    return {width: round(fullSize.width * scale), height: round(fullSize.height * scale)};
}

/**
 * Shifts `frame` horizontally so its left and right edges stay inside `area`.
 * A frame wider than the area is aligned to the area's left edge.
 */
export function keepHorizontallyInside(frame, area) {
    const r = {...frame};
    if (maxX(r) > maxX(area))
        r.x = maxX(area) - r.width;
    if (r.x < area.x)
        r.x = area.x;
    return r;
}

/**
 * A frame of `size` positioned so that `pointer` sits at `grabFraction` (0…1 per axis)
 * of the window: the grab point stays under the pointer while the window shrinks.
 * The origin is rounded.
 */
export function frameAnchoredAt(size, pointer, grabFraction) {
    return {
        x: round(pointer.x - size.width * grabFraction.x),
        y: round(pointer.y - size.height * grabFraction.y),
        width: size.width,
        height: size.height,
    };
}

/**
 * The three edge zones of `area` for the zone preview: the full-height side zones
 * and the bottom minimize zone between them.
 *
 * @returns {{left: object, right: object, bottom: object}}  rects
 */
export function edgeZoneRects(area, zonePercent, bottomHeight) {
    const w = edgeZoneWidth(area, zonePercent);
    return {
        left: {x: area.x, y: area.y, width: w, height: area.height},
        right: {x: maxX(area) - w, y: area.y, width: w, height: area.height},
        bottom: minimizeZoneRect(area, w, bottomHeight),
    };
}

/**
 * One edge shrink update (MouseInteractionHandler.applyEdgeShrink): the pointer is
 * clamped to the locked `area`; in a side zone the window scales from `fullSize`
 * around the grab point; in the bottom zone it keeps its size and the minimize
 * strip is shown. The window's left and right edges stay inside `area`.
 *
 * @param {object} args
 * @param {{x:number,y:number}} args.pointer        real pointer
 * @param {object} args.area                        locked monitor's work area
 * @param {{width:number,height:number}} args.fullSize
 * @param {{x:number,y:number}} args.grabFraction   0…1 per axis, from the drag start
 * @param {number} args.zonePercent                 side zone width, % of the area width
 * @param {number} args.bottomHeight                bottom zone height
 * @param {number} args.minWidth                    minimum shrink width
 * @param {{width:number,height:number}} args.floorSize  window-grab size filter
 * @param {boolean} [args.canResize=true]   false: the size stays (fixed-size window)
 * @param {boolean} [args.canMinimize=true] false: no minimize zone
 * @returns {{frame: object, size: {width:number,height:number}, minimizeRect: object|null}}
 */
export function edgeShrinkStep({pointer, area, fullSize, grabFraction, zonePercent, bottomHeight,
    minWidth, floorSize, canResize = true, canMinimize = true}) {
    const point = clampPoint(pointer, area);
    const zoneWidth = edgeZoneWidth(area, zonePercent);
    const zone = edgeZone(point, area, zoneWidth, bottomHeight);

    let size = fullSize;
    if (zone.kind === EdgeZoneKind.SHRINK && canResize)
        size = shrunkSize(fullSize, zone.depth, minWidth, floorSize);
    const minimizeRect = zone.kind === EdgeZoneKind.MINIMIZE && canMinimize
        ? minimizeZoneRect(area, zoneWidth, bottomHeight)
        : null;
    const frame = keepHorizontallyInside(frameAnchoredAt(size, point, grabFraction), area);
    return {frame, size, minimizeRect};
}
