import { ValidationError } from '../../shared/errors.js';
import type { Runtime } from '../../shared/runtime.js';
import type { MilestoneRepository } from '../milestones/repository.js';
import type { CreateTaskInput, Task } from '../tasks/model.js';
import type { TaskRepository } from '../tasks/repository.js';
import type { TaskService } from '../tasks/service.js';
import { BOARD_ITEM_KINDS, type BoardPoint, type BoardPosition } from './model.js';
import type { BoardLayoutRepository } from './repository.js';

/** Free positions of tasks and milestones on the Board. Never changes the items themselves. */
export class BoardLayoutService {
  constructor(
    private readonly layout: BoardLayoutRepository,
    private readonly tasks: TaskRepository,
    private readonly milestones: MilestoneRepository,
    private readonly taskService: TaskService,
    private readonly rt: Runtime,
  ) {}

  /** Every saved position, archived tasks included. */
  list(): BoardPosition[] {
    return this.layout.list();
  }

  /** Saves positions, all or nothing. Items that no longer exist are ignored. */
  set(positions: readonly BoardPosition[]): void {
    if (!Array.isArray(positions)) throw new ValidationError('positions must be a list');
    for (const p of positions as readonly BoardPosition[]) {
      if (!BOARD_ITEM_KINDS.includes(p?.kind)) throw new ValidationError(`Invalid kind: ${String(p?.kind)}`);
      this.checkPoint(p);
    }
    this.rt.tx.run(() => {
      for (const { kind, id, x, y } of positions as readonly BoardPosition[]) {
        const exists = kind === 'task' ? this.tasks.get(id) : this.milestones.get(id);
        if (exists) this.layout.upsert({ kind, id, x, y });
      }
    });
  }

  /** Creates a task at a spot in one step, so it is never seen without its position. */
  createTaskAt(input: CreateTaskInput, point: BoardPoint): Task {
    this.checkPoint(point);
    return this.rt.tx.run(() => {
      const task = this.taskService.create(input);
      this.layout.upsert({ kind: 'task', id: task.id, x: point.x, y: point.y });
      return task;
    });
  }

  private checkPoint(p: BoardPoint): void {
    if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y)) throw new ValidationError('x and y must be finite numbers');
  }
}
