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
| priority | `low` \| `med` \| `high` | |
| due_at | ISO datetime \| null | |
| remind_at | ISO datetime \| null | |
| position | number | order inside its column |
| created_at, updated_at | ISO datetime | set by service |
| completed_at | ISO datetime \| null | set when moved to `done` |

## Public contract (`TaskService`)
- `create(input) → Task`
- `get(id) → Task | null`
- `update(id, patch) → Task`
- `move(id, status, position?) → Task`
- `complete(id) → Task`
- `uncomplete(id) → Task` (status → `doing`, clears `completed_at`)
- `delete(id) → void`
- `list(filter?: { status?, categoryId?, dueBefore?, search? }) → Task[]`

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

## UI note
Every task is shown with a **square checkbox with rounded corners** to mark it as done
(see [board-ui](board-ui.md) and [widget](widget.md)). Checking it calls `complete(id)`.
Unchecking a done task calls `uncomplete(id)`, which moves it to **`doing`**.

## Open questions
- Default priority when none is given?
- Where does a newly created task go in its column: top or bottom?
- Hard delete or soft delete (archive)?
