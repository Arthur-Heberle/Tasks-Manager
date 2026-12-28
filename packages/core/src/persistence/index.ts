import type { Repositories } from '../services.js';
import { SqliteBoardLayoutRepository } from './board-layout.sqlite-repository.js';
import { SqliteCategoryRepository } from './category.sqlite-repository.js';
import type { Db } from './db.js';
import { SqliteMilestoneRepository } from './milestone.sqlite-repository.js';
import { SqliteNoteRepository } from './note.sqlite-repository.js';
import { SqliteSubtaskRepository } from './subtask.sqlite-repository.js';
import { SqliteReminderRepository } from './reminder.sqlite-repository.js';
import { SqliteTaskRepository } from './task.sqlite-repository.js';

export function createRepositories(db: Db): Repositories {
  return {
    tasks: new SqliteTaskRepository(db),
    categories: new SqliteCategoryRepository(db),
    notes: new SqliteNoteRepository(db),
    reminders: new SqliteReminderRepository(db),
    subtasks: new SqliteSubtaskRepository(db),
    milestones: new SqliteMilestoneRepository(db),
    boardLayout: new SqliteBoardLayoutRepository(db),
  };
}

export { backupIfNeeded } from './backup.js';
export {
  IN_MEMORY,
  defaultDataDir,
  defaultDbPath,
  getDataVersion,
  openDatabase,
  sqliteTransactor,
  type Db,
} from './db.js';
export { exportJson, type JsonExport } from './export.js';
