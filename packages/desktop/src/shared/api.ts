/**
 * The typed IPC contract between the Electron main process and renderers (`window.api`).
 * Only `import type` from core here: this file is bundled into the preload and the renderer,
 * which must never load core's runtime (it pulls in better-sqlite3).
 */
import type {
  Category,
  CreateCategoryInput,
  CreateTaskInput,
  Note,
  NoteAuthor,
  Priority,
  Task,
  TaskFilter,
  TaskStatus,
  UpdateCategoryPatch,
  UpdateTaskPatch,
} from '@taskboard/core';

export type { Category, Note, NoteAuthor, Priority, Task, TaskStatus };

/** Everything a view needs in one round trip. */
export interface Snapshot {
  /** Non-archived tasks, ordered by status then position. */
  tasks: Task[];
  /** Archived tasks, most recently archived first. */
  archived: Task[];
  /** Default category first, then by name. */
  categories: Category[];
  /** Number of notes per task id (tasks without notes are omitted). */
  noteCounts: Record<string, number>;
}

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

export const SWITCHERS = ['tabs', 'sidebar'] as const;
export type Switcher = (typeof SWITCHERS)[number];

export interface Settings {
  theme: Theme;
  /** How the view switcher is shown. */
  switcher: Switcher;
  /** Id of the last open view. */
  lastView: string;
  /** Done tasks are archived this many days after completion (1–365). */
  autoArchiveDays: number;
  /** Which priority labels cards show. */
  visiblePriorities: Priority[];
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  switcher: 'tabs',
  lastView: 'board',
  autoArchiveDays: 7,
  visiblePriorities: ['high'],
};

/** Every call the renderer can make. Mirrors the core services, plus a few app calls. */
export interface ApiMethods {
  'data.snapshot': () => Snapshot;

  'tasks.create': (input: CreateTaskInput) => Task;
  'tasks.get': (id: string) => Task | null;
  'tasks.update': (id: string, patch: UpdateTaskPatch) => Task;
  'tasks.move': (id: string, status: TaskStatus, position?: number) => Task;
  'tasks.complete': (id: string) => Task;
  'tasks.uncomplete': (id: string) => Task;
  'tasks.delete': (id: string) => void;
  'tasks.restore': (id: string) => Task;
  'tasks.purge': (id: string) => void;
  'tasks.list': (filter?: TaskFilter) => Task[];

  'categories.create': (input: CreateCategoryInput) => Category;
  'categories.update': (id: string, patch: UpdateCategoryPatch) => Category;
  'categories.delete': (id: string) => void;
  'categories.list': () => Category[];
  'categories.getDefault': () => Category;

  'notes.add': (taskId: string, body: string, author: NoteAuthor) => Note;
  'notes.listForTask': (taskId: string) => Note[];
  'notes.update': (noteId: string, body: string) => Note;
  'notes.delete': (noteId: string) => void;

  'app.getSettings': () => Settings;
  'app.setSettings': (patch: Partial<Settings>) => Settings;
  /** Opens a Save dialog and writes the JSON export. Returns the saved path, or null if cancelled. */
  'app.exportJson': () => string | null;
}

export type ApiMethod = keyof ApiMethods;

/** Calls that change the database. Main emits `data-changed` after each one succeeds. */
export const MUTATING_METHODS: ReadonlySet<ApiMethod> = new Set<ApiMethod>([
  'tasks.create',
  'tasks.update',
  'tasks.move',
  'tasks.complete',
  'tasks.uncomplete',
  'tasks.delete',
  'tasks.restore',
  'tasks.purge',
  'categories.create',
  'categories.update',
  'categories.delete',
  'notes.add',
  'notes.update',
  'notes.delete',
]);

export const API_METHODS: readonly ApiMethod[] = [
  'data.snapshot',
  'tasks.get',
  'tasks.list',
  'categories.list',
  'categories.getDefault',
  'notes.listForTask',
  'app.getSettings',
  'app.setSettings',
  'app.exportJson',
  ...MUTATING_METHODS,
];

export const IPC_CALL = 'taskboard:call';
export const IPC_DATA_CHANGED = 'taskboard:data-changed';

/** Errors cross IPC as plain data so the renderer keeps the name, code and message. */
export interface SerializedError {
  name: string;
  code?: string;
  message: string;
}

export type CallResult<T = unknown> = { ok: true; value: T } | { ok: false; error: SerializedError };

type Async<F> = F extends (...args: infer A) => infer R ? (...args: A) => Promise<R> : never;

/** Splits `'tasks.create'` into `api.tasks.create(...)`. */
type Group<P extends string> = {
  [K in ApiMethod as K extends `${P}.${infer M}` ? M : never]: Async<ApiMethods[K]>;
};

export interface TaskBoardApi {
  data: Group<'data'>;
  tasks: Group<'tasks'>;
  categories: Group<'categories'>;
  notes: Group<'notes'>;
  app: Group<'app'>;
  /** Called when the data changed (own writes or another process such as the MCP server). Returns an unsubscribe. */
  onDataChanged(callback: () => void): () => void;
}

/**
 * Raw transport exposed by the preload as `window.taskboard`. The renderer wraps it into the
 * typed `window.api`. Calls resolve to a `CallResult` instead of rejecting, because
 * contextBridge drops the name and code of errors that cross it.
 */
export interface TaskBoardBridge {
  call(method: ApiMethod, args: unknown[]): Promise<CallResult>;
  onDataChanged(callback: () => void): () => void;
}

/** Thrown in the renderer when a call fails in main. */
export class ApiError extends Error {
  readonly code: string | undefined;
  constructor(error: SerializedError) {
    super(error.message);
    this.name = error.name;
    this.code = error.code;
  }
}

/** Builds the grouped API object from a single `call(method, args)` transport. */
export function buildApi(
  call: (method: ApiMethod, args: unknown[]) => Promise<unknown>,
  onDataChanged: TaskBoardApi['onDataChanged'],
): TaskBoardApi {
  const api: Record<string, Record<string, (...args: unknown[]) => Promise<unknown>>> = {};
  for (const method of API_METHODS) {
    const [group, name] = method.split('.') as [string, string];
    (api[group] ??= {})[name] = (...args: unknown[]) => call(method, args);
  }
  return { ...(api as unknown as Omit<TaskBoardApi, 'onDataChanged'>), onDataChanged };
}
