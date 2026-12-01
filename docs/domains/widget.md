# Domain: widget

## Purpose
A compact always-on-top floating window that shows what to work on now.

## Responsibilities
- Frameless, always-on-top, small, draggable window (created by desktop-shell).
- List **all tasks in the default "Tasks" category** (see [categories](categories.md)).
- Each task has a **square checkbox with rounded corners** to mark it as done.
- A toggle in the widget shows or hides done tasks. The choice is remembered.
- Click a task to open it in the main window.
- Remember position and visibility between launches.

## Out of scope
- Full editing (done in board-ui).

## Public contract
- None (leaf adapter). Toggled through `app.toggleWidget()`.

## Depends on
- desktop-shell IPC contract

## Used by
- end user

## Acceptance criteria
- Stays above other windows.
- Updates live on `onDataChanged`.

## Decisions (session 3)
- Opacity is adjustable (slider 40–100% in the widget header, saved as `widgetOpacity`). No click-through.
- Only on the current virtual desktop.
- Rows: checkbox, title, priority label (if in `visiblePriorities`), due day (red when overdue).
- Sections Doing, To do, Done (Done only with the toggle); inside each, soonest due first and tasks
  without a due date last, in board order.
- A quick-add input at the bottom adds to Tasks / To do.
- Resizable; default about 280×360 at the top-right of the primary screen. Size, position and on/off
  are remembered. Closing it (its ✕, Alt+F4 or the tray) turns the widget off.
