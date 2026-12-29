# Domain: mcp

## Purpose
Let AI agents (Claude Code, Codex, GitHub Copilot, OpenCode, Gemini CLI, Cursor…) read and manage tasks. The agent
launches this server on demand over stdio, so it works from any terminal and even when the desktop app is closed. It
uses the agent's own subscription, so no API key is needed.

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
| `list_milestones` | `category?` | milestones by date, each with `done` (automatic: all its linked tasks are done) and its linked tasks |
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

How it is enforced (Claude Code; other agents: see [Agents and approvals](#agents-and-approvals)):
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

### Installed app (recommended)
The installer ships the server with the app (`resources\mcp\mcp.mjs`, bundled from this package). It runs as plain Node
with TaskBoard's own executable, so **no Node.js install is needed**. Every agent uses the same three values:

| Installed with | command | args |
|---|---|---|
| Windows installer | `C:\Users\<you>\AppData\Local\Programs\taskboard\TaskBoard.exe` | `C:\Users\<you>\AppData\Local\Programs\taskboard\resources\mcp\mcp.mjs` |
| Linux .deb | `/opt/TaskBoard/taskboard` | `/opt/TaskBoard/resources/mcp/mcp.mjs` |
| Linux AppImage | `/home/<you>/Applications/taskboard-app/taskboard` | `/home/<you>/Applications/taskboard-app/resources/mcp/mcp.mjs` |

env: `ELECTRON_RUN_AS_NODE=1`.

It lives **outside `app.asar`** on purpose: agents keep the server running, and a process that loaded anything from
`app.asar` keeps that file locked, so a Windows update fails with *"Failed to uninstall old application files: 2"*.
`packages/desktop/electron.vite.mcp.config.ts` builds it into `out/mcp` (everything bundled, plus its own copy of
`better-sqlite3` with the one native prebuild); electron-builder ships that as `extraResources` → `resources/mcp/`. A
build guard fails if the bundle imports anything else. `npm run check:mcp` (run by `npm run release` and CI) starts
a copy of the packaged server outside the repo (inside it, Node would find missing packages in the repo's own
`node_modules`), calls its tools and, on Windows, checks that every file of the app can be renamed while it runs.

**Updating from 1.5.0 or earlier.** Up to 1.5.0 the server was `resources\app.asar\out\main\mcp.js`. That path is now
a stub that prints the new path and exits. To update:
1. Close every Claude Code / Claude Desktop / other agent session that uses TaskBoard (or end the `TaskBoard.exe`
   processes that run `mcp.js`). The 1.5.0 updater can't replace the app while one of them runs.
2. Update (in-app restart or the installer).
3. Register again: `claude mcp remove --scope user taskboard`, then the `claude mcp add` command below (other agents:
   change the path in their config).

It speaks standard MCP over stdio, so any MCP client can use it. The installer doesn't edit any agent config.
JSON and TOML configs don't expand `~`, `$HOME` or `%LOCALAPPDATA%`: write the full path with your user folder name.
In JSON, Windows backslashes are doubled (`C:\\Users\\...`). Below, `<COMMAND>` and `<ARGUMENT>` are the two columns.
For Claude Code, the installed app (1.6.0+) shows the exact command with your paths in **Settings → Claude / MCP**,
with a Copy button (not for the AppImage: extract it first, see Linux below).

#### Linux
It uses `~/TaskBoard/tasks.db`. The **AppImage**'s files are mounted at a new path on every run, so extract it once
to a fixed folder and register that copy (re-extract after an update):
```bash
cd ~/Applications && ./TaskBoard-<version>.AppImage --appimage-extract && rm -rf taskboard-app && mv squashfs-root taskboard-app
```

### Agents and approvals
"Reads free, changes ask" is the rule in [Permissions](#permissions-required). Agents enforce it differently, and in our tests two
of them ran a write without asking until configured:

| Agent | Out of the box | How to apply the rule | Verified |
|---|---|---|---|
| Claude Code | asks for every call | `permissions.allow` with the 4 read tools | tested |
| Codex (CLI, IDE) | **ran a write without asking** (`codex exec`) | `default_tools_approval_mode = "writes"` | tested |
| GitHub Copilot CLI | asks for every call | `--allow-tool 'taskboard(<read tool>)'`, one per read tool | tested |
| OpenCode | **ran a write without asking** (`opencode run`) | `permission` rules | tested |
| Gemini CLI | asks for every call | "Always allow this tool" on read tools only; never `"trust": true` | docs |
| Zed | asks (`agent.tool_permissions.default` is `"confirm"`) | per-tool rules keyed `mcp:taskboard:<tool>` | docs |
| Cline | asks | `autoApprove` with the 4 read tools | docs |
| VS Code (Copilot), JetBrains, Visual Studio, Claude Desktop | asks | the agent's own approval UI | docs |
| Cursor, Windsurf | unknown | unknown | not verified (docs unreachable) |

"Tested" means checked on 2026-12-04 against a test database (`TASKBOARD_DB_PATH`): a read tool ran, and a write ran
or was blocked as listed. Codex 0.172 (`codex exec`), Copilot CLI 1.0.119 (`copilot -p`), OpenCode 1.19.6
(`opencode run`), Claude Code 2.1.335 (`claude -p`). Codex was re-run (read ok, write blocked) against the
packaged 1.5.1 Linux build: `linux-unpacked/taskboard` + `resources/mcp/mcp.mjs`.

#### Claude Code
```
claude mcp add --scope user taskboard -e ELECTRON_RUN_AS_NODE=1 -- <COMMAND> <ARGUMENT>
```
Approvals: see [Permissions](#permissions-required).

#### Codex (CLI and IDE extension)
```
codex mcp add taskboard --env ELECTRON_RUN_AS_NODE=1 -- <COMMAND> <ARGUMENT>
```
It writes `~/.codex/config.toml`. Add `default_tools_approval_mode` **under `[mcp_servers.taskboard]`, above the
`env` table**; appended at the end it lands in the `env` table as an environment variable and has no effect:
```toml
[mcp_servers.taskboard]
command = '<COMMAND>'
args = ['<ARGUMENT>']
default_tools_approval_mode = "writes"   # read-only tools run, the others ask

[mcp_servers.taskboard.env]
ELECTRON_RUN_AS_NODE = "1"
```

#### GitHub Copilot
CLI (1.0+):
```
copilot mcp add taskboard --env ELECTRON_RUN_AS_NODE=1 -- <COMMAND> <ARGUMENT>
```
It writes `~/.copilot/mcp-config.json` (or `$COPILOT_HOME/mcp-config.json`), which VS Code's Copilot agent mode also
reads:
```json
{
  "mcpServers": {
    "taskboard": {
      "type": "local",
      "command": "<COMMAND>",
      "args": ["<ARGUMENT>"],
      "env": { "ELECTRON_RUN_AS_NODE": "1" },
      "tools": ["*"]
    }
  }
}
```
Reads without a prompt: `copilot --allow-tool 'taskboard(list_tasks)' --allow-tool 'taskboard(get_task)' --allow-tool
'taskboard(list_categories)' --allow-tool 'taskboard(list_milestones)'`. Never `--allow-all-tools` or
`--allow-tool 'taskboard'` (they allow the write tools too).

JetBrains and Visual Studio: Copilot Chat → tools icon → **Add MCP Tools** opens their `mcp.json`, which uses a
`servers` key:
```json
{
  "servers": {
    "taskboard": {
      "type": "stdio",
      "command": "<COMMAND>",
      "args": ["<ARGUMENT>"],
      "env": { "ELECTRON_RUN_AS_NODE": "1" }
    }
  }
}
```

#### OpenCode
Version **1.18.33 or later** (security fixes, e.g.
[GHSA-632h-h47v-g4x4](https://github.com/sst/opencode/security/advisories/GHSA-632h-h47v-g4x4)).
`~/.config/opencode/opencode.jsonc`. Note the command array and `environment`:
```jsonc
{
  "mcp": {
    "taskboard": {
      "type": "local",
      "command": ["<COMMAND>", "<ARGUMENT>"],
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
The wildcard comes first; the more specific rules after it win. The schema marks `permission` as deprecated in favour
of a `permissions` rule list, but OpenCode 1.19 refuses to start with `permissions` ("V2 permissions are not supported
by OpenCode V1"). When OpenCode moves to V2, the equivalent (not tested) is:
```json
"permissions": [
  { "action": "taskboard_*", "resource": "*", "effect": "ask" },
  { "action": "taskboard_list_tasks", "resource": "*", "effect": "allow" }
]
```
(one `allow` rule per read tool).

#### Gemini CLI, Cursor, Claude Desktop
Same `mcpServers` shape:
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
- Gemini CLI: `~/.gemini/settings.json`, or `gemini mcp add -s user -e ELECTRON_RUN_AS_NODE=1 taskboard <COMMAND>
  <ARGUMENT>`. Don't add `"trust": true`: it skips every confirmation for the server.
- Cursor: `~/.cursor/mcp.json` (not verified: Cursor's MCP docs could not be reached).
- Claude Desktop: Windows `%APPDATA%\Claude\claude_desktop_config.json`, Linux `~/.config/Claude/claude_desktop_config.json`.

#### Zed
`settings.json` (command palette → "zed: open settings file"):
```json
{
  "context_servers": {
    "taskboard": {
      "command": "<COMMAND>",
      "args": ["<ARGUMENT>"],
      "env": { "ELECTRON_RUN_AS_NODE": "1" }
    }
  }
}
```
Keep `agent.tool_permissions.default` at `"confirm"` and allow only the read tools (`mcp:taskboard:list_tasks`, …).

#### Cline
"Configure MCP Servers" (CLI: `~/.cline/data/settings/cline_mcp_settings.json`), `mcpServers` shape as above plus:
```json
"autoApprove": ["list_tasks", "get_task", "list_categories", "list_milestones"]
```

#### Windsurf and others
Any MCP client takes the same command, argument and env. Windsurf's docs now redirect elsewhere, so its config file
was not verified.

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
- Any MCP client: Claude Code, Codex, GitHub Copilot, OpenCode, Gemini CLI, Cursor, Claude Desktop, Zed, Cline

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
