import type { Task, TaskFilter, TaskStatus } from './model.js';

export interface TaskRepository {
  get(id: string): Task | null;
  /** Ordered by status (todo, doing, done), then position. */
  list(filter: TaskFilter): Task[];
  /** Non-archived tasks of one status, ordered by position. */
  listColumn(status: TaskStatus): Task[];
  /** Highest position in a status column (archived included), or null if empty. */
  maxPosition(status: TaskStatus): number | null;
  insert(task: Task): void;
  update(task: Task): void;
  /** Hard delete. Also removes the task's notes, subtasks and reminder state. */
  delete(id: string): void;
  reassignCategory(fromCategoryId: string, toCategoryId: string): void;
}
