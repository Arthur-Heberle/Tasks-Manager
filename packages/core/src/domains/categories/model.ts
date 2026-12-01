export interface Category {
  id: string;
  name: string;
  color: string;
  /** True only for the permanent "Tasks" category. Identify it by this flag, never by name. */
  isDefault: boolean;
}

export interface CreateCategoryInput {
  name: string;
  color: string;
}

export interface UpdateCategoryPatch {
  name?: string;
  color?: string;
}

/** Seeded once, on first run. */
export const CATEGORY_SEEDS: ReadonlyArray<Omit<Category, 'id'>> = [
  { name: 'Tasks', color: '#64748B', isDefault: true },
  { name: 'Study', color: '#3B82F6', isDefault: false },
  { name: 'Work', color: '#F59E0B', isDefault: false },
  { name: 'Personal', color: '#22C55E', isDefault: false },
];
