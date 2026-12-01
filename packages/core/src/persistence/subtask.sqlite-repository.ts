import type { Subtask, SubtaskCount } from '../domains/subtasks/model.js';
import type { SubtaskRepository } from '../domains/subtasks/repository.js';
import type { Db } from './db.js';

interface SubtaskRow {
  id: string;
  task_id: string;
  title: string;
  note: string | null;
  done: number;
  position: number;
  created_at: string;
  updated_at: string;
}

export function toSubtask(r: SubtaskRow): Subtask {
  return {
    id: r.id,
    taskId: r.task_id,
    title: r.title,
    note: r.note,
    done: r.done === 1,
    position: r.position,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function toRow(s: Subtask): SubtaskRow {
  return {
    id: s.id,
    task_id: s.taskId,
    title: s.title,
    note: s.note,
    done: s.done ? 1 : 0,
    position: s.position,
    created_at: s.createdAt,
    updated_at: s.updatedAt,
  };
}

export class SqliteSubtaskRepository implements SubtaskRepository {
  private readonly stmts;

  constructor(db: Db) {
    this.stmts = {
      get: db.prepare('SELECT * FROM subtasks WHERE id = ?'),
      listForTask: db.prepare('SELECT * FROM subtasks WHERE task_id = ? ORDER BY position, rowid'),
      counts: db.prepare('SELECT task_id, SUM(done) AS done, COUNT(*) AS total FROM subtasks GROUP BY task_id'),
      insert: db.prepare(`INSERT INTO subtasks (id, task_id, title, note, done, position, created_at, updated_at)
        VALUES (@id, @task_id, @title, @note, @done, @position, @created_at, @updated_at)`),
      update: db.prepare(`UPDATE subtasks SET title = @title, note = @note, done = @done, position = @position,
        updated_at = @updated_at WHERE id = @id`),
      delete: db.prepare('DELETE FROM subtasks WHERE id = ?'),
    };
  }

  get(id: string): Subtask | null {
    const row = this.stmts.get.get(id) as SubtaskRow | undefined;
    return row ? toSubtask(row) : null;
  }

  listForTask(taskId: string): Subtask[] {
    return (this.stmts.listForTask.all(taskId) as SubtaskRow[]).map(toSubtask);
  }

  countsByTask(): Record<string, SubtaskCount> {
    const out: Record<string, SubtaskCount> = {};
    for (const r of this.stmts.counts.all() as { task_id: string; done: number; total: number }[]) {
      out[r.task_id] = { done: r.done, total: r.total };
    }
    return out;
  }

  insert(s: Subtask): void {
    this.stmts.insert.run(toRow(s));
  }

  update(s: Subtask): void {
    this.stmts.update.run({
      id: s.id,
      title: s.title,
      note: s.note,
      done: s.done ? 1 : 0,
      position: s.position,
      updated_at: s.updatedAt,
    });
  }

  delete(id: string): void {
    this.stmts.delete.run(id);
  }
}
