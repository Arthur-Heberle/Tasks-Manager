import { createServices, IN_MEMORY, type TaskBoard } from '@taskboard/core';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHandlers, dispatch, type IpcDeps } from '../../main/ipc.js';
import type { McpLocation } from '../../main/mcp-command.js';
import { SettingsError, createSettingsStore } from '../../main/settings.js';
import { ApiError, buildApi, type TaskBoardApi } from '../../shared/api.js';

export interface FakeApi {
  api: TaskBoardApi;
  board: TaskBoard;
  /** Simulates a write by another process (e.g. Claude via MCP) followed by the data-changed event. */
  external<T>(fn: (board: TaskBoard) => T): T;
  emitDataChanged(): void;
  /** Simulates main asking the renderer to open a task / start a new one. */
  emitOpenTask(id: string): void;
  emitNewTask(): void;
  /** Task ids passed to `app.openTask`, and hotkeys registered through `app.setHotkey`. */
  openedTasks: string[];
  registeredHotkeys: string[];
  /** Makes `app.setHotkey` fail as if another app owned the combo. */
  takenHotkeys: Set<string>;
  /** Every `app.pauseHotkey` call, in order. */
  hotkeyPauses: boolean[];
  calls: string[];
  exported: string | null;
  /** "Start at login" state behind `app.getAutoStart` / `app.setAutoStart`. */
  autoStart: { available: boolean; enabled: boolean };
  /** Number of `app.quit` calls. */
  quits: number;
  /** The installed app's MCP server behind `app.getMcpCommand`; null = dev run (unavailable). */
  mcp: McpLocation | null;
}

/**
 * The real IPC handlers over an in-memory core, so UI tests exercise real domain rules.
 * Mutations emit data-changed like the main process does.
 */
export function createFakeApi(): FakeApi {
  const board = createServices(IN_MEMORY);
  const listeners = new Set<() => void>();
  const emitDataChanged = () => listeners.forEach((l) => l());
  const openListeners = new Set<(id: string) => void>();
  const newListeners = new Set<() => void>();
  const fake: FakeApi = {
    board,
    calls: [],
    exported: 'C:\\Users\\me\\Documents\\taskboard-export.json',
    emitDataChanged,
    emitOpenTask: (id) => openListeners.forEach((l) => l(id)),
    emitNewTask: () => newListeners.forEach((l) => l()),
    openedTasks: [],
    registeredHotkeys: [],
    takenHotkeys: new Set(),
    hotkeyPauses: [],
    autoStart: { available: true, enabled: true },
    quits: 0,
    mcp: {
      kind: 'installed',
      exe: 'C:\\Users\\me\\AppData\\Local\\Programs\\taskboard\\TaskBoard.exe',
      script: 'C:\\Users\\me\\AppData\\Local\\Programs\\taskboard\\resources\\mcp\\mcp.mjs',
    },
    external(fn) {
      const value = fn(board);
      emitDataChanged();
      return value;
    },
    api: undefined as unknown as TaskBoardApi,
  };
  const deps: IpcDeps = {
    board,
    settings: createSettingsStore(join(mkdtempSync(join(tmpdir(), 'tb-ui-')), 'settings.json')),
    exportJson: async () => fake.exported,
    onMutation: () => queueMicrotask(emitDataChanged),
    openTask: (id) => fake.openedTasks.push(id),
    registerHotkey: (accelerator) => {
      if (fake.takenHotkeys.has(accelerator)) throw new SettingsError(`${accelerator} is already used`);
      fake.registeredHotkeys.push(accelerator);
    },
    pauseHotkey: (paused) => fake.hotkeyPauses.push(paused),
    autoStart: {
      get available() {
        return fake.autoStart.available;
      },
      isEnabled: () => fake.autoStart.available && fake.autoStart.enabled,
      setEnabled: (on) => {
        if (fake.autoStart.available) fake.autoStart.enabled = on;
      },
    },
    quit: () => {
      fake.quits++;
    },
    get mcp() {
      return fake.mcp ?? undefined;
    },
  };
  const handlers = createHandlers(deps);
  fake.api = buildApi(
    async (method, args) => {
      fake.calls.push(method);
      const result = await dispatch(deps, handlers, method, args);
      if (!result.ok) throw new ApiError(result.error);
      return result.value;
    },
    {
      onDataChanged: (cb) => {
        listeners.add(cb);
        return () => listeners.delete(cb);
      },
      onOpenTask: (cb) => {
        openListeners.add(cb);
        return () => openListeners.delete(cb);
      },
      onNewTask: (cb) => {
        newListeners.add(cb);
        return () => newListeners.delete(cb);
      },
    },
  );
  return fake;
}
