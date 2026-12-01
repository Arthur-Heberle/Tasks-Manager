import { defaultAbbreviation } from '../../domains/categories/model.js';
import type { Migration } from './index.js';

/** Fixed abbreviations for the seed categories (matched by their original names). */
const SEED_ABBREVIATIONS: Record<string, string> = {
  tasks: 'tsk',
  study: 'sdy',
  work: 'wrk',
  personal: 'prs',
};

export const migration002CategoryAbbreviation: Migration = {
  version: 2,
  name: 'category-abbreviation',
  up(db) {
    db.exec(`ALTER TABLE categories ADD COLUMN abbreviation TEXT NOT NULL DEFAULT ''`);
    const rows = db.prepare('SELECT id, name FROM categories').all() as { id: string; name: string }[];
    const set = db.prepare('UPDATE categories SET abbreviation = ? WHERE id = ?');
    for (const row of rows) {
      set.run(SEED_ABBREVIATIONS[row.name.trim().toLocaleLowerCase()] ?? defaultAbbreviation(row.name), row.id);
    }
  },
};
