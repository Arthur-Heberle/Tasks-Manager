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
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from 'react';
import {
  ROADMAP_AUTO_IN,
  ROADMAP_AUTO_OUT,
  ROADMAP_LAYOUTS,
  ROADMAP_SCALE_MAX,
  ROADMAP_SCALE_MIN,
  ROADMAP_ZOOMS,
  type Category,
  type Milestone,
  type RoadmapLayout,
  type RoadmapZoom,
  type Task,
} from '../../../shared/api.js';
import { useSettings } from '../../app/settings.js';
import { t } from '../../app/strings.js';
import { useToast } from '../../app/toast.js';
import { Checkbox } from '../shared/Checkbox.js';
import { dateInputFromIso, isOverdue } from '../shared/dates.js';
import { useConfirm } from '../shared/Dialog.js';
import { FilterChips } from '../shared/FilterChips.js';
import { filterTasks, quickAddCategoryId } from '../shared/filters.js';
import { Icon } from '../shared/Icon.js';
import { MarkdownView } from '../shared/Markdown.js';
import { SubtasksPanel } from '../shared/SubtasksPanel.js';
import { useTaskData } from '../useTaskData.js';
import { useViewState } from '../viewState.js';
import { MilestoneDialog } from './MilestoneDialog.js';
import { MilestonePanel } from './MilestonePanel.js';
import { StickyNotes } from './StickyNotes.js';
import { TaskDialog } from './TaskDialog.js';
import { EMPTY_SELECTION, clickSelection, pruneSelection, type Selection } from './selection.js';
import {
  anchoredScroll,
  autoZoom,
  buildSlots,
  clampScale,
  fullDate as formatFullDate,
  isMajorTick,
  lineRange,
  relativeDays,
  slotIndex,
  stepDays,
  tickLabel,
  stepScale,
  stickyLabel,
  wheelScale,
} from './timeline.js';

/** Item keys: tasks and milestones share one selection, so their ids get a prefix. */
const taskKey = (id: string) => `t:${id}`;
const milestoneKey = (id: string) => `m:${id}`;

type Item =
  | { key: string; kind: 'task'; date: Date; title: string; task: Task }
  | {
      key: string;
      kind: 'milestone';
      date: Date;
      title: string;
      milestone: Milestone;
    };

const LOCALE = 'en';

const groupLabel = (date: Date, zoom: RoadmapZoom) => stickyLabel(date, zoom, t.roadmap.weekOf, LOCALE);

/** "Thu, Dec 3" (with the year when it is not this year). */
const fullDate = (date: Date) => formatFullDate(date, LOCALE);

/** How long a task or milestone reached from a link stays highlighted on the line. */
const FLASH_MS = 1600;

/** First non-empty line of a markdown description, without the markdown marks. */
function summaryOf(description: string | null): string {
  const line = (description ?? '').split('\n').find((l) => l.trim() !== '') ?? '';
  return line
    .replace(/^\s*(#+|[-*+]|\d+\.|>)\s*/, '')
    .replace(/[*_`~]/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .trim();
}

/**
 * The Roadmap: dated tasks and milestones in date order along one line, vertical or horizontal (saved).
 * Task cards alternate sides of the line with their date on the other side; milestones are ◆ markers on
 * the line. Click a card to open it (several can be open). Drag along the line to change dates in zoom
 * units (day / week / month). Ctrl+click toggles a selection, Shift+click selects a range. Its own
 * category filter is saved.
 */
export function RoadmapView() {
  const { tasks, milestones, categories, categoryById, doneMilestones, subtaskCounts, noteCounts, version, actions } =
    useTaskData();
  const { filters: shared, openTaskId, openTask, closeTask } = useViewState();
  const { settings, update } = useSettings();
  const showToast = useToast();
  const confirm = useConfirm();
  const zoom = settings.roadmapZoom;
  const layout = settings.roadmapLayout;
  const vertical = layout === 'vertical';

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
    if ([...categoryIds].some((id) => !known.has(id)))
      saveFilter(new Set([...categoryIds].filter((id) => known.has(id))));
  }, [categories]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- optimistic date shift (until the refreshed data arrives) ----
  const [pending, setPending] = useState<{
    keys: ReadonlySet<string>;
    days: number;
    version: number;
  } | null>(null);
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
    for (const task of filterTasks(tasks, {
      categoryIds,
      search: shared.search,
    })) {
      if (task.dueAt)
        list.push({
          key: taskKey(task.id),
          kind: 'task',
          date: shifted(taskKey(task.id), task.dueAt),
          title: task.title,
          task,
        });
    }
    for (const m of milestones) {
      if (categoryIds.size && !categoryIds.has(m.categoryId)) continue;
      if (q && !m.title.toLocaleLowerCase().includes(q) && !(m.description ?? '').toLocaleLowerCase().includes(q))
        continue;
      list.push({
        key: milestoneKey(m.id),
        kind: 'milestone',
        date: shifted(milestoneKey(m.id), m.date),
        title: m.title,
        milestone: m,
      });
    }
    return list.sort(
      (a, b) =>
        a.date.getTime() - b.date.getTime() ||
        (a.kind === b.kind ? 0 : a.kind === 'task' ? -1 : 1) ||
        a.title.localeCompare(b.title),
    );
  }, [tasks, milestones, categoryIds, shared.search, shifted]);
  const order = useMemo(() => items.map((i) => i.key), [items]);
  const visibleKeys = useMemo(() => new Set(order), [order]);
  /** Active tasks per milestone (dated or not, filtered or not). */
  const linkedByMilestone = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const task of tasks) {
      if (!task.milestoneId) continue;
      const list = map.get(task.milestoneId);
      if (list) list.push(task);
      else map.set(task.milestoneId, [task]);
    }
    return map;
  }, [tasks]);
  const milestoneById = useMemo(() => new Map(milestones.map((m) => [m.id, m])), [milestones]);
  const taskKeys = useMemo(() => items.filter((i) => i.kind === 'task').map((i) => i.key), [items]);

  // ---- selection & open cards ----
  const [selection, setSelection] = useState<Selection>(EMPTY_SELECTION);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [dialog, setDialog] = useState<{ milestone?: Milestone } | null>(null);
  /** New-task dialog; `date` is a local yyyy-mm-dd (default today). */
  const [taskDialog, setTaskDialog] = useState<{ date?: string } | null>(null);
  /** The milestone whose linked-tasks panel is open (on the right, where the task drawer goes). */
  const [milestonePanel, setMilestonePanel] = useState<string | null>(null);
  const panelMilestone = milestonePanel ? milestoneById.get(milestonePanel) : undefined;
  /** The row that briefly flashes after being reached from a link. */
  const [flashKey, setFlashKey] = useState<string | null>(null);
  useEffect(() => {
    if (!flashKey) return;
    const timer = setTimeout(() => setFlashKey(null), FLASH_MS);
    return () => clearTimeout(timer);
  }, [flashKey]);
  // Only one panel on the right: opening a task's drawer closes the milestone panel.
  useEffect(() => {
    if (openTaskId) setMilestonePanel(null);
  }, [openTaskId]);
  // The milestone was deleted (here or by Claude): close its panel.
  useEffect(() => {
    if (milestonePanel && !panelMilestone) setMilestonePanel(null);
  }, [milestonePanel, panelMilestone]);
  useEffect(() => {
    const visible = new Set(order);
    setSelection((s) => pruneSelection(s, visible));
    setOpen((prev) =>
      [...prev].every((k) => visible.has(k)) ? prev : new Set([...prev].filter((k) => visible.has(k))),
    );
  }, [order]);

  const allOpen = taskKeys.length > 0 && taskKeys.every((k) => open.has(k));
  const toggleCard = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const selectedTaskIds = [...selection.ids].filter((k) => k.startsWith('t:')).map((k) => k.slice(2));
  const selectedMilestoneIds = [...selection.ids].filter((k) => k.startsWith('m:')).map((k) => k.slice(2));

  const onItemClick = (item: Item, e: MouseEvent | { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => {
    const next = clickSelection(selection, item.key, order, {
      ctrl: e.ctrlKey || e.metaKey,
      shift: e.shiftKey,
    });
    if (next) return setSelection(next);
    setSelection({ ids: new Set(), anchor: item.key });
    if (item.kind === 'task') toggleCard(item.key);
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
      showToast({
        message: t.roadmap.archivedMany(ids.length),
        action: { label: t.undo, run: () => void actions.restoreTasks(ids) },
      });
    }
    setSelection(EMPTY_SELECTION);
  };

  // Esc closes the milestone panel, then clears the selection, then closes the open cards; Delete archives the selection.
  // Not while typing or in a dialog.
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e: KeyboardEvent) => {
    if (e.defaultPrevented || openTaskId || dialog || taskDialog || document.querySelector('.modal')) return;
    const el = e.target as HTMLElement | null;
    if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return;
    if (e.key === 'Escape') {
      if (milestonePanel) setMilestonePanel(null);
      else if (selection.ids.size) setSelection(EMPTY_SELECTION);
      else if (open.size) setOpen(new Set());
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

  // ---- the calendar line: one tick per day / week / month, up to 1 year from now (or the last item) ----
  const slots = useMemo(() => {
    const { start, end } = lineRange(
      new Date(),
      tasks.map((x) => new Date(x.createdAt)),
      items.map((i) => i.date),
    );
    return buildSlots(start, end, zoom);
  }, [tasks, items, zoom]);

  // ---- scrolling: sticky date, jump to today ----
  const scroller = useRef<HTMLDivElement>(null);
  const [sticky, setSticky] = useState('');
  const rows = () => [...(scroller.current?.querySelectorAll<HTMLElement>('.rm-row[data-date]') ?? [])];
  const stickyEdge = () => {
    const el = scroller.current!;
    const box = el.getBoundingClientRect();
    if (!vertical) return box.left;
    return box.top + (el.querySelector('.rm__sticky')?.getBoundingClientRect().height ?? 0);
  };
  const updateSticky = () => {
    if (!scroller.current) return;
    const edge = stickyEdge();
    const all = rows();
    const first =
      all.find((r) => {
        const b = r.getBoundingClientRect();
        return (vertical ? b.bottom : b.right) > edge;
      }) ?? all.at(-1);
    const label = first ? groupLabel(new Date(first.dataset.date!), zoom) : '';
    setSticky((prev) => (prev === label ? prev : label));
  };
  const scrollToToday = (smooth = false) => scrollToDate(new Date(), smooth);
  /** Scrolls the tick of `date`'s day / week / month to the start of the view. */
  const scrollToDate = (date: Date, smooth = false) => {
    const el = scroller.current;
    if (!el) return;
    const row = el.querySelector<HTMLElement>(`.rm-row--tick[data-slot="${slotIndex(slots, date)}"]`);
    if (!row) return;
    const box = el.getBoundingClientRect();
    const b = row.getBoundingClientRect();
    const pos = vertical
      ? Math.max(0, b.top - stickyEdge() + el.scrollTop - 12)
      : Math.max(0, b.left - box.left + el.scrollLeft - 24);
    if (smooth && el.scrollTo) el.scrollTo({ [vertical ? 'top' : 'left']: pos, behavior: 'smooth' });
    else if (vertical) el.scrollTop = pos;
    else el.scrollLeft = pos;
  };
  /**
   * Scrolls the row of `key` (a task or milestone) into the middle of the view. In the horizontal layout
   * it is centred in the part not covered by the panel on the right.
   */
  const scrollToKey = (key: string, smooth = true) => {
    const el = scroller.current;
    const row = el?.querySelector<HTMLElement>(`.rm-row[data-key="${key}"]`);
    if (!el || !row) return;
    const box = el.getBoundingClientRect();
    const b = row.getBoundingClientRect();
    let pos: number;
    if (vertical) {
      const top = stickyEdge();
      const room = box.bottom - top;
      pos = b.top - top + el.scrollTop - Math.max(0, (room - b.height) / 2);
    } else {
      const panel = Math.min(520, window.innerWidth * 0.92);
      const covered = Math.max(0, box.right - (window.innerWidth - panel));
      const room = Math.max(b.width, el.clientWidth - covered);
      pos = b.left - box.left + el.scrollLeft - Math.max(0, (room - b.width) / 2);
    }
    pos = Math.max(0, pos);
    if (smooth && el.scrollTo) el.scrollTo({ [vertical ? 'top' : 'left']: pos, behavior: 'smooth' });
    else if (vertical) el.scrollTop = pos;
    else el.scrollLeft = pos;
  };
  /** Opens a milestone's linked-tasks panel; from a task's chip it also goes to the milestone on the line. */
  const openMilestonePanel = (id: string, goTo = false) => {
    closeTask();
    setMilestonePanel(id);
    const key = milestoneKey(id);
    if (goTo && visibleKeys.has(key)) {
      scrollToKey(key);
      setFlashKey(key);
    }
  };
  /** From the milestone panel: go to the task on the line (when it is there) and open its drawer. */
  const goToTask = (task: Task) => {
    setMilestonePanel(null);
    const key = taskKey(task.id);
    if (visibleKeys.has(key)) {
      scrollToKey(key);
      setFlashKey(key);
    }
    openTask(task.id);
  };
  /** Date to keep in view after an automatic time-scale switch (instead of jumping to today). */
  const focusAfterSwitch = useRef<Date | null>(null);
  // Open at today, and jump back there when the zoom or layout changes.
  useLayoutEffect(() => {
    const focus = focusAfterSwitch.current;
    focusAfterSwitch.current = null;
    scrollToDate(focus ?? new Date());
    updateSticky();
  }, [zoom, layout]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => updateSticky(), [items, open]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- visual zoom (scale), saved per layout ----
  // The scale is painted directly on the timeline every animation frame (smooth), and only committed to
  // React state / settings once it settles. `live` is what is on screen right now.
  const [scale, setScaleState] = useState(settings.roadmapScale[layout]);
  const live = useRef(scale);
  const innerRef = useRef<HTMLDivElement>(null);
  const scaleLabel = useRef<HTMLSpanElement>(null);
  const latestSettings = useRef(settings);
  latestSettings.current = settings;
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const anim = useRef<{
    to: number;
    at: { x: number; y: number };
    raf: number;
  } | null>(null);
  const cancelAnim = () => {
    if (anim.current?.raf) cancelAnimationFrame(anim.current.raf);
    anim.current = null;
  };
  useEffect(() => () => (clearTimeout(saveTimer.current), cancelAnim()), []);
  // Each layout keeps its own scale.
  useLayoutEffect(() => {
    cancelAnim();
    live.current = settings.roadmapScale[layout];
    setScaleState(live.current);
  }, [layout]); // eslint-disable-line react-hooks/exhaustive-deps
  // The % label is written directly (it changes every animation frame); React never owns its text.
  useLayoutEffect(() => {
    if (scaleLabel.current) scaleLabel.current.textContent = `${Math.round(live.current * 100)}%`;
  });
  /** Where the scale is heading (the animation target), or what is on screen. */
  const targetScale = () => anim.current?.to ?? live.current;
  /** Paints `next` now, keeping the content point at `at` (px inside the scroller) in place. */
  const paint = (next: number, at: { x: number; y: number }) => {
    const el = scroller.current;
    const from = live.current;
    if (next === from) return;
    if (innerRef.current) innerRef.current.style.zoom = String(next);
    live.current = next;
    if (el) {
      el.scrollLeft = anchoredScroll(el.scrollLeft, at.x, from, next);
      el.scrollTop = anchoredScroll(el.scrollTop, at.y, from, next);
    }
    if (scaleLabel.current) scaleLabel.current.textContent = `${Math.round(next * 100)}%`;
  };
  /** Commits the settled scale to React state and saves it (debounced). */
  const commit = (value: number) => {
    setScaleState(value);
    updateSticky();
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const current = latestSettings.current.roadmapScale;
      if (current[layout] !== value) void update({ roadmapScale: { ...current, [layout]: value } });
    }, 300);
  };
  /** Eases the on-screen scale toward `to` (exponential smoothing, ~150 ms). */
  const animateTo = (to: number, at: { x: number; y: number }) => {
    const a = anim.current ?? { to, at, raf: 0 };
    a.to = to;
    a.at = at;
    anim.current = a;
    if (a.raf) return;
    const step = () => {
      const cur = live.current;
      const next = Math.abs(a.to - cur) < 0.003 ? a.to : cur + (a.to - cur) * 0.3;
      paint(next, a.at);
      if (next !== a.to) {
        a.raf = requestAnimationFrame(step);
      } else {
        anim.current = null;
        commit(next);
      }
    };
    a.raf = requestAnimationFrame(step);
  };
  /** `raw` may go past the limits: with auto time scale on, that is what switches Day / Week / Month. */
  const applyScale = (raw: number, cursor?: { x: number; y: number }) => {
    const el = scroller.current;
    const at = cursor ?? {
      x: (el?.clientWidth ?? 0) / 2,
      y: (el?.clientHeight ?? 0) / 2,
    };
    // Auto time scale: below 50% / above 200% switch Day / Week / Month and go back to 100%, keeping the
    // date under the cursor (or the centre) in view.
    const switchTo = settings.roadmapAutoScale ? autoZoom(zoom, raw, ROADMAP_AUTO_OUT, ROADMAP_AUTO_IN) : null;
    if (switchTo) {
      cancelAnim();
      if (el) {
        const box = el.getBoundingClientRect();
        const spot = vertical ? box.top + at.y : box.left + at.x;
        let date: string | undefined;
        for (const row of rows()) {
          const b = row.getBoundingClientRect();
          if ((vertical ? b.top : b.left) > spot) break;
          date = row.dataset.date;
        }
        focusAfterSwitch.current = date ? new Date(date) : null;
      }
      clearTimeout(saveTimer.current);
      live.current = 1;
      if (innerRef.current) innerRef.current.style.zoom = '1';
      setScaleState(1);
      void update({
        roadmapZoom: switchTo,
        roadmapScale: { ...latestSettings.current.roadmapScale, [layout]: 1 },
      });
      return;
    }
    const next = clampScale(raw, ROADMAP_SCALE_MIN, ROADMAP_SCALE_MAX);
    if (next === targetScale()) return;
    animateTo(next, at);
  };
  const applyScaleRef = useRef(applyScale);
  applyScaleRef.current = applyScale;
  // Ctrl + wheel (and touchpad pinch) zooms toward the cursor. Native listener: React's is passive.
  // Wheel steps accumulate on the animation target, so fast scrolling stays smooth.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const box = el.getBoundingClientRect();
      const lines = e.deltaMode === 1 ? 40 : 1; // Firefox-style line deltas
      applyScaleRef.current(wheelScale(targetScale(), e.deltaY * lines), {
        x: e.clientX - box.left,
        y: e.clientY - box.top,
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const canZoomIn = scale < ROADMAP_SCALE_MAX || (settings.roadmapAutoScale && zoom !== 'day');
  const canZoomOut = scale > ROADMAP_SCALE_MIN || (settings.roadmapAutoScale && zoom !== 'month');
  /** Buttons step from where the zoom is heading; at 200% the + goes past it (auto switch). */
  const zoomButton = (dir: 1 | -1) => {
    const from = targetScale();
    if (dir > 0 && from >= ROADMAP_SCALE_MAX) return applyScale(ROADMAP_SCALE_MAX + 0.01);
    applyScale(stepScale(from, dir));
  };

  // ---- drag along the line: the item moves tick by tick; its date beside the line follows ----
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const [drag, setDrag] = useState<{
    keys: ReadonlySet<string>;
    active: string;
    delta: number;
    days: number;
  } | null>(null);
  /** Where the dragged item's node sat on the line (content px) and its slot, when the drag started. */
  const dragOrigin = useRef<{ pos: number; slot: number; date: Date } | null>(null);
  const justDragged = useRef(false);
  const along = (d: { x: number; y: number }) => (vertical ? d.y : d.x);
  /** Position along the line, in scrolled-content px. `edge` = start edge (ticks) or centre (nodes). */
  const linePos = (el: Element, edge: 'start' | 'center') => {
    const sc = scroller.current!;
    const box = sc.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    return vertical
      ? b.top + (edge === 'center' ? b.height / 2 : 0) - box.top + sc.scrollTop
      : b.left + (edge === 'center' ? b.width / 2 : 0) - box.left + sc.scrollLeft;
  };
  /** The slot whose part of the line contains `pos`. */
  const slotAt = (pos: number) => {
    let slot = 0;
    for (const tick of scroller.current?.querySelectorAll<HTMLElement>('.rm-row--tick') ?? []) {
      if (linePos(tick, 'start') > pos) break;
      slot = Number(tick.dataset.slot);
    }
    return slot;
  };
  /** Whole days the active item moves when dragged by `delta` px. */
  const dragDays = (delta: number) => {
    const origin = dragOrigin.current;
    if (!origin) return 0;
    return stepDays(origin.date, slotAt(origin.pos + delta) - origin.slot, zoom);
  };
  const groupFor = (key: string): ReadonlySet<string> =>
    selection.ids.has(key) && selection.ids.size > 1 ? selection.ids : new Set([key]);
  const onDragStart = ({ active }: DragStartEvent) => {
    const key = String(active.id);
    const item = items.find((i) => i.key === key);
    // A task's node, or the milestone marker itself (it sits on the line).
    const row = scroller.current?.querySelector(`.rm-row[data-key="${key}"]`);
    const node = row?.querySelector('.rm-node') ?? row?.querySelector('.rm-milestone');
    dragOrigin.current =
      item && node
        ? {
            pos: linePos(node, 'center'),
            slot: slotIndex(slots, item.date),
            date: item.date,
          }
        : null;
    setDrag({ keys: groupFor(key), active: key, delta: 0, days: 0 });
  };
  const onDragMove = ({ delta }: DragMoveEvent) => {
    const px = along(delta);
    const days = dragDays(px);
    setDrag((d) => (d ? { ...d, delta: px, days } : d));
  };
  const onDragEnd = ({ active, delta }: DragEndEvent) => {
    const keys = groupFor(String(active.id));
    const days = dragDays(along(delta));
    dragOrigin.current = null;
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
  const onDragCancel = () => {
    dragOrigin.current = null;
    setDrag(null);
  };
  /** While dragging, an item's row follows the pointer along the line and shows the date it would get. */
  const dragView = (item: Item): { style?: CSSProperties; date: Date } => {
    if (!drag?.keys.has(item.key)) return { date: item.date };
    const px = drag.delta / live.current;
    const date = new Date(item.date);
    date.setDate(date.getDate() + drag.days);
    return {
      style: {
        transform: vertical ? `translateY(${px}px)` : `translateX(${px}px)`,
      },
      date,
    };
  };
  const click = (item: Item) => (e: MouseEvent) => {
    if (justDragged.current) return;
    onItemClick(item, e);
  };

  // ---- the line: a tick per slot, then that slot's items ----
  const todaySlot = slotIndex(slots, new Date());
  const rowsOut: ReactNode[] = [];
  let next = 0;
  let taskCount = 0; // task cards alternate sides; milestones sit on the line
  slots.forEach((slot, si) => {
    rowsOut.push(
      <li
        key={`s:${si}`}
        className={`rm-row rm-row--tick${isMajorTick(slot, zoom) ? ' is-major' : ''}${si === todaySlot ? ' is-today' : ''}`}
        data-slot={si}
        data-date={slot.toISOString()}
      >
        <span className="rm-tick" aria-hidden="true" />
        <span className="rm-tick__label">
          {si === todaySlot && zoom === 'day' ? t.roadmap.today : tickLabel(slot, zoom, LOCALE)}
        </span>
      </li>,
    );
    const until = slots[si + 1]?.getTime() ?? Infinity;
    for (; next < items.length && items[next]!.date.getTime() < until; next++) {
      const item = items[next]!;
      const selected = selection.ids.has(item.key);
      const dragging = drag?.keys.has(item.key) ?? false;
      const view = dragView(item);
      if (item.kind === 'milestone') {
        rowsOut.push(
          <MilestoneRow
            key={item.key}
            item={item}
            date={view.date}
            category={categoryById.get(item.milestone.categoryId)}
            linked={linkedByMilestone.get(item.milestone.id)?.length ?? 0}
            selected={selected}
            dragging={dragging}
            flash={flashKey === item.key}
            panelOpen={milestonePanel === item.milestone.id}
            done={doneMilestones.has(item.milestone.id)}
            style={view.style}
            onClick={click(item)}
            onOpenLinked={() =>
              milestonePanel === item.milestone.id
                ? setMilestonePanel(null)
                : openMilestonePanel(item.milestone.id)
            }
          />,
        );
        continue;
      }
      const side = taskCount++ % 2 === 0 ? 'a' : 'b';
      const milestone = item.task.milestoneId ? milestoneById.get(item.task.milestoneId) : undefined;
      rowsOut.push(
        <TaskRow
          key={item.key}
          item={item}
          side={side}
          date={view.date}
          category={categoryById.get(item.task.categoryId)}
          milestone={milestone}
          milestoneDone={milestone !== undefined && doneMilestones.has(milestone.id)}
          milestoneColor={milestone ? categoryById.get(milestone.categoryId)?.color : undefined}
          flash={flashKey === item.key}
          onOpenMilestone={() => milestone && openMilestonePanel(milestone.id, true)}
          subtasks={subtaskCounts[item.task.id]}
          noteCount={noteCounts[item.task.id] ?? 0}
          selected={selected}
          open={open.has(item.key)}
          dragging={dragging}
          style={view.style}
          onClick={click(item)}
          onToggleDone={(done) =>
            void (done ? actions.completeTask(item.task.id) : actions.uncompleteTask(item.task.id))
          }
          onOpenDetails={() => openTask(item.task.id)}
        />,
      );
    }
  });

  const anyFilter = categoryIds.size > 0 || shared.search.trim() !== '';

  return (
    <div className="roadmap-view">
      <div className="toolbar">
        <FilterChips selected={categoryIds} onToggle={toggleCategory} onClear={() => saveFilter(new Set())} />
        <div className="roadmap-tools">
          <div className="segmented" role="radiogroup" aria-label={t.roadmap.layout}>
            {ROADMAP_LAYOUTS.map((l: RoadmapLayout) => (
              <button
                key={l}
                role="radio"
                aria-checked={layout === l}
                className={layout === l ? 'is-on' : ''}
                onClick={() => layout !== l && void update({ roadmapLayout: l })}
              >
                {t.roadmap.layoutName[l]}
              </button>
            ))}
          </div>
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
          <div className="segmented rm-scale" role="group" aria-label={t.roadmap.scale}>
            <button
              aria-label={t.roadmap.zoomOut}
              title={t.roadmap.zoomOut}
              disabled={!canZoomOut}
              onClick={() => zoomButton(-1)}
            >
              −
            </button>
            <button
              className="rm-scale__value"
              aria-label={t.roadmap.resetZoom}
              title={t.roadmap.resetZoom}
              onClick={() => applyScale(1)}
            >
              <span ref={scaleLabel} />
            </button>
            <button
              aria-label={t.roadmap.zoomIn}
              title={t.roadmap.zoomIn}
              disabled={!canZoomIn}
              onClick={() => zoomButton(1)}
            >
              +
            </button>
          </div>
          <label className="rm-auto" title={t.roadmap.autoScaleHint}>
            <input
              type="checkbox"
              checked={settings.roadmapAutoScale}
              onChange={(e) => void update({ roadmapAutoScale: e.target.checked })}
            />
            {t.roadmap.autoScale}
          </label>
          <button className="btn btn--ghost btn--sm" onClick={() => scrollToToday(true)}>
            {t.roadmap.today}
          </button>
          <button
            className="btn btn--ghost btn--sm"
            disabled={taskKeys.length === 0}
            onClick={() => setOpen(allOpen ? new Set() : new Set(taskKeys))}
          >
            {allOpen ? t.roadmap.closeAll : t.roadmap.openAll}
          </button>
          <button className="btn btn--sm" onClick={() => setTaskDialog({})}>
            <Icon name="plus" size={13} /> {t.roadmap.newTask}
          </button>
          <button className="btn btn--primary btn--sm" onClick={() => setDialog({})}>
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

      {items.length === 0 && <p className="rm-empty muted">{anyFilter ? t.roadmap.noMatches : t.roadmap.empty}</p>}
      <DndContext
        sensors={sensors}
        onDragStart={onDragStart}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onDragCancel={onDragCancel}
      >
        <div
          className={`rm rm--${layout}`}
          ref={scroller}
          role="region"
          aria-label={t.roadmap.label}
          onScroll={updateSticky}
          onDoubleClick={(e) => {
            // Only empty space on the line: not a card, a milestone or the sticky date.
            if ((e.target as HTMLElement).closest('.rm-card, .rm-milestone, .rm__sticky')) return;
            // The new task gets the date of the nearest item before the clicked spot (today if none).
            const at = vertical ? e.clientY : e.clientX;
            let date: string | undefined;
            for (const row of rows()) {
              const b = row.getBoundingClientRect();
              if ((vertical ? b.top : b.left) > at) break;
              date = row.dataset.date;
            }
            setTaskDialog({ date: date ? dateInputFromIso(date) : undefined });
          }}
        >
          <div className="rm__inner" ref={innerRef} style={{ zoom: live.current }}>
            <div className="rm__sticky" aria-live="polite">
              {sticky}
            </div>
            <ol className="rm__line">{rowsOut}</ol>
          </div>
        </div>
      </DndContext>
      <p className="roadmap__hint muted">{t.roadmap.hint}</p>

      {taskDialog && (
        <TaskDialog
          date={taskDialog.date}
          defaultCategoryId={quickAddCategoryId(categoryIds, categories)}
          onClose={() => setTaskDialog(null)}
        />
      )}
      {panelMilestone && (
        <MilestonePanel
          milestone={panelMilestone}
          category={categoryById.get(panelMilestone.categoryId)}
          linked={linkedByMilestone.get(panelMilestone.id) ?? []}
          isOnLine={(task) => visibleKeys.has(taskKey(task.id))}
          done={doneMilestones.has(panelMilestone.id)}
          onGoTo={goToTask}
          onEdit={() => setDialog({ milestone: panelMilestone })}
          onClose={() => setMilestonePanel(null)}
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

/** The date beside the line, on the other side from the card. */
function When({ date, overdue }: { date: Date; overdue?: boolean }) {
  return (
    <div className="rm-when">
      <span className={`rm-when__date${overdue ? ' is-overdue' : ''}`}>{fullDate(date)}</span>
      <span className="rm-when__rel">{t.roadmap.relative(relativeDays(date))}</span>
    </div>
  );
}

/** A milestone: a marker centred on the line. Click = edit; the arrow opens its linked tasks. */
function MilestoneRow({
  item,
  date,
  category,
  linked,
  selected,
  dragging,
  flash,
  panelOpen,
  done,
  style,
  onClick,
  onOpenLinked,
}: {
  item: Extract<Item, { kind: 'milestone' }>;
  /** Shown in the marker: the item's date, or while dragging the date it would get. */
  date: Date;
  category: Category | undefined;
  linked: number;
  selected: boolean;
  dragging: boolean;
  flash: boolean;
  panelOpen: boolean;
  /** All its linked tasks are done. */
  done: boolean;
  style: CSSProperties | undefined;
  onClick: (e: MouseEvent) => void;
  onOpenLinked: () => void;
}) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id: item.key });
  const color = category?.color ?? 'var(--muted)';
  const label = t.roadmap.milestoneLabel(item.title, fullDate(item.date), done);
  return (
    <li
      className={`rm-row rm-row--milestone${dragging ? ' is-dragging' : ''}${flash ? ' is-flash' : ''}`}
      data-key={item.key}
      data-date={item.date.toISOString()}
      style={style}
    >
      <div
        className={`rm-milestone${done ? ' is-done' : ''}${selected ? ' is-selected' : ''}${panelOpen ? ' is-panel-open' : ''}`}
        style={{ ['--cat' as string]: color }}
      >
        <button
          ref={setNodeRef}
          {...attributes}
          {...listeners}
          type="button"
          aria-label={label}
          aria-pressed={selected}
          title={label}
          className="rm-milestone__main"
          onClick={onClick}
        >
          <span className="rm-milestone__kicker">
            {done ? <Icon name="check" size={13} /> : <span className="rm-milestone__gem" aria-hidden="true" />}
            {t.drawer.milestone}
            {done && ` · ${t.milestone.done}`}
          </span>
          <span className="rm-milestone__title">{item.title}</span>
          <span className="rm-milestone__when">
            {fullDate(date)} · {t.roadmap.relative(relativeDays(date))}
          </span>
          {linked > 0 && <span className="rm-milestone__count">{t.milestone.linkedTasks(linked)}</span>}
        </button>
        <button
          type="button"
          className="rm-milestone__chev"
          aria-label={t.roadmap.linkedTasksOf(item.title)}
          title={t.milestone.linkedTitle}
          aria-expanded={panelOpen}
          onClick={(e) => {
            e.stopPropagation();
            onOpenLinked();
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <Icon name="chevron" size={18} />
        </button>
      </div>
    </li>
  );
}

function TaskRow({
  item,
  side,
  date,
  category,
  milestone,
  milestoneDone,
  milestoneColor,
  flash,
  onOpenMilestone,
  subtasks,
  noteCount,
  selected,
  open,
  dragging,
  style,
  onClick,
  onToggleDone,
  onOpenDetails,
}: {
  item: Extract<Item, { kind: 'task' }>;
  side: 'a' | 'b';
  /** Shown beside the line: the due date, or while dragging the date it would get. */
  date: Date;
  category: Category | undefined;
  milestone: Milestone | undefined;
  milestoneDone: boolean;
  /** The linked milestone's category color, for its chip. */
  milestoneColor: string | undefined;
  flash: boolean;
  onOpenMilestone: () => void;
  subtasks: { done: number; total: number } | undefined;
  noteCount: number;
  selected: boolean;
  open: boolean;
  dragging: boolean;
  style: CSSProperties | undefined;
  onClick: (e: MouseEvent) => void;
  onToggleDone: (done: boolean) => void;
  onOpenDetails: () => void;
}) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id: item.key });
  const { settings } = useSettings();
  const task = item.task;
  // Same rule as the Board: only the priorities chosen in Settings show on a closed card.
  const showPriority = settings.visiblePriorities.includes(task.priority);
  const [addingNote, setAddingNote] = useState(false);
  const stopAdding = useCallback(() => setAddingNote(false), []);
  const done = task.status === 'done';
  const summary = summaryOf(task.description);
  const color = category?.color ?? 'var(--muted)';
  return (
    <li
      className={`rm-row rm-row--${side} rm-row--task${dragging ? ' is-dragging' : ''}${flash ? ' is-flash' : ''}`}
      data-key={item.key}
      data-date={item.date.toISOString()}
      style={style}
    >
      <span className={`rm-node rm-node--${task.status}`} aria-hidden="true" />
      <When date={date} overdue={!dragging && isOverdue(task)} />
      <div className="rm-cardwrap">
        {/* Notes sit on top of the card, outside it; the card keeps its normal shape. */}
        <StickyNotes taskId={task.id} count={noteCount} adding={addingNote} onAddDone={stopAdding} />
        <div
          className={['rm-card', done && 'rm-card--done', open && 'rm-card--open', selected && 'is-selected']
            .filter(Boolean)
            .join(' ')}
          style={{ ['--cat' as string]: color }}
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
            className="rm-card__head"
            onClick={onClick}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick(e as unknown as MouseEvent);
              }
            }}
          >
            <span className="rm-card__main">
              <span className="rm-card__meta">
                <Checkbox
                  checked={done}
                  onChange={onToggleDone}
                  label={done ? t.markNotDone(task.title) : t.markDone(task.title)}
                />
                <span className={`rm-pill rm-pill--${task.status}`}>{t.status[task.status]}</span>
                {showPriority && <span className={`prio prio--${task.priority}`}>{t.priority[task.priority]}</span>}
                {category && <span className="rm-card__cat">{category.name}</span>}
                {milestone && (
                  <button
                    type="button"
                    className={`rm-card__ms${milestoneDone ? ' is-done' : ''}`}
                    style={{ ['--ms' as string]: milestoneColor ?? 'var(--muted)' }}
                    aria-label={t.roadmap.showMilestone(milestone.title, milestoneDone)}
                    title={t.roadmap.showMilestone(milestone.title, milestoneDone)}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenMilestone();
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <Icon name={milestoneDone ? 'check' : 'diamond'} size={11} />
                    <span className="rm-card__ms-title">{milestone.title}</span>
                  </button>
                )}
                {subtasks && subtasks.total > 0 && (
                  <span className="rm-card__subs" aria-label={t.subtasks.count(subtasks.done, subtasks.total)}>
                    {subtasks.done}/{subtasks.total}
                  </span>
                )}
                <button
                  type="button"
                  className={`rm-card__note badge badge--button${noteCount ? '' : ' is-empty'}`}
                  aria-label={t.roadmap.addNote(item.title)}
                  title={noteCount ? t.notesCount(noteCount) : t.notes.add}
                  onClick={(e) => {
                    e.stopPropagation();
                    setAddingNote(true);
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                >
                  <Icon name="note" size={12} />
                  {noteCount > 0 && noteCount}
                </button>
              </span>
              <span className="rm-card__title">{item.title}</span>
              {summary && <span className="rm-card__summary">{summary}</span>}
            </span>
            <Icon name="chevron" size={18} className={`rm-card__chev${open ? ' is-open' : ''}`} />
          </div>
          {open && (
            <CardBody
              task={task}
              category={category}
              milestone={milestone}
              subtasks={subtasks}
              onOpenDetails={onOpenDetails}
            />
          )}
        </div>
      </div>
    </li>
  );
}

function CardBody({
  task,
  category,
  milestone,
  subtasks,
  onOpenDetails,
}: {
  task: Task;
  category: Category | undefined;
  milestone: Milestone | undefined;
  subtasks: { done: number; total: number } | undefined;
  onOpenDetails: () => void;
}) {
  const pct = subtasks && subtasks.total > 0 ? Math.round((subtasks.done / subtasks.total) * 100) : null;
  return (
    <div className="rm-card__body" onPointerDown={(e) => e.stopPropagation()}>
      {task.description?.trim() ? (
        <MarkdownView source={task.description} className="rm-card__desc" />
      ) : (
        <p className="muted rm-card__desc">{t.roadmap.noDescription}</p>
      )}
      <dl className="rm-card__grid">
        <div>
          <dt>{t.drawer.due}</dt>
          <dd className={isOverdue(task) ? 'is-overdue' : undefined}>{fullDate(new Date(task.dueAt!))}</dd>
        </div>
        <div>
          <dt>{t.drawer.category}</dt>
          <dd>{category?.name ?? '—'}</dd>
        </div>
        <div>
          <dt>{t.drawer.milestone}</dt>
          <dd>{milestone?.title ?? t.drawer.noMilestone}</dd>
        </div>
      </dl>
      {pct !== null && (
        <div className="rm-progress">
          <div className="rm-progress__label">
            <span>{t.roadmap.progress}</span>
            <span>{t.subtasks.count(subtasks!.done, subtasks!.total)}</span>
          </div>
          <div className="rm-progress__track">
            <div className="rm-progress__bar" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}
      <section className="rm-card__section">
        <h4>{t.subtasks.title}</h4>
        <SubtasksPanel taskId={task.id} />
      </section>
      <div className="rm-card__foot">
        <span className={`rm-tag prio prio--${task.priority}`}>
          {t.roadmap.priorityTag(t.priorityName[task.priority])}
        </span>
        <button className="btn btn--sm" onClick={onOpenDetails}>
          {t.roadmap.openDetails}
        </button>
      </div>
    </div>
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
            if (v)
              void actions.updateTasks(taskIds, {
                milestoneId: v === 'none' ? null : v,
              });
          }}
        >
          <option value="">{t.roadmap.setMilestone}</option>
          <option value="none">{t.roadmap.noMilestone}</option>
          {milestones.map((m) => (
            <option key={m.id} value={m.id}>
              {m.title} · {fullDate(new Date(m.date))}
            </option>
          ))}
        </select>
      )}
      <button className="btn btn--sm btn--ghost btn--danger-text" onClick={onArchive}>
        <Icon name="archive" size={13} /> {t.roadmap.archive}
      </button>
      <button
        className="icon-btn icon-btn--sm"
        aria-label={t.roadmap.clearSelection}
        title={t.roadmap.clearSelection}
        onClick={onClear}
      >
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}
