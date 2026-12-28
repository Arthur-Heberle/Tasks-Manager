import { createServices, IN_MEMORY, type TaskBoard } from '@taskboard/core';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API_METHODS, ApiError, DEFAULT_SETTINGS, MUTATING_METHODS, buildApi } from '../shared/api.js';
import { archiveOldDone } from './auto-archive.js';
import { startDataWatch } from './data-watch.js';
import { createHandlers, dispatch, type IpcDeps } from './ipc.js';
import { createSettingsStore } from './settings.js';

let dir: string;
let board: TaskBoard;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'taskboard-desktop-'));
  board = createServices(IN_MEMORY);
});

afterEach(() => {
  board.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('settings store', () => {
  it('starts from defaults and persists validated patches', () => {
    const file = join(dir, 'settings.json');
    const store = createSettingsStore(file);
    expect(store.get()).toEqual(DEFAULT_SETTINGS);
    store.set({ theme: 'dark', autoArchiveDays: 14, visiblePriorities: ['low', 'high', 'low'] });
    expect(createSettingsStore(file).get()).toMatchObject({
      theme: 'dark',
      autoArchiveDays: 14,
      visiblePriorities: ['low', 'high'],
    });
  });

  it('rejects unknown keys and invalid values without saving anything', () => {
    const file = join(dir, 'settings.json');
    const store = createSettingsStore(file);
    expect(() => store.set({ theme: 'pink' as never })).toThrow(/Invalid value for theme/);
    expect(() => store.set({ autoArchiveDays: 0 })).toThrow(/autoArchiveDays/);
    expect(() => store.set({ defaultDueDays: -1 })).toThrow(/defaultDueDays/);
    expect(() => store.set({ defaultDueDays: 1.5 })).toThrow(/defaultDueDays/);
    expect(() => store.set({ switcher: 'tabs', nope: 1 } as never)).toThrow(/Unknown setting/);
    expect(store.get()).toEqual(DEFAULT_SETTINGS);
  });

  it('saves the Roadmap filter (deduplicated) and zoom; rejects an unknown zoom', () => {
    const file = join(dir, 'settings.json');
    const store = createSettingsStore(file);
    expect(store.get()).toMatchObject({ roadmapCategoryFilter: [], roadmapZoom: 'week' });
    store.set({ roadmapCategoryFilter: ['a', 'b', 'a'], roadmapZoom: 'month' });
    expect(createSettingsStore(file).get()).toMatchObject({ roadmapCategoryFilter: ['a', 'b'], roadmapZoom: 'month' });
    expect(() => store.set({ roadmapZoom: 'year' as never })).toThrow(/roadmapZoom/);
    expect(store.get().roadmapLayout).toBe('horizontal');
    store.set({ roadmapLayout: 'vertical' });
    expect(createSettingsStore(file).get().roadmapLayout).toBe('vertical');
    expect(() => store.set({ roadmapLayout: 'diagonal' as never })).toThrow(/roadmapLayout/);
    expect(store.get().roadmapScale).toEqual({ horizontal: 1, vertical: 1 });
    store.set({ roadmapScale: { horizontal: 0.5, vertical: 1.25 } });
    expect(createSettingsStore(file).get().roadmapScale).toEqual({ horizontal: 0.5, vertical: 1.25 });
    expect(() => store.set({ roadmapScale: { horizontal: 3, vertical: 1 } })).toThrow(/roadmapScale/);
    expect(() => store.set({ roadmapScale: { horizontal: 1 } as never })).toThrow(/roadmapScale/);
    expect(store.get().roadmapAutoScale).toBe(true);
    store.set({ roadmapAutoScale: false });
    expect(createSettingsStore(file).get().roadmapAutoScale).toBe(false);
    expect(() => store.set({ roadmapAutoScale: 'yes' as never })).toThrow(/roadmapAutoScale/);
  });

  it('saves the Board filter and viewport; rejects a bad viewport', () => {
    const file = join(dir, 'settings.json');
    const store = createSettingsStore(file);
    expect(store.get()).toMatchObject({ blackboardCategoryFilter: [], blackboardViewport: null });
    store.set({ blackboardCategoryFilter: ['a', 'a'], blackboardViewport: { x: -10.5, y: 3, zoom: 0.5 } });
    expect(createSettingsStore(file).get()).toMatchObject({
      blackboardCategoryFilter: ['a'],
      blackboardViewport: { x: -10.5, y: 3, zoom: 0.5 },
    });
    for (const bad of [{ x: 0, y: 0, zoom: 9 }, { x: null, y: 0, zoom: 1 }, { x: 0, y: 0 }, 'x', []]) {
      expect(() => store.set({ blackboardViewport: bad as never })).toThrow(/blackboardViewport/);
    }
    store.set({ blackboardViewport: null });
    expect(store.get().blackboardViewport).toBeNull();
  });

  it('saves sort rules (copied, extra keys dropped) and rejects invalid ones', () => {
    const file = join(dir, 'settings.json');
    const store = createSettingsStore(file);
    expect(store.get()).toMatchObject({ taskSortEnabled: false, taskSortRules: [], taskSortDone: false });
    const rules = [
      { field: 'priority', direction: 'asc', extra: 1 },
      { field: 'dueAt', direction: 'desc' },
    ] as never;
    store.set({ taskSortEnabled: true, taskSortRules: rules, taskSortDone: true });
    const saved = createSettingsStore(file).get();
    expect(saved).toMatchObject({ taskSortEnabled: true, taskSortDone: true });
    expect(saved.taskSortRules).toEqual([
      { field: 'priority', direction: 'asc' },
      { field: 'dueAt', direction: 'desc' },
    ]);
    store.get().taskSortRules[0]!.direction = 'desc';
    expect(store.get().taskSortRules[0]!.direction).toBe('asc');
    expect(() => store.set({ taskSortRules: [{ field: 'category', direction: 'asc' }] as never })).toThrow(/taskSortRules/);
    expect(() =>
      store.set({
        taskSortRules: [
          { field: 'title', direction: 'asc' },
          { field: 'title', direction: 'desc' },
        ],
      }),
    ).toThrow(/taskSortRules/);
    expect(() => store.set({ taskSortEnabled: 'on' as never })).toThrow(/taskSortEnabled/);
  });

  it('ignores a corrupt file and invalid keys in it', () => {
    const file = join(dir, 'settings.json');
    writeFileSync(file, '{not json');
    expect(createSettingsStore(file).get()).toEqual(DEFAULT_SETTINGS);
    writeFileSync(file, JSON.stringify({ theme: 'light', autoArchiveDays: -3, extra: true }));
    expect(createSettingsStore(file).get()).toEqual({ ...DEFAULT_SETTINGS, theme: 'light' });
  });
});

describe('auto-archive', () => {
  it('archives only done tasks completed at least N days ago', () => {
    const done = board.tasks.create({ title: 'done' });
    const open = board.tasks.create({ title: 'open' });
    board.tasks.complete(done.id);
    const completedAt = Date.parse(board.tasks.get(done.id)!.completedAt!);
    const daysLater = (d: number) => new Date(completedAt + d * 86_400_000);

    expect(archiveOldDone(board, 7, daysLater(6.9))).toBe(0);
    expect(archiveOldDone(board, 7, daysLater(7))).toBe(1);
    expect(board.tasks.get(done.id)!.archivedAt).not.toBeNull();
    expect(board.tasks.get(open.id)!.archivedAt).toBeNull();
    expect(archiveOldDone(board, 7, daysLater(8))).toBe(0);
  });
});

describe('data watch', () => {
  it('emits when the version changes, and on notify()', () => {
    vi.useFakeTimers();
    try {
      let version = 1;
      const emit = vi.fn();
      const watch = startDataWatch(() => version, emit, 2000);
      vi.advanceTimersByTime(2000);
      expect(emit).not.toHaveBeenCalled();
      version = 2;
      vi.advanceTimersByTime(2000);
      expect(emit).toHaveBeenCalledTimes(1);
      watch.notify();
      expect(emit).toHaveBeenCalledTimes(2);
      watch.stop();
      version = 3;
      vi.advanceTimersByTime(4000);
      expect(emit).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('ipc', () => {
  function setup() {
    const onMutation = vi.fn();
    const onSettingsChanged = vi.fn();
    const deps: IpcDeps = {
      board,
      settings: createSettingsStore(join(dir, 'settings.json')),
      exportJson: async () => 'C:\\out.json',
      onMutation,
      onSettingsChanged,
      openTask: vi.fn(),
      registerHotkey: vi.fn(),
      pauseHotkey: vi.fn(),
    };
    const handlers = createHandlers(deps);
    const api = buildApi(
      async (method, args) => {
        const r = await dispatch(deps, handlers, method, args);
        if (!r.ok) throw new ApiError(r.error);
        return r.value;
      },
      { onDataChanged: () => () => {}, onOpenTask: () => () => {}, onNewTask: () => () => {} },
    );
    return { api, deps, handlers, onMutation, onSettingsChanged };
  }

  it('has a handler for every method in the contract', () => {
    const { handlers } = setup();
    expect(Object.keys(handlers).sort()).toEqual([...API_METHODS].sort());
  });

  it('mirrors the services and signals mutations only for writes', async () => {
    const { api, onMutation } = setup();
    const task = await api.tasks.create({ title: 'From UI' });
    expect(onMutation).toHaveBeenCalledTimes(1);
    await api.notes.add(task.id, 'hello', 'me');
    await api.tasks.move(task.id, 'doing', 0);
    expect(onMutation).toHaveBeenCalledTimes(3);
    await api.tasks.list();
    await api.data.snapshot();
    expect(onMutation).toHaveBeenCalledTimes(3);
    expect(MUTATING_METHODS.has('tasks.purge')).toBe(true);
    for (const m of ['subtasks.add', 'subtasks.update', 'subtasks.setDone', 'subtasks.move', 'subtasks.delete'] as const) {
      expect(MUTATING_METHODS.has(m)).toBe(true);
    }
    expect(MUTATING_METHODS.has('subtasks.listForTask')).toBe(false);
    for (const m of ['tasks.updateMany', 'tasks.completeMany', 'tasks.deleteMany', 'tasks.restoreMany', 'tasks.shiftDates', 'milestones.create', 'milestones.update', 'milestones.delete'] as const) {
      expect(MUTATING_METHODS.has(m)).toBe(true);
    }
    expect(MUTATING_METHODS.has('milestones.list')).toBe(false);
  });

  it('tasks.create without a due date uses the default due date setting; null stays undated', async () => {
    const { api } = setup();
    const now = new Date();
    const at9 = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 9).toISOString();
    expect((await api.tasks.create({ title: 'default' })).dueAt).toBe(at9(1));
    expect((await api.tasks.create({ title: 'none', dueAt: null })).dueAt).toBeNull();
    expect((await api.tasks.create({ title: 'own', dueAt: at9(5) })).dueAt).toBe(at9(5));
    await api.app.setSettings({ defaultDueDays: 0 });
    expect((await api.tasks.create({ title: 'today' })).dueAt).toBe(at9(0));
    await api.app.setSettings({ defaultDueDays: null });
    expect((await api.tasks.create({ title: 'off' })).dueAt).toBeNull();
  });

  it('snapshot splits archived tasks and counts notes', async () => {
    const { api } = setup();
    const a = await api.tasks.create({ title: 'a' });
    const b = await api.tasks.create({ title: 'b' });
    await api.notes.add(a.id, 'n1', 'me');
    await api.notes.add(a.id, 'n2', 'claude');
    await api.tasks.delete(b.id);
    const snap = await api.data.snapshot();
    expect(snap.tasks.map((t) => t.title)).toEqual(['a']);
    expect(snap.archived.map((t) => t.title)).toEqual(['b']);
    expect(snap.noteCounts).toEqual({ [a.id]: 2 });
    expect(snap.subtaskCounts).toEqual({});
    expect(snap.milestones).toEqual([]);
    expect(snap.categories[0]).toMatchObject({ isDefault: true, abbreviation: 'tsk' });
  });

  it('serializes domain errors with name and code', async () => {
    const { api, onMutation } = setup();
    await expect(api.tasks.create({ title: '  ' })).rejects.toMatchObject({
      name: 'ValidationError',
      code: 'VALIDATION',
      message: 'Task title is required',
    });
    await expect(api.tasks.complete('missing')).rejects.toMatchObject({ name: 'NotFoundError', code: 'NOT_FOUND' });
    expect(onMutation).not.toHaveBeenCalled();
  });

  it('update calls report "disabled" without an updater (dev runs, tests)', async () => {
    const { api } = setup();
    expect(await api.app.getUpdateStatus()).toMatchObject({ state: 'disabled' });
    expect(await api.app.checkForUpdates()).toMatchObject({ state: 'disabled' });
    await expect(api.app.installUpdate()).resolves.toBeNull();
  });

  it('rejects unknown methods', async () => {
    const { deps, handlers } = setup();
    expect(await dispatch(deps, handlers, 'db.exec', [])).toMatchObject({ ok: false, error: { code: 'VALIDATION' } });
  });

  it('settings and export go through the app group', async () => {
    const { api, onSettingsChanged } = setup();
    expect(await api.app.getSettings()).toEqual(DEFAULT_SETTINGS);
    const next = await api.app.setSettings({ switcher: 'sidebar' });
    expect(next.switcher).toBe('sidebar');
    expect(onSettingsChanged).toHaveBeenCalledWith(next, DEFAULT_SETTINGS);
    expect(JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8')).switcher).toBe('sidebar');
    expect(await api.app.exportJson()).toBe('C:\\out.json');
  });
});
