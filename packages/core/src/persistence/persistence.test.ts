import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServices } from '../index.js';
import { buildServices } from '../services.js';
import { boardLayoutSuite, pureReminderSuite, serviceSuite } from '../testing/service-suite.js';
import { backupIfNeeded } from './backup.js';
import { IN_MEMORY, defaultDataDir, getDataVersion, openDatabase, sqliteTransactor } from './db.js';
import { createRepositories } from './index.js';
import { schemaVersion } from './migrations/index.js';
import { migration001Initial } from './migrations/001-initial.js';
import { migration002CategoryAbbreviation } from './migrations/002-category-abbreviation.js';
import { migration003SubtasksMilestones } from './migrations/003-subtasks-milestones.js';
import Database from 'better-sqlite3';

const makeSqlite = (now: () => Date) => {
  const db = openDatabase(IN_MEMORY);
  return buildServices(createRepositories(db), { now, newId: randomUUID, tx: sqliteTransactor(db) });
};
serviceSuite('sqlite', makeSqlite);
boardLayoutSuite('sqlite', makeSqlite);

pureReminderSuite();

describe('persistence (file database)', () => {
  let dir: string;
  let dbPath: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'taskboard-test-'));
    dbPath = join(dir, 'tasks.db');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('uses WAL, foreign keys and a busy timeout', () => {
    const db = openDatabase(dbPath);
    expect(db.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(db.pragma('busy_timeout', { simple: true })).toBe(5000);
    db.close();
  });

  it('migrations are idempotent and seeds are created only once', () => {
    const a = createServices(dbPath, { backup: false });
    const study = a.categories.findByName('Study')!;
    a.categories.delete(study.id);
    a.close();

    const b = createServices(dbPath, { backup: false });
    expect(schemaVersion(b.db)).toBe(5);
    expect(b.categories.list().map((c) => c.name)).toEqual(['Tasks', 'Personal', 'Work']);
    b.close();
  });

  it('migration 002 backfills abbreviations on an existing v1 database', () => {
    const v1 = new Database(dbPath);
    v1.exec('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)');
    v1.transaction(() => {
      migration001Initial.up(v1);
      v1.prepare("INSERT INTO schema_migrations VALUES (1, 'initial', '2026-01-01')").run();
      v1.prepare("INSERT INTO categories (id, name, color) VALUES ('g', 'Gym Time', '#000000')").run();
      v1.prepare("UPDATE categories SET name = 'Inbox' WHERE is_default = 1").run();
    })();
    v1.close();

    const s = createServices(dbPath, { backup: false });
    expect(schemaVersion(s.db)).toBe(5);
    expect(Object.fromEntries(s.categories.list().map((c) => [c.name, c.abbreviation]))).toEqual({
      Inbox: 'inb',
      'Gym Time': 'gym',
      Personal: 'prs',
      Study: 'sdy',
      Work: 'wrk',
    });
    s.close();
  });

  it('the DB enforces a single default category', () => {
    const db = openDatabase(dbPath);
    expect(() =>
      db.prepare("INSERT INTO categories (id, name, color, is_default) VALUES ('x', 'Other', '#000000', 1)").run(),
    ).toThrow(/UNIQUE/);
    db.close();
  });

  it('data_version changes when another connection writes', () => {
    const desktop = createServices(dbPath, { backup: false });
    const mcp = createServices(dbPath, { backup: false });
    const before = desktop.getDataVersion();
    desktop.tasks.create({ title: 'own write' });
    expect(desktop.getDataVersion()).toBe(before);
    mcp.tasks.create({ title: 'from claude' });
    expect(desktop.getDataVersion()).not.toBe(before);
    expect(desktop.tasks.list().map((t) => t.title)).toEqual(['own write', 'from claude']);
    desktop.close();
    mcp.close();
  });

  it('migration 003 adds subtasks to an existing v2 database with tasks', () => {
    const v2 = new Database(dbPath);
    v2.exec('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)');
    v2.transaction(() => {
      migration001Initial.up(v2);
      migration002CategoryAbbreviation.up(v2);
      v2.prepare("INSERT INTO schema_migrations VALUES (1, 'initial', '2026-01-01'), (2, 'abbr', '2026-01-01')").run();
      v2.prepare(`INSERT INTO tasks (id, title, category_id, position, created_at, updated_at)
        SELECT 'old', 'old task', id, 0, '2026-01-01', '2026-01-01' FROM categories WHERE is_default = 1`).run();
    })();
    v2.close();

    const s = createServices(dbPath, { backup: false });
    expect(schemaVersion(s.db)).toBe(5);
    expect(s.tasks.get('old')!.title).toBe('old task');
    s.subtasks.add('old', 'step');
    expect(s.subtasks.countsByTask()).toEqual({ old: { done: 0, total: 1 } });
    s.close();
  });

  it('migrations 004 and 005 add board positions and arrows to an existing v3 database and keeps its data', () => {
    const v3 = new Database(dbPath);
    v3.exec('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)');
    v3.transaction(() => {
      for (const m of [migration001Initial, migration002CategoryAbbreviation, migration003SubtasksMilestones]) {
        m.up(v3);
        v3.prepare('INSERT INTO schema_migrations VALUES (?, ?, ?)').run(m.version, m.name, '2026-01-01');
      }
      v3.prepare(`INSERT INTO milestones (id, title, date, category_id, created_at, updated_at)
        SELECT 'ms', 'v1', '2026-02-01', id, '2026-01-01', '2026-01-01' FROM categories WHERE is_default = 1`).run();
      v3.prepare(`INSERT INTO tasks (id, title, category_id, position, created_at, updated_at, milestone_id)
        SELECT 'old', 'old task', id, 0, '2026-01-01', '2026-01-01', 'ms' FROM categories WHERE is_default = 1`).run();
    })();
    v3.close();

    const s = createServices(dbPath, { backup: false });
    expect(schemaVersion(s.db)).toBe(5);
    expect(s.tasks.get('old')).toMatchObject({ title: 'old task', milestoneId: 'ms' });
    expect(s.boardLayout.list()).toEqual([]);
    s.boardLayout.set([{ kind: 'task', id: 'old', x: 1, y: 2 }]);
    s.boardLayout.setArrow({ taskId: 'old', milestoneId: 'ms', points: [{ x: 0.5, y: 0.25 }] });
    s.close();
    const again = createServices(dbPath, { backup: false });
    expect(again.boardLayout.list()).toEqual([{ kind: 'task', id: 'old', x: 1, y: 2 }]);
    expect(again.exportJson().boardArrows).toEqual([{ taskId: 'old', milestoneId: 'ms', points: [{ x: 0.5, y: 0.25 }] }]);
    again.close();
  });

  it('purging a task cascades notes, subtasks and reminder state at the DB level', () => {
    const s = createServices(dbPath, { backup: false });
    const t = s.tasks.create({ title: 'x', remindAt: '2026-01-01T00:00:00Z' });
    s.notes.add(t.id, 'n', 'claude');
    s.subtasks.add(t.id, 'step');
    s.reminders.markSent(t.id, 'remind');
    s.tasks.purge(t.id);
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM task_notes').get()).toEqual({ n: 0 });
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM subtasks').get()).toEqual({ n: 0 });
    expect(s.db.prepare('SELECT COUNT(*) AS n FROM reminders_sent').get()).toEqual({ n: 0 });
    s.close();
  });

  it('search is case-insensitive for accented text', () => {
    const s = createServices(dbPath, { backup: false });
    s.tasks.create({ title: 'Revisar AÇÃO do contrato' });
    s.tasks.create({ title: 'Outra coisa', description: 'Lição de casa' });
    expect(s.tasks.list({ search: 'ação' }).map((t) => t.title)).toEqual(['Revisar AÇÃO do contrato']);
    expect(s.tasks.list({ search: 'LIÇÃO' }).map((t) => t.title)).toEqual(['Outra coisa']);
    s.close();
  });

  it('a failed transaction rolls back everything', () => {
    const s = createServices(dbPath, { backup: false });
    const tx = sqliteTransactor(s.db);
    expect(() =>
      tx.run(() => {
        s.tasks.create({ title: 'will be rolled back' });
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(s.tasks.list()).toEqual([]);
    s.close();
  });

  it('exports everything as JSON, archived tasks included', () => {
    const s = createServices(dbPath, { backup: false });
    const t = s.tasks.create({ title: 'archived one' });
    s.notes.add(t.id, 'note', 'me');
    s.subtasks.add(t.id, 'step');
    s.milestones.create({ title: 'M', date: '2026-02-01T00:00:00Z' });
    s.boardLayout.set([{ kind: 'task', id: t.id, x: 3, y: 4 }]);
    s.tasks.delete(t.id);
    const data = s.exportJson();
    expect(data).toMatchObject({ app: 'TaskBoard', schemaVersion: 5 });
    expect(data.categories).toHaveLength(4);
    expect(data.tasks.map((x) => x.title)).toEqual(['archived one']);
    expect(data.tasks[0]!.archivedAt).not.toBeNull();
    expect(data.notes.map((n) => n.body)).toEqual(['note']);
    expect(data.subtasks.map((x) => [x.title, x.done])).toEqual([['step', false]]);
    expect(data.milestones.map((x) => x.title)).toEqual(['M']);
    expect(data.boardPositions).toEqual([{ kind: 'task', id: t.id, x: 3, y: 4 }]);
    expect(data.tasks[0]!.milestoneId).toBeNull();
    expect(() => JSON.stringify(data)).not.toThrow();
    s.close();
  });

  describe('backups', () => {
    it('makes one backup per day and keeps the last 7', () => {
      const db = openDatabase(dbPath);
      const backups = join(dir, 'backups');
      for (let day = 1; day <= 9; day++) {
        const d = new Date(2026, 0, day, 12);
        expect(backupIfNeeded(db, backups, 7, d)).toBe(join(backups, `tasks-2026-01-0${day}.db`));
        expect(backupIfNeeded(db, backups, 7, d)).toBeNull();
      }
      expect(readdirSync(backups).sort()).toEqual([
        'tasks-2026-01-03.db',
        'tasks-2026-01-04.db',
        'tasks-2026-01-05.db',
        'tasks-2026-01-06.db',
        'tasks-2026-01-07.db',
        'tasks-2026-01-08.db',
        'tasks-2026-01-09.db',
      ]);
      db.close();
    });

    it('a backup is a readable copy of the data', () => {
      const s = createServices(dbPath, { backup: false });
      s.tasks.create({ title: 'keep me' });
      const file = backupIfNeeded(s.db, join(dir, 'backups'))!;
      s.close();
      const copy = createServices(file, { backup: false });
      expect(copy.tasks.list().map((t) => t.title)).toEqual(['keep me']);
      copy.close();
    });

    it('createServices backs up on open by default, next to the DB', () => {
      createServices(dbPath).close();
      expect(readdirSync(join(dir, 'backups'))).toHaveLength(1);
    });

    it('ignores unrelated files when pruning', () => {
      const backups = join(dir, 'backups');
      const db = openDatabase(dbPath);
      backupIfNeeded(db, backups, 7, new Date(2026, 0, 1));
      writeFileSync(join(backups, 'notes.txt'), 'x');
      backupIfNeeded(db, backups, 1, new Date(2026, 0, 2));
      expect(readdirSync(backups).sort()).toEqual(['notes.txt', 'tasks-2026-01-02.db']);
      db.close();
    });
  });

  it(
    'several processes can write at the same time without "database is locked"',
    async () => {
      const here = dirname(fileURLToPath(import.meta.url));
      const dist = resolve(here, '../../dist/index.js');
      expect(existsSync(dist), 'run `npm run build -w @taskboard/core` first').toBe(true);
      createServices(dbPath, { backup: false }).close();

      const PROCESSES = 4;
      const WRITES = 150;
      const script = `
        const { createServices } = await import(${JSON.stringify(pathToFileURL(dist).href)});
        const s = createServices(${JSON.stringify(dbPath)}, { backup: false });
        for (let i = 0; i < ${WRITES}; i++) {
          const t = s.tasks.create({ title: 'p' + process.pid + '-' + i });
          if (i % 3 === 0) s.tasks.move(t.id, 'doing', 0);
          if (i % 5 === 0) s.notes.add(t.id, 'note', 'claude');
        }
        s.close();
      `;
      const runs = Array.from({ length: PROCESSES }, () =>
        new Promise<{ code: number | null; stderr: string }>((done) => {
          const child = spawn(process.execPath, ['--input-type=module', '-e', script]);
          let stderr = '';
          child.stderr.on('data', (c) => (stderr += c));
          child.on('close', (code) => done({ code, stderr }));
        }),
      );
      const results = await Promise.all(runs);
      for (const r of results) expect(r, r.stderr).toMatchObject({ code: 0 });

      const s = createServices(dbPath, { backup: false });
      expect(s.tasks.list()).toHaveLength(PROCESSES * WRITES);
      const doing = s.tasks.list({ status: 'doing' }).map((t) => t.position);
      expect(doing).toEqual(doing.map((_, i) => i));
      expect(getDataVersion(s.db)).toBeTypeOf('number');
      s.close();
    },
    60_000,
  );
});

describe('defaultDataDir', () => {
  it('is %APPDATA%\TaskBoard on Windows', () => {
    expect(defaultDataDir('win32', { APPDATA: 'C:\Users\me\AppData\Roaming' }, 'C:\Users\me')).toBe(
      join('C:\Users\me\AppData\Roaming', 'TaskBoard'),
    );
  });

  it('is ~/TaskBoard on Linux, even when APPDATA is set', () => {
    expect(defaultDataDir('linux', { APPDATA: '/somewhere' }, '/home/me')).toBe(join('/home/me', 'TaskBoard'));
  });
});
