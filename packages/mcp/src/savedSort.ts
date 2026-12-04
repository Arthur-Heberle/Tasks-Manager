import { isSortRules, type TaskSort } from '@taskboard/core';
import { readFileSync } from 'node:fs';

/**
 * The sort saved in the desktop app's settings (`settings.json` next to the database). Read on every
 * call, so a change in the app applies at once. Returns null when the file is missing or unreadable,
 * sorting is off, or there are no valid rules: `list_tasks` then keeps its default order.
 */
export function readSavedSort(settingsPath: string | undefined): TaskSort | null {
  if (!settingsPath) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(settingsPath, 'utf8'));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const { taskSortEnabled, taskSortRules, taskSortDone } = raw as Record<string, unknown>;
  if (taskSortEnabled !== true || !isSortRules(taskSortRules) || taskSortRules.length === 0) return null;
  return { rules: taskSortRules, sortDone: taskSortDone === true };
}
