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
  dispose(): void;
}

export function createHotkey(registry: ShortcutRegistry, onPress: () => void): Hotkey {
  let current: string | null = null;
  const hotkey: Hotkey = {
    get current() {
      return current;
    },
    set(accelerator) {
      if (accelerator === current) return;
      let ok = false;
      try {
        ok = registry.register(accelerator, onPress);
      } catch {
        ok = false;
      }
      if (!ok) {
        throw new SettingsError(`${accelerator} is already used by another app or by Windows. Pick another one.`);
      }
      if (current) registry.unregister(current);
      current = accelerator;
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
      if (current) registry.unregister(current);
      current = null;
    },
  };
  return hotkey;
}
