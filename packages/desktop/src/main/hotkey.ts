import { SettingsError } from './settings.js';

/** The parts of Electron's `globalShortcut` used here (injectable for tests). */
export interface ShortcutRegistry {
  register(accelerator: string, callback: () => void): boolean;
  unregister(accelerator: string): void;
}

export interface Hotkey {
  /** The registered accelerator, or null if none is active. */
  readonly current: string | null;
  /**
   * Registers `accelerator` and then releases the old one. Throws (and keeps the old one) if it
   * can't be registered, e.g. another app owns it.
   */
  set(accelerator: string): void;
  /** Like `set`, but returns false instead of throwing (used on startup). */
  trySet(accelerator: string): boolean;
  /**
   * Unregisters the hotkey but keeps it as `current` (used while Settings records a new combo).
   * `set` while paused only checks that the new combo is free; `resume` registers it.
   */
  pause(): void;
  /** Re-registers the paused hotkey. Returns false if another app took it meanwhile. */
  resume(): boolean;
  readonly paused: boolean;
  dispose(): void;
}

export function createHotkey(registry: ShortcutRegistry, onPress: () => void): Hotkey {
  let current: string | null = null;
  let paused = false;
  const tryRegister = (accelerator: string): boolean => {
    try {
      return registry.register(accelerator, onPress);
    } catch {
      return false;
    }
  };
  const hotkey: Hotkey = {
    get current() {
      return current;
    },
    get paused() {
      return paused;
    },
    set(accelerator) {
      if (accelerator === current) return;
      if (!tryRegister(accelerator)) {
        throw new SettingsError(`${accelerator} is already used by another app or by the system. Pick another one.`);
      }
      if (paused) registry.unregister(accelerator); // only checked; `resume` registers it
      else if (current) registry.unregister(current);
      current = accelerator;
    },
    pause() {
      if (paused) return;
      paused = true;
      if (current) registry.unregister(current);
    },
    resume() {
      if (!paused) return true;
      paused = false;
      return current ? tryRegister(current) : true;
    },
    trySet(accelerator) {
      try {
        hotkey.set(accelerator);
        return true;
      } catch {
        return false;
      }
    },
    dispose() {
      if (current && !paused) registry.unregister(current);
      paused = false;
      current = null;
    },
  };
  return hotkey;
}
