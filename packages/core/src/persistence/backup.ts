import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from './db.js';

const BACKUP_FILE = /^tasks-\d{4}-\d{2}-\d{2}\.db$/;

function localDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Makes at most one backup per local day (`tasks-YYYY-MM-DD.db`) and keeps the newest `keep`.
 * Uses `VACUUM INTO`, which writes a consistent copy even while other processes use the DB.
 * Returns the new backup's path, or null if today's backup already exists.
 */
export function backupIfNeeded(db: Db, backupDir: string, keep = 7, now: Date = new Date()): string | null {
  mkdirSync(backupDir, { recursive: true });
  const target = join(backupDir, `tasks-${localDate(now)}.db`);
  let created: string | null = null;
  if (!existsSync(target)) {
    try {
      db.prepare('VACUUM INTO ?').run(target);
      created = target;
    } catch (err) {
      // Another process (desktop app or MCP server) made today's backup at the same moment.
      if (!existsSync(target)) throw err;
    }
  }
  pruneBackups(backupDir, keep);
  return created;
}

function pruneBackups(backupDir: string, keep: number): void {
  const files = readdirSync(backupDir)
    .filter((f) => BACKUP_FILE.test(f))
    .sort()
    .reverse();
  for (const old of files.slice(Math.max(keep, 0))) {
    rmSync(join(backupDir, old), { force: true });
  }
}
