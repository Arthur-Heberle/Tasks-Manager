import type { Subtask, SubtaskCount } from './model.js';

export interface SubtaskRepository {
  get(id: string): Subtask | null;
  /** Ordered by position. */
  listForTask(taskId: string): Subtask[];
  /** Done / total per task id (tasks without subtasks are absent). */
  countsByTask(): Record<string, SubtaskCount>;
  insert(subtask: Subtask): void;
  update(subtask: Subtask): void;
  delete(id: string): void;
}
