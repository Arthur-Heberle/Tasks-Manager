# Domain: views (dashboards)

## Purpose
Make the UI expandable: tasks can be shown in different **dashboards (views)** over the
same data. The Kanban board ([board-ui](board-ui.md)) is the first view. Others are added later
without changing existing ones.

## Responsibilities
- A **view registry** in the renderer. Each view registers `{ id, name, icon, component }`.
- A view switcher in the main window (tabs or sidebar) that lists the registered views and
  remembers the last one used.
- Shared data + actions for every view through one hook, e.g. `useTaskData()`:
  tasks, categories, notes, live refresh (`onDataChanged`), and actions (create, update,
  move, complete, uncomplete, delete).
- Shared UI building blocks so every view stays easy to interact with: `TaskCard`
  (with the rounded-square checkbox), drag & drop helpers, task detail drawer, filter chips.

## Rules for adding a new view
1. Create a folder `packages/desktop/src/renderer/views/<view-id>/`.
2. Export a component that uses only `useTaskData()` and the shared building blocks.
3. Register it in the view registry.
4. No new IPC or DB access for a view. If a view needs new data, ask the user, then extend the
   domain + IPC contract first.

## Out of scope
- Which future dashboards to build. The user will decide them later.

## Depends on
- desktop-shell IPC contract

## Used by
- board-ui (first view), future dashboards

## Acceptance criteria
- Adding a dummy view requires only a new folder + one registry line.
- Every view reacts live to changes (including changes made by Claude via MCP).

## Open questions
- Which dashboards come after the Kanban (e.g. list, calendar, per-category, stats)?
- Should a user be able to save custom views (filters + layout) from inside the app?
