# Domain: persistence

## Purpose
Store everything in a local SQLite database shared by the desktop app and the MCP server.

## Responsibilities
- Open/create the DB at `%APPDATA%\TaskBoard\tasks.db`, in WAL mode with `busy_timeout`.
- Run versioned migrations on open.
- Implement repository interfaces: `TaskRepository`, `CategoryRepository`,
  `NoteRepository`, plus reminder sent-state.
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

## Depends on
- domain repository interfaces

## Used by
- `core/src/index.ts` composition (`createServices`), which is used by desktop and mcp

## Acceptance criteria
- Migrations are idempotent and run on every open.
- Two processes can read/write concurrently without "database is locked" errors in normal use.
- Repository implementations pass the same test suite as the in-memory ones.

## Notes
- `better-sqlite3` is a native module. Desktop needs it rebuilt for Electron's ABI
  (electron-builder `install-app-deps`). The mcp package runs on plain Node and needs its own
  install. Do not share the compiled binary between them.

## Open questions
- Should there be automatic backups or an export (e.g. JSON)?
