/**
 * On-desktop widget on Linux. Windows uses an Explorer trick (desktop-attach.ts); Linux has no shared
 * equivalent. Under X11 the window manager keeps a window of type `_NET_WM_WINDOW_TYPE_DESKTOP` on the
 * desktop layer, which Electron sets with `type: 'desktop'`. Wayland doesn't let apps place themselves
 * below other windows, so there the widget falls back to always-on-top.
 */
export function linuxDesktopTypeSupported(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.XDG_SESSION_TYPE) return env.XDG_SESSION_TYPE === 'x11';
  // No session type (e.g. started from a script): X11 if there's a display and no Wayland socket.
  return !!env.DISPLAY && !env.WAYLAND_DISPLAY;
}
