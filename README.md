# TaskBoard

A Kanban app for your tasks (Windows and Linux), with a tray icon, a desktop widget and **Claude Code** integration (via MCP,
no API key needed).

## Install

### Windows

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

### Linux (Ubuntu, Mint, Arch…)

Download from the [Releases](https://github.com/Arthur-Heberle/Tasks-Manager/releases) (x64):

- **Ubuntu / Mint**: `TaskBoard-<version>.deb`, then `sudo apt install ./TaskBoard-<version>.deb`. Installs to
  `/opt/TaskBoard`, with a menu entry.
- **Any distro (Arch…)**: `TaskBoard-<version>.AppImage`, then `chmod +x TaskBoard-*.AppImage` and run it. Keep it in
  one place (e.g. `~/Applications`): "Start at login" and Claude Code point at that path. Needs `fuse2`
  (`sudo pacman -S fuse2` on Arch; Ubuntu 24.04: `sudo apt install libfuse2t64`).

Your tasks are in `~/TaskBoard`. What works depends on the desktop session:

| | X11 (Mint, Ubuntu on Xorg) | Wayland (Ubuntu default) |
|---|---|---|
| Tray icon | yes | yes (Ubuntu's AppIndicator extension, on by default; Arch GNOME: install it) |
| Widget "On desktop" | yes | floats on top instead |
| Global hotkey | yes | only if the desktop supports the global-shortcuts portal |

Build it yourself on Linux (Node.js 24+): `npm install && npm run dist:desktop:linux` → `packages/desktop/release/`.

## Use

- `Ctrl+Alt+Space` shows/hides the window (see the Wayland note above), `Ctrl+N` creates a task and opens it in the side panel (so does the "+" in the add-task field).
- Closing the window keeps it in the tray. Tray → **Quit** exits.
- Theme, hotkey, auto-archive and widget mode are in **Settings** (top bar). Settings → **App** also has the tray's
  options (widget on/off, start at login, **Quit**), for Linux desktops without a tray.

## Update

From 1.1.0 on, the app updates itself from GitHub Releases. It checks at start and every 6 hours, downloads a
new version in the background, then asks you (notification, tray menu, or **Settings → Updates**) to restart.
It never installs without asking. Your tasks stay.

On Linux the AppImage and the .deb update the same way (the .deb asks for your password to install).

You can also run a newer `TaskBoard-Setup-<version>.exe` over the installed app. **Don't uninstall to update**:
uninstalling deletes your tasks.

**Updating from 1.5.0 or earlier:** the MCP server moved to `resources\mcp\mcp.mjs` (Linux: `resources/mcp/mcp.mjs`).
On Windows, close your Claude Code sessions (and other agents using TaskBoard) before updating, or the update fails
with *"Failed to uninstall old application files: 2"*. After updating, register the server again:
`claude mcp remove --scope user taskboard`, then the command in [Connect Claude Code](#connect-claude-code).

Publishing an update (maintainer): bump `version` in `packages/desktop/package.json`, commit and push, then
`npm run release` (needs `gh auth login` once). It builds the installer and creates the GitHub release `v<version>`.
GitHub Actions (`.github/workflows/build.yml`) then adds the Linux `.AppImage`, `.deb` and `latest-linux.yml` to
that release (a few minutes later). Actions → **Build** → **Run workflow** makes test builds of both.

## Connect Claude Code

Windows: replace `<you>` with your Windows user folder name:

```powershell
claude mcp add --scope user taskboard -e ELECTRON_RUN_AS_NODE=1 -- "C:\Users\<you>\AppData\Local\Programs\taskboard\TaskBoard.exe" "C:\Users\<you>\AppData\Local\Programs\taskboard\resources\mcp\mcp.mjs"
```

Linux (.deb install; for the AppImage see [docs/domains/mcp.md](docs/domains/mcp.md)):

```bash
claude mcp add --scope user taskboard -e ELECTRON_RUN_AS_NODE=1 -- /opt/TaskBoard/taskboard /opt/TaskBoard/resources/mcp/mcp.mjs
```

Optional: let Claude read tasks without asking by adding this to `%USERPROFILE%\.claude\settings.json` (Linux: `~/.claude/settings.json`). Don't add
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

Linux: `sudo apt remove taskboard` (or delete the AppImage). Your tasks **stay** in `~/TaskBoard`; delete that folder
yourself if you want them gone, and `~/.config/autostart/taskboard.desktop` if "Start at login" was on.

## Development

`npm run dev:desktop` · `npm test` · `npm run typecheck`. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
