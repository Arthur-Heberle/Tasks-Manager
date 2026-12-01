import type { RoadmapZoom } from '../../../shared/api.js';

/** Pure time-axis math for the Roadmap. All days are local calendar days. */

/** Width of one day in px, per zoom. */
export const PX_PER_DAY: Record<RoadmapZoom, number> = { day: 72, week: 20, month: 5 };

/** Extra days shown around today and around the first / last item, per zoom. */
const PADDING_DAYS: Record<RoadmapZoom, number> = { day: 10, week: 42, month: 150 };

const MS_PER_DAY = 86_400_000;

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

/** Whole local days from `a` to `b` (DST-safe). */
export function daysBetween(a: Date, b: Date): number {
  return Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / MS_PER_DAY);
}

/** Monday of the week that contains `d`. */
function startOfWeek(d: Date): Date {
  const day = startOfDay(d);
  return addDays(day, -((day.getDay() + 6) % 7));
}

export interface TimeRange {
  /** First visible day (local midnight). */
  start: Date;
  /** Number of visible days. */
  days: number;
}

/**
 * The visible range: covers today and every item date, plus padding on both sides. The start is
 * aligned to a Monday (week zoom) or the 1st of a month (month zoom) so the ticks line up.
 */
export function visibleRange(dates: readonly Date[], zoom: RoadmapZoom, today: Date = new Date()): TimeRange {
  const pad = PADDING_DAYS[zoom];
  let min = startOfDay(today);
  let max = startOfDay(today);
  for (const d of dates) {
    const day = startOfDay(d);
    if (day < min) min = day;
    if (day > max) max = day;
  }
  let start = addDays(min, -pad);
  if (zoom === 'week') start = startOfWeek(start);
  if (zoom === 'month') start = new Date(start.getFullYear(), start.getMonth(), 1);
  const end = addDays(max, pad);
  return { start, days: daysBetween(start, end) + 1 };
}

/** X of the centre of `date`'s day. */
export function xOf(date: Date, range: TimeRange, zoom: RoadmapZoom): number {
  const px = PX_PER_DAY[zoom];
  return daysBetween(range.start, date) * px + px / 2;
}

export function totalWidth(range: TimeRange, zoom: RoadmapZoom): number {
  return range.days * PX_PER_DAY[zoom];
}

/** Pixels dragged → whole days (snaps to the nearest day). */
export function daysFromDelta(dx: number, zoom: RoadmapZoom): number {
  const days = Math.round(dx / PX_PER_DAY[zoom]);
  return days === 0 ? 0 : days; // no -0
}

export interface Tick {
  x: number;
  label: string;
  /** Starts a bigger unit (week in day zoom, month in week zoom, year in month zoom). */
  major: boolean;
}

/** Axis labels: every day (day zoom), every Monday (week zoom) or every 1st of a month (month zoom). */
export function ticks(range: TimeRange, zoom: RoadmapZoom, locale?: string): Tick[] {
  const px = PX_PER_DAY[zoom];
  const out: Tick[] = [];
  for (let i = 0; i < range.days; i++) {
    const d = addDays(range.start, i);
    const x = i * px;
    if (zoom === 'day') {
      out.push({
        x,
        label: d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric' }),
        major: d.getDay() === 1,
      });
    } else if (zoom === 'week') {
      if (d.getDay() === 1) {
        out.push({ x, label: d.toLocaleDateString(locale, { day: 'numeric', month: 'short' }), major: d.getDate() <= 7 });
      }
    } else if (d.getDate() === 1) {
      out.push({
        x,
        label: d.toLocaleDateString(locale, d.getMonth() === 0 ? { month: 'short', year: 'numeric' } : { month: 'short' }),
        major: d.getMonth() === 0,
      });
    }
  }
  return out;
}

export interface Span {
  id: string;
  /** Left edge in px. */
  left: number;
  width: number;
}

/**
 * Packs spans into rows so they don't overlap (greedy, left to right). Returns each id's row
 * (0 = top) and the number of rows.
 */
export function packRows(spans: readonly Span[], gap = 6): { rows: Map<string, number>; count: number } {
  const sorted = [...spans].sort((a, b) => a.left - b.left || a.id.localeCompare(b.id));
  const ends: number[] = [];
  const rows = new Map<string, number>();
  for (const s of sorted) {
    let row = ends.findIndex((end) => end + gap <= s.left);
    if (row === -1) {
      row = ends.length;
      ends.push(0);
    }
    ends[row] = s.left + s.width;
    rows.set(s.id, row);
  }
  return { rows, count: ends.length };
}
