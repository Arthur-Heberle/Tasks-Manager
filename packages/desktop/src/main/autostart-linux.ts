import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { LoginItems } from './autostart.js';

/** `$XDG_CONFIG_HOME/autostart/taskboard.desktop` (default `~/.config/autostart`). */
export function autostartFilePath(env: NodeJS.ProcessEnv = process.env, home: string = homedir()): string {
  return join(env.XDG_CONFIG_HOME || join(home, '.config'), 'autostart', 'taskboard.desktop');
}

/**
 * Quotes an `Exec` argument per the Desktop Entry spec: `"`, `` ` ``, `$` and `\` get a backslash inside
 * the quotes, then every backslash is doubled again (string-value escaping), and `%` becomes `%%`.
 */
export function quoteExecArg(arg: string): string {
  const quoted = arg.replace(/[\\"`$]/g, (c) => `\\${c}`);
  return `"${quoted.replace(/\\/g, '\\\\').replace(/%/g, '%%')}"`;
}

/**
 * Linux login items. Electron's `setLoginItemSettings` only works on Windows and macOS, so this writes or
 * removes an XDG autostart entry (read at login by GNOME, Cinnamon, KDE, XFCE…). `exe` is the program to
 * start: `$APPIMAGE` for an AppImage (the mounted path changes on every run), otherwise the executable.
 */
export function createLinuxLoginItems(exe: string, file: string = autostartFilePath()): LoginItems {
  return {
    getLoginItemSettings() {
      if (!existsSync(file)) return { openAtLogin: false };
      // A user can disable an entry from their desktop's startup settings without deleting it.
      const text = readFileSync(file, 'utf8');
      return { openAtLogin: !/^Hidden\s*=\s*true\s*$/m.test(text) && !/^X-GNOME-Autostart-enabled\s*=\s*false\s*$/m.test(text) };
    },
    setLoginItemSettings({ openAtLogin, args }) {
      if (!openAtLogin) {
        rmSync(file, { force: true });
        return;
      }
      const exec = [exe, ...args].map(quoteExecArg).join(' ');
      mkdirSync(join(file, '..'), { recursive: true });
      writeFileSync(
        file,
        [
          '[Desktop Entry]',
          'Type=Application',
          'Name=TaskBoard',
          'Comment=Kanban board for your tasks',
          `Exec=${exec}`,
          'Icon=taskboard',
          'Terminal=false',
          'X-GNOME-Autostart-enabled=true',
          '',
        ].join('\n'),
        'utf8',
      );
    },
  };
}
