import { contextBridge, ipcRenderer } from 'electron';
import { API_METHODS, IPC_CALL, IPC_DATA_CHANGED, type CallResult, type TaskBoardBridge } from '../shared/api.js';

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
};

contextBridge.exposeInMainWorld('taskboard', bridge);
