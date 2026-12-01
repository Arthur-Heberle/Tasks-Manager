import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App.js';
import { createFakeApi, type FakeApi } from '../test/fakeApi.js';
import { VIEWS, findView } from './registry.js';
import { dateInputFromIso, dueFromDateInput, formatDay, isOverdue } from './shared/dates.js';
import { filterTasks, quickAddCategoryId } from './shared/filters.js';
import type { ViewDefinition } from './types.js';
import { applyMove, columnTasks, useTaskData } from './useTaskData.js';

let fake: FakeApi;

beforeEach(() => {
  fake = createFakeApi();
});

const card = (title: string) => screen.findByRole('article', { name: title });

describe('view registry', () => {
  it('starts on the first view and falls back to it for unknown ids', () => {
    expect(findView(undefined).id).toBe('board');
    expect(findView('nope').id).toBe('board');
  });

  it('a new view needs only a definition + one registry entry, and reacts live to data', async () => {
    function DummyView() {
      const { tasks } = useTaskData();
      return <p>dummy sees {tasks.length} tasks</p>;
    }
    const dummy: ViewDefinition = { id: 'dummy', name: 'Dummy', icon: 'text', component: DummyView };
    render(<App api={fake.api} views={[...VIEWS, dummy]} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Dummy' }));
    expect(await screen.findByText('dummy sees 0 tasks')).toBeInTheDocument();
    expect((await fake.api.app.getSettings()).lastView).toBe('dummy');

    // A write by another process (Claude via MCP) shows up through onDataChanged.
    act(() => void fake.external((b) => b.tasks.create({ title: 'From Claude' })));
    expect(await screen.findByText('dummy sees 1 tasks')).toBeInTheDocument();
  });

  it('the switcher can be tabs or a sidebar (setting)', async () => {
    await fake.api.app.setSettings({ switcher: 'sidebar' });
    const { container } = render(<App api={fake.api} />);
    await screen.findByRole('navigation', { name: 'Views' });
    expect(container.querySelector('.switcher--sidebar')).not.toBeNull();
  });
});

describe('board through the shared building blocks', () => {
  it('shows tasks from core in their columns, with priority (HIGH only by default) and abbreviation', async () => {
    const study = fake.board.categories.findByName('Study')!;
    fake.board.tasks.create({ title: 'Read ch. 4', priority: 'high', categoryId: study.id });
    fake.board.tasks.create({ title: 'Normal one' });
    render(<App api={fake.api} />);

    const todo = await screen.findByRole('region', { name: 'To do' });
    const high = await within(todo).findByRole('article', { name: 'Read ch. 4' });
    expect(within(high).getByText('HIGH')).toBeInTheDocument();
    expect(within(high).getByText('sdy')).toBeInTheDocument();
    const normal = await card('Normal one');
    expect(within(normal).queryByText('MED')).toBeNull();
    expect(within(normal).getByText('tsk')).toBeInTheDocument();
  });

  it('shows the full category name when it fits and the short label when the card is narrow', async () => {
    const study = fake.board.categories.findByName('Study')!;
    fake.board.tasks.create({ title: 'Read ch. 4', categoryId: study.id });
    let rowWidth = 300;
    const observers: ((entries: unknown[]) => void)[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: (entries: unknown[]) => void) {
          observers.push(cb);
        }
        observe() {}
        disconnect() {}
      },
    );
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('card__cat-full') ? 40 : 0;
    });
    const client = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('card__meta') ? rowWidth : 0;
    });
    try {
      render(<App api={fake.api} />);
      const label = () => within(screen.getByRole('article', { name: 'Read ch. 4' })).getByTitle('Study');
      await screen.findByRole('article', { name: 'Read ch. 4' });
      expect(label()).not.toHaveClass('is-compact');
      expect(within(label()).getByText('Study')).not.toHaveAttribute('aria-hidden');

      rowWidth = 30; // narrower than the 40px full name (+ 27px padding)
      act(() => observers.forEach((cb) => cb([])));
      expect(label()).toHaveClass('is-compact');
      expect(within(label()).getByText('Study')).toHaveAttribute('aria-hidden', 'true');
      expect(within(label()).getByText('sdy')).not.toHaveAttribute('aria-hidden');
    } finally {
      width.mockRestore();
      client.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('the rounded-square checkbox completes and uncompletes (uncomplete → Doing) without opening the drawer', async () => {
    fake.board.tasks.create({ title: 'Ship it' });
    render(<App api={fake.api} />);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Mark “Ship it” as done' }));

    const done = screen.getByRole('region', { name: 'Done' });
    expect(await within(done).findByRole('article', { name: 'Ship it' })).toBeInTheDocument();
    expect(fake.board.tasks.list()[0]!.status).toBe('done');
    expect(screen.queryByRole('dialog')).toBeNull();

    await userEvent.click(screen.getByRole('checkbox', { name: 'Mark “Ship it” as not done' }));
    const doing = screen.getByRole('region', { name: 'Doing' });
    expect(await within(doing).findByRole('article', { name: 'Ship it' })).toBeInTheDocument();
  });

  it('filter chips are multi-select with All; search filters title and description', async () => {
    const work = fake.board.categories.findByName('Work')!;
    const study = fake.board.categories.findByName('Study')!;
    fake.board.tasks.create({ title: 'Report', categoryId: work.id });
    fake.board.tasks.create({ title: 'Flashcards', categoryId: study.id, description: 'biology' });
    fake.board.tasks.create({ title: 'Groceries' });
    render(<App api={fake.api} />);
    await card('Groceries');

    const chips = screen.getByRole('toolbar', { name: 'Filter by category' });
    await userEvent.click(within(chips).getByRole('button', { name: 'Work' }));
    await userEvent.click(within(chips).getByRole('button', { name: 'Study' }));
    expect(screen.queryByRole('article', { name: 'Groceries' })).toBeNull();
    expect(screen.getByRole('article', { name: 'Report' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Flashcards' })).toBeInTheDocument();

    await userEvent.click(within(chips).getByRole('button', { name: 'All' }));
    expect(screen.getByRole('article', { name: 'Groceries' })).toBeInTheDocument();

    await userEvent.type(screen.getByRole('searchbox', { name: 'Search tasks' }), 'BIOL');
    expect(screen.getAllByRole('article').map((a) => a.getAttribute('aria-label'))).toEqual(['Flashcards']);
  });

  it('opens the drawer on click, edits the title with Enter, closes with Esc', async () => {
    fake.board.tasks.create({ title: 'Draft' });
    render(<App api={fake.api} />);
    await userEvent.click(await card('Draft'));
    const drawer = await screen.findByRole('dialog', { name: 'Draft' });
    const title = within(drawer).getByRole('textbox', { name: 'Title' });
    await userEvent.clear(title);
    await userEvent.type(title, 'Final{Enter}');
    await waitFor(() => expect(fake.board.tasks.list()[0]!.title).toBe('Final'));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('drawer subtasks: add, tick (last one completes the task), note, delete; card shows the counter', async () => {
    const task = fake.board.tasks.create({ title: 'Steps' });
    render(<App api={fake.api} />);
    await userEvent.click(await card('Steps'));
    const drawer = await screen.findByRole('dialog', { name: 'Steps' });
    const add = within(drawer).getByRole('textbox', { name: 'Add subtask' });
    await userEvent.type(add, 'one{Enter}');
    await userEvent.type(add, 'two{Enter}');
    await waitFor(() => expect(fake.board.subtasks.listForTask(task.id)).toHaveLength(2));
    expect(within(await card('Steps')).getByLabelText('0 of 2 subtasks done')).toBeInTheDocument();

    await userEvent.click(await within(drawer).findByRole('checkbox', { name: 'Mark subtask “one” as done' }));
    await waitFor(() => expect(within(screen.getByRole('article', { name: 'Steps' })).getByLabelText('1 of 2 subtasks done')).toBeInTheDocument());
    expect(fake.board.tasks.get(task.id)!.status).toBe('todo');
    await userEvent.click(within(drawer).getByRole('checkbox', { name: 'Mark subtask “two” as done' }));
    await waitFor(() => expect(fake.board.tasks.get(task.id)!.status).toBe('done'));

    const [one] = fake.board.subtasks.listForTask(task.id);
    const row = drawer.querySelector(`[data-subtask-id="${one!.id}"]`) as HTMLElement;
    await userEvent.click(within(row).getByRole('button', { name: 'Note' }));
    await userEvent.type(within(row).getByRole('textbox', { name: 'Note' }), 'check page 3');
    await userEvent.click(add);
    await waitFor(() => expect(fake.board.subtasks.get(one!.id)!.note).toBe('check page 3'));

    await userEvent.click(within(row).getByRole('button', { name: 'Delete subtask' }));
    await waitFor(() => expect(fake.board.subtasks.listForTask(task.id).map((s) => s.title)).toEqual(['two']));
  });

  it('drawer subtasks update live when Claude ticks one', async () => {
    const task = fake.board.tasks.create({ title: 'Live' });
    const sub = fake.board.subtasks.add(task.id, 'remote step');
    render(<App api={fake.api} />);
    await userEvent.click(await card('Live'));
    const drawer = await screen.findByRole('dialog', { name: 'Live' });
    const box = await within(drawer).findByRole('checkbox', { name: 'Mark subtask “remote step” as done' });
    expect(box).toHaveAttribute('aria-checked', 'false');
    act(() => void fake.external((b) => b.subtasks.setDone(sub.id, true)));
    expect(await within(drawer).findByRole('checkbox', { name: 'Mark subtask “remote step” as not done' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('archiving from the drawer shows an Undo toast that restores the task', async () => {
    const task = fake.board.tasks.create({ title: 'Oops' });
    render(<App api={fake.api} />);
    await userEvent.click(await card('Oops'));
    await userEvent.click(await screen.findByRole('button', { name: 'Archive task' }));
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Oops' })).toBeNull());
    expect(fake.board.tasks.get(task.id)!.archivedAt).not.toBeNull();

    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await card('Oops')).toBeInTheDocument();
    expect(fake.board.tasks.get(task.id)!.archivedAt).toBeNull();
  });

  it('notes flyout lists notes with their author and adds a note as "me"', async () => {
    const task = fake.board.tasks.create({ title: 'With notes' });
    fake.board.notes.add(task.id, 'Summary **done**', 'claude');
    render(<App api={fake.api} />);
    const c = await card('With notes');
    await userEvent.click(within(c).getByRole('button', { name: 'Notes' }));
    const flyout = await screen.findByRole('dialog', { name: 'Notes' });
    expect(within(flyout).getByText('claude')).toBeInTheDocument();
    expect(within(flyout).getByText('done').tagName).toBe('STRONG');

    await userEvent.type(within(flyout).getByRole('textbox', { name: 'Add note' }), 'my thought{Control>}{Enter}{/Control}');
    await waitFor(() => expect(fake.board.notes.listForTask(task.id).map((n) => n.author)).toEqual(['claude', 'me']));
    // The card's note count follows.
    expect(await within(c).findByRole('button', { name: '2 notes' })).toBeInTheDocument();
    // Clicking inside the flyout must not open the drawer.
    expect(screen.queryByRole('dialog', { name: 'With notes' })).toBeNull();
  });

  it('failed actions surface as an error toast', async () => {
    fake.board.tasks.create({ title: 'x' });
    render(<App api={fake.api} />);
    await card('x');
    const chips = screen.getByRole('toolbar', { name: 'Filter by category' });
    await userEvent.click(within(chips).getByRole('button', { name: 'New category' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'New category' }), 'study{Enter}');
    expect(await screen.findByText('A category named "Study" already exists')).toBeInTheDocument();
  });
});

describe('pure helpers', () => {
  it('applyMove mirrors the core ordering', () => {
    const t = fake.board.tasks;
    const [a, b, c] = ['a', 'b', 'c'].map((title) => t.create({ title }));
    const moved = applyMove(t.list(), c!.id, 'todo', 0);
    expect(columnTasks(moved, 'todo').map((x) => x.title)).toEqual(['c', 'a', 'b']);
    const toDone = applyMove(moved, a!.id, 'done');
    expect(columnTasks(toDone, 'todo').map((x) => x.title)).toEqual(['c', 'b']);
    expect(columnTasks(toDone, 'done')[0]).toMatchObject({ id: a!.id, position: 0 });
    expect(columnTasks(toDone, 'done')[0]!.completedAt).not.toBeNull();
    void b;
  });

  it('due dates are saved at 09:00 local and round-trip through the date input', () => {
    const iso = dueFromDateInput('2026-12-05')!;
    const d = new Date(iso);
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 11, 5, 9, 0]);
    expect(dateInputFromIso(iso)).toBe('2026-12-05');
    expect(dueFromDateInput('')).toBeNull();
  });

  it('formats days relative to now and flags overdue (not for done tasks)', () => {
    const now = new Date(2026, 11, 1, 12, 0);
    expect(formatDay(new Date(2026, 11, 1, 9).toISOString(), now)).toBe('Today');
    expect(formatDay(new Date(2026, 11, 2, 9).toISOString(), now)).toBe('Tomorrow');
    expect(formatDay(new Date(2026, 11, 4, 9).toISOString(), now)).toBe('Fri');
    expect(formatDay(new Date(2026, 11, 25, 9).toISOString(), now)).toBe('Dec 25');
    const dueAt = new Date(2026, 11, 1, 9).toISOString();
    expect(isOverdue({ dueAt, status: 'todo' }, now)).toBe(true);
    expect(isOverdue({ dueAt, status: 'done' }, now)).toBe(false);
  });

  it('quick-add follows the filter only when exactly one category is selected', () => {
    const cats = fake.board.categories.list();
    const def = cats.find((c) => c.isDefault)!;
    const study = cats.find((c) => c.name === 'Study')!;
    const work = cats.find((c) => c.name === 'Work')!;
    expect(quickAddCategoryId(new Set(), cats)).toBe(def.id);
    expect(quickAddCategoryId(new Set([study.id]), cats)).toBe(study.id);
    expect(quickAddCategoryId(new Set([study.id, work.id]), cats)).toBe(def.id);
    expect(filterTasks([], { categoryIds: new Set(), search: '' })).toEqual([]);
  });
});

vi.setConfig({ testTimeout: 15000 });
