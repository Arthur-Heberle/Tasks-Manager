import { Menu, Tray, type NativeImage } from 'electron';

/** Windows calls it "Start with Windows"; Linux desktops call it starting at login. */
const AUTOSTART_LABEL = process.platform === 'win32' ? 'Start with Windows' : 'Start at login';

export interface TrayActions {
  isWindowVisible(): boolean;
  toggleWindow(): void;
  newTask(): void;
  isWidgetOn(): boolean;
  toggleWidget(): void;
  autoStart: { available: boolean; isEnabled(): boolean; setEnabled(on: boolean): void };
  /** The downloaded version waiting for a restart, or null. */
  update?(): string | null;
  installUpdate?(): void;
  quit(): void;
}

export interface AppTray {
  /** Rebuilds the menu (labels and checkmarks follow the current state). */
  refresh(): void;
  destroy(): void;
}

export function createTray(icon: NativeImage, actions: TrayActions): AppTray {
  const tray = new Tray(icon);
  tray.setToolTip('TaskBoard');
  tray.on('click', () => actions.toggleWindow());

  const refresh = () => {
    const update = actions.update?.() ?? null;
    tray.setContextMenu(
      Menu.buildFromTemplate([
        ...(update
          ? ([
              { label: `Restart to update to ${update}`, click: () => actions.installUpdate?.() },
              { type: 'separator' },
            ] as const)
          : []),
        { label: actions.isWindowVisible() ? 'Hide TaskBoard' : 'Show TaskBoard', click: () => actions.toggleWindow() },
        { label: 'New task', click: () => actions.newTask() },
        { type: 'separator' },
        { label: 'Widget', type: 'checkbox', checked: actions.isWidgetOn(), click: () => actions.toggleWidget() },
        {
          label: actions.autoStart.available ? AUTOSTART_LABEL : `${AUTOSTART_LABEL} (installed app only)`,
          type: 'checkbox',
          enabled: actions.autoStart.available,
          checked: actions.autoStart.isEnabled(),
          click: (item) => {
            actions.autoStart.setEnabled(item.checked);
            refresh();
          },
        },
        { type: 'separator' },
        { label: 'Quit', click: () => actions.quit() },
      ]),
    );
  };
  refresh();

  return { refresh, destroy: () => tray.destroy() };
}
