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
| abbreviation | string | 1–4 characters, stored lowercase, not unique. Shown on cards (e.g. `sdy`). Default: first 3 letters/digits of the name, lowercased |
| is_default | boolean | true only for the permanent **Tasks** category |

Seeds: **Tasks** (default, permanent) `#64748B` `tsk`, Study `#3B82F6` `sdy`, Work `#F59E0B` `wrk`,
Personal `#22C55E` `prs`.

## Default category: "Tasks"
- Exactly one category, **Tasks**, is the main/default category (`is_default = true`).
- It can never be deleted, but it **can be renamed and recolored**. Code must identify it by
  `is_default`, never by its name.
- Tasks created without a category go here.
- When any other category is deleted, all its tasks and [milestones](milestones.md) are moved to **Tasks**.
- The [widget](widget.md) shows the tasks of this category.

## Public contract (`CategoryService`)
- `create({ name, color, abbreviation? }) → Category`
- `update(id, patch: { name?, color?, abbreviation? }) → Category`
- `delete(id) → void` (moves the category's tasks and milestones to **Tasks**, fails for the default category)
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
- Abbreviation (session 2): added by migration 002. Existing seed categories (matched by their
  original name) get `tsk` / `sdy` / `wrk` / `prs`, and all others get the default rule. The UI keeps category
  colors to a small dot on the filter chips. Cards show the full name, or the abbreviation when the card is too narrow (session 4).
