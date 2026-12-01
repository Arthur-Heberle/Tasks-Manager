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

## Open questions
- Should it be click-through or adjustable for opacity?
- Should it appear on all virtual desktops?
