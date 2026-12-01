import type { UpdateStatus } from '../shared/api.js';

/** The part of electron-updater's `autoUpdater` this module uses (a fake in tests). */
export interface UpdaterBackend {
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  checkForUpdates(): Promise<unknown>;
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void;
  on(event: 'checking-for-update', listener: () => void): unknown;
  on(event: 'update-available', listener: (info: { version: string }) => void): unknown;
  on(event: 'update-not-available', listener: () => void): unknown;
  on(event: 'download-progress', listener: (p: { percent: number }) => void): unknown;
  on(event: 'update-downloaded', listener: (info: { version: string }) => void): unknown;
  on(event: 'error', listener: (err: Error) => void): unknown;
}

export interface UpdaterOptions {
  /** Only the installed app updates itself (not dev runs or runs on another DB). */
  enabled: boolean;
  currentVersion: string;
  backend: () => UpdaterBackend;
  /** A new version was downloaded: tell the user (notification) and refresh the tray. */
  onReady: (version: string) => void;
  onChange?: (status: UpdateStatus) => void;
  /** Lets the app quit for real (close-to-tray would otherwise keep it alive). */
  beforeInstall: () => void;
  /** Re-check this often (default 6 h). */
  intervalMs?: number;
  log?: (message: string) => void;
}

export interface AppUpdater {
  status(): UpdateStatus;
  /** Checks GitHub Releases now. Never throws (offline is fine). */
  check(): Promise<UpdateStatus>;
  /** Restarts into the downloaded version. No-op unless one is ready. */
  install(): void;
  stop(): void;
}

/**
 * In-app updates from GitHub Releases. A new version is downloaded in the background, then the user
 * is asked (notification, tray, Settings) to restart. It is never installed without asking, also not on quit.
 */
export function createUpdater(options: UpdaterOptions): AppUpdater {
  const log = options.log ?? (() => {});
  let state: UpdateStatus = options.enabled
    ? { state: 'idle', currentVersion: options.currentVersion }
    : { state: 'disabled', currentVersion: options.currentVersion };
  const set = (next: Partial<UpdateStatus>) => {
    state = { ...state, ...next, currentVersion: options.currentVersion };
    options.onChange?.(state);
  };

  if (!options.enabled) {
    return { status: () => state, check: async () => state, install: () => {}, stop: () => {} };
  }

  const backend = options.backend();
  backend.autoDownload = true;
  backend.autoInstallOnAppQuit = false;
  backend.on('checking-for-update', () => {
    if (state.state !== 'ready') set({ state: 'checking', error: undefined });
  });
  backend.on('update-available', (info) => set({ state: 'downloading', availableVersion: info.version, percent: 0 }));
  backend.on('download-progress', (p) => {
    if (state.state === 'downloading') set({ percent: Math.round(p.percent) });
  });
  backend.on('update-not-available', () => {
    if (state.state !== 'ready') set({ state: 'up-to-date', availableVersion: undefined });
  });
  backend.on('update-downloaded', (info) => {
    const first = state.state !== 'ready' || state.availableVersion !== info.version;
    set({ state: 'ready', availableVersion: info.version, percent: 100 });
    if (first) options.onReady(info.version);
  });
  backend.on('error', (err) => {
    log(`[taskboard] update check failed: ${err.message}`);
    if (state.state !== 'ready') set({ state: 'error', error: err.message });
  });

  const check = async (): Promise<UpdateStatus> => {
    if (state.state === 'ready' || state.state === 'downloading') return state;
    try {
      await backend.checkForUpdates();
    } catch (err) {
      log(`[taskboard] update check failed: ${(err as Error).message}`);
      set({ state: 'error', error: (err as Error).message });
    }
    return state;
  };

  const first = setTimeout(() => void check(), 10_000);
  const timer = setInterval(() => void check(), options.intervalMs ?? 6 * 60 * 60 * 1000);

  return {
    status: () => state,
    check,
    install: () => {
      if (state.state !== 'ready') return;
      options.beforeInstall();
      backend.quitAndInstall(true, true);
    },
    stop: () => {
      clearTimeout(first);
      clearInterval(timer);
    },
  };
}
