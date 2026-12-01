import { useState } from 'react';
import { t } from '../../app/strings.js';
import { useToast } from '../../app/toast.js';
import { formatStamp } from '../shared/dates.js';
import { useConfirm } from '../shared/Dialog.js';
import { FilterChips } from '../shared/FilterChips.js';
import { filterTasks } from '../shared/filters.js';
import { Icon } from '../shared/Icon.js';
import { TaskCard } from '../shared/TaskCard.js';
import { useTaskData } from '../useTaskData.js';
import { useViewState } from '../viewState.js';

/** Archived tasks (manual or auto-archived), newest first. Restore or delete permanently. */
export function ArchiveView() {
  const { archived, categoryById, noteCounts, subtaskCounts, actions } = useTaskData();
  const { filters, openTask } = useViewState();
  const confirm = useConfirm();
  const showToast = useToast();
  const list = filterTasks(archived, filters);
  const [purging, setPurging] = useState(false);

  /** Deletes every task currently listed (respects the filter chips and search). */
  const purgeShown = async () => {
    const ids = list.map((task) => task.id);
    const filtered = ids.length !== archived.length;
    const ok = await confirm(t.archive.purgeAllConfirm(ids.length, filtered), {
      confirmLabel: t.archive.purge,
      danger: true,
    });
    if (!ok) return;
    setPurging(true);
    let deleted = 0;
    // One by one through the existing tasks.purge; a failure shows an error toast and the rest continue.
    for (const id of ids) if (await actions.purgeTask(id)) deleted++;
    setPurging(false);
    if (deleted > 0) showToast({ message: t.archive.purgedAll(deleted) });
  };

  return (
    <div className="board-view">
      <div className="toolbar">
        <FilterChips />
        {list.length > 0 && (
          <button
            className="btn btn--sm btn--ghost btn--danger-text archive__purge-all"
            disabled={purging}
            onClick={() => void purgeShown()}
          >
            <Icon name="trash" size={14} /> {t.archive.purgeAll(list.length)}
          </button>
        )}
      </div>
      <div className="archive">
        {archived.length === 0 ? (
          <p className="archive__empty">{t.archive.empty}</p>
        ) : list.length === 0 ? (
          <p className="archive__empty">{t.noMatches}</p>
        ) : (
          <ul className="archive__list" aria-label={t.views.archive}>
            {list.map((task) => (
              <li key={task.id} className="archive__row">
                <TaskCard
                  task={task}
                  category={categoryById.get(task.categoryId)}
                  noteCount={noteCounts[task.id] ?? 0}
                  subtaskCount={subtaskCounts[task.id]}
                  readOnly
                  onOpen={() => openTask(task.id)}
                  onToggleDone={() => {}}
                />
                <div className="archive__side">
                  <span className="muted">{t.archive.archivedOn(formatStamp(task.archivedAt!))}</span>
                  <div className="archive__actions">
                    <button
                      className="btn btn--sm"
                      onClick={async () => {
                        if (await actions.restoreTask(task.id)) showToast({ message: t.restored });
                      }}
                    >
                      <Icon name="restore" size={14} /> {t.archive.restore}
                    </button>
                    <button
                      className="btn btn--sm btn--ghost btn--danger-text"
                      onClick={async () => {
                        const ok = await confirm(t.archive.purgeConfirm(task.title), {
                          confirmLabel: t.archive.purge,
                          danger: true,
                        });
                        if (ok && (await actions.purgeTask(task.id))) showToast({ message: t.archive.purged });
                      }}
                    >
                      <Icon name="trash" size={14} /> {t.archive.purge}
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
