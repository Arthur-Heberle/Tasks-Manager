# Domain: desktop-shell

## Purpose
The Electron main process: windows, tray, hotkey, auto-start, notifications, and the bridge
between UI and core services.

## Responsibilities
- Create the main window (board-ui) and the widget window.
- **Tray icon** menu: Show/Hide, New task, Widget on/off, Start with Windows (toggle), Quit.
- **Close = hide** to tray. **Quit** exits the process completely.
- **Global hotkey** `Ctrl+Alt+Space` toggles the main window.
- **Start with Windows** via `app.setLoginItemSettings`, starting hidden in the tray.
- Single-instance lock (a second launch focuses the existing window).
- Run the reminders runner and show notifications.
- Poll `PRAGMA data_version` about every 2 s and push a `data-changed` event to renderers.
- Expose core services to renderers through a typed IPC contract (preload + contextBridge).

## Out of scope
- UI rendering (board-ui, widget).

## Public contract (IPC, exposed as `window.api`)
- `tasks.*`, `categories.*`, `notes.*`: mirror the domain services
- `onDataChanged(callback)`
- `app.toggleWidget()`, `app.getSettings()`, `app.setSettings(patch)`

## Depends on
- core (services), reminders

## Used by
- board-ui, widget

## Acceptance criteria
- Closing the window keeps the process in the tray. Quit removes it from Task Manager.
- The hotkey works when other apps are focused.
- Auto-start toggle survives reboot.
- `contextIsolation` on, `nodeIntegration` off.

## Open questions
- Should the hotkey be configurable in a settings screen?
- To save RAM while hidden in the tray, should windows be destroyed on hide (about 60–80 MB
  instead of about 150 MB, but reopening takes about 0.5 s) or kept alive (instant reopen)?
- Default for "Start with Windows": on or off after install?
