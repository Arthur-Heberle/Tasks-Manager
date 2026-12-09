import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { DEFAULT_SETTINGS, type Settings, type TaskBoardApi } from '../../shared/api.js';

type UpdatesApi = TaskBoardApi['app'];

interface SettingsContextValue {
  settings: Settings;
  loaded: boolean;
  update(patch: Partial<Settings>): Promise<void>;
  /** Registers a new global hotkey. Rejects if it is invalid or taken (the old one stays). */
  setHotkey(accelerator: string): Promise<void>;
  /** Pauses the global hotkey while a new one is recorded (`false` resumes it). */
  pauseHotkey(paused: boolean): Promise<void>;
  /** In-app updates (status, check now, restart to update). */
  updates: Pick<UpdatesApi, 'getUpdateStatus' | 'checkForUpdates' | 'installUpdate'>;
  /** Widget on/off, start at login and Quit (the tray's options, for desktops without a tray). */
  shell: Pick<UpdatesApi, 'getSettings' | 'toggleWidget' | 'getAutoStart' | 'setAutoStart' | 'quit' | 'getMcpCommand'>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({
  api,
  onError,
  children,
}: {
  api: TaskBoardApi;
  onError?: (e: Error) => void;
  children: ReactNode;
}) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    api.app.getSettings().then(
      (s) => {
        if (!alive) return;
        setSettings(s);
        setLoaded(true);
      },
      (e: Error) => {
        onError?.(e);
        setLoaded(true);
      },
    );
    return () => {
      alive = false;
    };
  }, [api]);

  const update = useCallback(
    async (patch: Partial<Settings>) => {
      setSettings((s) => ({ ...s, ...patch }));
      try {
        setSettings(await api.app.setSettings(patch));
      } catch (e) {
        onError?.(e as Error);
        setSettings(await api.app.getSettings());
      }
    },
    [api, onError],
  );

  const setHotkey = useCallback(
    async (accelerator: string) => {
      setSettings(await api.app.setHotkey(accelerator));
    },
    [api],
  );

  const pauseHotkey = useCallback(
    async (paused: boolean) => {
      try {
        await api.app.pauseHotkey(paused);
      } catch (e) {
        onError?.(e as Error);
      }
    },
    [api, onError],
  );

  return (
    <SettingsContext.Provider value={{ settings, loaded, update, setHotkey, pauseHotkey, updates: api.app, shell: api.app }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings() must be used inside <SettingsProvider>');
  return ctx;
}
