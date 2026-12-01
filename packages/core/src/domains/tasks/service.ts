import { normalizeIso, normalizeOptionalIso } from '../../shared/dates.js';
import { NotFoundError, ValidationError } from '../../shared/errors.js';
import type { Runtime } from '../../shared/runtime.js';
import type { CategoryRepository } from '../categories/repository.js';
import {
  DEFAULT_PRIORITY,
  PRIORITIES,
  TASK_STATUSES,
  type CreateTaskInput,
  type Priority,
  type Task,
  type TaskFilter,
  type TaskStatus,
  type UpdateTaskPatch,
} from './model.js';
import type { TaskRepository } from './repository.js';

export class TaskService {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly categories: CategoryRepository,
    private readonly rt: Runtime,
  ) {}

  create(input: CreateTaskInput): Task {
    const title = this.validTitle(input.title);
    const priority = input.priority === undefined ? DEFAULT_PRIORITY : this.validPriority(input.priority);
    const dueAt = normalizeOptionalIso(input.dueAt, 'dueAt');
    const remindAt = normalizeOptionalIso(input.remindAt, 'remindAt');
    return this.rt.tx.run(() => {
      const now = this.stamp();
      const task: Task = {
        id: this.rt.newId(),
        title,
        description: input.description ?? null,
        status: 'todo',
        categoryId: this.resolveCategoryId(input.categoryId),
        priority,
        dueAt,
        remindAt,
        position: this.bottomPosition('todo'),
        createdAt: now,
        updatedAt: now,
        completedAt: null,
        archivedAt: null,
      };
      this.tasks.insert(task);
      return task;
    });
  }

  get(id: string): Task | null {
    return this.tasks.get(id);
  }

  update(id: string, patch: UpdateTaskPatch): Task {
    return this.rt.tx.run(() => {
      const next: Task = { ...this.require(id) };
      if (patch.title !== undefined) next.title = this.validTitle(patch.title);
      if (patch.description !== undefined) next.description = patch.description;
      if (patch.categoryId !== undefined) next.categoryId = this.resolveCategoryId(patch.categoryId);
      if (patch.priority !== undefined) next.priority = this.validPriority(patch.priority);
      if (patch.dueAt !== undefined) next.dueAt = normalizeOptionalIso(patch.dueAt, 'dueAt');
      if (patch.remindAt !== undefined) next.remindAt = normalizeOptionalIso(patch.remindAt, 'remindAt');
      next.updatedAt = this.stamp();
      this.tasks.update(next);
      return next;
    });
  }

  /**
   * Moves a task to `status` at index `position` (0 = top) of that column, counted among the
   * column's other non-archived tasks. Without `position` it goes to the bottom.
   * Entering `done` sets `completedAt`; leaving `done` clears it.
   */
  move(id: string, status: TaskStatus, position?: number): Task {
    if (!TASK_STATUSES.includes(status)) throw new ValidationError(`Invalid status: ${String(status)}`);
    if (position !== undefined && (!Number.isInteger(position) || position < 0)) {
      throw new ValidationError('position must be a non-negative integer');
    }
    return this.rt.tx.run(() => {
      const task = this.require(id);
      const now = this.stamp();
      const moved: Task = {
        ...task,
        status,
        updatedAt: now,
        completedAt: status === 'done' ? (task.status === 'done' ? task.completedAt : now) : null,
      };
      const column = this.tasks.listColumn(status).filter((t) => t.id !== id);
      const index = position === undefined ? column.length : Math.min(position, column.length);
      column.splice(index, 0, moved);
      column.forEach((t, i) => {
        if (t === moved) {
          moved.position = i;
          this.tasks.update(moved);
        } else if (t.position !== i) {
          this.tasks.update({ ...t, position: i });
        }
      });
      return moved;
    });
  }

  /** Moves the task to the bottom of `done`. No-op if already done. */
  complete(id: string): Task {
    return this.rt.tx.run(() => {
      const task = this.require(id);
      return task.status === 'done' ? task : this.move(id, 'done');
    });
  }

  /** Moves a done task to the bottom of `doing`. No-op if not done. */
  uncomplete(id: string): Task {
    return this.rt.tx.run(() => {
      const task = this.require(id);
      return task.status === 'done' ? this.move(id, 'doing') : task;
    });
  }

  /** Soft delete (archive). */
  delete(id: string): void {
    this.rt.tx.run(() => {
      const task = this.require(id);
      if (task.archivedAt) return;
      const now = this.stamp();
      this.tasks.update({ ...task, archivedAt: now, updatedAt: now });
    });
  }

  /** Un-archives a task; it goes back to the bottom of its column. */
  restore(id: string): Task {
    return this.rt.tx.run(() => {
      const task = this.require(id);
      if (!task.archivedAt) return task;
      const restored: Task = {
        ...task,
        archivedAt: null,
        updatedAt: this.stamp(),
        position: this.bottomPosition(task.status),
      };
      this.tasks.update(restored);
      return restored;
    });
  }

  /** Hard delete. Also deletes the task's notes. */
  purge(id: string): void {
    this.rt.tx.run(() => {
      this.require(id);
      this.tasks.delete(id);
    });
  }

  list(filter: TaskFilter = {}): Task[] {
    if (filter.status !== undefined && !TASK_STATUSES.includes(filter.status)) {
      throw new ValidationError(`Invalid status: ${String(filter.status)}`);
    }
    const dueBefore = filter.dueBefore === undefined ? undefined : normalizeIso(filter.dueBefore, 'dueBefore');
    const search = filter.search?.trim() || undefined;
    return this.tasks.list({ ...filter, dueBefore, search });
  }

  private require(id: string): Task {
    const task = this.tasks.get(id);
    if (!task) throw new NotFoundError('Task', id);
    return task;
  }

  private resolveCategoryId(categoryId: string | undefined): string {
    if (categoryId === undefined) {
      const fallback = this.categories.getDefault();
      if (!fallback) throw new NotFoundError('Category', 'default');
      return fallback.id;
    }
    if (!this.categories.get(categoryId)) throw new NotFoundError('Category', categoryId);
    return categoryId;
  }

  private bottomPosition(status: TaskStatus): number {
    const max = this.tasks.maxPosition(status);
    return max === null ? 0 : max + 1;
  }

  private validTitle(title: string): string {
    const trimmed = typeof title === 'string' ? title.trim() : '';
    if (!trimmed) throw new ValidationError('Task title is required');
    return trimmed;
  }

  private validPriority(priority: Priority): Priority {
    if (!PRIORITIES.includes(priority)) throw new ValidationError(`Invalid priority: ${String(priority)}`);
    return priority;
  }

  private stamp(): string {
    return this.rt.now().toISOString();
  }
}
