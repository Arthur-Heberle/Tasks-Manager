/**
 * Electron main (desktop-shell): tray app with close-to-hide, low-RAM mode (the hidden main window
 * is destroyed after a minute), global hotkey, start with Windows, single instance, in-app updates
 * (GitHub Releases, installed only after the user agrees), and the IPC bridge to core.
 */
import { createServices, defaultDbPath, type TaskBoard } from '@taskboard/core';
import electronUpdater from 'electron-updater';
import { BrowserWindow, Notification, app, dialog, globalShortcut, ipcMain, nativeImage, nativeTheme } from 'electron';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IPC_CALL, IPC_DATA_CHANGED, type Settings } from '../shared/api.js';
import { formatAccelerator } from '../shared/hotkey.js';
import { archiveOldDone } from './auto-archive.js';
import { HIDDEN_ARG, createAutoStart } from './autostart.js';
import { createLinuxLoginItems } from './autostart-linux.js';
import { startDataWatch, type DataWatch } from './data-watch.js';
import { createHotkey, type Hotkey } from './hotkey.js';
import { createHandlers, dispatch, type IpcDeps } from './ipc.js';
import { MainWindow } from './main-window.js';
import { mcpLocation } from './mcp-command.js';
import { startRemindersRunner, type RemindersRunner } from './reminders-runner.js';
import { createSettingsStore, type SettingsStore } from './settings.js';
import { createTray, type AppTray } from './tray.js';
import { createUpdater, type AppUpdater } from './updater.js';
import { WidgetWindow } from './widget-window.js';
import { createWindowStateStore, type WindowStateStore } from './window-state.js';

const HOUR_MS = 60 * 60 * 1000;
const DESTROY_HIDDEN_AFTER_MS = 60 * 1000;
const APP_ID = 'com.taskboard.app';
const IS_WINDOWS = process.platform === 'win32';

/** `TASKBOARD_DB` points the app at another database (used in development and tests). */
const customDb = !!process.env.TASKBOARD_DB;
const dbPath = process.env.TASKBOARD_DB || defaultDbPath();

let board: TaskBoard;
let settings: SettingsStore;
let windowState: WindowStateStore;
let watch: DataWatch | undefined;
let mainWindow: MainWindow;
let widget: WidgetWindow;
let tray: AppTray | undefined;
let hotkey: Hotkey | undefined;
let reminders: RemindersRunner | undefined;
let updater: AppUpdater | undefined;
let quitting = false;
/**
 * Shown notifications stay referenced until clicked, or GC could drop them with their click handler
 * (a toast can still be clicked from the Action Center after it disappears from the screen).
 */
const liveNotifications = new Set<Notification>();

function resource(name: string): string {
  return app.isPackaged
    ? join(process.resourcesPath, name)
    : fileURLToPath(new URL(`../../resources/${name}`, import.meta.url));
}

function emitDataChanged(): void {
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send(IPC_DATA_CHANGED);
}

function notify(title: string, body: string, onClick?: () => void): void {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: resource('icon.png') });
  liveNotifications.add(n);
  n.on('click', () => {
    liveNotifications.delete(n);
    onClick?.();
  });
  n.on('failed', () => liveNotifications.delete(n));
  n.show();
}

function runAutoArchive(days: number): void {
  try {
    if (archiveOldDone(board, days) > 0) watch?.notify();
  } catch (err) {
    console.error('[taskboard] auto-archive failed:', err);
  }
}

function localDateStamp(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function exportJson(): Promise<string | null> {
  const options = {
    title: 'Export tasks',
    defaultPath: join(app.getPath('documents'), `taskboard-export-${localDateStamp()}.json`),
    filters: [{ name: 'JSON', extensions: ['json'] }],
  };
  const parent = mainWindow.window;
  const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options);
  if (result.canceled || !result.filePath) return null;
  await writeFile(result.filePath, JSON.stringify(board.exportJson(), null, 2), 'utf8');
  return result.filePath;
}

function loadRenderer(win: BrowserWindow, page: 'index' | 'widget'): void {
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (!app.isPackaged && devUrl) void win.loadURL(page === 'index' ? devUrl : `${devUrl}/${page}.html`);
  else void win.loadFile(fileURLToPath(new URL(`../renderer/${page}.html`, import.meta.url)));
}

function onFirstClose(): void {
  if (windowState.get().closeHintShown) return;
  windowState.update({ closeHintShown: true });
  notify('TaskBoard is still running', 'It keeps running in the tray. Use Quit in the tray menu to exit.');
}

function applySettings(next: Settings, previous: Settings): void {
  nativeTheme.themeSource = next.theme;
  if (next.autoArchiveDays !== previous.autoArchiveDays) runAutoArchive(next.autoArchiveDays);
  // How tasks look in other windows (e.g. priority labels) follows these settings.
  if (next.visiblePriorities.join() !== previous.visiblePriorities.join()) watch?.notify();
  // So is the task order (sort rules).
  if (
    next.taskSortEnabled !== previous.taskSortEnabled ||
    next.taskSortDone !== previous.taskSortDone ||
    JSON.stringify(next.taskSortRules) !== JSON.stringify(previous.taskSortRules)
  ) {
    watch?.notify();
  }
  if (next.widgetEnabled) widget.open(next.widgetOpacity, next.widgetMode);
  else widget.close();
  if (next.widgetOpacity !== previous.widgetOpacity) widget.setOpacity(next.widgetOpacity);
  tray?.refresh();
}

function quit(): void {
  quitting = true;
  app.quit();
}

function start(): void {
  // Windows ties notifications and the taskbar to this ID (Linux has no equivalent).
  if (IS_WINDOWS) app.setAppUserModelId(app.isPackaged ? APP_ID : process.execPath);
  board = createServices(dbPath);
  const dataDir = dirname(dbPath);
  settings = createSettingsStore(join(dataDir, 'settings.json'));
  windowState = createWindowStateStore(join(dataDir, 'window-state.json'));
  nativeTheme.themeSource = settings.get().theme;

  const preloadPath = fileURLToPath(new URL('../preload/index.cjs', import.meta.url));
  mainWindow = new MainWindow({
    state: windowState,
    preloadPath,
    load: (win) => loadRenderer(win, 'index'),
    destroyDelayMs: DESTROY_HIDDEN_AFTER_MS,
    isQuitting: () => quitting,
    onUserClose: onFirstClose,
    onVisibilityChange: () => {
      // A hidden window can't be recording a hotkey: never leave it paused.
      if (!mainWindow.isVisible()) hotkey?.resume();
      tray?.refresh();
    },
  });

  widget = new WidgetWindow({
    state: windowState,
    preloadPath,
    load: (win) => loadRenderer(win, 'widget'),
    isQuitting: () => quitting,
    onUserClose: () => {
      settings.set({ widgetEnabled: false });
      tray?.refresh();
    },
    onDesktopModeFailed: () =>
      notify(
        'Widget is on top instead',
        IS_WINDOWS
          ? "Windows didn't let TaskBoard put the widget on the desktop, so it floats on top for now."
          : "Your desktop doesn't let apps sit on the desktop (e.g. on Wayland), so the widget floats on top.",
      ),
  });

  watch = startDataWatch(() => board.getDataVersion(), emitDataChanged);

  hotkey = createHotkey(globalShortcut, () => mainWindow.toggle());
  const wanted = settings.get().hotkey;
  if (!hotkey.trySet(wanted)) {
    notify(
      'Hotkey not available',
      `${formatAccelerator(wanted)} is used by another app. Pick another one in TaskBoard settings.`,
      () => mainWindow.show(),
    );
  }

  updater = createUpdater({
    enabled: app.isPackaged && !customDb,
    currentVersion: app.getVersion(),
    backend: () => electronUpdater.autoUpdater,
    onReady: (version) => {
      tray?.refresh();
      notify(`TaskBoard ${version} is ready`, 'Click to restart TaskBoard and update. Your tasks stay.', () =>
        updater?.install(),
      );
    },
    onChange: () => tray?.refresh(),
    beforeInstall: () => {
      quitting = true;
    },
    log: (message) => console.error(message),
  });

  const deps: IpcDeps = {
    board,
    updater,
    appVersion: app.getVersion(),
    settings,
    exportJson,
    onMutation: () => watch?.notify(),
    onSettingsChanged: applySettings,
    openTask: (id) => mainWindow.openTask(id),
    registerHotkey: (accelerator) => hotkey!.set(accelerator),
    pauseHotkey: (paused) => {
      if (paused) hotkey!.pause();
      else if (!hotkey!.resume()) {
        notify(
          'Hotkey not available',
          `${formatAccelerator(hotkey!.current ?? '')} was taken by another app. Pick another one in TaskBoard settings.`,
          () => mainWindow.show(),
        );
      }
    },
  };
  const handlers = createHandlers(deps);
  ipcMain.handle(IPC_CALL, (_event, method: unknown, args: unknown) => dispatch(deps, handlers, method, args));

  runAutoArchive(settings.get().autoArchiveDays);
  setInterval(() => runAutoArchive(settings.get().autoArchiveDays), HOUR_MS);

  // Linux: Electron has no login items there, so use an XDG autostart entry. An AppImage must be
  // started through $APPIMAGE (its mounted path changes on every run).
  const loginItems = IS_WINDOWS ? app : createLinuxLoginItems(process.env.APPIMAGE || process.execPath);
  const autoStart = createAutoStart(loginItems, windowState, app.isPackaged && !customDb);
  tray = createTray(nativeImage.createFromPath(resource('tray.png')), {
    isWindowVisible: () => mainWindow.isVisible(),
    toggleWindow: () => mainWindow.toggleVisible(),
    newTask: () => mainWindow.newTask(),
    isWidgetOn: () => settings.get().widgetEnabled,
    toggleWidget: () => {
      const previous = settings.get();
      applySettings(settings.set({ widgetEnabled: !previous.widgetEnabled }), previous);
    },
    autoStart,
    update: () => {
      const s = updater?.status();
      return s?.state === 'ready' && s.availableVersion ? s.availableVersion : null;
    },
    installUpdate: () => updater?.install(),
    quit,
  });
  // Settings has the same options as the tray (some Linux desktops have no tray). Keep the tray's
  // checkbox in sync when it changes there.
  deps.autoStart = {
    ...autoStart,
    setEnabled: (on) => {
      autoStart.setEnabled(on);
      tray?.refresh();
    },
  };
  deps.quit = quit;
  if (app.isPackaged) {
    deps.mcp = mcpLocation({
      execPath: process.execPath,
      resourcesPath: process.resourcesPath,
      appImage: process.env.APPIMAGE,
    });
  }

  reminders = startRemindersRunner({
    board,
    show: (notice) =>
      notify(notice.title, notice.body, () =>
        notice.taskId ? mainWindow.openTask(notice.taskId) : mainWindow.show(),
      ),
  });

  if (settings.get().widgetEnabled) widget.open(settings.get().widgetOpacity, settings.get().widgetMode);
  if (!process.argv.includes(HIDDEN_ARG)) mainWindow.show();
}

// Chromium's own data (caches, single-instance lock) lives in `userData`. The installed app uses
// %APPDATA%\TaskBoard on Windows (removed by the uninstaller) and ~/TaskBoard/electron-data on Linux, so all
// of TaskBoard's data stays in one folder. Dev runs and runs on another DB get their own folder,
// so they never touch the installed app's data or block its single-instance lock.
if (customDb) app.setPath('userData', join(dirname(dbPath), 'electron-data'));
else if (!app.isPackaged) app.setPath('userData', join(app.getPath('appData'), 'TaskBoard-dev'));
else if (!IS_WINDOWS) app.setPath('userData', join(dirname(dbPath), 'electron-data'));

// Wayland: global shortcuts only work through the desktop portal (recent GNOME / KDE). Must run before ready.
if (process.platform === 'linux') app.commandLine.appendSwitch('enable-features', 'GlobalShortcutsPortal');

// Software rendering: the GPU process costs ~50 MB even while only the tray is alive, which breaks the
// 60–80 MB tray target. A board doesn't need GPU compositing. Must run before the app is ready.
app.disableHardwareAcceleration();

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // A second launch (e.g. from the Start menu) shows the running app instead.
  app.on('second-instance', () => {
    if (app.isReady()) mainWindow.show();
  });

  app.whenReady().then(start);

  // Closing windows never quits: the app lives in the tray until Quit.
  app.on('window-all-closed', () => {});

  app.on('before-quit', () => {
    quitting = true;
    mainWindow?.destroy(); // saves its bounds
    widget?.close();
  });

  app.on('will-quit', () => {
    updater?.stop();
    reminders?.stop();
    hotkey?.dispose();
    tray?.destroy();
    watch?.stop();
    board?.close();
  });
}
