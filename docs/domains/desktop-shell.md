# Domain: desktop-shell

## Purpose
The Electron main process: windows, tray, hotkey, auto-start, notifications, and the bridge
between UI and core services.

## Responsibilities
- Create the main window (board-ui) and the widget window.
- **Tray icon** menu: Show/Hide, New task, Widget on/off, Start with Windows / Start at login (toggle), Quit.
  Settings repeats Widget on/off (**Widget**), Start at login and Quit (**System**) (`app.toggleWidget`,
  `app.getAutoStart` / `app.setAutoStart`, `app.quit`), because some Linux desktops (plain GNOME, WSL) show no tray
  icon. Electron can't tell whether a tray is shown, so they're always there; each section loads their state when shown.
- **Settings dialog** (1.6.0): a modal with sections on the left (Appearance, Tasks, Sorting, Widget, System,
  Claude / MCP, Updates) and the chosen one on the right; only that section is mounted. It opens on Appearance and
  closes with Esc or a click outside. On/off options are switches (`views/shared/Switch.tsx`, also the Kanban's Sort switch).
- **Close = hide** to tray. **Quit** exits the process completely.
- **Low-RAM tray mode:** when the main window is hidden, it is **destroyed** (not just hidden)
  to free memory (target about 60–80 MB in the tray). Showing it again (hotkey or tray) re-creates
  it, which takes about 0.5 s. Window size/position and the last open view are saved and restored.
  The widget window is only alive while the widget is turned on.
- **Global hotkey** (default `Ctrl+Alt+Space`, configurable) toggles the main window.
- **Start with Windows** via `app.setLoginItemSettings`, starting hidden in the tray. On Linux ("Start at login")
  Electron has no login items, so `autostart-linux.ts` writes `~/.config/autostart/taskboard.desktop`
  (`Exec` = `$APPIMAGE` for an AppImage, else the executable, plus `--hidden`).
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
  `defaultDueDays` (1.5.0): days after creation for the due date of a task created without one (0–365, at 09:00
  local), or `null` for none; default 1. `tasks.create` applies it when `dueAt` is omitted. The MCP server reads it too.
- `app.exportJson()`: Save-as dialog (default `Documents\taskboard-export-YYYY-MM-DD.json`). Returns the path or `null`.
- `app.toggleWidget()` → whether the widget is now on (session 3)
- `app.openTask(id)`: shows the main window with that task's drawer open (widget click) (session 3)
- `app.setHotkey(accelerator)` → settings. Registers first; rejects with `ValidationError` when the combo
  is invalid or taken, and the old hotkey stays. `app.setSettings` refuses the `hotkey` key (session 3)
- `app.getMcpCommand()` (1.6.0) → `{ state, command }`: the `claude mcp add` command for this install, built in main
  from `process.execPath` and `process.resourcesPath` (`main/mcp-command.ts`), shown in Settings → **Claude / MCP** with
  a Copy button. `state` is `dev` outside the installed app (no command) and `appimage` for an AppImage, whose files are
  mounted at a new path on every run (Settings then points to the extract steps in [mcp](mcp.md)).
- `app.pauseHotkey(paused)` (session 4): unregisters the global hotkey while Settings records a new one, so
  pressing the current combo is recorded instead of hiding the window. `false` re-registers it (the new combo if one
  was saved meanwhile). Main also resumes it whenever the main window is hidden.
- Main → renderer events: `onOpenTask(cb(id))` and `onNewTask(cb)`. The preload keeps the latest one until
  the renderer subscribes, because a re-created window gets them right after loading (session 3)
- Session-3 settings keys: `hotkey`, `widgetEnabled`, `widgetShowDone`, `widgetOpacity` (0.4–1),
  `categoryFilter` (selected chips, restored when the window is re-created).
- Desktop-mode settings key: `widgetMode`: `'on-desktop' | 'always-on-top'` (default `'on-desktop'`).
  Changing it re-creates the widget window in the new mode.
- `onDataChanged` also fires when `visiblePriorities` changes, so the widget follows it.
- Sort settings keys (v1.4.0):
  - `taskSortEnabled` (default false);
  - `taskSortRules` (`{ field, direction }[]`, validated by core's `isSortRules`, default `[]`);
  - `taskSortDone` (default false).

  `onDataChanged` fires when any of them changes. The MCP server reads them from the same `settings.json`.
- `tasks.setColumnOrder(columns)`: saves several columns' order in one transaction (see [board-ui](board-ui.md)).
- Board (1.8.0): `layout.set(positions)` and `layout.createTaskAt(input, { x, y })` (same default due date rule as
  `tasks.create`) mirror [board-layout](board-layout.md); `data.snapshot()` also returns `positions`. Settings keys:
  `blackboardCategoryFilter` and `blackboardViewport` (`{ x, y, zoom }`, zoom 0.25–2, or `null` before the first open).
- Board arrows (1.9.0): `layout.setArrow({ taskId, milestoneId, points })`; `data.snapshot()` also returns `arrows`.
- Transport: the preload exposes a raw `window.taskboard.call(method, args)` that resolves to
  `{ ok, value | error }`, and the renderer wraps it into `window.api`. Failed calls reject with an
  `ApiError` that keeps the domain error's `name` and `code` (contextBridge would drop them).
- `TASKBOARD_DB` env var points the app at another database (development and tests).

## Auto-archive (session 2)
Done tasks are archived (`tasks.delete`, a soft delete) `autoArchiveDays` days after `completedAt`. This runs
in main on startup, then every hour, and whenever settings change. It only runs while the app is open.

## Session-3 implementation
- Modules in `packages/desktop/src/main/`: `main-window.ts` (close = hide, destroy after 60 s hidden,
  re-create with saved bounds), `widget-window.ts`, `tray.ts`, `hotkey.ts`, `autostart.ts`,
  `window-state.ts`, `reminders-runner.ts`, wired in `index.ts`.
- `window-state.json` next to the DB holds main-only state (main/widget bounds, `closeHintShown`,
  `autoStartInitialized`). It is not part of the IPC contract.
- Start with Windows is only managed for the installed app (`app.isPackaged` and no `TASKBOARD_DB`),
  so dev and test runs never touch the real startup list. The tray item is disabled otherwise.
- App user model id: `com.taskboard.app` when packaged (session 4: use the same `appId` in
  electron-builder), `process.execPath` in development.
- Placeholder icons in `packages/desktop/resources/` (`icon.png`, `tray.png`, `tray@2x.png`), shipped as
  `extraResources` (session 4). They'll be replaced once the user provides the real artwork.

## Packaging (session 4)
- electron-builder 26.18.0, config in `packages/desktop/electron-builder.yml`. NSIS one-click, per-user, x64. The
  `appId` `com.taskboard.app` matches `setAppUserModelId`. Version 1.0.0.
- electron-vite bundles the workspace packages (`@taskboard/core`, `@taskboard/mcp`) and all JS dependencies into
  `out/main`. Only the native modules stay real `dependencies`: `better-sqlite3` (Node-API, its `win32-x64`
  prebuild loads in Electron) and `koffi` (prebuilt). So there's no rebuild (`npmRebuild: false`), and the `.node`
  files are `asarUnpack`ed.
- `resources/*.png` ship as `extraResources` (`process.resourcesPath`). `win.icon` is `resources/icon.png`
  (256×256; electron-builder makes the `.ico`).
- MCP server: built on its own by `electron.vite.mcp.config.ts` (`build` / `dist` run both electron-vite configs)
  into `out/mcp` (`mcp.mjs` + its own `node_modules/better-sqlite3` with one prebuild). It is kept out of the asar
  (`!out/mcp/**`, repeated in `win.files` / `linux.files`, which otherwise bring back the default patterns) and shipped
  as `extraResources` → `resources/mcp/`. Its `node_modules` needs its own `extraResources` entry: electron-builder drops
  one at the root of a copied folder without a warning (1.8.0 shipped without it and its server crashed on start). Run as `ELECTRON_RUN_AS_NODE=1 TaskBoard.exe …\resources\mcp\mcp.mjs`.
  It must never load anything from `app.asar`: a running server would lock it and Windows updates would fail
  (see [mcp](mcp.md)). `npm run check:mcp` verifies it on the packaged build.
- Second main entry, `out/main/mcp.js` (`src/main/mcp-legacy.ts`): the MCP path up to 1.5.0, now a stub that prints
  the new path and exits.
- `deleteAppDataOnUninstall: true`: uninstall removes `%APPDATA%\TaskBoard`. Updates and reinstalls pass
  `--updated` and keep it.
- Electron `userData` is `%APPDATA%\TaskBoard` for the installed app (`productName`); on Linux it's
  `~/TaskBoard/electron-data` (set in `index.ts`, so all data is in `~/TaskBoard`). With `TASKBOARD_DB` set it's
  `<db folder>\electron-data`, and in dev it's `%APPDATA%\TaskBoard-dev`. Test runs therefore never share the
  installed app's Chromium data or its single-instance lock.

## In-app updates
- `main/updater.ts` wraps `electron-updater` (GitHub Releases of `Arthur-Heberle/Tasks-Manager`, see `publish`
  in `electron-builder.yml`). Enabled only in the installed app without `TASKBOARD_DB`.
- Checks 10 s after start and every 6 h. A newer version downloads in the background (`autoDownload`).
  It is **never installed without asking** (`autoInstallOnAppQuit: false`): when ready, a notification
  ("click to restart"), a tray item "Restart to update to x.y.z" and **Settings → Updates** offer the restart.
  Offline or failed checks are only logged.
- IPC: `app.getUpdateStatus`, `app.checkForUpdates`, `app.installUpdate` (`UpdateStatus` in `shared/api.ts`).
- Installing runs the NSIS installer silently over the app, so `%APPDATA%\TaskBoard` (tasks) is kept; the
  uninstaller is not run. Then the app restarts.
- Releasing: bump `packages/desktop/package.json` `version`, commit + push, `npm run release`
  (`scripts/release.mjs`: checks a clean, pushed tree and `gh auth`, runs `dist:desktop`, uploads the installer,
  its `.blockmap` and `latest.yml` to release `v<version>`).

## Desktop attach (widget on-desktop mode, session 4)
- Module `packages/desktop/src/main/desktop-attach.ts`, using `koffi` 3.3.8 (FFI with prebuilt binaries, so there's
  no native build step) to call Win32 `user32.dll`:
  1. `FindWindowW("Progman")`, then `SendMessageTimeoutW(progman, 0x052C, …)`.
  2. Host = the top-level window with a `SHELLDLL_DefView` child (`EnumWindows` + `FindWindowExW`). This covers both
     layouts: a `WorkerW` before 24H2, `Progman` on 24H2+.
  3. The host becomes the widget's **owner** (`SetWindowLongPtrW(GWLP_HWNDPARENT)`), not its parent. The widget is
     sent to the bottom of the z-order (`HWND_BOTTOM`) on attach and on every `blur`.
- **Why owner, not `SetParent`:** on Windows 11 build 26300, re-parenting into the host drew the window, but no mouse
  or keyboard input reached it. The owner approach was checked live: it stays behind app windows, stays after
  Win+D, and clicks, typing (quick-add), drag and resize all work. Clicking the widget brings it to the front
  until it loses focus.
- It **survives an Explorer restart** without disappearing (checked live). A 3 s watch still re-attaches if the
  owner window is gone, and re-creates the widget if Windows destroyed it. Display changes need nothing extra,
  because it stays a top-level window.
- If attaching fails, the widget runs `always-on-top` for the rest of the run and one notification says so.
- **Linux** (`desktop-attach-linux.ts`): on X11 the widget is created with `type: 'desktop'`
  (`_NET_WM_WINDOW_TYPE_DESKTOP`), so the window manager keeps it on the desktop layer; no attach or watch. On Wayland
  apps can't do this, so it falls back to always-on-top with the same one-time notification.
- **Linux packaging**: `npm run dist:desktop:linux` (on Linux/WSL) builds `TaskBoard-<version>.AppImage` and `.deb`
  (installs to `/opt/TaskBoard`, executable `taskboard`). On release, `.github/workflows/build.yml` builds them on
  `ubuntu-latest` and uploads them plus `latest-linux.yml` (in-app updates for both) to the GitHub release that
  `npm run release` created. Global hotkey on Wayland uses Chromium's `GlobalShortcutsPortal` feature.
- On-desktop windows use `skipTaskbar: true` and `alwaysOnTop: false`.
- Widget bounds are saved as **content bounds**, and re-applied with `setContentBounds` right after the window is
  created. At 150% scaling the constructor grows a frameless resizable window by 2–4 px, so the widget used to get
  bigger on every launch (a session-3 bug, fixed in session 4).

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

## Decisions (session 3)
- The hotkey is configurable in Settings → System (records a combo; needs Ctrl, Alt or Win plus one key).
  A combo that can't be registered is rejected and the old one stays. If the saved hotkey can't be
  registered on startup, one notification says so.
- "Start with Windows" is **on** by default: the first run of the installed app registers it (`--hidden`).
- The hidden main window is destroyed **about 1 minute** after hiding (quick hide/show stays instant).
  Restored: size, position, maximized, last view and the category filter. Search and the open drawer reset.
- Hardware acceleration is **disabled** (`app.disableHardwareAcceleration()`) to meet the tray RAM target.
  Measured: about 104 MB (hidden start) / 140 MB (after the window was destroyed) with the GPU on, and 67 MB
  with it off. Hotkey reopen took about 0.16 s.
- The first time the window is closed, one notification says TaskBoard is still running in the tray.
- Tray "New task" shows the window on the Kanban and focuses the To do quick-add. Idea kept for later:
  a small separate quick-add popup that doesn't open the board.
