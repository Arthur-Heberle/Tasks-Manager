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
  and which task the drawer shows. Switching views closes the drawer.
- Shared blocks in `views/shared/`: `TaskCard`, `Checkbox` (rounded square), `FilterChips` (+ category
  menu and Manage dialog), `DetailDrawer`, `NotesPanel`, `NotesFlyout` (slides out of the card's
  right edge, or the left one when there's no room), `Markdown` (view + editor with live preview, no raw
  HTML), `Dialog` (modal + in-app confirm), `Popover`, `Switch` (on/off), `dates`, `filters`.
- The switcher is tabs (default) or an icon sidebar (`settings.switcher`). The last view is saved in
  `settings.lastView`.
- All UI text is in `app/strings.ts`.

## Roadmap view (`views/roadmap/`)
The second dashboard to be built, between Board and Archive. It needed new data (subtasks, milestones, bulk task
actions), which was agreed with the user and added to the domains + IPC contract first.
- **Contents**: tasks **with a due date** (done ones struck through, archived ones hidden) and every
  [milestone](milestones.md) on one **calendar line** that always shows (even with no tasks) and scrolls:
  one tick per day / week / month (zoom), from the oldest of today, the first created non-archived task and
  the oldest item, to 1 year from today (or the last item, if later). Empty periods are compact ticks; a
  period with items grows to fit them (in horizontal, empty ticks are 20px wide and only major ticks and
  today keep a label). Today's tick is highlighted. Design: `Roadmap.html` (Inter + Space Grotesk, bundled via `@fontsource`; colors
  mapped onto the Light/Dark tokens).
- **Layout**: Horizontal / Vertical switch, saved in `settings.roadmapLayout` (default horizontal).
  - Vertical: the line runs down the middle; items alternate left / right with their date on the other side.
  - Horizontal: the mirror: the line runs across the middle; items alternate above / below.
  - Small window (Roadmap narrower than 720px, container query): vertical puts the line on the left and
    every card on the right.
- **Task card**: status dot on the line; status pill (To do / Doing / Done), priority label (only the
  priorities chosen in Settings, same rule as the Kanban), category, done checkbox, a ◆ **milestone chip**
  when it is linked to one (milestone title in its category color; clicking it scrolls to the milestone,
  flashes it and opens its linked-tasks panel, without opening the card), subtask counter, title, summary (first line of the description). The date side shows the due date
  (red when overdue) and "In 3 days" / "2 days late".
  **Click** a card to open it in place: description (markdown), Due date | Category | Milestone, progress
  bar (subtasks), the tickable [subtask](subtasks.md) checklist, priority tag and "Open details" (the
  drawer). Several cards can be open; clicking again closes one. "Open all / Close all" in the toolbar.
- **Notes** (`roadmap/StickyNotes.tsx`): the latest note sits above the card (outside it, just overlapping its
  top edge; the card keeps its normal shape) as a sticky note (paper
  yellow, tilted, folded corner; author · time; "+N" when there are more). Hovering opens all notes, newest
  first, with Edit (one plain text field, no markdown preview; Ctrl+Enter saves, Esc cancels) / Delete. The card's note button (with the count; shown on hover when there are none)
  opens a blank sticky note to write one (Ctrl+Enter or Add; Esc or a click outside cancels).
- **Milestones**: a marker **centred on the line** (it covers the line, in the milestone's category color
  so it stands out), with title, date + "In 6 days" and linked-task count. Task cards alternate sides among
  themselves; milestones take no side. Small window: the marker starts at the line on the left.
  Click the marker to edit (title, date, category, description, delete). "New milestone" creates one.
  When all its linked tasks are done it shows a check mark and a struck-through title, also on the tasks' chips.
- **Linked-tasks panel** (`roadmap/MilestonePanel.tsx`): the arrow on a milestone (or a task's milestone
  chip) opens a panel on the right, where the task drawer goes (only one of the two is open at a time):
  milestone title, date, category, and **every** linked task (status, title, due date), by due date with
  undated last. Tasks that are undated or hidden by the Roadmap filter / search are marked "Not on the
  line". Clicking a task closes the panel, scrolls the line to the task and flashes it (when it is on the
  line), and opens its drawer. "Edit milestone" opens the edit dialog. Esc or ✕ closes the panel.
- **Zoom**: Day / Week / Month (`settings.roadmapZoom`). It sets the ticks on the line, the
  **sticky date** (top in vertical, left in horizontal; it follows the scroll: "Wed, Dec 2, 2026" /
  "Week of Nov 30, 2026" / "December 2026") and the unit of a drag step. It opens scrolled to today's
  tick; "Today" scrolls back.
- **Visual zoom** (scale, 25%–200%): Ctrl + mouse wheel (or touchpad pinch) zooms toward the cursor;
  the toolbar has − / % / + (the % resets to 100%). Saved per layout in `settings.roadmapScale`
  (`{ horizontal, vertical }`). Implemented with CSS `zoom` on the timeline content, eased every animation
  frame (wheel steps add up on the target) and committed to settings once it settles.
  **Auto time scale** (toolbar checkbox, `settings.roadmapAutoScale`, on by default): zooming out below 50%
  switches to the next coarser scale (Day → Week → Month), zooming in past 200% to the next finer one; the
  zoom goes back to 100% and the date under the cursor stays in view.
- **Filter**: its own category chips (`FilterChips` with `selected` / `onToggle` / `onClear`), saved in
  `settings.roadmapCategoryFilter`, independent from the Kanban's. The header search applies too.
- **Add a task**: "New task", or double-click empty space on the line: the dialog gets the date of the
  tick or item just before the spot (today if none). It asks title, due date, category (default: the selected
  Roadmap chip when exactly one is selected, else Tasks), priority, milestone (every milestone shown as a
  choice: ◆ in its category color + name, or None) and description. New tasks go to To do.
- **Drag** a card or milestone along the line (down / right = later): the whole item follows the pointer
  and its date beside the line updates live to the tick it is over (Dec 11 → Dec 12 → …; week / month
  zoom moves by whole weeks / calendar months, time of day kept). Nothing is shown on the card. On drop it
  takes that date and the line re-sorts.
- **Select**: Ctrl+click toggles an item; Shift+click selects the range in date order from the last
  clicked item (Ctrl+Shift adds the range). Tasks and milestones can be mixed. Esc closes the milestone
  panel, then clears the selection, then closes open cards.
- **With a selection**: dragging any selected item moves all of them by the same number of days; the bar
  offers Mark done, Priority, Category (tasks and milestones), Milestone (link / unlink tasks) and Archive
  (tasks archived with Undo; selected milestones deleted after a confirm). Delete key = Archive.
- A milestone follows a linked task that is dragged past it (domain rule, see milestones).
- Pure helpers: `timeline.ts` (days, zoom shifts, line range, slots, tick / sticky labels, visual zoom)
  and `selection.ts`.

## Board view (`views/blackboard/`)
The free-form blackboard. See [blackboard](blackboard.md). Its new data (positions) was agreed with the user and added
as the [board-layout](board-layout.md) domain + IPC contract first.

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
  user will decide later. Registered so far: Kanban, Board, Roadmap, Archive.
