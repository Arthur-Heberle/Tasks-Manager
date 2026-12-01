# Domain: notes

## Purpose
A history of notes attached to a task. Claude uses it to log what it did on a task when
working through MCP.

## Responsibilities
- Add, list, edit and delete notes for a task.

## Out of scope
- Editing the task itself (see [tasks](tasks.md)).

## Data / model
| Field | Type | Notes |
|---|---|---|
| id | string (UUID) | |
| task_id | string | references tasks |
| body | string | markdown, non-empty |
| author | `me` \| `claude` | |
| created_at | ISO datetime | |
| updated_at | ISO datetime \| null | set when the note is edited |

## Public contract (`NoteService`)
- `add(taskId, body, author) → Note`
- `listForTask(taskId) → Note[]` (oldest first)
- `update(noteId, body) → Note`
- `delete(noteId) → void`

Repository interface: `NoteRepository`.

## Depends on
- tasks (task must exist)

## Used by
- board-ui (detail drawer), mcp

## Acceptance criteria
- Adding a note to a missing task fails with a clear error.
- Notes are deleted when their task is purged (hard delete). Archiving a task keeps its notes.
- Editing a note to an empty body is rejected.

## Decisions
- Notes can be edited and deleted after creation.
