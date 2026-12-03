import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  WIDGET_MODES,
  WIDGET_OPACITY_MIN,
  type Settings,
  type Task,
  type TaskBoardApi,
} from '../../shared/api.js';
import { t } from '../app/strings.js';
import { Checkbox } from '../views/shared/Checkbox.js';
import { formatDay, isOverdue } from '../views/shared/dates.js';
import { Icon } from '../views/shared/Icon.js';
import { Popover } from '../views/shared/Popover.js';
import { activeSort, sortContext } from '../views/shared/sorting.js';
import { TaskDataProvider, useTaskData } from '../views/useTaskData.js';
import { widgetSections } from './order.js';

/** The widget (on the desktop or always on top): tasks of every category, check off, quick-add to Tasks. */
export function WidgetApp({ api }: { api: TaskBoardApi }) {
  const [error, setError] = useState<string | null>(null);
  const onError = useCallback((e: Error) => setError(e.message), []);
  return (
    <TaskDataProvider api={api} onError={onError}>
      <Widget api={api} error={error} clearError={() => setError(null)} onError={onError} />
    </TaskDataProvider>
  );
}

/** Settings for the widget. Re-read on data-changed, which main also sends when display settings change. */
function useWidgetSettings(api: TaskBoardApi, onError: (e: Error) => void) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  useEffect(() => {
    let alive = true;
    const load = () =>
      api.app.getSettings().then(
        (s) => alive && setSettings(s),
        (e: Error) => onError(e),
      );
    void load();
    const off = api.onDataChanged(() => void load());
    return () => {
      alive = false;
      off();
    };
  }, [api, onError]);
  const update = useCallback(
    async (patch: Partial<Settings>) => {
      setSettings((s) => ({ ...s, ...patch }));
      try {
        setSettings(await api.app.setSettings(patch));
      } catch (e) {
        onError(e as Error);
      }
    },
    [api, onError],
  );
  return { settings, update };
}

function Widget({
  api,
  error,
  clearError,
  onError,
}: {
  api: TaskBoardApi;
  error: string | null;
  clearError: () => void;
  onError: (e: Error) => void;
}) {
  const { tasks, defaultCategory, categoryById, subtaskCounts, milestones, status, actions } = useTaskData();
  const { settings, update } = useWidgetSettings(api, onError);
  const [showOpacity, setShowOpacity] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  const [title, setTitle] = useState('');
  const { taskSortEnabled, taskSortRules, taskSortDone } = settings;
  const sections = useMemo(
    () =>
      widgetSections(
        tasks,
        activeSort({ taskSortEnabled, taskSortRules, taskSortDone }),
        sortContext(milestones, subtaskCounts),
      ),
    [tasks, taskSortEnabled, taskSortRules, taskSortDone, milestones, subtaskCounts],
  );

  // Quick-add always goes to the default "Tasks" category, To do.
  const add = async () => {
    const trimmed = title.trim();
    if (!trimmed || !defaultCategory) return;
    const created = await actions.createTask({ title: trimmed, categoryId: defaultCategory.id });
    if (created) setTitle('');
  };

  const openTask = (task: Task) => api.app.openTask(task.id).catch(onError);

  return (
    <div className="widget">
      <header className="widget__head">
        <span className="widget__title">{t.widget.title}</span>
        <div className="widget__tools">
          <button
            className={`icon-btn icon-btn--sm${showOpacity ? ' is-on' : ''}`}
            aria-expanded={showOpacity}
            aria-label={t.widget.opacity}
            title={t.widget.opacity}
            onClick={() => setShowOpacity((v) => !v)}
          >
            <Icon name="sliders" />
          </button>
          <button
            ref={moreRef}
            className={`icon-btn icon-btn--sm${menuOpen ? ' is-on' : ''}`}
            aria-expanded={menuOpen}
            aria-haspopup="dialog"
            aria-label={t.widget.more}
            title={t.widget.more}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <Icon name="more" />
          </button>
          <button
            className="icon-btn icon-btn--sm"
            aria-label={t.widget.close}
            title={t.widget.close}
            onClick={() => void api.app.toggleWidget().catch(onError)}
          >
            <Icon name="close" />
          </button>
        </div>
      </header>

      {menuOpen && (
        <Popover anchor={moreRef.current} onClose={() => setMenuOpen(false)} align="end" label={t.widget.more}>
          <fieldset className="widget__menu">
            <legend>{t.widget.mode}</legend>
            <div className="segmented">
              {WIDGET_MODES.map((mode) => (
                <button
                  key={mode}
                  aria-pressed={settings.widgetMode === mode}
                  className={settings.widgetMode === mode ? 'is-on' : ''}
                  onClick={() => {
                    setMenuOpen(false);
                    void update({ widgetMode: mode });
                  }}
                >
                  {t.widget.modes[mode]}
                </button>
              ))}
            </div>
          </fieldset>
        </Popover>
      )}

      {showOpacity && (
        <label className="widget__opacity">
          <span>{t.widget.opacity}</span>
          <input
            type="range"
            min={WIDGET_OPACITY_MIN * 100}
            max={100}
            step={5}
            aria-label={t.widget.opacity}
            value={Math.round(settings.widgetOpacity * 100)}
            onChange={(e) => void update({ widgetOpacity: Number(e.target.value) / 100 })}
          />
          <span className="widget__pct">{Math.round(settings.widgetOpacity * 100)}%</span>
        </label>
      )}

      <div className="widget__list">
        {status === 'ready' && sections.length === 0 && <p className="widget__empty">{t.widget.empty}</p>}
        {sections.map((section) => (
          <section key={section.status} aria-label={t.status[section.status]}>
            <h2 className="widget__section">{t.status[section.status]}</h2>
            <ul>
              {section.tasks.map((task) => {
                const done = task.status === 'done';
                const overdue = isOverdue(task);
                const category = categoryById.get(task.categoryId);
                const subs = subtaskCounts[task.id];
                return (
                  <li key={task.id} className={`wrow${done ? ' wrow--done' : ''}`}>
                    <Checkbox
                      checked={done}
                      label={done ? t.markNotDone(task.title) : t.markDone(task.title)}
                      onChange={(checked) =>
                        void (checked ? actions.completeTask(task.id) : actions.uncompleteTask(task.id))
                      }
                    />
                    <button className="wrow__title" aria-label={t.widget.open(task.title)} onClick={() => void openTask(task)}>
                      {task.title}
                    </button>
                    {settings.visiblePriorities.includes(task.priority) && (
                      <span className={`prio prio--${task.priority} wrow__prio`}>{t.priority[task.priority]}</span>
                    )}
                    {subs && subs.total > 0 && (
                      <span className="wrow__subs" title={t.subtasks.count(subs.done, subs.total)}>
                        {subs.done}/{subs.total}
                      </span>
                    )}
                    {task.dueAt && (
                      <span className={`wrow__due${overdue ? ' wrow__due--overdue' : ''}`} title={overdue ? t.overdue : undefined}>
                        {formatDay(task.dueAt)}
                      </span>
                    )}
                    {category && (
                      <span className="wrow__cat" title={category.name}>
                        {category.abbreviation}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      {error && (
        <p className="widget__error" role="alert" onClick={clearError}>
          {error}
        </p>
      )}

      <form
        className="widget__add"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <Icon name="plus" />
        <input
          aria-label={t.widget.quickAdd}
          placeholder={t.widget.quickAdd}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setTitle('');
              e.currentTarget.blur();
            }
          }}
        />
      </form>
    </div>
  );
}
