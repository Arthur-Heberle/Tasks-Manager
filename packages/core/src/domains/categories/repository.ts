import type { Category } from './model.js';

export interface CategoryRepository {
  get(id: string): Category | null;
  getDefault(): Category | null;
  list(): Category[];
  insert(category: Category): void;
  update(category: Category): void;
  delete(id: string): void;
}
