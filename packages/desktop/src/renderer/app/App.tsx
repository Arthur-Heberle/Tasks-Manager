import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { TaskBoardApi } from '../../shared/api.js';
import { VIEWS, findView } from '../views/registry.js';
import { DetailDrawer } from '../views/shared/DetailDrawer.js';
import { ConfirmProvider } from '../views/shared/Dialog.js';
import { Icon } from '../views/shared/Icon.js';
import { isTyping } from '../views/shared/keyboard.js';
import type { ViewDefinition } from '../views/types.js';
import { TaskDataProvider, useTaskData } from '../views/useTaskData.js';
import { ViewStateProvider, useViewState } from '../views/viewState.js';
import { SettingsPopover } from './SettingsPopover.js';
import { SettingsProvider, useSettings } from './settings.js';
import { t } from './strings.js';
import { ToastProvider, useToast } from './toast.js';

export function App({ api, views = VIEWS }: { api: TaskBoardApi; views?: readonly ViewDefinition[] }) {
  return (
    <ToastProvider>
      <Providers api={api} views={views} />
    </ToastProvider>
  );
}

function Providers({ api, views }: { api: TaskBoardApi; views: readonly ViewDefinition[] }) {
  const showToast = useToast();
  const onError = useCallback((e: Error) => showToast({ message: e.message, tone: 'error' }), [showToast]);
  return (
    <SettingsProvider api={api} onError={onError}>
      <TaskDataProvider api={api} onError={onError}>
        <ConfirmProvider>
          <ViewStateProvider>
            <Shell api={api} views={views} />
          </ViewStateProvider>
        </ConfirmProvider>
      </TaskDataProvider>
    </SettingsProvider>
  );
}

function Shell({ api, views }: { api: TaskBoardApi; views: readonly ViewDefinition[] }) {
  const showToast = useToast();
  const { settings, loaded, update } = useSettings();
  const { status, error, actions, categories } = useTaskData();
  const { filters, setSearch, openTaskId, openTask, closeTask, setCategories, requestQuickAdd } = useViewState();
  const view = findView(settings.lastView, views);
  const View = view.component;
  const searchRef = useRef<HTMLInputElement>(null);
  const [settingsAnchor, setSettingsAnchor] = useState<HTMLElement | null>(null);

  // Ctrl+F or "/" focuses search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = isTyping(e.target);
      if ((e.ctrlKey && e.key.toLowerCase() === 'f') || (!typing && e.key === '/')) {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const select = (id: string) => void update({ lastView: id });

  // Switching views closes the task drawer (it belongs to the view it was opened from).
  const shownView = useRef(view.id);
  useEffect(() => {
    if (shownView.current === view.id) return;
    shownView.current = view.id;
    closeTask();
  }, [view.id, closeTask]);

  // The category filter is saved, so it survives the window being re-created (low-RAM tray mode).
  // Layout effect: applied before the first paint of the view, so the board never flashes unfiltered.
  const filterRestored = useRef(false);
  useLayoutEffect(() => {
    if (filterRestored.current || !loaded || status !== 'ready') return;
    filterRestored.current = true;
    const known = new Set(categories.map((c) => c.id));
    setCategories(settings.categoryFilter.filter((id) => known.has(id)));
  }, [loaded, status, categories, settings.categoryFilter, setCategories]);
  const filterKey = [...filters.categoryIds].join(',');
  useEffect(() => {
    if (!filterRestored.current || filterKey === settings.categoryFilter.join(',')) return;
    void update({ categoryFilter: filterKey ? filterKey.split(',') : [] });
  }, [filterKey]); // only the user changing the chips

  // Main process: open a task (notification / widget click) or start a new one (tray).
  const boardViewId = views.some((v) => v.id === 'board') ? 'board' : undefined;
  useEffect(() => api.onOpenTask((id) => openTask(id)), [api, openTask]);
  useEffect(
    () =>
      api.onNewTask(() => {
        if (boardViewId && settings.lastView !== boardViewId) void update({ lastView: boardViewId });
        requestQuickAdd();
      }),
    [api, boardViewId, settings.lastView, update, requestQuickAdd],
  );

  const switcher = (
    <nav className={`switcher switcher--${settings.switcher}`} aria-label="Views">
      {views.map((v) => (
        <button
          key={v.id}
          className="switcher__item"
          aria-current={v.id === view.id ? 'page' : undefined}
          title={v.name}
          onClick={() => select(v.id)}
        >
          <Icon name={v.icon} size={settings.switcher === 'sidebar' ? 20 : 16} />
          <span className="switcher__label">{v.name}</span>
        </button>
      ))}
    </nav>
  );

  return (
    <div className={`app app--${settings.switcher}${openTaskId ? ' app--drawer' : ''}`}>
      {settings.switcher === 'sidebar' && switcher}
      <div className="app__main">
        <header className="header">
          {settings.switcher === 'tabs' ? switcher : <h1 className="header__title">{view.name}</h1>}
          <div className="header__tools">
            <label className="search">
              <Icon name="search" />
              <input
                ref={searchRef}
                type="search"
                placeholder={t.search}
                aria-label={t.search}
                value={filters.search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setSearch('');
                    (e.target as HTMLElement).blur();
                  }
                }}
              />
            </label>
            <button
              className="icon-btn"
              aria-label={t.export}
              title={t.export}
              onClick={async () => {
                try {
                  const path = await api.app.exportJson();
                  if (path) showToast({ message: t.exported(path) });
                } catch (e) {
                  showToast({ message: (e as Error).message, tone: 'error' });
                }
              }}
            >
              <Icon name="export" />
            </button>
            <button
              className="icon-btn"
              aria-label={t.settings.title}
              title={t.settings.title}
              onClick={(e) => setSettingsAnchor(settingsAnchor ? null : e.currentTarget)}
            >
              <Icon name="sliders" />
            </button>
          </div>
        </header>
        <main className="content">
          {status === 'loading' || !loaded ? (
            <p className="state">{t.loading}</p>
          ) : status === 'error' ? (
            <div className="state">
              <p>{t.loadFailed(error ?? '')}</p>
              <button className="btn" onClick={() => void actions.refresh()}>
                {t.retry}
              </button>
            </div>
          ) : (
            <View />
          )}
        </main>
      </div>
      <DetailDrawer />
      {settingsAnchor && <SettingsPopover anchor={settingsAnchor} onClose={() => setSettingsAnchor(null)} />}
    </div>
  );
}
