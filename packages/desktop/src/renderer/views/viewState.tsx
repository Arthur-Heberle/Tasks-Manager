import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { TaskFilters } from './shared/filters.js';

/** UI state shared by all views: filters and which task the detail drawer shows. */
export interface ViewState {
  filters: TaskFilters;
  toggleCategory(id: string): void;
  clearCategories(): void;
  setSearch(search: string): void;
  openTaskId: string | null;
  openTask(id: string): void;
  closeTask(): void;
}

const ViewStateContext = createContext<ViewState | null>(null);

export function ViewStateProvider({ children }: { children: ReactNode }) {
  const [categoryIds, setCategoryIds] = useState<ReadonlySet<string>>(new Set());
  const [search, setSearch] = useState('');
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);

  const toggleCategory = useCallback((id: string) => {
    setCategoryIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const clearCategories = useCallback(() => setCategoryIds(new Set()), []);
  const openTask = useCallback((id: string) => setOpenTaskId(id), []);
  const closeTask = useCallback(() => setOpenTaskId(null), []);

  const value = useMemo<ViewState>(
    () => ({
      filters: { categoryIds, search },
      toggleCategory,
      clearCategories,
      setSearch,
      openTaskId,
      openTask,
      closeTask,
    }),
    [categoryIds, search, toggleCategory, clearCategories, openTaskId, openTask, closeTask],
  );
  return <ViewStateContext.Provider value={value}>{children}</ViewStateContext.Provider>;
}

export function useViewState(): ViewState {
  const ctx = useContext(ViewStateContext);
  if (!ctx) throw new Error('useViewState() must be used inside <ViewStateProvider>');
  return ctx;
}
