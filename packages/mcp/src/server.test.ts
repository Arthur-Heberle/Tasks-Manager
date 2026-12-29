import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { IN_MEMORY, createServices, type TaskBoard } from '@taskboard/core';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTaskBoardServer } from './server.js';

describe('taskboard MCP server', () => {
  let board: TaskBoard;
  let client: Client;

  beforeEach(async () => {
    board = createServices(IN_MEMORY);
    const server = createTaskBoardServer(board);
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    client = new Client({ name: 'test', version: '0.0.0' });
    await client.connect(clientSide);
  });

  afterEach(async () => {
    await client.close();
    board.close();
  });

  async function call(name: string, args: Record<string, unknown> = {}) {
    const res = await client.callTool({ name, arguments: args });
    const content = res.content as Array<{ type: string; text: string }>;
    const text = content[0]!.text;
    return { isError: res.isError === true, text, json: res.isError ? undefined : JSON.parse(text) };
  }

  it('exposes the 16 tools with the right annotations', async () => {
    const { tools } = await client.listTools();
    const byName = Object.fromEntries(tools.map((t) => [t.name, t.annotations]));
    expect(Object.keys(byName).sort()).toEqual([
      'add_note',
      'add_subtask',
      'complete_task',
      'create_milestone',
      'create_task',
      'delete_milestone',
      'delete_subtask',
      'delete_task',
      'get_task',
      'list_categories',
      'list_milestones',
      'list_tasks',
      'move_task',
      'update_milestone',
      'update_subtask',
      'update_task',
    ]);
    for (const read of ['list_tasks', 'get_task', 'list_categories', 'list_milestones']) {
      expect(byName[read]?.readOnlyHint).toBe(true);
    }
    for (const write of [
      'create_task',
      'update_task',
      'move_task',
      'complete_task',
      'add_note',
      'delete_task',
      'add_subtask',
      'update_subtask',
      'delete_subtask',
      'create_milestone',
      'update_milestone',
      'delete_milestone',
    ]) {
      expect(byName[write]?.readOnlyHint).toBe(false);
    }
    expect(byName.delete_task?.destructiveHint).toBe(true);
    expect(byName.create_task?.destructiveHint).toBe(false);
  });

  it('lists categories', async () => {
    const { json } = await call('list_categories');
    expect(json.map((c: { name: string }) => c.name)).toEqual(['Tasks', 'Personal', 'Study', 'Work']);
    expect(json[0].is_default).toBe(true);
    expect(json[0].abbreviation).toBe('tsk');
  });

  it('creates, reads, updates, moves and completes a task', async () => {
    const created = (await call('create_task', { title: 'Read chapter 3', category: 'study', priority: 'high' })).json;
    expect(created).toMatchObject({ title: 'Read chapter 3', category: 'Study', priority: 'high', status: 'todo' });

    const defaults = (await call('create_task', { title: 'No category' })).json;
    expect(defaults).toMatchObject({ category: 'Tasks', priority: 'med' });

    const updated = (
      await call('update_task', { id: created.id, due_at: '2026-12-01T09:00:00Z', description: 'pages 40-60' })
    ).json;
    expect(updated).toMatchObject({ due_at: '2026-12-01T09:00:00.000Z', description: 'pages 40-60' });

    const cleared = (await call('update_task', { id: created.id, due_at: null })).json;
    expect(cleared.due_at).toBeNull();

    expect((await call('move_task', { id: created.id, status: 'doing' })).json.status).toBe('doing');
    const done = (await call('complete_task', { id: created.id })).json;
    expect(done.status).toBe('done');
    expect(done.completed_at).not.toBeNull();

    const listed = (await call('list_tasks', { status: 'done' })).json;
    expect(listed.map((t: { title: string }) => t.title)).toEqual(['Read chapter 3']);
    expect((await call('list_tasks', { category: 'STUDY' })).json).toHaveLength(1);
    expect((await call('list_tasks', { search: 'category' })).json).toHaveLength(1);
  });

  it('notes are written as claude and returned by get_task', async () => {
    const t = (await call('create_task', { title: 'x' })).json;
    await call('add_note', { id: t.id, body: 'Did the thing' });
    const got = (await call('get_task', { id: t.id })).json;
    expect(got.notes).toHaveLength(1);
    expect(got.notes[0]).toMatchObject({ body: 'Did the thing', author: 'claude' });
  });

  it('subtasks: add, edit, tick (auto-completes the task), untick, delete', async () => {
    const t = (await call('create_task', { title: 'x' })).json;
    const a = (await call('add_subtask', { id: t.id, title: 'step a' })).json;
    const b = (await call('add_subtask', { id: t.id, title: 'step b' })).json;
    expect(a).toMatchObject({ title: 'step a', note: null, done: false, position: 0 });

    expect((await call('update_subtask', { subtask_id: a.id, note: 'careful' })).json).toMatchObject({ note: 'careful' });
    await call('update_subtask', { subtask_id: a.id, done: true });
    expect(board.tasks.get(t.id)!.status).toBe('todo');
    expect((await call('update_subtask', { subtask_id: b.id, done: true, title: 'step B' })).json).toMatchObject({
      title: 'step B',
      done: true,
    });
    expect(board.tasks.get(t.id)!.status).toBe('done');
    await call('update_subtask', { subtask_id: b.id, done: false });
    expect(board.tasks.get(t.id)!.status).toBe('doing');

    expect((await call('delete_subtask', { subtask_id: a.id })).json).toEqual({ ok: true, subtask_id: a.id, deleted: true });
    const got = (await call('get_task', { id: t.id })).json;
    expect(got.subtasks.map((s: { title: string }) => s.title)).toEqual(['step B']);
    expect((await call('update_subtask', { subtask_id: 'nope' })).text).toMatch(/Subtask not found: nope/);
  });

  it('milestones: create, link tasks by title, follow rule, list, update, delete unlinks', async () => {
    const m = (await call('create_milestone', { title: 'Exam week', date: '2026-02-10T09:00:00Z', category: 'study' })).json;
    expect(m).toMatchObject({ title: 'Exam week', category: 'Study', date: '2026-02-10T09:00:00.000Z' });

    const t = (await call('create_task', { title: 'Revise', due_at: '2026-02-05T09:00:00Z', milestone: 'exam WEEK' })).json;
    expect(t).toMatchObject({ milestone: 'Exam week', milestone_id: m.id });

    await call('update_task', { id: t.id, due_at: '2026-02-12T09:00:00Z' });
    const listed = (await call('list_milestones')).json;
    expect(listed[0]).toMatchObject({ date: '2026-02-12T09:00:00.000Z', tasks: [{ id: t.id, title: 'Revise' }] });
    expect(listed[0].done).toBe(false);
    await call('complete_task', { id: t.id });
    expect((await call('list_milestones')).json[0].done).toBe(true);
    await call('move_task', { id: t.id, status: 'doing' });
    expect((await call('list_milestones')).json[0].done).toBe(false);
    expect((await call('list_tasks', { milestone: m.id })).json).toHaveLength(1);
    expect((await call('list_milestones', { category: 'Work' })).json).toEqual([]);

    expect((await call('update_milestone', { milestone: m.id, title: 'Finals' })).json).toMatchObject({ title: 'Finals' });
    expect((await call('update_task', { id: t.id, milestone: 'nope' })).text).toMatch(/Unknown milestone "nope". Available: Finals/);

    expect((await call('delete_milestone', { milestone: 'finals' })).json).toEqual({ ok: true, id: m.id, deleted: true });
    expect((await call('get_task', { id: t.id })).json).toMatchObject({ milestone: null, milestone_id: null });
  });

  it('delete_task archives; include_archived shows it again', async () => {
    const t = (await call('create_task', { title: 'old' })).json;
    expect((await call('delete_task', { id: t.id })).json).toEqual({ ok: true, id: t.id, archived: true });
    expect((await call('list_tasks')).json).toEqual([]);
    const all = (await call('list_tasks', { include_archived: true })).json;
    expect(all[0].archived_at).not.toBeNull();
    expect(board.tasks.get(t.id)).not.toBeNull();
  });

  it('returns readable errors', async () => {
    const unknownCategory = await call('create_task', { title: 'x', category: 'Gym' });
    expect(unknownCategory).toMatchObject({ isError: true });
    expect(unknownCategory.text).toMatch(/Unknown category "Gym". Available: Tasks, Personal, Study, Work/);

    expect((await call('get_task', { id: 'nope' })).text).toMatch(/Task not found: nope/);
    expect((await call('create_task', { title: 'x', due_at: 'next friday' })).text).toMatch(/ISO datetime/);
    expect((await call('move_task', { id: 'x', status: 'later' })).isError).toBe(true);
  });
});

describe('list_tasks sorting', () => {
  let board: TaskBoard;
  let client: Client;
  let dir: string;
  let settingsPath: string;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'taskboard-mcp-'));
    settingsPath = join(dir, 'settings.json');
    board = createServices(IN_MEMORY);
    const server = createTaskBoardServer(board, undefined, { settingsPath });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    client = new Client({ name: 'test', version: '0.0.0' });
    await client.connect(clientSide);
    board.tasks.create({ title: 'b-low', priority: 'low' });
    board.tasks.create({ title: 'a-high', priority: 'high' });
    board.tasks.create({ title: 'c-med', priority: 'med' });
    const doneLow = board.tasks.create({ title: 'z-done', priority: 'low' });
    const doneHigh = board.tasks.create({ title: 'y-done', priority: 'high' });
    board.tasks.complete(doneLow.id);
    board.tasks.complete(doneHigh.id);
  });

  afterEach(async () => {
    await client.close();
    board.close();
    rmSync(dir, { recursive: true, force: true });
  });

  async function titles(args: Record<string, unknown> = {}) {
    const res = await client.callTool({ name: 'list_tasks', arguments: args });
    const text = (res.content as Array<{ text: string }>)[0]!.text;
    if (res.isError) return text;
    return (JSON.parse(text) as Array<{ title: string }>).map((t) => t.title);
  }

  const save = (value: unknown) => writeFileSync(settingsPath, typeof value === 'string' ? value : JSON.stringify(value));
  const byPriority = [{ field: 'priority', direction: 'asc' }];

  it('keeps board order without a saved sort, or with a missing, corrupt or disabled one', async () => {
    const boardOrder = ['b-low', 'a-high', 'c-med', 'z-done', 'y-done'];
    expect(await titles()).toEqual(boardOrder);
    save('{not json');
    expect(await titles()).toEqual(boardOrder);
    save({ taskSortEnabled: false, taskSortRules: byPriority });
    expect(await titles()).toEqual(boardOrder);
    save({ taskSortEnabled: true, taskSortRules: [] });
    expect(await titles()).toEqual(boardOrder);
  });

  it('follows the saved sort; Done only when taskSortDone is on', async () => {
    save({ taskSortEnabled: true, taskSortRules: byPriority, taskSortDone: false });
    expect(await titles()).toEqual(['a-high', 'c-med', 'b-low', 'z-done', 'y-done']);
    save({ taskSortEnabled: true, taskSortRules: byPriority, taskSortDone: true });
    expect(await titles()).toEqual(['a-high', 'c-med', 'b-low', 'y-done', 'z-done']);
  });

  it('a sort argument overrides the saved sort and applies to Done too', async () => {
    save({ taskSortEnabled: true, taskSortRules: byPriority });
    expect(await titles({ sort: [{ field: 'title', direction: 'asc' }] })).toEqual([
      'a-high',
      'b-low',
      'c-med',
      'y-done',
      'z-done',
    ]);
    expect(
      await titles({
        sort: [
          { field: 'title', direction: 'asc' },
          { field: 'title', direction: 'desc' },
        ],
      }),
    ).toMatch(/only once/);
    expect(await titles({ sort: [{ field: 'category', direction: 'asc' }] })).toMatch(/error|invalid/i);
  });

  async function dueOf(args: Record<string, unknown>) {
    const res = await client.callTool({ name: 'create_task', arguments: { title: 'x', ...args } });
    return (JSON.parse((res.content as Array<{ text: string }>)[0]!.text) as { due_at: string | null }).due_at;
  }
  const at9 = (days: number) => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 9).toISOString();
  };

  it('create_task without due_at uses the default due date setting (next day 09:00 when not set)', async () => {
    expect(await dueOf({})).toBe(at9(1));
    save('{not json');
    expect(await dueOf({})).toBe(at9(1));
    save({ defaultDueDays: 3 });
    expect(await dueOf({})).toBe(at9(3));
    save({ defaultDueDays: -2 });
    expect(await dueOf({})).toBe(at9(1));
    save({ defaultDueDays: null });
    expect(await dueOf({})).toBeNull();
  });

  it('create_task keeps a given due_at, and due_at: null means no due date', async () => {
    save({ defaultDueDays: 3 });
    expect(await dueOf({ due_at: '2026-12-20T09:00:00Z' })).toBe('2026-12-20T09:00:00.000Z');
    expect(await dueOf({ due_at: null })).toBeNull();
  });
});
