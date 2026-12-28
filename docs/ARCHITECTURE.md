# Architecture

The project is organized by **domains**. Each domain has one document in
[`docs/domains/`](domains/) describing its purpose, contract, dependencies and acceptance
criteria, so a single Claude session can be handed one domain and build it on its own.

## Layers

```
            ┌─────────────────────── adapters ───────────────────────┐
            │ desktop-shell   views/board-ui   widget   mcp   cli (p2)│
            └──────────────────────────┬──────────────────────────────┘
                                       │ uses services
            ┌──────────────────────────▼──────────────────────────────┐
            │ domains (pure logic, no I/O)                            │
            │ tasks   categories   notes   reminders                  │
            │ → models, services, repository INTERFACES               │
            └──────────────────────────▲──────────────────────────────┘
                                       │ implements repositories
            ┌──────────────────────────┴──────────────────────────────┐
            │ persistence (SQLite)                                    │
            └─────────────────────────────────────────────────────────┘
```

- **Domains** hold the business rules. They contain no file, DB, network or Electron code.
  They define repository interfaces they need.
- **Persistence** implements those repository interfaces with SQLite.
- **Adapters** are the ways in and out (desktop UI, MCP for Claude Code, CLI). They call domain
  services and never talk to SQLite directly.
- Dependencies point only inward: adapters → domains ← persistence. A domain never imports
  an adapter.

## Domain map

| Domain | Layer | Doc |
|---|---|---|
| tasks | domain | [tasks.md](domains/tasks.md) |
| categories | domain | [categories.md](domains/categories.md) |
| notes | domain | [notes.md](domains/notes.md) |
| subtasks | domain | [subtasks.md](domains/subtasks.md) |
| milestones | domain | [milestones.md](domains/milestones.md) |
| board-layout | domain | [board-layout.md](domains/board-layout.md) |
| reminders | domain + desktop runner | [reminders.md](domains/reminders.md) |
| persistence | infrastructure | [persistence.md](domains/persistence.md) |
| desktop-shell | adapter (Electron main) | [desktop-shell.md](domains/desktop-shell.md) |
| views (dashboards) | adapter (React renderer) | [views.md](domains/views.md) |
| board-ui | adapter, first view (Kanban) | [board-ui.md](domains/board-ui.md) |
| blackboard | adapter, view ("Board") | [blackboard.md](domains/blackboard.md) |
| widget | adapter (Electron window + React) | [widget.md](domains/widget.md) |
| mcp | adapter (Claude Code) | [mcp.md](domains/mcp.md) |
| cli | adapter (phase 2) | [cli.md](domains/cli.md) |

## Repository layout

```
packages/
  core/
    src/domains/
      tasks/        model.ts, service.ts, repository.ts (interface)
      categories/   model.ts, service.ts, repository.ts
      notes/        model.ts, service.ts, repository.ts
      subtasks/     model.ts, service.ts, repository.ts
      milestones/   model.ts, service.ts, repository.ts
      boardLayout/  model.ts, service.ts, repository.ts
      reminders/    model.ts, service.ts (pure "what is due" rules)
    src/persistence/
      db.ts, migrations/, *.sqlite-repository.ts
    src/index.ts    composition: createServices(dbPath)
  desktop/
    src/shared/     api.ts: typed IPC contract (window.api), settings types
    src/main/       desktop-shell (index, ipc, settings, data-watch, auto-archive),
                    later: tray, reminders runner, widget window
    src/preload/    contextBridge transport (window.taskboard)
    src/renderer/   app/ (shell, switcher, settings, toasts, strings),
                    views/ (registry, useTaskData, viewState, shared/ components,
                    board/ = Kanban, blackboard/ = Board, roadmap/, archive/), widget-ui (session 3)
  mcp/
    src/            MCP tools → core services
  cli/              phase 2
```

## Shared data and processes

- One SQLite file: `%APPDATA%\TaskBoard\tasks.db` on Windows, `~/TaskBoard/tasks.db` on Linux (WAL mode).
- The **desktop app** and the **MCP server** are separate processes that open the same file.
  Claude Code starts the MCP server on demand, so it works even when the desktop app is
  closed.
- The desktop app detects outside changes (for example, Claude edited a task) by polling
  `PRAGMA data_version` about every 2 seconds and refreshing the UI.

## Build order

1. Domains in `core` (tasks, categories, notes, reminders) + tests
2. persistence
3. mcp (usable from Claude Code before any UI exists)
4. views framework + board-ui (first view)
5. desktop-shell
6. widget and the reminders runner
7. Packaging (electron-builder installer)

## Working on a domain

1. Read [CLAUDE.md](../CLAUDE.md), [RULES.md](../RULES.md) and this file.
2. Read the domain's document in `docs/domains/`.
3. Stay inside that domain's folder and its public contract. If the contract has to change,
   ask the user first and update the doc.
4. Any "Open questions" listed in a domain doc must be answered by the user before they are
   implemented.
