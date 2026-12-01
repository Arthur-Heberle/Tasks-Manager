import { ApiError, buildApi, type TaskBoardApi, type TaskBoardBridge } from '../shared/api.js';

declare global {
  interface Window {
    /** Raw transport exposed by the preload. */
    taskboard: TaskBoardBridge;
    /** Typed API (the desktop-shell IPC contract). */
    api: TaskBoardApi;
  }
}

/** Wraps a bridge into the typed API. Failed calls reject with an `ApiError` (name, code, message). */
export function createApi(bridge: TaskBoardBridge): TaskBoardApi {
  return buildApi(async (method, args) => {
    const result = await bridge.call(method, args);
    if (!result.ok) throw new ApiError(result.error);
    return result.value;
  }, {
    onDataChanged: bridge.onDataChanged,
    onOpenTask: bridge.onOpenTask,
    onNewTask: bridge.onNewTask,
  });
}

export function installApi(): TaskBoardApi {
  window.api = createApi(window.taskboard);
  return window.api;
}
