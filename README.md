# TaskBoard

A Kanban app for your tasks (Windows and Linux), with a tray icon, a desktop widget and an **MCP server** that lets AI
agents (Claude Code, Codex, GitHub Copilot, OpenCode, Gemini CLI, Cursor…) read and manage your tasks. No API key needed.

**Contents**

- [Install](#install)
- [Use](#use)
- [Update](#update)
- [Connect an AI agent](#connect-an-ai-agent)
- [Uninstall](#uninstall)
- [Development](#development)

## Install

<details>
<summary><b>Windows</b></summary>

Download `TaskBoard-Setup-<version>.exe` from the [Releases](https://github.com/Arthur-Heberle/Tasks-Manager/releases)
and run it.

- No admin needed. If SmartScreen warns, click **More info** → **Run anyway**.

Or build it yourself (Windows 10/11 x64, [Git](https://git-scm.com/download/win) and [Node.js](https://nodejs.org/) 24+):

```powershell
git clone https://github.com/Arthur-Heberle/Tasks-Manager.git
cd Tasks-Manager
npm install
npm run dist:desktop
.\packages\desktop\release\TaskBoard-Setup-<version>.exe
```

`allow-scripts` warnings from npm can be ignored.

</details>

<details>
<summary><b>Linux</b> (Ubuntu, Mint, Arch…)</summary>

Download from the [Releases](https://github.com/Arthur-Heberle/Tasks-Manager/releases) (x64):

- **Ubuntu / Mint**: `TaskBoard-<version>.deb`, then `sudo apt install ./TaskBoard-<version>.deb`. Installs to
  `/opt/TaskBoard`, with a menu entry.
- **Any distro (Arch…)**: `TaskBoard-<version>.AppImage`, then `chmod +x TaskBoard-*.AppImage` and run it. Keep it in
  one place (e.g. `~/Applications`): "Start at login" and the AI agents point at that path. Needs `fuse2`
  (`sudo pacman -S fuse2` on Arch; Ubuntu 24.04: `sudo apt install libfuse2t64`).

Your tasks are in `~/TaskBoard`. What works depends on the desktop session:

| | X11 (Mint, Ubuntu on Xorg) | Wayland (Ubuntu default) |
|---|---|---|
| Tray icon | yes | yes (Ubuntu's AppIndicator extension, on by default; Arch GNOME: install it) |
| Widget "On desktop" | yes | floats on top instead |
| Global hotkey | yes | only if the desktop supports the global-shortcuts portal |

Build it yourself (Node.js 24+): `npm install && npm run dist:desktop:linux` → `packages/desktop/release/`.

</details>

## Use

- `Ctrl+Alt+Space` shows/hides the window (see the Wayland note in [Install](#install)), `Ctrl+N` adds a task.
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

<details>
<summary>Publishing an update (maintainer)</summary>

Bump `version` in `packages/desktop/package.json`, commit and push, then `npm run release` (needs `gh auth login`
once). It builds the installer and creates the GitHub release `v<version>`. GitHub Actions
(`.github/workflows/build.yml`) then adds the Linux `.AppImage`, `.deb` and `latest-linux.yml` to that release (a few
minutes later). Actions → **Build** → **Run workflow** makes test builds of both.

</details>

## Connect an AI agent

The app ships a standard MCP server (stdio), so any agent that supports MCP can use it, even while the app is closed.
Every agent runs the same command with the same environment variable `ELECTRON_RUN_AS_NODE=1`:

| Installed with | Command | Argument |
|---|---|---|
| Windows installer | `C:\Users\<you>\AppData\Local\Programs\taskboard\TaskBoard.exe` | `C:\Users\<you>\AppData\Local\Programs\taskboard\resources\app.asar\out\main\mcp.js` |
| Linux .deb | `/opt/TaskBoard/taskboard` | `/opt/TaskBoard/resources/app.asar/out/main/mcp.js` |
| Linux AppImage | `/home/<you>/Applications/taskboard-app/taskboard` | `/home/<you>/Applications/taskboard-app/resources/app.asar/out/main/mcp.js` |

Replace `<you>` with your user folder name: JSON and TOML configs don't expand `~` or `%LOCALAPPDATA%`. The AppImage
must be extracted once first, see [docs/domains/mcp.md](docs/domains/mcp.md#linux). Below, `<COMMAND>` and
`<ARGUMENT>` stand for the two columns of your row.

**Approvals.** Reading tasks is harmless; changes should need your OK. Not every agent asks by default:

| Agent | Out of the box | Reads free, changes ask | Tested |
|---|---|---|---|
| Claude Code | asks before every call | allowlist the 4 read tools | yes |
| Codex | ⚠️ **ran a change without asking** in our test | `default_tools_approval_mode = "writes"` | yes |
| GitHub Copilot CLI | asks before every call | `--allow-tool` for the 4 read tools | yes |
| OpenCode | ⚠️ **ran a change without asking** in our test | `permission` rules | yes |
| Gemini CLI | asks before every call | "Always allow" only on read tools; never `trust: true` | docs only |

The read tools are `list_tasks`, `get_task`, `list_categories` and `list_milestones`. Every other tool changes data.

<details open>
<summary><b>Claude Code</b></summary>

```powershell
claude mcp add --scope user taskboard -e ELECTRON_RUN_AS_NODE=1 -- "C:\Users\<you>\AppData\Local\Programs\taskboard\TaskBoard.exe" "C:\Users\<you>\AppData\Local\Programs\taskboard\resources\app.asar\out\main\mcp.js"
```

```bash
# Linux .deb
claude mcp add --scope user taskboard -e ELECTRON_RUN_AS_NODE=1 -- /opt/TaskBoard/taskboard /opt/TaskBoard/resources/app.asar/out/main/mcp.js
```

Optional: let Claude read tasks without asking by adding this to `%USERPROFILE%\.claude\settings.json` (Linux:
`~/.claude/settings.json`). Don't add the write tools, so changes still need your approval.

```json
{ "permissions": { "allow": [
  "mcp__taskboard__list_tasks",
  "mcp__taskboard__get_task",
  "mcp__taskboard__list_categories",
  "mcp__taskboard__list_milestones"
] } }
```

Then run `claude` and ask *"list my tasks"*.

**`/next-task` skill** (optional): picks your top Doing task, does it, logs a note and marks it done.

```powershell
Copy-Item -Recurse skills\next-task "$env:USERPROFILE\.claude\skills\next-task"
```

</details>

<details>
<summary><b>Codex</b> (CLI and IDE extension)</summary>

```bash
codex mcp add taskboard --env ELECTRON_RUN_AS_NODE=1 -- <COMMAND> <ARGUMENT>
```

⚠️ Then open `~/.codex/config.toml` (Windows: `%USERPROFILE%\.codex\config.toml`) and add the approval line **under
`[mcp_servers.taskboard]`, above its `env` table**. Without it Codex changes your tasks without asking. Below the
`env` table it becomes an environment variable and does nothing.

```toml
[mcp_servers.taskboard]
command = '<COMMAND>'
args = ['<ARGUMENT>']
default_tools_approval_mode = "writes"

[mcp_servers.taskboard.env]
ELECTRON_RUN_AS_NODE = "1"
```

`"writes"` runs tools marked read-only and asks before the others.

</details>

<details>
<summary><b>GitHub Copilot</b> (CLI and VS Code)</summary>

```bash
copilot mcp add taskboard --env ELECTRON_RUN_AS_NODE=1 -- <COMMAND> <ARGUMENT>
```

This writes `~/.copilot/mcp-config.json`, which VS Code's Copilot agent mode also reads. Copilot asks before every
call. To let it read without asking, start it with:

```bash
copilot --allow-tool 'taskboard(list_tasks)' --allow-tool 'taskboard(get_task)' --allow-tool 'taskboard(list_categories)' --allow-tool 'taskboard(list_milestones)'
```

Don't use `--allow-all-tools` or `--allow-tool 'taskboard'`: they also allow every change. JetBrains and Visual Studio:
see [docs/domains/mcp.md](docs/domains/mcp.md#github-copilot).

</details>

<details>
<summary><b>OpenCode</b></summary>

Use OpenCode **1.18.33 or later** (`opencode upgrade`): older versions have known security flaws
([GHSA-632h-h47v-g4x4](https://github.com/sst/opencode/security/advisories/GHSA-632h-h47v-g4x4)) and can't use current
models.

Add to `~/.config/opencode/opencode.jsonc` (Windows: `%USERPROFILE%\.config\opencode\opencode.jsonc`). OpenCode
uses a command **array** and `environment`, not `env`:

```jsonc
{
  "mcp": {
    "taskboard": {
      "type": "local",
      "command": ["<COMMAND>", "<ARGUMENT>"],
      "environment": { "ELECTRON_RUN_AS_NODE": "1" }
    }
  },
  // ⚠️ Without this, OpenCode changes your tasks without asking.
  "permission": {
    "taskboard_*": "ask",
    "taskboard_list_tasks": "allow",
    "taskboard_get_task": "allow",
    "taskboard_list_categories": "allow",
    "taskboard_list_milestones": "allow"
  }
}
```

Keep `"taskboard_*": "ask"` first: the later, more specific rules win.

</details>

<details>
<summary><b>Gemini CLI, Cursor, Claude Desktop</b></summary>

They share the same `mcpServers` shape:

```json
{
  "mcpServers": {
    "taskboard": {
      "command": "<COMMAND>",
      "args": ["<ARGUMENT>"],
      "env": { "ELECTRON_RUN_AS_NODE": "1" }
    }
  }
}
```

| Agent | File (user scope) |
|---|---|
| Gemini CLI | `~/.gemini/settings.json` |
| Cursor | `~/.cursor/mcp.json` |
| Claude Desktop | Windows `%APPDATA%\Claude\claude_desktop_config.json`, Linux `~/.config/Claude/claude_desktop_config.json` |

In JSON, Windows paths need double backslashes (`C:\\Users\\...`). Gemini CLI: never set `"trust": true` here, it
skips every approval.

</details>

<details>
<summary><b>Other agents</b> (Zed, Cline, Windsurf, JetBrains…)</summary>

Any MCP client works with the command, argument and environment variable above. Configs for Zed, Cline and Copilot in
JetBrains / Visual Studio, plus each agent's approval settings, are in [docs/domains/mcp.md](docs/domains/mcp.md).

</details>

## Uninstall

Windows Settings → Apps. ⚠️ This also deletes your tasks, so use **Export JSON** (top bar) first.

Linux: `sudo apt remove taskboard` (or delete the AppImage). Your tasks **stay** in `~/TaskBoard`; delete that folder
yourself if you want them gone, and `~/.config/autostart/taskboard.desktop` if "Start at login" was on.

## Development

`npm run dev:desktop` · `npm test` · `npm run typecheck`. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
