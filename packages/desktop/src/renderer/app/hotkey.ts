import { isAcceleratorKey, isValidAccelerator } from '../../shared/hotkey.js';

const CODE_KEYS: Record<string, string> = {
  Space: 'Space',
  Tab: 'Tab',
  Enter: 'Enter',
  NumpadEnter: 'Enter',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
};

/** The accelerator key for a physical key (`KeyboardEvent.code`), or null for modifiers/unsupported keys. */
export function keyFromCode(code: string): string | null {
  let key: string | undefined;
  if (/^Key[A-Z]$/.test(code)) key = code.slice(3);
  else if (/^Digit[0-9]$/.test(code)) key = code.slice(5);
  else if (/^F\d{1,2}$/.test(code)) key = code;
  else key = CODE_KEYS[code];
  return key && isAcceleratorKey(key) ? key : null;
}

/**
 * Turns a key press into an Electron accelerator, e.g. Ctrl+Alt+Space → `Control+Alt+Space`.
 * Returns null while only modifiers are held, or when the combo isn't allowed (needs Ctrl, Alt or Win).
 */
export function acceleratorFromEvent(
  e: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>,
): string | null {
  const key = keyFromCode(e.code);
  if (!key) return null;
  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Control');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('Super');
  const accelerator = [...parts, key].join('+');
  return isValidAccelerator(accelerator) ? accelerator : null;
}
