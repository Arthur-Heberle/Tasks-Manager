# Domain: persistence

## Purpose
Store everything in a local SQLite database shared by the desktop app and the MCP server.

## Responsibilities
- Open/create the DB at `%APPDATA%\TaskBoard\tasks.db` (Windows) or `~/TaskBoard/tasks.db` (Linux) (`defaultDataDir`), in WAL mode with `busy_timeout`.
- Run versioned migrations on open.
- Implement repository interfaces: `TaskRepository`, `CategoryRepository`,
  `NoteRepository`, plus reminder sent-state.
- Daily automatic backup: on the first DB open of each day (desktop app or MCP), copy the DB to
  `<data folder>/backups/` and keep the last 7 backups.
- JSON export of all data (export only, no import). Triggered from the desktop app.
- Expose a change signal (`PRAGMA data_version`) so the desktop app can detect writes made by
  other processes.

## Out of scope
- Business rules (they live in the domains).

## Data / model
Tables: `tasks`, `categories`, `task_notes`, `schema_migrations` (+ reminder sent-state).
Fields as defined in each domain doc. Foreign keys enabled. Notes cascade on task delete.
At most one category has `is_default = 1` (the permanent **Tasks** category, seeded by migration).

## Public contract
- `openDatabase(path?) → Db`
- `createRepositories(db) → { tasks, categories, notes, reminders }`
- `getDataVersion(db) → number`
- `backupIfNeeded(db, backupDir, keep = 7) → string | null` (path of the new backup, if made)
- `exportJson(db) → object` (all categories, tasks incl. archived, notes, subtasks, milestones, board positions, board arrows)

## Depends on
- domain repository interfaces

## Used by
- `core/src/index.ts` composition (`createServices`), which is used by desktop and mcp

## Acceptance criteria
- Migrations are idempotent and run on every open.
- Two processes can read/write concurrently without "database is locked" errors in normal use.
- Repository implementations pass the same test suite as the in-memory ones.

## Notes
- `better-sqlite3` is a native module. Version 13.x is a **Node-API** addon that ships one prebuilt
  binary per platform (`prebuilds/win32-x64.node`, `prebuilds/linux-x64.node`) for every Node/Electron version. Session 2
  verified that it loads in Electron 45.5.0 (ABI 150) with **no rebuild**. Packaging (session 4) must
  still check that the installer includes the `.node` file outside the asar archive.

## Migrations
- `001-initial`: tables + seed categories.
- `002-category-abbreviation` (session 2): adds `categories.abbreviation`. Seeds get `tsk` / `sdy` / `wrk` / `prs`
  (matched by original name). Other categories get the first 3 letters/digits, lowercased.
- `003-subtasks-milestones`: adds the `subtasks` and `milestones` tables and `tasks.milestone_id`
  (`ON DELETE SET NULL`). Subtasks cascade when their task is purged.
- `004-board-positions`: adds `board_positions` (see [board-layout](board-layout.md)). Rows cascade with their task or
  milestone.
- `005-board-arrows`: adds `board_arrows`, the hand-made shapes of the Board's arrows. Rows cascade too.
- `006-reset-board-arrows`: trigger that deletes a task's arrow shape when its `milestone_id` changes; removes leftovers.

## Decisions
- Daily automatic backups (keep 7) and a JSON export (no import).
