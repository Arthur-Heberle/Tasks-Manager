import type { ReminderKind } from '../domains/reminders/model.js';
import type { ReminderRepository } from '../domains/reminders/repository.js';
import type { Db } from './db.js';

export class SqliteReminderRepository implements ReminderRepository {
  private readonly stmts;

  constructor(db: Db) {
    this.stmts = {
      get: db.prepare('SELECT sent_for FROM reminders_sent WHERE task_id = ? AND kind = ?'),
      upsert: db.prepare(`INSERT INTO reminders_sent (task_id, kind, sent_for, sent_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (task_id, kind) DO UPDATE SET sent_for = excluded.sent_for, sent_at = excluded.sent_at`),
    };
  }

  getSentFor(taskId: string, kind: ReminderKind): string | null {
    const row = this.stmts.get.get(taskId, kind) as { sent_for: string } | undefined;
    return row?.sent_for ?? null;
  }

  markSent(taskId: string, kind: ReminderKind, sentFor: string, sentAt: string): void {
    this.stmts.upsert.run(taskId, kind, sentFor, sentAt);
  }
}
