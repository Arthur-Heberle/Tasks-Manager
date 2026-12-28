import type { Migration } from './index.js';

/** Hand-made shapes of the Board's arrows. `points` is a JSON list of { x, y }. */
export const migration005BoardArrows: Migration = {
  version: 5,
  name: 'board-arrows',
  up(db) {
    db.exec(`
      CREATE TABLE board_arrows (
        task_id      TEXT PRIMARY KEY REFERENCES tasks (id) ON DELETE CASCADE,
        milestone_id TEXT NOT NULL REFERENCES milestones (id) ON DELETE CASCADE,
        points       TEXT NOT NULL
      );
    `);
  },
};
