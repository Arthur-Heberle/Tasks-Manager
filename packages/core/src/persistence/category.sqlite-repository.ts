import type { Category } from '../domains/categories/model.js';
import type { CategoryRepository } from '../domains/categories/repository.js';
import type { Db } from './db.js';

interface CategoryRow {
  id: string;
  name: string;
  color: string;
  abbreviation: string;
  is_default: number;
}

export function toCategory(r: CategoryRow): Category {
  return { id: r.id, name: r.name, color: r.color, abbreviation: r.abbreviation, isDefault: r.is_default === 1 };
}

export class SqliteCategoryRepository implements CategoryRepository {
  private readonly stmts;

  constructor(db: Db) {
    this.stmts = {
      get: db.prepare('SELECT * FROM categories WHERE id = ?'),
      getDefault: db.prepare('SELECT * FROM categories WHERE is_default = 1'),
      list: db.prepare('SELECT * FROM categories ORDER BY rowid'),
      insert: db.prepare(
        'INSERT INTO categories (id, name, color, abbreviation, is_default) VALUES (@id, @name, @color, @abbreviation, @is_default)',
      ),
      update: db.prepare(
        'UPDATE categories SET name = @name, color = @color, abbreviation = @abbreviation, is_default = @is_default WHERE id = @id',
      ),
      delete: db.prepare('DELETE FROM categories WHERE id = ?'),
    };
  }

  get(id: string): Category | null {
    const row = this.stmts.get.get(id) as CategoryRow | undefined;
    return row ? toCategory(row) : null;
  }

  getDefault(): Category | null {
    const row = this.stmts.getDefault.get() as CategoryRow | undefined;
    return row ? toCategory(row) : null;
  }

  list(): Category[] {
    return (this.stmts.list.all() as CategoryRow[]).map(toCategory);
  }

  insert(c: Category): void {
    this.stmts.insert.run(toRow(c));
  }

  update(c: Category): void {
    this.stmts.update.run(toRow(c));
  }

  delete(id: string): void {
    this.stmts.delete.run(id);
  }
}

function toRow(c: Category): CategoryRow {
  return { id: c.id, name: c.name, color: c.color, abbreviation: c.abbreviation, is_default: c.isDefault ? 1 : 0 };
}
