import type { Migration } from './index.js';

/** Where each task and milestone sits on the Board (blackboard). A row belongs to exactly one of them. */
export const migration004BoardPositions: Migration = {
  version: 4,
  name: 'board-positions',
  up(db) {
    db.exec(`
      CREATE TABLE board_positions (
        task_id      TEXT UNIQUE REFERENCES tasks (id) ON DELETE CASCADE,
        milestone_id TEXT UNIQUE REFERENCES milestones (id) ON DELETE CASCADE,
        x            REAL NOT NULL,
        y            REAL NOT NULL,
        CHECK ((task_id IS NULL) <> (milestone_id IS NULL))
      );
    `);
  },
};
