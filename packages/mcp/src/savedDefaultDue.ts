import { DEFAULT_DUE_DAYS, isDefaultDueDays } from '@taskboard/core';
import { readFileSync } from 'node:fs';

/**
 * The desktop app's "Default due date" setting (`defaultDueDays` in `settings.json`): days after creation, or
 * null for no due date. Read on every call, so a change in the app applies at once. A missing or unreadable
 * file, or a missing or invalid value, means the app's default (1 day), as in the app itself.
 */
export function readDefaultDueDays(settingsPath: string | undefined): number | null {
  if (!settingsPath) return DEFAULT_DUE_DAYS;
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(settingsPath, 'utf8'));
  } catch {
    return DEFAULT_DUE_DAYS;
  }
  if (!raw || typeof raw !== 'object' || !('defaultDueDays' in raw)) return DEFAULT_DUE_DAYS;
  const value = (raw as Record<string, unknown>).defaultDueDays;
  return isDefaultDueDays(value) ? value : DEFAULT_DUE_DAYS;
}
