import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Task } from '../../shared/api.js';
import { createFakeApi, type FakeApi } from '../test/fakeApi.js';
import { compareForWidget, widgetSections } from './order.js';
import { WidgetApp } from './WidgetApp.js';

let fake: FakeApi;

beforeEach(() => {
  fake = createFakeApi();
});

const task = (over: Partial<Task>): Task => ({
  id: over.title ?? 'x',
  title: 'x',
  description: null,
  status: 'todo',
  categoryId: 'tasks',
  priority: 'med',
  dueAt: null,
  remindAt: null,
  position: 0,
  createdAt: '',
  updatedAt: '',
  completedAt: null,
  archivedAt: null,
  milestoneId: null,
  ...over,
});

describe('widget ordering', () => {
  it('soonest due first, undated last in board order', () => {
    const list = [
      task({ title: 'undated-2', position: 2 }),
      task({ title: 'later', dueAt: '2026-12-09T09:00:00.000Z', position: 0 }),
      task({ title: 'undated-1', position: 1 }),
      task({ title: 'soon', dueAt: '2026-12-02T09:00:00.000Z', position: 3 }),
    ];
    expect(list.sort(compareForWidget).map((t) => t.title)).toEqual(['soon', 'later', 'undated-1', 'undated-2']);
  });

  it('every category, Doing → To do → Done (always, newest done first), no archived', () => {
    const list = [
      task({ title: 'todo' }),
      task({ title: 'doing', status: 'doing' }),
      task({ title: 'done earlier', status: 'done', completedAt: '2026-12-01T08:00:00.000Z', position: 0 }),
      task({ title: 'done just now', status: 'done', completedAt: '2026-12-01T09:00:00.000Z', position: 1 }),
      task({ title: 'other', categoryId: 'work' }),
      task({ title: 'archived', archivedAt: '2026-01-01T00:00:00.000Z' }),
    ];
    expect(widgetSections(list).map((s) => [s.status, s.tasks.map((t) => t.title)])).toEqual([
      ['doing', ['doing']],
      ['todo', ['todo', 'other']],
      ['done', ['done just now', 'done earlier']],
    ]);
    expect(widgetSections([])).toEqual([]);
  });

  it('with a sort on, sorted sections follow the rules; Done only with sortDone', () => {
    const list = [
      task({ title: 'b', priority: 'low' }),
      task({ title: 'a', priority: 'high', dueAt: '2026-12-09T09:00:00.000Z' }),
      task({ title: 'c', priority: 'med', dueAt: '2026-12-02T09:00:00.000Z' }),
      task({ title: 'done-low', status: 'done', priority: 'low', completedAt: '2026-12-01T09:00:00.000Z' }),
      task({ title: 'done-high', status: 'done', priority: 'high', completedAt: '2026-12-01T08:00:00.000Z' }),
    ];
    const ctx = { milestoneDates: {}, subtaskCounts: {} };
    const rules = [{ field: 'priority', direction: 'asc' }] as const;
    const titles = (sortDone: boolean) =>
      widgetSections(list, { rules: [...rules], sortDone }, ctx).map((s) => s.tasks.map((t) => t.title));
    expect(titles(false)).toEqual([['a', 'c', 'b'], ['done-low', 'done-high']]);
    expect(titles(true)).toEqual([['a', 'c', 'b'], ['done-high', 'done-low']]);
    // No sort: today's order (soonest due first, newest done first).
    expect(widgetSections(list, null, ctx).map((s) => s.tasks.map((t) => t.title))).toEqual([
      ['c', 'a', 'b'],
      ['done-low', 'done-high'],
    ]);
  });
});

describe('widget UI', () => {
  it('lists tasks of every category with due, priority and short category label, and updates live', async () => {
    const work = fake.board.categories.findByName('Work')!;
    fake.board.tasks.create({ title: 'Pay rent', priority: 'high', dueAt: '2020-01-01T09:00:00.000Z' });
    fake.board.tasks.create({ title: 'Work thing', categoryId: work.id });
    render(<WidgetApp api={fake.api} />);

    const todo = await screen.findByRole('region', { name: 'To do' });
    const row = within(todo).getByText('Pay rent').closest('li')!;
    expect(within(row).getByText('HIGH')).toBeInTheDocument();
    expect(row.querySelector('.wrow__due--overdue')).not.toBeNull();
    expect(within(row).getByTitle('Tasks')).toHaveTextContent('tsk');
    const workRow = within(todo).getByText('Work thing').closest('li')!;
    expect(within(workRow).getByTitle('Work')).toHaveTextContent('wrk');
    expect(screen.getByText('All tasks')).toBeInTheDocument();

    act(() => void fake.external((b) => b.tasks.create({ title: 'From Claude' })));
    expect(await screen.findByText('From Claude')).toBeInTheDocument();
  });

  it('a ticked task stays in the widget and moves down to Done; unticking moves it back', async () => {
    const t = fake.board.tasks.create({ title: 'Water plants' });
    fake.board.tasks.create({ title: 'Buy milk' });
    render(<WidgetApp api={fake.api} />);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Mark “Water plants” as done' }));
    await waitFor(() => expect(fake.board.tasks.get(t.id)!.status).toBe('done'));

    const done = await screen.findByRole('region', { name: 'Done' });
    expect(within(done).getByText('Water plants')).toBeInTheDocument();
    const regions = screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'));
    expect(regions.at(-1)).toBe('Done');
    expect(screen.queryByRole('button', { name: 'Show done tasks' })).toBeNull();

    await userEvent.click(within(done).getByRole('checkbox', { name: 'Mark “Water plants” as not done' }));
    await waitFor(() => expect(fake.board.tasks.get(t.id)!.status).toBe('doing'));
  });

  it('quick-add creates a task in Tasks / To do', async () => {
    render(<WidgetApp api={fake.api} />);
    await screen.findByText('Nothing here. Add a task below.');
    await userEvent.type(screen.getByRole('textbox', { name: 'Add to Tasks…' }), 'Buy milk{Enter}');
    await waitFor(() => expect(fake.board.tasks.list().map((t) => t.title)).toEqual(['Buy milk']));
    const created = fake.board.tasks.list()[0]!;
    expect(created.status).toBe('todo');
    expect(created.categoryId).toBe(fake.board.categories.getDefault().id);
    expect(screen.getByRole('textbox', { name: 'Add to Tasks…' })).toHaveValue('');
  });

  it('clicking a task opens it in the main window; close turns the widget off', async () => {
    const t = fake.board.tasks.create({ title: 'Call mom' });
    await fake.api.app.toggleWidget();
    render(<WidgetApp api={fake.api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Open “Call mom”' }));
    expect(fake.openedTasks).toEqual([t.id]);
    await userEvent.click(screen.getByRole('button', { name: 'Close widget' }));
    await waitFor(async () => expect((await fake.api.app.getSettings()).widgetEnabled).toBe(false));
  });

  it('the options menu switches the widget mode', async () => {
    render(<WidgetApp api={fake.api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Widget options' }));
    const menu = screen.getByRole('dialog', { name: 'Widget options' });
    expect(within(menu).getByRole('button', { name: 'On desktop' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(menu).getByRole('button', { name: 'Always on top' }));
    await waitFor(async () => expect((await fake.api.app.getSettings()).widgetMode).toBe('always-on-top'));
    expect(screen.queryByRole('dialog', { name: 'Widget options' })).toBeNull();
  });

  it('opacity slider saves the setting', async () => {
    render(<WidgetApp api={fake.api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Opacity' }));
    const slider = screen.getByRole('slider', { name: 'Opacity' });
    fireEvent.change(slider, { target: { value: '90' } });
    await waitFor(async () => expect((await fake.api.app.getSettings()).widgetOpacity).toBeCloseTo(0.9));
  });
});
