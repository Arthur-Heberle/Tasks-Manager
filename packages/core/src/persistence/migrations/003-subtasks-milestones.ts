import type { Migration } from './index.js';

/** Subtasks (checklist inside a task), milestones, and the task → milestone link. */
export const migration003SubtasksMilestones: Migration = {
  version: 3,
  name: 'subtasks-milestones',
  up(db) {
    db.exec(`
      CREATE TABLE subtasks (
        id         TEXT PRIMARY KEY,
        task_id    TEXT NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
        title      TEXT NOT NULL CHECK (length(trim(title)) > 0),
        note       TEXT,
        done       INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
        position   INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX ix_subtasks_task ON subtasks (task_id, position);

      CREATE TABLE milestones (
        id          TEXT PRIMARY KEY,
        title       TEXT NOT NULL CHECK (length(trim(title)) > 0),
        description TEXT,
        date        TEXT NOT NULL,
        category_id TEXT NOT NULL REFERENCES categories (id),
        created_at  TEXT NOT NULL,
        updated_at  TEXT NOT NULL
      );
      CREATE INDEX ix_milestones_date ON milestones (date);

      ALTER TABLE tasks ADD COLUMN milestone_id TEXT REFERENCES milestones (id) ON DELETE SET NULL;
      CREATE INDEX ix_tasks_milestone ON tasks (milestone_id);
    `);
  },
};
