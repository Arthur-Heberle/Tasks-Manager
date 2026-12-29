import { dirname, join } from 'node:path';
import {
  IN_MEMORY,
  backupIfNeeded,
  createRepositories,
  defaultDbPath,
  exportJson,
  getDataVersion,
  openDatabase,
  sqliteTransactor,
  type Db,
  type JsonExport,
} from './persistence/index.js';
import { buildServices, type Services } from './services.js';
import { defaultRuntime } from './shared/runtime.js';

export interface TaskBoard extends Services {
  db: Db;
  dbPath: string;
  /** Changes when another process writes to the DB. Poll it to refresh the UI. */
  getDataVersion(): number;
  exportJson(): JsonExport;
  close(): void;
}

export interface CreateServicesOptions {
  /** Daily automatic backup on open (default true for file databases). */
  backup?: boolean;
  /** Default: `<db folder>\backups`. */
  backupDir?: string;
  /** Where backup problems are reported (default: stderr, which is safe for the MCP server). */
  onBackupError?: (err: unknown) => void;
}

/** Composition root used by the desktop app and the MCP server. */
export function createServices(dbPath: string = defaultDbPath(), options: CreateServicesOptions = {}): TaskBoard {
  const db = openDatabase(dbPath);
  if (dbPath !== IN_MEMORY && options.backup !== false) {
    try {
      backupIfNeeded(db, options.backupDir ?? join(dirname(dbPath), 'backups'));
    } catch (err) {
      (options.onBackupError ?? ((e) => console.error('[taskboard] backup failed:', e)))(err);
    }
  }
  const services = buildServices(createRepositories(db), defaultRuntime(sqliteTransactor(db)));
  return {
    ...services,
    db,
    dbPath,
    getDataVersion: () => getDataVersion(db),
    exportJson: () => exportJson(db),
    close: () => db.close(),
  };
}

export { buildServices, type Repositories, type Services } from './services.js';
export * from './persistence/index.js';
export * from './shared/errors.js';
export { defaultRuntime, immediateTransactor, type Runtime, type Transactor } from './shared/runtime.js';
export * from './domains/categories/model.js';
export * from './domains/tasks/model.js';
export * from './domains/tasks/sort.js';
export * from './domains/tasks/defaultDue.js';
export * from './domains/notes/model.js';
export * from './domains/reminders/model.js';
export * from './domains/subtasks/model.js';
export * from './domains/milestones/model.js';
export * from './domains/milestones/done.js';
export * from './domains/boardLayout/model.js';
export { CategoryService } from './domains/categories/service.js';
export { TaskService } from './domains/tasks/service.js';
export { NoteService } from './domains/notes/service.js';
export { ReminderService } from './domains/reminders/service.js';
export { SubtaskService } from './domains/subtasks/service.js';
export { MilestoneService } from './domains/milestones/service.js';
export { BoardLayoutService } from './domains/boardLayout/service.js';
