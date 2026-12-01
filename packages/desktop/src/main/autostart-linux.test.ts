import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { autostartFilePath, createLinuxLoginItems, quoteExecArg } from './autostart-linux.js';
import { HIDDEN_ARG, createAutoStart } from './autostart.js';
import { createWindowStateStore } from './window-state.js';

let dir: string;
let file: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'taskboard-autostart-'));
  file = join(dir, 'config', 'autostart', 'taskboard.desktop');
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('start at login (Linux)', () => {
  it('uses $XDG_CONFIG_HOME, else ~/.config', () => {
    expect(autostartFilePath({ XDG_CONFIG_HOME: '/x/cfg' }, '/home/me')).toBe(join('/x/cfg', 'autostart', 'taskboard.desktop'));
    expect(autostartFilePath({}, '/home/me')).toBe(join('/home/me', '.config', 'autostart', 'taskboard.desktop'));
  });

  it('writes an autostart entry with --hidden, and removes it when turned off', () => {
    const items = createLinuxLoginItems('/opt/TaskBoard/taskboard', file);
    expect(items.getLoginItemSettings({ args: [HIDDEN_ARG] }).openAtLogin).toBe(false);
    items.setLoginItemSettings({ openAtLogin: true, args: [HIDDEN_ARG] });
    const text = readFileSync(file, 'utf8');
    expect(text).toContain('[Desktop Entry]');
    expect(text).toContain('Exec="/opt/TaskBoard/taskboard" "--hidden"');
    expect(items.getLoginItemSettings({ args: [HIDDEN_ARG] }).openAtLogin).toBe(true);
    items.setLoginItemSettings({ openAtLogin: false, args: [HIDDEN_ARG] });
    expect(existsSync(file)).toBe(false);
    expect(items.getLoginItemSettings({ args: [HIDDEN_ARG] }).openAtLogin).toBe(false);
  });

  it('counts an entry the desktop disabled as off', () => {
    const items = createLinuxLoginItems('/opt/TaskBoard/taskboard', file);
    items.setLoginItemSettings({ openAtLogin: true, args: [] });
    writeFileSync(file, readFileSync(file, 'utf8').replace('X-GNOME-Autostart-enabled=true', 'X-GNOME-Autostart-enabled=false'));
    expect(items.getLoginItemSettings({ args: [] }).openAtLogin).toBe(false);
  });

  it('quotes Exec arguments per the Desktop Entry spec', () => {
    expect(quoteExecArg('/home/me/My Apps/TaskBoard.AppImage')).toBe('"/home/me/My Apps/TaskBoard.AppImage"');
    // In the file, a literal `"` inside quotes is `\\"` (quoting escape, then string escape).
    expect(quoteExecArg(String.raw`a"b$c` + '`d')).toBe(String.raw`"a\\"b\\$c\\` + '`d"');
    expect(quoteExecArg(String.raw`a\b`)).toBe(String.raw`"a\\\\b"`);
    expect(quoteExecArg('100%')).toBe('"100%%"');
  });

  it('is turned on by default on the first run of the installed app', () => {
    const items = createLinuxLoginItems('/opt/TaskBoard/taskboard', file);
    const auto = createAutoStart(items, createWindowStateStore(join(dir, 'ws.json')), true);
    expect(auto.isEnabled()).toBe(true);
    expect(existsSync(file)).toBe(true);
  });
});

describe('on-desktop widget (Linux)', () => {
  it('uses the X11 desktop window type only on X11 sessions', async () => {
    const { linuxDesktopTypeSupported } = await import('./desktop-attach-linux.js');
    expect(linuxDesktopTypeSupported({ XDG_SESSION_TYPE: 'x11' })).toBe(true);
    expect(linuxDesktopTypeSupported({ XDG_SESSION_TYPE: 'wayland', DISPLAY: ':0' })).toBe(false);
    expect(linuxDesktopTypeSupported({ DISPLAY: ':0' })).toBe(true);
    expect(linuxDesktopTypeSupported({ DISPLAY: ':0', WAYLAND_DISPLAY: 'wayland-0' })).toBe(false);
    expect(linuxDesktopTypeSupported({})).toBe(false);
  });
});
