import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { doneMilestoneIds } from '@taskboard/core/milestones';
import type {
  Category,
  Milestone,
  Note,
  NoteAuthor,
  Snapshot,
  Subtask,
  Task,
  TaskBoardApi,
  TaskStatus,
} from '../../shared/api.js';

type Api = TaskBoardApi;
type Args<F> = F extends (...a: infer A) => unknown ? A : never;

export interface TaskActions {
  createTask(...a: Args<Api['tasks']['create']>): Promise<Task | undefined>;
  updateTask(...a: Args<Api['tasks']['update']>): Promise<Task | undefined>;
  /** Optimistic: the card moves immediately, then the change is saved. */
  moveTask(id: string, status: TaskStatus, position?: number): Promise<Task | undefined>;
  completeTask(id: string): Promise<Task | undefined>;
  uncompleteTask(id: string): Promise<Task | undefined>;
  /** Soft delete (archive). */
  deleteTask(id: string): Promise<boolean>;
  restoreTask(id: string): Promise<Task | undefined>;
  purgeTask(id: string): Promise<boolean>;
  updateTasks(...a: Args<Api['tasks']['updateMany']>): Promise<Task[] | undefined>;
  completeTasks(ids: string[]): Promise<Task[] | undefined>;
  /** Soft delete (archive) of several tasks. */
  deleteTasks(ids: string[]): Promise<boolean>;
  restoreTasks(ids: string[]): Promise<Task[] | undefined>;
  /** Moves due dates / milestone dates by whole days. */
  shiftDates(...a: Args<Api['tasks']['shiftDates']>): Promise<boolean>;
  /** Optimistic: saves these columns' order (e.g. the sorted order, when a hand reorder turns sorting off). */
  setColumnOrder(columns: Partial<Record<TaskStatus, string[]>>): Promise<boolean>;

  createMilestone(...a: Args<Api['milestones']['create']>): Promise<Milestone | undefined>;
  updateMilestone(...a: Args<Api['milestones']['update']>): Promise<Milestone | undefined>;
  deleteMilestone(id: string): Promise<boolean>;

  /** Saves where items sit on the Board. */
  setPositions(...a: Args<Api['layout']['set']>): Promise<boolean>;
  /** Saves the shape of an arrow on the Board. */
  setArrow(...a: Args<Api['layout']['setArrow']>): Promise<boolean>;
  /** Creates a task at a spot on the Board. */
  createTaskAt(...a: Args<Api['layout']['createTaskAt']>): Promise<Task | undefined>;

  createCategory(...a: Args<Api['categories']['create']>): Promise<Category | undefined>;
  updateCategory(...a: Args<Api['categories']['update']>): Promise<Category | undefined>;
  deleteCategory(id: string): Promise<boolean>;

  listNotes(taskId: string): Promise<Note[]>;
  addNote(taskId: string, body: string, author?: NoteAuthor): Promise<Note | undefined>;
  updateNote(noteId: string, body: string): Promise<Note | undefined>;
  deleteNote(noteId: string): Promise<boolean>;

  listSubtasks(taskId: string): Promise<Subtask[]>;
  addSubtask(taskId: string, title: string): Promise<Subtask | undefined>;
  updateSubtask(...a: Args<Api['subtasks']['update']>): Promise<Subtask | undefined>;
  /** Ticking the last open subtask completes the task; unticking on a done task moves it to Doing. */
  setSubtaskDone(id: string, done: boolean): Promise<Subtask | undefined>;
  moveSubtask(id: string, position: number): Promise<Subtask | undefined>;
  deleteSubtask(id: string): Promise<boolean>;

  refresh(): Promise<void>;
}

export interface TaskData extends Snapshot {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  /** Increments on every refresh; use it to reload derived data (e.g. a task's notes). */
  version: number;
  defaultCategory: Category | undefined;
  categoryById: ReadonlyMap<string, Category>;
  /** Milestones whose linked tasks are all done. */
  doneMilestones: ReadonlySet<string>;
  actions: TaskActions;
}

const EMPTY: Snapshot = {
  tasks: [],
  archived: [],
  categories: [],
  noteCounts: {},
  subtaskCounts: {},
  milestones: [],
  positions: [],
  arrows: [],
};

const TaskDataContext = createContext<TaskData | null>(null);

export interface TaskDataProviderProps {
  api: TaskBoardApi;
  /** Called with every failed action (show it to the user). */
  onError?: (error: Error) => void;
  children: ReactNode;
}

export function TaskDataProvider({ api, onError, children }: TaskDataProviderProps) {
  const [snapshot, setSnapshot] = useState<Snapshot>(EMPTY);
  const [status, setStatus] = useState<TaskData['status']>('loading');
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const inflight = useRef<Promise<void> | null>(null);
  const dirty = useRef(false);
  const alive = useRef(true);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  /** Coalesced: calls during a refresh trigger exactly one more refresh after it. */
  const refresh = useCallback((): Promise<void> => {
    if (inflight.current) {
      dirty.current = true;
      return inflight.current;
    }
    const run = async () => {
      do {
        dirty.current = false;
        try {
          const next = await api.data.snapshot();
          if (!alive.current) return;
          setSnapshot(next);
          setStatus('ready');
          setError(null);
          setVersion((v) => v + 1);
        } catch (e) {
          if (!alive.current) return;
          setError((e as Error).message);
          setStatus((s) => (s === 'ready' ? s : 'error'));
        }
      } while (dirty.current);
    };
    inflight.current = run().finally(() => {
      inflight.current = null;
    });
    return inflight.current;
  }, [api]);

  useEffect(() => {
    alive.current = true;
    void refresh();
    const off = api.onDataChanged(() => void refresh());
    return () => {
      alive.current = false;
      off();
    };
  }, [api, refresh]);

  const actions = useMemo<TaskActions>(() => {
    /** Runs a write, refreshes, and reports failures instead of throwing. */
    async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
      try {
        const value = await fn();
        await refresh();
        return value;
      } catch (e) {
        onErrorRef.current?.(e as Error);
        await refresh();
        return undefined;
      }
    }
    const ok = async (fn: () => Promise<unknown>) => (await run(async () => (await fn(), true))) === true;

    return {
      createTask: (input) => run(() => api.tasks.create(input)),
      updateTask: (id, patch) => run(() => api.tasks.update(id, patch)),
      setColumnOrder: (columns) => {
        setSnapshot((s) => ({ ...s, tasks: applyColumnOrder(s.tasks, columns) }));
        return ok(() => api.tasks.setColumnOrder(columns));
      },
      moveTask: (id, status, position) => {
        setSnapshot((s) => ({ ...s, tasks: applyMove(s.tasks, id, status, position) }));
        return run(() => api.tasks.move(id, status, position));
      },
      completeTask: (id) => {
        setSnapshot((s) => ({ ...s, tasks: applyMove(s.tasks, id, 'done') }));
        return run(() => api.tasks.complete(id));
      },
      uncompleteTask: (id) => {
        setSnapshot((s) => ({ ...s, tasks: applyMove(s.tasks, id, 'doing') }));
        return run(() => api.tasks.uncomplete(id));
      },
      deleteTask: (id) => ok(() => api.tasks.delete(id)),
      restoreTask: (id) => run(() => api.tasks.restore(id)),
      purgeTask: (id) => ok(() => api.tasks.purge(id)),
      updateTasks: (ids, patch) => run(() => api.tasks.updateMany(ids, patch)),
      completeTasks: (ids) => run(() => api.tasks.completeMany(ids)),
      deleteTasks: (ids) => ok(() => api.tasks.deleteMany(ids)),
      restoreTasks: (ids) => run(() => api.tasks.restoreMany(ids)),
      shiftDates: (input, days) => ok(() => api.tasks.shiftDates(input, days)),

      createMilestone: (input) => run(() => api.milestones.create(input)),
      updateMilestone: (id, patch) => run(() => api.milestones.update(id, patch)),
      deleteMilestone: (id) => ok(() => api.milestones.delete(id)),

      setPositions: (positions) => ok(() => api.layout.set(positions)),
      setArrow: (arrow) => ok(() => api.layout.setArrow(arrow)),
      createTaskAt: (input, point) => run(() => api.layout.createTaskAt(input, point)),

      createCategory: (input) => run(() => api.categories.create(input)),
      updateCategory: (id, patch) => run(() => api.categories.update(id, patch)),
      deleteCategory: (id) => ok(() => api.categories.delete(id)),

      listNotes: async (taskId) => {
        try {
          return await api.notes.listForTask(taskId);
        } catch (e) {
          onErrorRef.current?.(e as Error);
          return [];
        }
      },
      addNote: (taskId, body, author = 'me') => run(() => api.notes.add(taskId, body, author)),
      updateNote: (noteId, body) => run(() => api.notes.update(noteId, body)),
      deleteNote: (noteId) => ok(() => api.notes.delete(noteId)),

      listSubtasks: async (taskId) => {
        try {
          return await api.subtasks.listForTask(taskId);
        } catch (e) {
          onErrorRef.current?.(e as Error);
          return [];
        }
      },
      addSubtask: (taskId, title) => run(() => api.subtasks.add(taskId, title)),
      updateSubtask: (id, patch) => run(() => api.subtasks.update(id, patch)),
      setSubtaskDone: (id, done) => run(() => api.subtasks.setDone(id, done)),
      moveSubtask: (id, position) => run(() => api.subtasks.move(id, position)),
      deleteSubtask: (id) => ok(() => api.subtasks.delete(id)),

      refresh,
    };
  }, [api, refresh]);

  const value = useMemo<TaskData>(
    () => ({
      ...snapshot,
      status,
      error,
      version,
      defaultCategory: snapshot.categories.find((c) => c.isDefault),
      categoryById: new Map(snapshot.categories.map((c) => [c.id, c])),
      doneMilestones: doneMilestoneIds([...snapshot.tasks, ...snapshot.archived]),
      actions,
    }),
    [snapshot, status, error, version, actions],
  );

  return <TaskDataContext.Provider value={value}>{children}</TaskDataContext.Provider>;
}

/** Shared data + actions for every view. */
export function useTaskData(): TaskData {
  const ctx = useContext(TaskDataContext);
  if (!ctx) throw new Error('useTaskData() must be used inside <TaskDataProvider>');
  return ctx;
}

/**
 * Pure mirror of `TaskService.move` for optimistic updates: moves `id` to `status` at `position`
 * (index among that column's other tasks, default bottom) and renumbers both columns.
 */
export function applyMove(tasks: readonly Task[], id: string, status: TaskStatus, position?: number): Task[] {
  const moving = tasks.find((t) => t.id === id);
  if (!moving) return [...tasks];
  const column = tasks
    .filter((t) => t.status === status && t.id !== id)
    .sort((a, b) => a.position - b.position);
  const index = position === undefined ? column.length : Math.max(0, Math.min(position, column.length));
  const moved: Task = {
    ...moving,
    status,
    completedAt: status === 'done' ? (moving.completedAt ?? new Date().toISOString()) : null,
  };
  column.splice(index, 0, moved);
  const renumbered = new Map(column.map((t, i) => [t.id, { ...t, position: i }]));
  const source = moving.status === status ? [] : tasks.filter((t) => t.status === moving.status && t.id !== id);
  source.sort((a, b) => a.position - b.position).forEach((t, i) => renumbered.set(t.id, { ...t, position: i }));
  const order = ['todo', 'doing', 'done'];
  return tasks
    .map((t) => renumbered.get(t.id) ?? t)
    .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.position - b.position);
}

/** Pure mirror of `TaskService.setColumnOrder` for optimistic updates. */
export function applyColumnOrder(tasks: readonly Task[], columns: Partial<Record<TaskStatus, string[]>>): Task[] {
  const renumbered = new Map<string, Task>();
  for (const [status, ids] of Object.entries(columns) as [TaskStatus, string[]][]) {
    const rank = new Map(ids.map((id, i) => [id, i]));
    const column = columnTasks(tasks, status);
    const listed = column.filter((t) => rank.has(t.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
    const rest = column.filter((t) => !rank.has(t.id));
    [...listed, ...rest].forEach((t, i) => renumbered.set(t.id, { ...t, position: i }));
  }
  const order = ['todo', 'doing', 'done'];
  return tasks
    .map((t) => renumbered.get(t.id) ?? t)
    .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.position - b.position);
}

/** Tasks of one column, top to bottom. */
export function columnTasks(tasks: readonly Task[], status: TaskStatus): Task[] {
  return tasks.filter((t) => t.status === status).sort((a, b) => a.position - b.position);
}
