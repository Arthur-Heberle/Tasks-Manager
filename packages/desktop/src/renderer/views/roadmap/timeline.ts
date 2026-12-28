import type { RoadmapZoom } from '../../../shared/api.js';

/**
 * Pure time math for the Roadmap. The line is a calendar: one tick (slot) per day, week or month
 * depending on the zoom. Empty slots are compact; a slot with items grows to fit them.
 * All days are local calendar days.
 */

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
export function startOfWeek(d: Date): Date {
  const day = startOfDay(d);
  return addDays(day, -((day.getDay() + 6) % 7));
}

/**
 * `date` moved by `steps` zoom units, keeping the time of day. Day zoom: days; week zoom: 7 days;
 * month zoom: calendar months, clamped to the last day of a shorter month (Jan 31 + 1 month = Feb 28).
 */
export function shiftByZoom(date: Date, steps: number, zoom: RoadmapZoom): Date {
  const d = new Date(date);
  if (zoom === 'month') {
    const target = new Date(d.getFullYear(), d.getMonth() + steps, 1);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    d.setFullYear(target.getFullYear(), target.getMonth(), Math.min(date.getDate(), lastDay));
    return d;
  }
  d.setDate(d.getDate() + steps * (zoom === 'week' ? 7 : 1));
  return d;
}

/** Whole days that `steps` zoom units move `date` (what `shiftDates` needs). */
export function stepDays(date: Date, steps: number, zoom: RoadmapZoom): number {
  return daysBetween(date, shiftByZoom(date, steps, zoom));
}

/** The sticky / group label: the exact day, "Week of …" or the month, depending on the zoom. */
export function stickyLabel(date: Date, zoom: RoadmapZoom, weekOf: (day: string) => string, locale?: string): string {
  if (zoom === 'day') {
    return date.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }
  if (zoom === 'week') {
    return weekOf(startOfWeek(date).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }));
  }
  return date.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
}

/** Days from today to `due`: 0 = today, positive = ahead, negative = late. */
export function relativeDays(due: Date, now: Date = new Date()): number {
  return daysBetween(now, due);
}

// ---- calendar slots: one tick per day / week / month on the line ----

/** Start of the day / week (Monday) / month that contains `date`. */
export function periodStart(date: Date, zoom: RoadmapZoom): Date {
  if (zoom === 'week') return startOfWeek(date);
  if (zoom === 'month') return new Date(date.getFullYear(), date.getMonth(), 1);
  return startOfDay(date);
}

/**
 * The span of the line: from the oldest of today, the first created (non-archived) task and the oldest
 * item, to the later of 1 year from today and the last item.
 */
export function lineRange(today: Date, created: readonly Date[], items: readonly Date[]): { start: Date; end: Date } {
  let start = startOfDay(today);
  for (const d of [...created, ...items]) if (d < start) start = startOfDay(d);
  let end = new Date(today.getFullYear() + 1, today.getMonth(), today.getDate());
  for (const d of items) if (d > end) end = startOfDay(d);
  return { start, end };
}

/** Period starts from the period of `start` to the period of `end`, inclusive. */
export function buildSlots(start: Date, end: Date, zoom: RoadmapZoom): Date[] {
  const out: Date[] = [];
  const last = periodStart(end, zoom).getTime();
  for (let d = periodStart(start, zoom); d.getTime() <= last; d = shiftByZoom(d, 1, zoom)) out.push(d);
  return out;
}

/** Index of the slot that contains `date` (clamped to the line). */
export function slotIndex(slots: readonly Date[], date: Date): number {
  let lo = 0;
  let hi = slots.length - 1;
  if (hi < 0 || date < slots[0]!) return 0;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (slots[mid]! <= date) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Short tick label for a slot. */
export function tickLabel(date: Date, zoom: RoadmapZoom, locale?: string): string {
  if (zoom === 'day') return date.toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' });
  if (zoom === 'week') return date.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
  return date.toLocaleDateString(locale, { month: 'short', year: 'numeric' });
}

/** "Thu, Dec 3" (with the year when it is not this year). */
export function fullDate(date: Date, locale?: string, now: Date = new Date()): string {
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

/** A tick that starts a bigger unit: Monday (day zoom), first week of a month (week zoom), January (month zoom). */
export function isMajorTick(date: Date, zoom: RoadmapZoom): boolean {
  if (zoom === 'day') return date.getDay() === 1;
  if (zoom === 'week') return date.getDate() <= 7;
  return date.getMonth() === 0;
}

// ---- visual zoom (scale) ----

const ZOOM_ORDER: readonly RoadmapZoom[] = ['day', 'week', 'month'];

/**
 * Auto time scale: a scale below `out` switches to the next coarser zoom (Day → Week → Month), above `inn`
 * to the next finer one. Returns the new zoom, or null when nothing switches (already at the end).
 */
export function autoZoom(zoom: RoadmapZoom, scale: number, out: number, inn: number): RoadmapZoom | null {
  const i = ZOOM_ORDER.indexOf(zoom);
  if (scale < out && i < ZOOM_ORDER.length - 1) return ZOOM_ORDER[i + 1]!;
  if (scale > inn && i > 0) return ZOOM_ORDER[i - 1]!;
  return null;
}

/** Button steps for the visual zoom. */
export const SCALE_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2] as const;

export function clampScale(scale: number, min: number, max: number): number {
  return Math.round(Math.min(max, Math.max(min, scale)) * 100) / 100;
}

/** The next button step above (dir 1) or below (dir -1) `scale`. */
export function stepScale(scale: number, dir: 1 | -1): number {
  if (dir > 0) return SCALE_STEPS.find((s) => s > scale + 0.001) ?? SCALE_STEPS.at(-1)!;
  return [...SCALE_STEPS].reverse().find((s) => s < scale - 0.001) ?? SCALE_STEPS[0];
}

/** Ctrl+wheel: smooth, proportional zoom (wheel up = zoom in). */
export function wheelScale(scale: number, deltaY: number): number {
  return scale * Math.exp(-deltaY * 0.0015);
}

/**
 * Scroll position that keeps the content point under the cursor in place when the scale changes.
 * `offset` = cursor position inside the scroller (px), `scroll` = current scroll position.
 */
export function anchoredScroll(scroll: number, offset: number, from: number, to: number): number {
  return Math.max(0, ((scroll + offset) * to) / from - offset);
}
