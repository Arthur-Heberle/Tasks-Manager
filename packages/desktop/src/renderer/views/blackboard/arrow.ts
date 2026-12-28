import type { BoardPoint } from '../../../shared/api.js';

export interface Rect extends BoardPoint {
  width: number;
  height: number;
}

type Curve = readonly [BoardPoint, BoardPoint, BoardPoint, BoardPoint];

export interface ArrowShape {
  line: string;
  head: string;
  /** A free spot on the arrow (never on one of its points) and the direction away from the line, for the × button. */
  handle: BoardPoint & { nx: number; ny: number };
  /** One curve between each two neighbours: start, the points, tip. */
  curves: readonly Curve[];
}

const HEAD = 15;
/** Space between the arrow tip and the milestone. */
const GAP = 7;
/** Items closer than this don't shrink the arrow's shape any further (else it would collapse to a dot). */
const MIN_SPAN = 200;

/**
 * A curved arrow from the edge of `from` to the edge of `to`. The bend comes from `seed` (the task id), so
 * each arrow has its own curve and it never changes between renders. With `points` (board pixels) it passes
 * smoothly through them instead.
 */
export function chalkArrow(from: Rect, to: Rect, seed: string, points: readonly BoardPoint[] = []): ArrowShape {
  if (points.length) return shapedArrow(from, to, points);
  const a = center(from);
  const b = center(to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const bend = bendOf(seed);
  const control = { x: (a.x + b.x) / 2 - dy * bend, y: (a.y + b.y) / 2 + dx * bend };
  const start = edgePoint(from, control, 2);
  const tip = edgePoint(to, control, GAP);
  const curve: Curve = [start, mix(start, control, 2 / 3), mix(tip, control, 2 / 3), tip];
  return {
    line: `M${xy(start)} Q${xy(control)} ${xy(tip)}`,
    head: headAt(tip, control),
    handle: handleOn(curve),
    curves: [curve],
  };
}

function shapedArrow(from: Rect, to: Rect, points: readonly BoardPoint[]): ArrowShape {
  const stops = [edgePoint(from, points[0]!, 2), ...points, edgePoint(to, points.at(-1)!, GAP)];
  const last = stops.length - 1;
  const curves = stops.slice(1).map((end, i): Curve => {
    const start = stops[i]!;
    const reach = Math.hypot(end.x - start.x, end.y - start.y) / 3;
    // At each point the line runs parallel to its two neighbours, so both sides join smoothly.
    const lean = (at: number, by: number) => {
      const [before, p, after] = [stops[at - 1]!, stops[at]!, stops[at + 1]!];
      const length = Math.hypot(after.x - before.x, after.y - before.y) || 1;
      return { x: p.x + ((after.x - before.x) / length) * by, y: p.y + ((after.y - before.y) / length) * by };
    };
    // There is always a point between the two ends, so at most one side is an end.
    if (i === 0) {
      const c2 = lean(1, -reach);
      return [start, mix(start, c2, 0.5), c2, end];
    }
    const c1 = lean(i, reach);
    return [start, c1, i + 1 === last ? mix(end, c1, 0.5) : lean(i + 1, -reach), end];
  });
  const tail = curves.at(-1)!;
  return {
    line: `M${xy(stops[0]!)} ${curves.map(([, c1, c2, end]) => `C${xy(c1)} ${xy(c2)} ${xy(end)}`).join(' ')}`,
    head: headAt(tail[3], tail[2]),
    handle: handleOn(tail),
    curves,
  };
}

/** Which curve of the arrow is nearest to `p`, i.e. where a new point there belongs in the list. */
export function nearestCurve(curves: readonly Curve[], p: BoardPoint): number {
  let best = { index: 0, distance: Infinity };
  curves.forEach((curve, index) => {
    for (let step = 0; step <= 24; step++) {
      const at = pointOn(curve, step / 24);
      const distance = Math.hypot(at.x - p.x, at.y - p.y);
      if (distance < best.distance) best = { index, distance };
    }
  });
  return best.index;
}

/**
 * Saved points are relative to the line between the two items: x along it from its middle, y across it, both
 * as a fraction of its length. That way the shape stretches and turns with them.
 */
export function toRelative(from: Rect, to: Rect, p: BoardPoint): BoardPoint {
  const { mid, ax, ay, span } = frame(from, to);
  const [dx, dy] = [p.x - mid.x, p.y - mid.y];
  return { x: (dx * ax + dy * ay) / span, y: (dy * ax - dx * ay) / span };
}

export function toBoard(from: Rect, to: Rect, p: BoardPoint): BoardPoint {
  const { mid, ax, ay, span } = frame(from, to);
  return { x: mid.x + (p.x * ax - p.y * ay) * span, y: mid.y + (p.x * ay + p.y * ax) * span };
}

function frame(from: Rect, to: Rect) {
  const [a, b] = [center(from), center(to)];
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const [ax, ay] = length ? [(b.x - a.x) / length, (b.y - a.y) / length] : [1, 0];
  return { mid: mix(a, b, 0.5), ax, ay, span: Math.max(length, MIN_SPAN) };
}

/** The two short strokes of the tip. Uneven wings look drawn by hand. */
function headAt(tip: BoardPoint, comingFrom: BoardPoint): string {
  const angle = Math.atan2(tip.y - comingFrom.y, tip.x - comingFrom.x);
  const wing = (side: number) =>
    `${n(tip.x - HEAD * Math.cos(angle + side))} ${n(tip.y - HEAD * Math.sin(angle + side))}`;
  return `M${wing(0.5)} L${xy(tip)} L${wing(-0.42)}`;
}

function handleOn(curve: Curve): ArrowShape['handle'] {
  const [a, b] = [pointOn(curve, 0.45), pointOn(curve, 0.55)];
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { ...pointOn(curve, 0.5), nx: (b.y - a.y) / length, ny: -(b.x - a.x) / length };
}

function pointOn([a, b, c, d]: Curve, at: number): BoardPoint {
  const [ab, bc, cd] = [mix(a, b, at), mix(b, c, at), mix(c, d, at)];
  return mix(mix(ab, bc, at), mix(bc, cd, at), at);
}

function mix(a: BoardPoint, b: BoardPoint, at: number): BoardPoint {
  return { x: a.x + (b.x - a.x) * at, y: a.y + (b.y - a.y) * at };
}

function xy(p: BoardPoint): string {
  return `${n(p.x)} ${n(p.y)}`;
}

/** Where the ray from the rectangle's centre towards `target` leaves the rectangle, plus `gap` px. */
export function edgePoint(rect: Rect, target: BoardPoint, gap = 0): BoardPoint {
  const c = center(rect);
  const dx = target.x - c.x;
  const dy = target.y - c.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return { x: c.x, y: rect.y + rect.height + gap };
  const scale = Math.min(
    dx === 0 ? Infinity : rect.width / 2 / Math.abs(dx),
    dy === 0 ? Infinity : rect.height / 2 / Math.abs(dy),
  );
  return { x: c.x + dx * scale + (dx / length) * gap, y: c.y + dy * scale + (dy / length) * gap };
}

/** -0.22…-0.08 or 0.08…0.22: always a visible curve, to either side. */
function bendOf(seed: string): number {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const size = 0.08 + ((h % 97) / 96) * 0.14;
  return h & 1 ? size : -size;
}

function center(r: Rect): BoardPoint {
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}

function n(value: number): number {
  return Math.round(value * 10) / 10;
}
