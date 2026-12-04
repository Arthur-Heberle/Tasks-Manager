import type { SubtaskCount } from '../subtasks/model.js';
import { TASK_STATUSES, type Priority, type Task } from './model.js';

/** What a sort rule can order by. There is deliberately no category rule. */
export const SORT_FIELDS = ['priority', 'dueAt', 'title', 'createdAt', 'updatedAt', 'remindAt', 'milestone', 'subtasks'] as const;
export type SortField = (typeof SORT_FIELDS)[number];

/**
 * `asc` is the "natural" direction of each field: priority high first, dates soonest first, title A–Z,
 * subtasks least done first. `desc` reverses it.
 */
export const SORT_DIRECTIONS = ['asc', 'desc'] as const;
export type SortDirection = (typeof SORT_DIRECTIONS)[number];

export interface SortRule {
  field: SortField;
  direction: SortDirection;
}

/** A saved sort: the rules, and whether the Done column / section is sorted too. */
export interface TaskSort {
  rules: SortRule[];
  sortDone: boolean;
}

/** Data that some fields need beyond the task itself. */
export interface SortContext {
  /** Milestone id → its ISO date. */
  milestoneDates: Record<string, string>;
  /** Task id → subtask counts (tasks without subtasks are omitted). */
  subtaskCounts: Record<string, SubtaskCount>;
}

export const MAX_SORT_RULES = SORT_FIELDS.length;

const PRIORITY_RANK: Record<Priority, number> = { high: 0, med: 1, low: 2 };

type Key = number | string | null;

function keyOf(task: Task, field: SortField, ctx: SortContext): Key {
  switch (field) {
    case 'priority':
      return PRIORITY_RANK[task.priority];
    case 'dueAt':
      return task.dueAt;
    case 'remindAt':
      return task.remindAt;
    case 'createdAt':
      return task.createdAt;
    case 'updatedAt':
      return task.updatedAt;
    case 'title':
      return task.title;
    case 'milestone':
      return task.milestoneId ? (ctx.milestoneDates[task.milestoneId] ?? null) : null;
    case 'subtasks': {
      const count = ctx.subtaskCounts[task.id];
      return count && count.total > 0 ? count.done / count.total : null;
    }
  }
}

function compareKeys(a: Key, b: Key, field: SortField): number {
  if (field === 'title') return String(a).localeCompare(String(b), undefined, { sensitivity: 'base' });
  if (a === b) return 0;
  return (a as number | string) < (b as number | string) ? -1 : 1;
}

/**
 * Comparator for a list of rules: rule 1 decides first, later rules break ties. Empty values
 * (no due date, no milestone, no subtasks…) always go last, whatever the direction. Ties after
 * every rule fall back to board position, then id, so the order is stable.
 */
export function compareByRules(rules: readonly SortRule[], ctx: SortContext): (a: Task, b: Task) => number {
  return (a, b) => {
    for (const { field, direction } of rules) {
      const ka = keyOf(a, field, ctx);
      const kb = keyOf(b, field, ctx);
      if (ka === null || kb === null) {
        if (ka === kb) continue;
        return ka === null ? 1 : -1;
      }
      const c = compareKeys(ka, kb, field);
      if (c !== 0) return direction === 'asc' ? c : -c;
    }
    if (a.position !== b.position) return a.position - b.position;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  };
}

/**
 * Sorts tasks inside each status group (To do, Doing, Done, in that order). Done keeps its board
 * order unless `sortDone` is on. Tasks within a group keep their incoming order when not sorted.
 */
export function sortTasks(tasks: readonly Task[], sort: TaskSort, ctx: SortContext): Task[] {
  const compare = compareByRules(sort.rules, ctx);
  return TASK_STATUSES.flatMap((status) => {
    const group = tasks.filter((t) => t.status === status);
    if (status === 'done' && !sort.sortDone) return group;
    return group.sort(compare);
  });
}

/** True for a list of at most one rule per field, each with a known field and direction. */
export function isSortRules(value: unknown): value is SortRule[] {
  if (!Array.isArray(value) || value.length > MAX_SORT_RULES) return false;
  const seen = new Set<string>();
  for (const rule of value) {
    if (typeof rule !== 'object' || rule === null) return false;
    const { field, direction } = rule as Record<string, unknown>;
    if (!SORT_FIELDS.includes(field as SortField)) return false;
    if (!SORT_DIRECTIONS.includes(direction as SortDirection)) return false;
    if (seen.has(field as string)) return false;
    seen.add(field as string);
  }
  return true;
}
