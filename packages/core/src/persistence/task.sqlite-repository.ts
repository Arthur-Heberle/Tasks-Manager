import type { Task, TaskFilter, TaskStatus } from '../domains/tasks/model.js';
import type { TaskRepository } from '../domains/tasks/repository.js';
import type { Db } from './db.js';

interface TaskRow {
  id: string;
  title: string;
  description: string | null;
  status: string;
  category_id: string;
  priority: string;
  due_at: string | null;
  remind_at: string | null;
  position: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  archived_at: string | null;
  milestone_id: string | null;
}

export function toTask(r: TaskRow): Task {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    status: r.status as Task['status'],
    categoryId: r.category_id,
    priority: r.priority as Task['priority'],
    dueAt: r.due_at,
    remindAt: r.remind_at,
    position: r.position,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    completedAt: r.completed_at,
    archivedAt: r.archived_at,
    milestoneId: r.milestone_id ?? null,
  };
}

function toParams(t: Task) {
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    status: t.status,
    category_id: t.categoryId,
    priority: t.priority,
    due_at: t.dueAt,
    remind_at: t.remindAt,
    position: t.position,
    created_at: t.createdAt,
    updated_at: t.updatedAt,
    completed_at: t.completedAt,
    archived_at: t.archivedAt,
    milestone_id: t.milestoneId,
  };
}

const STATUS_ORDER = "CASE status WHEN 'todo' THEN 0 WHEN 'doing' THEN 1 ELSE 2 END";

export class SqliteTaskRepository implements TaskRepository {
  private readonly stmts;

  constructor(private readonly db: Db) {
    // Unicode-aware lower() so search behaves like JS toLocaleLowerCase (SQLite's lower() is ASCII-only).
    db.function('unicode_lower', { deterministic: true }, (v: unknown) =>
      typeof v === 'string' ? v.toLocaleLowerCase() : v,
    );
    this.stmts = {
      get: db.prepare('SELECT * FROM tasks WHERE id = ?'),
      column: db.prepare('SELECT * FROM tasks WHERE status = ? AND archived_at IS NULL ORDER BY position, rowid'),
      maxPos: db.prepare('SELECT MAX(position) AS m FROM tasks WHERE status = ?'),
      insert: db.prepare(`INSERT INTO tasks
        (id, title, description, status, category_id, priority, due_at, remind_at, position,
         created_at, updated_at, completed_at, archived_at, milestone_id)
        VALUES (@id, @title, @description, @status, @category_id, @priority, @due_at, @remind_at,
         @position, @created_at, @updated_at, @completed_at, @archived_at, @milestone_id)`),
      update: db.prepare(`UPDATE tasks SET
        title = @title, description = @description, status = @status, category_id = @category_id,
        priority = @priority, due_at = @due_at, remind_at = @remind_at, position = @position,
        created_at = @created_at, updated_at = @updated_at, completed_at = @completed_at,
        archived_at = @archived_at, milestone_id = @milestone_id
        WHERE id = @id`),
      delete: db.prepare('DELETE FROM tasks WHERE id = ?'),
      reassign: db.prepare('UPDATE tasks SET category_id = ? WHERE category_id = ?'),
    };
  }

  get(id: string): Task | null {
    const row = this.stmts.get.get(id) as TaskRow | undefined;
    return row ? toTask(row) : null;
  }

  list(filter: TaskFilter): Task[] {
    const where: string[] = [];
    const params: Record<string, string> = {};
    if (!filter.includeArchived) where.push('archived_at IS NULL');
    if (filter.status) {
      where.push('status = @status');
      params.status = filter.status;
    }
    if (filter.categoryId) {
      where.push('category_id = @categoryId');
      params.categoryId = filter.categoryId;
    }
    if (filter.milestoneId) {
      where.push('milestone_id = @milestoneId');
      params.milestoneId = filter.milestoneId;
    }
    if (filter.dueBefore) {
      where.push('due_at IS NOT NULL AND due_at < @dueBefore');
      params.dueBefore = filter.dueBefore;
    }
    if (filter.search) {
      where.push(
        "(instr(unicode_lower(title), @search) > 0 OR instr(unicode_lower(coalesce(description, '')), @search) > 0)",
      );
      params.search = filter.search.toLocaleLowerCase();
    }
    const sql = `SELECT * FROM tasks ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY ${STATUS_ORDER}, position, rowid`;
    return (this.db.prepare(sql).all(params) as TaskRow[]).map(toTask);
  }

  listColumn(status: TaskStatus): Task[] {
    return (this.stmts.column.all(status) as TaskRow[]).map(toTask);
  }

  maxPosition(status: TaskStatus): number | null {
    return (this.stmts.maxPos.get(status) as { m: number | null }).m;
  }

  insert(task: Task): void {
    this.stmts.insert.run(toParams(task));
  }

  update(task: Task): void {
    this.stmts.update.run(toParams(task));
  }

  /** Notes and reminder state cascade via foreign keys. */
  delete(id: string): void {
    this.stmts.delete.run(id);
  }

  reassignCategory(fromCategoryId: string, toCategoryId: string): void {
    this.stmts.reassign.run(toCategoryId, fromCategoryId);
  }
}
