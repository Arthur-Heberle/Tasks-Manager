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
  it('Enter adds to the bottom of To do and keeps focus; Ctrl+N focuses it', async () => {
    fake.board.tasks.create({ title: 'existing' });
    render(<App api={fake.api} />);
    await screen.findByRole('article', { name: 'existing' });
    await userEvent.click(document.body);
    await userEvent.keyboard('{Control>}n{/Control}');
    const input = screen.getByRole('textbox', { name: 'Add a task…' });
    expect(input).toHaveFocus();
    await userEvent.type(input, 'first{Enter}');
    await userEvent.type(input, 'second{Enter}');
    await waitFor(() => expect(titlesIn('To do')).toEqual(['existing', 'first', 'second']));
    expect(input).toHaveFocus();
    expect(input).toHaveValue('');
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
