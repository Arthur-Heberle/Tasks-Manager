import { NotFoundError, ValidationError } from '../../shared/errors.js';
import type { Runtime } from '../../shared/runtime.js';
import type { TaskRepository } from '../tasks/repository.js';
import type { TaskService } from '../tasks/service.js';
import type { Subtask, SubtaskCount, UpdateSubtaskPatch } from './model.js';
import type { SubtaskRepository } from './repository.js';

export class SubtaskService {
  constructor(
    private readonly subtasks: SubtaskRepository,
    private readonly tasks: TaskRepository,
    private readonly taskService: TaskService,
    private readonly rt: Runtime,
  ) {}

  /** Adds a subtask at the bottom of the task's list. */
  add(taskId: string, title: string): Subtask {
    const text = this.validTitle(title);
    return this.rt.tx.run(() => {
      if (!this.tasks.get(taskId)) throw new NotFoundError('Task', taskId);
      const now = this.stamp();
      const subtask: Subtask = {
        id: this.rt.newId(),
        taskId,
        title: text,
        note: null,
        done: false,
        position: this.subtasks.listForTask(taskId).length,
        createdAt: now,
        updatedAt: now,
      };
      this.subtasks.insert(subtask);
      return subtask;
    });
  }

  get(id: string): Subtask | null {
    return this.subtasks.get(id);
  }

  /** Ordered by position. */
  listForTask(taskId: string): Subtask[] {
    return this.subtasks.listForTask(taskId);
  }

  countsByTask(): Record<string, SubtaskCount> {
    return this.subtasks.countsByTask();
  }

  update(id: string, patch: UpdateSubtaskPatch): Subtask {
    return this.rt.tx.run(() => {
      const next: Subtask = { ...this.require(id) };
      if (patch.title !== undefined) next.title = this.validTitle(patch.title);
      if (patch.note !== undefined) next.note = patch.note === null || patch.note.trim() === '' ? null : patch.note;
      next.updatedAt = this.stamp();
      this.subtasks.update(next);
      return next;
    });
  }

  /**
   * Ticks or unticks a subtask. Ticking the last open subtask completes the task;
   * unticking a subtask of a done task moves the task back to `doing`.
   */
  setDone(id: string, done: boolean): Subtask {
    if (typeof done !== 'boolean') throw new ValidationError('done must be a boolean');
    return this.rt.tx.run(() => {
      const current = this.require(id);
      if (current.done === done) return current;
      const next: Subtask = { ...current, done, updatedAt: this.stamp() };
      this.subtasks.update(next);
      if (done) {
        if (this.subtasks.listForTask(next.taskId).every((s) => s.done)) this.taskService.complete(next.taskId);
      } else {
        this.taskService.uncomplete(next.taskId);
      }
      return next;
    });
  }

  /** Moves a subtask to index `position` (0 = first) within its task. */
  move(id: string, position: number): Subtask {
    if (!Number.isInteger(position) || position < 0) {
      throw new ValidationError('position must be a non-negative integer');
    }
    return this.rt.tx.run(() => {
      const subtask = this.require(id);
      const list = this.subtasks.listForTask(subtask.taskId).filter((s) => s.id !== id);
      list.splice(Math.min(position, list.length), 0, subtask);
      let moved = subtask;
      list.forEach((s, i) => {
        if (s.id === id) {
          moved = { ...subtask, position: i, updatedAt: this.stamp() };
          this.subtasks.update(moved);
        } else if (s.position !== i) {
          this.subtasks.update({ ...s, position: i });
        }
      });
      return moved;
    });
  }

  delete(id: string): void {
    this.rt.tx.run(() => {
      const subtask = this.require(id);
      this.subtasks.delete(id);
      this.subtasks.listForTask(subtask.taskId).forEach((s, i) => {
        if (s.position !== i) this.subtasks.update({ ...s, position: i });
      });
    });
  }

  private require(id: string): Subtask {
    const subtask = this.subtasks.get(id);
    if (!subtask) throw new NotFoundError('Subtask', id);
    return subtask;
  }

  private validTitle(title: string): string {
    const trimmed = typeof title === 'string' ? title.trim() : '';
    if (!trimmed) throw new ValidationError('Subtask title is required');
    return trimmed;
  }

  private stamp(): string {
    return this.rt.now().toISOString();
  }
}
