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
| is_default | boolean | true only for the permanent **Tasks** category |

Seeds: **Tasks** (default, permanent) `#64748B`, Study `#3B82F6`, Work `#F59E0B`,
Personal `#22C55E`.

## Default category: "Tasks"
- Exactly one category, **Tasks**, is the main/default category (`is_default = true`).
- It can never be deleted, but it **can be renamed and recolored**. Code must identify it by
  `is_default`, never by its name.
- Tasks created without a category go here.
- When any other category is deleted, all its tasks are moved to **Tasks**.
- The [widget](widget.md) shows the tasks of this category.

## Public contract (`CategoryService`)
- `create({ name, color }) → Category`
- `update(id, patch) → Category`
- `delete(id) → void` (moves the category's tasks to **Tasks**, fails for the default category)
- `getDefault() → Category`
- `list() → Category[]`

Repository interface: `CategoryRepository`.

## Depends on
- nothing

## Used by
- tasks, board-ui, widget, mcp, cli

## Acceptance criteria
- Duplicate names are rejected.
- Seeds are created only once.
- Deleting the **Tasks** category is rejected.
- Deleting another category moves all its tasks to **Tasks** in the same transaction.

## Decisions
- Seed colors: Tasks `#64748B`, Study `#3B82F6`, Work `#F59E0B`, Personal `#22C55E`.
