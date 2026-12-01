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
| `list_tasks` | `status?`, `category?`, `due_before?`, `search?`, `include_archived?` | tasks |
| `get_task` | `id` | task + notes |
| `create_task` | `title`, `description?`, `category?`, `priority?`, `due_at?`, `remind_at?` | task |
| `update_task` | `id`, any editable fields | task |
| `move_task` | `id`, `status` | task |
| `complete_task` | `id` | task |
| `add_note` | `id`, `body` | note |
| `list_categories` | – | categories (`id`, `name`, `color`, `abbreviation`, `is_default`) |
| `delete_task` | `id` | ok (archives the task; restore and hard delete are only in the app) |

`category` inputs accept a category name (case-insensitive).

## Permissions (required)
Claude may add, edit, manage, complete and delete tasks, but **only with the user's
permission**. Reading is free.

| Tool | Permission |
|---|---|
| `list_tasks`, `get_task`, `list_categories` | free: may be allowlisted |
| `create_task`, `update_task`, `move_task`, `complete_task`, `add_note`, `delete_task` | **always ask the user** |

How it is enforced:
- Claude Code asks before every MCP tool call that is not allowlisted. Only the read tools
  are added to `permissions.allow` (user settings `~/.claude/settings.json`):
  ```json
  { "permissions": { "allow": [
    "mcp__taskboard__list_tasks",
    "mcp__taskboard__get_task",
    "mcp__taskboard__list_categories"
  ] } }
  ```
- Write tools must **never** be added to `permissions.allow`, so each call shows an approval prompt.
- Tool annotations: read tools `readOnlyHint: true`. `delete_task` `destructiveHint: true`.

## Registration (once, user scope)
Build first (`npm run build` at the repo root), then:
```
claude mcp add --scope user taskboard -- node "C:\Users\Arthur Heberle\projects\TODOs\packages\mcp\dist\index.js"
```

The server uses `%APPDATA%\TaskBoard\tasks.db`. For testing, the env var `TASKBOARD_DB_PATH`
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
Doing, do it, add a note, mark it done. Every write still asks for approval.

## Decisions
- `delete_task` archives only. No restore or purge through MCP.
- `list_tasks` can include archived tasks with `include_archived`.
- `/next-task` is added as a user-scope skill.
