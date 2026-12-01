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
| category_id | string \| null | references [categories](categories.md) |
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

## UI note
Every task is shown with a **square checkbox with rounded corners** to mark it as done
(see [board-ui](board-ui.md) and [widget](widget.md)). Checking it calls `complete(id)`.

## Open questions
- When a task is created without a category, should it go to the default **Tasks** category
  (making `category_id` required) or stay without a category?
- Unchecking a done task's checkbox: move it back to which status (`todo` or `doing`)?
- Default priority when none is given?
- Should moving a task out of `done` clear `completed_at` (assumed above, needs confirmation)?
- Where does a newly created task go in its column: top or bottom?
- Hard delete or soft delete (archive)?
