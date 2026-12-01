export const TASK_STATUSES = ['todo', 'doing', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const PRIORITIES = ['low', 'med', 'high'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const DEFAULT_PRIORITY: Priority = 'med';

export interface Task {
  id: string;
  title: string;
  /** Markdown. */
  description: string | null;
  status: TaskStatus;
  categoryId: string;
  priority: Priority;
  /** ISO datetimes are stored normalized to UTC. */
  dueAt: string | null;
  remindAt: string | null;
  /** Order inside its status column (0 = top). */
  position: number;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  /** Set by soft delete. Archived tasks are hidden from `list()` by default. */
  archivedAt: string | null;
  /** The milestone this task belongs to (at most one). */
  milestoneId: string | null;
}

export interface CreateTaskInput {
  title: string;
  description?: string | null;
  /** Defaults to the default ("Tasks") category. */
  categoryId?: string;
  /** Defaults to `med`. */
  priority?: Priority;
  dueAt?: string | null;
  remindAt?: string | null;
  milestoneId?: string | null;
}

/** Editable fields. Status and position change through `move` / `complete` / `uncomplete`. */
export interface UpdateTaskPatch {
  title?: string;
  description?: string | null;
  categoryId?: string;
  priority?: Priority;
  dueAt?: string | null;
  remindAt?: string | null;
  /** null unlinks the task from its milestone. */
  milestoneId?: string | null;
}

/** What `shiftDates` moves: task due dates and milestone dates. */
export interface ShiftDatesInput {
  taskIds?: string[];
  milestoneIds?: string[];
}

export interface TaskFilter {
  status?: TaskStatus;
  categoryId?: string;
  /** Tasks with a due date strictly before this ISO datetime. */
  dueBefore?: string;
  /** Case-insensitive match on title or description. */
  search?: string;
  milestoneId?: string;
  includeArchived?: boolean;
}
