import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../app/App.js';
import { createFakeApi, type FakeApi } from '../../test/fakeApi.js';
import { dateInputFromIso, dueFromDateInput } from '../shared/dates.js';
import { EMPTY_SELECTION, clickSelection, pruneSelection } from './selection.js';
import { PX_PER_DAY, addDays, daysBetween, daysFromDelta, packRows, ticks, visibleRange, xOf } from './timeline.js';

describe('timeline (pure)', () => {
  const today = new Date(2026, 11, 2, 15); // Wed 2 Dec 2026

  it('counts local calendar days, DST-safe', () => {
    expect(daysBetween(new Date(2026, 2, 28, 23), new Date(2026, 2, 30, 1))).toBe(2);
    expect(daysBetween(today, addDays(today, -3))).toBe(-3);
  });

  it('covers today and every item with padding; week zoom starts on a Monday, month zoom on the 1st', () => {
    const week = visibleRange([new Date(2027, 0, 20)], 'week', today);
    expect(week.start.getDay()).toBe(1);
    expect(week.start <= addDays(today, -42)).toBe(true);
    expect(xOf(new Date(2027, 0, 20), week, 'week')).toBeLessThan(week.days * PX_PER_DAY.week);

    const month = visibleRange([], 'month', today);
    expect(month.start.getDate()).toBe(1);
  });

  it('places a day at the centre of its column and snaps drags to whole days', () => {
    const range = { start: new Date(2026, 11, 1), days: 30 };
    expect(xOf(new Date(2026, 11, 1, 23, 59), range, 'day')).toBe(PX_PER_DAY.day / 2);
    expect(xOf(new Date(2026, 11, 3), range, 'week')).toBe(2 * PX_PER_DAY.week + PX_PER_DAY.week / 2);
    expect(daysFromDelta(PX_PER_DAY.week * 2.4, 'week')).toBe(2);
    expect(daysFromDelta(-PX_PER_DAY.week * 0.6, 'week')).toBe(-1);
    expect(Object.is(daysFromDelta(-1, 'week'), -0)).toBe(false);
  });

  it('labels days, Mondays or month starts depending on the zoom', () => {
    const range = { start: new Date(2026, 10, 30), days: 40 }; // Mon 30 Nov
    expect(ticks(range, 'day', 'en-US')).toHaveLength(40);
    const weeks = ticks(range, 'week', 'en-US');
    expect(weeks.map((x) => x.label).slice(0, 2)).toEqual(['Nov 30', 'Dec 7']);
    expect(ticks(range, 'month', 'en-US').map((x) => x.label)).toEqual(['Dec', 'Jan 2027']);
  });

  it('packs overlapping spans into rows', () => {
    const { rows, count } = packRows([
      { id: 'a', left: 0, width: 100 },
      { id: 'b', left: 50, width: 100 },
      { id: 'c', left: 120, width: 50 },
      { id: 'd', left: 160, width: 50 },
    ]);
    expect([rows.get('a'), rows.get('b'), rows.get('c'), rows.get('d')]).toEqual([0, 1, 0, 1]);
    expect(count).toBe(2);
  });
});

describe('selection (pure)', () => {
  const order = ['a', 'b', 'c', 'd', 'e'];

  it('Ctrl toggles and moves the anchor; a plain click is not a selection change', () => {
    let s = clickSelection(EMPTY_SELECTION, 'b', order, { ctrl: true, shift: false })!;
    s = clickSelection(s, 'd', order, { ctrl: true, shift: false })!;
    expect([...s.ids]).toEqual(['b', 'd']);
    s = clickSelection(s, 'b', order, { ctrl: true, shift: false })!;
    expect([...s.ids]).toEqual(['d']);
    expect(clickSelection(s, 'a', order, { ctrl: false, shift: false })).toBeNull();
  });

  it('Shift selects the range in date order from the anchor (either direction); Ctrl+Shift adds it', () => {
    const start = { ids: new Set(['b']), anchor: 'b' };
    expect([...clickSelection(start, 'd', order, { ctrl: false, shift: true })!.ids]).toEqual(['b', 'c', 'd']);
    expect([...clickSelection(start, 'a', order, { ctrl: false, shift: true })!.ids]).toEqual(['a', 'b']);
    const withE = { ids: new Set(['e']), anchor: 'b' };
    expect([...clickSelection(withE, 'c', order, { ctrl: true, shift: true })!.ids].sort()).toEqual(['b', 'c', 'e']);
  });

  it('drops items that are no longer visible', () => {
    const s = { ids: new Set(['a', 'b']), anchor: 'b' };
    expect(pruneSelection(s, new Set(['a']))).toEqual({ ids: new Set(['a']), anchor: null });
    expect(pruneSelection(s, new Set(order))).toBe(s);
  });
});

describe('Roadmap view', () => {
  let fake: FakeApi;
  const inDays = (n: number) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return dueFromDateInput(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)!;
  };

  beforeEach(async () => {
    fake = createFakeApi();
    await fake.api.app.setSettings({ lastView: 'roadmap' });
  });

  const chip = (title: string) => screen.findByRole('button', { name: title });

  it('shows dated tasks (done ones too) and milestones, not undated or archived tasks', async () => {
    fake.board.tasks.create({ title: 'Dated', dueAt: inDays(2) });
    const done = fake.board.tasks.create({ title: 'Finished', dueAt: inDays(-1) });
    fake.board.tasks.complete(done.id);
    fake.board.tasks.create({ title: 'No date' });
    const gone = fake.board.tasks.create({ title: 'Archived', dueAt: inDays(1) });
    fake.board.tasks.delete(gone.id);
    fake.board.milestones.create({ title: 'Exam week', date: inDays(5) });
    render(<App api={fake.api} />);

    const region = await screen.findByRole('region', { name: 'Roadmap' });
    expect(await within(region).findByRole('button', { name: 'Dated' })).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'Finished' }).closest('.rm-task')).toHaveClass('rm-task--done');
    expect(within(region).getByRole('button', { name: /Milestone “Exam week”/ })).toBeInTheDocument();
    expect(within(region).queryByRole('button', { name: 'No date' })).toBeNull();
    expect(within(region).queryByRole('button', { name: 'Archived' })).toBeNull();
  });

  it('has its own category filter, saved in settings and independent from the board', async () => {
    const study = fake.board.categories.findByName('Study')!;
    fake.board.tasks.create({ title: 'Study task', dueAt: inDays(1), categoryId: study.id });
    fake.board.tasks.create({ title: 'Other task', dueAt: inDays(1) });
    fake.board.milestones.create({ title: 'Study ms', date: inDays(3), categoryId: study.id });
    render(<App api={fake.api} />);
    await chip('Other task');

    await userEvent.click(screen.getByRole('button', { name: 'Study', pressed: false }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Other task' })).toBeNull());
    expect(screen.getByRole('button', { name: 'Study task' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Milestone “Study ms”/ })).toBeInTheDocument();
    await waitFor(async () => expect((await fake.api.app.getSettings()).roadmapCategoryFilter).toEqual([study.id]));
    expect((await fake.api.app.getSettings()).categoryFilter).toEqual([]);
  });

  it('clicking a task expands it in place with description and tickable subtasks; Open details opens the drawer', async () => {
    const task = fake.board.tasks.create({ title: 'Essay', dueAt: inDays(3), description: 'Write **2000** words' });
    fake.board.subtasks.add(task.id, 'Outline');
    fake.board.subtasks.add(task.id, 'Draft');
    render(<App api={fake.api} />);

    await userEvent.click(await chip('Essay'));
    const card = (await chip('Essay')).closest('.rm-task') as HTMLElement;
    expect(within(card).getByText('2000').tagName).toBe('STRONG');
    await userEvent.click(await within(card).findByRole('checkbox', { name: 'Mark subtask “Outline” as done' }));
    await waitFor(() => expect(fake.board.subtasks.listForTask(task.id)[0]!.done).toBe(true));

    await userEvent.click(within(card).getByRole('button', { name: 'Open details' }));
    expect(await screen.findByRole('dialog', { name: 'Essay' })).toBeInTheDocument();
  });

  it('Ctrl/Shift+click select items; bulk actions change priority, link a milestone, mark done and archive with Undo', async () => {
    const a = fake.board.tasks.create({ title: 'A', dueAt: inDays(1) });
    const b = fake.board.tasks.create({ title: 'B', dueAt: inDays(2) });
    const c = fake.board.tasks.create({ title: 'C', dueAt: inDays(3) });
    const m = fake.board.milestones.create({ title: 'Launch', date: inDays(10) });
    render(<App api={fake.api} />);
    const user = userEvent.setup();

    await user.keyboard('{Control>}');
    await user.click(await chip('A'));
    await user.keyboard('{/Control}{Shift>}');
    await user.click(await chip('C'));
    await user.keyboard('{/Shift}');
    const bar = await screen.findByRole('toolbar', { name: 'Actions for the selected items' });
    expect(within(bar).getByText('3 selected')).toBeInTheDocument();

    await userEvent.selectOptions(within(bar).getByRole('combobox', { name: 'Priority' }), 'high');
    await waitFor(() => expect([a, b, c].map((x) => fake.board.tasks.get(x.id)!.priority)).toEqual(['high', 'high', 'high']));
    await userEvent.selectOptions(within(bar).getByRole('combobox', { name: 'Milestone' }), m.id);
    await waitFor(() => expect(fake.board.tasks.list({ milestoneId: m.id })).toHaveLength(3));

    await userEvent.click(within(bar).getByRole('button', { name: /Mark done/ }));
    await waitFor(() => expect(fake.board.tasks.list({ status: 'done' })).toHaveLength(3));

    await userEvent.click(within(bar).getByRole('button', { name: /Archive/ }));
    await waitFor(() => expect(fake.board.tasks.list()).toEqual([]));
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(fake.board.tasks.list()).toHaveLength(3));
  });

  it('Esc clears the selection', async () => {
    fake.board.tasks.create({ title: 'A', dueAt: inDays(1) });
    render(<App api={fake.api} />);
    const user = userEvent.setup();
    await user.keyboard('{Control>}');
    await user.click(await chip('A'));
    await user.keyboard('{/Control}');
    expect(await screen.findByRole('toolbar', { name: 'Actions for the selected items' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('toolbar', { name: 'Actions for the selected items' })).toBeNull());
  });

  it('creates a milestone from the dialog, and edits / deletes it by clicking its marker', async () => {
    const work = fake.board.categories.findByName('Work')!;
    render(<App api={fake.api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'New milestone' }));
    const dialog = await screen.findByRole('dialog', { name: 'New milestone' });
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Title' }), 'Release');
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Category' }), work.id);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(fake.board.milestones.list().map((m) => [m.title, m.categoryId])).toEqual([['Release', work.id]]));

    await userEvent.click(await screen.findByRole('button', { name: /Milestone “Release”/ }));
    const edit = await screen.findByRole('dialog', { name: 'Edit milestone' });
    await userEvent.click(within(edit).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Delete' })).toHaveLength(2));
    await userEvent.click(screen.getAllByRole('button', { name: 'Delete' }).at(-1)!);
    await waitFor(() => expect(fake.board.milestones.list()).toEqual([]));
  });

  it('New task creates a dated task with the filtered category, milestone and priority', async () => {
    const study = fake.board.categories.findByName('Study')!;
    const m = fake.board.milestones.create({ title: 'Finals', date: inDays(30) });
    render(<App api={fake.api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Study', pressed: false }));
    await userEvent.click(screen.getByRole('button', { name: 'New task' }));
    const dialog = await screen.findByRole('dialog', { name: 'New task' });
    expect(within(dialog).getByRole('combobox', { name: 'Category' })).toHaveValue(study.id);
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Title' }), 'Read paper');
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Priority' }), 'high');
    await userEvent.selectOptions(within(dialog).getByRole('combobox', { name: 'Milestone' }), m.id);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add task' }));

    await waitFor(() => expect(fake.board.tasks.list()).toHaveLength(1));
    expect(fake.board.tasks.list()[0]).toMatchObject({
      title: 'Read paper',
      categoryId: study.id,
      priority: 'high',
      milestoneId: m.id,
      dueAt: dueFromDateInput(dateInputFromIso(new Date().toISOString())),
    });
    expect(await chip('Read paper')).toBeInTheDocument();
  });

  it('double-clicking an empty day opens New task with that day; double-clicking an item does not', async () => {
    fake.board.tasks.create({ title: 'Existing', dueAt: inDays(1) });
    const { container } = render(<App api={fake.api} />);
    await userEvent.dblClick(await chip('Existing'));
    expect(screen.queryByRole('dialog', { name: 'New task' })).toBeNull();

    const canvas = container.querySelector('.roadmap__canvas') as HTMLElement;
    fireEvent.doubleClick(canvas, { clientX: 0 });
    const dialog = await screen.findByRole('dialog', { name: 'New task' });
    const day = (within(dialog).getByLabelText('Due date') as HTMLInputElement).value;
    expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(day < dateInputFromIso(new Date().toISOString())).toBe(true); // the first visible day is in the past
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Title' }), 'Planned');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add task' }));
    await waitFor(() => expect(fake.board.tasks.list().find((x) => x.title === 'Planned')?.dueAt).toBe(dueFromDateInput(day)));
  });

  it('reacts live when Claude adds a dated task', async () => {
    fake.board.tasks.create({ title: 'Mine', dueAt: inDays(1) });
    render(<App api={fake.api} />);
    await chip('Mine');
    act(() => void fake.external((board) => board.tasks.create({ title: 'From Claude', dueAt: inDays(4) })));
    expect(await chip('From Claude')).toBeInTheDocument();
  });
});
