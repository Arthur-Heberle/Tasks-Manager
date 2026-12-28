import type { BoardPoint } from '../../../shared/api.js';

export interface Rect extends BoardPoint {
  width: number;
  height: number;
}

const HEAD = 15;
/** Space between the arrow tip and the milestone. */
const GAP = 7;

/**
 * A curved arrow from the edge of `from` to the edge of `to`. The bend comes from `seed` (the task id), so
 * each arrow has its own curve and it never changes between renders.
 */
export function chalkArrow(from: Rect, to: Rect, seed: string): { line: string; head: string } {
  const a = center(from);
  const b = center(to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const bend = bendOf(seed);
  const control = { x: (a.x + b.x) / 2 - dy * bend, y: (a.y + b.y) / 2 + dx * bend };
  const start = edgePoint(from, control, 2);
  const tip = edgePoint(to, control, GAP);
  const angle = Math.atan2(tip.y - control.y, tip.x - control.x);
  const wing = (side: number) =>
    `${n(tip.x - HEAD * Math.cos(angle + side))} ${n(tip.y - HEAD * Math.sin(angle + side))}`;
  return {
    line: `M${n(start.x)} ${n(start.y)} Q${n(control.x)} ${n(control.y)} ${n(tip.x)} ${n(tip.y)}`,
    // Uneven wings look drawn by hand.
    head: `M${wing(0.5)} L${n(tip.x)} ${n(tip.y)} L${wing(-0.42)}`,
  };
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
