import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../app/App.js';
import { createFakeApi, type FakeApi } from '../../test/fakeApi.js';
import { dateInputFromIso, dueFromDateInput } from '../shared/dates.js';
import { EMPTY_SELECTION, clickSelection, pruneSelection } from './selection.js';
import {
  addDays,
  autoZoom,
  buildSlots,
  daysBetween,
  isMajorTick,
  lineRange,
  relativeDays,
  shiftByZoom,
  slotIndex,
  anchoredScroll,
  clampScale,
  stepDays,
  stepScale,
  stickyLabel,
  tickLabel,
  wheelScale,
} from './timeline.js';

describe('timeline (pure)', () => {
  const today = new Date(2026, 11, 2, 15); // Wed 2 Dec 2026
  const weekOf = (d: string) => `Week of ${d}`;

  it('counts local calendar days, DST-safe', () => {
    expect(daysBetween(new Date(2026, 2, 28, 23), new Date(2026, 2, 30, 1))).toBe(2);
    expect(daysBetween(today, addDays(today, -3))).toBe(-3);
    expect(relativeDays(addDays(today, 4), today)).toBe(4);
  });

  it('shifts by days, weeks or calendar months', () => {
    expect(shiftByZoom(today, 3, 'day')).toEqual(new Date(2026, 11, 5, 15));
    expect(shiftByZoom(today, -2, 'week')).toEqual(new Date(2026, 10, 18, 15));
    expect(shiftByZoom(new Date(2027, 0, 31, 9), 1, 'month')).toEqual(new Date(2027, 1, 28, 9));
    expect(stepDays(new Date(2027, 0, 31, 9), 1, 'month')).toBe(28);
    expect(stepDays(today, 1, 'week')).toBe(7);
  });

  it('labels and groups by day, week or month depending on the zoom', () => {
    expect(stickyLabel(today, 'day', weekOf, 'en-US')).toBe('Wed, Dec 2, 2026');
    expect(stickyLabel(today, 'week', weekOf, 'en-US')).toBe('Week of Nov 30, 2026');
    expect(stickyLabel(today, 'month', weekOf, 'en-US')).toBe('December 2026');
    expect(tickLabel(new Date(2026, 11, 7), 'week', 'en-US')).toBe('Dec 7');
    expect(tickLabel(today, 'month', 'en-US')).toBe('Dec 2026');
    expect([isMajorTick(new Date(2026, 11, 7), 'day'), isMajorTick(new Date(2026, 11, 8), 'day')]).toEqual([true, false]);
  });

  it('spans the line from the oldest of today / first created task / oldest item to 1 year ahead or the last item', () => {
    const r = lineRange(today, [new Date(2026, 10, 3, 10)], [new Date(2026, 10, 20)]);
    expect(r.start).toEqual(new Date(2026, 10, 3));
    expect(r.end).toEqual(new Date(2027, 11, 2));
    expect(lineRange(today, [], [new Date(2028, 4, 1, 9)]).end).toEqual(new Date(2028, 4, 1));
    expect(lineRange(today, [], []).start).toEqual(new Date(2026, 11, 2));
  });

  it('builds one slot per day / week / month and finds the slot of a date', () => {
    const start = new Date(2026, 11, 2);
    const end = new Date(2027, 11, 2);
    expect(buildSlots(start, end, 'day')).toHaveLength(366);
    const weeks = buildSlots(start, end, 'week');
    expect(weeks[0]).toEqual(new Date(2026, 10, 30)); // Monday
    expect(weeks.every((d) => d.getDay() === 1)).toBe(true);
    const months = buildSlots(start, end, 'month');
    expect(months).toHaveLength(13);
    expect(months[1]).toEqual(new Date(2027, 0, 1));
    expect(slotIndex(weeks, new Date(2026, 11, 6, 23))).toBe(0);
    expect(slotIndex(weeks, new Date(2026, 11, 7))).toBe(1);
    expect(slotIndex(months, new Date(2027, 1, 14))).toBe(2);
    expect(slotIndex(months, new Date(2020, 0, 1))).toBe(0);
  });
});

describe('visual zoom (pure)', () => {
  it('steps, clamps and keeps the point under the cursor', () => {
    expect(stepScale(1, 1)).toBe(1.1);
    expect(stepScale(1, -1)).toBe(0.9);
    expect(stepScale(0.25, -1)).toBe(0.25);
    expect(stepScale(2, 1)).toBe(2);
    expect(stepScale(1.03, -1)).toBe(1);
    expect(clampScale(5, 0.25, 2)).toBe(2);
    expect(clampScale(0.1, 0.25, 2)).toBe(0.25);
    expect(wheelScale(1, -100)).toBeGreaterThan(1);
    expect(wheelScale(1, 100)).toBeLessThan(1);
    // Content point at 300 + 100 = 400 → 800 at 2x; to keep it 100px from the edge, scroll to 700.
    expect(anchoredScroll(300, 100, 1, 2)).toBe(700);
    expect(anchoredScroll(0, 100, 1, 0.5)).toBe(0);
  });

  it('auto time scale: below the low mark goes coarser, above the high mark finer, not past the ends', () => {
    expect(autoZoom('day', 0.4, 0.5, 1.5)).toBe('week');
    expect(autoZoom('week', 0.4, 0.5, 1.5)).toBe('month');
    expect(autoZoom('month', 0.4, 0.5, 1.5)).toBeNull();
    expect(autoZoom('month', 1.6, 0.5, 1.5)).toBe('week');
    expect(autoZoom('day', 1.6, 0.5, 1.5)).toBeNull();
    expect(autoZoom('week', 1, 0.5, 1.5)).toBeNull();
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
    expect(within(region).getByRole('button', { name: 'Finished' }).closest('.rm-card')).toHaveClass('rm-card--done');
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

  it('clicking a card opens its details; several can be open; clicking again closes it; Open details opens the drawer', async () => {
    const study = fake.board.categories.findByName('Study')!;
    const m = fake.board.milestones.create({ title: 'Finals', date: inDays(9) });
    const task = fake.board.tasks.create({
      title: 'Essay',
      dueAt: inDays(3),
      description: 'Write **2000** words\n\nMore text',
      categoryId: study.id,
      milestoneId: m.id,
      priority: 'high',
    });
    fake.board.subtasks.add(task.id, 'Outline');
    fake.board.subtasks.add(task.id, 'Draft');
    fake.board.tasks.create({ title: 'Other', dueAt: inDays(4) });
    render(<App api={fake.api} />);

    const card = (await chip('Essay')).closest('.rm-card') as HTMLElement;
    expect(within(card).getByText('Write 2000 words')).toBeInTheDocument(); // summary = first line
    expect(within(card).getByText('To do')).toHaveClass('rm-pill');
    await userEvent.click(await chip('Essay'));
    expect(await chip('Essay')).toHaveAttribute('aria-expanded', 'true');
    expect(within(card).getByText('2000').tagName).toBe('STRONG');
    expect(within(card.querySelector<HTMLElement>('.rm-card__grid')!).getByText('Finals')).toBeInTheDocument();
    expect(within(card).getByText('High priority')).toBeInTheDocument();
    expect(within(card).getByText('0 of 2 subtasks done')).toBeInTheDocument();
    await userEvent.click(await within(card).findByRole('checkbox', { name: 'Mark subtask “Outline” as done' }));
    await waitFor(() => expect(fake.board.subtasks.listForTask(task.id)[0]!.done).toBe(true));

    await userEvent.click(await chip('Other'));
    expect(await chip('Essay')).toHaveAttribute('aria-expanded', 'true');
    expect(await chip('Other')).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(await chip('Other'));
    expect(await chip('Other')).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(within(card).getByRole('button', { name: 'Open details' }));
    expect(await screen.findByRole('dialog', { name: 'Essay' })).toBeInTheDocument();
  });

  it('zoom buttons scale the timeline, saved per layout; the % resets to 100%', async () => {
    fake.board.tasks.create({ title: 'A', dueAt: inDays(1) });
    const { container } = render(<App api={fake.api} />);
    await chip('A');
    const inner = () => container.querySelector('.rm__inner') as HTMLElement;
    await userEvent.click(screen.getByRole('button', { name: /Zoom out/ }));
    await userEvent.click(screen.getByRole('button', { name: /Zoom out/ }));
    // The zoom animates toward its target.
    await waitFor(() => expect(inner().style.zoom).toBe('0.8'));
    expect(screen.getByRole('button', { name: 'Reset zoom to 100%' })).toHaveTextContent('80%');
    await waitFor(async () => expect((await fake.api.app.getSettings()).roadmapScale).toEqual({ horizontal: 0.8, vertical: 1 }));

    await userEvent.click(screen.getByRole('radio', { name: 'Vertical' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Reset zoom to 100%' })).toHaveTextContent('100%'));
    await userEvent.click(screen.getByRole('radio', { name: 'Horizontal' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Reset zoom to 100%' })).toHaveTextContent('80%'));

    fireEvent.wheel(screen.getByRole('region', { name: 'Roadmap' }), { deltaY: -200, ctrlKey: true });
    await waitFor(() => expect(Number(inner().style.zoom)).toBeGreaterThan(0.8));
    await userEvent.click(screen.getByRole('button', { name: 'Reset zoom to 100%' }));
    await waitFor(() => expect(inner().style.zoom).toBe('1'));
  });

  it('closed cards show the priority with the same rule as the board (High only by default)', async () => {
    fake.board.tasks.create({ title: 'Urgent', dueAt: inDays(1), priority: 'high' });
    fake.board.tasks.create({ title: 'Normal', dueAt: inDays(2), priority: 'med' });
    render(<App api={fake.api} />);
    const urgent = (await chip('Urgent')).closest('.rm-card') as HTMLElement;
    const normal = (await chip('Normal')).closest('.rm-card') as HTMLElement;
    expect(within(urgent).getByText('HIGH')).toHaveClass('prio');
    expect(within(normal).queryByText('MED')).toBeNull();
  });

  it('auto time scale switches Day / Week / Month when zooming past 50%, and can be turned off', async () => {
    await fake.api.app.setSettings({ roadmapZoom: 'week' });
    fake.board.tasks.create({ title: 'A', dueAt: inDays(1) });
    render(<App api={fake.api} />);
    await chip('A');
    const out = () => screen.getByRole('button', { name: /Zoom out/ });
    for (let i = 0; i < 6; i++) await userEvent.click(out()); // 90 80 75 67 50 → 33: switch
    await waitFor(async () => expect((await fake.api.app.getSettings()).roadmapZoom).toBe('month'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Reset zoom to 100%' })).toHaveTextContent('100%'));

    // Past 200% goes finer (Month → Week).
    for (let i = 0; i < 6; i++) await userEvent.click(screen.getByRole('button', { name: /Zoom in/ })); // 110 … 200 → past
    await waitFor(async () => expect((await fake.api.app.getSettings()).roadmapZoom).toBe('week'));

    await userEvent.click(screen.getByRole('checkbox', { name: 'Auto time scale' }));
    await waitFor(async () => expect((await fake.api.app.getSettings()).roadmapAutoScale).toBe(false));
    for (let i = 0; i < 9; i++) await userEvent.click(screen.getByRole('button', { name: /Zoom in/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Reset zoom to 100%' })).toHaveTextContent('200%'));
    await waitFor(() => expect(screen.getByRole('button', { name: /Zoom in/ })).toBeDisabled());
    expect((await fake.api.app.getSettings()).roadmapZoom).toBe('week');
  });

  it('notes: the note button adds one as a sticky note on top of the card; the latest shows, hover opens all', async () => {
    const task = fake.board.tasks.create({ title: 'Essay', dueAt: inDays(2) });
    render(<App api={fake.api} />);
    // The note lives outside the card, on top of it (same wrapper).
    const card = (await chip('Essay')).closest('.rm-cardwrap') as HTMLElement;
    expect(card.querySelector('.rm-sticky')).toBeNull();

    await userEvent.click(within(card).getByRole('button', { name: 'Add a note to “Essay”' }));
    expect(await chip('Essay')).toHaveAttribute('aria-expanded', 'false'); // the card did not open
    await userEvent.type(within(card).getByRole('textbox', { name: 'Add note' }), 'Ask about chapter 4{Control>}{Enter}{/Control}');
    await waitFor(() => expect(fake.board.notes.listForTask(task.id).map((n) => n.body)).toEqual(['Ask about chapter 4']));

    act(() => void fake.external((board) => board.notes.add(task.id, 'Second thought', 'claude')));
    const peek = await within(card).findByLabelText('Latest note');
    expect(peek.closest('.rm-card')).toBeNull();
    await waitFor(() => expect(peek).toHaveTextContent('Second thought'));
    expect(peek).toHaveTextContent('claude');
    expect(within(peek).getByText('+1')).toBeInTheDocument();

    await userEvent.hover(peek);
    const stack = await within(card).findByRole('list', { name: 'Notes' });
    expect(within(stack).getAllByRole('listitem').map((li) => li.querySelector('.sticky__body')!.textContent)).toEqual([
      'Second thought',
      'Ask about chapter 4',
    ]);
    // Edit is one plain text field (no markdown preview); Ctrl+Enter saves.
    await userEvent.click(within(stack).getAllByRole('button', { name: 'Edit' })[1]!);
    const field = within(stack).getByRole('textbox', { name: 'Edit' });
    expect(within(stack).getAllByRole('textbox')).toHaveLength(1);
    expect(within(stack).queryByText('Preview')).toBeNull();
    await userEvent.clear(field);
    await userEvent.type(field, 'Ask about chapter 5{Control>}{Enter}{/Control}');
    await waitFor(() =>
      expect(fake.board.notes.listForTask(task.id).map((n) => n.body)).toEqual(['Ask about chapter 5', 'Second thought']),
    );

    await userEvent.click(within(stack).getAllByRole('button', { name: 'Delete' })[0]!);
    await userEvent.click(screen.getAllByRole('button', { name: 'Delete' }).at(-1)!);
    await waitFor(() => expect(fake.board.notes.listForTask(task.id)).toHaveLength(1));
  });

  it('Open all / Close all opens and closes every visible card', async () => {
    fake.board.tasks.create({ title: 'A', dueAt: inDays(1) });
    fake.board.tasks.create({ title: 'B', dueAt: inDays(2) });
    render(<App api={fake.api} />);
    await chip('A');
    await userEvent.click(screen.getByRole('button', { name: 'Open all' }));
    expect(await chip('A')).toHaveAttribute('aria-expanded', 'true');
    expect(await chip('B')).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Close all' }));
    expect(await chip('A')).toHaveAttribute('aria-expanded', 'false');
    expect(await chip('B')).toHaveAttribute('aria-expanded', 'false');
  });

  it('switches between horizontal and vertical, saves the choice, alternates task sides and centres milestones on the line', async () => {
    fake.board.tasks.create({ title: 'A', dueAt: inDays(1) });
    fake.board.milestones.create({ title: 'Gate', date: inDays(2) });
    fake.board.tasks.create({ title: 'B', dueAt: inDays(3) });
    render(<App api={fake.api} />);
    const region = await screen.findByRole('region', { name: 'Roadmap' });
    expect(region).toHaveClass('rm--horizontal');

    await userEvent.click(screen.getByRole('radio', { name: 'Vertical' }));
    await waitFor(() => expect(screen.getByRole('region', { name: 'Roadmap' })).toHaveClass('rm--vertical'));
    await waitFor(async () => expect((await fake.api.app.getSettings()).roadmapLayout).toBe('vertical'));

    // Task cards alternate sides; the milestone between them takes no side (it sits on the line).
    const rows = [...document.querySelectorAll('.rm-row[data-key]')];
    expect(rows.map((r) => r.className.match(/rm-row--(a|b|milestone)\b/)![1])).toEqual(['a', 'milestone', 'b']);
    const gate = screen.getByRole('button', { name: /Milestone “Gate”/ }).closest('.rm-row')!;
    expect(gate.className).not.toMatch(/rm-row--(a|b)\b/);
    expect(gate.querySelector('.rm-node')).toBeNull();
    expect(within(gate as HTMLElement).getByText(/In 2 days/)).toBeInTheDocument(); // the date is in the marker
    // The sticky date follows the zoom (week by default).
    expect(document.querySelector('.rm__sticky')!.textContent).toMatch(/^Week of /);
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

  it('a task linked to a milestone shows it on its closed card; the chip opens the milestone panel, not the card', async () => {
    const m = fake.board.milestones.create({ title: 'Finals', date: inDays(9) });
    fake.board.tasks.create({ title: 'Essay', dueAt: inDays(3), milestoneId: m.id });
    fake.board.tasks.create({ title: 'Loose', dueAt: inDays(4) });
    render(<App api={fake.api} />);

    const card = (await chip('Essay')).closest('.rm-card') as HTMLElement;
    const msChip = within(card).getByRole('button', { name: 'Show milestone “Finals” and its tasks' });
    expect(msChip).toHaveTextContent('Finals');
    const loose = (await chip('Loose')).closest('.rm-card') as HTMLElement;
    expect(within(loose).queryByRole('button', { name: /Show milestone/ })).toBeNull();

    await userEvent.click(msChip);
    const panel = await screen.findByRole('dialog', { name: 'Finals' });
    expect(within(panel).getByRole('button', { name: 'Go to “Essay”' })).toBeInTheDocument();
    expect(await chip('Essay')).toHaveAttribute('aria-expanded', 'false'); // the card did not open
    // The milestone it went to flashes on the line.
    expect(screen.getByRole('button', { name: /Milestone “Finals”/ }).closest('.rm-row')).toHaveClass('is-flash');
  });

  it('clicking a milestone still edits it; its arrow opens a panel with every linked task, off-line ones marked', async () => {
    const study = fake.board.categories.findByName('Study')!;
    const m = fake.board.milestones.create({ title: 'Launch', date: inDays(10) });
    fake.board.tasks.create({ title: 'Later', dueAt: inDays(6), milestoneId: m.id });
    fake.board.tasks.create({ title: 'Sooner', dueAt: inDays(2), milestoneId: m.id });
    fake.board.tasks.create({ title: 'Undated', milestoneId: m.id });
    fake.board.tasks.create({ title: 'Studying', dueAt: inDays(1), milestoneId: m.id, categoryId: study.id });
    fake.board.tasks.create({ title: 'Unrelated', dueAt: inDays(3) });
    render(<App api={fake.api} />);

    await userEvent.click(await screen.findByRole('button', { name: /Milestone “Launch”/ }));
    const edit = await screen.findByRole('dialog', { name: 'Edit milestone' });
    await userEvent.click(within(edit).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit milestone' })).toBeNull());

    // Hide the Study task with the Roadmap filter (Tasks category only).
    await userEvent.click(screen.getByRole('button', { name: 'Tasks', pressed: false }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Studying' })).toBeNull());

    const arrow = screen.getByRole('button', { name: 'Show the tasks linked to “Launch”' });
    await userEvent.click(arrow);
    expect(arrow).toHaveAttribute('aria-expanded', 'true');
    const panel = await screen.findByRole('dialog', { name: 'Launch' });
    expect(within(panel).getByText('4 linked tasks')).toBeInTheDocument();
    const titles = [...panel.querySelectorAll('.ms-panel__task-title')].map((x) => x.textContent);
    expect(titles).toEqual(['Studying', 'Sooner', 'Later', 'Undated']); // by due date, undated last
    const row = (title: string) => within(panel).getByRole('button', { name: `Go to “${title}”` });
    expect(within(row('Undated')).getByText('No due date')).toBeInTheDocument();
    expect(within(row('Undated')).getByText('Not on the line')).toBeInTheDocument();
    expect(within(row('Studying')).getByText('Not on the line')).toBeInTheDocument();
    expect(within(row('Sooner')).queryByText('Not on the line')).toBeNull();
    expect(within(panel).queryByText('Unrelated')).toBeNull();

    // The arrow toggles it; Edit milestone opens the edit dialog from the panel.
    await userEvent.click(within(panel).getByRole('button', { name: /Edit milestone/ }));
    expect(await screen.findByRole('dialog', { name: 'Edit milestone' })).toBeInTheDocument();
  });

  it('clicking a task in the milestone panel closes it, flashes the task on the line and opens its drawer', async () => {
    const m = fake.board.milestones.create({ title: 'Launch', date: inDays(10) });
    fake.board.tasks.create({ title: 'Ship it', dueAt: inDays(2), milestoneId: m.id });
    fake.board.tasks.create({ title: 'No date yet', milestoneId: m.id });
    render(<App api={fake.api} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Show the tasks linked to “Launch”' }));
    let panel = await screen.findByRole('dialog', { name: 'Launch' });
    await userEvent.click(within(panel).getByRole('button', { name: 'Go to “Ship it”' }));
    expect(await screen.findByRole('dialog', { name: 'Ship it' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Launch' })).toBeNull();
    expect((await chip('Ship it')).closest('.rm-row')).toHaveClass('is-flash');

    // Opening the panel again closes the task drawer (one panel on the right at a time).
    await userEvent.click(screen.getByRole('button', { name: 'Show the tasks linked to “Launch”' }));
    panel = await screen.findByRole('dialog', { name: 'Launch' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Ship it' })).toBeNull());

    // An undated task only opens its drawer.
    await userEvent.click(within(panel).getByRole('button', { name: 'Go to “No date yet”' }));
    expect(await screen.findByRole('dialog', { name: 'No date yet' })).toBeInTheDocument();
  });

  it('Esc closes the milestone panel', async () => {
    const m = fake.board.milestones.create({ title: 'Launch', date: inDays(10) });
    fake.board.tasks.create({ title: 'Ship it', dueAt: inDays(2), milestoneId: m.id });
    render(<App api={fake.api} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Show the tasks linked to “Launch”' }));
    expect(await screen.findByRole('dialog', { name: 'Launch' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Launch' })).toBeNull());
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
    // Every milestone is listed as a choice; no dropdown to open.
    const picker = within(dialog).getByRole('radiogroup', { name: 'Milestone' });
    expect(within(picker).getByRole('radio', { name: 'None' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(within(picker).getByRole('radio', { name: 'Finals' }));
    expect(within(picker).getByRole('radio', { name: 'Finals' })).toHaveAttribute('aria-checked', 'true');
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

  it('double-clicking the line opens New task with the date of the tick or item just before the spot', async () => {
    fake.board.tasks.create({ title: 'Existing', dueAt: inDays(5) });
    const { container } = render(<App api={fake.api} />);
    await userEvent.dblClick(await chip('Existing'));
    expect(screen.queryByRole('dialog', { name: 'New task' })).toBeNull();

    // jsdom has no layout: give every row a position along the line (10px apart, in DOM order).
    const rows = [...container.querySelectorAll<HTMLElement>('.rm-row[data-date]')];
    rows.forEach((row, i) => {
      row.getBoundingClientRect = () => ({ top: i * 10, left: i * 10, bottom: i * 10 + 10, right: i * 10 + 10, width: 10, height: 10, x: i * 10, y: i * 10, toJSON: () => ({}) });
    });
    const at = rows.findIndex((r) => r.dataset.key?.startsWith('t:')) * 10 + 5;
    fireEvent.doubleClick(container.querySelector('.rm__line') as HTMLElement, { clientX: at, clientY: at });
    const dialog = await screen.findByRole('dialog', { name: 'New task' });
    const day = (within(dialog).getByLabelText('Due date') as HTMLInputElement).value;
    expect(day).toBe(dateInputFromIso(inDays(5)));
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Title' }), 'Planned');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add task' }));
    await waitFor(() => expect(fake.board.tasks.list().find((x) => x.title === 'Planned')?.dueAt).toBe(dueFromDateInput(day)));
  });

  it('the line always shows, from today to 1 year ahead, even with no tasks', async () => {
    await fake.api.app.setSettings({ roadmapZoom: 'month' });
    const { container } = render(<App api={fake.api} />);
    expect(await screen.findByRole('region', { name: 'Roadmap' })).toBeInTheDocument();
    expect(screen.getByText('Tasks with a due date and milestones show up here.')).toBeInTheDocument();
    const ticks = container.querySelectorAll('.rm-row--tick');
    expect(ticks).toHaveLength(13); // this month + 12
    expect(ticks[0]).toHaveClass('is-today');
  });

  it('double-clicking before every item uses today', async () => {
    fake.board.tasks.create({ title: 'Existing', dueAt: inDays(5) });
    const { container } = render(<App api={fake.api} />);
    await chip('Existing');
    fireEvent.doubleClick(container.querySelector('.rm__line') as HTMLElement, { clientX: -10, clientY: -10 });
    const dialog = await screen.findByRole('dialog', { name: 'New task' });
    expect((within(dialog).getByLabelText('Due date') as HTMLInputElement).value).toBe(dateInputFromIso(new Date().toISOString()));
  });

  it('reacts live when Claude adds a dated task', async () => {
    fake.board.tasks.create({ title: 'Mine', dueAt: inDays(1) });
    render(<App api={fake.api} />);
    await chip('Mine');
    act(() => void fake.external((board) => board.tasks.create({ title: 'From Claude', dueAt: inDays(4) })));
    expect(await chip('From Claude')).toBeInTheDocument();
  });
});
