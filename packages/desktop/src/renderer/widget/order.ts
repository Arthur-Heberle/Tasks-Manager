import type { Task, TaskStatus } from '../../shared/api.js';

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

/**
 * The widget's list: non-archived tasks of the default category, grouped Doing → To do → Done
 * (Done only when `showDone`), each sorted by `compareForWidget`. Empty sections are left out.
 */
export function widgetSections(tasks: readonly Task[], categoryId: string | undefined, showDone: boolean): WidgetSection[] {
  if (!categoryId) return [];
  const mine = tasks.filter((t) => t.categoryId === categoryId && !t.archivedAt);
  return WIDGET_STATUSES.filter((s) => s !== 'done' || showDone)
    .map((status) => ({ status, tasks: mine.filter((t) => t.status === status).sort(compareForWidget) }))
    .filter((s) => s.tasks.length > 0);
}
