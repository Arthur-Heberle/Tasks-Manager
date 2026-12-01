import { NotFoundError, ValidationError } from '../../shared/errors.js';
import type { Runtime } from '../../shared/runtime.js';
import type { TaskRepository } from '../tasks/repository.js';
import { REMINDER_KINDS, computeDueReminders, reminderTime, type DueReminder, type ReminderKind } from './model.js';
import type { ReminderRepository } from './repository.js';

export class ReminderService {
  constructor(
    private readonly reminders: ReminderRepository,
    private readonly tasks: TaskRepository,
    private readonly rt: Runtime,
  ) {}

  dueReminders(now: Date = this.rt.now()): DueReminder[] {
    const tasks = this.tasks.list({ includeArchived: false });
    return computeDueReminders(now, tasks, (id, kind) => this.reminders.getSentFor(id, kind));
  }

  /** Marks the reminder as sent for the task's current time of that kind. */
  markSent(taskId: string, kind: ReminderKind): void {
    if (!REMINDER_KINDS.includes(kind)) throw new ValidationError(`Invalid reminder kind: ${String(kind)}`);
    this.rt.tx.run(() => {
      const task = this.tasks.get(taskId);
      if (!task) throw new NotFoundError('Task', taskId);
      const at = reminderTime(task, kind);
      if (at === null) throw new ValidationError(`Task ${taskId} has no ${kind} time`);
      this.reminders.markSent(taskId, kind, at, this.rt.now().toISOString());
    });
  }
}
