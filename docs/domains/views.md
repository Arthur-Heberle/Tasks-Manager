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

## Implementation (session 2)
- `views/registry.ts`: `VIEWS: ViewDefinition[]` (`{ id, name, icon, component }`). Each view's
  `views/<id>/index.ts` exports its definition, and one line in `VIEWS` registers it.
- `views/useTaskData.tsx`: `<TaskDataProvider>` loads `data.snapshot()` and refreshes on
  `onDataChanged`. Refreshes that overlap are merged into one. It exposes tasks, archived, categories,
  noteCounts, `version` and `actions`. Moves and complete/uncomplete are optimistic. Failed actions
  go to an error toast instead of throwing.
- `views/viewState.tsx`: shared UI state. Category filter (multi-select, empty = All), search,
  and which task the drawer shows.
- Shared blocks in `views/shared/`: `TaskCard`, `Checkbox` (rounded square), `FilterChips` (+ category
  menu and Manage dialog), `DetailDrawer`, `NotesPanel`, `NotesFlyout` (slides out of the card's
  right edge, or the left one when there's no room), `Markdown` (view + editor with live preview, no raw
  HTML), `Dialog` (modal + in-app confirm), `Popover`, `dates`, `filters`.
- The switcher is tabs (default) or an icon sidebar (`settings.switcher`). The last view is saved in
  `settings.lastView`.
- All UI text is in `app/strings.ts`.

## Roadmap view (`views/roadmap/`)
The second dashboard, between Board and Archive. It needed new data (subtasks, milestones, bulk task
actions), which was agreed with the user and added to the domains + IPC contract first.
- **Contents**: tasks **with a due date** (done ones dimmed, archived ones hidden) and every
  [milestone](milestones.md), on **one horizontal time axis**. Overlapping items stack into rows, colored by
  category. Milestones are ◆ markers in a band above the tasks, with a dashed line down the timeline.
  A line marks today.
- **Zoom**: Day / Week / Month (`settings.roadmapZoom`). It opens scrolled to today; "Today" scrolls back.
- **Filter**: its own category chips (`FilterChips` with `selected` / `onToggle` / `onClear`), saved in
  `settings.roadmapCategoryFilter`, independent from the Board's. The header search applies too.
- **Click** a task to expand it in place: due date, category, milestone, priority, description (markdown),
  the [subtask](subtasks.md) checklist (tick, edit notes) and "Open details" (the detail drawer).
  Click a milestone to edit it (title, date, category, description, delete). "New milestone" creates one.
- **Add a task**: "New task", or double-click an empty day on the timeline (that day is pre-filled). The dialog
  asks title, due date (required, default today), category (default: the selected Roadmap chip when exactly one
  is selected, else Tasks), priority, milestone and description. New tasks go to To do.
- **Drag** an item along the axis to change its date. It snaps to whole days and keeps the time of day.
- **Select**: Ctrl+click toggles an item; Shift+click selects the range in date order from the last
  clicked item (Ctrl+Shift adds the range). Tasks and milestones can be mixed. Esc clears.
- **With a selection**: dragging any selected item moves all of them by the same number of days; the bar
  offers Mark done, Priority, Category (tasks and milestones), Milestone (link / unlink tasks) and Archive
  (tasks archived with Undo; selected milestones deleted after a confirm). Delete key = Archive.
- A milestone follows a linked task that is dragged past it (domain rule, see milestones).
- Pure helpers: `timeline.ts` (day ↔ x, range, ticks, row packing, drag snapping) and `selection.ts`.

## Decisions (session 2)
- Saved custom views: no. Future dashboards: undecided.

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
- Which dashboards come after the Kanban (e.g. list, calendar, per-category, stats)? Deferred: the
  user will decide later. Registered so far: Board, Roadmap, Archive.
