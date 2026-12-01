/**
 * Keeps a window on the desktop layer: above the wallpaper and icons, behind app windows, and still
 * visible after Win+D. It does this by making the window that hosts the desktop icons
 * (`SHELLDLL_DefView`) the widget's **owner**, and sending it to the bottom of the z-order whenever it
 * loses focus.
 *
 * Re-parenting into that host (`SetParent`) was tried first. On Windows 11 24H2+ it draws fine but
 * receives no mouse or keyboard input, so the owner approach is used instead (verified on build 26300).
 *
 * This is an undocumented Windows technique. Every function returns false instead of throwing,
 * and the caller falls back to always-on-top.
 *
 * Host lookup handles both layouts: before 24H2, after message 0x052C, `SHELLDLL_DefView` lives in a
 * top-level `WorkerW`; on 24H2+ it is a child of `Progman`. Either way the host is "the top-level window
 * that has a `SHELLDLL_DefView` child".
 */
import { createRequire } from 'node:module';

/** Window handles are passed as plain integers (`uintptr_t`); 0 means none. */
type Hwnd = number | bigint;

interface User32 {
  FindWindowW(cls: string | null, name: string | null): Hwnd;
  FindWindowExW(parent: Hwnd, after: Hwnd, cls: string | null, name: string | null): Hwnd;
  SendMessageTimeoutW(hwnd: Hwnd, msg: number, w: number, l: number, flags: number, timeout: number, result: number[]): number;
  EnumWindows(cb: unknown, lParam: number): number;
  IsWindow(hwnd: Hwnd): number;
  GetWindowLongPtrW(hwnd: Hwnd, index: number): Hwnd;
  SetWindowLongPtrW(hwnd: Hwnd, index: number, value: Hwnd): Hwnd;
  SetWindowPos(hwnd: Hwnd, after: Hwnd, x: number, y: number, cx: number, cy: number, flags: number): number;
}

interface Native {
  koffi: typeof import('koffi');
  user32: User32;
  enumProc: ReturnType<typeof import('koffi').proto>;
}

const SPAWN_WORKERW = 0x052c;
const SMTO_NORMAL = 0x0000;
/** SetWindowLongPtr index of the owner window (named "HWNDPARENT" for historical reasons). */
const GWLP_HWNDPARENT = -8;
const HWND_BOTTOM = 1;
const SWP_NOSIZE = 0x0001;
const SWP_NOMOVE = 0x0002;
const SWP_NOACTIVATE = 0x0010;

let native: Native | null | undefined;

/** Loads koffi + user32 once. Returns null off Windows or if loading fails. */
function load(): Native | null {
  if (native !== undefined) return native;
  native = null;
  if (process.platform !== 'win32') return native;
  try {
    const koffi = createRequire(import.meta.url)('koffi') as typeof import('koffi');
    const lib = koffi.load('user32.dll');
    const enumProc = koffi.proto('int __stdcall TB_EnumWindowsProc(uintptr_t hwnd, intptr_t lParam)');
    const user32: User32 = {
      FindWindowW: lib.func('uintptr_t __stdcall FindWindowW(const char16_t *cls, const char16_t *name)'),
      FindWindowExW: lib.func(
        'uintptr_t __stdcall FindWindowExW(uintptr_t parent, uintptr_t after, const char16_t *cls, const char16_t *name)',
      ),
      SendMessageTimeoutW: lib.func(
        'intptr_t __stdcall SendMessageTimeoutW(uintptr_t hwnd, uint32_t msg, uintptr_t w, intptr_t l, uint32_t flags, uint32_t timeout, _Out_ uintptr_t *result)',
      ),
      EnumWindows: lib.func('int __stdcall EnumWindows(TB_EnumWindowsProc *cb, intptr_t lParam)'),
      IsWindow: lib.func('int __stdcall IsWindow(uintptr_t hwnd)'),
      GetWindowLongPtrW: lib.func('uintptr_t __stdcall GetWindowLongPtrW(uintptr_t hwnd, int index)'),
      SetWindowLongPtrW: lib.func('uintptr_t __stdcall SetWindowLongPtrW(uintptr_t hwnd, int index, uintptr_t value)'),
      SetWindowPos: lib.func(
        'int __stdcall SetWindowPos(uintptr_t hwnd, uintptr_t after, int x, int y, int cx, int cy, uint32_t flags)',
      ),
    };
    native = { koffi, user32, enumProc };
  } catch (err) {
    console.error('[taskboard] desktop mode unavailable:', err);
  }
  return native;
}

/** `BrowserWindow.getNativeWindowHandle()` (a buffer holding the HWND) → an integer handle. */
export function hwndOf(handle: Buffer): bigint {
  return handle.length >= 8 ? handle.readBigUInt64LE(0) : BigInt(handle.readUInt32LE(0));
}

/** The top-level window that hosts the desktop icons, after asking Explorer to spawn its `WorkerW`. */
function findDesktopHost(n: Native): Hwnd | null {
  const { user32, koffi } = n;
  const progman = user32.FindWindowW('Progman', null);
  if (!progman) return null;
  user32.SendMessageTimeoutW(progman, SPAWN_WORKERW, 0, 0, SMTO_NORMAL, 1000, [0]);

  let host: Hwnd | null = null;
  const cb = koffi.register((hwnd: Hwnd) => {
    if (user32.FindWindowExW(hwnd, 0, 'SHELLDLL_DefView', null)) {
      host = hwnd;
      return 0; // stop
    }
    return 1;
  }, koffi.pointer(n.enumProc));
  try {
    user32.EnumWindows(cb, 0);
  } finally {
    koffi.unregister(cb);
  }
  return host;
}

/** Makes the desktop host the window's owner and sends it to the bottom. Safe to call again. */
export function attachToDesktop(handle: Buffer): boolean {
  const n = load();
  if (!n) return false;
  try {
    const { user32 } = n;
    const hwnd = hwndOf(handle);
    const host = findDesktopHost(n);
    if (!host || !user32.IsWindow(hwnd)) return false;
    user32.SetWindowLongPtrW(hwnd, GWLP_HWNDPARENT, host);
    if (BigInt(user32.GetWindowLongPtrW(hwnd, GWLP_HWNDPARENT)) !== BigInt(host)) return false;
    sendToBottom(handle);
    return true;
  } catch (err) {
    console.error('[taskboard] desktop attach failed:', err);
    return false;
  }
}

/**
 * Whether the window is still owned by a live desktop host. False after Explorer restarted (the old
 * host is gone), which means `attachToDesktop` must run again.
 */
export function isAttached(handle: Buffer): boolean {
  const n = load();
  if (!n) return false;
  try {
    const owner = n.user32.GetWindowLongPtrW(hwndOf(handle), GWLP_HWNDPARENT);
    return !!owner && !!n.user32.IsWindow(owner);
  } catch {
    return false;
  }
}

/** Puts the window behind every app window (just above its owner, the desktop). */
export function sendToBottom(handle: Buffer): void {
  const n = load();
  if (!n) return;
  try {
    n.user32.SetWindowPos(hwndOf(handle), HWND_BOTTOM, 0, 0, 0, 0, SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE);
  } catch {
    /* best effort */
  }
}
