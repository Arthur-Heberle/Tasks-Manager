import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS as DndCSS } from '@dnd-kit/utilities';
import { useEffect, useMemo, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from 'react';
import type { Task, TaskStatus } from '../../../shared/api.js';
import { useSettings } from '../../app/settings.js';
import { t } from '../../app/strings.js';
import { FilterChips } from '../shared/FilterChips.js';
import { filterTasks } from '../shared/filters.js';
import { activeSort, displayColumn, isSorted, sortContext } from '../shared/sorting.js';
import { TaskCard } from '../shared/TaskCard.js';
import { columnTasks, useTaskData } from '../useTaskData.js';
import { useViewState } from '../viewState.js';
import { positionForDrop } from './position.js';
import { QuickAdd } from './QuickAdd.js';

const STATUSES: TaskStatus[] = ['todo', 'doing', 'done'];
type Columns = Record<TaskStatus, string[]>;

const columnId = (status: TaskStatus) => `column:${status}`;

/**
 * The Kanban board. Drag cards within and between columns. Keyboard: arrows move focus,
 * Alt+arrows move the focused card, Space toggles done, Enter opens it.
 *
 * With sorting on (Settings), columns follow the sort rules. Reordering a card by hand inside a
 * sorted column saves the sorted order as the manual one, turns sorting off, then applies the move.
 */
export function KanbanView() {
  const { tasks, categoryById, noteCounts, subtaskCounts, milestones, actions } = useTaskData();
  const { filters, openTask } = useViewState();
  const { settings, update } = useSettings();
  const byId = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
  const { taskSortEnabled, taskSortRules, taskSortDone } = settings;
  const sort = useMemo(
    () => activeSort({ taskSortEnabled, taskSortRules, taskSortDone }),
    [taskSortEnabled, taskSortRules, taskSortDone],
  );
  const ctx = useMemo(() => sortContext(milestones, subtaskCounts), [milestones, subtaskCounts]);

  const baseColumns = useMemo<Columns>(() => {
    const visible = filterTasks(tasks, filters);
    const ids = (status: TaskStatus) => displayColumn(visible, status, sort, ctx).map((x) => x.id);
    return { todo: ids('todo'), doing: ids('doing'), done: ids('done') };
  }, [tasks, filters, sort, ctx]);

  // While dragging, the board shows a local preview of the columns.
  const [drag, setDrag] = useState<{ id: string; columns: Columns } | null>(null);
  const columns = drag?.columns ?? baseColumns;
  const pendingFocus = useRef<string | null>(null);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const containerOf = (id: string, cols: Columns): TaskStatus | undefined => {
    if (id.startsWith('column:')) return id.slice(7) as TaskStatus;
    return STATUSES.find((s) => cols[s].includes(id));
  };

  /** Saves a new visible order of `status` containing `id` (translated to a full-column position). */
  const commitMove = (id: string, status: TaskStatus, visibleAfter: string[]) => {
    const task = byId.get(id);
    if (!task) return;
    const unchanged = task.status === status && baseColumns[status].join() === visibleAfter.join();
    if (unchanged) return;
    let fullColumn = columnTasks(tasks, status).map((x) => x.id);
    if (isSorted(sort, status)) {
      // Into another sorted column: the rules place it (bottom of the manual order underneath).
      if (task.status !== status) return void actions.moveTask(id, status);
      // A hand reorder inside a sorted column: keep what you see as the manual order, then sort off.
      const frozen: Partial<Record<TaskStatus, string[]>> = {};
      for (const s of STATUSES) {
        if (isSorted(sort, s)) frozen[s] = displayColumn(tasks, s, sort, ctx).map((x) => x.id);
      }
      void actions.setColumnOrder(frozen);
      void update({ taskSortEnabled: false });
      fullColumn = frozen[status]!;
    }
    void actions.moveTask(id, status, positionForDrop(id, visibleAfter, fullColumn.filter((x) => x !== id)));
  };

  const onDragStart = ({ active }: DragStartEvent) => {
    setDrag({ id: String(active.id), columns: structuredClone(baseColumns) });
  };

  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over || !drag) return;
    const id = String(active.id);
    const from = containerOf(id, drag.columns);
    const to = containerOf(String(over.id), drag.columns);
    if (!from || !to || from === to) return;
    setDrag((d) => {
      if (!d) return d;
      const next = structuredClone(d.columns);
      next[from] = next[from].filter((x) => x !== id);
      const overIndex = next[to].indexOf(String(over.id));
      next[to].splice(overIndex === -1 ? next[to].length : overIndex, 0, id);
      return { ...d, columns: next };
    });
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const current = drag;
    setDrag(null);
    if (!over || !current) return;
    const id = String(active.id);
    const to = containerOf(String(over.id), current.columns);
    if (!to) return;
    let list = current.columns[to];
    const oldIndex = list.indexOf(id);
    const overIndex = list.indexOf(String(over.id));
    if (oldIndex !== -1 && overIndex !== -1 && oldIndex !== overIndex) list = arrayMove(list, oldIndex, overIndex);
    commitMove(id, to, list);
  };

  // Keep keyboard focus on a card after it moved (it may have re-mounted in another column).
  useEffect(() => {
    const id = pendingFocus.current;
    if (!id) return;
    const el = document.querySelector<HTMLElement>(`.board [data-task-id="${CSS.escape(id)}"]`);
    if (el) {
      el.focus();
      pendingFocus.current = null;
    }
  });

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const el = e.target as HTMLElement;
    const id = el.dataset.taskId;
    if (!id || !e.key.startsWith('Arrow')) return;
    const status = containerOf(id, columns);
    if (!status) return;
    e.preventDefault();
    const list = columns[status];
    const index = list.indexOf(id);
    const col = STATUSES.indexOf(status);
    const focus = (target: string | undefined) => {
      if (target) document.querySelector<HTMLElement>(`.board [data-task-id="${CSS.escape(target)}"]`)?.focus();
    };

    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const delta = e.key === 'ArrowUp' ? -1 : 1;
      const target = index + delta;
      if (target < 0 || target >= list.length) return;
      if (e.altKey) {
        pendingFocus.current = id;
        commitMove(id, status, arrayMove(list, index, target));
      } else focus(list[target]);
      return;
    }

    const dir = e.key === 'ArrowLeft' ? -1 : 1;
    if (e.altKey) {
      const to = STATUSES[col + dir];
      if (!to) return;
      const dest = [...columns[to]];
      dest.splice(Math.min(index, dest.length), 0, id);
      pendingFocus.current = id;
      commitMove(id, to, dest);
    } else {
      // Next non-empty column in that direction, same row (clamped).
      for (let c = col + dir; c >= 0 && c < STATUSES.length; c += dir) {
        const other = columns[STATUSES[c]!];
        if (other.length) return focus(other[Math.min(index, other.length - 1)]);
      }
    }
  };

  const activeTask = drag ? byId.get(drag.id) : undefined;
  const cardProps = (task: Task) => ({
    task,
    category: categoryById.get(task.categoryId),
    noteCount: noteCounts[task.id] ?? 0,
    subtaskCount: subtaskCounts[task.id],
    onOpen: () => openTask(task.id),
    onToggleDone: (done: boolean) => {
      pendingFocus.current = document.activeElement?.closest('[data-task-id]') ? task.id : null;
      void (done ? actions.completeTask(task.id) : actions.uncompleteTask(task.id));
    },
  });
  const anyFilter = filters.categoryIds.size > 0 || filters.search.trim() !== '';
  const noMatches = anyFilter && tasks.length > 0 && STATUSES.every((s) => baseColumns[s].length === 0);

  return (
    <div className="board-view">
      <div className="toolbar">
        <QuickAdd />
        <FilterChips />
        <SortSwitch />
      </div>
      {noMatches && <p className="board__no-matches">{t.noMatches}</p>}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDrag(null)}
      >
        <div className="board" onKeyDown={onKeyDown}>
          {STATUSES.map((status) => (
            <Column key={status} status={status} ids={columns[status]}>
              {columns[status].map((id) => {
                const task = byId.get(id);
                return task ? <SortableCard key={id} {...cardProps(task)} /> : null;
              })}
            </Column>
          ))}
        </div>
        <DragOverlay dropAnimation={{ duration: 160, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' }}>
          {activeTask ? <TaskCard {...cardProps(activeTask)} className="card--overlay" tabIndex={-1} /> : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

/** Sorting on/off (the same setting as in Settings, where the rules are edited). */
function SortSwitch() {
  const { settings, update } = useSettings();
  const noRules = settings.taskSortRules.length === 0;
  const on = settings.taskSortEnabled && !noRules;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className={`sort-switch${on ? ' is-on' : ''}`}
      disabled={noRules}
      title={noRules ? t.sort.noRules : on ? t.sort.switchOffHint : t.sort.switchOnHint}
      onClick={() => void update({ taskSortEnabled: !on })}
    >
      <span className="sort-switch__track" aria-hidden="true">
        <span className="sort-switch__thumb" />
      </span>
      {t.sort.switchLabel}
    </button>
  );
}

function Column({ status, ids, children }: { status: TaskStatus; ids: string[]; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: columnId(status) });
  return (
    <section className={`column${isOver ? ' column--over' : ''}`} aria-label={t.status[status]}>
      <h2 className="column__head">
        {t.status[status]} <span className="column__count">{ids.length}</span>
      </h2>
      <SortableContext id={columnId(status)} items={ids} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className="column__body">
          {children}
          {ids.length === 0 && <p className="column__empty">{t.emptyColumn[status]}</p>}
        </div>
      </SortableContext>
    </section>
  );
}

function SortableCard(props: ComponentProps<typeof TaskCard>) {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id: props.task.id });
  return (
    <TaskCard
      {...props}
      {...listeners}
      ref={setNodeRef}
      dragging={isDragging}
      style={{ transform: DndCSS.Transform.toString(transform), transition }}
    />
  );
}
