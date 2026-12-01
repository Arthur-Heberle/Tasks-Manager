import { BrowserWindow, nativeTheme, screen } from 'electron';
import { visibleBounds, type WindowStateStore } from './window-state.js';

export interface WidgetWindowOptions {
  state: WindowStateStore;
  preloadPath: string;
  load: (win: BrowserWindow) => void;
  isQuitting: () => boolean;
  /** The user closed the widget window itself (e.g. Alt+F4): turn the widget setting off. */
  onUserClose: () => void;
}

const DEFAULT_SIZE = { width: 280, height: 360 };
const MARGIN = 16;
const SAVE_DELAY_MS = 400;

/**
 * The always-on-top widget. Frameless, resizable, kept off the taskbar. Alive only while the
 * widget is on: `close()` destroys it. Bounds are remembered.
 */
export class WidgetWindow {
  private win: BrowserWindow | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly opts: WidgetWindowOptions) {}

  isOpen(): boolean {
    return !!this.win;
  }

  open(opacity: number): void {
    if (this.win) {
      this.win.showInactive();
      return;
    }
    const workArea = screen.getPrimaryDisplay().workArea;
    const saved = visibleBounds(
      this.opts.state.get().widget,
      screen.getAllDisplays().map((d) => d.workArea),
    );
    const bounds = saved ?? {
      ...DEFAULT_SIZE,
      x: workArea.x + workArea.width - DEFAULT_SIZE.width - MARGIN,
      y: workArea.y + MARGIN,
    };
    const win = new BrowserWindow({
      ...bounds,
      minWidth: 220,
      minHeight: 160,
      frame: false,
      resizable: true,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      show: false,
      title: 'TaskBoard widget',
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#1b1c20' : '#ffffff',
      webPreferences: {
        preload: this.opts.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    this.win = win;
    // 'floating' keeps it above normal windows without fighting full-screen apps.
    win.setAlwaysOnTop(true, 'floating');
    win.setOpacity(opacity);
    win.once('ready-to-show', () => win.showInactive());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.on('resize', () => this.scheduleSave());
    win.on('move', () => this.scheduleSave());
    win.on('close', () => {
      this.saveBounds();
      if (!this.opts.isQuitting() && this.win === win) {
        this.win = null;
        this.opts.onUserClose();
      }
    });
    win.on('closed', () => {
      if (this.win === win) this.win = null;
    });
    this.opts.load(win);
  }

  close(): void {
    const win = this.win;
    if (!win) return;
    this.saveBounds();
    this.win = null; // so the 'close' handler doesn't report a user close
    win.destroy();
  }

  setOpacity(opacity: number): void {
    this.win?.setOpacity(opacity);
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveBounds(), SAVE_DELAY_MS);
  }

  private saveBounds(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    const win = this.win;
    if (!win || win.isDestroyed()) return;
    this.opts.state.update({ widget: win.getBounds() });
  }
}
