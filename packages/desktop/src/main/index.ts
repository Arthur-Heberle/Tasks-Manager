/**
 * Minimal Electron main for session 2: one window running the renderer against core.
 * Tray, hotkey, low-RAM mode, widget and reminders come in session 3. Closing the window quits.
 */
import { createServices, defaultDbPath, type TaskBoard } from '@taskboard/core';
import { BrowserWindow, app, dialog, ipcMain, nativeTheme, shell } from 'electron';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IPC_CALL, IPC_DATA_CHANGED, type Settings } from '../shared/api.js';
import { archiveOldDone } from './auto-archive.js';
import { startDataWatch, type DataWatch } from './data-watch.js';
import { createHandlers, dispatch, type IpcDeps } from './ipc.js';
import { createSettingsStore } from './settings.js';

const HOUR_MS = 60 * 60 * 1000;

/** `TASKBOARD_DB` points the app at another database (used in development and tests). */
const dbPath = process.env.TASKBOARD_DB || defaultDbPath();

let board: TaskBoard;
let watch: DataWatch | undefined;
let mainWindow: BrowserWindow | null = null;

function emitDataChanged(): void {
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send(IPC_DATA_CHANGED);
}

function runAutoArchive(days: number): void {
  try {
    if (archiveOldDone(board, days) > 0) watch?.notify();
  } catch (err) {
    console.error('[taskboard] auto-archive failed:', err);
  }
}

function applyTheme(settings: Settings): void {
  nativeTheme.themeSource = settings.theme;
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
  const result = mainWindow ? await dialog.showSaveDialog(mainWindow, options) : await dialog.showSaveDialog(options);
  if (result.canceled || !result.filePath) return null;
  await writeFile(result.filePath, JSON.stringify(board.exportJson(), null, 2), 'utf8');
  return result.filePath;
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 720,
    minHeight: 480,
    show: false,
    title: 'TaskBoard',
    autoHideMenuBar: true,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#16171a' : '#f7f7f5',
    webPreferences: {
      preload: fileURLToPath(new URL('../preload/index.cjs', import.meta.url)),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Links in markdown open in the default browser, never inside the app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainWindow?.webContents.getURL()) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    }
  });

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (!app.isPackaged && devUrl) void mainWindow.loadURL(devUrl);
  else void mainWindow.loadFile(fileURLToPath(new URL('../renderer/index.html', import.meta.url)));
}

app.whenReady().then(() => {
  board = createServices(dbPath);
  const settings = createSettingsStore(join(dirname(dbPath), 'settings.json'));
  applyTheme(settings.get());

  watch = startDataWatch(() => board.getDataVersion(), emitDataChanged);

  const deps: IpcDeps = {
    board,
    settings,
    exportJson,
    onMutation: () => watch?.notify(),
    onSettingsChanged: (next) => {
      applyTheme(next);
      runAutoArchive(next.autoArchiveDays);
    },
  };
  const handlers = createHandlers(deps);
  ipcMain.handle(IPC_CALL, (_event, method: unknown, args: unknown) => dispatch(deps, handlers, method, args));

  runAutoArchive(settings.get().autoArchiveDays);
  setInterval(() => runAutoArchive(settings.get().autoArchiveDays), HOUR_MS);

  createWindow();
});

app.on('window-all-closed', () => app.quit());

app.on('will-quit', () => {
  watch?.stop();
  board?.close();
});
