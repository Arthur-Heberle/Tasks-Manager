# TaskBoard

A personal Windows desktop app for your tasks and TODOs (study, work, personal…) on a Kanban board.
It runs quietly in the system tray, has a small desktop widget, and can be closed completely whenever you want.

TaskBoard does **not** call any AI API. Instead, it includes a local **MCP server**, so
[Claude Code](https://claude.com/claude-code) (or another MCP-capable agent) can read and manage your tasks from
any terminal. Ask things like *"what's in my Study column?"* or *"do my top Doing task and mark it done"*. This works
with a regular Claude subscription, needs no API key, and works even while the desktop app is closed.

## Features

- **Kanban board** with To do / Doing / Done columns and drag & drop
- **Categories**: a permanent main category **Tasks** plus your own (Study, Work, Personal…), with colors, short
  labels (like `sdy`) and filter chips
- **Task details**: title, markdown description, priority, due date, reminder and a notes history
- **Search**, quick-add (`Ctrl+N`) and full keyboard use
- **Archive** with Undo; done tasks are auto-archived after N days (default 7); JSON export
- **Light / Dark theme**, or follow Windows
- **Tray app**: closing the window hides it to the tray; **Quit** exits completely
- **Global hotkey** `Ctrl+Alt+Space` to show/hide the window
- **Starts with Windows** (optional, hidden in the tray)
- **Due-date reminders** as Windows notifications (while the app is running)
- **Widget**: a small list of all your tasks, either on the desktop (behind your windows) or always on top
- **Claude Code integration** through MCP. Reading is free; every change asks for your approval.

## Requirements

- Windows 10 or 11, 64-bit
- [Git](https://git-scm.com/download/win)
- [Node.js](https://nodejs.org/) with npm (tested with Node 24). Only needed to build the installer, not to run the app.
- [Claude Code](https://claude.com/claude-code) (optional, for the AI integration)

## Install

TaskBoard is installed by building its Windows installer from the source code.

1. Open PowerShell and clone the repository:

   ```powershell
   git clone https://github.com/Arthur-Heberle/Tasks-Manager.git
   cd Tasks-Manager
   ```

2. Install the dependencies:

   ```powershell
   npm install
   ```

   Recent npm versions may warn that some packages' install scripts were not run (`allow-scripts`). You can ignore
   it: the native modules (`better-sqlite3`, `koffi`) ship prebuilt Windows binaries, so nothing has to be compiled.

3. Build the installer:

   ```powershell
   npm run dist:desktop
   ```

   This creates `packages\desktop\release\TaskBoard-Setup-1.0.0.exe`.

4. Run the installer:

   ```powershell
   .\packages\desktop\release\TaskBoard-Setup-1.0.0.exe
   ```

   - It's a one-click, per-user install with **no admin prompt**.
   - The app goes to `%LOCALAPPDATA%\Programs\taskboard`, with shortcuts on the desktop and in the Start menu.
   - The installer isn't code-signed, so Windows SmartScreen may show a warning. Click **More info** → **Run anyway**.

## First run and settings

- TaskBoard **starts with Windows** by default, hidden in the tray. You can turn this off from the tray menu
  (**Start with Windows**).
- **Closing the window** hides it to the tray. Use the tray icon's **Quit** to exit completely.
- Press **`Ctrl+Alt+Space`** anywhere to show or hide the window, and **`Ctrl+N`** to quick-add a task.
- The tray menu also has **Show/Hide**, **New task** and **Widget on/off**.

The **Settings** popover (in the top bar) has:

| Setting | What it does |
|---|---|
| Theme | System, Light or Dark |
| View switcher | Tabs or a sidebar to switch between views (Board, Archive) |
| Archive done tasks after | Days before done tasks are auto-archived (1–365, default 7) |
| Priority labels on cards | Which priorities show a label on cards and in the widget |
| Show/hide hotkey | Click **Change** and press a new combo (Ctrl, Alt or Win plus one key) |
| Widget | **On desktop** (behind your windows, the default) or **Always on top** |

**Categories** are managed from the category chips above the board (**Manage categories**). Deleting a category
moves its tasks to **Tasks**.

**Widget**: turn it on from the tray. Its **⋯ Widget options** menu switches the position (On desktop / Always on top),
and the header has an opacity slider and a **Show done tasks** toggle. Drag and resize it where you like; quick-add
in the widget adds to **Tasks**.

**Your data** lives in `%APPDATA%\TaskBoard\` (`tasks.db` and `settings.json`).

## Connect Claude Code (MCP)

The MCP server is included in the installed app. It runs with TaskBoard's own executable, so Node.js isn't needed for
it. Claude Code starts it on demand, so it works even when the app is closed.

1. Register it once (replace `<you>` with your Windows user folder name, as in `C:\Users\<you>`):

   ```powershell
   claude mcp add --scope user taskboard -e ELECTRON_RUN_AS_NODE=1 -- "C:\Users\<you>\AppData\Local\Programs\taskboard\TaskBoard.exe" "C:\Users\<you>\AppData\Local\Programs\taskboard\resources\app.asar\out\main\mcp.js"
   ```

2. Let Claude **read** your tasks without asking each time. Add the read tools to `permissions.allow` in
   `%USERPROFILE%\.claude\settings.json` (merge with what's already there):

   ```json
   {
     "permissions": {
       "allow": [
         "mcp__taskboard__list_tasks",
         "mcp__taskboard__get_task",
         "mcp__taskboard__list_categories"
       ]
     }
   }
   ```

   > Don't add the write tools (`create_task`, `update_task`, `move_task`, `complete_task`, `add_note`,
   > `delete_task`) to this list. That way Claude asks for your approval before every change.

3. Check it: run `claude mcp list` and look for `taskboard`, then start `claude` and ask *"list my tasks"*.

Changes Claude makes show up in the open app within about 2 seconds.

**Other agents** (Claude Desktop, Cursor, VS Code / GitHub Copilot, Gemini CLI, Codex CLI): see the config snippets in
[docs/domains/mcp.md](docs/domains/mcp.md#registration-once-user-scope).

### Optional: the `/next-task` skill

A Claude Code skill that takes your top task from **Doing**, does it, adds a note and marks it done (every change
still asks for approval). From the repository folder, copy it to your Claude skills folder:

```powershell
Copy-Item -Recurse skills\next-task "$env:USERPROFILE\.claude\skills\next-task"
```

Then type `/next-task` in Claude Code.

## Update and uninstall

- **Update**: in the repository folder, run `git pull`, `npm install` and `npm run dist:desktop`, then run the new
  installer. Your tasks and settings are kept.
- **Uninstall** from Windows Settings → Apps. This removes the app **and** `%APPDATA%\TaskBoard`, **including all
  your tasks**. Export them first with the **Export JSON** button in the app's top bar if you want to keep them.

## Development

```powershell
npm run dev:desktop   # run the app in development mode
npm test              # run the tests (vitest)
npm run typecheck     # type-check every package
npm run build         # build core + the MCP server (packages/mcp/dist)
```

- `TASKBOARD_DB` points the desktop app at another database file, and `TASKBOARD_DB_PATH` does the same for the MCP
  server. Use them to test without touching your real tasks.
- Project overview: [CLAUDE.md](CLAUDE.md). Working rules: [RULES.md](RULES.md).
  Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), with one document per domain in
  [docs/domains/](docs/domains/).
