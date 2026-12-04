# Domain: mcp

## Purpose
Let Claude Code read and manage tasks. Claude Code launches this server on demand over
stdio, so it works from any terminal and even when the desktop app is closed. It uses the
user's Claude subscription through Claude Code, so no API key is needed.

## Responsibilities
- Implement an MCP server with `@modelcontextprotocol/sdk` (stdio transport).
- Map each tool to core services. No SQL here.
- Notes written through MCP use `author: 'claude'`.

## Public contract (MCP tools)
| Tool | Input | Result |
|---|---|---|
| `list_tasks` | `status?`, `category?`, `due_before?`, `search?`, `include_archived?`, `sort?` | tasks |
| `get_task` | `id` | task + subtasks + notes |
| `create_task` | `title`, `description?`, `category?`, `priority?`, `due_at?` (omitted: the app's default due date; `null`: none), `remind_at?` | task |
| `update_task` | `id`, any editable fields | task |
| `move_task` | `id`, `status` | task |
| `complete_task` | `id` | task |
| `add_note` | `id`, `body` | note |
| `add_subtask` | `id`, `title` | subtask |
| `update_subtask` | `subtask_id`, `title?`, `note?` (null clears), `done?` | subtask (ticking the last one completes the task; unticking on a done task moves it to doing) |
| `delete_subtask` | `subtask_id` | ok (permanent) |
| `list_categories` | – | categories (`id`, `name`, `color`, `abbreviation`, `is_default`) |
| `list_milestones` | `category?` | milestones by date, each with its linked tasks |
| `create_milestone` | `title`, `date`, `description?`, `category?` | milestone |
| `update_milestone` | `milestone`, `title?`, `date?`, `description?`, `category?` | milestone (its tasks don't move) |
| `delete_milestone` | `milestone` | ok (its tasks stay, unlinked) |
| `delete_task` | `id` | ok (archives the task; restore and hard delete are only in the app) |

`category` inputs accept a category name (case-insensitive). `milestone` inputs accept a milestone id or title
(case-insensitive). `list_tasks`, `create_task` and `update_task` take `milestone?` (`null` unlinks in `update_task`).
Tasks show `milestone` (title) and `milestone_id`.

`create_task` without `due_at` uses the desktop app's "Default due date" setting (`defaultDueDays` in `settings.json`
next to the database, read on every call; missing or invalid → 1 day): N days after creation at 09:00 local, or no
due date when the setting is none. `due_at: null` always creates an undated task.

## Permissions (required)
Claude may add, edit, manage, complete and delete tasks, but **only with the user's
permission**. Reading is free.

| Tool | Permission |
|---|---|
| `list_tasks`, `get_task`, `list_categories`, `list_milestones` | free: may be allowlisted |
| `create_task`, `update_task`, `move_task`, `complete_task`, `add_note`, `delete_task`, `add_subtask`, `update_subtask`, `delete_subtask`, `create_milestone`, `update_milestone`, `delete_milestone` | **always ask the user** |

How it is enforced:
- Claude Code asks before every MCP tool call that is not allowlisted. Only the read tools
  are added to `permissions.allow` (user settings `~/.claude/settings.json`):
  ```json
  { "permissions": { "allow": [
    "mcp__taskboard__list_tasks",
    "mcp__taskboard__get_task",
    "mcp__taskboard__list_categories",
    "mcp__taskboard__list_milestones"
  ] } }
  ```
- Write tools must **never** be added to `permissions.allow`, so each call shows an approval prompt.
- Tool annotations: read tools `readOnlyHint: true`. `delete_task`, `delete_subtask` and `delete_milestone` `destructiveHint: true`.

## Registration (once, user scope)

### Installed app (session 4, recommended)
The installer ships the server with the app (`resources\mcp\mcp.mjs`, bundled from this package). It runs as plain Node
with TaskBoard's own executable, so **no Node.js install is needed**:
- command: `%LOCALAPPDATA%\Programs\taskboard\TaskBoard.exe`
- args: `%LOCALAPPDATA%\Programs\taskboard\resources\mcp\mcp.mjs`
- env: `ELECTRON_RUN_AS_NODE=1`

It lives **outside `app.asar`** on purpose: agents keep the server running, and a process that loaded anything from
`app.asar` keeps that file locked, so a Windows update fails with *"Failed to uninstall old application files: 2"*.
`packages/desktop/electron.vite.mcp.config.ts` builds it into `out/mcp` (everything bundled, plus its own copy of
`better-sqlite3` with the one native prebuild); electron-builder ships that as `extraResources` → `resources/mcp/`. A
build guard fails if the bundle imports anything else. `npm run check:mcp` (run by `npm run release` and CI) starts
the packaged server, calls its tools and, on Windows, checks that every file of the app can be renamed while it runs.

**Updating from 1.5.0 or earlier.** Up to 1.5.0 the server was `resources\app.asar\out\main\mcp.js`. That path is now
a stub that prints the new path and exits. To update:
1. Close every Claude Code / Claude Desktop / other agent session that uses TaskBoard (or end the `TaskBoard.exe`
   processes that run `mcp.js`). The 1.5.0 updater can't replace the app while one of them runs.
2. Update (in-app restart or the installer).
3. Register again: `claude mcp remove --scope user taskboard`, then the `claude mcp add` command below (other agents:
   change the path in their config).

It speaks standard MCP over stdio, so any MCP client can use it. The installer doesn't edit any agent config.
Register it yourself with one of the configs below, replacing `<you>` with your Windows user folder name
(JSON and TOML configs don't expand `%LOCALAPPDATA%`).

Claude Code:
```
claude mcp add --scope user taskboard -e ELECTRON_RUN_AS_NODE=1 -- "C:\Users\<you>\AppData\Local\Programs\taskboard\TaskBoard.exe" "C:\Users\<you>\AppData\Local\Programs\taskboard\resources\mcp\mcp.mjs"
```

Claude Desktop (`%APPDATA%\Claude\claude_desktop_config.json`), Cursor (`~/.cursor/mcp.json`) and
Gemini CLI (`~/.gemini/settings.json`) use the same `mcpServers` shape:
```json
{
  "mcpServers": {
    "taskboard": {
      "command": "C:\\Users\\<you>\\AppData\\Local\\Programs\\taskboard\\TaskBoard.exe",
      "args": ["C:\\Users\\<you>\\AppData\\Local\\Programs\\taskboard\\resources\\mcp\\mcp.mjs"],
      "env": { "ELECTRON_RUN_AS_NODE": "1" }
    }
  }
}
```

VS Code (GitHub Copilot agent mode, `mcp.json`):
```json
{
  "servers": {
    "taskboard": {
      "type": "stdio",
      "command": "C:\\Users\\<you>\\AppData\\Local\\Programs\\taskboard\\TaskBoard.exe",
      "args": ["C:\\Users\\<you>\\AppData\\Local\\Programs\\taskboard\\resources\\mcp\\mcp.mjs"],
      "env": { "ELECTRON_RUN_AS_NODE": "1" }
    }
  }
}
```

Codex CLI (`~/.codex/config.toml`):
```toml
[mcp_servers.taskboard]
command = 'C:\Users\<you>\AppData\Local\Programs\taskboard\TaskBoard.exe'
args = ['C:\Users\<you>\AppData\Local\Programs\taskboard\resources\mcp\mcp.mjs']
env = { ELECTRON_RUN_AS_NODE = "1" }
```

#### Linux
Same server, run by the Linux app's own executable (`ELECTRON_RUN_AS_NODE=1`). It uses `~/TaskBoard/tasks.db`.
- **.deb** (Ubuntu, Mint): command `/opt/TaskBoard/taskboard`, args `/opt/TaskBoard/resources/mcp/mcp.mjs`.
  ```bash
  claude mcp add --scope user taskboard -e ELECTRON_RUN_AS_NODE=1 -- /opt/TaskBoard/taskboard /opt/TaskBoard/resources/mcp/mcp.mjs
  ```
- **AppImage** (Arch, any distro): its files are mounted at a new path on every run, so extract it once to a fixed
  folder and register that copy (re-extract after an update):
  ```bash
  cd ~/Applications && ./TaskBoard-<version>.AppImage --appimage-extract && rm -rf taskboard-app && mv squashfs-root taskboard-app
  claude mcp add --scope user taskboard -e ELECTRON_RUN_AS_NODE=1 -- ~/Applications/taskboard-app/taskboard ~/Applications/taskboard-app/resources/mcp/mcp.mjs
  ```
The JSON/TOML configs above work the same with these paths.

The approval rules in "Permissions" are Claude Code settings. Other agents have their own approval settings, and
the tools' `readOnlyHint`/`destructiveHint` annotations help them decide.

### From the repo (development)
Build first (`npm run build` at the repo root), then:
```
claude mcp add --scope user taskboard -- node "C:\Users\Arthur Heberle\projects\TODOs\packages\mcp\dist\index.js"
```

The server uses `%APPDATA%\TaskBoard\tasks.db` (Linux: `~/TaskBoard/tasks.db`). For testing, the env var `TASKBOARD_DB_PATH`
points it at another file.

## Depends on
- core (services + persistence)

## Used by
- Claude Code

## Acceptance criteria
- Every tool works in MCP Inspector:
  `npx @modelcontextprotocol/inspector node packages/mcp/dist/index.js`
- In a terminal, `claude` → "list my tasks" / "create a study task …" works.
- Changes show up in the open desktop app within about 2 s.
- With the settings above, read tools run without a prompt and every write tool asks for approval.

## `/next-task` skill
A user-scope Claude Code skill at `~/.claude/skills/next-task/SKILL.md`: pick the top task in
Doing, do it, add a note, mark it done. Every write still asks for approval. Its source is kept in the repo at
[`skills/next-task/SKILL.md`](../../skills/next-task/SKILL.md); the README explains how to copy it there.

## Decisions
- `delete_task` archives only. No restore or purge through MCP.
- `list_tasks` can include archived tasks with `include_archived`.
- `list_tasks` order (v1.4.0):
  - Tasks are always grouped by status.
  - Inside each status, the order is the user's saved sort, read on every call from `settings.json` next to the
    database (`taskSortEnabled`, `taskSortRules`; Done only with `taskSortDone`). Otherwise it is board position.
  - Claude may pass `sort: [{ field, direction }]` to override the saved sort. The override applies to every status,
    Done included.
  - A missing or corrupt settings file gives the default order.
  - "Top Doing task" therefore means the top of the user's sorted Doing column.
- `/next-task` is added as a user-scope skill.
