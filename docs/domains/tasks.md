# Domain: tasks

## Purpose
The core of the app. A task is one item on the Kanban board.

## Responsibilities
- Create, read, update, delete tasks.
- Move tasks between statuses and reorder them within a column.
- Complete tasks (set `completed_at`).
- List tasks with filters.

## Out of scope
- Storage details (see [persistence](persistence.md)).
- Notifications (see [reminders](reminders.md)).
- UI (see [board-ui](board-ui.md)).

## Data / model
| Field | Type | Notes |
|---|---|---|
| id | string (UUID) | |
| title | string | required, non-empty |
| description | string \| null | markdown |
| status | `todo` \| `doing` \| `done` | default `todo` |
| category_id | string | required. References [categories](categories.md). Defaults to the **Tasks** category when not given |
| priority | `low` \| `med` \| `high` | default `med` |
| due_at | ISO datetime \| null | |
| remind_at | ISO datetime \| null | |
| position | number | order inside its column. New tasks go to the **bottom** |
| created_at, updated_at | ISO datetime | set by service |
| completed_at | ISO datetime \| null | set when moved to `done` |
| archived_at | ISO datetime \| null | set by `delete` (soft delete). Archived tasks are hidden by default |

## Public contract (`TaskService`)
- `create(input) → Task`
- `get(id) → Task | null`
- `update(id, patch) → Task`
- `move(id, status, position?) → Task`
- `complete(id) → Task`
- `uncomplete(id) → Task` (status → `doing`, clears `completed_at`)
- `delete(id) → void` (soft delete: sets `archived_at`)
- `restore(id) → Task` (clears `archived_at`)
- `purge(id) → void` (hard delete, also deletes its notes; only from the app's archive screen)
- `list(filter?: { status?, categoryId?, dueBefore?, search?, includeArchived? }) → Task[]`
  (archived tasks excluded unless `includeArchived`)

Repository interface: `TaskRepository` (implemented in persistence).

## Depends on
- categories (to validate `category_id`)

## Used by
- board-ui, widget, mcp, cli, reminders

## Acceptance criteria
- All contract functions are covered by unit tests using an in-memory repository.
- Moving to `done` sets `completed_at`. Moving out of `done` clears it.
- `list` returns tasks ordered by `position` within each status.
- Creating a task without a category puts it in the **Tasks** category.
- `uncomplete` moves a done task to `doing`.
- A task created without a priority gets `med`.
- A new task is placed at the bottom of its column.
- `delete` archives; archived tasks are not in `list()` by default; `restore` brings them back;
  `purge` removes the task and its notes permanently.

## UI note
Every task is shown with a **square checkbox with rounded corners** to mark it as done
(see [board-ui](board-ui.md) and [widget](widget.md)). Checking it calls `complete(id)`.
Unchecking a done task calls `uncomplete(id)`, which moves it to **`doing`**.
Ticking the last open [subtask](subtasks.md) completes the task too; unticking a subtask of a done task
uncompletes it.

## Decisions
- Default priority: `med`.
- New tasks go to the bottom of their column.
- Soft delete (archive). The app has an archive screen to restore or hard delete (purge).
