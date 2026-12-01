import { ValidationError } from './errors.js';

/** Parses an ISO-8601 datetime and returns it normalized to UTC (`toISOString`). */
export function normalizeIso(value: string, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ValidationError(`${field} must be an ISO datetime, got: ${String(value)}`);
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    throw new ValidationError(`${field} must be an ISO datetime, got: ${value}`);
  }
  return d.toISOString();
}

/**
 * Moves an ISO datetime by whole **local calendar days** (keeps the local time of day across DST changes).
 * Returns it normalized to UTC.
 */
export function shiftIsoDays(iso: string, days: number): string {
  const d = new Date(iso);
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

export function normalizeOptionalIso(value: string | null | undefined, field: string): string | null {
  if (value === undefined || value === null) return null;
  return normalizeIso(value, field);
}
