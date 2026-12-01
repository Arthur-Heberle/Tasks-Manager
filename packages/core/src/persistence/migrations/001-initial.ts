import { randomUUID } from 'node:crypto';
import { CATEGORY_SEEDS } from '../../domains/categories/model.js';
import type { Migration } from './index.js';

export const migration001Initial: Migration = {
  version: 1,
  name: 'initial',
  up(db) {
    db.exec(`
      CREATE TABLE categories (
        id         TEXT PRIMARY KEY,
        name       TEXT NOT NULL,
        color      TEXT NOT NULL,
        is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1))
      );
      CREATE UNIQUE INDEX ux_categories_name ON categories (name COLLATE NOCASE);
      -- At most one default category.
      CREATE UNIQUE INDEX ux_categories_default ON categories (is_default) WHERE is_default = 1;

      CREATE TABLE tasks (
        id           TEXT PRIMARY KEY,
        title        TEXT NOT NULL CHECK (length(trim(title)) > 0),
        description  TEXT,
        status       TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'done')),
        category_id  TEXT NOT NULL REFERENCES categories (id),
        priority     TEXT NOT NULL DEFAULT 'med' CHECK (priority IN ('low', 'med', 'high')),
        due_at       TEXT,
        remind_at    TEXT,
        position     INTEGER NOT NULL,
        created_at   TEXT NOT NULL,
        updated_at   TEXT NOT NULL,
        completed_at TEXT,
        archived_at  TEXT
      );
      CREATE INDEX ix_tasks_status_position ON tasks (status, position);
      CREATE INDEX ix_tasks_category ON tasks (category_id);

      CREATE TABLE task_notes (
        id         TEXT PRIMARY KEY,
        task_id    TEXT NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
        body       TEXT NOT NULL CHECK (length(trim(body)) > 0),
        author     TEXT NOT NULL CHECK (author IN ('me', 'claude')),
        created_at TEXT NOT NULL,
        updated_at TEXT
      );
      CREATE INDEX ix_task_notes_task ON task_notes (task_id, created_at);

      -- Which task time each reminder was last sent for (re-arms when the time changes).
      CREATE TABLE reminders_sent (
        task_id  TEXT NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
        kind     TEXT NOT NULL CHECK (kind IN ('remind', 'due')),
        sent_for TEXT NOT NULL,
        sent_at  TEXT NOT NULL,
        PRIMARY KEY (task_id, kind)
      );
    `);
    const insert = db.prepare('INSERT INTO categories (id, name, color, is_default) VALUES (?, ?, ?, ?)');
    for (const seed of CATEGORY_SEEDS) {
      insert.run(randomUUID(), seed.name, seed.color, seed.isDefault ? 1 : 0);
    }
  },
};
