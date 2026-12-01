import {
  DndContext,
  PointerSensor,
  useDraggable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { ROADMAP_ZOOMS, type Category, type Milestone, type RoadmapZoom, type Task } from '../../../shared/api.js';
import { useSettings } from '../../app/settings.js';
import { t } from '../../app/strings.js';
import { useToast } from '../../app/toast.js';
import { Checkbox } from '../shared/Checkbox.js';
import { formatDay, isOverdue } from '../shared/dates.js';
import { useConfirm } from '../shared/Dialog.js';
import { FilterChips } from '../shared/FilterChips.js';
import { filterTasks, quickAddCategoryId } from '../shared/filters.js';
import { dateInputFromIso } from '../shared/dates.js';
import { Icon } from '../shared/Icon.js';
import { MarkdownView } from '../shared/Markdown.js';
import { SubtasksPanel } from '../shared/SubtasksPanel.js';
import { useTaskData } from '../useTaskData.js';
import { useViewState } from '../viewState.js';
import { MilestoneDialog } from './MilestoneDialog.js';
import { TaskDialog } from './TaskDialog.js';
import { EMPTY_SELECTION, clickSelection, pruneSelection, type Selection } from './selection.js';
import { PX_PER_DAY, addDays, daysFromDelta, packRows, ticks, totalWidth, visibleRange, xOf } from './timeline.js';

const TASK_WIDTH = 190;
const TASK_ROW = 38;
const MILESTONE_WIDTH = 150;
const MILESTONE_ROW = 30;
const AXIS_HEIGHT = 30;
const EXPANDED_HEIGHT = 440;

/** Item keys: tasks and milestones share one selection, so their ids get a prefix. */
const taskKey = (id: string) => `t:${id}`;
const milestoneKey = (id: string) => `m:${id}`;

type Item =
  | { key: string; kind: 'task'; date: Date; title: string; task: Task }
  | { key: string; kind: 'milestone'; date: Date; title: string; milestone: Milestone };

/**
 * The Roadmap: dated tasks and milestones on one horizontal time axis. Drag an item to change its date
 * (snaps to days); dragging a selected item moves the whole selection. Ctrl+click toggles, Shift+click
 * selects a range in date order. Click a task to expand it in place. Its own category filter is saved.
 */
export function RoadmapView() {
  const { tasks, milestones, categories, categoryById, subtaskCounts, version, actions } = useTaskData();
  const { filters: shared, openTaskId } = useViewState();
  const { settings, update } = useSettings();
  const showToast = useToast();
  const confirm = useConfirm();
  const zoom = settings.roadmapZoom;

  // ---- independent, saved category filter ----
  const [categoryIds, setCategoryIds] = useState<ReadonlySet<string>>(() => {
    const known = new Set(categories.map((c) => c.id));
    return new Set(settings.roadmapCategoryFilter.filter((id) => known.has(id)));
  });
  const saveFilter = (next: ReadonlySet<string>) => {
    setCategoryIds(next);
    void update({ roadmapCategoryFilter: [...next] });
  };
  const toggleCategory = (id: string) => {
    const next = new Set(categoryIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    saveFilter(next);
  };
  // A deleted category disappears from the filter.
  useEffect(() => {
    const known = new Set(categories.map((c) => c.id));
    if ([...categoryIds].some((id) => !known.has(id))) saveFilter(new Set([...categoryIds].filter((id) => known.has(id))));
  }, [categories]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- optimistic date shift (until the refreshed data arrives) ----
  const [pending, setPending] = useState<{ keys: ReadonlySet<string>; days: number; version: number } | null>(null);
  useEffect(() => {
    if (pending && version > pending.version) setPending(null);
  }, [version, pending]);
  const shifted = useCallback(
    (key: string, iso: string): Date => {
      const d = new Date(iso);
      if (pending?.keys.has(key)) d.setDate(d.getDate() + pending.days);
      return d;
    },
    [pending],
  );

  // ---- visible items, in date order ----
  const items = useMemo<Item[]>(() => {
    const q = shared.search.trim().toLocaleLowerCase();
    const list: Item[] = [];
    for (const task of filterTasks(tasks, { categoryIds, search: shared.search })) {
      if (task.dueAt) list.push({ key: taskKey(task.id), kind: 'task', date: shifted(taskKey(task.id), task.dueAt), title: task.title, task });
    }
    for (const m of milestones) {
      if (categoryIds.size && !categoryIds.has(m.categoryId)) continue;
      if (q && !m.title.toLocaleLowerCase().includes(q) && !(m.description ?? '').toLocaleLowerCase().includes(q)) continue;
      list.push({ key: milestoneKey(m.id), kind: 'milestone', date: shifted(milestoneKey(m.id), m.date), title: m.title, milestone: m });
    }
    return list.sort(
      (a, b) =>
        a.date.getTime() - b.date.getTime() ||
        (a.kind === b.kind ? 0 : a.kind === 'task' ? -1 : 1) ||
        a.title.localeCompare(b.title),
    );
  }, [tasks, milestones, categoryIds, shared.search, shifted]);
  const order = useMemo(() => items.map((i) => i.key), [items]);

  // ---- selection & expanded task ----
  const [selection, setSelection] = useState<Selection>(EMPTY_SELECTION);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ milestone?: Milestone } | null>(null);
  /** New-task dialog; `date` is the double-clicked day (local yyyy-mm-dd). */
  const [taskDialog, setTaskDialog] = useState<{ date?: string } | null>(null);
  useEffect(() => {
    const visible = new Set(order);
    setSelection((s) => pruneSelection(s, visible));
    setExpanded((k) => (k && !visible.has(k) ? null : k));
  }, [order]);

  const selectedTaskIds = [...selection.ids].filter((k) => k.startsWith('t:')).map((k) => k.slice(2));
  const selectedMilestoneIds = [...selection.ids].filter((k) => k.startsWith('m:')).map((k) => k.slice(2));

  const onItemClick = (item: Item, e: MouseEvent | { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => {
    const next = clickSelection(selection, item.key, order, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey });
    if (next) return setSelection(next);
    setSelection({ ids: new Set(), anchor: item.key });
    if (item.kind === 'task') setExpanded((k) => (k === item.key ? null : item.key));
    else setDialog({ milestone: item.milestone });
  };

  // ---- bulk actions ----
  const archiveSelection = async () => {
    if (selectedMilestoneIds.length) {
      const ok = await confirm(t.roadmap.deleteMilestones(selectedMilestoneIds.length), {
        confirmLabel: t.milestone.delete,
        danger: true,
      });
      if (!ok) return;
      for (const id of selectedMilestoneIds) await actions.deleteMilestone(id);
    }
    const ids = selectedTaskIds;
    if (ids.length && (await actions.deleteTasks(ids))) {
      showToast({ message: t.roadmap.archivedMany(ids.length), action: { label: t.undo, run: () => void actions.restoreTasks(ids) } });
    }
    setSelection(EMPTY_SELECTION);
  };

  // Esc clears the selection (then collapses); Delete archives the selection. Not while typing or in a dialog.
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e: KeyboardEvent) => {
    if (e.defaultPrevented || openTaskId || dialog || taskDialog || document.querySelector('.modal')) return;
    const el = e.target as HTMLElement | null;
    if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return;
    if (e.key === 'Escape') {
      if (selection.ids.size) setSelection(EMPTY_SELECTION);
      else if (expanded) setExpanded(null);
      else return;
      e.preventDefault();
    } else if (e.key === 'Delete' && selection.ids.size) {
      e.preventDefault();
      void archiveSelection();
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---- layout ----
  const range = useMemo(() => visibleRange(items.map((i) => i.date), zoom), [items, zoom]);
  const width = totalWidth(range, zoom);
  const layout = useMemo(() => {
    const taskSpans = items
      .filter((i) => i.kind === 'task')
      .map((i) => ({ id: i.key, left: xOf(i.date, range, zoom) - 10, width: TASK_WIDTH }));
    const milestoneSpans = items
      .filter((i) => i.kind === 'milestone')
      .map((i) => ({ id: i.key, left: xOf(i.date, range, zoom) - 8, width: MILESTONE_WIDTH }));
    return { tasks: packRows(taskSpans), milestones: packRows(milestoneSpans) };
  }, [items, range, zoom]);
  const milestoneBand = Math.max(1, layout.milestones.count) * MILESTONE_ROW + 10;
  const tasksTop = AXIS_HEIGHT + milestoneBand;
  const expandedRow = expanded ? (layout.tasks.rows.get(expanded) ?? 0) : 0;
  const height = Math.max(
    tasksTop + Math.max(3, layout.tasks.count) * TASK_ROW + 24,
    expanded ? tasksTop + expandedRow * TASK_ROW + EXPANDED_HEIGHT + 24 : 0,
  );

  // ---- scroll to today on open and when the zoom changes ----
  const scroller = useRef<HTMLDivElement>(null);
  const scrollToToday = (smooth = false) => {
    const el = scroller.current;
    if (!el) return;
    const left = Math.max(0, xOf(new Date(), range, zoom) - el.clientWidth * 0.3);
    if (smooth && el.scrollTo) el.scrollTo({ left, behavior: 'smooth' });
    else el.scrollLeft = left;
  };
  useLayoutEffect(() => scrollToToday(), [zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- drag ----
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const [drag, setDrag] = useState<{ keys: ReadonlySet<string>; days: number } | null>(null);
  const justDragged = useRef(false);
  const groupFor = (key: string): ReadonlySet<string> =>
    selection.ids.has(key) && selection.ids.size > 1 ? selection.ids : new Set([key]);
  const onDragStart = ({ active }: DragStartEvent) => setDrag({ keys: groupFor(String(active.id)), days: 0 });
  const onDragMove = ({ delta }: DragMoveEvent) =>
    setDrag((d) => (d ? { ...d, days: daysFromDelta(delta.x, zoom) } : d));
  const onDragEnd = ({ active, delta }: DragEndEvent) => {
    const keys = groupFor(String(active.id));
    const days = daysFromDelta(delta.x, zoom);
    setDrag(null);
    justDragged.current = true;
    setTimeout(() => (justDragged.current = false), 0);
    if (!days) return;
    setPending({ keys, days, version });
    const ids = [...keys];
    void actions.shiftDates(
      {
        taskIds: ids.filter((k) => k.startsWith('t:')).map((k) => k.slice(2)),
        milestoneIds: ids.filter((k) => k.startsWith('m:')).map((k) => k.slice(2)),
      },
      days,
    );
  };
  const dragOffset = (key: string) => (drag?.keys.has(key) ? drag.days * PX_PER_DAY[zoom] : 0);
  const click = (item: Item) => (e: MouseEvent) => {
    if (justDragged.current) return;
    onItemClick(item, e);
  };

  const today = xOf(new Date(), range, zoom);
  const axis = useMemo(() => ticks(range, zoom), [range, zoom]);
  const anyFilter = categoryIds.size > 0 || shared.search.trim() !== '';

  return (
    <div className="roadmap-view">
      <div className="toolbar">
        <FilterChips selected={categoryIds} onToggle={toggleCategory} onClear={() => saveFilter(new Set())} />
        <div className="roadmap-tools">
          <div className="segmented" role="radiogroup" aria-label={t.roadmap.zoom}>
            {ROADMAP_ZOOMS.map((z: RoadmapZoom) => (
              <button
                key={z}
                role="radio"
                aria-checked={zoom === z}
                className={zoom === z ? 'is-on' : ''}
                onClick={() => zoom !== z && void update({ roadmapZoom: z })}
              >
                {t.roadmap.zoomName[z]}
              </button>
            ))}
          </div>
          <button className="btn btn--ghost btn--sm" onClick={() => scrollToToday(true)}>
            {t.roadmap.today}
          </button>
          <button className="btn btn--sm" onClick={() => setTaskDialog({})}>
            <Icon name="plus" size={13} /> {t.roadmap.newTask}
          </button>
          <button
            className="btn btn--primary btn--sm"
            onClick={() => setDialog({})}
          >
            <Icon name="diamond" size={13} /> {t.roadmap.newMilestone}
          </button>
        </div>
      </div>

      {selection.ids.size > 0 && (
        <BulkBar
          count={selection.ids.size}
          taskIds={selectedTaskIds}
          milestoneIds={selectedMilestoneIds}
          categories={categories}
          milestones={milestones}
          onArchive={() => void archiveSelection()}
          onClear={() => setSelection(EMPTY_SELECTION)}
        />
      )}

      {items.length === 0 ? (
        <p className="state">{anyFilter ? t.roadmap.noMatches : t.roadmap.empty}</p>
      ) : (
        <DndContext sensors={sensors} onDragStart={onDragStart} onDragMove={onDragMove} onDragEnd={onDragEnd} onDragCancel={() => setDrag(null)}>
          <div className="roadmap" ref={scroller} role="region" aria-label={t.roadmap.label}>
            <div
              className="roadmap__canvas"
              style={{ width, height }}
              onDoubleClick={(e) => {
                // Only empty timeline space: not a task, milestone or the axis labels.
                if ((e.target as HTMLElement).closest('.rm-task, .rm-milestone')) return;
                const left = e.currentTarget.getBoundingClientRect().left;
                const day = addDays(range.start, Math.floor((e.clientX - left) / PX_PER_DAY[zoom]));
                setTaskDialog({ date: dateInputFromIso(day.toISOString()) });
              }}
            >
              <div className="roadmap__axis" style={{ width, height: AXIS_HEIGHT }}>
                {axis.map((tick) => (
                  <span
                    key={tick.x}
                    className={`roadmap__tick${tick.major ? ' is-major' : ''}`}
                    style={{ left: tick.x }}
                  >
                    {tick.label}
                  </span>
                ))}
              </div>
              {axis.map((tick) => (
                <span key={tick.x} className={`roadmap__grid${tick.major ? ' is-major' : ''}`} style={{ left: tick.x }} />
              ))}
              <span className="roadmap__today" style={{ left: today }} title={t.roadmap.today} />

              {items.map((item) => {
                const selected = selection.ids.has(item.key);
                const offset = dragOffset(item.key);
                const x = xOf(item.date, range, zoom);
                if (item.kind === 'milestone') {
                  const row = layout.milestones.rows.get(item.key) ?? 0;
                  return (
                    <MilestoneMarker
                      key={item.key}
                      item={item}
                      category={categoryById.get(item.milestone.categoryId)}
                      x={x + offset}
                      top={AXIS_HEIGHT + 6 + row * MILESTONE_ROW}
                      lineTop={AXIS_HEIGHT + 6 + row * MILESTONE_ROW + 20}
                      selected={selected}
                      dragging={offset !== 0 || (drag?.keys.has(item.key) ?? false)}
                      onClick={click(item)}
                    />
                  );
                }
                const row = layout.tasks.rows.get(item.key) ?? 0;
                return (
                  <TaskChip
                    key={item.key}
                    item={item}
                    category={categoryById.get(item.task.categoryId)}
                    milestone={item.task.milestoneId ? milestones.find((m) => m.id === item.task.milestoneId) : undefined}
                    subtasks={subtaskCounts[item.task.id]}
                    left={x - 10 + offset}
                    top={tasksTop + row * TASK_ROW}
                    selected={selected}
                    open={expanded === item.key}
                    dragging={drag?.keys.has(item.key) ?? false}
                    onClick={click(item)}
                    onCollapse={() => setExpanded(null)}
                    onToggleDone={(done) => void (done ? actions.completeTask(item.task.id) : actions.uncompleteTask(item.task.id))}
                  />
                );
              })}
            </div>
          </div>
        </DndContext>
      )}
      <p className="roadmap__hint muted">{t.roadmap.hint}</p>

      {taskDialog && (
        <TaskDialog
          date={taskDialog.date}
          defaultCategoryId={quickAddCategoryId(categoryIds, categories)}
          onClose={() => setTaskDialog(null)}
        />
      )}
      {dialog && (
        <MilestoneDialog
          milestone={dialog.milestone}
          defaultCategoryId={categoryIds.size === 1 ? [...categoryIds][0] : undefined}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

function MilestoneMarker({
  item,
  category,
  x,
  top,
  lineTop,
  selected,
  dragging,
  onClick,
}: {
  item: Extract<Item, { kind: 'milestone' }>;
  category: Category | undefined;
  x: number;
  top: number;
  lineTop: number;
  selected: boolean;
  dragging: boolean;
  onClick: (e: MouseEvent) => void;
}) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id: item.key });
  const color = category?.color ?? 'var(--muted)';
  const label = t.roadmap.milestoneLabel(item.title, formatDay(item.milestone.date));
  return (
    <>
      <span className="roadmap__mline" style={{ left: x, top: lineTop, borderColor: color }} aria-hidden="true" />
      <button
        ref={setNodeRef}
        {...attributes}
        {...listeners}
        type="button"
        data-key={item.key}
        aria-label={label}
        aria-pressed={selected}
        title={label}
        className={`rm-milestone${selected ? ' is-selected' : ''}${dragging ? ' is-dragging' : ''}`}
        style={{ left: x - 8, top }}
        onClick={onClick}
      >
        <span className="rm-milestone__diamond" style={{ background: color }} aria-hidden="true" />
        <span className="rm-milestone__title">{item.title}</span>
      </button>
    </>
  );
}

function TaskChip({
  item,
  category,
  milestone,
  subtasks,
  left,
  top,
  selected,
  open,
  dragging,
  onClick,
  onCollapse,
  onToggleDone,
}: {
  item: Extract<Item, { kind: 'task' }>;
  category: Category | undefined;
  milestone: Milestone | undefined;
  subtasks: { done: number; total: number } | undefined;
  left: number;
  top: number;
  selected: boolean;
  open: boolean;
  dragging: boolean;
  onClick: (e: MouseEvent) => void;
  onCollapse: () => void;
  onToggleDone: (done: boolean) => void;
}) {
  const { openTask } = useViewState();
  const { setNodeRef, listeners, attributes } = useDraggable({ id: item.key });
  const task = item.task;
  const done = task.status === 'done';
  const color = category?.color ?? 'var(--muted)';
  return (
    <div
      className={[
        'rm-task',
        done && 'rm-task--done',
        open && 'rm-task--open',
        selected && 'is-selected',
        dragging && 'is-dragging',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ left, top, ['--cat' as string]: color }}
      data-key={item.key}
    >
      <div
        ref={setNodeRef}
        {...attributes}
        {...listeners}
        role="button"
        tabIndex={0}
        aria-label={item.title}
        aria-pressed={selected}
        aria-expanded={open}
        className="rm-task__head"
        title={`${item.title} · ${formatDay(task.dueAt!)}`}
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter') {
            e.preventDefault();
            onClick(e as unknown as MouseEvent);
          }
        }}
      >
        <span className="rm-task__dot" aria-hidden="true" />
        <Checkbox
          checked={done}
          onChange={onToggleDone}
          label={done ? t.markNotDone(task.title) : t.markDone(task.title)}
        />
        <span className="rm-task__title">{item.title}</span>
        {subtasks && subtasks.total > 0 && (
          <span className="rm-task__subs" aria-label={t.subtasks.count(subtasks.done, subtasks.total)}>
            {subtasks.done}/{subtasks.total}
          </span>
        )}
        {milestone && (
          <span className="rm-task__ms" title={t.roadmap.linkedTo(milestone.title)} aria-label={t.roadmap.linkedTo(milestone.title)}>
            <Icon name="diamond" size={10} />
          </span>
        )}
      </div>
      {open && (
        <ExpandedTask task={task} category={category} milestone={milestone} onCollapse={onCollapse} onOpen={() => openTask(task.id)} />
      )}
    </div>
  );
}

function ExpandedTask({
  task,
  category,
  milestone,
  onCollapse,
  onOpen,
}: {
  task: Task;
  category: Category | undefined;
  milestone: Milestone | undefined;
  onCollapse: () => void;
  onOpen: () => void;
}) {
  const overdue = isOverdue(task);
  return (
    <div className="rm-task__body" onPointerDown={(e) => e.stopPropagation()}>
      <div className="rm-task__meta">
        <span className={`badge${overdue ? ' badge--overdue' : ''}`}>
          <Icon name="clock" size={12} />
          {formatDay(task.dueAt!)}
        </span>
        {category && <span className="badge">{category.name}</span>}
        {milestone && (
          <span className="badge">
            <Icon name="diamond" size={11} />
            {milestone.title}
          </span>
        )}
        <span className={`prio prio--${task.priority}`}>{t.priority[task.priority]}</span>
      </div>
      <Section title={t.drawer.description}>
        {task.description?.trim() ? (
          <MarkdownView source={task.description} className="rm-task__desc" />
        ) : (
          <p className="muted">{t.roadmap.noDescription}</p>
        )}
      </Section>
      <Section title={t.subtasks.title}>
        <SubtasksPanel taskId={task.id} />
      </Section>
      <div className="rm-task__foot">
        <button className="btn btn--ghost btn--sm" onClick={onCollapse}>
          {t.roadmap.collapse}
        </button>
        <button className="btn btn--sm" onClick={onOpen}>
          {t.roadmap.openDetails}
        </button>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rm-task__section">
      <h4>{title}</h4>
      {children}
    </section>
  );
}

function BulkBar({
  count,
  taskIds,
  milestoneIds,
  categories,
  milestones,
  onArchive,
  onClear,
}: {
  count: number;
  taskIds: string[];
  milestoneIds: string[];
  categories: readonly Category[];
  milestones: readonly Milestone[];
  onArchive: () => void;
  onClear: () => void;
}) {
  const { actions } = useTaskData();
  const hasTasks = taskIds.length > 0;
  return (
    <div className="bulkbar" role="toolbar" aria-label={t.roadmap.bulkActions}>
      <span className="bulkbar__count">{t.roadmap.selected(count)}</span>
      {hasTasks && (
        <button className="btn btn--sm" onClick={() => void actions.completeTasks(taskIds)}>
          <Icon name="check" size={13} /> {t.roadmap.markDone}
        </button>
      )}
      {hasTasks && (
        <select
          className="input input--sm"
          aria-label={t.drawer.priority}
          value=""
          onChange={(e) => {
            const priority = e.target.value as Task['priority'];
            if (priority) void actions.updateTasks(taskIds, { priority });
          }}
        >
          <option value="">{t.roadmap.setPriority}</option>
          {(['high', 'med', 'low'] as const).map((p) => (
            <option key={p} value={p}>
              {t.priorityName[p]}
            </option>
          ))}
        </select>
      )}
      <select
        className="input input--sm"
        aria-label={t.drawer.category}
        value=""
        onChange={async (e) => {
          const categoryId = e.target.value;
          if (!categoryId) return;
          if (hasTasks) await actions.updateTasks(taskIds, { categoryId });
          for (const id of milestoneIds) await actions.updateMilestone(id, { categoryId });
        }}
      >
        <option value="">{t.roadmap.setCategory}</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      {hasTasks && (
        <select
          className="input input--sm"
          aria-label={t.drawer.milestone}
          value=""
          onChange={(e) => {
            const v = e.target.value;
            if (v) void actions.updateTasks(taskIds, { milestoneId: v === 'none' ? null : v });
          }}
        >
          <option value="">{t.roadmap.setMilestone}</option>
          <option value="none">{t.roadmap.noMilestone}</option>
          {milestones.map((m) => (
            <option key={m.id} value={m.id}>
              {m.title} · {formatDay(m.date)}
            </option>
          ))}
        </select>
      )}
      <button className="btn btn--sm btn--ghost btn--danger-text" onClick={onArchive}>
        <Icon name="archive" size={13} /> {t.roadmap.archive}
      </button>
      <button className="icon-btn icon-btn--sm" aria-label={t.roadmap.clearSelection} title={t.roadmap.clearSelection} onClick={onClear}>
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}
