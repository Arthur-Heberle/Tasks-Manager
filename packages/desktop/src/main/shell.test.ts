import { createServices, IN_MEMORY, type TaskBoard } from '@taskboard/core';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, DEFAULT_SETTINGS, buildApi } from '../shared/api.js';
import { formatAccelerator, isValidAccelerator } from '../shared/hotkey.js';
import { HIDDEN_ARG, createAutoStart, type LoginItems } from './autostart.js';
import { createHotkey, type ShortcutRegistry } from './hotkey.js';
import { createHandlers, dispatch, type IpcDeps } from './ipc.js';
import { createSettingsStore } from './settings.js';
import { createWindowStateStore, defaultWidgetBounds, parseWindowState, visibleBounds } from './window-state.js';

let dir: string;
let board: TaskBoard;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'taskboard-shell-'));
  board = createServices(IN_MEMORY);
});

afterEach(() => {
  board.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('accelerators', () => {
  it('accepts modifier + key combos and rejects the rest', () => {
    for (const ok of ['Control+Alt+Space', 'Alt+T', 'Super+Shift+F12', 'Control+Shift+/', 'Control+Plus']) {
      expect(isValidAccelerator(ok), ok).toBe(true);
    }
    for (const bad of ['Space', 'Shift+A', 'Control+Alt', 'Control+Control+A', 'Ctrl+A', 'Control+Foo', 'Control+F25', '', 42]) {
      expect(isValidAccelerator(bad), String(bad)).toBe(false);
    }
  });

  it('formats for display', () => {
    expect(formatAccelerator('Control+Alt+Space')).toBe('Ctrl+Alt+Space');
    expect(formatAccelerator('Super+Shift+K')).toBe('Win+Shift+K');
  });
});

describe('settings (session 3 keys)', () => {
  it('validates and persists hotkey, widget and filter settings', () => {
    const file = join(dir, 'settings.json');
    const store = createSettingsStore(file);
    expect(store.get()).toMatchObject({
      hotkey: 'Control+Alt+Space',
      widgetEnabled: false,
      widgetShowDone: false,
      widgetOpacity: 1,
      categoryFilter: [],
    });
    store.set({ hotkey: 'Alt+K', widgetEnabled: true, widgetOpacity: 0.6, categoryFilter: ['a', 'b', 'a'] });
    expect(createSettingsStore(file).get()).toMatchObject({
      hotkey: 'Alt+K',
      widgetEnabled: true,
      widgetOpacity: 0.6,
      categoryFilter: ['a', 'b'],
    });
    expect(() => store.set({ hotkey: 'K' })).toThrow(/Invalid value/);
    expect(() => store.set({ widgetOpacity: 0.2 })).toThrow(/Invalid value/);
    expect(() => store.set({ widgetShowDone: 'yes' as never })).toThrow(/Invalid value/);
    expect(() => store.set({ categoryFilter: [''] })).toThrow(/Invalid value/);
  });

  it('widgetMode defaults to on-desktop and only accepts the two modes', () => {
    const file = join(dir, 'settings.json');
    const store = createSettingsStore(file);
    expect(store.get().widgetMode).toBe('on-desktop');
    store.set({ widgetMode: 'always-on-top' });
    expect(createSettingsStore(file).get().widgetMode).toBe('always-on-top');
    expect(() => store.set({ widgetMode: 'floating' as never })).toThrow(/Invalid value/);
  });

  it('drops invalid values found in the file', () => {
    const file = join(dir, 'settings.json');
    writeFileSync(file, JSON.stringify({ hotkey: 'Shift+A', widgetOpacity: 5, categoryFilter: 'x' }));
    expect(createSettingsStore(file).get()).toEqual(DEFAULT_SETTINGS);
  });
});

describe('widget default position', () => {
  const area = { x: 48, y: 0, width: 1232, height: 720 }; // taskbar on the left
  it('is top-right when always on top and bottom-right on the desktop', () => {
    expect(defaultWidgetBounds(area, 'always-on-top')).toEqual({ x: 984, y: 16, width: 280, height: 360 });
    expect(defaultWidgetBounds(area, 'on-desktop')).toEqual({ x: 984, y: 344, width: 280, height: 360 });
  });
});

describe('window state', () => {
  it('round-trips through the file and ignores broken entries', () => {
    const file = join(dir, 'window-state.json');
    const store = createWindowStateStore(file);
    expect(store.get()).toEqual({ closeHintShown: false, autoStartInitialized: false });
    store.update({ main: { x: 10.4, y: 20, width: 900, height: 700, maximized: true }, closeHintShown: true });
    store.update({ widget: { x: 1, y: 2, width: 280, height: 360 } });
    expect(createWindowStateStore(file).get()).toEqual({
      main: { x: 10, y: 20, width: 900, height: 700, maximized: true },
      widget: { x: 1, y: 2, width: 280, height: 360 },
      closeHintShown: true,
      autoStartInitialized: false,
    });
    expect(parseWindowState({ main: { x: 0, y: 0, width: -1, height: 5 }, widget: 'no' })).toEqual({
      closeHintShown: false,
      autoStartInitialized: false,
    });
    writeFileSync(file, '{not json');
    expect(createWindowStateStore(file).get().closeHintShown).toBe(false);
  });

  it('only restores bounds that are still on a screen', () => {
    const screens = [{ x: 0, y: 0, width: 1920, height: 1040 }];
    const onScreen = { x: 100, y: 100, width: 800, height: 600 };
    expect(visibleBounds(onScreen, screens)).toBe(onScreen);
    expect(visibleBounds({ x: 2500, y: 100, width: 800, height: 600 }, screens)).toBeNull();
    expect(visibleBounds({ x: 1900, y: 100, width: 800, height: 600 }, screens)).toBeNull(); // 20px visible
    expect(visibleBounds({ x: 100, y: -300, width: 800, height: 600 }, screens)).toBeNull(); // title bar off-screen
    expect(visibleBounds(undefined, screens)).toBeNull();
  });
});

describe('hotkey', () => {
  function registry(taken: string[] = []) {
    const active = new Map<string, () => void>();
    const reg: ShortcutRegistry = {
      register: (a, cb) => {
        if (taken.includes(a) || active.has(a)) return false;
        active.set(a, cb);
        return true;
      },
      unregister: (a) => void active.delete(a),
    };
    return { reg, active };
  }

  it('registers the new combo before releasing the old one', () => {
    const { reg, active } = registry(['Alt+X']);
    const onPress = vi.fn();
    const hotkey = createHotkey(reg, onPress);
    hotkey.set('Control+Alt+Space');
    expect([...active.keys()]).toEqual(['Control+Alt+Space']);
    active.get('Control+Alt+Space')!();
    expect(onPress).toHaveBeenCalledTimes(1);

    expect(() => hotkey.set('Alt+X')).toThrow(/already used/);
    expect(hotkey.current).toBe('Control+Alt+Space');
    expect([...active.keys()]).toEqual(['Control+Alt+Space']);

    hotkey.set('Alt+K');
    expect([...active.keys()]).toEqual(['Alt+K']);
    hotkey.set('Alt+K'); // same combo: no-op, not "already used"
    hotkey.dispose();
    expect(active.size).toBe(0);
  });

  it('pause frees the combo so it can be recorded; resume registers the (new) combo', () => {
    const { reg, active } = registry();
    const hotkey = createHotkey(reg, () => {});
    hotkey.set('Control+Alt+Space');
    hotkey.pause();
    expect(hotkey.paused).toBe(true);
    expect(active.size).toBe(0);
    expect(hotkey.current).toBe('Control+Alt+Space');

    // Saving while paused only checks the combo is free.
    hotkey.set('Alt+K');
    expect(active.size).toBe(0);
    expect(hotkey.resume()).toBe(true);
    expect([...active.keys()]).toEqual(['Alt+K']);
    expect(hotkey.resume()).toBe(true); // not paused: no-op

    // Pause, then resume without a change, restores the old combo.
    hotkey.pause();
    hotkey.resume();
    expect([...active.keys()]).toEqual(['Alt+K']);
    hotkey.pause();
    hotkey.dispose();
    expect(active.size).toBe(0);
  });

  it('resume reports a combo another app took meanwhile', () => {
    const taken: string[] = [];
    const { reg } = registry(taken);
    const hotkey = createHotkey(reg, () => {});
    hotkey.set('Alt+K');
    hotkey.pause();
    taken.push('Alt+K');
    expect(hotkey.resume()).toBe(false);
    expect(hotkey.paused).toBe(false);
  });

  it('trySet reports failure instead of throwing', () => {
    const hotkey = createHotkey(registry(['Alt+X']).reg, () => {});
    expect(hotkey.trySet('Alt+X')).toBe(false);
    expect(hotkey.current).toBeNull();
  });
});

describe('start with Windows', () => {
  function loginItems() {
    let openAtLogin = false;
    const calls: unknown[] = [];
    const items: LoginItems = {
      getLoginItemSettings: () => ({ openAtLogin }),
      setLoginItemSettings: (s) => {
        calls.push(s);
        openAtLogin = s.openAtLogin;
      },
    };
    return { items, calls };
  }

  it('is turned on once, on the first run of the installed app, with --hidden', () => {
    const state = createWindowStateStore(join(dir, 'ws.json'));
    const { items, calls } = loginItems();
    const auto = createAutoStart(items, state, true);
    expect(calls).toEqual([{ openAtLogin: true, args: [HIDDEN_ARG] }]);
    expect(auto.isEnabled()).toBe(true);
    auto.setEnabled(false);
    // Second launch: the user's choice is kept.
    const again = createAutoStart(items, createWindowStateStore(join(dir, 'ws.json')), true);
    expect(again.isEnabled()).toBe(false);
    expect(calls).toHaveLength(2);
  });

  it('never touches login items in dev / test runs', () => {
    const { items, calls } = loginItems();
    const auto = createAutoStart(items, createWindowStateStore(join(dir, 'ws.json')), false);
    auto.setEnabled(true);
    expect(auto.isEnabled()).toBe(false);
    expect(calls).toEqual([]);
  });
});

describe('ipc (session 3 methods)', () => {
  function setup(taken: string[] = []) {
    const registered: string[] = [];
    const deps: IpcDeps = {
      board,
      settings: createSettingsStore(join(dir, 'settings.json')),
      exportJson: async () => null,
      onMutation: vi.fn(),
      onSettingsChanged: vi.fn(),
      openTask: vi.fn(),
      registerHotkey: (a) => {
        if (taken.includes(a)) throw new Error(`${a} is already used`);
        registered.push(a);
      },
      pauseHotkey: vi.fn(),
    };
    const handlers = createHandlers(deps);
    const api = buildApi(
      async (method, args) => {
        const r = await dispatch(deps, handlers, method, args);
        if (!r.ok) throw new ApiError(r.error);
        return r.value;
      },
      { onDataChanged: () => () => {}, onOpenTask: () => () => {}, onNewTask: () => () => {} },
    );
    return { api, deps, registered };
  }

  it('toggleWidget flips widgetEnabled and reports it', async () => {
    const { api, deps } = setup();
    expect(await api.app.toggleWidget()).toBe(true);
    expect(deps.settings.get().widgetEnabled).toBe(true);
    expect(deps.onSettingsChanged).toHaveBeenLastCalledWith(
      expect.objectContaining({ widgetEnabled: true }),
      expect.objectContaining({ widgetEnabled: false }),
    );
    expect(await api.app.toggleWidget()).toBe(false);
  });

  it('openTask forwards the id', async () => {
    const { api, deps } = setup();
    await api.app.openTask('abc');
    expect(deps.openTask).toHaveBeenCalledWith('abc');
    await expect(api.app.openTask('')).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('setHotkey registers then saves; failures keep the old hotkey', async () => {
    const { api, deps, registered } = setup(['Alt+X']);
    const next = await api.app.setHotkey('Alt+K');
    expect(next.hotkey).toBe('Alt+K');
    expect(registered).toEqual(['Alt+K']);
    expect(JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8')).hotkey).toBe('Alt+K');

    await expect(api.app.setHotkey('Alt+X')).rejects.toThrow(/already used/);
    await expect(api.app.setHotkey('K')).rejects.toMatchObject({ code: 'VALIDATION' });
    expect(deps.settings.get().hotkey).toBe('Alt+K');
  });

  it('pauseHotkey forwards a boolean only', async () => {
    const { api, deps } = setup();
    await api.app.pauseHotkey(true);
    await api.app.pauseHotkey(false);
    expect(deps.pauseHotkey).toHaveBeenNthCalledWith(1, true);
    expect(deps.pauseHotkey).toHaveBeenNthCalledWith(2, false);
    await expect(api.app.pauseHotkey('yes' as unknown as boolean)).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('setSettings refuses the hotkey (it must be registered first)', async () => {
    const { api } = setup();
    await expect(api.app.setSettings({ hotkey: 'Alt+K' })).rejects.toMatchObject({ code: 'VALIDATION' });
  });
});
