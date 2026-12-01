import { Menu, Tray, type NativeImage } from 'electron';

export interface TrayActions {
  isWindowVisible(): boolean;
  toggleWindow(): void;
  newTask(): void;
  isWidgetOn(): boolean;
  toggleWidget(): void;
  autoStart: { available: boolean; isEnabled(): boolean; setEnabled(on: boolean): void };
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
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: actions.isWindowVisible() ? 'Hide TaskBoard' : 'Show TaskBoard', click: () => actions.toggleWindow() },
        { label: 'New task', click: () => actions.newTask() },
        { type: 'separator' },
        { label: 'Widget', type: 'checkbox', checked: actions.isWidgetOn(), click: () => actions.toggleWidget() },
        {
          label: actions.autoStart.available ? 'Start with Windows' : 'Start with Windows (installed app only)',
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
