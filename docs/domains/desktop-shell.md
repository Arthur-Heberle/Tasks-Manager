# Domain: desktop-shell

## Purpose
The Electron main process: windows, tray, hotkey, auto-start, notifications, and the bridge
between UI and core services.

## Responsibilities
- Create the main window (board-ui) and the widget window.
- **Tray icon** menu: Show/Hide, New task, Widget on/off, Start with Windows (toggle), Quit.
- **Close = hide** to tray. **Quit** exits the process completely.
- **Low-RAM tray mode:** when the main window is hidden, it is **destroyed** (not just hidden)
  to free memory (target about 60–80 MB in the tray). Showing it again (hotkey or tray) re-creates
  it, which takes about 0.5 s. Window size/position and the last open view are saved and restored.
  The widget window is only alive while the widget is turned on.
- **Global hotkey** `Ctrl+Alt+Space` toggles the main window.
- **Start with Windows** via `app.setLoginItemSettings`, starting hidden in the tray.
- Single-instance lock (a second launch focuses the existing window).
- Run the reminders runner and show notifications.
- Poll `PRAGMA data_version` about every 2 s and push a `data-changed` event to renderers.
- Expose core services to renderers through a typed IPC contract (preload + contextBridge).

## Out of scope
- UI rendering (board-ui, widget).

## Public contract (IPC, exposed as `window.api`)
Typed in `packages/desktop/src/shared/api.ts`.
- `tasks.*`, `categories.*`, `notes.*`: mirror the domain services
- `data.snapshot()` → `{ tasks, archived, categories, noteCounts }` in one call (session 2)
- `onDataChanged(callback)` → unsubscribe. Fired by the 2 s `data_version` poll (other processes)
  **and** after every mutating call made through IPC, because `data_version` does not change for writes made
  on the same connection.
- `app.getSettings()`, `app.setSettings(patch)`: stored in `settings.json` next to the DB. Session-2 keys:
  `theme` (system/light/dark, applied through `nativeTheme.themeSource`), `switcher` (tabs/sidebar),
  `lastView`, `autoArchiveDays` (1–365, default 7) and `visiblePriorities` (default `['high']`).
- `app.exportJson()`: Save-as dialog (default `Documents\taskboard-export-YYYY-MM-DD.json`). Returns the path or `null`.
- `app.toggleWidget()` (session 3)
- Transport: the preload exposes a raw `window.taskboard.call(method, args)` that resolves to
  `{ ok, value | error }`, and the renderer wraps it into `window.api`. Failed calls reject with an
  `ApiError` that keeps the domain error's `name` and `code` (contextBridge would drop them).
- `TASKBOARD_DB` env var points the app at another database (development and tests).

## Auto-archive (session 2)
Done tasks are archived (`tasks.delete`, a soft delete) `autoArchiveDays` days after `completedAt`. This runs
in main on startup, then every hour, and whenever settings change. It only runs while the app is open.

## Depends on
- core (services), reminders

## Used by
- board-ui, widget

## Acceptance criteria
- Closing the window keeps the process in the tray. Quit removes it from Task Manager.
- While hidden in the tray, no renderer process exists for the main window, and RAM drops to
  about 60–80 MB. Reopening takes about 0.5 s or less and restores size, position and view.
- The hotkey works when other apps are focused.
- Auto-start toggle survives reboot.
- `contextIsolation` on, `nodeIntegration` off.

## Open questions
- Should the hotkey be configurable in a settings screen?
- Default for "Start with Windows": on or off after install?
