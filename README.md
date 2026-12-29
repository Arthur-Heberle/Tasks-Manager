<div align="center">

<pre>
████████╗ █████╗ ███████╗██╗  ██╗██████╗  ██████╗  █████╗ ██████╗ ██████╗
╚══██╔══╝██╔══██╗██╔════╝██║ ██╔╝██╔══██╗██╔═══██╗██╔══██╗██╔══██╗██╔══██╗
   ██║   ███████║███████╗█████╔╝ ██████╔╝██║   ██║███████║██████╔╝██║  ██║
   ██║   ██╔══██║╚════██║██╔═██╗ ██╔══██╗██║   ██║██╔══██║██╔══██╗██║  ██║
   ██║   ██║  ██║███████║██║  ██╗██████╔╝╚██████╔╝██║  ██║██║  ██║██████╔╝
   ╚═╝   ╚═╝  ╚═╝╚══════╝╚═╝  ╚═╝╚═════╝  ╚═════╝ ╚═╝  ╚═╝╚═╝  ╚═╝╚═════╝

        [ To do ]  ──▶  [ Doing ]  ──▶  [ Done ✓ ]
</pre>

[![Release](https://img.shields.io/github/v/release/Arthur-Heberle/Tasks-Manager?label=release)](https://github.com/Arthur-Heberle/Tasks-Manager/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/Arthur-Heberle/Tasks-Manager/total)](https://github.com/Arthur-Heberle/Tasks-Manager/releases)
[![Build](https://img.shields.io/github/actions/workflow/status/Arthur-Heberle/Tasks-Manager/build.yml?label=build)](https://github.com/Arthur-Heberle/Tasks-Manager/actions/workflows/build.yml)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20Linux-0078D6)
[![MCP](https://img.shields.io/badge/MCP-Claude%20Code%20%C2%B7%20Codex%20%C2%B7%20Copilot%20%C2%B7%20OpenCode-8A2BE2)](#connect-an-ai-agent)

</div>

# TaskBoard

A Kanban board for your tasks on Windows and Linux. It lives in the tray, has a desktop widget, and lets your AI agent
(Claude Code, Codex, GitHub Copilot, OpenCode…) read and manage your tasks. No API key needed.

[Install](#install) · [Connect an AI agent](#connect-an-ai-agent) · [Use](#use) · [Update](#update) ·
[Uninstall](#uninstall) · [Development](#development)

## Install

**Windows:** download `TaskBoard-Setup-<version>.exe` from
[Releases](https://github.com/Arthur-Heberle/Tasks-Manager/releases) and run it. No admin needed. If SmartScreen
warns: **More info** → **Run anyway**.

**Ubuntu / Mint:** download `TaskBoard-<version>.deb` from [Releases](https://github.com/Arthur-Heberle/Tasks-Manager/releases), then:

```bash
sudo apt install ./TaskBoard-<version>.deb
```

<details>
<summary>Other distros (AppImage) and Wayland limits</summary>

Download `TaskBoard-<version>.AppImage` to `~/Applications` (keep it there: "Start at login" points at it), then
`chmod +x TaskBoard-*.AppImage` and run it. Needs `fuse2` (Arch: `sudo pacman -S fuse2`; Ubuntu 24.04:
`sudo apt install libfuse2t64`).

| | X11 (Mint, Ubuntu on Xorg) | Wayland (Ubuntu default) |
|---|---|---|
| Tray icon | yes | yes (AppIndicator extension; on by default in Ubuntu) |
| Widget "On desktop" | yes | floats on top instead |
| Global hotkey | yes | only if the desktop supports the global-shortcuts portal |

</details>

## Connect an AI agent

Open your agent's section, paste the commands, then ask it *"list my tasks"*. It works even when the app is closed.

Reading tasks never asks. **Every change should ask you first**: each section below sets that up.

> Linux **AppImage**: extract it once (`cd ~/Applications && ./TaskBoard-*.AppImage --appimage-extract && mv squashfs-root taskboard-app`)
> and use `~/Applications/taskboard-app` wherever the commands say `/opt/TaskBoard` (in JSON files write it out:
> `/home/<you>/Applications/taskboard-app`).

<details>
<summary><b>Claude Code</b></summary>

Easiest: in the installed app, open **Settings → Claude / MCP**, click **Copy** and run the command in a terminal.
Or paste it yourself. Windows (PowerShell):

```powershell
claude mcp add --scope user taskboard -e ELECTRON_RUN_AS_NODE=1 -- "$env:LOCALAPPDATA\Programs\taskboard\TaskBoard.exe" "$env:LOCALAPPDATA\Programs\taskboard\resources\mcp\mcp.mjs"
```

Linux:

```bash
claude mcp add --scope user taskboard -e ELECTRON_RUN_AS_NODE=1 -- /opt/TaskBoard/taskboard /opt/TaskBoard/resources/mcp/mcp.mjs
```

Claude Code already asks before every change. To skip the prompt for reads only, add this to
`~/.claude/settings.json` (Windows: `%USERPROFILE%\.claude\settings.json`):

```json
{ "permissions": { "allow": [
  "mcp__taskboard__list_tasks",
  "mcp__taskboard__get_task",
  "mcp__taskboard__list_categories",
  "mcp__taskboard__list_milestones"
] } }
```

Optional `/next-task` skill (does your top Doing task, logs a note, marks it done): copy `skills/next-task` to
`~/.claude/skills/next-task`.

</details>

<details>
<summary><b>Codex</b> (CLI and IDE extension)</summary>

Windows (PowerShell):

```powershell
codex mcp add taskboard --env ELECTRON_RUN_AS_NODE=1 -- "$env:LOCALAPPDATA\Programs\taskboard\TaskBoard.exe" "$env:LOCALAPPDATA\Programs\taskboard\resources\mcp\mcp.mjs"
```

Linux:

```bash
codex mcp add taskboard --env ELECTRON_RUN_AS_NODE=1 -- /opt/TaskBoard/taskboard /opt/TaskBoard/resources/mcp/mcp.mjs
```

⚠️ **Required:** by default Codex changes tasks without asking. Open `~/.codex/config.toml` and add the marked line
**directly under `[mcp_servers.taskboard]`** (below the `.env` table it does nothing):

```toml
[mcp_servers.taskboard]
command = "…"
args = ["…"]
default_tools_approval_mode = "writes"   # ← add this

[mcp_servers.taskboard.env]
ELECTRON_RUN_AS_NODE = "1"
```

</details>

<details>
<summary><b>GitHub Copilot</b> (CLI and VS Code)</summary>

Windows (PowerShell):

```powershell
copilot mcp add taskboard --env ELECTRON_RUN_AS_NODE=1 -- "$env:LOCALAPPDATA\Programs\taskboard\TaskBoard.exe" "$env:LOCALAPPDATA\Programs\taskboard\resources\mcp\mcp.mjs"
```

Linux:

```bash
copilot mcp add taskboard --env ELECTRON_RUN_AS_NODE=1 -- /opt/TaskBoard/taskboard /opt/TaskBoard/resources/mcp/mcp.mjs
```

VS Code's Copilot agent mode picks it up too. Copilot already asks before every call. To skip the prompt for reads
only, start the CLI with:

```bash
copilot --allow-tool 'taskboard(list_tasks)' --allow-tool 'taskboard(get_task)' --allow-tool 'taskboard(list_categories)' --allow-tool 'taskboard(list_milestones)'
```

Never use `--allow-all-tools` or `--allow-tool 'taskboard'`: they also allow every change.

</details>

<details>
<summary><b>OpenCode</b></summary>

Needs OpenCode **1.18.33+** (`opencode upgrade`; older versions have
[security flaws](https://github.com/sst/opencode/security/advisories/GHSA-632h-h47v-g4x4)).

Add to `~/.config/opencode/opencode.jsonc`, with your paths (Windows: `C:\\Users\\<you>\\AppData\\Local\\Programs\\taskboard\\TaskBoard.exe`
and `…\\resources\\mcp\\mcp.mjs`). ⚠️ **Keep the `permission` block**: without it OpenCode changes
tasks without asking.

```jsonc
{
  "mcp": {
    "taskboard": {
      "type": "local",
      "command": ["/opt/TaskBoard/taskboard", "/opt/TaskBoard/resources/mcp/mcp.mjs"],
      "environment": { "ELECTRON_RUN_AS_NODE": "1" }
    }
  },
  "permission": {
    "taskboard_*": "ask",
    "taskboard_list_tasks": "allow",
    "taskboard_get_task": "allow",
    "taskboard_list_categories": "allow",
    "taskboard_list_milestones": "allow"
  }
}
```

</details>

<details>
<summary><b>Gemini CLI, Cursor, Claude Desktop, others</b></summary>

Any MCP client works. Add this to its config, with your paths (Windows: `C:\\Users\\<you>\\AppData\\Local\\Programs\\taskboard\\…`):

```json
{
  "mcpServers": {
    "taskboard": {
      "command": "/opt/TaskBoard/taskboard",
      "args": ["/opt/TaskBoard/resources/mcp/mcp.mjs"],
      "env": { "ELECTRON_RUN_AS_NODE": "1" }
    }
  }
}
```

Gemini CLI: `~/.gemini/settings.json` (never add `"trust": true`, it skips every approval). Cursor:
`~/.cursor/mcp.json`. Claude Desktop: `%APPDATA%\Claude\claude_desktop_config.json` / `~/.config/Claude/claude_desktop_config.json`.
Zed, Cline, JetBrains and approval settings per agent: [docs/domains/mcp.md](docs/domains/mcp.md#agents-and-approvals).

</details>

## Use

- `Ctrl+Alt+Space` shows/hides the window. `Ctrl+N` (or the "+" in the add-task field) creates a task and opens it
  in the side panel.
- Tabs: **Kanban** (columns), **Board** (a blackboard: double-click to add a task, drag anything anywhere, drag a card's dot
  to a milestone to link them, drag an arrow to bend it, Ctrl+click or Shift+drag to select several and Delete to remove them, scroll to zoom), **Roadmap** (dates on a line) and **Archive**.
- Closing the window keeps it in the tray. Tray → **Quit** exits.
- **Settings** (top bar) has sections: Appearance (theme), Tasks (default due date, auto-archive), Sorting, Widget,
  System (hotkey, start at login, **Quit**), Claude / MCP and Updates. Widget on/off, start at login and Quit are the
  tray's options, repeated for Linux desktops without a tray.

## Update

The app updates itself: it downloads new versions in the background and asks before restarting. Your tasks stay.

**Never uninstall to update** on Windows: uninstalling deletes your tasks. To update by hand, run the new installer
over the app.

**Updating from 1.5.0 or earlier:** the MCP server moved to `resources/mcp/mcp.mjs`.
1. On Windows, close your agent sessions that use TaskBoard first, or the update fails with *"Failed to uninstall old
   application files: 2"*.
2. After updating, register the server again: remove it (`claude mcp remove --scope user taskboard`,
   `codex mcp remove taskboard`, …) and run your agent's command in [Connect an AI agent](#connect-an-ai-agent). For
   agents configured by file, change the path there.

## Uninstall

**Windows:** Settings → Apps. ⚠️ This also deletes your tasks: use **Export JSON** (top bar) first.

**Linux:** `sudo apt remove taskboard` (or delete the AppImage). Your tasks stay in `~/TaskBoard`; delete it yourself
if you want, plus `~/.config/autostart/taskboard.desktop` if "Start at login" was on.

## Development

`npm install` · `npm run dev:desktop` · `npm test` · `npm run typecheck`. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

<details>
<summary>Build installers and publish a release</summary>

- Windows installer: `npm run dist:desktop` → `packages/desktop/release/TaskBoard-Setup-<version>.exe`.
- Linux (on Linux, Node.js 24+): `npm run dist:desktop:linux` → AppImage and .deb in `packages/desktop/release/`.
- Release: bump `version` in `packages/desktop/package.json`, commit and push, then `npm run release` (needs
  `gh auth login` once). GitHub Actions then adds the Linux builds to the release. Actions → **Build** → **Run
  workflow** makes test builds.

</details>
