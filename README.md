# TaskBoard

A Windows Kanban app for your tasks, with a tray icon, a desktop widget and **Claude Code** integration (via MCP,
no API key needed).

## Install

Needs Windows 10/11 x64, [Git](https://git-scm.com/download/win) and [Node.js](https://nodejs.org/) 24+.

```powershell
git clone https://github.com/Arthur-Heberle/Tasks-Manager.git
cd Tasks-Manager
npm install
npm run dist:desktop
.\packages\desktop\release\TaskBoard-Setup-1.1.0.exe
```

Or download `TaskBoard-Setup-<version>.exe` from the [Releases](https://github.com/Arthur-Heberle/Tasks-Manager/releases).

- No admin needed. If SmartScreen warns, click **More info** → **Run anyway**.
- `allow-scripts` warnings from npm can be ignored.

## Use

- `Ctrl+Alt+Space` shows/hides the window, `Ctrl+N` adds a task.
- Closing the window keeps it in the tray. Tray → **Quit** exits.
- Theme, hotkey, auto-archive and widget mode are in **Settings** (top bar).

## Update

From 1.1.0 on, the app updates itself from GitHub Releases. It checks at start and every 6 hours, downloads a
new version in the background, then asks you (notification, tray menu, or **Settings → Updates**) to restart.
It never installs without asking. Your tasks stay.

You can also run a newer `TaskBoard-Setup-<version>.exe` over the installed app. **Don't uninstall to update**:
uninstalling deletes your tasks.

Publishing an update (maintainer): bump `version` in `packages/desktop/package.json`, commit and push, then
`npm run release` (needs `gh auth login` once). It builds the installer and creates the GitHub release `v<version>`.

## Connect Claude Code

Replace `<you>` with your Windows user folder name:

```powershell
claude mcp add --scope user taskboard -e ELECTRON_RUN_AS_NODE=1 -- "C:\Users\<you>\AppData\Local\Programs\taskboard\TaskBoard.exe" "C:\Users\<you>\AppData\Local\Programs\taskboard\resources\app.asar\out\main\mcp.js"
```

Optional: let Claude read tasks without asking by adding this to `%USERPROFILE%\.claude\settings.json`. Don't add
the write tools, so changes still need your approval.

```json
{ "permissions": { "allow": [
  "mcp__taskboard__list_tasks",
  "mcp__taskboard__get_task",
  "mcp__taskboard__list_categories",
  "mcp__taskboard__list_milestones"
] } }
```

Then run `claude` and ask *"list my tasks"*. Other agents: see [docs/domains/mcp.md](docs/domains/mcp.md).

**`/next-task` skill** (optional):

```powershell
Copy-Item -Recurse skills\next-task "$env:USERPROFILE\.claude\skills\next-task"
```

## Uninstall

Windows Settings → Apps. ⚠️ This also deletes your tasks, so use **Export JSON** (top bar) first.

## Development

`npm run dev:desktop` · `npm test` · `npm run typecheck`. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
