import { contextBridge, ipcRenderer } from 'electron';
import {
  API_METHODS,
  IPC_CALL,
  IPC_DATA_CHANGED,
  IPC_NEW_TASK,
  IPC_OPEN_TASK,
  type CallResult,
  type TaskBoardBridge,
} from '../shared/api.js';

/**
 * A main → renderer event that may arrive before React subscribes (the main window is re-created
 * on show, and main sends right after the page loads). The latest event is kept until someone listens.
 */
function bufferedEvent<T extends unknown[]>(channel: string) {
  const listeners = new Set<(...args: T) => void>();
  let pending: T | null = null;
  ipcRenderer.on(channel, (_event, ...args) => {
    if (listeners.size === 0) pending = args as T;
    else for (const l of listeners) l(...(args as T));
  });
  return (callback: (...args: T) => void) => {
    listeners.add(callback);
    if (pending) {
      const args = pending;
      pending = null;
      queueMicrotask(() => callback(...args));
    }
    return () => {
      listeners.delete(callback);
    };
  };
}

const bridge: TaskBoardBridge = {
  call(method, args) {
    if (!API_METHODS.includes(method)) {
      return Promise.resolve({ ok: false, error: { name: 'ValidationError', message: `Unknown method: ${method}` } });
    }
    return ipcRenderer.invoke(IPC_CALL, method, args) as Promise<CallResult>;
  },
  onDataChanged(callback) {
    const listener = () => callback();
    ipcRenderer.on(IPC_DATA_CHANGED, listener);
    return () => {
      ipcRenderer.off(IPC_DATA_CHANGED, listener);
    };
  },
  onOpenTask: bufferedEvent<[string]>(IPC_OPEN_TASK),
  onNewTask: bufferedEvent<[]>(IPC_NEW_TASK),
};

contextBridge.exposeInMainWorld('taskboard', bridge);
