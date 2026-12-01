import type { TaskStatus } from '../../../shared/api.js';
import { t } from '../../app/strings.js';
import { FilterChips } from '../shared/FilterChips.js';
import { filterTasks } from '../shared/filters.js';
import { TaskCard } from '../shared/TaskCard.js';
import { columnTasks, useTaskData } from '../useTaskData.js';
import { useViewState } from '../viewState.js';

const COLUMNS: TaskStatus[] = ['todo', 'doing', 'done'];

/** The Kanban board: three columns over the shared task data. */
export function KanbanView() {
  const { tasks, categoryById, noteCounts, actions } = useTaskData();
  const { filters, openTask } = useViewState();
  const visible = filterTasks(tasks, filters);

  return (
    <div className="board-view">
      <div className="toolbar">
        <FilterChips />
      </div>
      <div className="board">
        {COLUMNS.map((status) => {
          const list = columnTasks(visible, status);
          return (
            <section key={status} className="column" aria-label={t.status[status]}>
              <h2 className="column__head">
                {t.status[status]} <span className="column__count">{list.length}</span>
              </h2>
              <div className="column__body">
                {list.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    category={categoryById.get(task.categoryId)}
                    noteCount={noteCounts[task.id] ?? 0}
                    onOpen={() => openTask(task.id)}
                    onToggleDone={(done) => void (done ? actions.completeTask(task.id) : actions.uncompleteTask(task.id))}
                  />
                ))}
                {list.length === 0 && <p className="column__empty">{t.emptyColumn[status]}</p>}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
