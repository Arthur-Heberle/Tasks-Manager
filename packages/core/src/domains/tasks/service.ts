import { normalizeIso, normalizeOptionalIso, shiftIsoDays } from '../../shared/dates.js';
import { NotFoundError, ValidationError } from '../../shared/errors.js';
import type { Runtime } from '../../shared/runtime.js';
import type { CategoryRepository } from '../categories/repository.js';
import type { Milestone } from '../milestones/model.js';
import type { MilestoneRepository } from '../milestones/repository.js';
import {
  DEFAULT_PRIORITY,
  PRIORITIES,
  TASK_STATUSES,
  type CreateTaskInput,
  type Priority,
  type ShiftDatesInput,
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
    private readonly milestones: MilestoneRepository,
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
        milestoneId: this.resolveMilestoneId(input.milestoneId),
      };
      this.tasks.insert(task);
      this.followMilestone(task);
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
      if (patch.milestoneId !== undefined) next.milestoneId = this.resolveMilestoneId(patch.milestoneId);
      next.updatedAt = this.stamp();
      this.tasks.update(next);
      this.followMilestone(next);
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

  /**
   * Saves a new order for one or more status columns, in one transaction: in each column the listed
   * ids go first, in that order, then its other tasks keep their relative order. Ids not in the
   * column are ignored. Only positions change (no `updatedAt`).
   */
  setColumnOrder(columns: Partial<Record<TaskStatus, readonly string[]>>): void {
    for (const status of Object.keys(columns)) {
      if (!TASK_STATUSES.includes(status as TaskStatus)) throw new ValidationError(`Invalid status: ${status}`);
    }
    this.rt.tx.run(() => {
      for (const [status, orderedIds] of Object.entries(columns) as [TaskStatus, readonly string[]][]) {
        const column = this.tasks.listColumn(status);
        const rank = new Map(orderedIds.map((id, i) => [id, i]));
        const listed = column.filter((t) => rank.has(t.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
        const rest = column.filter((t) => !rank.has(t.id));
        [...listed, ...rest].forEach((t, i) => {
          if (t.position !== i) this.tasks.update({ ...t, position: i });
        });
      }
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

  /** Applies the same patch to several tasks, all or nothing. */
  updateMany(ids: string[], patch: UpdateTaskPatch): Task[] {
    return this.rt.tx.run(() => this.validIds(ids).map((id) => this.update(id, patch)));
  }

  /** Completes several tasks, all or nothing. */
  completeMany(ids: string[]): Task[] {
    return this.rt.tx.run(() => this.validIds(ids).map((id) => this.complete(id)));
  }

  /** Archives several tasks, all or nothing. */
  deleteMany(ids: string[]): void {
    this.rt.tx.run(() => this.validIds(ids).forEach((id) => this.delete(id)));
  }

  /** Restores several archived tasks (undo of `deleteMany`). */
  restoreMany(ids: string[]): Task[] {
    return this.rt.tx.run(() => this.validIds(ids).map((id) => this.restore(id)));
  }

  /**
   * Moves task due dates and milestone dates by whole local days (negative = earlier), all or nothing.
   * Tasks without a due date are left alone. Afterwards a milestone that ended up before one of its
   * tasks follows that task (see `followMilestone`).
   */
  shiftDates(input: ShiftDatesInput, days: number): { tasks: Task[]; milestones: Milestone[] } {
    if (!Number.isInteger(days)) throw new ValidationError('days must be an integer');
    const taskIds = this.validIds(input.taskIds ?? [], true);
    const milestoneIds = [...new Set(input.milestoneIds ?? [])];
    for (const id of milestoneIds) if (!this.milestones.get(id)) throw new NotFoundError('Milestone', id);
    return this.rt.tx.run(() => {
      const now = this.stamp();
      const milestones = milestoneIds.map((id) => {
        const m = this.milestones.get(id)!;
        const moved: Milestone = { ...m, date: shiftIsoDays(m.date, days), updatedAt: now };
        this.milestones.update(moved);
        return moved;
      });
      const tasks = taskIds.map((id) => {
        const task = this.require(id);
        if (!task.dueAt) return task;
        const moved: Task = { ...task, dueAt: shiftIsoDays(task.dueAt, days), updatedAt: now };
        this.tasks.update(moved);
        return moved;
      });
      tasks.forEach((t) => this.followMilestone(t));
      return { tasks, milestones: milestones.map((m) => this.milestones.get(m.id) ?? m) };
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

  private resolveMilestoneId(milestoneId: string | null | undefined): string | null {
    if (milestoneId === undefined || milestoneId === null) return null;
    if (!this.milestones.get(milestoneId)) throw new NotFoundError('Milestone', milestoneId);
    return milestoneId;
  }

  /** A milestone is never before its linked tasks: when a task's due date passes it, the milestone moves there. */
  private followMilestone(task: Task): void {
    if (!task.milestoneId || !task.dueAt) return;
    const milestone = this.milestones.get(task.milestoneId);
    if (milestone && task.dueAt > milestone.date) {
      this.milestones.update({ ...milestone, date: task.dueAt, updatedAt: this.stamp() });
    }
  }

  private validIds(ids: string[], allowEmpty = false): string[] {
    if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string' || !id)) {
      throw new ValidationError('ids must be a list of ids');
    }
    if (!allowEmpty && ids.length === 0) throw new ValidationError('ids must not be empty');
    const unique = [...new Set(ids)];
    // Check them all first, so a bad id changes nothing (also without a real transaction).
    unique.forEach((id) => this.require(id));
    return unique;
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
