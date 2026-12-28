/**
 * The typed IPC contract between the Electron main process and renderers (`window.api`).
 * Only `import type` from core here: this file is bundled into the preload and the renderer,
 * which must never load core's runtime (it pulls in better-sqlite3).
 */
import type {
  BoardArrow,
  BoardPoint,
  BoardPosition,
  Category,
  CreateCategoryInput,
  CreateMilestoneInput,
  CreateTaskInput,
  Milestone,
  Note,
  NoteAuthor,
  Priority,
  ShiftDatesInput,
  SortRule,
  Subtask,
  SubtaskCount,
  Task,
  TaskFilter,
  TaskStatus,
  UpdateCategoryPatch,
  UpdateMilestonePatch,
  UpdateSubtaskPatch,
  UpdateTaskPatch,
} from '@taskboard/core';
import { DEFAULT_HOTKEY } from './hotkey.js';

export type { BoardArrow, BoardPoint, BoardPosition };
export type { Category, Milestone, Note, NoteAuthor, Priority, SortRule, Subtask, SubtaskCount, Task, TaskStatus };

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
  /** Done / total subtasks per task id (tasks without subtasks are omitted). */
  subtaskCounts: Record<string, SubtaskCount>;
  /** Every milestone, by date. */
  milestones: Milestone[];
  /** Where tasks (archived included) and milestones sit on the Board. Items never placed are absent. */
  positions: BoardPosition[];
  /** Hand-made shapes of the Board's arrows. Arrows with the automatic curve are absent. */
  arrows: BoardArrow[];
}

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

export const SWITCHERS = ['tabs', 'sidebar'] as const;
export type Switcher = (typeof SWITCHERS)[number];

export const WIDGET_MODES = ['on-desktop', 'always-on-top'] as const;
/** `on-desktop`: behind app windows, above the wallpaper. `always-on-top`: floats above other windows. */
export type WidgetMode = (typeof WIDGET_MODES)[number];

export const ROADMAP_ZOOMS = ['day', 'week', 'month'] as const;
export type RoadmapZoom = (typeof ROADMAP_ZOOMS)[number];
export const ROADMAP_LAYOUTS = ['horizontal', 'vertical'] as const;
export type RoadmapLayout = (typeof ROADMAP_LAYOUTS)[number];
/** Visual zoom of the Roadmap timeline (1 = 100%). */
export const ROADMAP_SCALE_MIN = 0.25;
export const ROADMAP_SCALE_MAX = 2;
/** With auto time scale on: zooming out below / in above these switches Day / Week / Month. */
export const ROADMAP_AUTO_OUT = 0.5;
export const ROADMAP_AUTO_IN = 2;

/** Zoom range of the Board (1 = 100%). */
export const BLACKBOARD_ZOOM_MIN = 0.25;
export const BLACKBOARD_ZOOM_MAX = 2;
export interface BlackboardViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface Settings {
  theme: Theme;
  /** How the view switcher is shown. */
  switcher: Switcher;
  /** Id of the last open view. */
  lastView: string;
  /** Done tasks are archived this many days after completion (1–365). */
  autoArchiveDays: number;
  /**
   * Due date of a task created without one: this many days after creation (0–365, 0 = same day) at 09:00
   * local, or null for no due date. Also read by the MCP server's `create_task`.
   */
  defaultDueDays: number | null;
  /** Which priority labels cards show. */
  visiblePriorities: Priority[];
  /** Global show/hide hotkey (Electron accelerator). Changed only through `app.setHotkey`. */
  hotkey: string;
  /** Whether the widget is open. Changed through `app.toggleWidget`. */
  widgetEnabled: boolean;
  /** Where the widget lives. Changing it re-creates the widget window in the new mode. */
  widgetMode: WidgetMode;
  /** The widget also lists done tasks. */
  widgetShowDone: boolean;
  /** Widget window opacity, 0.4–1. */
  widgetOpacity: number;
  /** Category filter chips selected in the Kanban (restored after the window is re-created). */
  categoryFilter: string[];
  /** The Roadmap's own category filter (independent from the Kanban's). */
  roadmapCategoryFilter: string[];
  /** Roadmap time scale. */
  roadmapZoom: RoadmapZoom;
  /** Roadmap timeline direction (the last one used). */
  roadmapLayout: RoadmapLayout;
  /** Visual zoom of the Roadmap, per layout (0.25–2). */
  roadmapScale: Record<RoadmapLayout, number>;
  /** Zooming out below 50% / in past 200% switches the Roadmap time scale (Day / Week / Month). */
  roadmapAutoScale: boolean;
  /** The Board's (blackboard) own category filter. */
  blackboardCategoryFilter: string[];
  /** Pan and zoom of the Board; null until it is first opened (then everything is fitted in view). */
  blackboardViewport: BlackboardViewport | null;
  /** Kanban, widget and MCP `list_tasks` follow `taskSortRules` (only when there is at least one rule). */
  taskSortEnabled: boolean;
  /** Sort rules, in priority order (rule 1 decides first). Kept while sorting is off. */
  taskSortRules: SortRule[];
  /** Done is sorted by the rules too (otherwise it keeps today's order). */
  taskSortDone: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  switcher: 'tabs',
  lastView: 'board',
  autoArchiveDays: 7,
  defaultDueDays: 1,
  visiblePriorities: ['high'],
  hotkey: DEFAULT_HOTKEY,
  widgetEnabled: false,
  widgetMode: 'on-desktop',
  widgetShowDone: false,
  widgetOpacity: 1,
  categoryFilter: [],
  roadmapCategoryFilter: [],
  roadmapZoom: 'week',
  roadmapLayout: 'horizontal',
  roadmapScale: { horizontal: 1, vertical: 1 },
  roadmapAutoScale: true,
  blackboardCategoryFilter: [],
  blackboardViewport: null,
  taskSortEnabled: false,
  taskSortRules: [],
  taskSortDone: false,
};

export const WIDGET_OPACITY_MIN = 0.4;

/** In-app update state (installed app only; dev runs are `disabled`). */
export interface UpdateStatus {
  state: 'disabled' | 'idle' | 'checking' | 'downloading' | 'ready' | 'up-to-date' | 'error';
  currentVersion: string;
  /** The newer version being downloaded or ready to install. */
  availableVersion?: string;
  /** Download progress, 0–100. */
  percent?: number;
  error?: string;
}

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
  'tasks.updateMany': (ids: string[], patch: UpdateTaskPatch) => Task[];
  'tasks.completeMany': (ids: string[]) => Task[];
  'tasks.deleteMany': (ids: string[]) => void;
  'tasks.restoreMany': (ids: string[]) => Task[];
  /** Moves due dates / milestone dates by whole days; a milestone follows a linked task that passes it. */
  'tasks.shiftDates': (input: ShiftDatesInput, days: number) => { tasks: Task[]; milestones: Milestone[] };
  /** Saves these columns' order in one transaction (listed ids first, the rest keep their order). */
  'tasks.setColumnOrder': (columns: Partial<Record<TaskStatus, string[]>>) => void;

  'milestones.create': (input: CreateMilestoneInput) => Milestone;
  'milestones.update': (id: string, patch: UpdateMilestonePatch) => Milestone;
  'milestones.delete': (id: string) => void;
  'milestones.list': () => Milestone[];

  /** Saves where items sit on the Board. Items that no longer exist are ignored. */
  'layout.set': (positions: BoardPosition[]) => void;
  /** Saves the shape of a task's arrow (no points: automatic curve). Ignored when that link no longer exists. */
  'layout.setArrow': (arrow: BoardArrow) => void;
  /** Creates a task at a spot on the Board, in one step. Same default due date rule as `tasks.create`. */
  'layout.createTaskAt': (input: CreateTaskInput, point: BoardPoint) => Task;

  'categories.create': (input: CreateCategoryInput) => Category;
  'categories.update': (id: string, patch: UpdateCategoryPatch) => Category;
  'categories.delete': (id: string) => void;
  'categories.list': () => Category[];
  'categories.getDefault': () => Category;

  'notes.add': (taskId: string, body: string, author: NoteAuthor) => Note;
  'notes.listForTask': (taskId: string) => Note[];
  'notes.update': (noteId: string, body: string) => Note;
  'notes.delete': (noteId: string) => void;

  'subtasks.listForTask': (taskId: string) => Subtask[];
  'subtasks.add': (taskId: string, title: string) => Subtask;
  'subtasks.update': (id: string, patch: UpdateSubtaskPatch) => Subtask;
  'subtasks.setDone': (id: string, done: boolean) => Subtask;
  'subtasks.move': (id: string, position: number) => Subtask;
  'subtasks.delete': (id: string) => void;

  'app.getSettings': () => Settings;
  'app.setSettings': (patch: Partial<Settings>) => Settings;
  /** Opens a Save dialog and writes the JSON export. Returns the saved path, or null if cancelled. */
  'app.exportJson': () => string | null;
  /** Opens or closes the widget window. Returns whether it is now enabled. */
  'app.toggleWidget': () => boolean;
  /** Shows the main window with this task's detail drawer open. */
  'app.openTask': (id: string) => void;
  /** Registers a new global hotkey. Rejects (ValidationError) if it is invalid or taken; the old one stays. */
  'app.setHotkey': (accelerator: string) => Settings;
  /**
   * Pauses the global hotkey while Settings records a new one (Windows would otherwise catch the
   * current combo before the window sees it). `false` re-registers it.
   */
  'app.pauseHotkey': (paused: boolean) => void;
  'app.getUpdateStatus': () => UpdateStatus;
  /** Checks GitHub Releases now; a newer version downloads in the background. */
  'app.checkForUpdates': () => UpdateStatus;
  /** Restarts into the downloaded version. No-op unless one is ready. */
  'app.installUpdate': () => void;
  /** "Start with Windows" / "Start at login". Also in Settings, for desktops without a tray. */
  'app.getAutoStart': () => AutoStartStatus;
  'app.setAutoStart': (enabled: boolean) => AutoStartStatus;
  /** Exits the app completely (like tray → Quit). */
  'app.quit': () => void;
  /** The `claude mcp add` command for this installed app (Settings → Claude / MCP). */
  'app.getMcpCommand': () => McpCommand;
}

export interface McpCommand {
  /**
   * `ready`: `command` registers this installed app. `dev`: no installed server to point at.
   * `appimage`: its files move on every run, so it must be extracted first (see docs/domains/mcp.md).
   */
  state: 'ready' | 'dev' | 'appimage';
  /** Empty unless `ready`. */
  command: string;
}

export interface AutoStartStatus {
  /** False in dev runs and on another DB: the option is shown disabled. */
  available: boolean;
  enabled: boolean;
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
  'tasks.updateMany',
  'tasks.completeMany',
  'tasks.deleteMany',
  'tasks.restoreMany',
  'tasks.shiftDates',
  'tasks.setColumnOrder',
  'milestones.create',
  'milestones.update',
  'milestones.delete',
  'layout.set',
  'layout.setArrow',
  'layout.createTaskAt',
  'categories.create',
  'categories.update',
  'categories.delete',
  'notes.add',
  'notes.update',
  'notes.delete',
  'subtasks.add',
  'subtasks.update',
  'subtasks.setDone',
  'subtasks.move',
  'subtasks.delete',
]);

export const API_METHODS: readonly ApiMethod[] = [
  'data.snapshot',
  'tasks.get',
  'tasks.list',
  'categories.list',
  'categories.getDefault',
  'milestones.list',
  'notes.listForTask',
  'subtasks.listForTask',
  'app.getSettings',
  'app.setSettings',
  'app.exportJson',
  'app.toggleWidget',
  'app.openTask',
  'app.setHotkey',
  'app.pauseHotkey',
  'app.getUpdateStatus',
  'app.checkForUpdates',
  'app.installUpdate',
  'app.getAutoStart',
  'app.setAutoStart',
  'app.quit',
  'app.getMcpCommand',
  ...MUTATING_METHODS,
];

export const IPC_CALL = 'taskboard:call';
export const IPC_DATA_CHANGED = 'taskboard:data-changed';
/** Main → renderer: open this task's detail drawer (notification or widget click). */
export const IPC_OPEN_TASK = 'taskboard:open-task';
/** Main → renderer: tray "New task" (go to the Kanban and focus quick-add). */
export const IPC_NEW_TASK = 'taskboard:new-task';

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
  milestones: Group<'milestones'>;
  layout: Group<'layout'>;
  notes: Group<'notes'>;
  subtasks: Group<'subtasks'>;
  app: Group<'app'>;
  /**
   * Called when the data changed (own writes or another process such as the MCP server), and when
   * settings that change how tasks look (e.g. `visiblePriorities`) changed. Returns an unsubscribe.
   */
  onDataChanged(callback: () => void): () => void;
  /** Main asks to open a task's detail drawer. Returns an unsubscribe. */
  onOpenTask(callback: (taskId: string) => void): () => void;
  /** Main asks to start a new task (tray "New task"). Returns an unsubscribe. */
  onNewTask(callback: () => void): () => void;
}

/** The main → renderer events of the API. */
export type ApiEvents = Pick<TaskBoardApi, 'onDataChanged' | 'onOpenTask' | 'onNewTask'>;

/**
 * Raw transport exposed by the preload as `window.taskboard`. The renderer wraps it into the
 * typed `window.api`. Calls resolve to a `CallResult` instead of rejecting, because
 * contextBridge drops the name and code of errors that cross it.
 */
export interface TaskBoardBridge extends ApiEvents {
  call(method: ApiMethod, args: unknown[]): Promise<CallResult>;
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
  events: ApiEvents,
): TaskBoardApi {
  const api: Record<string, Record<string, (...args: unknown[]) => Promise<unknown>>> = {};
  for (const method of API_METHODS) {
    const [group, name] = method.split('.') as [string, string];
    (api[group] ??= {})[name] = (...args: unknown[]) => call(method, args);
  }
  return {
    ...(api as unknown as Omit<TaskBoardApi, keyof ApiEvents>),
    onDataChanged: events.onDataChanged,
    onOpenTask: events.onOpenTask,
    onNewTask: events.onNewTask,
  };
}
