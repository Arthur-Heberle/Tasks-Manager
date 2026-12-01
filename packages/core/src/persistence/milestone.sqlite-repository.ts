import type { Milestone } from '../domains/milestones/model.js';
import type { MilestoneRepository } from '../domains/milestones/repository.js';
import type { Db } from './db.js';

interface MilestoneRow {
  id: string;
  title: string;
  description: string | null;
  date: string;
  category_id: string;
  created_at: string;
  updated_at: string;
}

export function toMilestone(r: MilestoneRow): Milestone {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    date: r.date,
    categoryId: r.category_id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function toParams(m: Milestone): MilestoneRow {
  return {
    id: m.id,
    title: m.title,
    description: m.description,
    date: m.date,
    category_id: m.categoryId,
    created_at: m.createdAt,
    updated_at: m.updatedAt,
  };
}

export class SqliteMilestoneRepository implements MilestoneRepository {
  private readonly stmts;

  constructor(db: Db) {
    this.stmts = {
      get: db.prepare('SELECT * FROM milestones WHERE id = ?'),
      list: db.prepare('SELECT * FROM milestones ORDER BY date, rowid'),
      insert: db.prepare(`INSERT INTO milestones (id, title, description, date, category_id, created_at, updated_at)
        VALUES (@id, @title, @description, @date, @category_id, @created_at, @updated_at)`),
      update: db.prepare(`UPDATE milestones SET title = @title, description = @description, date = @date,
        category_id = @category_id, created_at = @created_at, updated_at = @updated_at WHERE id = @id`),
      delete: db.prepare('DELETE FROM milestones WHERE id = ?'),
      reassign: db.prepare('UPDATE milestones SET category_id = ? WHERE category_id = ?'),
    };
  }

  get(id: string): Milestone | null {
    const row = this.stmts.get.get(id) as MilestoneRow | undefined;
    return row ? toMilestone(row) : null;
  }

  list(): Milestone[] {
    return (this.stmts.list.all() as MilestoneRow[]).map(toMilestone);
  }

  insert(m: Milestone): void {
    this.stmts.insert.run(toParams(m));
  }

  update(m: Milestone): void {
    this.stmts.update.run(toParams(m));
  }

  /** Linked tasks are unlinked by `ON DELETE SET NULL`. */
  delete(id: string): void {
    this.stmts.delete.run(id);
  }

  reassignCategory(fromCategoryId: string, toCategoryId: string): void {
    this.stmts.reassign.run(toCategoryId, fromCategoryId);
  }
}
