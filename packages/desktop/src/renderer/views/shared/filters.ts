import type { Category, Task } from '../../../shared/api.js';

export interface TaskFilters {
  /** Empty = all categories. */
  categoryIds: ReadonlySet<string>;
  search: string;
}

export function filterTasks(tasks: readonly Task[], filters: TaskFilters): Task[] {
  const q = filters.search.trim().toLocaleLowerCase();
  return tasks.filter(
    (t) =>
      (filters.categoryIds.size === 0 || filters.categoryIds.has(t.categoryId)) &&
      (!q || t.title.toLocaleLowerCase().includes(q) || (t.description ?? '').toLocaleLowerCase().includes(q)),
  );
}

/** Quick-add category: the selected chip when exactly one is selected, else the default category. */
export function quickAddCategoryId(selected: ReadonlySet<string>, categories: readonly Category[]): string | undefined {
  if (selected.size === 1) {
    const [only] = selected;
    if (categories.some((c) => c.id === only)) return only;
  }
  return categories.find((c) => c.isDefault)?.id;
}
