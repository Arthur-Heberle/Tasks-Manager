# Domain: board-ui

## Purpose
The Kanban board: the **first view** registered in the [views](views.md) framework. It uses
the shared `useTaskData()` hook and the shared `TaskCard`, drawer and filter components.

## Responsibilities
- Three columns: To do / Doing / Done.
- Drag & drop between and within columns (`@dnd-kit`), which persists status and position.
- Each card has a **square checkbox with rounded corners** to mark the task as done
  (calls `tasks.complete`). Unchecking calls `tasks.uncomplete`, which moves it to Doing.
- Category filter chips, plus priority and due-date badges on cards.
- Quick-add bar (title + optional category).
- Task detail drawer: edit all fields, see and add notes (shows author me/claude).
- Category management (create/rename/recolor/delete).
- Live refresh on `onDataChanged`.

## Out of scope
- Direct DB access. Everything goes through `window.api` (see [desktop-shell](desktop-shell.md)).

## Public contract
- None (leaf adapter).

## Depends on
- [views](views.md) (registry, `useTaskData()`, shared components)

## Used by
- end user

## Acceptance criteria
- A task created by Claude via MCP appears within about 2 s without a manual refresh.
- Drag & drop order survives an app restart.
- Usable with keyboard (quick-add focus, Enter to save, Esc to close drawer).

## Open questions
- Visual style / theme (light, dark, follow Windows)?
- Should the Done column auto-hide old tasks (e.g. after 7 days)?
- Search box needed in the first version?
