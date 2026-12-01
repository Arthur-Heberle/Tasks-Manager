import type { ReminderKind } from './model.js';

/** Remembers which task time each reminder was last sent for. */
export interface ReminderRepository {
  /** The task time (ISO) the reminder was last sent for, or null if never sent. */
  getSentFor(taskId: string, kind: ReminderKind): string | null;
  markSent(taskId: string, kind: ReminderKind, sentFor: string, sentAt: string): void;
}
