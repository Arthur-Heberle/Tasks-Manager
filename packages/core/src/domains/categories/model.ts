export interface Category {
  id: string;
  name: string;
  color: string;
  /** Short label shown on cards (e.g. "sdy"). 1–4 characters, lowercase, not unique. */
  abbreviation: string;
  /** True only for the permanent "Tasks" category. Identify it by this flag, never by name. */
  isDefault: boolean;
}

export interface CreateCategoryInput {
  name: string;
  color: string;
  /** Defaults to `defaultAbbreviation(name)`. */
  abbreviation?: string;
}

export interface UpdateCategoryPatch {
  name?: string;
  color?: string;
  abbreviation?: string;
}

export const ABBREVIATION_MAX_LENGTH = 4;

/** First 3 letters/digits of the name, lowercased ("Gym" → "gym"). */
export function defaultAbbreviation(name: string): string {
  const trimmed = name.trim();
  const alnum = Array.from(trimmed.replace(/[^\p{L}\p{N}]/gu, ''));
  const source = alnum.length ? alnum : Array.from(trimmed.replace(/\s/g, ''));
  return source.slice(0, 3).join('').toLocaleLowerCase();
}

/** Seeded once, on first run. */
export const CATEGORY_SEEDS: ReadonlyArray<Omit<Category, 'id'>> = [
  { name: 'Tasks', color: '#64748B', abbreviation: 'tsk', isDefault: true },
  { name: 'Study', color: '#3B82F6', abbreviation: 'sdy', isDefault: false },
  { name: 'Work', color: '#F59E0B', abbreviation: 'wrk', isDefault: false },
  { name: 'Personal', color: '#22C55E', abbreviation: 'prs', isDefault: false },
];
