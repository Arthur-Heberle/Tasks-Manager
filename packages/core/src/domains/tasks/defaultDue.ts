/**
 * The due date a new task gets when it is created without one (desktop app and MCP `create_task`).
 * Set in the desktop app's settings (`defaultDueDays`): `null` = no due date, N = N days after creation.
 */

/** New tasks are due the next day by default. */
export const DEFAULT_DUE_DAYS = 1;
/** The local hour of a due date picked as a day (same as the date field in the app). */
export const DUE_HOUR = 9;
export const MAX_DEFAULT_DUE_DAYS = 365;

/** `null` (no due date) or a whole number of days, 0–365. */
export function isDefaultDueDays(value: unknown): value is number | null {
  return value === null || (Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_DEFAULT_DUE_DAYS);
}

/** `days` after the local day of `now`, at 09:00 local, as ISO. `null` → no due date. */
export function defaultDueAt(days: number | null, now: Date): string | null {
  if (days === null) return null;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, DUE_HOUR, 0, 0, 0).toISOString();
}
