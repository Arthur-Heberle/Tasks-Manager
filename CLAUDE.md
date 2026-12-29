# Tasks-Manager
- Read @RULES.md to know the rules before anything.

A personal desktop app (Windows and Linux) for managing tasks and TODOs (study, work, personal…) on a
Kanban board. It stays in the background and can be fully closed whenever you want.

It does **not** call the Claude API. Instead, its tasks are exposed to **Claude Code**
through a local MCP server. From any terminal you can run `claude` and ask things like
"what's in my Study column?" or "do my top Doing task and mark it done". This works on the
regular Claude subscription through Claude Code, so no API key is needed. It also works
while the desktop app is closed.

## Features

- **Easy interaction first**: drag tasks, check them off, quick-add.
- **Kanban board**: columns To do / Doing / Done, with drag & drop. It is the first of several
  planned **dashboards (views)**. The UI is built so new dashboards can be added easily.
- **Board**: a literal blackboard where every task and milestone floats where you drag it (endless, pan and zoom), with
  a chalk arrow from each task to its milestone. Double-click adds a task; drag a card's dot to a milestone to link, drag an
  arrow to bend it (as many bends as you like), click it for its dots and an Unlink button; the wheel zooms; Ctrl+click or Shift+drag to select several, then drag to move them or press Delete to remove them (tasks are archived with Undo; milestones ask first). Its own saved category filter. Positions are in the DB.
  (Code id `blackboard`; the Kanban keeps the id `board`.)
- **Roadmap**: another dashboard. Dated tasks and milestones on a calendar line (ticks per day / week / month,
  always shown, up to 1 year ahead), **vertical or horizontal** (switch, remembered). Cards alternate sides with their date on the other side; milestones are
  markers centred on the line (the arrow opens a side panel of their linked tasks; clicking one goes to it and opens it); a task shows its
  milestone as a ◆ chip; a sticky date follows the scroll (Day / Week / Month zoom). Visual zoom 25%–200% with
  Ctrl + wheel or − / % / + (saved per layout). Its own saved category filter.
  Click a card to open it (several at once, Open all / Close all). Notes show as sticky notes on the card (hover
  for all; the note button adds one). Add tasks with "New task" or by double-clicking
  the line. Drag along the line to change dates: the date beside the line follows tick by tick. Ctrl+click / Shift+click to select several and
  change them together. On a small window the line moves left and every card goes on the right.
- **Categories**: a permanent main category **Tasks** plus Study, Work, Personal… (user-defined,
  with colors and an editable short label like `sdy`, shown on cards when the full name doesn't fit) and multi-select filter
  chips. Deleting a category moves its tasks to **Tasks**.
- **Sorting**: Settings → Sorting holds several sort rules at once (priority, due date, title, created, updated,
  reminder, milestone, subtask progress; rule 1 first, later rules break ties, empty values last). A Sort switch
  on the Kanban tab turns it on and off. It applies to the Kanban, the widget and Claude's `list_tasks` (Done only
  with "Sort Done too"; the Archive is never sorted). Reordering a card by hand saves the sorted order and turns
  sorting off.
- **Mark as done** with a square checkbox with rounded corners on every task.
- **Task details**: title, description (markdown), priority, due date, reminder, and a notes history
  (written by the user or by Claude). Notes also open in a flyout that slides out of the card.
- **Subtasks**: a checklist inside each task (title, done, one optional note). Cards and the widget show a
  `2/5` counter. Ticking the last subtask completes the task; unticking one on a done task moves it to Doing.
- **Search**, quick-add and full keyboard use. The "+" in the Kanban's add-task field (or `Ctrl+N` / `N`) creates the task
  and opens it in the side panel to fill in the details.
- **Default due date**: a task created without a due date (Kanban, Board, widget, Claude's `create_task`) is due the next day
  at 09:00. Settings → Tasks → Default due date changes it: none, or N days after creation.
- **Archive**: deleting archives a task (with Undo). Done tasks are auto-archived after N days
  (default 7). The Archive view restores or deletes permanently. JSON export of everything.
- **Theme** follows Windows, with a Light / Dark override.
- **Settings**: a dialog with sections (Appearance, Tasks, Sorting, Widget, System, Claude / MCP, Updates).
  Claude / MCP shows the `claude mcp add` command for the installed app, with a Copy button.
- **Runs in the background**:
  - Tray icon with Show/Hide, New task, Widget on/off and **Quit**.
  - Closing the window hides it to the tray. Quit exits completely, so it uses no RAM.
  - Global hotkey `Ctrl+Alt+Space` to show/hide the window.
  - Starts with Windows / at login on Linux (optional, starts hidden in the tray).
- **Due-date reminders** as desktop notifications. These fire only while the app is running.
- **Widget**: a small window with all your tasks (every category; quick-add goes to **Tasks**), shown either on the
  desktop (behind your windows, like part of the wallpaper; default) or always on top.
- **Milestones**: dated markers (title, date, category, markdown description) that tasks link to (one per task).
  A milestone moves later when a linked task's due date passes it; moving a milestone never moves its tasks.
  It shows as done (check mark, struck through) on its own when all its linked tasks are done.
- **Claude Code integration**: an MCP server that lets Claude list, create, update, move,
  complete, annotate and delete tasks, and manage subtasks and milestones. Reading is free. Every change needs the user's approval.

## Stack

- TypeScript, npm workspaces monorepo
- Electron + React + Vite (desktop app), `@dnd-kit` (drag & drop), React Flow (`@xyflow/react`, the Board's canvas), Inter + Space Grotesk + Caveat via `@fontsource` (bundled, offline)
- SQLite via `better-sqlite3` (WAL mode), stored at `%APPDATA%\TaskBoard\tasks.db` (Linux: `~/TaskBoard/tasks.db`)
- `@modelcontextprotocol/sdk` (MCP server, stdio)
- vitest (tests), electron-builder (Windows installer; Linux AppImage + .deb, built on release by GitHub Actions)

## Install

`npm run dist:desktop` builds `packages/desktop/release/TaskBoard-Setup-<version>.exe`, a one-click, per-user
installer with no admin prompt. It installs to `%LOCALAPPDATA%\Programs\taskboard` and includes the MCP server
(`resources\mcp\mcp.mjs`). It must stay outside `app.asar`: a running server would lock the asar and updates would fail.
See [docs/domains/mcp.md](docs/domains/mcp.md) for how to register it in Claude Code or other agents.
Uninstalling removes the app **and** `%APPDATA%\TaskBoard` (your tasks). Export them first if you want to keep them.
Linux: `npm run dist:desktop:linux` (on Linux/WSL) builds the AppImage and .deb. After `npm run release`,
`.github/workflows/build.yml` adds them to the GitHub release. Linux keeps `~/TaskBoard` on uninstall. Wayland limits are in the README.
From 1.1.0 the app updates itself from GitHub Releases (asks before restarting). Publish a version with `npm run release`.
Never uninstall to update (that deletes the tasks): install over the app or let the in-app updater do it.

## After every implementation: commit, push, release

When a feature or fix is finished, `npm run typecheck` and `npm test` pass, and the docs are updated:

1. **Set the version** in `packages/desktop/package.json`, counted from the **last released** version
   (`gh release list -L 1`), never from an unreleased one, so no version is skipped:
   - If the current version is not released yet (`gh release view v<version>` fails), it is still pending: keep it,
     and this change ships in the same release. Raise it only if this change needs a bigger bump than the pending
     one (released `1.5.0`, pending fix `1.5.1`, now a feature → `1.6.0`).
   - Otherwise bump: minor for new features (`1.1.0` → `1.2.0`), patch for fixes only (`1.1.0` → `1.1.1`).
2. **Commit and push** (plain messages, no Claude attribution or `Co-Authored-By` lines).
3. **Release**: run `npm run release` from the repo root. It checks that the tree is clean and pushed, builds the
   installer and publishes the GitHub release `v<version>`. The installed app then offers the update.
   - If running it yourself is blocked (permission prompt or auto-mode denial), ask the user to type
     `! npm run release` in the Claude Code prompt. In their own PowerShell it is `npm.cmd run release`
     (`npm.ps1` is blocked by the execution policy).
   - Then confirm it: `gh release view v<version>` must list `latest.yml`, the `.exe` and the `.exe.blockmap`,
     and it must not be a draft or pre-release.

## Documentation

- [README.md](README.md): install and setup guide
- [RULES.md](RULES.md): rules for working on this project
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): domain-based architecture overview
- [docs/domains/](docs/domains/): one document per domain
