import { compareByRules, type SortContext, type TaskSort } from '@taskboard/core/sort';
import type { Milestone, Settings, SubtaskCount, Task, TaskStatus } from '../../../shared/api.js';

/** The sort in effect: null when sorting is off or has no rules (every list keeps its usual order). */
export function activeSort(settings: Pick<Settings, 'taskSortEnabled' | 'taskSortRules' | 'taskSortDone'>): TaskSort | null {
  if (!settings.taskSortEnabled || settings.taskSortRules.length === 0) return null;
  return { rules: settings.taskSortRules, sortDone: settings.taskSortDone };
}

/** Whether `status` is ordered by the rules (Done only with "Sort Done too"). */
export function isSorted(sort: TaskSort | null, status: TaskStatus): sort is TaskSort {
  return sort !== null && (status !== 'done' || sort.sortDone);
}

export function sortContext(milestones: readonly Milestone[], subtaskCounts: Record<string, SubtaskCount>): SortContext {
  return { milestoneDates: Object.fromEntries(milestones.map((m) => [m.id, m.date])), subtaskCounts };
}

/** One column top to bottom: by the rules when it is sorted, otherwise by board position. */
export function displayColumn(tasks: readonly Task[], status: TaskStatus, sort: TaskSort | null, ctx: SortContext): Task[] {
  const column = tasks.filter((t) => t.status === status).sort((a, b) => a.position - b.position);
  return isSorted(sort, status) ? column.sort(compareByRules(sort.rules, ctx)) : column;
}
