import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Transactor } from '../shared/runtime.js';
import { runMigrations } from './migrations/index.js';

export type Db = Database.Database;

export const IN_MEMORY = ':memory:';

/**
 * Where TaskBoard keeps its data: `%APPDATA%\TaskBoard` on Windows, `~/TaskBoard` on Linux.
 * The arguments exist for tests.
 */
export function defaultDataDir(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
): string {
  if (platform === 'win32') return join(env.APPDATA ?? home, 'TaskBoard');
  return join(home, 'TaskBoard');
}

export function defaultDbPath(): string {
  return join(defaultDataDir(), 'tasks.db');
}

/** Opens (or creates) the database in WAL mode with a busy timeout and runs migrations. */
export function openDatabase(path: string = defaultDbPath()): Db {
  if (path !== IN_MEMORY) mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma('busy_timeout = 5000');
  if (path !== IN_MEMORY) db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');
  runMigrations(db);
  return db;
}

/**
 * Changes when **another connection** commits a write. The desktop app polls this to
 * detect changes made by the MCP server (and vice versa).
 */
export function getDataVersion(db: Db): number {
  return db.pragma('data_version', { simple: true }) as number;
}

/** Write transactions start with BEGIN IMMEDIATE; nested calls become savepoints. */
export function sqliteTransactor(db: Db): Transactor {
  return { run: (fn) => db.transaction(fn).immediate() };
}
