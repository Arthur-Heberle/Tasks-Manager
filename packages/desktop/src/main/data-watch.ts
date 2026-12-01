export interface DataWatch {
  /** Emit now. Used after this process's own writes, which don't change data_version. */
  notify(): void;
  stop(): void;
}

/**
 * Polls `getVersion` (SQLite `PRAGMA data_version`) and calls `emit` when another process,
 * for example the MCP server, committed a write.
 */
export function startDataWatch(getVersion: () => number, emit: () => void, intervalMs = 2000): DataWatch {
  let last = getVersion();
  const timer = setInterval(() => {
    let version: number;
    try {
      version = getVersion();
    } catch {
      return;
    }
    if (version !== last) {
      last = version;
      emit();
    }
  }, intervalMs);
  timer.unref?.();
  return {
    notify: emit,
    stop: () => clearInterval(timer),
  };
}
