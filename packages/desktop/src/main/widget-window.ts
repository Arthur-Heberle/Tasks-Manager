import { BrowserWindow, nativeTheme, screen } from 'electron';
import type { WidgetMode } from '../shared/api.js';
import { attachToDesktop, isAttached, sendToBottom } from './desktop-attach.js';
import { linuxDesktopTypeSupported } from './desktop-attach-linux.js';
import { defaultWidgetBounds, visibleBounds, type WindowStateStore } from './window-state.js';

export interface WidgetWindowOptions {
  state: WindowStateStore;
  preloadPath: string;
  load: (win: BrowserWindow) => void;
  isQuitting: () => boolean;
  /** The user closed the widget window itself (e.g. Alt+F4): turn the widget setting off. */
  onUserClose: () => void;
  /** On-desktop mode couldn't attach; the widget runs always-on-top for this run. Called once per run. */
  onDesktopModeFailed: () => void;
}

const SAVE_DELAY_MS = 400;
/** How often on-desktop mode checks that its owner (Explorer's desktop window) still exists. */
const WATCH_MS = 3000;
const IS_LINUX = process.platform === 'linux';

/**
 * The widget window, in one of two modes:
 * - `always-on-top`: floats above other windows;
 * - `on-desktop`: owned by the desktop window, so it sits behind app windows and survives Win+D
 *   (see desktop-attach.ts). It goes back to the bottom whenever it loses focus. On Linux it is an X11
 *   desktop-type window instead (see desktop-attach-linux.ts); on Wayland it falls back to always-on-top.
 * Frameless, resizable, kept off the taskbar. Alive only while the widget is on: `close()` destroys it.
 * Bounds are remembered and shared by both modes.
 */
export class WidgetWindow {
  private win: BrowserWindow | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private watchTimer: ReturnType<typeof setInterval> | null = null;
  private mode: WidgetMode = 'on-desktop';
  private opacity = 1;
  /** Desktop mode failed once this run: stay always-on-top until the app restarts. */
  private desktopFailed = false;

  constructor(private readonly opts: WidgetWindowOptions) {}

  isOpen(): boolean {
    return !!this.win;
  }

  open(opacity: number, mode: WidgetMode): void {
    this.opacity = opacity;
    if (this.win) {
      if (mode !== this.mode) this.setMode(mode);
      else this.win.showInactive();
      return;
    }
    this.mode = mode;
    this.create();
  }

  /** Re-creates the window in the other mode with the same bounds. */
  setMode(mode: WidgetMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    if (!this.win) return;
    this.close();
    this.create();
  }

  close(): void {
    const win = this.win;
    this.stopWatch();
    if (!win) return;
    this.saveBounds();
    this.win = null; // so the 'close' handler doesn't report a user close
    win.destroy();
  }

  setOpacity(opacity: number): void {
    this.opacity = opacity;
    this.win?.setOpacity(opacity);
  }

  private get onDesktop(): boolean {
    return this.mode === 'on-desktop' && !this.desktopFailed;
  }

  private create(): void {
    const primary = screen.getPrimaryDisplay().workArea;
    const saved = visibleBounds(
      this.opts.state.get().widget,
      screen.getAllDisplays().map((d) => d.workArea),
    );
    // Linux without X11 (Wayland) can't keep a window on the desktop: float on top and say so once.
    if (IS_LINUX && this.onDesktop && !linuxDesktopTypeSupported()) this.markDesktopFailed();
    const onDesktop = this.onDesktop;
    const linuxDesktop = IS_LINUX && onDesktop;
    const bounds = saved ?? defaultWidgetBounds(primary, onDesktop ? 'on-desktop' : 'always-on-top');
    const win = new BrowserWindow({
      ...bounds,
      // Saved bounds are content bounds: outer bounds of a frameless resizable window don't round-trip
      // at fractional display scaling (the widget grew ~4 px on every launch at 150%).
      useContentSize: true,
      minWidth: 220,
      minHeight: 160,
      frame: false,
      resizable: true,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      alwaysOnTop: !onDesktop,
      // X11: the window manager keeps a desktop-type window below app windows, on the desktop.
      ...(linuxDesktop ? { type: 'desktop' } : {}),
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
    // The constructor grows a frameless resizable window by a few pixels at fractional scaling: put it back.
    win.setContentBounds(bounds);
    win.setOpacity(this.opacity);
    if (linuxDesktop) {
      win.once('ready-to-show', () => win.showInactive());
    } else if (onDesktop) {
      win.once('ready-to-show', () => {
        if (win.isDestroyed()) return;
        win.showInactive();
        if (attachToDesktop(win.getNativeWindowHandle())) this.startWatch(win);
        else this.fallBackToOnTop(win);
      });
      // Clicking it brings it to the front; leaving it puts it back behind the app windows.
      win.on('blur', () => {
        if (!win.isDestroyed()) sendToBottom(win.getNativeWindowHandle());
      });
    } else {
      // 'floating' keeps it above normal windows without fighting full-screen apps.
      win.setAlwaysOnTop(true, 'floating');
      win.once('ready-to-show', () => win.showInactive());
    }
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.on('resize', () => this.scheduleSave());
    win.on('move', () => this.scheduleSave());
    let closing = false;
    win.on('close', () => {
      closing = true;
      this.saveBounds();
      if (!this.opts.isQuitting() && this.win === win) {
        this.win = null;
        this.stopWatch();
        this.opts.onUserClose();
      }
    });
    win.on('closed', () => {
      if (this.win !== win) return;
      // Destroyed without a 'close' (e.g. its owner, Explorer's desktop window, went away): bring it back.
      this.win = null;
      this.stopWatch();
      if (!closing && !this.opts.isQuitting()) setTimeout(() => this.reopen(), WATCH_MS);
    });
    this.opts.load(win);
  }

  private reopen(): void {
    if (!this.win && !this.opts.isQuitting()) this.create();
  }

  private fallBackToOnTop(win: BrowserWindow): void {
    this.markDesktopFailed();
    this.stopWatch();
    win.setAlwaysOnTop(true, 'floating');
  }

  /** Desktop mode is unavailable for the rest of this run. Tells the user the first time. */
  private markDesktopFailed(): void {
    const first = !this.desktopFailed;
    this.desktopFailed = true;
    if (first) this.opts.onDesktopModeFailed();
  }

  /** Re-attaches after Explorer restarts (the old desktop window, our owner, is gone). */
  private startWatch(win: BrowserWindow): void {
    this.stopWatch();
    this.watchTimer = setInterval(() => {
      if (win.isDestroyed() || this.win !== win) return this.stopWatch();
      const handle = win.getNativeWindowHandle();
      if (isAttached(handle)) return;
      if (!attachToDesktop(handle)) this.fallBackToOnTop(win);
    }, WATCH_MS);
  }

  private stopWatch(): void {
    if (this.watchTimer) clearInterval(this.watchTimer);
    this.watchTimer = null;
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
    this.opts.state.update({ widget: win.getContentBounds() });
  }
}
