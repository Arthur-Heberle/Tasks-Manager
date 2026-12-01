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
 * `compareForWidget`. Empty sections are left out.
 */
export function widgetSections(tasks: readonly Task[]): WidgetSection[] {
  const mine = tasks.filter((t) => !t.archivedAt);
  return WIDGET_STATUSES.map((status) => ({
    status,
    tasks: mine.filter((t) => t.status === status).sort(status === 'done' ? compareDone : compareForWidget),
  })).filter((s) => s.tasks.length > 0);
}
