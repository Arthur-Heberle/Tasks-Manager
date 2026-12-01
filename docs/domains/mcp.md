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
| `list_tasks` | `status?`, `category?`, `due_before?`, `search?` | tasks |
| `get_task` | `id` | task + notes |
| `create_task` | `title`, `description?`, `category?`, `priority?`, `due_at?`, `remind_at?` | task |
| `update_task` | `id`, any editable fields | task |
| `move_task` | `id`, `status` | task |
| `complete_task` | `id` | task |
| `add_note` | `id`, `body` | note |
| `list_categories` | – | categories |
| `delete_task` | `id` | ok |

`category` inputs accept a category name (case-insensitive).

## Registration (once, user scope)
```
claude mcp add --scope user taskboard -- node "C:\Users\Arthur Heberle\projects\TODOs\packages\mcp\dist\index.js"
```

## Depends on
- core (services + persistence)

## Used by
- Claude Code

## Acceptance criteria
- Every tool works in MCP Inspector:
  `npx @modelcontextprotocol/inspector node packages/mcp/dist/index.js`
- In a terminal, `claude` → "list my tasks" / "create a study task …" works.
- Changes show up in the open desktop app within about 2 s.

## Open questions
- Should `delete_task` exist, or should Claude only be allowed to complete tasks?
- Add a Claude Code slash command / skill such as `/next-task` ("pick my top Doing task, do it,
  add a note, mark done")?
