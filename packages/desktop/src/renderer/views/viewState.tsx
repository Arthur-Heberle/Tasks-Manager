import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { TaskFilters } from './shared/filters.js';

/** UI state shared by all views: filters and which task the detail drawer shows. */
export interface ViewState {
  filters: TaskFilters;
  toggleCategory(id: string): void;
  clearCategories(): void;
  /** Replaces the selected categories (e.g. restoring the saved filter). */
  setCategories(ids: readonly string[]): void;
  setSearch(search: string): void;
  openTaskId: string | null;
  openTask(id: string): void;
  closeTask(): void;
  /** Set when quick-add should take focus (tray "New task"); the quick-add input consumes it. */
  quickAddRequested: boolean;
  requestQuickAdd(): void;
  consumeQuickAdd(): void;
}

const ViewStateContext = createContext<ViewState | null>(null);

export function ViewStateProvider({ children }: { children: ReactNode }) {
  const [categoryIds, setCategoryIds] = useState<ReadonlySet<string>>(new Set());
  const [search, setSearch] = useState('');
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [quickAddRequested, setQuickAddRequested] = useState(false);

  const toggleCategory = useCallback((id: string) => {
    setCategoryIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const clearCategories = useCallback(() => setCategoryIds(new Set()), []);
  const setCategories = useCallback((ids: readonly string[]) => setCategoryIds(new Set(ids)), []);
  const requestQuickAdd = useCallback(() => setQuickAddRequested(true), []);
  const consumeQuickAdd = useCallback(() => setQuickAddRequested(false), []);
  const openTask = useCallback((id: string) => setOpenTaskId(id), []);
  const closeTask = useCallback(() => setOpenTaskId(null), []);

  const value = useMemo<ViewState>(
    () => ({
      filters: { categoryIds, search },
      toggleCategory,
      clearCategories,
      setCategories,
      setSearch,
      openTaskId,
      openTask,
      closeTask,
      quickAddRequested,
      requestQuickAdd,
      consumeQuickAdd,
    }),
    [
      categoryIds,
      search,
      toggleCategory,
      clearCategories,
      setCategories,
      openTaskId,
      openTask,
      closeTask,
      quickAddRequested,
      requestQuickAdd,
      consumeQuickAdd,
    ],
  );
  return <ViewStateContext.Provider value={value}>{children}</ViewStateContext.Provider>;
}

export function useViewState(): ViewState {
  const ctx = useContext(ViewStateContext);
  if (!ctx) throw new Error('useViewState() must be used inside <ViewStateProvider>');
  return ctx;
}
