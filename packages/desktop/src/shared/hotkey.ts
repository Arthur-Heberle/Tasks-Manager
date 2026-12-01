/**
 * Global hotkey accelerators (Electron syntax, e.g. `Control+Alt+Space`).
 * Shared by main (validation, registration) and the renderer (recording, display).
 */

export const DEFAULT_HOTKEY = 'Control+Alt+Space';

/** Modifiers in canonical order. At least one of Control / Alt / Super is required. */
export const MODIFIERS = ['Control', 'Alt', 'Shift', 'Super'] as const;
export type Modifier = (typeof MODIFIERS)[number];

const NAMED_KEYS = [
  'Space', 'Tab', 'Enter', 'Backspace', 'Delete', 'Insert', 'Home', 'End', 'PageUp', 'PageDown',
  'Up', 'Down', 'Left', 'Right', 'Plus', ',', '.', '/', ';', "'", '[', ']', '\\', '-', '=', '`',
];

/** True for a single non-modifier key Electron accepts: A–Z, 0–9, F1–F24 or a named key. */
export function isAcceleratorKey(key: string): boolean {
  return /^[A-Z0-9]$/.test(key) || /^F([1-9]|1\d|2[0-4])$/.test(key) || NAMED_KEYS.includes(key);
}

/** `Modifier+…+Key` with canonical modifier names, no duplicates, and at least Control, Alt or Super. */
export function isValidAccelerator(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 64) return false;
  const parts = value.split('+');
  // "Control+Plus" is the way to bind "+", so a bare "+" never appears as a part.
  const key = parts.pop();
  if (!key || !isAcceleratorKey(key)) return false;
  if (new Set(parts).size !== parts.length) return false;
  if (!parts.every((p) => (MODIFIERS as readonly string[]).includes(p))) return false;
  return parts.some((p) => p === 'Control' || p === 'Alt' || p === 'Super');
}

/** `Control+Alt+Space` → `Ctrl+Alt+Space`, `Super` → `Win`. */
export function formatAccelerator(accelerator: string): string {
  return accelerator
    .split('+')
    .map((p) => (p === 'Control' ? 'Ctrl' : p === 'Super' ? 'Win' : p))
    .join('+');
}
