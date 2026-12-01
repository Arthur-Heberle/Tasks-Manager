import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createUpdater, type UpdaterBackend } from './updater.js';

type Listener = (arg?: unknown) => void;

function fakeBackend() {
  const listeners = new Map<string, Listener>();
  const backend = {
    autoDownload: false,
    autoInstallOnAppQuit: true,
    checks: 0,
    installs: [] as [boolean | undefined, boolean | undefined][],
    fail: null as Error | null,
    async checkForUpdates() {
      backend.checks++;
      if (backend.fail) throw backend.fail;
      return null;
    },
    quitAndInstall(silent?: boolean, runAfter?: boolean) {
      backend.installs.push([silent, runAfter]);
    },
    on(event: string, listener: Listener) {
      listeners.set(event, listener);
      return backend;
    },
    emit(event: string, arg?: unknown) {
      listeners.get(event)?.(arg);
    },
  };
  return backend;
}

describe('in-app updater', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('is disabled outside the installed app and never touches the backend', async () => {
    const backend = vi.fn();
    const u = createUpdater({
      enabled: false,
      currentVersion: '1.1.0',
      backend,
      onReady: () => {},
      beforeInstall: () => {},
    });
    expect(await u.check()).toEqual({ state: 'disabled', currentVersion: '1.1.0' });
    u.install();
    expect(backend).not.toHaveBeenCalled();
  });

  it('downloads in the background but never installs on quit; checks after start and periodically', async () => {
    const b = fakeBackend();
    const u = createUpdater({
      enabled: true,
      currentVersion: '1.1.0',
      backend: () => b as unknown as UpdaterBackend,
      onReady: () => {},
      beforeInstall: () => {},
      intervalMs: 1000 * 60,
    });
    expect([b.autoDownload, b.autoInstallOnAppQuit]).toEqual([true, false]);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(b.checks).toBe(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(b.checks).toBeGreaterThanOrEqual(2);
    u.stop();
  });

  it('goes checking → downloading → ready, asks once, and installs only when ready and asked', async () => {
    const b = fakeBackend();
    const onReady = vi.fn();
    const beforeInstall = vi.fn();
    const u = createUpdater({
      enabled: true,
      currentVersion: '1.1.0',
      backend: () => b as unknown as UpdaterBackend,
      onReady,
      beforeInstall,
    });
    u.install();
    expect(b.installs).toEqual([]);

    b.emit('checking-for-update');
    expect(u.status().state).toBe('checking');
    b.emit('update-available', { version: '1.2.0' });
    b.emit('download-progress', { percent: 41.6 });
    expect(u.status()).toMatchObject({ state: 'downloading', availableVersion: '1.2.0', percent: 42 });
    b.emit('update-downloaded', { version: '1.2.0' });
    b.emit('update-downloaded', { version: '1.2.0' });
    expect(u.status()).toMatchObject({ state: 'ready', availableVersion: '1.2.0', currentVersion: '1.1.0' });
    expect(onReady).toHaveBeenCalledTimes(1);

    // A later check doesn't lose the ready state.
    b.emit('checking-for-update');
    b.emit('update-not-available');
    expect(u.status().state).toBe('ready');

    u.install();
    expect(beforeInstall).toHaveBeenCalledTimes(1);
    expect(b.installs).toEqual([[true, true]]);
    u.stop();
  });

  it('reports "up to date", and errors (offline) without throwing', async () => {
    const b = fakeBackend();
    const u = createUpdater({
      enabled: true,
      currentVersion: '1.1.0',
      backend: () => b as unknown as UpdaterBackend,
      onReady: () => {},
      beforeInstall: () => {},
    });
    b.emit('update-not-available');
    expect(u.status().state).toBe('up-to-date');
    b.fail = new Error('net::ERR_INTERNET_DISCONNECTED');
    expect(await u.check()).toMatchObject({ state: 'error', error: 'net::ERR_INTERNET_DISCONNECTED' });
    u.stop();
  });
});
