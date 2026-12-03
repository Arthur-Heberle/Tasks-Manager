import { compareByRules, type SortContext, type TaskSort } from '@taskboard/core/sort';
import type { Task, TaskStatus } from '../../shared/api.js';
import { isSorted } from '../views/shared/sorting.js';

export interface WidgetSection {
  status: TaskStatus;
  tasks: Task[];
}

/** Section order in the widget: what you're on now first. */
export const WIDGET_STATUSES: readonly TaskStatus[] = ['doing', 'todo', 'done'];

/** Soonest due first; tasks without a due date after them, in board order. */
export function compareForWidget(a: Task, b: Task): number {
  if (a.dueAt && b.dueAt) {
    if (a.dueAt !== b.dueAt) return a.dueAt < b.dueAt ? -1 : 1;
  } else if (a.dueAt) return -1;
  else if (b.dueAt) return 1;
  return a.position - b.position;
}

/** Most recently completed first, so a task you just ticked lands at the top of Done. */
export function compareDone(a: Task, b: Task): number {
  const ca = a.completedAt ?? '';
  const cb = b.completedAt ?? '';
  if (ca !== cb) return ca < cb ? 1 : -1;
  return a.position - b.position;
}

/**
 * The widget's list: non-archived tasks of every category, grouped Doing → To do → Done.
 * Done tasks always stay (until auto-archive), at the bottom, newest first; the other sections use
 * `compareForWidget`. With a sort on (Settings), sorted sections follow its rules instead (Done only
 * with "Sort Done too"). Empty sections are left out.
 */
export function widgetSections(tasks: readonly Task[], sort: TaskSort | null = null, ctx?: SortContext): WidgetSection[] {
  const mine = tasks.filter((t) => !t.archivedAt);
  const byRules = sort && ctx ? compareByRules(sort.rules, ctx) : null;
  return WIDGET_STATUSES.map((status) => ({
    status,
    tasks: mine
      .filter((t) => t.status === status)
      .sort(byRules && isSorted(sort, status) ? byRules : status === 'done' ? compareDone : compareForWidget),
  })).filter((s) => s.tasks.length > 0);
}
