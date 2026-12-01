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
  const { archived, categoryById, noteCounts, actions } = useTaskData();
  const { filters, openTask } = useViewState();
  const confirm = useConfirm();
  const showToast = useToast();
  const list = filterTasks(archived, filters);

  return (
    <div className="board-view">
      <div className="toolbar">
        <FilterChips />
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
