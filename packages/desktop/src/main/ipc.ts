import { defaultDueAt, type CreateTaskInput, type TaskBoard } from '@taskboard/core';
import {
  API_METHODS,
  MUTATING_METHODS,
  type ApiMethod,
  type ApiMethods,
  type CallResult,
  type SerializedError,
  type Settings,
  type Snapshot,
} from '../shared/api.js';
import { isValidAccelerator } from '../shared/hotkey.js';
import { SettingsError, type SettingsStore } from './settings.js';
import type { AutoStart } from './autostart.js';
import { mcpCommand, type McpLocation } from './mcp-command.js';
import type { AppUpdater } from './updater.js';

export interface IpcDeps {
  board: TaskBoard;
  settings: SettingsStore;
  /** Opens the save dialog and writes the export. */
  exportJson: () => Promise<string | null>;
  /** Called after a mutating call succeeded. */
  onMutation: () => void;
  /** Called after settings changed (e.g. to re-run auto-archive, open/close the widget). */
  onSettingsChanged?: (settings: Settings, previous: Settings) => void;
  /** Shows the main window and opens the task's detail drawer. */
  openTask: (id: string) => void;
  /** Registers `accelerator` as the global hotkey, replacing the old one. Throws if it is taken. */
  registerHotkey: (accelerator: string) => void;
  /** Pauses (unregisters) or resumes the global hotkey while a new one is being recorded. */
  pauseHotkey: (paused: boolean) => void;
  /** In-app updates. Absent = updates disabled (tests, dev). */
  updater?: AppUpdater;
  /** Version shown when there is no updater. */
  appVersion?: string;
  /** Start with Windows / at login. Absent = unavailable (tests). */
  autoStart?: AutoStart;
  /** Exits the app completely. */
  quit?: () => void;
  /** The installed app's MCP server, for Settings' `claude mcp add` command. Absent = unavailable (dev, tests). */
  mcp?: McpLocation;
}

export type Handlers = {
  [K in ApiMethod]: (
    ...args: Parameters<ApiMethods[K]>
  ) => ReturnType<ApiMethods[K]> | Promise<ReturnType<ApiMethods[K]>>;
};

export function snapshot(board: TaskBoard): Snapshot {
  const all = board.tasks.list({ includeArchived: true });
  const noteCounts: Record<string, number> = {};
  for (const task of all) {
    const count = board.notes.listForTask(task.id).length;
    if (count) noteCounts[task.id] = count;
  }
  const archived = all.filter((t) => t.archivedAt);
  archived.sort((a, b) => (b.archivedAt ?? '').localeCompare(a.archivedAt ?? ''));
  return {
    tasks: all.filter((t) => !t.archivedAt),
    archived,
    categories: board.categories.list(),
    noteCounts,
    subtaskCounts: board.subtasks.countsByTask(),
    milestones: board.milestones.list(),
    positions: board.boardLayout.list(),
    arrows: board.boardLayout.listArrows(),
  };
}

export function createHandlers(deps: IpcDeps): Handlers {
  const { board, settings } = deps;
  const noUpdates = () => ({ state: 'disabled' as const, currentVersion: deps.appVersion ?? '' });
  const autoStartStatus = () => ({
    available: deps.autoStart?.available ?? false,
    enabled: deps.autoStart?.isEnabled() ?? false,
  });
  /** No due date given (undefined, not null): the "Default due date" setting decides. */
  const withDefaultDue = (input: CreateTaskInput): CreateTaskInput =>
    input.dueAt === undefined ? { ...input, dueAt: defaultDueAt(settings.get().defaultDueDays, new Date()) } : input;
  const changeSettings = (patch: Partial<Settings>): Settings => {
    const previous = settings.get();
    const next = settings.set(patch);
    deps.onSettingsChanged?.(next, previous);
    return next;
  };
  return {
    'data.snapshot': () => snapshot(board),

    'tasks.create': (input) => board.tasks.create(withDefaultDue(input)),
    'tasks.get': (id) => board.tasks.get(id),
    'tasks.update': (id, patch) => board.tasks.update(id, patch),
    'tasks.move': (id, status, position) => board.tasks.move(id, status, position),
    'tasks.complete': (id) => board.tasks.complete(id),
    'tasks.uncomplete': (id) => board.tasks.uncomplete(id),
    'tasks.delete': (id) => board.tasks.delete(id),
    'tasks.restore': (id) => board.tasks.restore(id),
    'tasks.purge': (id) => board.tasks.purge(id),
    'tasks.list': (filter) => board.tasks.list(filter),
    'tasks.updateMany': (ids, patch) => board.tasks.updateMany(ids, patch),
    'tasks.completeMany': (ids) => board.tasks.completeMany(ids),
    'tasks.deleteMany': (ids) => board.tasks.deleteMany(ids),
    'tasks.restoreMany': (ids) => board.tasks.restoreMany(ids),
    'tasks.shiftDates': (input, days) => board.tasks.shiftDates(input, days),
    'tasks.setColumnOrder': (columns) => board.tasks.setColumnOrder(columns),

    'milestones.create': (input) => board.milestones.create(input),
    'milestones.update': (id, patch) => board.milestones.update(id, patch),
    'milestones.delete': (id) => board.milestones.delete(id),
    'milestones.list': () => board.milestones.list(),

    'layout.set': (positions) => board.boardLayout.set(positions),
    'layout.setArrow': (arrow) => board.boardLayout.setArrow(arrow),
    'layout.createTaskAt': (input, point) => board.boardLayout.createTaskAt(withDefaultDue(input), point),

    'categories.create': (input) => board.categories.create(input),
    'categories.update': (id, patch) => board.categories.update(id, patch),
    'categories.delete': (id) => board.categories.delete(id),
    'categories.list': () => board.categories.list(),
    'categories.getDefault': () => board.categories.getDefault(),

    'notes.add': (taskId, body, author) => board.notes.add(taskId, body, author),
    'notes.listForTask': (taskId) => board.notes.listForTask(taskId),
    'notes.update': (noteId, body) => board.notes.update(noteId, body),
    'notes.delete': (noteId) => board.notes.delete(noteId),

    'subtasks.listForTask': (taskId) => board.subtasks.listForTask(taskId),
    'subtasks.add': (taskId, title) => board.subtasks.add(taskId, title),
    'subtasks.update': (id, patch) => board.subtasks.update(id, patch),
    'subtasks.setDone': (id, done) => board.subtasks.setDone(id, done),
    'subtasks.move': (id, position) => board.subtasks.move(id, position),
    'subtasks.delete': (id) => board.subtasks.delete(id),

    'app.getSettings': () => settings.get(),
    'app.setSettings': (patch) => {
      if (patch && typeof patch === 'object' && 'hotkey' in patch) {
        throw new SettingsError('Change the hotkey with app.setHotkey');
      }
      return changeSettings(patch);
    },
    'app.exportJson': () => deps.exportJson(),
    'app.toggleWidget': () => changeSettings({ widgetEnabled: !settings.get().widgetEnabled }).widgetEnabled,
    'app.openTask': (id) => {
      if (typeof id !== 'string' || !id) throw new SettingsError('openTask needs a task id');
      deps.openTask(id);
    },
    'app.setHotkey': (accelerator) => {
      if (!isValidAccelerator(accelerator)) {
        throw new SettingsError(
          `Invalid hotkey: ${JSON.stringify(accelerator)}. Use at least Ctrl, Alt or Win plus one key.`,
        );
      }
      if (accelerator === settings.get().hotkey) return settings.get();
      deps.registerHotkey(accelerator);
      return changeSettings({ hotkey: accelerator });
    },
    'app.getUpdateStatus': () => deps.updater?.status() ?? noUpdates(),
    'app.checkForUpdates': () => deps.updater?.check() ?? noUpdates(),
    'app.installUpdate': () => deps.updater?.install(),
    'app.pauseHotkey': (paused) => {
      if (typeof paused !== 'boolean') throw new SettingsError('pauseHotkey needs true or false');
      deps.pauseHotkey(paused);
    },
    'app.getAutoStart': () => autoStartStatus(),
    'app.setAutoStart': (enabled) => {
      if (typeof enabled !== 'boolean') throw new SettingsError('setAutoStart needs true or false');
      deps.autoStart?.setEnabled(enabled);
      return autoStartStatus();
    },
    'app.quit': () => deps.quit?.(),
    'app.getMcpCommand': () => mcpCommand(deps.mcp),
  };
}

/** Runs one call from a renderer: checks the method name, serializes errors, signals mutations. */
export async function dispatch(deps: IpcDeps, handlers: Handlers, method: unknown, args: unknown): Promise<CallResult> {
  if (typeof method !== 'string' || !API_METHODS.includes(method as ApiMethod)) {
    return {
      ok: false,
      error: { name: 'ValidationError', code: 'VALIDATION', message: `Unknown method: ${String(method)}` },
    };
  }
  try {
    const handler = handlers[method as ApiMethod] as (...a: unknown[]) => unknown;
    const value = await handler(...(Array.isArray(args) ? args : []));
    if (MUTATING_METHODS.has(method as ApiMethod)) deps.onMutation();
    return { ok: true, value: value ?? null };
  } catch (err) {
    return { ok: false, error: serializeError(err) };
  }
}

export function serializeError(err: unknown): SerializedError {
  if (err instanceof Error) {
    const code = (err as { code?: unknown }).code;
    return { name: err.name, code: typeof code === 'string' ? code : undefined, message: err.message };
  }
  return { name: 'Error', message: String(err) };
}
