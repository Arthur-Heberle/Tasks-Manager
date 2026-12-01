# Domain: widget

## Purpose
A compact widget window that shows what to work on now. It either floats on top of other
windows or lives on the desktop layer, like part of the wallpaper.

## Responsibilities
- Frameless, small, draggable window (created by desktop-shell) in one of two modes (see
  Widget modes).
- List **all tasks in the default "Tasks" category** (see [categories](categories.md)).
- Each task has a **square checkbox with rounded corners** to mark it as done.
- A toggle in the widget shows or hides done tasks. The choice is remembered.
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
- The quick-add input may not get keyboard focus reliably on the desktop layer. If it doesn't,
  the input is hidden in this mode, and the user adds tasks in the main window or with the hotkey.
- It relies on an undocumented Windows technique (re-parenting into the desktop's
  `WorkerW`/`SHELLDLL_DefView`), so a Windows update can break it. If attaching fails, the widget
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
- Switching modes keeps size, position, opacity and the show-done toggle.

## Decisions (session 3)
- Opacity is adjustable (slider 40–100% in the widget header, saved as `widgetOpacity`). No click-through.
- Only on the current virtual desktop.
- Rows: checkbox, title, priority label (if in `visiblePriorities`), due day (red when overdue).
- Sections Doing, To do, Done (Done only with the toggle); inside each, soonest due first and tasks
  without a due date last, in board order.
- A quick-add input at the bottom adds to Tasks / To do.
- Resizable; default about 280×360 at the top-right of the primary screen. Size, position and on/off
  are remembered. Closing it (its ✕, Alt+F4 or the tray) turns the widget off.

## Decisions (desktop mode)
- Both modes exist and can be switched. The default is `on-desktop`.
- Desktop mode keeps the same card look (not transparent).

## Open questions
- Keep the opacity slider in on-desktop mode?
- Should the default position change in on-desktop mode? Top-right may overlap desktop icons.
