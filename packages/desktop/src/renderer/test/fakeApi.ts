import { createServices, IN_MEMORY, type TaskBoard } from '@taskboard/core';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHandlers, dispatch, type IpcDeps } from '../../main/ipc.js';
import { createSettingsStore } from '../../main/settings.js';
import { ApiError, buildApi, type TaskBoardApi } from '../../shared/api.js';

export interface FakeApi {
  api: TaskBoardApi;
  board: TaskBoard;
  /** Simulates a write by another process (e.g. Claude via MCP) followed by the data-changed event. */
  external<T>(fn: (board: TaskBoard) => T): T;
  emitDataChanged(): void;
  calls: string[];
  exported: string | null;
}

/**
 * The real IPC handlers over an in-memory core, so UI tests exercise real domain rules.
 * Mutations emit data-changed like the main process does.
 */
export function createFakeApi(): FakeApi {
  const board = createServices(IN_MEMORY);
  const listeners = new Set<() => void>();
  const emitDataChanged = () => listeners.forEach((l) => l());
  const fake: FakeApi = {
    board,
    calls: [],
    exported: 'C:\\Users\\me\\Documents\\taskboard-export.json',
    emitDataChanged,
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
  };
  const handlers = createHandlers(deps);
  fake.api = buildApi(
    async (method, args) => {
      fake.calls.push(method);
      const result = await dispatch(deps, handlers, method, args);
      if (!result.ok) throw new ApiError(result.error);
      return result.value;
    },
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  );
  return fake;
}
