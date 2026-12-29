import {
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
  useViewport,
  type Connection,
  type Edge,
  type Viewport,
} from '@xyflow/react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from 'react';
import {
  BLACKBOARD_ZOOM_MAX,
  BLACKBOARD_ZOOM_MIN,
  type BoardArrow,
  type BoardPoint,
  type BoardPosition,
  type Milestone,
} from '../../../shared/api.js';
import { useSettings } from '../../app/settings.js';
import { t } from '../../app/strings.js';
import { useToast } from '../../app/toast.js';
import { MilestoneDialog } from '../roadmap/MilestoneDialog.js';
import { stepScale } from '../roadmap/timeline.js';
import { useConfirm } from '../shared/Dialog.js';
import { FilterChips } from '../shared/FilterChips.js';
import { filterTasks, quickAddCategoryId } from '../shared/filters.js';
import { Icon } from '../shared/Icon.js';
import { useTaskData } from '../useTaskData.js';
import { useViewState } from '../viewState.js';
import { ChalkArrow, DrawingArrow, type ArrowEdge } from './ChalkArrow.js';
import { DraftNode, MilestoneNode, TaskNode, isSelectClick, type BoardNode } from './nodes.js';
import { centered, placeMissing } from './placement.js';

/** Tasks and milestones share the canvas, so node ids get a prefix. */
const nodeId = (kind: BoardPosition['kind'], id: string) => `${kind}:${id}`;
const itemId = (node: string) => node.slice(node.indexOf(':') + 1);
const DRAFT = 'draft';

// Stable references: the canvas warns and remounts everything when these change.
const nodeTypes = { task: TaskNode, milestone: MilestoneNode, draft: DraftNode };
const edgeTypes = { chalk: ChalkArrow };
const isTaskToMilestone = (c: Connection | Edge) => c.source.startsWith('task:') && c.target.startsWith('milestone:');

/**
 * The Board: an endless blackboard. Every active task and milestone floats where the user left it, with a
 * chalk arrow from each task to its milestone. Double-click adds a task; its own category filter is saved.
 */
export function BlackboardView() {
  return (
    <ReactFlowProvider>
      <Blackboard />
    </ReactFlowProvider>
  );
}

function Blackboard() {
  const { tasks, milestones, categories, positions, arrows, actions } = useTaskData();
  const { filters: shared, openTaskId } = useViewState();
  const { settings, update } = useSettings();
  const showToast = useToast();
  const confirm = useConfirm();
  const flow = useReactFlow<BoardNode, ArrowEdge>();
  const canvas = useRef<HTMLDivElement>(null);
  const [dialog, setDialog] = useState<{ milestone?: Milestone } | null>(null);
  const [draft, setDraft] = useState<BoardPoint | null>(null);

  // ---- own, saved category filter ----
  const known = useMemo(() => new Set(categories.map((c) => c.id)), [categories]);
  // A deleted category drops out of the filter.
  const categoryIds = useMemo<ReadonlySet<string>>(
    () => new Set(settings.blackboardCategoryFilter.filter((id) => known.has(id))),
    [settings.blackboardCategoryFilter, known],
  );
  const saveFilter = (next: ReadonlySet<string>) => void update({ blackboardCategoryFilter: [...next] });
  const toggleCategory = (id: string) => {
    const next = new Set(categoryIds);
    if (!next.delete(id)) next.add(id);
    saveFilter(next);
  };

  // ---- visible items: a milestone also stays while a visible task links to it, so no arrow is lost ----
  const filters = useMemo(() => ({ categoryIds, search: shared.search }), [categoryIds, shared.search]);
  const shownTasks = useMemo(() => filterTasks(tasks, filters), [tasks, filters]);
  const shownMilestones = useMemo(() => {
    const linked = new Set(shownTasks.map((x) => x.milestoneId));
    const q = filters.search.trim().toLocaleLowerCase();
    return milestones.filter(
      (m) =>
        linked.has(m.id) ||
        ((filters.categoryIds.size === 0 || filters.categoryIds.has(m.categoryId)) &&
          (!q || m.title.toLocaleLowerCase().includes(q) || (m.description ?? '').toLocaleLowerCase().includes(q))),
    );
  }, [milestones, shownTasks, filters]);

  // ---- positions: what is saved, overridden by moves that are still being saved ----
  const [pending, setPending] = useState<ReadonlyMap<string, BoardPosition>>(new Map());
  const placed = useMemo(() => {
    const all = new Map(positions.map((p) => [nodeId(p.kind, p.id), p]));
    for (const [key, p] of pending) all.set(key, p);
    return all;
  }, [positions, pending]);

  const savePositions = async (moved: readonly BoardPosition[], keepOnFailure = false) => {
    if (!moved.length) return;
    setPending((prev) => new Map([...prev, ...moved.map((p) => [nodeId(p.kind, p.id), p] as const)]));
    const saved = await actions.setPositions([...moved]);
    if (!saved && keepOnFailure) return;
    // Saved and refreshed (or failed: back to the old spot). A newer move of the same item stays pending.
    setPending((prev) => {
      const next = new Map(prev);
      for (const p of moved) if (next.get(nodeId(p.kind, p.id)) === p) next.delete(nodeId(p.kind, p.id));
      return next;
    });
  };

  // Items without a position (first open, made elsewhere, made by Claude) get one, filtered out or not.
  // An item is only tried once per visit: if saving fails it just stays there unsaved.
  const tried = useRef(new Set<string>());
  useLayoutEffect(() => {
    const isNew = (key: string) => !placed.has(key) && !tried.current.has(key);
    if (!tasks.some((x) => isNew(nodeId('task', x.id))) && !milestones.some((m) => isNew(nodeId('milestone', m.id)))) return;
    const added = placeMissing(tasks, milestones, [...placed.values()], viewCenter());
    for (const p of added) tried.current.add(nodeId(p.kind, p.id));
    void savePositions(added, true);
  }, [tasks, milestones, placed]); // eslint-disable-line react-hooks/exhaustive-deps

  function viewCenter(): BoardPoint {
    const box = canvas.current?.getBoundingClientRect();
    if (!box) return { x: 0, y: 0 };
    return flow.screenToFlowPosition({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
  }

  // ---- double-click: a blank card on that spot ----
  const createDraft = async (title: string): Promise<boolean> => {
    const task = await actions.createTaskAt({ title, categoryId: quickAddCategoryId(categoryIds, categories) }, draft!);
    if (!task) return false;
    setDraft(null);
    if (!filterTasks([task], filters).length) showToast({ message: t.blackboard.hiddenByFilter });
    return true;
  };
  const createDraftRef = useRef(createDraft);
  createDraftRef.current = createDraft;

  // ---- canvas nodes ----
  const [nodes, setNodes, onNodesChange] = useNodesState<BoardNode>([]);
  useLayoutEffect(() => {
    setNodes((prev) => {
      const before = new Map(prev.map((n) => [n.id, n]));
      const next: BoardNode[] = [];
      const add = (node: BoardNode) => {
        const old = before.get(node.id);
        // Keep what the canvas knows (size, selection), and never pull a card out from under the pointer.
        next.push(old ? ({ ...old, ...node, position: old.dragging ? old.position : node.position } as BoardNode) : node);
      };
      for (const milestone of shownMilestones) {
        const p = placed.get(nodeId('milestone', milestone.id));
        if (p) add({ id: nodeId('milestone', milestone.id), type: 'milestone', position: { x: p.x, y: p.y }, data: { milestone } });
      }
      for (const task of shownTasks) {
        const p = placed.get(nodeId('task', task.id));
        if (p) add({ id: nodeId('task', task.id), type: 'task', position: { x: p.x, y: p.y }, data: { task } });
      }
      if (draft) {
        add({
          id: DRAFT,
          type: 'draft',
          position: draft,
          draggable: false,
          selectable: false,
          zIndex: 10,
          data: { onSave: (title) => createDraftRef.current(title), onCancel: () => setDraft(null) },
        });
      }
      return next;
    });
  }, [shownTasks, shownMilestones, placed, draft, setNodes]);

  const saveMoved = (moved: readonly BoardNode[]) =>
    void savePositions(
      moved.flatMap((n) =>
        n.type === 'task' || n.type === 'milestone'
          ? [{ kind: n.type, id: itemId(n.id), x: n.position.x, y: n.position.y }]
          : [],
      ),
    );

  // ---- selected items: Delete removes them, Esc deselects ----
  const clearSelection = () => setNodes((prev) => prev.map((n) => (n.selected ? { ...n, selected: false } : n)));
  const deleting = useRef(false);
  const deleteSelected = async (selected: readonly BoardNode[]) => {
    if (deleting.current) return;
    deleting.current = true;
    try {
      const ids = (type: BoardPosition['kind']) => selected.filter((n) => n.type === type).map((n) => itemId(n.id));
      const taskIds = ids('task');
      const milestoneIds = ids('milestone');
      if (milestoneIds.length) {
        const ok = await confirm(t.roadmap.deleteMilestones(milestoneIds.length), {
          confirmLabel: t.milestone.delete,
          danger: true,
        });
        if (!ok) return;
        for (const id of milestoneIds) await actions.deleteMilestone(id);
      }
      if (taskIds.length && (await actions.deleteTasks(taskIds))) {
        showToast({
          message: t.roadmap.archivedMany(taskIds.length),
          action: { label: t.undo, run: () => void actions.restoreTasks(taskIds) },
        });
      }
    } finally {
      deleting.current = false;
    }
  };

  // Not while typing, in a dialog or with a task open.
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e) => {
    if (e.key !== 'Delete' && e.key !== 'Escape') return;
    if (e.defaultPrevented || openTaskId || dialog || document.querySelector('.modal')) return;
    const el = e.target as HTMLElement | null;
    if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return;
    const selected = nodes.filter((n) => n.selected);
    if (!selected.length) return;
    e.preventDefault();
    if (e.key === 'Escape') clearSelection();
    else void deleteSelected(selected);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---- arrows ----
  const [selectedArrow, setSelectedArrow] = useState<string | null>(null);
  useEffect(() => {
    if (!selectedArrow) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSelectedArrow(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedArrow]);

  // Shapes still being saved, by task id.
  const [pendingShapes, setPendingShapes] = useState<ReadonlyMap<string, BoardArrow>>(new Map());
  const shapes = useMemo(
    () => new Map([...arrows.map((x) => [x.taskId, x] as const), ...pendingShapes]),
    [arrows, pendingShapes],
  );
  const saveShape = async (arrow: BoardArrow) => {
    setPendingShapes((prev) => new Map(prev).set(arrow.taskId, arrow));
    await actions.setArrow(arrow);
    setPendingShapes((prev) => {
      if (prev.get(arrow.taskId) !== arrow) return prev; // a newer drag is still being saved
      const next = new Map(prev);
      next.delete(arrow.taskId);
      return next;
    });
  };

  const edges = useMemo<ArrowEdge[]>(() => {
    const titles = new Map(shownMilestones.map((m) => [m.id, m.title]));
    return shownTasks.flatMap((task) => {
      const { id: taskId, milestoneId } = task;
      const title = milestoneId ? titles.get(milestoneId) : undefined;
      if (!milestoneId || title === undefined) return [];
      const shape = shapes.get(taskId);
      return [
        {
          id: `link:${taskId}`,
          type: 'chalk' as const,
          source: nodeId('task', taskId),
          target: nodeId('milestone', milestoneId),
          selectable: false, // it has its own selection: the dots
          data: {
            label: t.blackboard.arrow(task.title, title),
            unlinkLabel: t.blackboard.unlink(task.title, title),
            // Not while the data is catching up with a changed link.
            points: shape?.milestoneId === milestoneId ? shape.points : [],
            selected: selectedArrow === taskId,
            onSelect: () => {
              clearSelection(); // so Delete never means both the arrow's bend and the selected items
              setSelectedArrow(taskId);
            },
            onShape: (points) => void saveShape({ taskId, milestoneId, points }),
            onUnlink: () => void unlink(taskId),
          },
        },
      ];
    });
  }, [shownTasks, shownMilestones, shapes, selectedArrow]); // eslint-disable-line react-hooks/exhaustive-deps

  const link = ({ source, target }: Connection) => {
    const task = tasks.find((x) => x.id === itemId(source));
    const milestoneId = itemId(target);
    if (task && task.milestoneId !== milestoneId) void actions.updateTask(task.id, { milestoneId });
  };
  const unlink = async (id: string) => {
    const milestoneId = tasks.find((x) => x.id === id)?.milestoneId;
    if (!milestoneId) return;
    // Unlinking resets the shape; only Undo brings it back.
    const shape = shapes.get(id);
    setSelectedArrow(null);
    if (await actions.updateTask(id, { milestoneId: null })) {
      showToast({
        message: t.blackboard.unlinked,
        action: {
          label: t.undo,
          run: async () => {
            if ((await actions.updateTask(id, { milestoneId })) && shape?.milestoneId === milestoneId) await saveShape(shape);
          },
        },
      });
    }
  };

  // ---- pan and zoom, saved once they settle ----
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const unsaved = useRef<Viewport | null>(null);
  const saveViewport = () => {
    clearTimeout(saveTimer.current);
    const v = unsaved.current;
    unsaved.current = null;
    if (v) {
      // Exact, not rounded: a rounded zoom would shift every card a little on each return to the view.
      const zoom = Math.min(BLACKBOARD_ZOOM_MAX, Math.max(BLACKBOARD_ZOOM_MIN, v.zoom));
      void update({ blackboardViewport: { x: v.x, y: v.y, zoom } });
    }
  };
  const saveViewportRef = useRef(saveViewport);
  saveViewportRef.current = saveViewport;
  useEffect(() => () => saveViewportRef.current(), []);

  // First open ever: show everything (not when the board starts empty: the first card must not jump).
  const fitFirst = useRef(settings.blackboardViewport === null && tasks.length + milestones.length > 0);
  const ready = useNodesInitialized();
  const fit = (duration = 0) => void flow.fitView({ maxZoom: 1, minZoom: BLACKBOARD_ZOOM_MIN, duration });
  useEffect(() => {
    if (!ready || !fitFirst.current) return;
    fitFirst.current = false;
    fit();
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const onDoubleClick = (e: MouseEvent) => {
    const target = e.target as Element;
    if (!target.closest('.react-flow__pane')) return;
    if (target.closest('.react-flow__node, .react-flow__edge, .react-flow__nodesselection, .react-flow__panel')) return;
    if (target.closest('.bb-dot, .bb-dot-remove, .bb-unlink')) return;
    setDraft(centered(flow.screenToFlowPosition({ x: e.clientX, y: e.clientY })));
  };

  const empty = nodes.length === 0;
  const filtered = categoryIds.size > 0 || shared.search.trim() !== '';

  return (
    <div className="bb">
      <div className="toolbar">
        <FilterChips selected={categoryIds} onToggle={toggleCategory} onClear={() => saveFilter(new Set())} />
        <div className="roadmap-tools">
          <ZoomButtons />
          <button className="btn btn--ghost btn--sm" title={t.blackboard.fitHint} onClick={() => fit(200)}>
            {t.blackboard.fit}
          </button>
          <button className="btn btn--primary btn--sm" onClick={() => setDialog({})}>
            <Icon name="diamond" size={13} /> {t.blackboard.newMilestone}
          </button>
        </div>
      </div>

      <div className="bb__canvas" ref={canvas} role="region" aria-label={t.blackboard.label} onDoubleClick={onDoubleClick}>
        <ReactFlow<BoardNode, ArrowEdge>
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onNodeDragStart={() => setSelectedArrow(null)}
          onNodeDragStop={(_e, _node, moved) => saveMoved(moved)}
          onSelectionDragStop={(_e, moved) => saveMoved(moved)}
          onSelectionStart={() => setSelectedArrow(null)}
          onPaneClick={() => setSelectedArrow(null)}
          onNodeClick={(e, node) => {
            setSelectedArrow(null);
            if (node.type === 'milestone' && !isSelectClick(e)) setDialog({ milestone: node.data.milestone });
          }}
          onConnect={link}
          isValidConnection={isTaskToMilestone}
          connectionLineComponent={DrawingArrow}
          defaultViewport={settings.blackboardViewport ?? { x: 0, y: 0, zoom: 1 }}
          onMoveEnd={(_e, viewport) => {
            unsaved.current = viewport;
            clearTimeout(saveTimer.current);
            saveTimer.current = setTimeout(() => saveViewportRef.current(), 300);
          }}
          minZoom={BLACKBOARD_ZOOM_MIN}
          maxZoom={BLACKBOARD_ZOOM_MAX}
          selectionMode={SelectionMode.Partial}
          // The wheel zooms (React Flow's default); dragging empty space pans.
          zoomOnDoubleClick={false}
          // Space toggles a focused card, cards take focus themselves, and Delete is handled above (it asks and has Undo).
          panActivationKeyCode={null}
          deleteKeyCode={null}
          nodesFocusable={false}
          edgesFocusable={false}
          disableKeyboardA11y
          nodeDragThreshold={5}
          forceColorMode="dark"
        />
        <PanAsScroll canvas={canvas} />
        {empty && <p className="bb__empty">{filtered ? t.blackboard.noMatches : t.blackboard.empty}</p>}
      </div>
      <p className="roadmap__hint muted">{t.blackboard.hint}</p>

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

/**
 * Panning and zooming is this view's scrolling, but the browser sends no scroll event for it. The notes
 * flyout follows its card on those, so send one after each new viewport is on screen.
 */
function PanAsScroll({ canvas }: { canvas: RefObject<HTMLDivElement | null> }) {
  const { x, y, zoom } = useViewport();
  useEffect(() => void canvas.current?.dispatchEvent(new Event('scroll')), [canvas, x, y, zoom]);
  return null;
}

function ZoomButtons() {
  const { zoom } = useViewport();
  const { zoomTo } = useReactFlow();
  return (
    <div className="segmented rm-scale" role="group" aria-label={t.blackboard.zoom}>
      <button
        aria-label={t.roadmap.zoomOut}
        title={t.roadmap.zoomOut}
        disabled={zoom <= BLACKBOARD_ZOOM_MIN + 0.001}
        onClick={() => void zoomTo(stepScale(zoom, -1), { duration: 120 })}
      >
        −
      </button>
      <button
        className="rm-scale__value"
        aria-label={t.roadmap.resetZoom}
        title={t.roadmap.resetZoom}
        onClick={() => void zoomTo(1, { duration: 120 })}
      >
        {Math.round(zoom * 100)}%
      </button>
      <button
        aria-label={t.roadmap.zoomIn}
        title={t.roadmap.zoomIn}
        disabled={zoom >= BLACKBOARD_ZOOM_MAX - 0.001}
        onClick={() => void zoomTo(stepScale(zoom, 1), { duration: 120 })}
      >
        +
      </button>
    </div>
  );
}
