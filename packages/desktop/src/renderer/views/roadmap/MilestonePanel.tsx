import { useEffect, useRef } from 'react';
import type { Category, Milestone, Task } from '../../../shared/api.js';
import { t } from '../../app/strings.js';
import { Icon } from '../shared/Icon.js';
import { fullDate, relativeDays } from './timeline.js';

const LOCALE = 'en';

/** Linked tasks by due date (undated last), then title. */
export function sortLinked(tasks: readonly Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    if (a.dueAt && b.dueAt) return new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime() || a.title.localeCompare(b.title);
    if (a.dueAt || b.dueAt) return a.dueAt ? -1 : 1;
    return a.title.localeCompare(b.title);
  });
}

/**
 * Side panel (on the right, like the task drawer) listing every task linked to a milestone. Clicking a
 * task goes to it: the Roadmap scrolls to it (when it is on the line) and the task drawer opens.
 */
export function MilestonePanel({
  milestone,
  category,
  done,
  linked,
  isOnLine,
  onGoTo,
  onEdit,
  onClose,
}: {
  milestone: Milestone;
  category: Category | undefined;
  /** All its linked tasks are done. */
  done: boolean;
  linked: readonly Task[];
  /** Whether the task shows on the line now (dated and not hidden by the Roadmap filter / search). */
  isOnLine: (task: Task) => boolean;
  onGoTo: (task: Task) => void;
  onEdit: () => void;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const date = new Date(milestone.date);
  const color = category?.color ?? 'var(--muted)';

  // Focus the panel when it opens; give focus back when it closes.
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>('.ms-panel__close')?.focus();
    return () => {
      if (back && document.contains(back)) back.focus();
    };
  }, []);

  return (
    <aside
      ref={panelRef}
      className={`drawer ms-panel${done ? ' is-done' : ''}`}
      role="dialog"
      aria-label={milestone.title}
      style={{ ['--cat' as string]: color }}
    >
      <header className="drawer__head ms-panel__head">
        <div className="ms-panel__heading">
          <span className="ms-panel__kicker">
            <Icon name={done ? 'check' : 'diamond'} size={12} /> {t.drawer.milestone}
            {done && ` · ${t.milestone.done}`}
          </span>
          <h2 className="ms-panel__title">{milestone.title}</h2>
          <p className="ms-panel__when">
            <span>{fullDate(date, LOCALE)}</span>
            <span aria-hidden="true">·</span>
            <span className="muted">{t.roadmap.relative(relativeDays(date))}</span>
            {category && (
              <>
                <span aria-hidden="true">·</span>
                <span className="ms-panel__cat">{category.name}</span>
              </>
            )}
          </p>
        </div>
        <button className="icon-btn ms-panel__close" aria-label={t.milestone.closePanel} onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>

      <div className="drawer__scroll">
        <section className="drawer__section ms-panel__section">
          <div className="drawer__section-head">
            <h3>{t.milestone.linkedTitle}</h3>
            <span className="muted ms-panel__count">{t.milestone.linkedTasks(linked.length)}</span>
          </div>
          {linked.length === 0 ? (
            <p className="muted">{t.milestone.panelEmpty}</p>
          ) : (
            <ul className="ms-panel__list">
              {sortLinked(linked).map((task) => {
                const onLine = isOnLine(task);
                return (
                  <li key={task.id}>
                    <button
                      type="button"
                      className={`ms-panel__task${task.status === 'done' ? ' is-done' : ''}`}
                      aria-label={t.milestone.goTo(task.title)}
                      onClick={() => onGoTo(task)}
                    >
                      <span className={`rm-pill rm-pill--${task.status}`}>{t.status[task.status]}</span>
                      <span className="ms-panel__task-title">{task.title}</span>
                      <span className="ms-panel__task-meta">
                        {task.dueAt ? fullDate(new Date(task.dueAt), LOCALE) : t.milestone.noDueDate}
                        {!onLine && (
                          <span className="ms-panel__off" title={t.milestone.notOnLineHint}>
                            {t.milestone.notOnLine}
                          </span>
                        )}
                      </span>
                      <Icon name="chevron" size={16} className="ms-panel__go" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <footer className="drawer__foot">
        <span />
        <button className="btn btn--sm" onClick={onEdit}>
          <Icon name="edit" size={13} /> {t.milestone.edit}
        </button>
      </footer>
    </aside>
  );
}
