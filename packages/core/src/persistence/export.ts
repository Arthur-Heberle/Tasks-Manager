import type { BoardArrow, BoardPosition } from '../domains/boardLayout/model.js';
import type { Category } from '../domains/categories/model.js';
import type { Milestone } from '../domains/milestones/model.js';
import type { Note } from '../domains/notes/model.js';
import type { Subtask } from '../domains/subtasks/model.js';
import type { Task } from '../domains/tasks/model.js';
import { toBoardArrow, toBoardPosition } from './board-layout.sqlite-repository.js';
import { toCategory } from './category.sqlite-repository.js';
import type { Db } from './db.js';
import { schemaVersion } from './migrations/index.js';
import { toMilestone } from './milestone.sqlite-repository.js';
import { toNote } from './note.sqlite-repository.js';
import { toSubtask } from './subtask.sqlite-repository.js';
import { toTask } from './task.sqlite-repository.js';

export interface JsonExport {
  app: 'TaskBoard';
  schemaVersion: number;
  exportedAt: string;
  categories: Category[];
  /** Includes archived tasks. */
  tasks: Task[];
  notes: Note[];
  subtasks: Subtask[];
  milestones: Milestone[];
  /** Where tasks and milestones sit on the Board. */
  boardPositions: BoardPosition[];
  /** Hand-made shapes of the Board's arrows. */
  boardArrows: BoardArrow[];
}

/** Everything in the database as plain JSON (export only; there is no import). */
export function exportJson(db: Db, now: Date = new Date()): JsonExport {
  return db.transaction(() => ({
    app: 'TaskBoard' as const,
    schemaVersion: schemaVersion(db),
    exportedAt: now.toISOString(),
    categories: (db.prepare('SELECT * FROM categories ORDER BY rowid').all() as never[]).map(toCategory),
    tasks: (db.prepare('SELECT * FROM tasks ORDER BY rowid').all() as never[]).map(toTask),
    notes: (db.prepare('SELECT * FROM task_notes ORDER BY created_at, rowid').all() as never[]).map(toNote),
    subtasks: (db.prepare('SELECT * FROM subtasks ORDER BY task_id, position').all() as never[]).map(toSubtask),
    milestones: (db.prepare('SELECT * FROM milestones ORDER BY date, rowid').all() as never[]).map(toMilestone),
    boardPositions: (db.prepare('SELECT * FROM board_positions ORDER BY rowid').all() as never[]).map(toBoardPosition),
    boardArrows: (db.prepare('SELECT * FROM board_arrows ORDER BY rowid').all() as never[]).map(toBoardArrow),
  }))();
}
