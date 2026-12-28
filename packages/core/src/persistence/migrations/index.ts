import type Database from 'better-sqlite3';
import { migration001Initial } from './001-initial.js';
import { migration002CategoryAbbreviation } from './002-category-abbreviation.js';
import { migration003SubtasksMilestones } from './003-subtasks-milestones.js';
import { migration004BoardPositions } from './004-board-positions.js';
import { migration005BoardArrows } from './005-board-arrows.js';
import { migration006ResetBoardArrows } from './006-reset-board-arrows.js';

export interface Migration {
  version: number;
  name: string;
  up(db: Database.Database): void;
}

/** Append new migrations here. Never edit one that has shipped. */
export const MIGRATIONS: readonly Migration[] = [
  migration001Initial,
  migration002CategoryAbbreviation,
  migration003SubtasksMilestones,
  migration004BoardPositions,
  migration005BoardArrows,
  migration006ResetBoardArrows,
];

/**
 * Applies pending migrations. Safe to run on every open and from two processes at once:
 * each migration runs in its own BEGIN IMMEDIATE transaction and re-checks the version inside it.
 */
export function runMigrations(db: Database.Database): void {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version    INTEGER PRIMARY KEY,
    name       TEXT NOT NULL,
    applied_at TEXT NOT NULL
  )`);
  const isApplied = db.prepare('SELECT 1 FROM schema_migrations WHERE version = ?');
  const record = db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)');
  for (const m of MIGRATIONS) {
    db.transaction(() => {
      if (isApplied.get(m.version)) return;
      m.up(db);
      record.run(m.version, m.name, new Date().toISOString());
    }).immediate();
  }
}

export function schemaVersion(db: Database.Database): number {
  const row = db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get() as { v: number | null };
  return row.v ?? 0;
}
