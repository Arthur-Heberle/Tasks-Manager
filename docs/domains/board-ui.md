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
- Drag & drop order survives an app restart (with sorting off; see Sorting below).
- Usable with keyboard (quick-add focus, Enter to save, Esc to close drawer).

## Decisions (session 2)
- **Theme:** follows Windows, with a Light / Dark / System override in settings. Calm and minimal style.
  Color only for the priority labels (soft red / amber / green), overdue (red) and the tiny category dots on chips.
- **Done column:** done tasks are **auto-archived** 7 days after completion (configurable 1–365,
  see [desktop-shell](desktop-shell.md)). They then appear in the Archive view.
- **Search:** yes. Header search box over title + description (Ctrl+F or /).
- **Card:** priority label HIGH / MED / LOW in the top-left (which ones show is a setting, default HIGH
  only). Then the rounded-square checkbox + title. Bottom row: due badge (red when overdue),
  description icon, notes count, and the category at the bottom right: its **full name** when it fits, its **abbreviation** (e.g. `sdy`) when the card is too narrow (re-measured on resize).
- **Notes flyout:** a handle on the card's right edge slides a notes panel out of the card
  (list + add). Clicking the card body opens the detail drawer.
- **Drawer:** all fields. Due is date-only and saved as 09:00 local. Reminder is date + time. Description
  and notes are rendered markdown with an Edit toggle and a live preview. Any note (me or claude) can be edited or deleted.
- **Archive:** a registered view (Restore / Delete permanently with confirm; a **Delete all (N)** button in the
  toolbar permanently deletes every task currently shown, respecting the filter chips and search, after one confirm). Archiving from the
  board shows an "Archived · Undo" toast.
- **Filter chips:** multi-select + All. Quick-add uses the single selected chip's category, else Tasks.
- **Category management:** "+" chip, right-click / ⋯ on a chip (name, short label, color, delete), and a
  Manage categories dialog.
- **Keyboard:** Ctrl+N or N focuses quick-add, Enter adds. Arrows move focus between cards,
  **Alt+arrows move the focused card** (within / across columns), Space toggles done, Enter opens,
  Esc closes. dnd-kit's own keyboard dragging is not used, because Space/Enter are already taken.
- **Drag & drop with filters on:** the drop is anchored to the neighbouring visible card
  (`board/position.ts`), so hidden tasks keep their relative order.
- **Language:** English, all strings in `renderer/app/strings.ts`.

## Sorting (v1.4.0)
- **Settings → Sort tasks** edits the rules. Each row has a field, a direction button, ↑, ↓ and ×, and there is an
  "Add rule" button. A field can be used once, and adding the first rule switches sorting on. Settings also has the
  on/off checkbox and **Sort Done too**. The rules are in [tasks](tasks.md).
- **Board toolbar:** a **Sort** switch, the same setting as in Settings. It is disabled, with the tooltip
  "Add sort rules in Settings", when there are no rules. Switching it off goes back to the manual order and keeps
  the rules.
- With sorting on, To do and Doing follow the rules. Done follows them only with "Sort Done too", and otherwise keeps
  its manual order.
- **Reordering a card by hand inside a sorted column** (drag, or Alt+↑/↓):
  1. The sorted order of every sorted column (ignoring filters) is saved as the manual order
     (`tasks.setColumnOrder`).
  2. Sorting turns **off**, with no toast.
  3. The move is applied.
- **Moving a card to another sorted column** keeps sorting on. The card goes to the bottom of the manual order, and
  the rules place it.
- The Archive view is never sorted: newest archived first.
