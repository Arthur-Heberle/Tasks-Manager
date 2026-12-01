# Domain: categories

## Purpose
Group tasks by area of life (Study, Work, Personal…), used for filtering and color coding.

## Responsibilities
- Create, rename, recolor, delete and list categories.
- Seed default categories on first run.

## Out of scope
- Task logic (see [tasks](tasks.md)).

## Data / model
| Field | Type | Notes |
|---|---|---|
| id | string (UUID) | |
| name | string | required, unique (case-insensitive) |
| color | string | hex color |

Seeds: Study, Work, Personal.

## Public contract (`CategoryService`)
- `create({ name, color }) → Category`
- `update(id, patch) → Category`
- `delete(id) → void`
- `list() → Category[]`

Repository interface: `CategoryRepository`.

## Depends on
- nothing

## Used by
- tasks, board-ui, widget, mcp, cli

## Acceptance criteria
- Duplicate names are rejected.
- Seeds are created only once.

## Open questions
- What happens to tasks when their category is deleted: set to no category, block the delete, or move them to another category?
- Default seed colors?
