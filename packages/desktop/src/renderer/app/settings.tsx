import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { DEFAULT_SETTINGS, type Settings, type TaskBoardApi } from '../../shared/api.js';

interface SettingsContextValue {
  settings: Settings;
  loaded: boolean;
  update(patch: Partial<Settings>): Promise<void>;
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

  return <SettingsContext.Provider value={{ settings, loaded, update }}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings() must be used inside <SettingsProvider>');
  return ctx;
}
