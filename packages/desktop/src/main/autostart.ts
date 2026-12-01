import type { WindowStateStore } from './window-state.js';

/** Command-line flag passed at login (Windows login item or Linux autostart entry): start in the tray without showing the window. */
export const HIDDEN_ARG = '--hidden';

/** The parts of Electron's `app` used here (injectable for tests). */
export interface LoginItems {
  getLoginItemSettings(options: { args: string[] }): { openAtLogin: boolean };
  setLoginItemSettings(settings: { openAtLogin: boolean; args: string[] }): void;
}

export interface AutoStart {
  /** False in development and when `TASKBOARD_DB` points at another DB: the toggle is shown disabled. */
  readonly available: boolean;
  isEnabled(): boolean;
  setEnabled(on: boolean): void;
}

/**
 * "Start with Windows" / "Start at login" (login item with `--hidden`; on Linux an XDG autostart entry, see
 * autostart-linux.ts). It is only managed for the installed app, so dev and test runs never touch the
 * user's real startup list. On the first run of the
 * installed app it is turned on (the default the user chose).
 */
export function createAutoStart(items: LoginItems, state: WindowStateStore, available: boolean): AutoStart {
  const opts = { args: [HIDDEN_ARG] };
  if (available && !state.get().autoStartInitialized) {
    items.setLoginItemSettings({ openAtLogin: true, ...opts });
    state.update({ autoStartInitialized: true });
  }
  return {
    available,
    isEnabled: () => available && items.getLoginItemSettings(opts).openAtLogin,
    setEnabled(on) {
      if (available) items.setLoginItemSettings({ openAtLogin: on, ...opts });
    },
  };
}
