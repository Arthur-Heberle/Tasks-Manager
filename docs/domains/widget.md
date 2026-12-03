# Domain: widget

## Purpose
A compact widget window that shows what to work on now. It either floats on top of other
windows or lives on the desktop layer, like part of the wallpaper.

## Responsibilities
- Frameless, small, draggable window (created by desktop-shell) in one of two modes (see
  Widget modes).
- List **all tasks of every category** (session 4; before that only the default "Tasks" category). Each row shows
  the category's short label (e.g. `sdy`). It doesn't follow the main window's category filter chips.
- Each task has a **square checkbox with rounded corners** to mark it as done.
- A ticked task **stays** in the widget and moves down to the **Done** section at the bottom (newest done
  first) until it is auto-archived. Unticking moves it back (to Doing). There is no show/hide-done toggle
  anymore; the `widgetShowDone` setting is unused.
- Click a task to open it in the main window.
- Remember position and visibility between launches.

## Widget modes
Setting `widgetMode` (see [desktop-shell](desktop-shell.md)):
- **`on-desktop`** (default): the window is attached to the desktop layer, behind every app
  window and above the wallpaper. It shows when everything is minimized, survives Win+D, and has
  no taskbar entry. Same card look as always-on-top mode (not transparent).
- **`always-on-top`**: the current behavior, unchanged. It is also the fallback when desktop mode fails.
- Switched from the widget header menu and the Settings popover. The change applies immediately:
  the widget window is re-created in the new mode with the same bounds.

### Known limitations (on-desktop)
- Clicking the widget brings it in front of other windows until it loses focus; then it goes back behind them.
- It relies on an undocumented Windows technique (making the desktop's `SHELLDLL_DefView` host window the
  widget's owner, see [desktop-shell](desktop-shell.md)), so a Windows update can break it. If attaching fails, the widget
  falls back to always-on-top for that run and shows one notification.

## Out of scope
- Full editing (done in board-ui).

## Public contract
- None (leaf adapter). Toggled through `app.toggleWidget()`.

## Depends on
- desktop-shell IPC contract

## Used by
- end user

## Acceptance criteria
- Updates live on `onDataChanged`.
- **on-desktop:** stays behind all app windows, stays visible after Win+D, and checkboxes, clicks and
  dragging work. It re-attaches after Explorer restarts or the display layout changes.
- **always-on-top:** stays above other windows.
- Switching modes keeps size, position and opacity.

## Decisions (session 3)
- Opacity is adjustable (slider 40–100% in the widget header, saved as `widgetOpacity`). No click-through.
- Only on the current virtual desktop.
- Rows: checkbox, title, priority label (if in `visiblePriorities`), due day (red when overdue), short category label (session 4).
- Sections Doing, To do, Done; inside Doing and To do, soonest due first and tasks without a due date
  last, in board order. (Later: Done is always shown, most recently completed first.)
- v1.4.0: with sorting on (Settings), Doing and To do follow the sort rules instead. Done follows them only with
  "Sort Done too". Main sends `onDataChanged` when a sort setting changes, so the widget re-reads it.
- A quick-add input at the bottom adds to Tasks / To do.
- Resizable; default about 280×360 at the top-right of the primary screen. Size, position and on/off
  are remembered. Closing it (its ✕, Alt+F4 or the tray) turns the widget off.

## Decisions (desktop mode)
- Both modes exist and can be switched. The default is `on-desktop`.
- Desktop mode keeps the same card look (not transparent).
- Session 4: the opacity slider stays in **both** modes.
- Session 4: with no saved position, on-desktop opens at the **bottom-right** of the primary work area (always-on-top
  stays top-right). Both modes share one saved position.
- Session 4: the mode is switched from a **⋯ menu** in the widget header ("Position": On desktop / Always on top)
  and from the Settings popover.
- Session 4: quick-add works on the desktop layer (verified live), so the input is kept in both modes.
- Session 4: the widget shows **all categories** (header "All tasks"), with the short category label on each row.
  It ignores the main window's filter chips. Quick-add still adds to **Tasks** / To do.
