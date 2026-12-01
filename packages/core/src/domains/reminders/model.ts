import type { Task } from '../tasks/model.js';

/** `remind` fires at `remindAt`, `due` fires at `dueAt`. */
export const REMINDER_KINDS = ['remind', 'due'] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];

export interface DueReminder {
  taskId: string;
  kind: ReminderKind;
  /** The task time this reminder is for (ISO, UTC). */
  at: string;
}

/** The task time a reminder of `kind` is for. */
export function reminderTime(task: Task, kind: ReminderKind): string | null {
  return kind === 'remind' ? task.remindAt : task.dueAt;
}

/**
 * Pure rule: which reminders are due at `now` and not sent yet.
 * - Done and archived tasks never notify.
 * - A reminder counts as sent only for the exact time it was sent for, so changing
 *   `remindAt`/`dueAt` re-arms it.
 * - Past times (missed while the app was closed) are included.
 * Returned oldest first.
 */
export function computeDueReminders(
  now: Date,
  tasks: readonly Task[],
  sentFor: (taskId: string, kind: ReminderKind) => string | null,
): DueReminder[] {
  const nowIso = now.toISOString();
  const due: DueReminder[] = [];
  for (const task of tasks) {
    if (task.status === 'done' || task.archivedAt) continue;
    for (const kind of REMINDER_KINDS) {
      const at = reminderTime(task, kind);
      if (at === null || at > nowIso) continue;
      if (sentFor(task.id, kind) === at) continue;
      due.push({ taskId: task.id, kind, at });
    }
  }
  return due.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}
