import { BrowserWindow, nativeTheme, screen, shell } from 'electron';
import { IPC_NEW_TASK, IPC_OPEN_TASK } from '../shared/api.js';
import { visibleBounds, type WindowStateStore } from './window-state.js';

export interface MainWindowOptions {
  state: WindowStateStore;
  preloadPath: string;
  /** Loads the renderer page into a new window. */
  load: (win: BrowserWindow) => void;
  /** A hidden window is destroyed after this long to free memory (low-RAM tray mode). */
  destroyDelayMs: number;
  /** True while the app is quitting: closing then really closes. */
  isQuitting: () => boolean;
  /** Called when the user closes (hides) the window. */
  onUserClose: () => void;
  /** Called when the window is shown, hidden or destroyed (e.g. to refresh the tray menu). */
  onVisibilityChange: () => void;
}

const SAVE_DELAY_MS = 400;

/**
 * The main window (views). Closing hides it; a hidden window is destroyed after `destroyDelayMs`
 * so no renderer process stays alive in the tray. `show()` re-creates it with the saved bounds.
 * Messages sent while it is (re)loading are delivered once the page has loaded.
 */
export class MainWindow {
  private win: BrowserWindow | null = null;
  private loaded = false;
  private queue: Array<(win: BrowserWindow) => void> = [];
  private destroyTimer: ReturnType<typeof setTimeout> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly opts: MainWindowOptions) {}

  /** The live window, if any (e.g. as a dialog parent). */
  get window(): BrowserWindow | null {
    return this.win;
  }

  isVisible(): boolean {
    return !!this.win && this.win.isVisible();
  }

  show(): void {
    this.cancelDestroy();
    const win = this.win ?? this.create();
    if (!this.loaded) return; // shown on ready-to-show
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    this.opts.onVisibilityChange();
  }

  hide(): void {
    if (!this.win) return;
    this.saveBounds();
    this.win.hide();
    this.scheduleDestroy();
    this.opts.onVisibilityChange();
  }

  /** Hotkey: hide when visible and focused, otherwise show (brings a background window to the front). */
  toggle(): void {
    if (this.win && this.win.isVisible() && this.win.isFocused()) this.hide();
    else this.show();
  }

  /** Tray: clicking the tray always takes focus from the window, so only visibility counts. */
  toggleVisible(): void {
    if (this.isVisible()) this.hide();
    else this.show();
  }

  openTask(taskId: string): void {
    this.send((win) => win.webContents.send(IPC_OPEN_TASK, taskId));
  }

  newTask(): void {
    this.send((win) => win.webContents.send(IPC_NEW_TASK));
  }

  /** Really closes the window (on quit). */
  destroy(): void {
    this.cancelDestroy();
    if (this.win && !this.win.isDestroyed()) {
      this.saveBounds();
      this.win.destroy();
    }
    this.win = null;
  }

  private send(fn: (win: BrowserWindow) => void): void {
    this.show();
    if (this.win && this.loaded) fn(this.win);
    else this.queue.push(fn);
  }

  private create(): BrowserWindow {
    const saved = visibleBounds(
      this.opts.state.get().main,
      screen.getAllDisplays().map((d) => d.workArea),
    );
    const win = new BrowserWindow({
      ...(saved ? { x: saved.x, y: saved.y, width: saved.width, height: saved.height } : { width: 1200, height: 800 }),
      minWidth: 720,
      minHeight: 480,
      show: false,
      title: 'TaskBoard',
      autoHideMenuBar: true,
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#16171a' : '#f7f7f5',
      webPreferences: {
        preload: this.opts.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    this.win = win;
    this.loaded = false;

    win.once('ready-to-show', () => {
      if (saved?.maximized) win.maximize();
      win.show();
      win.focus();
      this.opts.onVisibilityChange();
    });
    win.webContents.on('did-finish-load', () => {
      this.loaded = true;
      const pending = this.queue;
      this.queue = [];
      for (const fn of pending) fn(win);
    });

    win.on('close', (event) => {
      if (this.opts.isQuitting()) return;
      event.preventDefault();
      this.hide();
      this.opts.onUserClose();
    });
    win.on('closed', () => {
      if (this.win === win) {
        this.win = null;
        this.loaded = false;
        this.opts.onVisibilityChange();
      }
    });
    for (const e of ['resize', 'move', 'maximize', 'unmaximize'] as const) {
      win.on(e as 'resize', () => this.scheduleSave());
    }

    // Links in markdown open in the default browser, never inside the app.
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (event, url) => {
      if (url !== win.webContents.getURL()) {
        event.preventDefault();
        if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
      }
    });

    this.opts.load(win);
    return win;
  }

  private scheduleDestroy(): void {
    this.cancelDestroy();
    this.destroyTimer = setTimeout(() => {
      this.destroyTimer = null;
      if (this.win && !this.win.isVisible()) {
        this.destroy();
        this.opts.onVisibilityChange();
      }
    }, this.opts.destroyDelayMs);
  }

  private cancelDestroy(): void {
    if (this.destroyTimer) clearTimeout(this.destroyTimer);
    this.destroyTimer = null;
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveBounds(), SAVE_DELAY_MS);
  }

  private saveBounds(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    const win = this.win;
    if (!win || win.isDestroyed() || win.isMinimized()) return;
    this.opts.state.update({ main: { ...win.getNormalBounds(), maximized: win.isMaximized() } });
  }
}
