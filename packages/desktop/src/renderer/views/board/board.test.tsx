import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App.js';
import { createFakeApi, type FakeApi } from '../../test/fakeApi.js';
import { positionForDrop } from './position.js';

vi.setConfig({ testTimeout: 15000 });

let fake: FakeApi;
beforeEach(() => {
  fake = createFakeApi();
});

const titlesIn = (column: string) =>
  within(screen.getByRole('region', { name: column }))
    .queryAllByRole('article')
    .map((a) => a.getAttribute('aria-label'));

const coreColumn = (status: 'todo' | 'doing' | 'done') =>
  fake.board.tasks
    .list({ status })
    .map((x) => x.title);

describe('positionForDrop (filtered columns)', () => {
  it('anchors to the next visible neighbour, else after the previous one, else bottom', () => {
    const full = ['a', 'h1', 'b', 'h2', 'c']; // h* are hidden by a filter
    expect(positionForDrop('x', ['a', 'x', 'b', 'c'], full)).toBe(2); // before b
    expect(positionForDrop('x', ['a', 'b', 'c', 'x'], full)).toBe(5); // after c
    expect(positionForDrop('x', ['x', 'a'], full)).toBe(0);
    expect(positionForDrop('x', ['x'], [])).toBeUndefined();
  });
});

describe('quick-add', () => {
  it('Enter adds to the bottom of To do and keeps focus, without opening the side panel', async () => {
    fake.board.tasks.create({ title: 'existing' });
    render(<App api={fake.api} />);
    await screen.findByRole('article', { name: 'existing' });
    const input = screen.getByRole('textbox', { name: 'Add a task…' });
    await userEvent.type(input, 'first{Enter}');
    await userEvent.type(input, 'second{Enter}');
    await waitFor(() => expect(titlesIn('To do')).toEqual(['existing', 'first', 'second']));
    expect(input).toHaveFocus();
    expect(input).toHaveValue('');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('new tasks get the default due date: the next day at 09:00 local', async () => {
    render(<App api={fake.api} />);
    await userEvent.type(await screen.findByRole('textbox', { name: 'Add a task…' }), 'dated{Enter}');
    await waitFor(() => expect(fake.board.tasks.list()).toHaveLength(1));
    const now = new Date();
    const tomorrow9 = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9).toISOString();
    expect(fake.board.tasks.list()[0]!.dueAt).toBe(tomorrow9);
  });

  it('with the default due date set to None, new tasks have no due date', async () => {
    await fake.api.app.setSettings({ defaultDueDays: null });
    render(<App api={fake.api} />);
    await userEvent.type(await screen.findByRole('textbox', { name: 'Add a task…' }), 'undated{Enter}');
    await waitFor(() => expect(fake.board.tasks.list()).toHaveLength(1));
    expect(fake.board.tasks.list()[0]!.dueAt).toBeNull();
  });

  it('"+" creates the typed task in the chosen category and opens it in the side panel', async () => {
    render(<App api={fake.api} />);
    const input = await screen.findByRole('textbox', { name: 'Add a task…' });
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Category' }), 'Study');
    await userEvent.type(input, 'Essay');
    await userEvent.click(screen.getByRole('button', { name: 'New task with details' }));
    const drawer = await screen.findByRole('dialog', { name: 'Essay' });
    expect(within(drawer).getByRole('textbox', { name: 'Title' })).toHaveValue('Essay');
    expect(input).toHaveValue('');
    const [task] = fake.board.tasks.list();
    expect(task).toMatchObject({ title: 'Essay', status: 'todo', categoryId: fake.board.categories.findByName('Study')!.id });
    expect(task!.dueAt).not.toBeNull();
  });

  it('Ctrl+N with an empty field makes "New task" and opens it with the title selected', async () => {
    render(<App api={fake.api} />);
    await screen.findByRole('textbox', { name: 'Add a task…' });
    await userEvent.click(document.body);
    await userEvent.keyboard('{Control>}n{/Control}');
    const drawer = await screen.findByRole('dialog', { name: 'New task' });
    const title = within(drawer).getByRole('textbox', { name: 'Title' }) as HTMLTextAreaElement;
    expect(title).toHaveFocus();
    expect([title.selectionStart, title.selectionEnd]).toEqual([0, 'New task'.length]);
    expect(fake.board.tasks.list().map((x) => x.title)).toEqual(['New task']);
  });

  it('pre-selects the category of the single selected chip, else Tasks', async () => {
    render(<App api={fake.api} />);
    const select = await screen.findByRole('combobox', { name: 'Category' });
    expect(select).toHaveDisplayValue('Tasks');
    const chips = screen.getByRole('toolbar', { name: 'Filter by category' });
    await userEvent.click(within(chips).getByRole('button', { name: 'Study' }));
    expect(select).toHaveDisplayValue('Study');
    await userEvent.type(screen.getByRole('textbox', { name: 'Add a task…' }), 'read{Enter}');
    await waitFor(() => expect(fake.board.tasks.list()[0]?.categoryId).toBe(fake.board.categories.findByName('Study')!.id));
    await userEvent.click(within(chips).getByRole('button', { name: 'Work' }));
    expect(select).toHaveDisplayValue('Tasks');
  });
});

describe('keyboard', () => {
  it('arrows move focus, Alt+arrows move the card (saved), Space toggles done, Enter opens', async () => {
    for (const title of ['a', 'b', 'c']) fake.board.tasks.create({ title });
    render(<App api={fake.api} />);
    const a = await screen.findByRole('article', { name: 'a' });
    a.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('article', { name: 'b' })).toHaveFocus();

    await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
    await waitFor(() => expect(coreColumn('todo')).toEqual(['b', 'a', 'c']));
    await waitFor(() => expect(screen.getByRole('article', { name: 'b' })).toHaveFocus());

    await userEvent.keyboard('{Alt>}{ArrowRight}{/Alt}');
    await waitFor(() => expect(coreColumn('doing')).toEqual(['b']));
    await waitFor(() => expect(screen.getByRole('article', { name: 'b' })).toHaveFocus());

    await userEvent.keyboard(' ');
    await waitFor(() => expect(coreColumn('done')).toEqual(['b']));

    await userEvent.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: 'b' })).toBeInTheDocument();
  });
});

describe('category management', () => {
  it('edits name and short label from the chip menu; cards follow', async () => {
    const study = fake.board.categories.findByName('Study')!;
    fake.board.tasks.create({ title: 'read', categoryId: study.id });
    render(<App api={fake.api} />);
    const c = await screen.findByRole('article', { name: 'read' });
    await userEvent.click(screen.getByRole('button', { name: 'Rename Study' }));
    const menu = await screen.findByRole('dialog', { name: 'Study' });
    const abbr = within(menu).getByRole('textbox', { name: 'Short label' });
    await userEvent.clear(abbr);
    await userEvent.type(abbr, 'UNI{Enter}');
    expect(await within(c).findByText('uni')).toBeInTheDocument();
    expect(fake.board.categories.get(study.id)!.abbreviation).toBe('uni');
  });

  it('deleting a category (after confirm) moves its tasks to Tasks', async () => {
    const work = fake.board.categories.findByName('Work')!;
    fake.board.tasks.create({ title: 'report', categoryId: work.id });
    render(<App api={fake.api} />);
    await screen.findByRole('article', { name: 'report' });
    await userEvent.click(screen.getByRole('button', { name: 'Rename Work' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Delete category' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(fake.board.categories.findByName('Work')).toBeNull());
    expect(within(screen.getByRole('article', { name: 'report' })).getByText('tsk')).toBeInTheDocument();
  });

  it('the Manage dialog creates a category', async () => {
    render(<App api={fake.api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Manage categories' }));
    const dialog = await screen.findByRole('dialog', { name: 'Manage categories' });
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'New category' }), 'Gym{Enter}');
    await waitFor(() => expect(fake.board.categories.findByName('Gym')).toMatchObject({ abbreviation: 'gym' }));
  });
});

describe('sorting', () => {
  const byPriority = [{ field: 'priority', direction: 'asc' }] as const;

  async function setup(sortDone = false) {
    fake.board.tasks.create({ title: 'low', priority: 'low' });
    fake.board.tasks.create({ title: 'high', priority: 'high' });
    fake.board.tasks.create({ title: 'med', priority: 'med' });
    await fake.api.app.setSettings({ taskSortEnabled: true, taskSortRules: [...byPriority], taskSortDone: sortDone });
    render(<App api={fake.api} />);
    await screen.findByRole('article', { name: 'low' });
  }

  it('shows sorted columns; the Board switch turns sorting off (back to manual order) and on', async () => {
    await setup();
    await waitFor(() => expect(titlesIn('To do')).toEqual(['high', 'med', 'low']));
    expect(coreColumn('todo')).toEqual(['low', 'high', 'med']);
    const toggle = screen.getByRole('switch', { name: 'Sort' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(toggle);
    await waitFor(() => expect(titlesIn('To do')).toEqual(['low', 'high', 'med']));
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect((await fake.api.app.getSettings()).taskSortEnabled).toBe(false);
    await userEvent.click(toggle);
    await waitFor(() => expect(titlesIn('To do')).toEqual(['high', 'med', 'low']));
  });

  it('a hand reorder inside a sorted column saves the sorted order, turns sorting off, then moves', async () => {
    await setup();
    await waitFor(() => expect(titlesIn('To do')).toEqual(['high', 'med', 'low']));
    screen.getByRole('article', { name: 'low' }).focus();
    await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
    await waitFor(() => expect(coreColumn('todo')).toEqual(['high', 'low', 'med']));
    expect(titlesIn('To do')).toEqual(['high', 'low', 'med']);
    expect(screen.getByRole('switch', { name: 'Sort' })).toHaveAttribute('aria-checked', 'false');
    const saved = await fake.api.app.getSettings();
    expect(saved).toMatchObject({ taskSortEnabled: false, taskSortRules: [...byPriority] });
  });

  it('moving a card to another sorted column keeps sorting on; the rules place it', async () => {
    await setup();
    const doing = fake.board.tasks.create({ title: 'doing-low', priority: 'low' });
    fake.external((b) => b.tasks.move(doing.id, 'doing'));
    await screen.findByRole('article', { name: 'doing-low' });
    screen.getByRole('article', { name: 'high' }).focus();
    await userEvent.keyboard('{Alt>}{ArrowRight}{/Alt}');
    await waitFor(() => expect(titlesIn('Doing')).toEqual(['high', 'doing-low']));
    expect(coreColumn('doing')).toEqual(['doing-low', 'high']);
    expect(screen.getByRole('switch', { name: 'Sort' })).toHaveAttribute('aria-checked', 'true');
  });

  it('Done keeps board order unless "Sort Done too"; reordering an unsorted Done keeps sorting on', async () => {
    for (const title of ['d-low', 'd-high']) {
      const x = fake.board.tasks.create({ title, priority: title === 'd-low' ? 'low' : 'high' });
      fake.board.tasks.complete(x.id);
    }
    await setup();
    await waitFor(() => expect(titlesIn('Done')).toEqual(['d-low', 'd-high']));
    screen.getByRole('article', { name: 'd-high' }).focus();
    await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
    await waitFor(() => expect(coreColumn('done')).toEqual(['d-high', 'd-low']));
    expect(screen.getByRole('switch', { name: 'Sort' })).toHaveAttribute('aria-checked', 'true');
  });

  it('with "Sort Done too", Done follows the rules', async () => {
    for (const title of ['d-low', 'd-high']) {
      const x = fake.board.tasks.create({ title, priority: title === 'd-low' ? 'low' : 'high' });
      fake.board.tasks.complete(x.id);
    }
    await setup(true);
    await waitFor(() => expect(titlesIn('Done')).toEqual(['d-high', 'd-low']));
  });

  it('the switch is disabled without rules', async () => {
    fake.board.tasks.create({ title: 'a' });
    render(<App api={fake.api} />);
    await screen.findByRole('article', { name: 'a' });
    const toggle = screen.getByRole('switch', { name: 'Sort' });
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAttribute('title', 'Add sort rules in Settings');
  });
});
